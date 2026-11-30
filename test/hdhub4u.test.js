const assert = require('node:assert/strict');
const test = require('node:test');

const {
    _buildSearchUrl,
    _resolveUrl
} = require('../providers/hdhub4u');

test('builds the static /search/<query> URL', () => {
    assert.equal(
        _buildSearchUrl('The Shawshank Redemption'),
        'https://hdhub4u.frl/search/The%20Shawshank%20Redemption'
    );
    assert.match(
        _buildSearchUrl('Breaking Bad', 'https://new17.hdhub4u.cl'),
        /^https:\/\/new17\.hdhub4u\.cl\/search\/Breaking%20Bad$/
    );
});

test('resolves relative search result links against the current domain', () => {
    const base = 'https://new17.hdhub4u.cl';
    const absolute = 'https://new17.hdhub4u.cl/the-shawshank-redemption-1994/';

    assert.equal(
        _resolveUrl('/the-shawshank-redemption-1994/', base),
        absolute
    );
    assert.equal(_resolveUrl(absolute, base), absolute);
    assert.equal(
        _resolveUrl('the-shawshank-redemption-1994/', base),
        absolute
    );
});
