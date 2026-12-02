const assert = require('node:assert/strict');
const test = require('node:test');

const { assertHttpUrl, isPrivateIp, redirectGuard, safeLookup } = require('../src/net/urlSafety');

test('allows public http and https URLs', () => {
    assert.equal(assertHttpUrl('https://example.com/path').hostname, 'example.com');
    assert.equal(assertHttpUrl('http://example.com').protocol, 'http:');
});

test('rejects non-http, credentialed, and local URLs', () => {
    assert.throws(() => assertHttpUrl('ftp://example.com/file'));
    assert.throws(() => assertHttpUrl('https://user:pass@example.com'));
    assert.throws(() => assertHttpUrl('http://localhost:7777'));
    assert.throws(() => assertHttpUrl('http://127.0.0.1:7777'));
    assert.throws(() => assertHttpUrl('http://10.0.0.1'));
    assert.throws(() => assertHttpUrl('http://169.254.169.254/latest/meta-data'));
    assert.throws(() => assertHttpUrl('http://[::1]:7777'));
    assert.throws(() => assertHttpUrl('http://printer.local'));
});

test('classifies private and reserved addresses', () => {
    for (const address of [
        '0.0.0.0',
        '10.1.2.3',
        '100.64.0.1',
        '127.0.0.1',
        '169.254.1.1',
        '172.16.0.1',
        '192.168.1.1',
        '224.0.0.1',
        '255.255.255.255'
    ]) {
        assert.equal(isPrivateIp(address), true, address);
    }
    for (const address of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111']) {
        assert.equal(isPrivateIp(address), false, address);
    }
    for (const address of ['::1', 'fc00::1', 'fe80::1', 'ff02::1', '::ffff:127.0.0.1']) {
        assert.equal(isPrivateIp(address), true, address);
    }
});

test('blocks localhost in the DNS lookup hook', async () => {
    await new Promise((resolve) => {
        safeLookup('localhost', {}, (error) => {
            assert.ok(error);
            resolve();
        });
    });
});

test('rejects private redirect targets', () => {
    assert.throws(() => redirectGuard({ href: 'http://169.254.169.254/latest/meta-data' }));
});
