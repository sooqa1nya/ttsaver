const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { localDownload } = require('../dist/services/local-download');
const { limits, FileTooLargeError } = require('../dist/tools/errors');

test('direct download checks size and content type', async t => {
    const server = http.createServer((request, response) => {
        const html = request.url === '/page';
        response.setHeader('content-type', html ? 'text/html' : 'video/mp4');
        // Без Content-Length: размер виден только по мере скачивания
        response.write('x'.repeat(request.url === '/big' ? 2000 : 100));
        response.end();
    });
    await new Promise(resolve => server.listen(0, resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const previous = limits.maxBytes;
    limits.maxBytes = 1000;
    t.mock.method(console, 'error', () => { });
    t.after(() => { limits.maxBytes = previous; server.close(); });

    const file = await localDownload.download(`${base}/ok`, '.mp4');
    await localDownload.removeFolder(file.folderPath);

    await assert.rejects(localDownload.download(`${base}/big`, '.mp4'), FileTooLargeError);
    await assert.rejects(localDownload.download(`${base}/page`, '.mp4'), /content type/);
});
