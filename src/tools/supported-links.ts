interface IRule {
    hosts: string[];
    path?: RegExp;
}

const rules: IRule[] = [
    { hosts: ['tiktok.com', 'www.tiktok.com', 'm.tiktok.com', 'vm.tiktok.com', 'vt.tiktok.com'] },
    // Только отдельные ролики: каналы и плейлисты не скачиваем
    { hosts: ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'], path: /^\/(watch\/?$|(shorts|live|clip|embed|v)\/.)/ },
    { hosts: ['youtu.be', 'www.youtu.be'] },
    { hosts: ['instagram.com', 'www.instagram.com', 'm.instagram.com'], path: /^\/(reels?|p)\/./ },
    { hosts: ['vk.com', 'www.vk.com', 'm.vk.com', 'vk.ru', 'www.vk.ru', 'm.vk.ru', 'vkvideo.ru', 'www.vkvideo.ru', 'm.vkvideo.ru', 'vkvideo.com'] },
    { hosts: ['soundcloud.com', 'www.soundcloud.com', 'm.soundcloud.com', 'on.soundcloud.com'] },
    { hosts: ['pin.it'] },
    { hosts: ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com', 'mobile.twitter.com'] },
    { hosts: ['twitch.tv', 'www.twitch.tv'], path: /^\/[^/]+\/clip\/./ },
    { hosts: ['coub.com', 'www.coub.com'] }
];

export const isSupportedLink = (link: string): boolean => {
    let url: URL;
    try {
        url = new URL(link);
    } catch {
        return false;
    }

    // Главная страница сервиса без пути и параметров не считается ссылкой на медиа
    if (url.pathname === '/' && !url.search) return false;

    if (url.hostname.endsWith('youtube.com') && url.pathname.startsWith('/watch') && !url.searchParams.get('v')) return false;

    return rules.some(rule => rule.hosts.includes(url.hostname) && (!rule.path || rule.path.test(url.pathname)));
};
