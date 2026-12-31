import { Flags, youtubeDl } from 'youtube-dl-exec';
import path from 'path';
import { IFile } from '../../types/files';
import { localDownload } from '../local-download';
import { randomUUID } from 'crypto';
import { stat } from 'fs/promises';
import { FileTooLargeError, limits } from '../../tools/errors';


const DOWNLOAD_TIMEOUT = 600_000;
const INFO_TIMEOUT = 60_000;
const FILE_MARK = 'FILE:';
// Так Твиттер хранит свои гифки: это mp4 без звука
const TWITTER_GIF = /\/\/video\.twimg\.com\/tweet_video\//;
const SIZE_SKIP = /larger than max-filesize|does not pass filter \(filesize/;
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36';

class Ytdl {
    /** Coub зацикливает видео, поэтому для него заранее узнаём длительность. */
    private getCoubFlags = async (url: string): Promise<Flags> => {
        const info = await youtubeDl(url, {
            dumpSingleJson: true,
            noCheckCertificates: true,
            noWarnings: true,
            userAgent: USER_AGENT
        }, { timeout: INFO_TIMEOUT });

        if (typeof info === 'string') {
            throw new Error('Invalid content info received: ' + info);
        }

        return { downloadSections: `*0-${info.duration}`, forceKeyframesAtCuts: true };
    };

    private getType = (filePath: string, sourceUrl: string): IFile['type'] => {
        if (TWITTER_GIF.test(sourceUrl)) return 'gif';
        const extension = path.extname(filePath).toLowerCase();
        if (['.mp4', '.webm', '.mkv', '.mov'].includes(extension)) return 'video';
        if (['.jpg', '.jpeg', '.png', '.webp'].includes(extension)) return 'photo';
        if (extension === '.gif') return 'gif';
        return 'audio';
    };

    public download = async (url: string): Promise<IFile[]> => {
        const folderPath = path.join(process.cwd(), 'temp', randomUUID());

        try {
            const { hostname } = new URL(url);
            const isCoub = hostname.endsWith('coub.com');
            const isSoundCloud = hostname.endsWith('soundcloud.com');
            const isSingle = isSoundCloud || /(^|\.)(vk\.com|vk\.ru|vkvideo\.ru|vkvideo\.com)$/.test(hostname);

            const output = await youtubeDl(url, {
                format: isSoundCloud ? 'bestaudio/best' : 'bestvideo+bestaudio/best',
                // Не выше 1080p и по возможности H.264 + AAC: их проигрывают все клиенты
                formatSort: 'res:1080,vcodec:h264,acodec:aac',
                // Ролики больше лимита не скачиваются, если размер известен заранее
                matchFilters: `filesize<?${limits.maxBytes} & filesize_approx<?${limits.maxBytes}`,
                // .opus Telegram не считает аудиозаписью
                ...(isSoundCloud ? { extractAudio: true, audioFormat: 'mp3' } : {}),
                mergeOutputFormat: 'mp4',
                paths: folderPath,
                // У элементов карусели названия могут совпадать, поэтому добавляем номер
                output: '%(playlist_index&{}-|)s%(title).100B.%(ext)s',
                // watch?v=...&list=... - только само видео, из каруселей не больше 20 файлов
                noPlaylist: true,
                playlistItems: isSingle ? '1' : '1:20',
                // Итоговый путь после склейки и перемещения
                // Метка отличает пути от остального вывода
                // После табуляции адрес источника: по нему узнаём гифки
                print: `after_move:${FILE_MARK}%(filepath)s\t%(url)s`,
                // Без тишины: из вывода видно, что ролик отсеян по размеру
                noQuiet: true,
                noCheckCertificates: true,
                noWarnings: true,
                noProgress: true,
                retries: 3,
                maxFilesize: String(limits.maxBytes),
                userAgent: USER_AGENT,
                ...(isCoub ? await this.getCoubFlags(url) : {})
            } as Flags, { timeout: DOWNLOAD_TIMEOUT });

            const lines = String(output).split(/[\r\n]+/);
            const downloaded = lines.filter(line => line.startsWith(FILE_MARK)).map(line => {
                const [filePath, sourceUrl = ''] = line.slice(FILE_MARK.length).split('\t');
                return { filePath, sourceUrl };
            });
            if (!downloaded.length) {
                if (lines.some(line => SIZE_SKIP.test(line))) throw new FileTooLargeError();
                // Пустой результат по другой причине: пусть попробует следующий способ
                throw new Error('No file downloaded');
            }

            // Оценка размера бывает неточной, поэтому проверяем и готовый файл
            for (const { filePath } of downloaded) {
                if ((await stat(filePath)).size > limits.maxBytes) throw new FileTooLargeError();
            }

            return await Promise.all(downloaded.map(async ({ filePath, sourceUrl }): Promise<IFile> => ({
                type: this.getType(filePath, sourceUrl),
                url: await localDownload.toUpload(filePath),
                path: filePath,
                remove: folderPath
            })));
        } catch (error) {
            await localDownload.removeFolder(folderPath);
            if (error instanceof FileTooLargeError) throw error;
            throw new Error('[Ytdl] ' + error);
        }
    };
}

export const ytdl = new Ytdl();
