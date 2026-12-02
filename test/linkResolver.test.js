const assert = require('node:assert/strict');
const cheerio = require('cheerio');
const test = require('node:test');

const { defaultTryInstantDownload, followRedirectToFilePage, resolveSidToRedirect } = require('../utils/linkResolver');

test('rejects private redirect targets before making a request', async () => {
    let called = false;
    await assert.rejects(
        () =>
            followRedirectToFilePage({
                redirectUrl: 'http://127.0.0.1:7777/private',
                get: async () => {
                    called = true;
                    return { data: '' };
                }
            }),
        /blocked host/
    );
    assert.equal(called, false);
});

test('rejects private SID URLs before creating a session', async () => {
    let called = false;
    await assert.rejects(
        () =>
            resolveSidToRedirect({
                sidUrl: 'http://169.254.169.254/latest/meta-data',
                createSession: async () => {
                    called = true;
                    return { get: async () => ({ data: '' }), post: async () => ({ data: '' }) };
                }
            }),
        /blocked host/
    );
    assert.equal(called, false);
});

test('drops direct links that point at private hosts', async () => {
    const $ = cheerio.load('<a href="http://127.0.0.1:7777/private">Instant Download</a>');
    const result = await defaultTryInstantDownload($, {
        post: async () => ({ data: { url: 'https://example.test/file.mp4' } }),
        origin: 'https://example.test'
    });
    assert.equal(result, null);
});
