'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { loadCases, loadConfig, loopbackOrigin } = require('../src/config');

test('loads the checked-in provider cases', () => {
    const providers = loadCases();

    assert.ok(providers.length >= 15);
    for (const provider of providers) {
        assert.ok(provider.id);
        assert.ok(provider.label);
        assert.ok(provider.cases.length > 0);
    }
});

test('only treats loopback addon URLs as a canary origin', () => {
    assert.equal(loopbackOrigin('http://127.0.0.1:7777'), 'http://127.0.0.1:7777');
    assert.equal(loopbackOrigin('http://localhost:7777/'), 'http://localhost:7777');
    assert.equal(loopbackOrigin('http://[::1]:7777'), 'http://[::1]:7777');
    assert.equal(loopbackOrigin('https://example.com'), null);
    assert.equal(loopbackOrigin('not a url'), null);
});

test('requires an addon access key and defaults to port 7777', () => {
    const originalKey = process.env.ADDON_ACCESS_KEY;
    const originalUrl = process.env.CANARY_ADDON_URL;
    const originalDataDir = process.env.CANARY_DATA_DIR;

    try {
        delete process.env.ADDON_ACCESS_KEY;
        delete process.env.CANARY_ADDON_URL;
        delete process.env.CANARY_DATA_DIR;

        assert.throws(() => loadConfig({}), /ADDON_ACCESS_KEY is required/);

        process.env.ADDON_ACCESS_KEY = 'test-key';
        const config = loadConfig({});

        assert.equal(config.addonUrl, 'http://127.0.0.1:7777');
        assert.equal(config.canaryOrigin, 'http://127.0.0.1:7777');
        assert.equal(config.accessKey, 'test-key');

        process.env.CANARY_ADDON_URL = 'ftp://example.com';
        assert.throws(() => loadConfig({}), /absolute http\(s\) URL/);
    } finally {
        if (originalKey === undefined) delete process.env.ADDON_ACCESS_KEY;
        else process.env.ADDON_ACCESS_KEY = originalKey;

        if (originalUrl === undefined) delete process.env.CANARY_ADDON_URL;
        else process.env.CANARY_ADDON_URL = originalUrl;

        if (originalDataDir === undefined) delete process.env.CANARY_DATA_DIR;
        else process.env.CANARY_DATA_DIR = originalDataDir;
    }
});
