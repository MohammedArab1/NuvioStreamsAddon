const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const {
    buildApiUrl,
    buildStream,
    formatTitle,
    getNocturneStreams,
    isMediaPlaylist,
    mapServerEntries,
    parseMasterPlaylist,
    qualityLabel
} = require('../providers/nocturne');
const hlsProxy = require('../utils/hlsProxy');

const FIXTURE_DIR = path.join(__dirname, 'fixtures', 'nocturne');
const MASTER = fs.readFileSync(path.join(FIXTURE_DIR, 'master.m3u8'), 'utf8');
const MEDIA = fs.readFileSync(path.join(FIXTURE_DIR, 'media.m3u8'), 'utf8');
const SERVERS = fs.readFileSync(path.join(FIXTURE_DIR, 'servers.json'), 'utf8');

test('normalizes Nocturne quality labels', () => {
    assert.equal(qualityLabel(2160), '4K');
    assert.equal(qualityLabel(1440), '1440p');
    assert.equal(qualityLabel(1080), '1080p');
    assert.equal(qualityLabel(720), '720p');
    assert.equal(qualityLabel(480), '480p');
    assert.equal(qualityLabel(358), '360p');
    assert.equal(qualityLabel(240), '240p');
    assert.equal(qualityLabel(null), 'Auto');
});

test('formats movie and TV titles', () => {
    assert.equal(formatTitle('Inception', 'movie', 1, 1, '2010'), 'Inception (2010)');
    assert.equal(formatTitle('Breaking Bad', 'tv', 1, 1, '2008'), 'Breaking Bad S01E01');
});

test('builds movie and TV server lookup URLs', () => {
    assert.equal(buildApiUrl('27205', 'movie'), 'https://nocturne.rip/api/s/s1?tmdb=27205&type=movie');
    assert.equal(buildApiUrl('1396', 'tv', 1, 2), 'https://nocturne.rip/api/s/s1?tmdb=1396&type=tv&season=1&episode=2');
});

test('parses the master playlist into quality variants', () => {
    const variants = parseMasterPlaylist(MASTER);

    assert.deepEqual(
        variants.map((variant) => variant.quality),
        ['4K', '1080p', '720p', '480p']
    );
    assert.equal(variants[0].url, 'https://nocturne.rip/api/playing/abc123/~4k.m3u8?s=s1.1796707187.4.test');
    assert.match(variants[1].url, /~1080-high\.m3u8/);
});

test('detects a media playlist with no variant stream', () => {
    assert.equal(isMediaPlaylist(MEDIA), true);
    assert.equal(isMediaPlaylist(MASTER), false);
    assert.deepEqual(parseMasterPlaylist(MEDIA), []);
});

test('maps and deduplicates relative server URLs', () => {
    const entries = mapServerEntries(JSON.parse(SERVERS));

    assert.equal(entries.length, 1);
    assert.equal(entries[0].name, 'River');
    assert.equal(entries[0].url, 'https://nocturne.rip/api/playing/abc123/~master.m3u8?s=s1.1796707187.4.test');
});

test('builds a Nocturne HLS stream with playback headers', () => {
    const stream = buildStream({
        serverName: 'River',
        url: 'https://nocturne.rip/api/playing/abc123/~1080.m3u8?s=s1.test',
        quality: '1080p',
        title: 'Inception (2010)'
    });

    assert.equal(stream.name, 'Nocturne River - 1080p');
    assert.equal(stream.title, 'Inception (2010) • 1080p HLS');
    assert.equal(stream.provider, 'Nocturne');
    assert.equal(stream.type, 'hls');
    assert.equal(stream.headers.Referer, 'https://nocturne.rip/');
    assert.equal(stream.headers.Origin, 'https://nocturne.rip');
    assert.equal(stream.behaviorHints.notWebReady, true);
    assert.equal(stream.behaviorHints.proxyHeaders.request.Referer, 'https://nocturne.rip/');
});

test('builds a signed Nocturne HLS proxy stream when an origin is available', () => {
    const upstream = 'https://nocturne.rip/api/playing/abc123/~1080.m3u8?s=s1.test';
    const stream = buildStream({
        serverName: 'River',
        url: upstream,
        quality: '1080p',
        title: 'Inception (2010)',
        origin: 'http://localhost:7777'
    });
    const proxyUrl = new URL(stream.url);
    const encodedUrl = proxyUrl.searchParams.get('u');
    const signature = proxyUrl.searchParams.get('s');
    const expiresAt = proxyUrl.searchParams.get('e');

    assert.equal(proxyUrl.pathname, '/proxy/nocturne/file.m3u8');
    assert.equal(Buffer.from(encodedUrl, 'base64url').toString('utf8'), upstream);
    assert.equal(hlsProxy.verifySignature('nocturne', encodedUrl, signature, '', expiresAt), true);
    assert.equal(stream.behaviorHints.notWebReady, true);
    assert.equal(stream.headers, undefined);
});

test('resolves Nocturne streams end-to-end', async () => {
    const originalFetch = global.fetch;
    global.fetch = async (url) => {
        const target = String(url);
        if (target.includes('/api/s/s1?')) {
            return new Response(SERVERS, {
                status: 200,
                headers: { 'content-type': 'application/json' }
            });
        }
        if (target.includes('/api/playing/abc123/~master.m3u8')) {
            return new Response(MASTER, {
                status: 200,
                headers: { 'content-type': 'application/vnd.apple.mpegurl' }
            });
        }
        return new Response('not found', { status: 404 });
    };

    try {
        const streams = await getNocturneStreams('27205', 'movie', null, null, 'Inception', '2010');

        assert.deepEqual(
            streams.map((stream) => stream.quality),
            ['4K', '1080p', '720p', '480p']
        );
        assert.equal(streams[0].provider, 'Nocturne');
        assert.equal(streams[0].name, 'Nocturne River - 4K');
        assert.match(streams[0].url, /^https:\/\/nocturne\.rip\/api\/playing\//);
    } finally {
        global.fetch = originalFetch;
    }
});
