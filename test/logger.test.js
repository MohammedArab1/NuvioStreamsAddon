const assert = require('node:assert/strict');
const test = require('node:test');

const logger = require('../src/logger');

test('masks query-string secrets and encoded config paths', () => {
    const encoded = encodeURIComponent(JSON.stringify({ key: 'secret-key' }));
    const text = logger.maskText(
        `/manifest.json?key=secret-key&cookie=ui%3Dabc&token=abc&seed=seed-value/${encoded}/stream/movie/tt0111161.json`
    );

    assert.ok(!text.includes('secret-key'));
    assert.ok(!text.includes('ui%3Dabc'));
    assert.ok(!text.includes('token=abc'));
    assert.ok(!text.includes('seed-value'));
    assert.ok(text.includes('[MASKED_CONFIG]'));
});

test('redacts nested secret fields and cookie arrays', () => {
    const redacted = logger.redact({
        region: 'US',
        cookie: 'ui=secret',
        cookies: ['a', 'b'],
        nested: { accessKey: 'secret', safe: 'value' }
    });

    assert.equal(redacted.cookie, '[REDACTED]');
    assert.equal(redacted.cookies, '[2 redacted]');
    assert.equal(redacted.nested.accessKey, '[REDACTED]');
    assert.equal(redacted.nested.safe, 'value');
});
