import { deliverToInline, IQueueStatus } from './media';


export const inlineSend = (link: string, userId: number, inlineMessageId: string, status?: IQueueStatus) =>
    deliverToInline(link, userId, inlineMessageId, status);
