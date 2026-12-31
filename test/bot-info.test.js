const test = require('node:test');
const assert = require('node:assert');
const { botInfo } = require('../dist/shared/bot-info');
const { showMoreKeyboard } = require('../dist/shared/keyboards');

test('show more leads to the running bot', () => {
    botInfo.username = 'my_test_bot';
    assert.strictEqual(showMoreKeyboard('abc').toJSON().inline_keyboard[0][0].url, 'https://t.me/my_test_bot?start=abc');
});
