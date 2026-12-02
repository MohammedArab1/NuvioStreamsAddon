const assert = require('node:assert/strict');
const test = require('node:test');

const {
    getRequestConfig,
    getRequestId,
    getRequestOrigin,
    runWithContext,
    setRequestConfigValue
} = require('../src/http/context');

test('keeps concurrent request contexts isolated', async () => {
    const tasks = Array.from({ length: 50 }, (_, index) =>
        runWithContext(
            {
                config: { cookie: `cookie-${index}` },
                origin: `https://origin-${index}.example`,
                requestId: `request-${index}`
            },
            async () => {
                await new Promise((resolve) => setImmediate(resolve));
                await new Promise((resolve) => setTimeout(resolve, index % 5));
                assert.equal(getRequestConfig().cookie, `cookie-${index}`);
                assert.equal(getRequestOrigin(), `https://origin-${index}.example`);
                assert.equal(getRequestId(), `request-${index}`);
                return index;
            }
        )
    );

    assert.deepEqual(
        await Promise.all(tasks),
        Array.from({ length: 50 }, (_, index) => index)
    );
});

test('returns safe defaults outside a request context', () => {
    assert.deepEqual(getRequestConfig(), {});
    assert.equal(getRequestOrigin(), null);
    assert.equal(getRequestId(), null);
});

test('updates only the current request config', () => {
    runWithContext({ config: {} }, () => {
        setRequestConfigValue('region', 'US');
        assert.equal(getRequestConfig().region, 'US');
    });
    assert.deepEqual(getRequestConfig(), {});
});
