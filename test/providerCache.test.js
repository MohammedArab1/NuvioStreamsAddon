const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { createProviderCache, resetForTests } = require('../providers/shared/cache');

test('shared provider cache stores and reads file entries', async () => {
    const cacheDir = await fs.mkdtemp(path.join(os.tmpdir(), 'nuvio-provider-cache-'));
    const cache = createProviderCache('TestProvider');

    try {
        await cache.saveToCache('key', { ok: true }, '', cacheDir);
        assert.deepEqual(await cache.getFromCache('key', '', cacheDir), { ok: true });

        await cache.saveToCache('sub-key', { nested: true }, 'sub', cacheDir);
        assert.deepEqual(await cache.getFromCache('sub-key', 'sub', cacheDir), { nested: true });
        assert.equal(await cache.getFromCache('missing', '', cacheDir), null);
    } finally {
        await fs.rm(cacheDir, { recursive: true, force: true });
        resetForTests();
    }
});

test('shared provider cache respects DISABLE_CACHE', async () => {
    const cacheDir = await fs.mkdtemp(path.join(os.tmpdir(), 'nuvio-provider-cache-'));
    const previous = process.env.DISABLE_CACHE;
    process.env.DISABLE_CACHE = 'true';
    const cache = createProviderCache('TestProvider');

    try {
        await cache.saveToCache('key', { ok: true }, '', cacheDir);
        assert.equal(await cache.getFromCache('key', '', cacheDir), null);
    } finally {
        if (previous === undefined) delete process.env.DISABLE_CACHE;
        else process.env.DISABLE_CACHE = previous;
        await fs.rm(cacheDir, { recursive: true, force: true });
        resetForTests();
    }
});
