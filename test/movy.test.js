const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const {
    buildApiUrl,
    buildDetailUrl,
    buildSiteParams,
    buildStream,
    decryptSources,
    formatTitle,
    mapSubtitles,
    qualityLabel,
    serverTitle
} = require('../providers/movy');
const hlsProxy = require('../utils/hlsProxy');

const FIXTURE = path.join(__dirname, 'fixtures', 'movy', 'sources.json');

test('decrypts a Movy mvm1 sources payload', () => {
    const fixture = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
    const data = JSON.parse(decryptSources(fixture.encrypted, fixture.seed, fixture.mediaId));

    assert.equal(data.sources.length, fixture.expected.sourceCount);
    assert.deepEqual(
        data.sources.map((source) => source.quality),
        fixture.expected.qualities
    );
    assert.equal(new URL(data.sources[0].url).host, fixture.expected.sourceHost);
    assert.equal(new URL(data.playlist).host, fixture.expected.playlistHost);
    assert.equal(data.subtitles.length, fixture.expected.subtitleCount);
});

test('normalizes Movy quality and server labels', () => {
    assert.equal(qualityLabel('2160p'), '4K');
    assert.equal(qualityLabel('1080p'), '1080p');
    assert.equal(qualityLabel('720p'), '720p');
    assert.equal(qualityLabel('4K'), '4K');
    assert.equal(qualityLabel('Multi'), 'Unknown');
    assert.equal(serverTitle('miami'), 'Miami');
    assert.equal(serverTitle('boise'), 'Boise');
});

test('formats movie and TV titles', () => {
    assert.equal(formatTitle('Inception', 'movie', 1, 1, '2010'), 'Inception (2010)');
    assert.equal(formatTitle('Breaking Bad', 'tv', 1, 1, '2008'), 'Breaking Bad S01E01');
});

test('builds Movy detail and source API URLs', () => {
    assert.equal(buildDetailUrl('27205', 'movie'), 'https://www.movy.sx/movie/27205');
    assert.equal(buildDetailUrl('1396', 'tv'), 'https://www.movy.sx/tv/1396');

    const apiUrl = new URL(
        buildApiUrl('miami', {
            title: 'Inception',
            mediaType: 'movie',
            year: 2010,
            totalSeasons: 0,
            episodeId: 1,
            seasonId: 1,
            tmdbId: 27205,
            imdbId: 'tt1375666'
        })
    );
    assert.equal(apiUrl.origin + apiUrl.pathname, 'https://api.wecollege.net/miami/sources');
    assert.equal(apiUrl.searchParams.get('title'), 'Inception');
    assert.equal(apiUrl.searchParams.get('mediaType'), 'movie');
    assert.equal(apiUrl.searchParams.get('tmdbId'), '27205');
    assert.equal(apiUrl.searchParams.get('enc'), '2');
});

test('builds TV and movie site parameters', () => {
    const detail = {
        title: 'Breaking Bad',
        year: 2008,
        imdbId: 'tt0903747',
        totalSeasons: 5
    };
    assert.deepEqual(buildSiteParams({ mediaType: 'tv', tmdbId: '1396', detail, seasonNum: 1, episodeNum: 1 }), {
        title: 'Breaking Bad',
        mediaType: 'tv',
        year: 2008,
        totalSeasons: 5,
        episodeId: 1,
        seasonId: 1,
        tmdbId: 1396,
        imdbId: 'tt0903747'
    });
    assert.equal(
        buildSiteParams({ mediaType: 'movie', tmdbId: '27205', detail, seasonNum: null, episodeNum: null })
            .totalSeasons,
        0
    );
});

test('maps and deduplicates Movy subtitles', () => {
    assert.deepEqual(
        mapSubtitles([
            { language: 'en', display: 'English', url: 'https://subs.example/en.vtt' },
            { language: 'ar', label: 'Arabic', file: 'https://subs.example/ar.vtt' },
            { language: 'en', display: 'English', url: 'https://subs.example/en.vtt' }
        ]),
        [
            { url: 'https://subs.example/en.vtt', language: 'en', name: 'English' },
            { url: 'https://subs.example/ar.vtt', language: 'ar', name: 'Arabic' }
        ]
    );
});

test('builds a signed Movy HLS proxy stream when an origin is available', () => {
    const upstream = 'https://moon.goldenkite.top/vd/token/index-s1080p-v1-a1.m3u8?s=s1.1796417494.4.test';
    const stream = buildStream({
        server: 'miami',
        url: upstream,
        quality: '1080p',
        title: 'Inception (2010)',
        origin: 'http://localhost:7777',
        subtitles: []
    });
    const proxyUrl = new URL(stream.url);
    const encodedUrl = proxyUrl.searchParams.get('u');
    const signature = proxyUrl.searchParams.get('s');
    const expiresAt = proxyUrl.searchParams.get('e');

    assert.equal(proxyUrl.pathname, '/proxy/movy/file.m3u8');
    assert.equal(Buffer.from(encodedUrl, 'base64url').toString('utf8'), upstream);
    assert.equal(hlsProxy.verifySignature('movy', encodedUrl, signature, '', expiresAt), true);
    assert.equal(stream.name, 'Movy Miami - 1080p');
    assert.equal(stream.title, 'Inception (2010) • 1080p HLS');
    assert.equal(stream.quality, '1080p');
    assert.equal(stream.provider, 'Movy');
    assert.equal(stream.type, 'hls');
    assert.equal(stream.behaviorHints.notWebReady, true);
});

test('falls back to direct Movy headers without a request origin', () => {
    const stream = buildStream({
        server: 'boise',
        url: 'https://moon.goldenkite.top/vd/token/index-s720p-v1-a1.m3u8',
        quality: '720p',
        title: 'Inception (2010)',
        origin: null,
        subtitles: []
    });

    assert.equal(stream.url, 'https://moon.goldenkite.top/vd/token/index-s720p-v1-a1.m3u8');
    assert.equal(stream.headers['User-Agent'], 'okhttp/4.12.0');
    assert.equal(stream.headers.Referer, 'https://www.movy.sx/');
    assert.equal(stream.behaviorHints.proxyHeaders.request['User-Agent'], 'okhttp/4.12.0');
});
