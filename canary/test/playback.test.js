'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { commandError, headerArgs, inputArgs } = require('../src/playback');

test('forces the DASH demuxer for the VidLink proxy manifest', () => {
    assert.deepEqual(inputArgs('http://127.0.0.1:7777/proxy/vidlink/manifest?u=abc'), ['-f', 'dash']);
    assert.deepEqual(inputArgs('http://127.0.0.1:7777/proxy/vidlink/manifest'), ['-f', 'dash']);
    assert.deepEqual(inputArgs('https://cdn.example/video.mp4'), []);
});

test('passes Stremio proxy headers to ffprobe/ffmpeg', () => {
    assert.deepEqual(
        headerArgs({
            Referer: 'https://movieboxhd.net/',
            'User-Agent': 'NuvioCanary/1.0'
        }),
        ['-headers', 'Referer: https://movieboxhd.net/\r\nUser-Agent: NuvioCanary/1.0\r\n']
    );
    assert.deepEqual(headerArgs(null), []);
    assert.deepEqual(headerArgs({ 'Bad Header': 'x', 'X-Empty': '' }), []);
});

test('strips CRLF from propagated header values', () => {
    assert.deepEqual(headerArgs({ 'X-Test': 'a\r\nInjected: b' }), ['-headers', 'X-Test: a Injected: b\r\n']);
});

test('formats command errors without newlines', () => {
    assert.equal(commandError({ stderr: 'first line\nsecond line', message: 'fallback' }), 'first line second line');
});
