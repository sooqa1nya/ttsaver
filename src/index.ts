import 'dotenv/config';
import { bot } from './bot.js';
import { update } from 'youtube-dl-exec';
import { localDownload } from './services/local-download/index.js';
import { botInfo } from './shared/bot-info/index.js';


const botStart = async () => {
    const signals = ["SIGINT", "SIGTERM"];

    for (const signal of signals) {
        process.on(signal, async () => {
            console.log(`Received ${signal}. Initiating graceful shutdown...`);
            // Даём начатым загрузкам закончиться (меньше, чем stop_grace_period в compose)
            await bot.stop(90_000);
            process.exit(0);
        });
    }

    process.on("uncaughtException", (error) => {
        console.error("Uncaught exception:", error);
        // Состояние процесса неизвестно: выходим, Docker перезапустит контейнер
        process.exit(1);
    });

    process.on("unhandledRejection", (error) => {
        console.error("Unhandled rejection:", error);
    });

    try {
        await update();
    } catch (error) {
        console.error('Failed to update yt-dlp, starting with the current version:', error);
    }
    await localDownload.removeFolder(process.cwd() + '/temp');
    // Узнаём имя бота до приёма первых обновлений
    const me = await bot.api.getMe();
    botInfo.username = me.username!;
    botInfo.name = me.first_name;

    await bot.start();
};

// Без выхода процесс остался бы жить из-за соединения с Redis, и Docker его не перезапустил бы
botStart().catch(error => {
    console.error('Failed to start the bot:', error);
    process.exit(1);
});