import { deliverToInline } from './media';


export const inlineSend = (link: string, userId: number, inlineMessageId: string) => deliverToInline(link, userId, inlineMessageId);
