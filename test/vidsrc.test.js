const assert = require('node:assert/strict');
const test = require('node:test');

const {
    _buildEmbedUrl,
    _buildStreamApiUrl,
    _formatQuality,
    _parseId,
    _parseMasterPlaylist,
    _parseTokenText,
    _parseWindowConfig
} = require('../providers/vidsrcextractor');

test('parses movie and TV IDs', () => {
    assert.deepEqual(_parseId('tt0111161', 'movie'), { imdbId: 'tt0111161' });
    assert.deepEqual(_parseId('tt0903747:1:2', 'series'), {
        imdbId: 'tt0903747',
        season: 1,
        episode: 2
    });
    assert.throws(() => _parseId('278', 'movie'), /Invalid IMDb ID/);
    assert.throws(() => _parseId('tt0903747', 'series'), /season and episode/);
});

test('builds the new vidsrc.sh embed URLs', () => {
    assert.equal(
        _buildEmbedUrl('tt0111161', 'movie'),
        'https://vidsrc.sh/embed/movie/tt0111161'
    );
    assert.equal(
        _buildEmbedUrl('tt0903747:1:2', 'series'),
        'https://vidsrc.sh/embed/tv/tt0903747/1-2'
    );
});

test('extracts window.CFG and window.CONFIG objects', () => {
    const html = `
        <script>window.CFG = {"metaApi":"https://data.vidsrc.sh/api.php?type=movie&imdb=tt0111161","playerUrl":"/embed/player/movie/tt0111161?vs=abc"};</script>
        <script>window.CONFIG = {"api":"https://data.vidsrc.sh/api.php?type=movie&imdb=tt0111161&stream_urls","apiToken":"token-value","season":null};</script>
    `;

    assert.deepEqual(_parseWindowConfig(html, 'window.CFG'), {
        metaApi: 'https://data.vidsrc.sh/api.php?type=movie&imdb=tt0111161',
        playerUrl: '/embed/player/movie/tt0111161?vs=abc'
    });

    const config = _parseWindowConfig(html, 'window.CONFIG');
    assert.equal(config.apiToken, 'token-value');
    assert.equal(config.api, 'https://data.vidsrc.sh/api.php?type=movie&imdb=tt0111161&stream_urls');
});

test('builds movie and TV stream API URLs', () => {
    assert.equal(
        _buildStreamApiUrl({ api: 'https://data.vidsrc.sh/api.php?type=movie&imdb=tt0111161&stream_urls' }, {}),
        'https://data.vidsrc.sh/api.php?type=movie&imdb=tt0111161&stream_urls'
    );

    const tvUrl = new URL(_buildStreamApiUrl(
        { streamBase: 'https://data.vidsrc.sh/api.php?type=tv&imdb=tt0903747' },
        { season: 1, episode: 2 }
    ));
    assert.equal(tvUrl.searchParams.get('season'), '1');
    assert.equal(tvUrl.searchParams.get('episode'), '2');
    assert.equal(tvUrl.searchParams.get('stream_urls'), '1');
});

test('parses master playlists and sorts by resolution', () => {
    const playlist = [
        '#EXTM3U',
        '#EXT-X-STREAM-INF:BANDWIDTH=917230,RESOLUTION=640x358',
        'low/index.m3u8',
        '#EXT-X-STREAM-INF:BANDWIDTH=5145364,RESOLUTION=1920x1072',
        '/pl/hash/high',
        '#EXT-X-STREAM-INF:BANDWIDTH=3281926,RESOLUTION=1280x714',
        'https://cdn.example.test/mid.m3u8'
    ].join('\n');

    const variants = _parseMasterPlaylist(
        playlist,
        'https://willowandwisp.space/pl/hash?token=abc'
    );

    assert.deepEqual(variants.map(variant => variant.quality), ['1080p', '720p', '360p']);
    assert.equal(variants[0].url, 'https://willowandwisp.space/pl/hash/high');
    assert.equal(variants[1].url, 'https://cdn.example.test/mid.m3u8');
    assert.equal(variants[2].url, 'https://willowandwisp.space/pl/low/index.m3u8');
});

test('normalizes quality labels', () => {
    assert.equal(_formatQuality(2160), '2160p');
    assert.equal(_formatQuality(1072), '1080p');
    assert.equal(_formatQuality(720), '720p');
    assert.equal(_formatQuality(480), '480p');
    assert.equal(_formatQuality(0), 'Auto');
});

test('parses plain and JSON token responses', () => {
    assert.equal(_parseTokenText('plain-token'), 'plain-token');
    assert.equal(_parseTokenText('{"token":"json-token"}'), 'json-token');
    assert.equal(_parseTokenText('"quoted-token"'), 'quoted-token');
    assert.equal(_parseTokenText(''), '');
});
