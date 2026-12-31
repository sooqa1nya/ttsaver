const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const stub = (name, exports) => {
    const file = require.resolve(name);
    require.cache[file] = { id: file, filename: file, loaded: true, exports };
};

let output = '';
stub('youtube-dl-exec', { youtubeDl: async () => output });
const sent = [];
const answer = { video: { file_id: 'v' } };
stub('../dist/services/telegram-api', {
    sendVideo: async params => { sent.push(params); return answer; },
    sendAnimation: async params => { sent.push(params); return { animation: { file_id: 'g' } }; },
    sendMediaGroup: async params => { sent.push(params); return params.media.map(() => answer); },
    sendMessage: async () => { }
});
stub('../dist/services/redis', { redis: { get: async () => null, set: async () => { } } });
let files = [];
stub('../dist/tools/get-methods', { getMethods: () => [async () => files] });

const { ytdl } = require('../dist/services/yt-dlp');
const { probeVideo } = require('../dist/tools/video-meta');
const { deliverToChat } = require('../dist/tools/media');
const { FileTooLargeError } = require('../dist/tools/errors');

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ttsaver-'));
const video = path.join(folder, 'video.mp4');
execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=s=180x320:d=2', '-pix_fmt', 'yuv420p', video]);
test.after(() => fs.rmSync(folder, { recursive: true, force: true }));

test('size skip and empty result are different errors', async () => {
    for (const line of [
        '\r[download] File is larger than max-filesize (9 bytes > 1 bytes). Aborting.',
        '[download] x does not pass filter (filesize<?1 & filesize_approx<?1), skipping ..'
    ]) {
        output = line;
        await assert.rejects(ytdl.download('https://youtu.be/x'), FileTooLargeError);
    }

    output = '[instagram] x: Downloading 0 items';
    await assert.rejects(ytdl.download('https://youtu.be/x'), error => !(error instanceof FileTooLargeError));
});

test('video size and duration are read and sent', async () => {
    const expected = { width: 180, height: 320, duration: 2 };
    assert.deepStrictEqual(await probeVideo(video), expected);

    files = [{ type: 'video', url: 'file-object', path: video }];
    await deliverToChat('one', 1, { chat_id: 1 });
    assert.partialDeepStrictEqual(sent.at(-1), { ...expected, supports_streaming: true });

    files = [files[0], files[0]];
    await deliverToChat('two', 1, { chat_id: 1 });
    for (const item of sent.at(-1).media) assert.partialDeepStrictEqual(item, { ...expected, supports_streaming: true });
});

test('twitter gif is sent as animation', async () => {
    const source = path.join(folder, 'gif.mp4');
    fs.copyFileSync(video, source);
    output = `FILE:${source}\thttps://video.twimg.com/tweet_video/abc.mp4`;
    files = await ytdl.download('https://x.com/a/status/1');
    assert.strictEqual(files[0].type, 'gif');

    await deliverToChat('gif', 1, { chat_id: 1 });
    assert.ok(sent.at(-1).animation);
    assert.strictEqual(sent.at(-1).width, 180);

    output = `FILE:${video}\thttps://video.twimg.com/ext_tw_video/abc.mp4`;
    assert.strictEqual((await ytdl.download('https://x.com/a/status/2'))[0].type, 'video');
});

test('unreadable video is still sent', async t => {
    t.mock.method(console, 'error', () => { });
    assert.deepStrictEqual(await probeVideo(path.join(folder, 'missing.mp4')), {});
});
