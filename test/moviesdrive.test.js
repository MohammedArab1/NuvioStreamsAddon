const assert = require('node:assert/strict');
const test = require('node:test');

const {
    _buildSearchUrl,
    _decodeHtmlEntities,
    _extractJsPixeldrainUrl,
    _parseSearchResponse,
    _toPixeldrainApiUrl
} = require('../providers/moviesdrive');

test('builds a WordPress REST search URL', () => {
    assert.equal(
        _buildSearchUrl('Dune 2021', 'https://new5.moviesdrive.cyou'),
        'https://new5.moviesdrive.cyou/wp-json/wp/v2/posts?search=Dune%202021&per_page=20&orderby=relevance&_fields=link,title'
    );
});

test('decodes WordPress title entities', () => {
    assert.equal(
        _decodeHtmlEntities('Dune (2021) &#8211; BluRay &amp; WEB-DL'),
        'Dune (2021) – BluRay & WEB-DL'
    );
});

test('parses WordPress search results and strips the Download prefix', () => {
    const payload = JSON.stringify([
        {
            link: 'https://new5.moviesdrive.cyou/dune-2021/',
            title: { rendered: 'Download Dune (2021) BluRay &#8211; 480p' }
        },
        {
            link: 'https://new5.moviesdrive.cyou/dune-part-two-2024/',
            title: { rendered: 'Dune: Part Two (2024) WEB-DL' }
        },
        { link: '', title: { rendered: 'Missing link' } }
    ]);

    assert.deepEqual(_parseSearchResponse(payload), [
        {
            title: 'Dune (2021) BluRay – 480p',
            url: 'https://new5.moviesdrive.cyou/dune-2021/',
            poster: ''
        },
        {
            title: 'Dune: Part Two (2024) WEB-DL',
            url: 'https://new5.moviesdrive.cyou/dune-part-two-2024/',
            poster: ''
        }
    ]);
});

test('returns an empty list for malformed search responses', () => {
    assert.deepEqual(_parseSearchResponse('not json'), []);
    assert.deepEqual(_parseSearchResponse('{}'), []);
});

test('reads the JavaScript-injected PixelDrain mirror', () => {
    const html = `
        <html><body>
            <a href="https://pixeldrain.dev/u/expired" id="pxl-1">Download [PixelServer : 2]</a>
            <script>var pxl = "https://pixeldrain.dev/u/a9xS6TYn"; document.getElementById("pxl-1").href = pxl;</script>
        </body></html>
    `;

    assert.equal(
        _extractJsPixeldrainUrl(html),
        'https://pixeldrain.dev/u/a9xS6TYn'
    );
});

test('converts PixelDrain share URLs to direct API URLs', () => {
    assert.equal(
        _toPixeldrainApiUrl('https://pixeldrain.dev/u/a9xS6TYn'),
        'https://pixeldrain.dev/api/file/a9xS6TYn?download'
    );
    assert.equal(
        _toPixeldrainApiUrl('https://pixeldrain.dev/api/file/a9xS6TYn?download'),
        'https://pixeldrain.dev/api/file/a9xS6TYn?download'
    );
    assert.equal(_toPixeldrainApiUrl(''), '');
});
