import { isSupportedLink } from './supported-links';

// Всё, что похоже на "домен/путь", со схемой или без
const CANDIDATE = /(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}\/[^\s<>"']*/gi;

export const searchLinks = (text: string): string[] | null => {
    const result = new Set<string>();

    for (const [match] of text.matchAll(CANDIDATE)) {
        const trimmed = match.replace(/[.,;:!?)\]}»]+$/, '');
        const link = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

        if (isSupportedLink(link)) result.add(link);
    }

    return result.size ? [...result] : null;
};
