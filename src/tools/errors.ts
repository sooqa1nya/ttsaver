// Локальный Bot API не принимает файлы больше 2000 МБ
export const limits = { maxBytes: 2000 * 1024 * 1024 };

export class FileTooLargeError extends Error {
    constructor() {
        super('The file is larger than 2 GB');
        this.name = 'FileTooLargeError';
    }
}

export const userMessage = (error: unknown, fallback: string) =>
    error instanceof FileTooLargeError ? "📦 The file is larger than 2 GB, I can't send it" : fallback;
