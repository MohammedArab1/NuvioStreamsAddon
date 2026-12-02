const assert = require('node:assert/strict');
const test = require('node:test');

const { applyAllStreamFilters, parseQuality, parseSize } = require('../src/services/streamFilters');

test('parses quality and size labels', () => {
    assert.equal(parseQuality('4K'), 2160);
    assert.equal(parseQuality('1080p'), 1080);
    assert.equal(parseQuality('720p'), 720);
    assert.equal(parseQuality('HD'), 720);
    assert.equal(parseQuality('CAM'), 100);
    assert.equal(parseSize('2.5 GB'), 2560);
    assert.equal(parseSize('900 MB'), 900);
    assert.equal(parseSize('unknown'), 0);
});

test('applies quality and codec filters', () => {
    const streams = [
        { quality: '720p', codecs: ['HDR'] },
        { quality: '1080p', codecs: ['DV'] },
        { quality: '2160p', codecs: [] }
    ];

    assert.equal(applyAllStreamFilters(streams, 'Test', '1080', {}).length, 2);
    assert.deepEqual(
        applyAllStreamFilters(streams, 'Test', 'all', { excludeHDR: true }).map((stream) => stream.quality),
        ['1080p', '2160p']
    );
    assert.deepEqual(
        applyAllStreamFilters(streams, 'Test', 'all', { excludeDV: true }).map((stream) => stream.quality),
        ['720p', '2160p']
    );
});
