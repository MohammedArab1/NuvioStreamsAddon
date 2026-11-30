const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const {
    _buildMobileHeaders,
    _extractSlug,
    _formatQuality,
    _mapPlaybackStreams,
    _normalizeTitle,
    _signRequest,
    _titleSimilarity
} = require('../providers/moviebox');

const FIXTURES = path.join(__dirname, 'fixtures', 'moviebox');

function readFixture(name) {
    return JSON.parse(fs.readFileSync(path.join(FIXTURES, name), 'utf8'));
}

const DUNE_SUBJECT = {
    title: 'Dune: Part Two',
    language: 'English',
    releaseDate: '2024-03-01',
    detailSlug: 'dune-part-two-6JZW2ZXFsn',
    resourceDetectors: []
};

test('extracts the detail slug from a detail URL', () => {
    assert.equal(
        _extractSlug('https://movie-box.co/detail/dune-part-two-6JZW2ZXFsn?x=1'),
        'dune-part-two-6JZW2ZXFsn'
    );
    assert.equal(_extractSlug(''), '');
});

test('normalizes bracketed dub titles for matching', () => {
    assert.equal(
        _normalizeTitle('The Shawshank Redemption [Hindi] (1994)'),
        'the shawshank redemption'
    );
    assert.equal(_normalizeTitle('Dune: Part Two [Hindi]'), 'dune part two');
});

test('scores identical titles highest', () => {
    assert.equal(
        _titleSimilarity('the shawshank redemption', 'the shawshank redemption'),
        1
    );
    assert.ok(
        _titleSimilarity('the shawshank redemption', 'the godfather') < 0.5
    );
});

test('formats resolutions as quality labels', () => {
    assert.equal(_formatQuality('1080'), '1080p');
    assert.equal(_formatQuality('480'), '480p');
    assert.equal(_formatQuality(''), 'Unknown');
});

test('signs mobile API requests deterministically for a fixed timestamp', () => {
    const key = '76iRl07s0xSN9jqmEWAt79EBJZulIQIsV64FZr2O';
    const url = 'https://api.aoneroom.com/wefeed-mobile-bff/subject-api/search';
    const body = '{"keyword":"test"}';
    const first = _signRequest(key, url, 'POST', body, 1700000000000);
    const second = _signRequest(key, url, 'POST', body, 1700000000000);

    assert.match(first.xTrSignature, /^1700000000000\|2\|[A-Za-z0-9+/=]+$/);
    assert.match(first.xClientToken, /^1700000000000,[a-f0-9]{32}$/);
    assert.equal(first.xTrSignature, second.xTrSignature);
});

test('builds mobile headers with region and auth token', () => {
    const url = 'https://api.aoneroom.com/wefeed-mobile-bff/subject-api/search';
    const headers = _buildMobileHeaders(url, 'POST', '{}', 'test-token');

    assert.match(headers['x-tr-signature'], /\|2\|/);
    assert.match(headers['x-client-token'], /^\d+,[a-f0-9]{32}$/);
    assert.equal(headers.Authorization, 'Bearer test-token');
    assert.equal(headers['x-forwarded-for'], '49.36.83.1');
    assert.ok(headers['x-client-info'].includes('com.community.oneroom'));

    const bootstrapHeaders = _buildMobileHeaders(url);
    assert.equal(bootstrapHeaders.Authorization, undefined);
});

test('maps H5 MP4 streams to Stremio streams', () => {
    const streams = _mapPlaybackStreams(readFixture('h5-play-dune.json'), DUNE_SUBJECT);

    assert.equal(streams.length, 2);
    assert.deepEqual(streams.map((stream) => stream.quality), ['480p', '360p']);
    assert.equal(streams[0].name, 'MovieBox - 480p');
    assert.match(streams[0].title, /Dune: Part Two/);
    assert.match(streams[0].title, /727 MB/);
    assert.equal(streams[0].behaviorHints.notWebReady, true);
    assert.equal(
        streams[0].behaviorHints.proxyHeaders.request.Referer,
        'https://movieboxhd.net/'
    );
});

test('falls back to embedded movie resources when H5 has no streams', () => {
    const subject = {
        ...DUNE_SUBJECT,
        resourceDetectors: [
            {
                resolutionList: [
                    {
                        resolution: 1080,
                        size: '1601400593',
                        resourceLink: 'https://cdn.example.test/shawshank-1080.mp4'
                    },
                    {
                        resolution: 480,
                        size: '319595029',
                        resourceLink: 'https://cdn.example.test/shawshank-480.mp4'
                    }
                ]
            }
        ]
    };

    const streams = _mapPlaybackStreams({ streams: [] }, subject);

    assert.equal(streams.length, 2);
    assert.deepEqual(streams.map((stream) => stream.quality), ['1080p', '480p']);
    assert.equal(streams[0].provider, 'MovieBox');
});
