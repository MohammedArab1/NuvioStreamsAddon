const assert = require('node:assert/strict');
const test = require('node:test');

const {
    buildStream,
    decryptHash,
    encryptQuery,
    formatTitle,
    languageFromLabel,
    qualityFromLabel,
    qualityRank
} = require('../providers/nxsha');
const hlsProxy = require('../utils/hlsProxy');

test('round-trips an encrypted Nxsha request payload', () => {
    const payload = { tmdbId: '27205', imdb_id: '', type: 'movie', season: 0, episode: 0 };
    const decoded = decryptHash(encryptQuery(payload));

    assert.equal(decoded.tmdbId, '27205');
    assert.equal(decoded.type, 'movie');
    assert.equal(decoded.season, 0);
    assert.equal(decoded.episode, 0);
    assert.equal(decoded._req_ts, undefined);
    assert.equal(decoded._req_salt, undefined);
});

test('rejects a malformed Nxsha payload', () => {
    assert.throws(() => decryptHash('not-a-valid-envelope'), /too short|bad decrypt|wrong final/i);
});

test('normalizes Nxsha quality labels', () => {
    assert.equal(qualityFromLabel('[English] - FHD 1080P'), '1080p');
    assert.equal(qualityFromLabel('[Hindi] - HD 720P'), '720p');
    assert.equal(qualityFromLabel('4K HDR'), '4K');
    assert.equal(qualityFromLabel('Hindi'), 'Auto');
    assert.equal(qualityRank('1080p') > qualityRank('720p'), true);
});

test('normalizes Nxsha language labels', () => {
    assert.deepEqual(languageFromLabel('[English] - FHD 1080P'), { code: 'en', name: 'English' });
    assert.deepEqual(languageFromLabel('[Hindi] - HD 720P'), { code: 'hi', name: 'Hindi' });
    assert.deepEqual(languageFromLabel('[Tamil] - HD 720P'), { code: 'ta', name: 'Tamil' });
    assert.deepEqual(languageFromLabel('[OST] - FHD 1080P'), { code: 'und', name: 'Original' });
    assert.deepEqual(languageFromLabel('Unknown'), { code: '', name: '' });
});

test('formats movie and TV titles', () => {
    assert.equal(formatTitle('Inception', 'movie', 1, 1, '2010'), 'Inception (2010)');
    assert.equal(formatTitle('Breaking Bad', 'tv', 1, 1, '2008'), 'Breaking Bad S01E01');
});

test('builds a signed Nxsha HLS proxy stream when an origin is available', () => {
    const upstream = 'https://catflix.alessiorizzo0127.workers.dev/stream/token';
    const stream = buildStream({
        scraper: 'castle',
        source: { url: upstream, label: '[English] - FHD 1080P' },
        title: 'Inception (2010)',
        origin: 'http://localhost:7777'
    });
    const proxyUrl = new URL(stream.url);
    const encodedUrl = proxyUrl.searchParams.get('u');
    const signature = proxyUrl.searchParams.get('s');
    const expiresAt = proxyUrl.searchParams.get('e');

    assert.equal(proxyUrl.pathname, '/proxy/nxsha/file.m3u8');
    assert.equal(Buffer.from(encodedUrl, 'base64url').toString('utf8'), upstream);
    assert.equal(hlsProxy.verifySignature('nxsha', encodedUrl, signature, '', expiresAt), true);
    assert.equal(stream.name, 'Nxsha CastVid - English - 1080p');
    assert.equal(stream.title, 'Inception (2010) • 1080p HLS');
    assert.equal(stream.quality, '1080p');
    assert.equal(stream.language, 'en');
    assert.equal(stream.provider, 'Nxsha');
    assert.equal(stream.type, 'hls');
    assert.equal(stream.behaviorHints.notWebReady, true);
});

test('falls back to direct Nxsha headers without a request origin', () => {
    const stream = buildStream({
        scraper: 'awsind',
        source: { url: 'https://i-cdn-0.quske451vub.com/stream2/token/index.m3u8', label: 'Hindi' },
        title: 'Inception (2010)',
        origin: null
    });

    assert.equal(stream.url, 'https://i-cdn-0.quske451vub.com/stream2/token/index.m3u8');
    assert.equal(stream.name, 'Nxsha AwsPly - Hindi');
    assert.equal(stream.quality, 'Auto');
    assert.equal(stream.headers.Referer, 'https://nxsha.space/');
    assert.equal(stream.behaviorHints.proxyHeaders.request['User-Agent'].includes('Chrome'), true);
});
