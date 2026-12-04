const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const {
    buildApiUrl,
    buildStream,
    decryptStreamUrl,
    formatTitle,
    qualityFromPlaylist,
    qualityFromUrl
} = require('../providers/vidrock');
const hlsProxy = require('../utils/hlsProxy');

const FIXTURE = path.join(__dirname, 'fixtures', 'vidrock', 'stream.json');

test('decrypts a VidRock AES-256-GCM stream URL', () => {
    const fixture = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
    assert.equal(decryptStreamUrl(fixture.encrypted), fixture.plaintext);
});

test('reads quality from HSCow path segments', () => {
    assert.equal(qualityFromUrl('https://img1.hscow.com/hls_mps/example/480/index_287.m3u8?token=test'), '480p');
    assert.equal(qualityFromUrl('https://img1.hscow.com/hls_mps/example/720/index_287.m3u8?token=test'), '720p');
    assert.equal(qualityFromUrl('https://cdn.example.test/movie/token/bigtits.m3u8'), null);
});

test('chooses the highest resolution from a master playlist', () => {
    const playlist = [
        '#EXTM3U',
        '#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080',
        '1080.m3u8',
        '#EXT-X-STREAM-INF:BANDWIDTH=3000000,RESOLUTION=1280x720',
        '720.m3u8',
        '#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360',
        '360.m3u8'
    ].join('\n');

    assert.equal(qualityFromPlaylist(playlist), '1080p');
});

test('formats movie and TV titles', () => {
    assert.equal(formatTitle('Inception', 'movie', 1, 1, '2010'), 'Inception (2010)');
    assert.equal(formatTitle('Breaking Bad', 'tv', 1, 1, '2008'), 'Breaking Bad S01E01');
});

test('builds movie and TV API URLs', () => {
    assert.equal(buildApiUrl('27205', 'movie', 1, 1), 'https://vidrock.net/api/movie/27205');
    assert.equal(buildApiUrl('1396', 'tv', 1, 1), 'https://vidrock.net/api/tv/1396/1/1');
});

test('uses the signed HLS proxy when an origin is available', () => {
    const upstream = 'https://planetaryodyssey.xyz/movie/token/bigtits.m3u8';
    const stream = buildStream({
        serverName: 'Nova',
        url: upstream,
        quality: '1080p',
        language: 'Hindi',
        title: 'Inception (2010)',
        origin: 'http://localhost:7777'
    });
    const proxyUrl = new URL(stream.url);
    const encodedUrl = proxyUrl.searchParams.get('u');
    const signature = proxyUrl.searchParams.get('s');
    const expiresAt = proxyUrl.searchParams.get('e');

    assert.equal(proxyUrl.pathname, '/proxy/vidrock/file.m3u8');
    assert.equal(Buffer.from(encodedUrl, 'base64url').toString('utf8'), upstream);
    assert.equal(hlsProxy.verifySignature('vidrock', encodedUrl, signature, '', expiresAt), true);
    assert.equal(stream.quality, '1080p');
    assert.match(stream.title, /Inception \(2010\).*Hindi/);
    assert.equal(stream.behaviorHints.notWebReady, true);
});

test('falls back to proxy headers without a request origin', () => {
    const stream = buildStream({
        serverName: 'Nova',
        url: 'https://planetaryodyssey.xyz/movie/token/bigtits.m3u8',
        quality: '1080p',
        language: null,
        title: 'Inception (2010)',
        origin: null
    });

    assert.equal(stream.url, 'https://planetaryodyssey.xyz/movie/token/bigtits.m3u8');
    assert.equal(stream.headers.Referer, 'https://vidrock.net/');
    assert.equal(stream.behaviorHints.proxyHeaders.request.Origin, 'https://vidrock.net');
});
