import { localDownload } from '../local-download';
import { IResponseCobalt } from './types';
import { IFile } from '../../types/files';


class Cobalt {
    public download = async (url: string) => {
        const response = await fetch('http://cobalt-api:9000/', {
            method: 'POST',
            headers: {
                'Accept': 'application/json',
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ url, videoQuality: '1080' }),
            signal: AbortSignal.timeout(60_000)
        });

        const result: IResponseCobalt = await response.json();

        if (result.status === 'error') {
            const errorMsg = `[Cobalt] API error: ${JSON.stringify(result.error, undefined, 2)}`;
            console.error(errorMsg, 'URL:', url);
            throw new Error(errorMsg);
        }

        return result;
    };

    public getFiles = async (link: string) => {
        const files: IFile[] = [];

        const download = await this.download(link);

        try {
            if (download.status === 'redirect' || download.status === 'tunnel') {
                const type = await this.getFileType(download.filename);
                const extension = await this.getFileExtension(download.filename);
                files.push(await this.fetchFile(type, download.url, extension, download.filename));
            } else if (download.status === 'picker') {
                const extensions = { photo: '.jpg', video: '.mp4', gif: '.gif' };
                for (const element of download.picker) {
                    const extension = extensions[element.type];
                    files.push(await this.fetchFile(element.type, element.url, extension, 'file' + extension));
                }
            }

            return files;
        } catch (error) {
            await Promise.all(files.map(f => f.remove ? localDownload.removeFolder(f.remove) : undefined));
            throw error;
        }
    };

    private fetchFile = async (type: IFile['type'], url: string, extension: string, fileName: string): Promise<IFile> => {
        const local = await localDownload.download(url, extension);
        return {
            type,
            url: await localDownload.toUpload(local.filePath, fileName),
            remove: local.folderPath,
            path: local.filePath
        };
    };

    private getFileExtension = async (fileName: string) => {
        const fileExtension = fileName.match(/\.\w+$/);
        if (!fileExtension) {
            const errorMsg = '[Cobalt] Unable to extract file extension from: ' + fileName;
            console.error(errorMsg);
            throw new Error(errorMsg);
        }

        return fileExtension[0];
    };

    public getFileType = async (fileName: string) => {
        const extension = await this.getFileExtension(fileName);
        switch (extension) {
            case '.mp4':
                return 'video';
            case '.webm':
                return 'video';
            case '.mkv':
                return 'video';
            case '.mp3':
                return 'audio';
            case '.gif':
                return 'gif';
            case '.jpg':
                return 'photo';
            case '.png':
                return 'photo';
            default:
                const errorMsg = '[Cobalt] Unknown file extension: ' + extension + ' for file: ' + fileName;
                console.error(errorMsg);
                throw new Error(errorMsg);
        }
    };
}

export const cobalt = new Cobalt();
