import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

export interface IVideoMeta {
    width?: number;
    height?: number;
    duration?: number;
}

/**
 * Размеры и длительность видео для Telegram. Принимает путь к файлу или http-ссылку.
 * Без этих данных видео всё равно отправляется, поэтому ошибка не прерывает отправку.
 */
export const probeVideo = async (input: string): Promise<IVideoMeta> => {
    try {
        const { stdout } = await run('ffprobe', [
            '-v', 'error',
            '-select_streams', 'v:0',
            '-show_entries', 'stream=width,height,sample_aspect_ratio:stream_side_data=rotation:format=duration',
            '-of', 'json',
            input
        ], { timeout: 15_000 });

        const { streams, format } = JSON.parse(stdout);
        const stream = streams?.[0] ?? {};
        const meta: IVideoMeta = {};

        const duration = Math.round(Number(format?.duration));
        if (duration > 0) meta.duration = duration;

        if (stream.width && stream.height) {
            // Неквадратные пиксели растягивают картинку по ширине
            const [num, den] = String(stream.sample_aspect_ratio ?? '').split(':').map(Number);
            const width = num > 0 && den > 0 ? Math.round(stream.width * num / den) : stream.width;

            // Вертикальное видео с телефона может лежать боком с пометкой о повороте
            const rotation = stream.side_data_list?.find((d: { rotation?: number; }) => d.rotation !== undefined)?.rotation ?? 0;
            const sideways = Math.abs(rotation) % 180 === 90;

            meta.width = sideways ? stream.height : width;
            meta.height = sideways ? width : stream.height;
        }

        return meta;
    } catch (error) {
        console.error('[VideoMeta] Failed to probe video:', String(error));
        return {};
    }
};
