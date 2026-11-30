const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const {
    _buildApiUrl,
    _buildProxyHeaders,
    _buildRequestUrl,
    _buildStreamUrl,
    _parseStreamResponse
} = require('../providers/VidZee');

const FIXTURES = path.join(__dirname, 'fixtures', 'vidzee');

function readFixture(name) {
    return JSON.parse(fs.readFileSync(path.join(FIXTURES, name), 'utf8'));
}

test('builds the movie stream endpoint', () => {
    assert.equal(
        _buildApiUrl('278', 'movie'),
        'https://core.vidzee.wtf/streams/movie/278?s=peak&e=0'
    );
});

test('builds the TV stream endpoint with season and episode', () => {
    assert.equal(
        _buildApiUrl('1396', 'tv', 1, 1),
        'https://core.vidzee.wtf/streams/tv/1396/1/1?s=peak&e=0'
    );
});

test('rejects TV requests without season or episode', () => {
    assert.throws(() => _buildApiUrl('1396', 'tv'), /Season and episode/);
    assert.throws(() => _buildApiUrl('1396', 'tv', 1), /Season and episode/);
});

test('parses a movie stream response', () => {
    const parsed = _parseStreamResponse(readFixture('streams-movie-278.json'));

    assert.equal(parsed.language, 'Auto');
    assert.equal(parsed.url, 'https://example.test/vidzee/movie-278.m3u8');
    assert.deepEqual(parsed.headers, {});
});

test('parses a TV stream response', () => {
    const parsed = _parseStreamResponse(readFixture('streams-tv-1396-s1e1.json'));

    assert.equal(parsed.url, 'https://example.test/vidzee/tv-1396-s1e1.m3u8');
});

test('rejects API errors and malformed responses', () => {
    assert.throws(() => _parseStreamResponse({ error: 'Unknown server' }), /Unknown server/);
    assert.throws(() => _parseStreamResponse({}), /valid stream URL/);
    assert.throws(() => _parseStreamResponse(null), /invalid response/);
});

test('routes API requests through a configured proxy', () => {
    const previousProxy = process.env.VIDZEE_PROXY_URL;

    try {
        const apiUrl = 'https://core.vidzee.wtf/streams/movie/278?s=peak&e=0';
        process.env.VIDZEE_PROXY_URL = 'https://proxy.example/?url=';
        assert.equal(
            _buildRequestUrl(apiUrl),
            `https://proxy.example/?url=${encodeURIComponent(apiUrl)}`
        );
    } finally {
        if (previousProxy === undefined) {
            delete process.env.VIDZEE_PROXY_URL;
        } else {
            process.env.VIDZEE_PROXY_URL = previousProxy;
        }
    }
});

test('routes playback through the signed HLS proxy when an addon origin exists', () => {
    const parsed = _parseStreamResponse(readFixture('streams-movie-278.json'));
    const proxiedUrl = _buildStreamUrl(parsed, 'http://localhost:7777');

    assert.match(proxiedUrl, /^http:\/\/localhost:7777\/proxy\/vidzee\/file\.m3u8\?u=/);
    assert.equal(_buildStreamUrl(parsed, null), parsed.url);
});

test('adds the required Origin and Referer proxy headers', () => {
    const headers = _buildProxyHeaders({ 'X-Test': '1' });

    assert.equal(headers['X-Test'], '1');
    assert.equal(headers.Origin, 'https://player.vidzee.wtf');
    assert.equal(headers.Referer, 'https://player.vidzee.wtf/');
    assert.match(headers['User-Agent'], /Mozilla/);
});
