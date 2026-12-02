const assert = require('node:assert/strict');
const test = require('node:test');

const { normalizeQualityLabel, normalizeSizeLabel } = require('../providers/shared/parse');

test('normalizes resolution and quality labels', () => {
    assert.equal(normalizeQualityLabel('1280x720'), '720p');
    assert.equal(normalizeQualityLabel('1920X1080'), '1080p');
    assert.equal(normalizeQualityLabel('4K'), '4K');
    assert.equal(normalizeQualityLabel(''), 'Auto');
});

test('normalizes optional size labels', () => {
    assert.equal(normalizeSizeLabel(' 2.5 GB '), '2.5 GB');
    assert.equal(normalizeSizeLabel('Unknown size'), null);
    assert.equal(normalizeSizeLabel(null), null);
});
