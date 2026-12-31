import axios from 'axios';
import path from 'node:path';
import { promisify } from 'util';
import { pipeline, Transform } from 'stream';
import { createWriteStream, openAsBlob } from 'fs';
import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { mkdir } from 'node:fs/promises';
import { FileTooLargeError, limits } from '../../tools/errors';


class LocalDownload {
    /** Имя файла случайное: внешние данные в путь не попадают. */
    public async download(url: string, extension: string): Promise<{ folderPath: string; filePath: string; }> {
        const UUID = randomUUID();

        await mkdir(path.join(process.cwd(), 'temp/' + UUID), { recursive: true });
        const folderPath = path.join(process.cwd(), 'temp/' + UUID);
        const streamPipeline = promisify(pipeline);
        const filePath: string = path.join(folderPath, randomUUID() + extension);

        try {
            const response = await axios({
                url,
                method: 'GET',
                responseType: 'stream',
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                    'Accept': 'video/mp4,video/*,*/*'
                },
                maxRedirects: 5,
                timeout: 15000,
                signal: AbortSignal.timeout(300_000)
            });

            if (response.status !== 200) {
                throw new Error(`Server responded with status: ${response.status}`);
            }

            // Страницу с ошибкой нельзя выдавать за медиафайл
            const contentType = String(response.headers['content-type'] ?? '');
            if (/text\/html|application\/json/i.test(contentType)) {
                response.data.destroy();
                throw new Error(`Unexpected content type: ${contentType}`);
            }

            if (Number(response.headers['content-length']) > limits.maxBytes) {
                response.data.destroy();
                throw new FileTooLargeError();
            }

            // Content-Length есть не всегда, поэтому считаем и сами байты
            let size = 0;
            const counter = new Transform({
                transform(part, _, done) {
                    size += part.length;
                    done(size > limits.maxBytes ? new FileTooLargeError() : null, part);
                }
            });
            const fileStream = createWriteStream(filePath);

            await streamPipeline(response.data, counter, fileStream, { signal: AbortSignal.timeout(300_000) });
            if (!size) throw new Error('The downloaded file is empty');

            return { folderPath, filePath };
        } catch (error) {
            await this.removeFolder(folderPath);
            if (error instanceof FileTooLargeError) throw error;
            const errorMsg = `[LocalDownload] Failed to download URL: ${url}. Error: ${String(error)}`;
            console.error(errorMsg);
            throw new Error(errorMsg);
        }
    }

    /** File, который читается с диска по частям и не загружается целиком в память. */
    public async toUpload(filePath: string, fileName: string = path.basename(filePath)) {
        return new File([await openAsBlob(filePath)], fileName);
    }

    public async removeFolder(folderPath: string) {
        try {
            await rm(folderPath, { recursive: true, force: true });
        } catch (error) {
            console.error('[LocalDownload] Failed to remove folder', folderPath, error);
        }
    }
}

export const localDownload = new LocalDownload();