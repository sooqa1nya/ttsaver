import { Composer, InlineQueryResult, InputMessageContent, InlineKeyboard } from 'gramio';
import { botInfo, botLink } from '../shared/bot-info';
import { searchLinks } from '../tools/search-links';
import { logError, safe } from '../tools/log';
import { userMessage } from '../tools/errors';
import { QUEUED_TEXT } from '../tools/queue-notice';
import { guestSend } from '../tools/guest-send';
import { bot } from '../bot';


export const guestMessage = new Composer({ name: 'guestMessage' })
    .on('guest_message', async context => {
        const text = context.text ?? context.caption;
        if (!text || !context.hasFrom() || context.hasViaBot()) {
            return;
        }

        let message;
        try {
            const replyText = context.replyMessage?.text ?? context.replyMessage?.caption;
            const links = searchLinks(text) ?? (replyText ? searchLinks(replyText) : null);

            if (!context.guestQueryId) {
                throw new Error(`[GuestMessage] ❌ Missing guestQueryId\n  Query: "${text}"\n  UserId: ${context.from.id}`);
            }

            if (!links) {
                await context.answerGuestQuery(
                    InlineQueryResult.article(
                        '1',
                        '🔴 Please insert the link',
                        InputMessageContent.text('😔 The link is not supported or has been entered incorrectly')
                    )
                );
                return;
            }

            message = await context.answerGuestQuery(
                InlineQueryResult.article(
                    '1',
                    '⏳ Processing..',
                    InputMessageContent.text('Processing your request, please wait...'),
                    {
                        reply_markup: new InlineKeyboard().url(`💙 ${botInfo.name}`, botLink()),
                    }
                )
            );

            const statusId = message.inline_message_id!;
            await guestSend(links[0], context.from.id, statusId, {
                queued: () => bot.api.editMessageText({ text: QUEUED_TEXT, inline_message_id: statusId }),
                started: () => bot.api.editMessageText({ text: '⏳ Media download, expect...', inline_message_id: statusId })
            });
        } catch (e) {
            if (message) {
                const inlineMessageId = message.inline_message_id;
                await safe(() => bot.api.editMessageText({
                    text: userMessage(e, '❌ Failed to process your request. Please try again later.'),
                    inline_message_id: inlineMessageId
                }));
            }

            await logError('GuestMessage Error', `Text: ${text}\nUserId: ${context.from?.id}\nError: ${String(e)}`);
        }
    });
