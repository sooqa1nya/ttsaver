import { IQueueStatus } from './media';

export const QUEUED_TEXT = '🕒 Your download is queued, please wait...';

/** Временное сообщение в чате: появляется на время ожидания и удаляется при старте. */
export const queueNotice = (send: () => Promise<{ delete: () => unknown; }>): IQueueStatus => {
    let notice: { delete: () => unknown; } | undefined;
    return {
        queued: async () => { notice = await send(); },
        started: async () => { await notice?.delete(); }
    };
};
