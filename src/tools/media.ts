import { MediaInput, TelegramError } from 'gramio';
import { setTimeout } from 'timers/promises';
import { localDownload } from '../services/local-download';
import { redis } from '../services/redis';
import { editMedia, sendAnimation, sendAudio, sendMediaGroup, sendPhoto, sendVideo } from '../services/telegram-api';
import { showMoreKeyboard } from '../shared/keyboards';
import { IFile } from '../types/files';
import { chunk } from './chunk';
import { FileTooLargeError } from './errors';
import { getMethods } from './get-methods';
import { createKeyedLock, createLimiter } from './limit';
import { safe } from './log';
import { payloadGenerate } from './ref-generate';
import { probeVideo } from './video-meta';


const CACHE_TTL = 259200;
// Сколько ссылок скачивается одновременно. Пустое или неверное значение - 3
const maxDownloads = Number(process.env.MAX_DOWNLOADS);
const limit = createLimiter(Number.isInteger(maxDownloads) && maxDownloads > 0 ? maxDownloads : 3);
const lockByLink = createKeyedLock();
// У одного пользователя одновременно только одна загрузка, чтобы он не занял все слоты
const lockByUser = createKeyedLock();

interface ICached {
    type: IFile['type'];
    fileId: string;
}

/** total - сколько файлов по ссылке всего, items - те, для которых уже есть file_id. */
interface ICacheEntry {
    total: number;
    items: ICached[];
}

/** Уведомления о том, что загрузка ждёт своей очереди и что она началась. */
export interface IQueueStatus {
    queued: () => unknown;
    started: () => unknown;
}

interface ISendOptions {
    chat_id: string | number;
    business_connection_id?: string;
    reply_parameters?: { message_id: number; };
}

// v5: в старом кэше гифки из Твиттера сохранены как видео
const cacheKey = (link: string) => `media:v5:${link}`;

const readCache = async (link: string): Promise<ICacheEntry | null> => {
    try {
        const value = await redis.get(cacheKey(link));
        const entry = value ? JSON.parse(value) as ICacheEntry : null;
        return entry?.items?.length ? entry : null;
    } catch (error) {
        console.error('[Cache] Read failed:', String(error));
        return null;
    }
};

const writeCache = async (link: string, total: number, items: ICached[]) => {
    try {
        await redis.set(cacheKey(link), JSON.stringify({ total, items } satisfies ICacheEntry), CACHE_TTL);
    } catch (error) {
        console.error('[Cache] Write failed:', String(error));
    }
};

/** Большие наборы упираются в лимиты Telegram: ждём, сколько он просит, и повторяем. */
const withRetry = async <T>(send: () => Promise<T>, attempts = 5): Promise<T> => {
    for (let attempt = 1; ; attempt++) {
        try {
            return await send();
        } catch (error) {
            const delay = error instanceof TelegramError && error.code === 429 ? error.payload?.retry_after : undefined;
            if (delay === undefined || attempt >= attempts) throw error;
            await setTimeout((delay + 1) * 1000);
        }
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

/** Для file_id из кэша ничего не нужно: Telegram уже хранит параметры видео. */
const videoMeta = async (file: IFile) => {
    const source = file.path ?? (typeof file.url === 'string' && /^https?:\/\//.test(file.url) ? file.url : undefined);
    return source ? probeVideo(source) : {};
};

const videoOptions = async (file: IFile) => ({ supports_streaming: true, ...await videoMeta(file) });

const sendOne = async (file: IFile, options: ISendOptions) => {
    const message = file.type === 'video' ? await sendVideo({ ...options, video: file.url, ...await videoOptions(file) })
        : file.type === 'photo' ? await sendPhoto({ ...options, photo: file.url })
            : file.type === 'audio' ? await sendAudio({ ...options, audio: file.url })
                : await sendAnimation({ ...options, animation: file.url, ...await videoMeta(file) });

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
            sent.push(await withRetry(() => sendOne(group[0], options)));
        } else {
            // Параметры видео читаем один раз, даже если отправку придётся повторить
            const videos = await Promise.all(group.map(f => f.type === 'video' ? videoOptions(f) : undefined));
            const messages = await withRetry(() => sendMediaGroup({
                ...options,
                media: group.map((f, i) => f.type === 'video' ? MediaInput.video(f.url, videos[i])
                    : f.type === 'audio' ? MediaInput.audio(f.url)
                        : MediaInput.photo(f.url))
            }));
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
            // Другой способ скачивания тот же файл меньше не сделает
            if (error instanceof FileTooLargeError) throw error;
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

/**
 * Сначала очередь пользователя, потом блокировка ссылки: так чужая длинная очередь
 * не задерживает тех, кто прислал ту же ссылку. Слот загрузки занимает сама задача.
 */
const inQueue = async (link: string, userId: number, status: IQueueStatus | undefined, task: (begin: () => Promise<void>) => Promise<void>) => {
    const user = String(userId);
    const waiting = lockByUser.busy(user) || lockByLink.busy(link) || limit.busy();
    const notice = status && waiting ? safe(status.queued) : undefined;
    let started = false;

    const begin = async () => {
        if (!notice || started) return;
        started = true;
        await notice;
        await safe(status!.started);
    };

    try {
        await lockByUser(user, () => lockByLink(link, () => task(begin)));
    } finally {
        await begin();
    }
};

/** false, если отправить из кэша нельзя и нужно скачивать. */
const sendCached = async (link: string, options: ISendOptions, begin?: () => Promise<void>) => {
    const cached = await readCache(link);
    // В чат нужен весь набор: неполный кэш не подходит
    if (!cached || cached.items.length !== cached.total) return false;

    await begin?.();
    let delivered = false;
    try {
        await sendAll(cached.items.map(c => ({ type: c.type, url: c.fileId })), options, () => { delivered = true; });
        return true;
    } catch (error) {
        if (delivered || !isContentError(error)) throw error;
        return false;
    }
};

export const deliverToChat = async (link: string, userId: number, options: ISendOptions, status?: IQueueStatus) => {
    // Готовое из кэша отдаём сразу, без очереди
    if (await sendCached(link, options)) return;

    await inQueue(link, userId, status, async begin => {
        // Пока ждали, эту ссылку мог скачать кто-то другой
        if (await sendCached(link, options, begin)) return;

        await limit(async () => {
            await begin();
            await tryMethods(link, async (files, onSent) => {
                const sent = await sendAll(files, options, onSent);
                const items = sent.filter(item => item !== null);
                // Кэшируем только полный набор
                if (items.length === files.length) await writeCache(link, files.length, items);
            });
        });
    });
};

const editInline = async (inlineMessageId: string, link: string, item: ICached, total: number) => {
    let replyMarkup;
    if (total > 1) {
        const payload = payloadGenerate(link);
        // Без срока: кнопка "Show more" остаётся в сообщении навсегда
        await redis.set(payload, link, 0);
        replyMarkup = showMoreKeyboard(payload);
    }

    await editMedia({
        inline_message_id: inlineMessageId,
        media: item.type === 'video'
            ? { type: 'video', media: item.fileId, supports_streaming: true }
            : { type: item.type === 'gif' ? 'animation' : item.type, media: item.fileId },
        ...(replyMarkup ? { reply_markup: replyMarkup } : {})
    });
};

/** false, если в кэше нет подходящего файла. */
const editFromCache = async (link: string, inlineMessageId: string, begin?: () => Promise<void>) => {
    const cached = await readCache(link);
    if (!cached) return false;

    await begin?.();
    try {
        await editInline(inlineMessageId, link, cached.items[0], cached.total);
        return true;
    } catch (error) {
        if (!isContentError(error)) throw error;
        return false;
    }
};

/** Догружает остальные файлы карусели в чат логов, чтобы "Show more" не скачивал всё заново. */
const cacheRest = async (link: string, first: ICached, files: IFile[]) => {
    try {
        const sent = await sendAll(files.slice(1), { chat_id: process.env.CHAT_LOG! }, () => { });
        const items = [first, ...sent.filter(item => item !== null)];
        if (items.length === files.length) await writeCache(link, files.length, items);
    } catch (error) {
        // Пользователь уже получил первый файл, поэтому это не ошибка для него
        console.error('[Media] Failed to cache the whole set:', String(error));
    }
};

export const deliverToInline = async (link: string, userId: number, inlineMessageId: string, status?: IQueueStatus) => {
    if (await editFromCache(link, inlineMessageId)) return;

    await inQueue(link, userId, status, async begin => {
        if (await editFromCache(link, inlineMessageId, begin)) return;

        await limit(async () => {
            await begin();
            await tryMethods(link, async files => {
                // Чтобы получить file_id, сначала загружаем файл в чат логов
                const item = await withRetry(() => sendOne(files[0], { chat_id: process.env.CHAT_LOG! }));
                if (!item) throw new Error('Telegram returned an unsupported media type');

                await writeCache(link, files.length, [item]);
                await editInline(inlineMessageId, link, item, files.length);
                if (files.length > 1) await cacheRest(link, item, files);
            });
        });
    });
};
