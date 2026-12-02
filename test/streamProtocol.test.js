const assert = require('node:assert/strict');
const test = require('node:test');

const { normalizeStream, normalizeStreams } = require('../src/protocol/stream');

test('normalizes names and enforces proxyHeaders/notWebReady', () => {
    const stream = normalizeStream({
        url: 'https://example.test/stream.m3u8',
        behaviorHints: { proxyHeaders: { request: { Referer: 'https://example.test' } } }
    });

    assert.equal(stream.name, 'Unknown provider');
    assert.equal(stream.title, 'Unknown provider');
    assert.equal(stream.behaviorHints.notWebReady, true);
});

test('drops objects without a playable locator', () => {
    assert.equal(normalizeStream({ name: 'No URL' }), null);
    assert.deepEqual(normalizeStreams([{ name: 'No URL' }, { url: 'https://example.test/a.mp4' }]).length, 1);
});

test('keeps non-url locators', () => {
    assert.equal(normalizeStream({ infoHash: 'abc', name: 'Torrent' }).name, 'Torrent');
});
