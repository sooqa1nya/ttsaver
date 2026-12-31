import { createHash } from 'node:crypto';

/** Одна и та же ссылка всегда даёт один payload, поэтому Redis не растёт от повторов. */
export const payloadGenerate = (link: string): string =>
    createHash('sha256').update(link).digest('base64url').slice(0, 22);
