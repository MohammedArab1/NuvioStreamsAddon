const assert = require('node:assert/strict');
const test = require('node:test');

const { runWithContext } = require('../src/http/context');
const { _baseTitle, _normalizeTitle, _playableUrl, _proxiedStream, _seasonNumber } = require('../providers/akwam');

test('normalizes Arabic titles and season names', () => {
    assert.equal(_normalizeTitle('باب الحارة'), 'بابالحاره');
    assert.equal(_baseTitle('باب الحارة الموسم الثالث عشر'), 'باب الحارة');
    assert.equal(_seasonNumber('باب الحارة الموسم الاول'), 1);
    assert.equal(_seasonNumber('باب الحارة الموسم الثالث عشر'), 13);
    assert.equal(_seasonNumber('Breaking Bad Season 2'), 2);
});

test('uses HTTP for Akwam CDN hosts with expired TLS', () => {
    assert.equal(
        _playableUrl('https://s302d4.downet.net/download/file.mp4'),
        'http://s302d4.downet.net/download/file.mp4'
    );
    assert.equal(_playableUrl('https://example.com/file.mp4'), 'https://example.com/file.mp4');
});

test('routes Akwam MP4s through the signed media proxy', () => {
    runWithContext({ origin: 'https://addon.example', config: {} }, () => {
        const stream = _proxiedStream({
            url: 'http://cdn.example/video.mp4',
            headers: { Referer: 'https://akwam.ss/watch/1' }
        });
        assert.ok(stream.url.startsWith('https://addon.example/proxy/akwam/file.mp4?'));
        assert.equal(stream.behaviorHints.notWebReady, true);
        assert.equal(stream.headers, undefined);
    });
});
