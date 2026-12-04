'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { providerAliases, selectStreams, streamMatchesProvider, streamUrl } = require('../src/runner');

const provider = {
    id: 'akwam',
    label: 'Akwam',
    aliases: ['akwam']
};

test('builds an encoded addon stream URL', () => {
    const url = new URL(
        streamUrl({ addonUrl: 'http://127.0.0.1:7777', accessKey: 'test key' }, provider, {
            type: 'series',
            imdbId: 'tt0903747',
            season: 1,
            episode: 1
        })
    );

    assert.equal(url.pathname, '/stream/series/tt0903747%3A1%3A1.json');
    assert.equal(url.searchParams.get('key'), 'test key');
    assert.equal(url.searchParams.get('providers'), 'akwam');
});

test('matches provider labels and aliases case-insensitively', () => {
    assert.equal(streamMatchesProvider({ provider: 'AKWAM' }, provider), true);
    assert.equal(streamMatchesProvider({ name: 'Akwam 1080p' }, provider), true);
    assert.equal(streamMatchesProvider({ provider: 'Castle' }, provider), false);
    assert.deepEqual([...providerAliases({ id: 'showbox', label: 'ShowBox', aliases: ['PStream'] })].sort(), [
        'pstream',
        'showbox'
    ]);
});

test('filters placeholders, sorts by quality, and caps streams per case', () => {
    const streams = [
        {
            provider: 'Akwam',
            name: 'Akwam 720p',
            url: 'https://cdn.example/720.mp4'
        },
        {
            provider: 'Akwam',
            name: 'Akwam 1080p',
            url: 'https://cdn.example/1080.mp4'
        },
        {
            provider: 'Castle',
            name: 'Castle 4K',
            url: 'https://cdn.example/castle-4k.mp4'
        },
        {
            provider: 'Akwam',
            name: 'Akwam 4K',
            url: 'https://github.com/tapframe/NuvioStreamsAddon#4khdhub-provider'
        },
        {
            provider: 'Akwam',
            name: 'Akwam 480p',
            url: 'https://cdn.example/480.mp4'
        }
    ];

    const selected = selectStreams(streams, provider, { maxStreamsPerCase: 2 });

    assert.deepEqual(
        selected.streams.map((stream) => stream.quality),
        ['1080p', '720p']
    );
    assert.equal(selected.streams.length, 2);
    assert.equal(selected.matchingCount, 3);
});

test('rejects non-http streams and duplicate URLs', () => {
    const selected = selectStreams(
        [
            { provider: 'Akwam', name: 'Akwam 1080p', url: 'ftp://cdn.example/a.mp4' },
            { provider: 'Akwam', name: 'Akwam 720p', url: 'https://cdn.example/a.mp4' },
            { provider: 'Akwam', name: 'Akwam 720p duplicate', url: 'https://cdn.example/a.mp4' }
        ],
        provider,
        { maxStreamsPerCase: 2 }
    );

    assert.equal(selected.streams.length, 1);
    assert.equal(selected.streams[0].quality, '720p');
});
