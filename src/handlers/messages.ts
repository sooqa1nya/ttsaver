import { Composer } from 'gramio';
import { searchLinks } from '../tools/search-links';
import { messageSend } from '../tools/message-send';
import { logError, safe } from '../tools/log';
import { FileTooLargeError, userMessage } from '../tools/errors';
import { QUEUED_TEXT, queueNotice } from '../tools/queue-notice';


export const messages = new Composer({ name: 'messages' })
    // Все сообщения, а не только с http://: ссылки без схемы тоже распознаются
    .on('message', async context => {
        const text = context.text ?? context.caption;
        if (!text || !context.hasFrom() || context.hasViaBot())
            return;

        const links = searchLinks(text);
        if (!links)
            return;

        await safe(() => context.setReaction('👌'));

        let failed = false;
        for (const link of links) {
            try {
                await messageSend(link, context.from.id, context.chat.id, context.id, undefined,
                    queueNotice(() => context.reply(QUEUED_TEXT)));
            }
            catch (e) {
                failed = true;
                if (e instanceof FileTooLargeError) await safe(() => context.reply(userMessage(e, '')));
                await logError('Messages', `Media send error - ${String(e)}\nUrl: ${link}`);
            }
        }

        await safe(() => failed ? context.setReaction('💔') : context.clearReactions());
    });
