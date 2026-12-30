import { sendMessage } from '../services/telegram-api';

// Лимит Telegram 4096 символов, оставляем запас
const MAX_LENGTH = 4000;

/** Пишет ошибку в консоль и в чат логов. Сама никогда не бросает исключений. */
export const logError = async (title: string, details: string) => {
    console.error(title, details);
    try {
        await sendMessage({
            chat_id: process.env.CHAT_LOG!,
            text: `🔴 ${title}\n${details}`.slice(0, MAX_LENGTH),
            link_preview_options: { is_disabled: true }
        });
    } catch (error) {
        console.error('[Log] Failed to write to the log chat:', String(error));
    }
};

/** Для необязательных действий (реакции, кнопки): ошибка не прерывает обработку. */
export const safe = async (action: () => unknown) => {
    try {
        await action();
    } catch (error) {
        console.error('[Safe] Optional action failed:', String(error));
    }
};
