const test = require('node:test');
const assert = require('node:assert');
const { TelegramError } = require('gramio');

// Подменяем Telegram, Redis и способы скачивания
const stub = (name, exports) => {
    const file = require.resolve(`../dist/${name}`);
    require.cache[file] = { id: file, filename: file, loaded: true, exports };
};

let calls = [], methods = [], store = new Map(), failWith = null;
const send = name => async params => {
    const error = failWith?.(params);
    if (error) throw error;
    calls.push([name, params]);
    return { photo: [{ file_id: 'small' }, { file_id: 'big' }] };
};

stub('services/telegram-api', {
    sendPhoto: send('photo'), sendVideo: send('video'), sendAudio: send('audio'), sendAnimation: send('gif'),
    sendMessage: async () => { },
    editMedia: async params => { calls.push(['edit', params]); },
    sendMediaGroup: async params => {
        assert.ok(params.media.length >= 2 && params.media.length <= 10);
        calls.push(['group', params]);
        return params.media.map(() => ({ photo: [{ file_id: 'big' }] }));
    }
});
stub('services/redis', { redis: { get: async key => store.get(key) ?? null, set: async (key, value) => { store.set(key, value); } } });
stub('tools/get-methods', { getMethods: () => methods });

const { deliverToChat, deliverToInline } = require('../dist/tools/media');

const photos = count => Array.from({ length: count }, (_, i) => ({ type: 'photo', url: `u${i}` }));
const telegramError = (error_code, description, parameters) => new TelegramError({ ok: false, error_code, description, parameters }, 'sendPhoto', {});
const sentCount = () => calls.reduce((sum, [, params]) => sum + (params.media?.length ?? 1), 0);
const options = { chat_id: 1 };

test.beforeEach(() => { calls = []; store = new Map(); failWith = null; });

test('large sets are sent in parts and repeated from cache', async () => {
    for (const count of [1, 10, 11, 20, 30, 41]) {
        store = new Map();
        let downloads = 0;
        methods = [async () => { downloads++; return photos(count); }];

        for (let i = 0; i < 2; i++) {
            calls = [];
            await deliverToChat('link', 1, options);
            assert.strictEqual(sentCount(), count);
        }
        assert.strictEqual(downloads, 1);
    }
});

test('partial inline cache is completed in chat', async () => {
    let downloads = 0;
    methods = [async () => { downloads++; return photos(30); }];

    await deliverToInline('link', 1, 'inline');
    await deliverToInline('link', 1, 'inline');
    assert.strictEqual(downloads, 1);
    assert.ok(calls.at(-1)[1].reply_markup);

    calls = [];
    await deliverToChat('link', 1, options);
    assert.strictEqual(downloads, 2);
    assert.strictEqual(sentCount(), 30);
});

test('rate limit is retried, permission error does not try other methods', async () => {
    let limited = false;
    methods = [async () => photos(1)];
    failWith = () => limited ? null : (limited = true, telegramError(429, 'Too Many Requests', { retry_after: 0 }));
    await deliverToChat('a', 1, options);
    assert.strictEqual(calls.length, 1);

    let fallbacks = 0;
    methods = [async () => photos(1), async () => { fallbacks++; return photos(1); }];
    failWith = () => telegramError(403, 'Forbidden: bot was blocked by the user');
    await assert.rejects(deliverToChat('b', 1, options));
    assert.strictEqual(fallbacks, 0);
});

test('one download per user and three in total', async () => {
    let running = 0, max = 0;
    methods = [async () => {
        max = Math.max(max, ++running);
        await new Promise(resolve => setTimeout(resolve, 20));
        running--;
        return photos(1);
    }];

    await Promise.all(['1', '2', '3'].map(link => deliverToChat(link, 1, options)));
    assert.strictEqual(max, 1);

    max = 0;
    await Promise.all([1, 2, 3, 4, 5].map(user => deliverToChat(`user-${user}`, user, options)));
    assert.strictEqual(max, 3);
});
