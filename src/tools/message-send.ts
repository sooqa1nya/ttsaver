import { deliverToChat } from './media';


export const messageSend = (link: string, userId: number, chatId: string | number, messageId: number, businessId: string | undefined = undefined) =>
    deliverToChat(link, userId, { chat_id: chatId, business_connection_id: businessId, reply_parameters: { message_id: messageId } });
