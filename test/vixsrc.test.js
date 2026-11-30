const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const {
    _buildPlaylistUrl,
    _extractEmbedData,
    _parseM3U8Playlist
} = require('../providers/vixsrc');

const FIXTURES = path.join(__dirname, 'fixtures', 'vixsrc');

function readFixture(name) {
    return fs.readFileSync(path.join(FIXTURES, name), 'utf8');
}

test('extracts master playlist metadata from a movie embed page', () => {
    const embedData = _extractEmbedData(readFixture('embed-movie-278.html'));

    assert.ok(embedData);
    assert.equal(embedData.token, 'fixture-token');
    assert.equal(embedData.expires, '9999999999');
    assert.match(embedData.url, /\/playlist\/776028$/);
});

test('extracts master playlist metadata from a TV embed page', () => {
    const embedData = _extractEmbedData(readFixture('embed-tv-1396-s1e1.html'));

    assert.ok(embedData);
    assert.equal(embedData.token, 'fixture-token');
    assert.equal(embedData.expires, '9999999999');
    assert.match(embedData.url, /\/playlist\/278687$/);
});

test('builds a tokenized playlist URL without mutating the original', () => {
    const embedData = {
        token: 'fixture-token',
        expires: '9999999999',
        url: 'https://vixsrc.to/playlist/776028'
    };

    const playlistUrl = new URL(_buildPlaylistUrl(embedData));

    assert.equal(playlistUrl.origin, 'https://vixsrc.to');
    assert.equal(playlistUrl.pathname, '/playlist/776028');
    assert.equal(playlistUrl.searchParams.get('token'), 'fixture-token');
    assert.equal(playlistUrl.searchParams.get('expires'), '9999999999');
});

test('parses video renditions and audio tracks from the master playlist', () => {
    const playlistUrl = 'https://vixsrc.to/playlist/776028?token=fixture-token&expires=9999999999';
    const { streams, audioTracks } = _parseM3U8Playlist(
        readFixture('master-movie-278.m3u8'),
        playlistUrl
    );

    assert.equal(streams.length, 2);
    assert.deepEqual(streams.map((stream) => stream.quality), ['720p', '480p']);
    assert.ok(streams.every((stream) => stream.url.startsWith('https://')));
    assert.equal(audioTracks.length, 2);
    assert.deepEqual(
        audioTracks.map((track) => track.language).sort(),
        ['eng', 'ita']
    );
});

test('returns null for pages without master playlist metadata', () => {
    assert.equal(_extractEmbedData('<html><body>No player here</body></html>'), null);
});
