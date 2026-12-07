const assert = require('node:assert/strict');
const test = require('node:test');

const { loadAdapter, hasAdapter } = require('../providers/loader');

const ACTIVE_ADAPTERS = [
    'cimacloud',
    'akwam',
    'arabseed',
    'vidlink',
    'castle',
    'vegamovies',
    'streamflix',
    'vixsrc',
    'vidzee',
    'moviebox',
    '7movies',
    'movy',
    'nxsha',
    'nocturne',
    'vidrock',
    'hdhub4u',
    '4khdhub',
    'moviesdrive',
    'vidsrc',
    'showbox'
];
const BLOCKED_ADAPTERS = ['soapertv', 'mp4hydra', 'uhdmovies', 'moviesmod', 'topmovies'];

test('loads an adapter for every active provider', () => {
    for (const id of ACTIVE_ADAPTERS) {
        assert.equal(hasAdapter(id), true, id);
        const entry = loadAdapter(id);
        assert.equal(entry.provider.id, id);
        assert.equal(entry.adapter.id, id);
        assert.equal(typeof entry.adapter.getStreams, 'function');
        assert.equal(entry.adapter.supports.movie, true);
    }
});

test('loads adapters for blocked providers too', () => {
    for (const id of BLOCKED_ADAPTERS) {
        assert.equal(hasAdapter(id), true, id);
        assert.equal(loadAdapter(id).adapter.id, id);
    }
    assert.equal(hasAdapter('unknown-provider'), false);
});

test('vidsrc adapter transforms grouped results into stream objects', () => {
    const { adapter } = loadAdapter('vidsrc');
    const streams = adapter._transformResults([
        {
            name: 'VidSrc',
            referer: 'https://player.example/',
            streams: [
                { quality: '1280x720', url: 'https://cdn.example/720.m3u8' },
                { quality: 'Auto', url: 'https://cdn.example/auto.m3u8' }
            ]
        }
    ]);

    assert.equal(streams.length, 2);
    assert.equal(streams[0].quality, '720p');
    assert.equal(streams[0].provider, 'VidSrc');
    assert.deepEqual(streams[0].headers, { referer: 'https://player.example/' });
    assert.equal(streams[1].quality, 'Auto');
});
