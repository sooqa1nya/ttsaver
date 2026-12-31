import { Composer } from 'gramio';
import { searchLinks } from '../tools/search-links';
import { messageSend } from '../tools/message-send';
import { emptyKeyboard, infoBMKeyboard } from '../shared/keyboards';
import { logError, safe } from '../tools/log';
import { FileTooLargeError } from '../tools/errors';


export const businessMessages = new Composer({ name: 'businessMessages' })
    .on('business_message', async context => {
        const text = context.text ?? context.caption;
        if (!text || !context.hasFrom() || context.hasViaBot())
            return;

        const links = searchLinks(text);
        if (!links)
            return;

        // Кнопки статуса ставятся только на сообщения владельца бизнес-аккаунта
        const isOwn = context.chat.id != context.from.id;
        if (isOwn) await safe(() => context.editReplyMarkup(infoBMKeyboard('⏳ Processing...')));

        let failure = '';
        const status = isOwn ? {
            queued: () => context.editReplyMarkup(infoBMKeyboard('🕒 In queue...')),
            started: () => context.editReplyMarkup(infoBMKeyboard('⏳ Processing...'))
        } : undefined;
        for (const link of links) {
            try {
                await messageSend(link, context.from.id, context.chat.id, context.id, context.businessConnectionId, status);
            }
            catch (e) {
                failure = e instanceof FileTooLargeError ? '📦 File is over 2 GB' : '😔 Download error';
                await logError('Business message', `Media send error - ${String(e)}\nUrl: ${link}`);
            }
        }

        if (isOwn) await safe(() => context.editReplyMarkup(failure ? infoBMKeyboard(failure) : emptyKeyboard));
    });
