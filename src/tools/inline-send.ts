import { deliverToInline } from './media';


export const inlineSend = (link: string, inlineMessageId: string) => deliverToInline(link, inlineMessageId);
