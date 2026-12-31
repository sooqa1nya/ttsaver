import { deliverToInline, IQueueStatus } from './media';


export const guestSend = (link: string, userId: number, inlineMessageId: string, status?: IQueueStatus) =>
    deliverToInline(link, userId, inlineMessageId, status);
