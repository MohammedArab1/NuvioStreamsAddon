const assert = require('node:assert/strict');
const test = require('node:test');

const {
    assertSafeObject,
    normalizeCookies,
    normalizeExcludeCodecs,
    normalizeMinQualities,
    normalizeProviders,
    normalizeRegion,
    parseJsonObject,
    safeDecode,
    validateStreamParams
} = require('../src/http/validation');
const { ValidationError } = require('../src/errors');

test('rejects prototype-pollution keys in config objects', () => {
    const dangerous = JSON.parse('{"__proto__":{"polluted":true}}');
    assert.throws(() => assertSafeObject(dangerous), ValidationError);
    assert.throws(() => parseJsonObject('{"__proto__":{"polluted":true}}'), ValidationError);
});

test('rejects arrays where a JSON object is required', () => {
    assert.throws(() => parseJsonObject('["not","an","object"]'), ValidationError);
});

test('rejects oversized and malformed encoded values', () => {
    assert.throws(() => safeDecode('a'.repeat(9000), { field: 'config' }), ValidationError);
    assert.throws(() => safeDecode('%E0%A4%A', { field: 'config' }), ValidationError);
});

test('normalizes regions, providers, and quality preferences', () => {
    assert.equal(normalizeRegion('us'), 'US');
    assert.throws(() => normalizeRegion('USA'), ValidationError);
    assert.equal(normalizeProviders('ShowBox, VidSrc,showbox'), 'showbox,vidsrc');
    assert.deepEqual(normalizeMinQualities('{"ShowBox":"1080","VidSrc":720,"bad key":"4k"}'), {
        showbox: '1080',
        vidsrc: '720'
    });
    assert.deepEqual(normalizeExcludeCodecs('{"ShowBox":{"excludeDV":true,"excludeHDR":false}}'), {
        showbox: { excludeDV: true, excludeHDR: false }
    });
});

test('normalizes cookie arrays and drops invalid entries', () => {
    assert.deepEqual(normalizeCookies('[" ui=abc ","",42,"ui=def"]'), ['ui=abc', 'ui=def']);
    assert.throws(() => normalizeCookies('{"cookie":"ui=abc"}'), ValidationError);
});

test('validates supported Stremio stream IDs', () => {
    assert.deepEqual(validateStreamParams('movie', 'tt0111161'), { type: 'movie', id: 'tt0111161' });
    assert.deepEqual(validateStreamParams('series', 'tt0944947:1:1'), {
        type: 'series',
        id: 'tt0944947:1:1'
    });
    assert.deepEqual(validateStreamParams('movie', 'tmdb:278'), { type: 'movie', id: 'tmdb:278' });
    assert.throws(() => validateStreamParams('catalog', 'tt0111161'), ValidationError);
    assert.throws(() => validateStreamParams('movie', '../etc/passwd'), ValidationError);
    assert.throws(() => validateStreamParams('movie', 'tt0111161:1'), ValidationError);
});
