const assert = require('node:assert/strict');
const test = require('node:test');

const {
    getStreamFlixStreams,
    _buildStream,
    _formatSize,
    _getBases,
    _movieUrl,
    _normalizeTitle,
    _pickMovie
} = require('../providers/streamflix');

const ITEMS = [
    {
        tmdb: '27205',
        moviename: 'Inception',
        movieyear: '2010',
        movielink: 'movies/2010/inception.mkv',
        isTV: false
    },
    {
        tmdb: '1396',
        moviename: 'Breaking Bad',
        movieyear: '2008',
        movielink: 'tv/breaking-bad.mkv',
        isTV: true
    },
    {
        tmdb: '999',
        moviename: 'Inception 2',
        movieyear: '2020',
        movielink: 'movies/2020/inception2.mkv',
        isTV: false
    }
];

test('normalizes StreamFlix titles', () => {
    assert.equal(_normalizeTitle('Inception (2010)'), 'inception 2010');
});

test('picks movies by TMDB ID and rejects TV rows', () => {
    assert.equal(_pickMovie(ITEMS, '27205', 'Ignored', 2010).moviename, 'Inception');
    assert.equal(_pickMovie(ITEMS, '0', 'Inception', 2010).moviename, 'Inception');
    assert.equal(_pickMovie(ITEMS, '1396', 'Breaking Bad', 2008), null);
});

test('builds mirror URLs and defaults to the live s1/s2/s3 bases', () => {
    assert.equal(
        _movieUrl('https://s1.streamflixserver.site/', 'movies/2010/inception.mkv'),
        'https://s1.streamflixserver.site/movies/2010/inception.mkv'
    );
    const bases = _getBases();
    assert.ok(bases.includes('https://s1.streamflixserver.site/'));
    assert.ok(bases.includes('https://s2.streamflixserver.site/'));
});

test('formats StreamFlix sizes and mirror streams', () => {
    assert.equal(_formatSize(497185263), '474 MB');
    assert.equal(_formatSize(2 * 1024 * 1024 * 1024), '2.00 GB');

    const stream = _buildStream(ITEMS[0], 1, '474 MB');
    assert.equal(stream.name, 'StreamFlix Mirror 2 - 720p');
    assert.equal(stream.type, 'mkv');
    assert.ok(stream.title.includes('Mirror 2'));
    assert.equal(stream.behaviorHints.notWebReady, true);
});

test('returns no streams for TV without touching the catalogue', async () => {
    assert.deepEqual(await getStreamFlixStreams('1396', 'tv', 1, 1, 'Breaking Bad', 2008), []);
});
