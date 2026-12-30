import { cobalt } from '../services/cobalt';
import { ttApiDl } from '../services/tiktok-api-dl';
import { tikwm } from '../services/tikwm';
import { ytdl } from '../services/yt-dlp';

export const getMethods = (link: string) => {
    const isTikTok = /(^|\.)tiktok\.com$/.test(new URL(link).hostname);
    return [
        ...(isTikTok ? [
            () => ttApiDl.getFilesV2(link),
            () => tikwm.getFiles(link),
            () => ttApiDl.getFilesV3(link),
            () => ttApiDl.getFilesV1(link),
        ] : []),
        () => ytdl.download(link),
        () => cobalt.getFiles(link),
    ];
};
