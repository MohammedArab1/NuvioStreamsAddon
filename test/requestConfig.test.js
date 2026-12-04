const assert = require('node:assert/strict');
const test = require('node:test');

const { parseRequestConfig, extractPathParams } = require('../src/http/requestConfig');
const { ValidationError } = require('../src/errors');

test('extracts path parameters before the stream segment', () => {
    assert.deepEqual(extractPathParams('/region=US/providers=showbox/stream/movie/tt0111161.json'), {
        region: 'US',
        providers: 'showbox'
    });
    assert.deepEqual(extractPathParams('/manifest.json'), {});
});

test('prefers path parameters over query parameters', () => {
    const { config } = parseRequestConfig({
        pathname: `/region=US/cookie=${encodeURIComponent('ui=path')}/stream/movie/tt0111161.json`,
        query: { region: 'GB', cookie: 'ui=query' }
    });

    assert.equal(config.region, 'US');
    assert.equal(config.cookie, 'ui=path');
});

test('parses quality, codec, cookie, and provider preferences', () => {
    const query = {
        providers: 'showbox,vidsrc',
        min_qualities: encodeURIComponent(JSON.stringify({ showbox: '1080' })),
        exclude_codecs: encodeURIComponent(JSON.stringify({ showbox: { excludeDV: true } })),
        cookies: encodeURIComponent(JSON.stringify(['ui=one', 'ui=two']))
    };
    const { config } = parseRequestConfig({ pathname: '/stream/movie/tt0111161.json', query });

    assert.equal(config.providers, 'showbox,vidsrc');
    assert.deepEqual(config.minQualities, { showbox: '1080' });
    assert.deepEqual(config.excludeCodecs, { showbox: { excludeDV: true, excludeHDR: false } });
    assert.deepEqual(config.cookies, ['ui=one', 'ui=two']);
});

test('enables canary cache bypass and a loopback playback origin', () => {
    const { config } = parseRequestConfig({
        pathname: '/stream/movie/tt0111161.json',
        query: {},
        headers: {
            'x-canary': '1',
            'x-canary-origin': 'http://127.0.0.1:7777'
        }
    });

    assert.equal(config.bypassCache, true);
    assert.equal(config.canaryOrigin, 'http://127.0.0.1:7777');
});

test('rejects non-loopback canary origins', () => {
    const { config } = parseRequestConfig({
        pathname: '/stream/movie/tt0111161.json',
        query: {},
        headers: {
            'x-canary': '1',
            'x-canary-origin': 'https://example.com'
        }
    });

    assert.equal(config.bypassCache, true);
    assert.equal(config.canaryOrigin, undefined);
});

test('rejects malformed JSON configuration', () => {
    assert.throws(
        () =>
            parseRequestConfig({
                pathname: '/stream/movie/tt0111161.json',
                query: { min_qualities: '%7Bnot-json' }
            }),
        ValidationError
    );
});

test('rejects oversized configuration values', () => {
    assert.throws(
        () =>
            parseRequestConfig({
                pathname: '/stream/movie/tt0111161.json',
                query: { cookie: 'a'.repeat(20 * 1024) }
            }),
        ValidationError
    );
});
