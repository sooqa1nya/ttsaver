import { deliverToInline } from './media';


export const guestSend = (link: string, userId: number, inlineMessageId: string) => deliverToInline(link, userId, inlineMessageId);
