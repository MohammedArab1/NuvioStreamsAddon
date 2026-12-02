const assert = require('node:assert/strict');
const test = require('node:test');

const { _baseTitle, _normalizeTitle, _playableUrl, _seasonNumber } = require('../providers/akwam');

test('normalizes Arabic titles and season names', () => {
    assert.equal(_normalizeTitle('باب الحارة'), 'بابالحاره');
    assert.equal(_baseTitle('باب الحارة الموسم الثالث عشر'), 'باب الحارة');
    assert.equal(_seasonNumber('باب الحارة الموسم الاول'), 1);
    assert.equal(_seasonNumber('باب الحارة الموسم الثالث عشر'), 13);
    assert.equal(_seasonNumber('Breaking Bad Season 2'), 2);
});

test('uses HTTP for Akwam CDN hosts with expired TLS', () => {
    assert.equal(
        _playableUrl('https://s302d4.downet.net/download/file.mp4'),
        'http://s302d4.downet.net/download/file.mp4'
    );
    assert.equal(_playableUrl('https://example.com/file.mp4'), 'https://example.com/file.mp4');
});
