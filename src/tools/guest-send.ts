import { deliverToInline } from './media';


export const guestSend = (link: string, inlineMessageId: string) => deliverToInline(link, inlineMessageId);
