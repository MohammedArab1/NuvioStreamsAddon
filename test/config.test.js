const assert = require('node:assert/strict');
const test = require('node:test');

const { loadConfig } = require('../src/config');

const productionEnv = {
    NODE_ENV: 'production',
    PORT: '7777',
    HLS_PROXY_SECRET: 'h'.repeat(32),
    ADDON_ACCESS_KEY: 'k'.repeat(32)
};

test('loads a valid production configuration', () => {
    const config = loadConfig(productionEnv);
    assert.equal(config.port, 7777);
    assert.equal(config.isProduction, true);
    assert.equal(config.hlsProxySecret.length, 32);
    assert.equal(config.addonAccessKey.length, 32);
});

test('requires the proxy secret in production', () => {
    assert.throws(() => loadConfig({ ...productionEnv, HLS_PROXY_SECRET: '' }), /HLS_PROXY_SECRET/);
});

test('requires auth unless explicitly disabled in production', () => {
    assert.throws(() => loadConfig({ ...productionEnv, ADDON_ACCESS_KEY: '' }), /ADDON_ACCESS_KEY/);
    const config = loadConfig({
        ...productionEnv,
        ADDON_ACCESS_KEY: '',
        ALLOW_UNAUTHENTICATED: 'true'
    });
    assert.equal(config.allowUnauthenticated, true);
});

test('rejects unsafe trust-proxy and invalid base URLs', () => {
    assert.throws(() => loadConfig({ ...productionEnv, TRUST_PROXY: 'true' }), /TRUST_PROXY/);
    assert.throws(() => loadConfig({ ...productionEnv, PUBLIC_BASE_URL: 'ftp://example.com' }), /PUBLIC_BASE_URL/);
    assert.equal(
        loadConfig({ ...productionEnv, PUBLIC_BASE_URL: 'https://addon.example.com/' }).publicBaseUrl,
        'https://addon.example.com'
    );
});

test('allows development defaults without secrets', () => {
    const config = loadConfig({});
    assert.equal(config.port, 7777);
    assert.equal(config.isProduction, false);
    assert.equal(config.trustProxy, 'loopback');
    assert.equal(config.bodyLimit, '64kb');
});
