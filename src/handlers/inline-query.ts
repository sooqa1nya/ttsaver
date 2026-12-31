import { Composer, InlineKeyboard, InlineQueryResult, InputMessageContent } from 'gramio';
import { botInfo, botLink } from '../shared/bot-info';
import { searchLinks } from '../tools/search-links';
import { logError, safe } from '../tools/log';
import { FileTooLargeError, userMessage } from '../tools/errors';
import { QUEUED_TEXT } from '../tools/queue-notice';
import { retryKeboard } from '../shared/keyboards';
import { urlData } from '../shared/callback-data';
import { inlineSend } from '../tools/inline-send';
import { payloadGenerate } from '../tools/ref-generate';
import { redis } from '../services/redis';


export const inlineQuery = new Composer({ name: 'inlineQuery' })
    .inlineQuery(/.*/, async context => {
        try {
            const links = searchLinks(context.query);
            if (!links) {
                const error = '[InlineQuery Handler] No links found for search query: ' + context.query;
                throw new Error(error);
            }

            await context.answer(
                [
                    InlineQueryResult.article(
                        String(new Date().getTime()),
                        '👉 Click here',
                        InputMessageContent.text(
                            `⏳ Media download, expect...`
                        ),
                        {
                            thumbnail_url: 'https://static.vecteezy.com/system/resources/previews/019/465/852/non_2x/tick-mark-icon-symbol-on-transparent-background-free-png.png',
                            reply_markup: new InlineKeyboard().url(
                                `💙 ${botInfo.name}`,
                                botLink()
                            )
                        }
                    )
                ]
            );
        } catch {
            await context.answer(
                [
                    InlineQueryResult.article(
                        String(new Date().getTime()),
                        '🔴 Please insert the link',
                        InputMessageContent.text(
                            `😔 The link is not supported or has been entered incorrectly`
                        ),
                        {
                            thumbnail_url: 'https://static.vecteezy.com/system/resources/thumbnails/017/178/563/small/cross-check-icon-symbol-on-transparent-background-free-png.png'
                        }
                    )
                ]
            );
        }
    })

    .chosenInlineResult(/.*/, async context => {
        const link = searchLinks(context.query)?.[0];

        try {
            if (!link) {
                throw new Error('[InlineQuery Handler] No links found for search query: ' + context.query);
            }

            if (!context.inlineMessageId) {
                throw new Error('[ChosenInlineResult] Missing inlineMessageId for query: ' + context.query);
            }

            await inlineSend(link, context.from.id, context.inlineMessageId, {
                queued: () => context.editText(QUEUED_TEXT),
                started: () => context.editText('⏳ Media download, expect...')
            });
        } catch (e) {
            await logError('ChosenInlineResult Error', `${String(e)}\nUrl: ${context.query}`);
            if (!link || !context.inlineMessageId) return;

            // Повтор не поможет, если файл слишком большой
            if (e instanceof FileTooLargeError) {
                await safe(() => context.editText(userMessage(e, '')));
                return;
            }

            await safe(async () => {
                const payload = payloadGenerate(link);
                await redis.set(payload, link, 0);
                await context.editText('💔 Failed to download media', {
                    reply_markup: retryKeboard(payload, 1)
                });
            });
        }
    })

    .callbackQuery(urlData, async context => {
        // Отвечаем сразу: после долгой загрузки callback query уже протухнет
        await safe(() => context.answerCallbackQuery());

        const { hash, c: tryCount } = context.queryData;
        try {
            if (!context.inlineMessageId) {
                throw new Error('[CallbackQuery] Missing inlineMessageId for hash: ' + hash);
            }

            const url = await redis.get(hash);
            if (!url) {
                throw new Error('[CallbackQuery] Redis - URL not found for hash: ' + hash);
            }

            // Текст без клавиатуры убирает кнопку Retry на время загрузки
            await safe(() => context.editText('⏳ Media download, expect...'));
            await inlineSend(url, context.from.id, context.inlineMessageId, {
                queued: () => context.editText(QUEUED_TEXT),
                started: () => context.editText('⏳ Media download, expect...')
            });
        } catch (e) {
            await logError('CallbackQuery', `Error on retry #${tryCount}: ${String(e)}`);

            await safe(() => e instanceof FileTooLargeError
                ? context.editText(userMessage(e, ''))
                : context.editText(`💔 Failed to download media${tryCount > 0 ? ` (#${tryCount + 1})` : ''}`, {
                    reply_markup: retryKeboard(hash, tryCount + 1)
                }));
        }
    });
