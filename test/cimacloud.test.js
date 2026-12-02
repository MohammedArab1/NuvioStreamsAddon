const assert = require('node:assert/strict');
const test = require('node:test');

const { runWithContext } = require('../src/http/context');
const { _isDirect, _normalize, _proxiedStream } = require('../providers/cimacloud');

test('normalizes Arabic and English titles for matching', () => {
    assert.equal(_normalize('The Blue Elephant'), 'theblueelephant');
    assert.equal(_normalize('الفيل الأزرق'), 'الفيلالأزرق');
});

test('recognizes direct media URLs', () => {
    assert.equal(_isDirect('https://cdn.example/movie.m3u8?token=1'), true);
    assert.equal(_isDirect('https://cdn.example/movie.mp4'), true);
    assert.equal(_isDirect('https://cdn.example/embed/123'), false);
});

test('uses a signed proxy for HLS when a request origin exists', () => {
    runWithContext({ origin: 'https://addon.example', config: {} }, () => {
        const stream = _proxiedStream({
            url: 'https://cdn.example/movie.m3u8?token=1',
            headers: { Referer: 'https://player.example/' }
        });
        assert.ok(stream.url.startsWith('https://addon.example/proxy/cimacloud/'));
        assert.equal(stream.behaviorHints.notWebReady, true);
    });
});

test('falls back to behaviorHints.proxyHeaders without an origin', () => {
    const stream = _proxiedStream({
        url: 'https://cdn.example/movie.m3u8',
        headers: { Referer: 'https://player.example/' }
    });
    assert.equal(stream.url, 'https://cdn.example/movie.m3u8');
    assert.equal(stream.behaviorHints.notWebReady, true);
    assert.deepEqual(stream.behaviorHints.proxyHeaders.request, {
        Referer: 'https://player.example/'
    });
});
