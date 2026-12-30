import { MediaInput, TelegramError } from 'gramio';
import { localDownload } from '../services/local-download';
import { redis } from '../services/redis';
import { editMedia, sendAnimation, sendAudio, sendMediaGroup, sendPhoto, sendVideo } from '../services/telegram-api';
import { showMoreKeyboard } from '../shared/keyboards';
import { IFile } from '../types/files';
import { chunk } from './chunk';
import { getMethods } from './get-methods';
import { createKeyedLock, createLimiter } from './limit';
import { payloadGenerate } from './ref-generate';


const CACHE_TTL = 259200;
const limit = createLimiter(3);
const lockByLink = createKeyedLock();

interface ICached {
    type: IFile['type'];
    fileId: string;
}

interface ISendOptions {
    chat_id: string | number;
    business_connection_id?: string;
    reply_parameters?: { message_id: number; };
}

const cacheKey = (link: string) => `media:v2:${link}`;

const readCache = async (link: string): Promise<ICached[] | null> => {
    try {
        const value = await redis.get(cacheKey(link));
        const items = value ? JSON.parse(value) : null;
        return Array.isArray(items) && items.length ? items : null;
    } catch (error) {
        console.error('[Cache] Read failed:', String(error));
        return null;
    }
};

const writeCache = async (link: string, items: ICached[]) => {
    try {
        await redis.set(cacheKey(link), JSON.stringify(items), CACHE_TTL);
    } catch (error) {
        console.error('[Cache] Write failed:', String(error));
    }
};

/**
 * true, если Telegram отклонил сам файл и есть смысл скачать его другим способом.
 * Проблемы с правами, лимитами и сетью другой способ скачивания не решит.
 */
const isContentError = (error: unknown) =>
    error instanceof TelegramError
    && (error.code === 400 || error.code === 413)
    && !/not enough rights|have no rights|chat not found|chat_write_forbidden|chat_send|chat_restricted|replied not found|business_|topic_|message_id_invalid|message to edit not found/i.test(error.message);

/** Тип берём из ответа: Telegram может превратить видео без звука в анимацию. */
const toCached = (message: any, fallback: IFile['type']): ICached | null => {
    if (message.animation) return { type: 'gif', fileId: message.animation.file_id };
    if (message.video) return { type: 'video', fileId: message.video.file_id };
    if (message.audio) return { type: 'audio', fileId: message.audio.file_id };
    // Последний элемент массива - фото в максимальном размере
    if (message.photo) return { type: 'photo', fileId: message.photo.at(-1).file_id };
    if (message.document) return null;
    console.error('[Media] Unknown response for type', fallback);
    return null;
};

const sendOne = async (file: IFile, options: ISendOptions) => {
    const message = file.type === 'video' ? await sendVideo({ ...options, video: file.url })
        : file.type === 'photo' ? await sendPhoto({ ...options, photo: file.url })
            : file.type === 'audio' ? await sendAudio({ ...options, audio: file.url })
                : await sendAnimation({ ...options, animation: file.url });

    return toCached(message, file.type);
};

/** Гифки нельзя класть в альбом, аудио нельзя смешивать с фото и видео. */
const toGroups = (files: IFile[]): IFile[][] => [
    ...chunk(files.filter(f => f.type === 'photo' || f.type === 'video'), 10),
    ...chunk(files.filter(f => f.type === 'audio'), 10),
    ...files.filter(f => f.type === 'gif').map(f => [f])
];

const sendAll = async (files: IFile[], options: ISendOptions, onSent: () => void) => {
    const sent: (ICached | null)[] = [];

    for (const group of toGroups(files)) {
        // sendMediaGroup принимает только от 2 до 10 элементов
        if (group.length === 1) {
            sent.push(await sendOne(group[0], options));
        } else {
            const media = group.map(f => f.type === 'video' ? MediaInput.video(f.url)
                : f.type === 'audio' ? MediaInput.audio(f.url)
                    : MediaInput.photo(f.url));
            const messages = await sendMediaGroup({ ...options, media });
            messages.forEach((message, i) => sent.push(toCached(message, group[i].type)));
        }
        onSent();
    }

    return sent;
};

const cleanup = (files: IFile[]) => Promise.all(
    files.map(f => f.remove ? localDownload.removeFolder(f.remove) : undefined)
);

/**
 * Перебирает способы скачивания. Следующий пробуется, если не удалось скачать
 * или Telegram отклонил файл, и при этом пользователю ещё ничего не отправлено.
 */
const tryMethods = async (link: string, send: (files: IFile[], onSent: () => void) => Promise<void>) => {
    let lastError: unknown;

    for (const getFiles of getMethods(link)) {
        let files: IFile[];
        try {
            files = await getFiles();
        } catch (error) {
            lastError = error;
            continue;
        }

        if (!files.length) {
            lastError = new Error('No media files retrieved');
            continue;
        }

        let delivered = false;
        try {
            await send(files, () => { delivered = true; });
            return;
        } catch (error) {
            if (delivered || !isContentError(error)) throw error;
            lastError = error;
        } finally {
            await cleanup(files);
        }
    }

    throw new Error(`All methods failed. Last error: ${String(lastError)}`);
};

export const deliverToChat = (link: string, options: ISendOptions) => lockByLink(link, async () => {
    const cached = await readCache(link);
    if (cached) {
        let delivered = false;
        try {
            await sendAll(cached.map(c => ({ type: c.type, url: c.fileId })), options, () => { delivered = true; });
            return;
        } catch (error) {
            if (delivered || !isContentError(error)) throw error;
        }
    }

    await limit(() => tryMethods(link, async (files, onSent) => {
        const sent = await sendAll(files, options, onSent);
        const items = sent.filter(item => item !== null);
        // Кэшируем только полный набор
        if (items.length === files.length) await writeCache(link, items);
    }));
});

const editInline = async (inlineMessageId: string, link: string, item: ICached, total: number) => {
    let replyMarkup;
    if (total > 1) {
        const payload = payloadGenerate();
        await redis.set(payload, link);
        replyMarkup = showMoreKeyboard(payload);
    }

    await editMedia({
        inline_message_id: inlineMessageId,
        media: { type: item.type === 'gif' ? 'animation' : item.type, media: item.fileId },
        ...(replyMarkup ? { reply_markup: replyMarkup } : {})
    });
};

export const deliverToInline = (link: string, inlineMessageId: string) => lockByLink(link, async () => {
    const cached = await readCache(link);
    if (cached) {
        try {
            await editInline(inlineMessageId, link, cached[0], cached.length);
            return;
        } catch (error) {
            if (!isContentError(error)) throw error;
        }
    }

    await limit(() => tryMethods(link, async files => {
        // Чтобы получить file_id, сначала загружаем файл в чат логов
        const item = await sendOne(files[0], { chat_id: process.env.CHAT_LOG! });
        if (!item) throw new Error('Telegram returned an unsupported media type');

        // Из карусели загружен только первый файл, такой набор в кэш не пишем
        if (files.length === 1) await writeCache(link, [item]);
        await editInline(inlineMessageId, link, item, files.length);
    }));
});
