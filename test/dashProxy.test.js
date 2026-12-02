const assert = require('node:assert/strict');
const test = require('node:test');

const {
    buildManifestUrl,
    rewriteManifest,
    verifyManifestSignature,
    _reconstructSegmentUrl
} = require('../utils/dashProxy');

const UPSTREAM = 'https://surge.flooderrr.store/sacdn/low/480p/19953712/v1/1089045/index.mpd?host=abc&sc=def';

test('builds and verifies a signed VidLink DASH manifest URL', () => {
    const url = new URL(buildManifestUrl('https://addon.example', UPSTREAM, { ttlMs: 60000 }));

    assert.equal(url.pathname, '/proxy/vidlink/manifest');
    const encoded = url.searchParams.get('u');
    const expiresAt = url.searchParams.get('e');
    const signature = url.searchParams.get('s');

    assert.equal(Buffer.from(encoded, 'base64url').toString('utf8'), UPSTREAM);
    assert.equal(verifyManifestSignature(encoded, expiresAt, signature), true);
    assert.equal(verifyManifestSignature(encoded, expiresAt, 'forged'), false);
});

test('rejects expired or foreign VidLink manifests', () => {
    const expired = new URL(buildManifestUrl('https://addon.example', UPSTREAM, { ttlMs: -1000 }));
    assert.equal(
        verifyManifestSignature(
            expired.searchParams.get('u'),
            expired.searchParams.get('e'),
            expired.searchParams.get('s')
        ),
        false
    );

    assert.throws(() => buildManifestUrl('https://addon.example', 'https://evil.example/manifest.mpd'));
});

test('rewrites DASH segment templates through the signed proxy', () => {
    const mpd = `<?xml version="1.0"?><MPD><Period><AdaptationSet><Representation id="2">
        <SegmentTemplate
            initialization="/sacdn/init-stream$RepresentationID$.m4s?host=https%3A%2F%2Fsbcdn7.hakunaymatata.com&amp;sc=abc"
            media="/sacdn/chunk-stream$RepresentationID$-$Number%05d$.m4s?host=https%3A%2F%2Fsbcdn7.hakunaymatata.com&amp;sc=abc" />
    </Representation></AdaptationSet></Period></MPD>`;

    const rewritten = rewriteManifest(mpd, 'https://addon.example', { ttlMs: 60000 });
    assert.match(rewritten, /\/proxy\/vidlink\/segment\?t=/);
    assert.match(rewritten, /&amp;e=/);
    assert.match(rewritten, /r=\$RepresentationID\$/);
    assert.match(rewritten, /n=\$Number%05d\$/);
    assert.ok(!rewritten.includes('sbcdn7.hakunaymatata.com/'));
});

test('reconstructs signed segment URLs with safe placeholders', () => {
    const template =
        'https://surge.flooderrr.store/sacdn/chunk-stream$RepresentationID$-$Number%05d$.m4s' +
        '?host=https%3A%2F%2Fsbcdn7.hakunaymatata.com&sc=abc';
    const encoded = Buffer.from(template, 'utf8').toString('base64url');

    assert.equal(
        _reconstructSegmentUrl(encoded, '2', '00001'),
        'https://surge.flooderrr.store/sacdn/chunk-stream2-00001.m4s' +
            '?host=https%3A%2F%2Fsbcdn7.hakunaymatata.com&sc=abc'
    );
    assert.throws(() => _reconstructSegmentUrl(encoded, '../evil', '1'));
    assert.throws(() => _reconstructSegmentUrl(encoded, '2', '../1'));
});
