import { Flags, youtubeDl } from 'youtube-dl-exec';
import path from 'path';
import { IFile } from '../../types/files';
import { localDownload } from '../local-download';
import { randomUUID } from 'crypto';


const DOWNLOAD_TIMEOUT = 600_000;
const INFO_TIMEOUT = 60_000;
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

    private getType = (filePath: string): IFile['type'] => {
        const extension = path.extname(filePath).toLowerCase();
        if (['.mp4', '.webm', '.mkv', '.mov'].includes(extension)) return 'video';
        if (['.jpg', '.jpeg', '.png', '.webp'].includes(extension)) return 'photo';
        if (extension === '.gif') return 'gif';
        return 'audio';
    };

    public download = async (url: string): Promise<IFile[]> => {
        const folderPath = path.join(process.cwd(), 'temp', randomUUID());

        try {
            const isCoub = new URL(url).hostname.endsWith('coub.com');

            const output = await youtubeDl(url, {
                format: 'bestvideo+bestaudio/best',
                mergeOutputFormat: 'mp4',
                paths: folderPath,
                output: '%(title).100B.%(ext)s',
                // Итоговый путь после склейки и перемещения
                print: 'after_move:filepath',
                noCheckCertificates: true,
                noWarnings: true,
                noProgress: true,
                retries: 3,
                maxFilesize: '2000M',
                userAgent: USER_AGENT,
                ...(isCoub ? await this.getCoubFlags(url) : {})
            } as Flags, { timeout: DOWNLOAD_TIMEOUT });

            const filePath = String(output).trim().split('\n').at(-1);
            if (!filePath) {
                throw new Error('No file downloaded (it may exceed max-filesize)');
            }

            return [{
                type: this.getType(filePath),
                url: await localDownload.toUpload(filePath),
                remove: folderPath
            }];
        } catch (error) {
            await localDownload.removeFolder(folderPath);
            throw new Error('[Ytdl] ' + error);
        }
    };
}

export const ytdl = new Ytdl();
