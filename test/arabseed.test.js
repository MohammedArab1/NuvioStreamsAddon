const assert = require('node:assert/strict');
const test = require('node:test');

const { runWithContext } = require('../src/http/context');
const {
    _cleanTitle,
    _episodeNumber,
    _extractDownloadLinks,
    _normalizeTitle,
    _proxiedStream,
    _qualityFrom,
    _seasonNumber,
    _seriesPageCandidates
} = require('../providers/arabseed');

test('cleans ArabSeed movie and episode titles', () => {
    assert.equal(_cleanTitle('مسلسل باب الحارة 13 الحلقة 1 الاولي'), 'باب الحارة');
    assert.equal(_cleanTitle('فيلم Inception 2010 مترجم'), 'Inception');
    assert.equal(_cleanTitle('مسلسل الهيبة راس الجبل الحلقة 1'), 'الهيبة راس الجبل');
    assert.equal(_cleanTitle('مسلسل ما وراء الطبيعة الحلقة 1'), 'ما وراء الطبيعة');
});

test('normalizes Arabic titles consistently', () => {
    assert.equal(_normalizeTitle('باب الحارة'), 'بابالحاره');
    assert.equal(_normalizeTitle('باب الحاره'), 'بابالحاره');
});

test('parses season and episode markers', () => {
    assert.equal(_seasonNumber('مسلسل باب الحارة 13 الحلقة 1'), 13);
    assert.equal(_seasonNumber('مسلسل الهيبة الرد الموسم الرابع الحلقة 1'), 4);
    assert.equal(_seasonNumber('Paranormal S01E01'), 1);
    assert.equal(_seasonNumber('مسلسل ما وراء الطبيعة الحلقة 1'), null);

    assert.equal(_episodeNumber('الحلقة 31 الحادية والثلاثون'), 31);
    assert.equal(_episodeNumber('Paranormal.S01E01.1080p'), 1);
    assert.equal(_episodeNumber('Ep01'), 1);
    assert.equal(_episodeNumber('مسلسل-باب-الحارة-13-الحلقة-1-mussa'), 1);
});

test('prefers Arabic series-page candidates', () => {
    const candidates = _seriesPageCandidates(['Bab Al-Hara', 'باب الحارة'], 13);
    assert.ok(candidates.length > 0);
    assert.ok(candidates.length <= 8);
    assert.ok(decodeURIComponent(candidates[0]).includes('مسلسل-باب-الحارة-13'));
});

test('decodes only ArabSeed direct-download mirrors', () => {
    const direct = Buffer.from('https://d.arabseed.top/abc123').toString('base64');
    const other = Buffer.from('https://katfile.com/example').toString('base64');
    const html = `
        <a href="https://m.myseed.tv/l/${direct}">سيرفر ماي سيد المباشر - 1080p</a>
        <a href="https://m.myseed.tv/l/${other}">Katfile - 1080p</a>
    `;

    const links = _extractDownloadLinks(html);
    assert.equal(links.length, 1);
    assert.equal(links[0].href, 'https://d.arabseed.top/abc123');
    assert.equal(links[0].quality, '1080p');
});

test('routes ArabSeed MP4s through the signed media proxy', () => {
    assert.equal(_qualityFrom('سيرفر مباشر - 720p'), '720p');

    runWithContext({ origin: 'https://addon.example', config: {} }, () => {
        const stream = _proxiedStream({
            url: 'https://cdn.example/video.mp4',
            headers: { Referer: 'https://m.myseed.tv/' }
        });
        assert.ok(stream.url.startsWith('https://addon.example/proxy/arabseed/file.mp4?'));
        assert.equal(stream.behaviorHints.notWebReady, true);
        assert.equal(stream.headers, undefined);
    });
});
