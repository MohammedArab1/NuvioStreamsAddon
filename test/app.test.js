const assert = require('node:assert/strict');
const test = require('node:test');

const { createApp } = require('../src/app');
const { loadConfig } = require('../src/config');
const { buildProxyUrl } = require('../utils/hlsProxy');

const baseManifest = {
    id: 'org.example.test',
    version: '1.0.0',
    name: 'Test Addon',
    description: 'Test addon',
    resources: ['stream'],
    types: ['movie', 'series'],
    idPrefixes: ['tt'],
    catalogs: [],
    behaviorHints: { configurable: true }
};

const fakeAddon = {
    manifest: baseManifest,
    get: async () => ({ streams: [] })
};

function withEnv(key, value, fn) {
    const previous = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
    return Promise.resolve()
        .then(fn)
        .finally(() => {
            if (previous === undefined) delete process.env[key];
            else process.env[key] = previous;
        });
}

async function startApp() {
    const config = loadConfig({});
    const app = createApp({ config, addonInterface: fakeAddon });
    const server = await new Promise((resolve) => {
        const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
    });
    const { port } = server.address();
    return { server, base: `http://127.0.0.1:${port}` };
}

function closeServer(server) {
    return new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections?.();
    });
}

test('serves the manifest with protocol CORS and a public cache policy', async () => {
    await withEnv('ADDON_ACCESS_KEY', undefined, async () => {
        const { server, base } = await startApp();
        try {
            const response = await fetch(`${base}/manifest.json`);
            assert.equal(response.status, 200);
            assert.equal(response.headers.get('access-control-allow-origin'), '*');
            assert.equal(response.headers.get('cache-control'), 'public, max-age=300');
            assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
            const manifest = await response.json();
            assert.equal(manifest.id, baseManifest.id);
            assert.equal(manifest.logo, `${base}/assets/logo.svg`);
        } finally {
            await closeServer(server);
        }
    });
});

test('requires the key for stream and API routes in key mode', async () => {
    const key = 'k'.repeat(32);
    await withEnv('ADDON_ACCESS_KEY', key, async () => {
        const { server, base } = await startApp();
        try {
            const stream = await fetch(`${base}/stream/movie/tt0111161.json`);
            assert.equal(stream.status, 401);
            assert.equal(stream.headers.get('access-control-allow-origin'), '*');

            const api = await fetch(`${base}/api/region-status`);
            assert.equal(api.status, 401);

            const manifest = await fetch(`${base}/manifest.json`);
            assert.equal(manifest.status, 200);
            assert.equal(manifest.headers.get('cache-control'), 'no-store');
            const root = await manifest.json();
            assert.equal(root.behaviorHints.configurationRequired, true);

            const invalid = await fetch(
                `${base}/${encodeURIComponent(JSON.stringify({ key: 'wrong-key' }))}/manifest.json`
            );
            assert.equal(invalid.status, 401);

            const encodedConfig = encodeURIComponent(JSON.stringify({ key }));
            const configured = await fetch(`${base}/${encodedConfig}/manifest.json`);
            assert.equal(configured.status, 200);
            const configuredManifest = await configured.json();
            assert.equal(configuredManifest.behaviorHints.configurationRequired, undefined);
            assert.equal(configuredManifest.behaviorHints.configurable, undefined);

            const configuredStream = await fetch(`${base}/${encodedConfig}/stream/movie/tt0111161.json`);
            assert.equal(configuredStream.status, 200);
            assert.deepEqual(await configuredStream.json(), { streams: [] });

            const invalidStream = await fetch(`${base}/${encodedConfig}/stream/movie/not-an-id.json`);
            assert.equal(invalidStream.status, 400);

            const encodedSeries = await fetch(`${base}/${encodedConfig}/stream/series/tt0111161%3A1%3A1.json`);
            assert.equal(encodedSeries.status, 200);
            assert.deepEqual(await encodedSeries.json(), { streams: [] });

            const configure = await fetch(`${base}/configure`);
            assert.equal(configure.status, 200);
            assert.match(await configure.text(), /Addon access key/);

            const directIndex = await fetch(`${base}/index.html`, { redirect: 'manual' });
            assert.equal(directIndex.status, 302);
            assert.equal(directIndex.headers.get('location'), '/configure');
        } finally {
            await closeServer(server);
        }
    });
});

test('accepts a key query parameter for API routes', async () => {
    const key = 'k'.repeat(32);
    await withEnv('ADDON_ACCESS_KEY', key, async () => {
        const { server, base } = await startApp();
        try {
            const response = await fetch(`${base}/api/region-status?key=${encodeURIComponent(key)}`);
            assert.equal(response.status, 200);
            assert.deepEqual(await response.json(), {
                regionAvailability: {},
                usedFallback: null,
                lastRequestedRegion: null
            });
        } finally {
            await closeServer(server);
        }
    });
});

test('rejects private and expired proxy URLs', async () => {
    await withEnv('ADDON_ACCESS_KEY', undefined, async () => {
        const { server, base } = await startApp();
        try {
            const privateUrl = buildProxyUrl(base, 'vidzee', 'http://127.0.0.1:7777/private', 'm3u8');
            const privateResponse = await fetch(privateUrl);
            assert.equal(privateResponse.status, 400);

            const expiredUrl = buildProxyUrl(base, 'vidzee', 'https://example.com/video.m3u8', 'm3u8', {
                ttlMs: -1000
            });
            const expiredResponse = await fetch(expiredUrl);
            assert.equal(expiredResponse.status, 403);
        } finally {
            await closeServer(server);
        }
    });
});

test('rate-limits API requests', async () => {
    const key = 'k'.repeat(32);
    await withEnv('ADDON_ACCESS_KEY', key, async () => {
        const { server, base } = await startApp();
        try {
            let lastStatus = 0;
            for (let index = 0; index < 35; index += 1) {
                const response = await fetch(`${base}/api/region-status?key=${encodeURIComponent(key)}`);
                lastStatus = response.status;
            }
            assert.equal(lastStatus, 429);
        } finally {
            await closeServer(server);
        }
    });
});

test('serves the self-contained landing page with enforced CSP', async () => {
    await withEnv('ADDON_ACCESS_KEY', undefined, async () => {
        const { server, base } = await startApp();
        try {
            const response = await fetch(`${base}/`);
            assert.equal(response.status, 200);
            assert.match(response.headers.get('content-type'), /text\/html/);
            const csp = response.headers.get('content-security-policy') || '';
            assert.match(csp, /script-src 'self'/);
            assert.ok(!csp.includes('unsafe-inline'));
            assert.equal(response.headers.get('content-security-policy-report-only'), null);
            const html = await response.text();
            assert.match(html, /Nuvio Streams/);
            assert.ok(!html.includes('ElfHosted'));
            assert.ok(!/<script(?![^>]*\bsrc=)/i.test(html));
            assert.ok(!/\sstyle=/i.test(html));

            const asset = await fetch(`${base}/assets/logo.svg`);
            assert.equal(asset.status, 200);
        } finally {
            await closeServer(server);
        }
    });
});

test('returns JSON 404s and serves the configure page', async () => {
    await withEnv('ADDON_ACCESS_KEY', undefined, async () => {
        const { server, base } = await startApp();
        try {
            const missing = await fetch(`${base}/does-not-exist`);
            assert.equal(missing.status, 404);
            assert.match(missing.headers.get('content-type'), /application\/json/);

            const configure = await fetch(`${base}/configure`);
            assert.equal(configure.status, 200);
            assert.match(configure.headers.get('content-type'), /text\/html/);
        } finally {
            await closeServer(server);
        }
    });
});
