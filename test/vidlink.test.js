const assert = require('node:assert/strict');
const test = require('node:test');

const { runWithContext } = require('../src/http/context');
const {
    _apiUrl,
    _buildSurgeUrl,
    _formatQuality,
    _formatSize,
    _formatTitle,
    _proxiedOrDirect,
    _requestReferer
} = require('../providers/vidlink');

test('builds the VidLink API URL for movies and TV', () => {
    assert.equal(_apiUrl('encrypted', 'movie'), 'https://vidlink.pro/api/b/movie/encrypted?multiLang=0');
    assert.equal(_apiUrl('encrypted', 'tv', 1, 2), 'https://vidlink.pro/api/b/tv/encrypted/1/2?multiLang=0');
});

test('builds the signed surge URL from the DASH playlist and cookie', () => {
    const cookie = 'Edge-Cache-Cookie=urlprefix=abc:sign=def:t=123';
    const url = _buildSurgeUrl('https://sbcdn7.hakunaymatata.com/low/480p/19953712/v1/1089045/index.mpd', cookie);

    assert.ok(url.startsWith('https://surge.flooderrr.store/sacdn/low/480p/19953712/v1/1089045/index.mpd?'));
    const parsed = new URL(url);
    assert.equal(parsed.searchParams.get('host'), 'https://sbcdn7.hakunaymatata.com');
    assert.equal(Buffer.from(parsed.searchParams.get('sc'), 'base64url').toString('utf8'), cookie);
});

test('formats VidLink qualities, sizes, titles, and referers', () => {
    assert.equal(_formatQuality(['480']), '480p');
    assert.equal(_formatQuality(['1080']), '1080p');
    assert.equal(_formatQuality(['2160']), '4K');
    assert.equal(_formatQuality([]), '480p');

    assert.equal(_formatSize('721582775'), '688 MB');
    assert.equal(_formatSize(null), null);

    assert.equal(_formatTitle('Inception', 'movie', null, null, 2010), 'Inception (2010)');
    assert.equal(_formatTitle('Breaking Bad', 'tv', 1, 1, 2008), 'Breaking Bad S01E01');
    assert.equal(_requestReferer('27205', 'movie'), 'https://vidlink.pro/movie/27205');
    assert.equal(_requestReferer('1396', 'tv', 1, 1), 'https://vidlink.pro/tv/1396/1/1');
});

test('returns a signed DASH proxy URL when a request origin exists', () => {
    const stream = {
        name: 'VidLink - 480p',
        url: 'https://surge.flooderrr.store/sacdn/low/480p/x/index.mpd'
    };

    runWithContext({ origin: 'https://addon.example', config: {} }, () => {
        const proxied = _proxiedOrDirect(
            stream,
            'https://surge.flooderrr.store/sacdn/low/480p/x/index.mpd',
            'https://addon.example'
        );
        assert.ok(proxied.url.startsWith('https://addon.example/proxy/vidlink/manifest?'));
        assert.equal(proxied.behaviorHints.notWebReady, true);
        assert.equal(proxied.headers, undefined);
    });

    const direct = _proxiedOrDirect(stream, stream.url, null);
    assert.equal(direct.url, stream.url);
    assert.equal(direct.behaviorHints.proxyHeaders.request.Referer, 'https://vidlink.pro/');
});
