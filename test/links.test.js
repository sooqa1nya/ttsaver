const test = require('node:test');
const assert = require('node:assert');
const { searchLinks } = require('../dist/tools/search-links');
const { chunk } = require('../dist/tools/chunk');

test('supported links are found', () => {
    for (const text of [
        'https://instagram.com/reel/abc',
        'tiktok.com/@a/video/1',
        'https://www.youtube.com/watch?v=abc&list=xyz',
        'https://youtube.com/shorts/abc',
        'youtu.be/abc',
        'см. https://x.com/a/status/1.',
        'https://soundcloud.com/artist/track',
        'https://on.soundcloud.com/abc',
        'https://vk.com/video-1_2',
        'https://vk.com/clips-1?z=clip-1_2',
        'https://vm.tiktok.com/abc/',
        'https://coub.com/view/abc'
    ]) assert.ok(searchLinks(text), text);
});

test('other links, channels and playlists are ignored', () => {
    for (const text of [
        'https://netflix.com/title/1',
        'https://dropbox.com/s/a',
        'https://youtube.com/',
        'https://youtube.com/@channel',
        'https://youtube.com/playlist?list=abc',
        'https://youtube.com/watch?list=abc',
        'https://soundcloud.com/artist',
        'https://soundcloud.com/artist/sets/x',
        'https://soundcloud.com/artist/tracks',
        'https://vk.com/videos-1',
        'https://vkvideo.ru/playlist/-1_2',
        'https://tiktok.com/@user'
    ]) assert.strictEqual(searchLinks(text), null, text);
});

test('chunk splits large sets', () => {
    assert.deepStrictEqual(chunk([...Array(41).keys()]).map(part => part.length), [10, 10, 10, 10, 1]);
});
