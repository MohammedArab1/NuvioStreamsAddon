const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { createStreamCache } = require('../src/services/streamCache');

test('stores and reads provider streams from the file cache', async () => {
    const cacheDir = await fs.mkdtemp(path.join(os.tmpdir(), 'nuvio-cache-'));
    const cache = createStreamCache({ cacheDir, ttlMs: 60_000, enabled: true });

    try {
        await cache.ensureDir();
        await cache.save('vixsrc', 'movie', '278', [{ url: 'https://example.test/stream.m3u8' }]);
        const streams = await cache.get('vixsrc', 'movie', '278');
        assert.deepEqual(streams, [{ url: 'https://example.test/stream.m3u8' }]);
    } finally {
        await fs.rm(cacheDir, { recursive: true, force: true });
    }
});

test('excludes ShowBox/PStream and expired entries', async () => {
    const cacheDir = await fs.mkdtemp(path.join(os.tmpdir(), 'nuvio-cache-'));
    const cache = createStreamCache({ cacheDir, ttlMs: 60_000, enabled: true });

    try {
        await cache.ensureDir();
        await cache.save('showbox', 'movie', '278', [{ url: 'https://example.test/stream.m3u8' }], 'ok');
        assert.equal(await cache.get('showbox', 'movie', '278'), null);

        await cache.save(
            'vidsrc',
            'movie',
            '278',
            [{ url: 'https://example.test/old.m3u8' }],
            'ok',
            null,
            null,
            null,
            null,
            -1
        );
        assert.equal(await cache.get('vidsrc', 'movie', '278'), null);
    } finally {
        await fs.rm(cacheDir, { recursive: true, force: true });
    }
});

test('hashes user cookies in cache keys', () => {
    const cache = createStreamCache({ cacheDir: os.tmpdir(), ttlMs: 60_000, enabled: true });
    const key = cache.getCacheKey('showbox', 'movie', '278', null, null, 'US', 'ui=secret');
    assert.ok(!key.includes('secret'));
    assert.ok(key.includes('showbox'));
    assert.ok(key.includes('US'));
});
