const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');

const { runWithContext } = require('../src/http/context');
const {
    _buildStreams,
    _decryptCastle,
    _extractCipher,
    _findBestRow,
    _formatSize,
    _normalizeQuality,
    _normalizeTitle
} = require('../providers/castle');

test('decrypts Castle AES-CBC responses with the suffix-derived key', () => {
    const keyBytes = Buffer.from('0123456789abcdef', 'utf8');
    const securityKey = keyBytes.toString('base64');
    const plaintext = JSON.stringify({ code: 200, data: { videoUrl: 'https://example/video.m3u8' } });

    const cipher = crypto.createCipheriv('aes-128-cbc', keyBytes, keyBytes);
    const encrypted = Buffer.concat([cipher.update(Buffer.from(plaintext, 'utf8')), cipher.final()]).toString('base64');

    assert.equal(_decryptCastle(encrypted, securityKey), plaintext);
});

test('extracts cipher text from JSON and raw responses', () => {
    assert.equal(_extractCipher('{"code":200,"data":"abc"}'), 'abc');
    assert.equal(_extractCipher('xyz'), 'xyz');
});

test('normalizes Castle titles, qualities, and sizes', () => {
    assert.equal(_normalizeTitle('Breaking Bad'), 'breaking bad');
    assert.equal(_normalizeTitle('Inception (2010)'), 'inception 2010');
    assert.equal(_normalizeQuality('HD 720P'), '720p');
    assert.equal(_normalizeQuality('FHD 1080P'), '1080p');
    assert.equal(_normalizeQuality('SD 480P'), '480p');
    assert.equal(_formatSize(598688055), '571 MB');
});

test('matches Castle rows by title, type, and year', () => {
    const rows = [
        { id: 1, title: 'Inception', movieType: 2, publishTime: Date.UTC(2010, 6, 16) },
        { id: 2, title: 'Inception 2', movieType: 2 },
        { id: 3, title: 'Inception', movieType: 1 }
    ];

    assert.equal(_findBestRow(rows, ['Inception'], 2010, 'movie').id, 1);
    assert.equal(_findBestRow(rows, ['Inception'], 2010, 'tv').id, 3);
    assert.equal(_findBestRow(rows, ['Unknown'], 2010, 'movie'), null);
});

test('builds proxied Castle HLS streams and subtitles', () => {
    const videoData = {
        code: 200,
        data: {
            videoUrl: 'https://img1.hscow.com/hls/test/720/index.m3u8',
            videos: [{ resolution: 2, resolutionDescription: 'HD 720P', size: 598688055 }],
            subtitles: [{ url: 'https://example/sub.vtt', abbreviate: 'en', title: 'English' }]
        }
    };

    const direct = _buildStreams(videoData, { title: 'Inception', year: 2010 }, 'movie', null, null, 2, null);
    assert.equal(direct.length, 1);
    assert.equal(direct[0].quality, '720p');
    assert.equal(direct[0].size, '571 MB');
    assert.equal(direct[0].subtitles[0].lang, 'en');
    assert.equal(direct[0].url, videoData.data.videoUrl);
    assert.equal(direct[0].behaviorHints.proxyHeaders.request.DNT, '1');

    const tamil = _buildStreams(videoData, { title: 'Inception', year: 2010 }, 'movie', null, null, 2, 'Tamil');
    assert.equal(tamil[0].title, 'Inception (2010) • Tamil');

    runWithContext({ origin: 'https://addon.example', config: {} }, () => {
        const proxied = _buildStreams(videoData, { title: 'Inception', year: 2010 }, 'movie', null, null, 2, null);
        assert.ok(proxied[0].url.startsWith('https://addon.example/proxy/castle/file.m3u8?'));
        assert.equal(proxied[0].behaviorHints.notWebReady, true);
    });
});
