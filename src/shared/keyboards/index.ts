import { InlineKeyboard } from 'gramio';
import { urlData } from '../callback-data';
import { botLink } from '../bot-info';


export const retryKeboard = (urlHash: string, tryCount: number) => {
    return new InlineKeyboard()
        .addIf(tryCount < 3, InlineKeyboard.text('🔄 Retry', urlData.pack({ hash: urlHash, c: tryCount })));
};

export const showMoreKeyboard = (url: string) => {
    return new InlineKeyboard()
        .url('👀 Show more', `${botLink()}?start=${url}`);
};

export const infoBMKeyboard = (text: string) => {
    return new InlineKeyboard()
        .text(text, 'emptyButton');
};

export const emptyKeyboard = new InlineKeyboard();