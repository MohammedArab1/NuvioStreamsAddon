const assert = require('node:assert/strict');
const test = require('node:test');

const {
    _collectCookies,
    _extractShareLinkParams,
    _matchesEpisode,
    _parseQualityListHtml,
    _parseSearchResults,
    _pickBestMatch,
    parseQualityFromLabel,
    sortStreamsByQuality
} = require('../providers/Showbox');

test('parses ShowBox search results and keeps useful titles', () => {
    const html = `
        <a href="/movie/m-the-shawshank-redemption-1994"><i class="fa fa-play"></i></a>
        <a href="/movie/m-the-shawshank-redemption-1994">The Shawshank Redemption</a>
        <a href="/tv/t-breaking-bad-2008">Breaking Bad</a>
        <a href="/movie/m-the-shawshank-redemption-1994">Duplicate</a>
    `;

    assert.deepEqual(_parseSearchResults(html), [
        {
            title: 'The Shawshank Redemption',
            year: 1994,
            tmdbType: 'movie',
            path: '/movie/m-the-shawshank-redemption-1994'
        },
        {
            title: 'Breaking Bad',
            year: 2008,
            tmdbType: 'tv',
            path: '/tv/t-breaking-bad-2008'
        }
    ]);
});

test('matches the closest title and year', () => {
    const results = [
        { title: 'The Shawshank Redemption', year: 1994, tmdbType: 'movie', path: '/movie/a' },
        { title: 'The Shawshank Redemption', year: 2001, tmdbType: 'movie', path: '/movie/b' },
        { title: 'Breaking Bad', year: 2008, tmdbType: 'tv', path: '/tv/c' }
    ];

    assert.equal(
        _pickBestMatch(results, {
            title: 'The Shawshank Redemption',
            year: 1994,
            tmdbType: 'movie'
        }).path,
        '/movie/a'
    );

    assert.equal(
        _pickBestMatch(results, {
            title: 'The Shawshank Redemption',
            year: 2020,
            tmdbType: 'movie'
        }),
        null
    );
});

test('extracts the share_link id and type from a detail page', () => {
    const html = `
        $.ajax({
            url: '/index/share_link',
            type: 'get',
            data: {'id':5776,'type':1}
        });
    `;

    assert.deepEqual(_extractShareLinkParams(html), { id: '5776', type: 1 });
    assert.equal(_extractShareLinkParams('<html></html>'), null);
});

test('parses FebBox quality links', () => {
    const html = `
        <div class="file_quality" data-url="https://usa7.shegu.net/file.mp4" data-quality="1080p">
            <div class="name">1080p</div>
            <div class="size">2.4 GB</div>
        </div>
        <div class="file_quality" data-url="/download/relative.mkv" data-quality="720p">
            <div class="name">720p</div>
            <div class="size">1.2 GB</div>
        </div>
    `;

    assert.deepEqual(_parseQualityListHtml(html), [
        {
            url: 'https://usa7.shegu.net/file.mp4',
            quality: '1080p',
            name: '1080p',
            size: '2.4 GB'
        },
        {
            url: 'https://www.febbox.com/download/relative.mkv',
            quality: '720p',
            name: '720p',
            size: '1.2 GB'
        }
    ]);
});

test('normalizes cookie values and deduplicates', () => {
    const cookies = _collectCookies(['ui=token-one', 'token-two', 'ui=token-one']);

    assert.ok(cookies.includes('token-one'));
    assert.ok(cookies.includes('token-two'));
    assert.equal(cookies.filter((cookie) => cookie === 'token-one').length, 1);
});

test('matches common episode filename formats', () => {
    assert.equal(_matchesEpisode('Breaking.Bad.S01E01.1080p.mkv', 1, 1), true);
    assert.equal(_matchesEpisode('Breaking Bad - 1x02 - Cat in the Bag.mkv', 1, 2), true);
    assert.equal(_matchesEpisode('Breaking Bad Season 1 Episode 3.mkv', 1, 3), true);
    assert.equal(_matchesEpisode('Breaking.Bad.S01E04.mkv', 1, 5), false);
});

test('formats and sorts quality labels', () => {
    assert.equal(parseQualityFromLabel('4K UHD'), '2160p');
    assert.equal(parseQualityFromLabel('Unknown'), 'ORG');

    const sorted = sortStreamsByQuality([
        { quality: '720p', size: '1 GB', provider: 'ShowBox' },
        { quality: '1080p', size: '2 GB', provider: 'ShowBox' },
        { quality: '1080p', size: '4 GB', provider: 'ShowBox' }
    ]);

    assert.deepEqual(
        sorted.map((stream) => stream.size),
        ['4 GB', '2 GB', '1 GB']
    );
});
