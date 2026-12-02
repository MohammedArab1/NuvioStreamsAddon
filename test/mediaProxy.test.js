const assert = require('node:assert/strict');
const test = require('node:test');

const { buildProxyUrl, verifySignature } = require('../utils/mediaProxy');

test('builds a signed Akwam media URL', () => {
    const url = new URL(
        buildProxyUrl('https://addon.example', 'http://cdn.example/video.mp4', {
            referer: 'https://akwam.ss/watch/1'
        })
    );

    assert.equal(url.origin, 'https://addon.example');
    assert.equal(url.pathname, '/proxy/akwam/file.mp4');

    const encodedUrl = url.searchParams.get('u');
    const encodedReferer = url.searchParams.get('r');
    const expiresAt = url.searchParams.get('e');
    const signature = url.searchParams.get('s');

    assert.equal(Buffer.from(encodedUrl, 'base64url').toString('utf8'), 'http://cdn.example/video.mp4');
    assert.equal(Buffer.from(encodedReferer, 'base64url').toString('utf8'), 'https://akwam.ss/watch/1');
    assert.equal(verifySignature(encodedUrl, encodedReferer, expiresAt, signature), true);
    assert.equal(verifySignature(encodedUrl, encodedReferer, expiresAt, 'forged'), false);
});

test('rejects expired Akwam media URLs', () => {
    const url = new URL(buildProxyUrl('https://addon.example', 'http://cdn.example/video.mp4', { ttlMs: -1000 }));
    assert.equal(
        verifySignature(
            url.searchParams.get('u'),
            url.searchParams.get('r') || '',
            url.searchParams.get('e'),
            url.searchParams.get('s')
        ),
        false
    );
});

test('builds a signed ArabSeed media URL with its own preset', () => {
    const url = new URL(
        buildProxyUrl('https://addon.example', 'https://cdn.example/video.mp4', {
            preset: 'arabseed',
            referer: 'https://m.myseed.tv/'
        })
    );

    assert.equal(url.pathname, '/proxy/arabseed/file.mp4');

    const encodedUrl = url.searchParams.get('u');
    const encodedReferer = url.searchParams.get('r');
    const expiresAt = url.searchParams.get('e');
    const signature = url.searchParams.get('s');

    assert.equal(verifySignature(encodedUrl, encodedReferer, expiresAt, signature, 'arabseed'), true);
    assert.equal(verifySignature(encodedUrl, encodedReferer, expiresAt, signature, 'akwam'), false);
});
