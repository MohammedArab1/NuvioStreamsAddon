const assert = require('node:assert/strict');
const test = require('node:test');

const {
    getAccessKeyFromPath,
    isAuthEnabled,
    isValidAccessKey,
    maskSdkConfigPath,
    parseSdkConfigFromPath
} = require('../utils/addonAuth');

function withKey(key, fn) {
    const previous = process.env.ADDON_ACCESS_KEY;
    process.env.ADDON_ACCESS_KEY = key;
    try {
        return fn();
    } finally {
        if (previous === undefined) delete process.env.ADDON_ACCESS_KEY;
        else process.env.ADDON_ACCESS_KEY = previous;
    }
}

test('parses SDK config from an encoded path segment', () => {
    const encoded = encodeURIComponent(JSON.stringify({ key: 'secret-key' }));
    assert.deepEqual(parseSdkConfigFromPath(`/${encoded}/manifest.json`), { key: 'secret-key' });
});

test('parses SDK config from a decoded path segment', () => {
    assert.deepEqual(parseSdkConfigFromPath('/{"key":"secret-key"}/stream/movie/tt0111161.json'), {
        key: 'secret-key'
    });
    assert.equal(getAccessKeyFromPath('/%7B%22key%22%3A%22secret-key%22%7D/manifest.json'), 'secret-key');
});

test('returns null for ordinary paths', () => {
    assert.equal(parseSdkConfigFromPath('/manifest.json'), null);
    assert.equal(parseSdkConfigFromPath('/cookie=ui%3Dtest/stream/movie/tt0111161.json'), null);
    assert.equal(getAccessKeyFromPath('/stream/movie/tt0111161.json'), '');
});

test('validates the configured key in constant-time mode', () => {
    withKey('secret-key', () => {
        assert.equal(isAuthEnabled(), true);
        assert.equal(isValidAccessKey('secret-key'), true);
        assert.equal(isValidAccessKey('wrong-key'), false);
        assert.equal(isValidAccessKey(''), false);
    });

    withKey('', () => {
        assert.equal(isAuthEnabled(), false);
        assert.equal(isValidAccessKey(''), true);
    });
});

test('rejects unsafe or oversized SDK config segments', () => {
    assert.equal(parseSdkConfigFromPath('/{"__proto__":{"polluted":true}}/manifest.json'), null);
    assert.equal(parseSdkConfigFromPath(`/${'a'.repeat(9000)}/manifest.json`), null);
});

test('masks encoded and decoded SDK config segments in logs', () => {
    const encoded = encodeURIComponent(JSON.stringify({ key: 'secret-key' }));
    assert.ok(!maskSdkConfigPath(`/${encoded}/manifest.json`).includes('secret-key'));
    assert.ok(!maskSdkConfigPath('/{"key":"secret-key"}/manifest.json').includes('secret-key'));
    assert.ok(!maskSdkConfigPath('/manifest.json?key=secret-key').includes('secret-key'));
});
