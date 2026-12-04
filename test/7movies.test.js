const assert = require('node:assert/strict');
const test = require('node:test');

const {
    buildApiUrl,
    buildPlaybackHeaders,
    formatSize,
    formatTitle,
    mapApiStreams,
    mapSubtitles,
    qualityLabel
} = require('../providers/7movies');

test('normalizes 7Movies quality keys', () => {
    assert.equal(qualityLabel('2160'), '4K');
    assert.equal(qualityLabel('1080'), '1080p');
    assert.equal(qualityLabel('720'), '720p');
    assert.equal(qualityLabel('480'), '480p');
    assert.equal(qualityLabel('4K'), '4K');
    assert.equal(qualityLabel('unexpected'), 'Unknown');
});

test('formats movie and TV titles', () => {
    assert.equal(formatTitle('Inception', 'movie', 1, 1, '2010'), 'Inception (2010)');
    assert.equal(formatTitle('Breaking Bad', 'tv', 1, 1, '2008'), 'Breaking Bad S01E01');
});

test('builds movie and TV API URLs from the encrypted ID', () => {
    assert.equal(buildApiUrl('encrypted-id', 'movie', 1, 1), 'https://vidlink.pro/api/b/movie/encrypted-id');
    assert.equal(buildApiUrl('encrypted-id', 'tv', 2, 5), 'https://vidlink.pro/api/b/tv/encrypted-id/2/5');
});

test('uses the okhttp media user agent for the bcdn CDN', () => {
    const headers = buildPlaybackHeaders(
        { headers: { Referer: 'https://vidlink.pro/', Origin: 'https://vidlink.pro' } },
        { headers: {} }
    );
    assert.equal(headers['User-Agent'], 'okhttp/4.12.0');
    assert.equal(headers.Referer, 'https://vidlink.pro/');
    assert.equal(headers.Origin, 'https://vidlink.pro');
});

test('maps API qualities into sorted direct MP4 streams', () => {
    const streams = mapApiStreams(
        {
            stream: {
                captions: [{ language: 'English', url: 'https://subs.example/en.vtt' }],
                qualities: {
                    480: {
                        type: 'mp4',
                        url: 'https://bcdn.example/480.mp4',
                        size: '888312785'
                    },
                    1080: {
                        type: 'mp4',
                        url: 'https://bcdn.example/1080.mp4',
                        size: '2414667149'
                    }
                }
            }
        },
        { title: 'Inception', mediaType: 'movie', yearHint: '2010' }
    );

    assert.equal(streams.length, 2);
    assert.equal(streams[0].quality, '1080p');
    assert.equal(streams[0].name, '7Movies - 1080p');
    assert.equal(streams[0].title, 'Inception (2010) • MP4');
    assert.equal(streams[0].size, '2.25 GB');
    assert.equal(streams[0].provider, '7Movies');
    assert.equal(streams[0].type, 'mp4');
    assert.equal(streams[0].headers['User-Agent'], 'okhttp/4.12.0');
    assert.equal(streams[0].behaviorHints.notWebReady, true);
    assert.equal(streams[0].behaviorHints.proxyHeaders.request['User-Agent'], 'okhttp/4.12.0');
    assert.deepEqual(streams[0].subtitles, [{ url: 'https://subs.example/en.vtt', language: 'en', name: 'English' }]);
    assert.equal(streams[1].quality, '480p');
});

test('keeps HLS qualities labeled as HLS', () => {
    const streams = mapApiStreams(
        {
            stream: {
                qualities: {
                    720: { type: 'hls', url: 'https://cdn.example/720.m3u8' }
                }
            }
        },
        { title: 'Breaking Bad', mediaType: 'tv', seasonNum: 1, episodeNum: 1 }
    );

    assert.equal(streams.length, 1);
    assert.equal(streams[0].type, 'hls');
    assert.equal(streams[0].title, 'Breaking Bad S01E01 • HLS');
});

test('maps subtitle language names and deduplicates URLs', () => {
    const subtitles = mapSubtitles([
        { language: 'Arabic', url: 'https://subs.example/ar.vtt' },
        { language: 'Arabic', url: 'https://subs.example/ar.vtt' },
        { language: 'en', url: 'https://subs.example/en.vtt' },
        { language: 'French', url: null }
    ]);

    assert.deepEqual(subtitles, [
        { url: 'https://subs.example/ar.vtt', language: 'ar', name: 'Arabic' },
        { url: 'https://subs.example/en.vtt', language: 'en', name: 'en' }
    ]);
});

test('formats byte sizes and ignores invalid values', () => {
    assert.equal(formatSize('888312785'), '847 MB');
    assert.equal(formatSize(2414667149), '2.25 GB');
    assert.equal(formatSize(null), null);
    assert.equal(formatSize('nope'), null);
});
