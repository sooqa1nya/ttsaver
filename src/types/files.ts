export interface IFile {
    type: 'video' | 'photo' | 'gif' | 'audio';
    url: string | File;
    remove?: string;
    /** Путь к скачанному файлу на диске, если он есть. */
    path?: string;
}