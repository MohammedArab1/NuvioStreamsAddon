const assert = require('node:assert/strict');
const test = require('node:test');

const {
    _extractFastdlDirect,
    _extractSize,
    _makeStream,
    _normalizeQuality,
    _normalizeTitle,
    _parseEpisodeLinks,
    _parseSections,
    _pickPost,
    _qualityValue
} = require('../providers/vegamovies');

test('normalizes VegaMovies titles and qualities', () => {
    assert.equal(_normalizeTitle('Download Inception (2010)'), 'inception 2010');
    assert.equal(_normalizeQuality('1080p BluRay'), '1080p');
    assert.equal(_normalizeQuality('4K UHD'), '4K');
    assert.equal(_extractSize('480p BluRay [1.3GB]'), '1.3 GB');
    assert.equal(_extractSize('480p BluRay [200MB/E]'), '200 MB');
    assert.equal(_qualityValue('4K'), 2160);
});

test('picks the right movie and season post', () => {
    const hits = [
        {
            url: 'https://vegamovies.latino/inception-2010/',
            title: 'Download Inception (2010) Dual Audio {Hindi-English} 480p [450MB]'
        },
        {
            url: 'https://vegamovies.latino/breaking-bad/',
            title: 'Download [18+] Breaking Bad (Season 1 - 5) Complete Dual Audio Series'
        },
        {
            url: 'https://vegamovies.latino/inception-2/',
            title: 'Download Inception 2 (2020) Hindi 720p'
        }
    ];

    assert.equal(_pickPost(hits, 'Inception', 2010, 'movie', 1).url, 'https://vegamovies.latino/inception-2010/');
    assert.equal(_pickPost(hits, 'Breaking Bad', 2008, 'tv', 1).url, 'https://vegamovies.latino/breaking-bad/');
    assert.equal(_pickPost(hits, 'Breaking Bad', 2008, 'tv', 6), null);
});

test('parses movie and TV section headings', () => {
    const html = `
        <h3>Season 1 [Hindi + English] 480p BluRay x264 [200MB/E]</h3>
        <p>
            <a href="https://nexdrive.beer/ep1/">Episode Links</a>
            <a href="https://nexdrive.beer/batch1/">Batch/Zip [1.2GB]</a>
        </p>
        <h3>Season 1 [Hindi + English] 720p BluRay x264 [450MB/E]</h3>
        <p><a href="https://nexdrive.beer/ep2/">Episode Links</a></p>
        <h5>Download Inception (2010) 480p [450MB]</h5>
        <p><a href="https://nexdrive.beer/inception/">Download Now</a></p>
    `;

    const sections = _parseSections(html);
    assert.equal(sections[0].season, 1);
    assert.equal(sections[0].quality, '480p');
    assert.equal(sections[0].size, '200 MB');
    assert.equal(sections[0].links.length, 2);
    assert.equal(sections[2].quality, '480p');
    assert.equal(sections[2].size, '450 MB');
});

test('parses per-episode links from Nexdrive pages', () => {
    const html = `
        <p>-:Episodes: 1:-</p>
        <p>
            <a href="https://fastdl.beer/embed?download=a">G-Direct [Instant]</a>
            <a href="https://vcloud.my/a">V-Cloud [Resumable]</a>
        </p>
        <p>-:Episodes: 2:-</p>
        <p><a href="https://fastdl.beer/embed?download=b">G-Direct [Instant]</a></p>
    `;

    const episodes = _parseEpisodeLinks(html);
    assert.equal(episodes.length, 2);
    assert.equal(episodes[0].episode, 1);
    assert.equal(episodes[0].links.length, 2);
    assert.equal(episodes[1].episode, 2);
});

test('extracts the Google direct URL from a fastdl embed', () => {
    const html = `
        <script>
            var reurl = "https://fastdl.beer/dl.php?link=https%3A%2F%2Fvideo-downloads.googleusercontent.com%2Fabc";
        </script>
    `;

    assert.equal(_extractFastdlDirect(html), 'https://video-downloads.googleusercontent.com/abc');
});

test('formats a VegaMovies stream with a filename hint', () => {
    const stream = _makeStream({
        title: 'Inception',
        year: 2010,
        mediaType: 'movie',
        quality: '720p',
        size: '1.3 GB',
        url: 'https://video-downloads.googleusercontent.com/abc'
    });

    assert.equal(stream.name, 'VegaMovies - 720p');
    assert.equal(stream.quality, '720p');
    assert.equal(stream.type, 'mkv');
    assert.equal(stream.behaviorHints.notWebReady, true);
    assert.ok(stream.behaviorHints.filename.includes('Inception'));
});
