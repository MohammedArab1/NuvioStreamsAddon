'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { hostOf, isPlaceholderStream, qualityFrom, redactText, redactUrl } = require('../src/util');

test('redacts URL queries and signed parameters', () => {
    assert.equal(
        redactUrl('https://cdn.example/video.m3u8?token=secret&expires=123'),
        'https://cdn.example/video.m3u8'
    );
    assert.equal(
        redactText('failed https://cdn.example/video.mp4?token=secret key=secret'),
        'failed https://cdn.example/video.mp4 key=***'
    );
    assert.equal(redactText('Authorization: Bearer abc.def'), 'Authorization: Bearer ***');
    assert.equal(redactText('Cookie: ui=secret; session=abc'), 'Cookie: ui=***; session=***');
});

test('normalizes quality labels', () => {
    assert.equal(qualityFrom('2160p HDR'), '4K');
    assert.equal(qualityFrom('1080p WEB-DL'), '1080p');
    assert.equal(qualityFrom('720p'), '720p');
    assert.equal(qualityFrom('unknown'), 'unknown');
});

test('detects 4KHDHub placeholders', () => {
    assert.equal(
        isPlaceholderStream({
            name: '4KHDHub - Wide Content Available',
            url: 'https://example.com'
        }),
        true
    );
    assert.equal(
        isPlaceholderStream({
            name: 'Akwam',
            url: 'https://github.com/tapframe/NuvioStreamsAddon#4khdhub-provider'
        }),
        true
    );
    assert.equal(isPlaceholderStream({ name: 'Akwam', url: 'https://cdn.example/video.mp4' }), false);
});

test('extracts a safe host name', () => {
    assert.equal(hostOf('https://cdn.example:8443/video.mp4?token=secret'), 'cdn.example:8443');
    assert.equal(hostOf('not a url'), 'unknown-host');
});
