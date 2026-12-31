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
        'см. https://x.com/a/status/1.'
    ]) assert.ok(searchLinks(text), text);
});

test('other links, channels and playlists are ignored', () => {
    for (const text of [
        'https://netflix.com/title/1',
        'https://dropbox.com/s/a',
        'https://youtube.com/',
        'https://youtube.com/@channel',
        'https://youtube.com/playlist?list=abc',
        'https://youtube.com/watch?list=abc'
    ]) assert.strictEqual(searchLinks(text), null, text);
});

test('chunk splits large sets', () => {
    assert.deepStrictEqual(chunk([...Array(41).keys()]).map(part => part.length), [10, 10, 10, 10, 1]);
});
