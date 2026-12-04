const assert = require('node:assert/strict');
const test = require('node:test');

const {
    buildProxyUrl,
    getRequestOrigin,
    rewritePlaylist,
    verifySignature,
    _extractTsPayload
} = require('../utils/hlsProxy');

const PROXY_ORIGIN = 'http://localhost:7777';
const PLAYLIST_URL = 'https://vercetti.org/movie/example/bigtits.m3u8';

test('builds a signed proxy URL with a player-friendly extension', () => {
    const upstreamUrl = 'https://vercetti.org/movie/example/bigtits.m3u8';
    const proxyUrl = new URL(buildProxyUrl(PROXY_ORIGIN, 'vidzee', upstreamUrl, 'm3u8'));

    assert.equal(proxyUrl.origin, PROXY_ORIGIN);
    assert.equal(proxyUrl.pathname, '/proxy/vidzee/file.m3u8');

    const encodedUrl = proxyUrl.searchParams.get('u');
    const signature = proxyUrl.searchParams.get('s');
    const expiresAt = proxyUrl.searchParams.get('e');
    assert.equal(Buffer.from(encodedUrl, 'base64url').toString('utf8'), upstreamUrl);
    assert.ok(Number(expiresAt) > Math.floor(Date.now() / 1000));
    assert.equal(verifySignature('vidzee', encodedUrl, signature, '', expiresAt), true);
});

test('rejects a forged proxy signature', () => {
    const proxyUrl = new URL(buildProxyUrl(PROXY_ORIGIN, 'vidzee', PLAYLIST_URL, 'm3u8'));
    const encodedUrl = proxyUrl.searchParams.get('u');

    assert.equal(verifySignature('vidzee', encodedUrl, 'forged'), false);
    assert.equal(verifySignature('vidzee', encodedUrl, ''), false);
});

test('signs the VidSrc player referer into the proxy URL', () => {
    const upstreamUrl = 'https://willowandwisp.space/pl/hash?token=segment-token';
    const referer = 'https://stellarconductornexus.com/';
    const proxyUrl = new URL(buildProxyUrl(PROXY_ORIGIN, 'vidsrc', upstreamUrl, 'm3u8', { referer }));

    const encodedUrl = proxyUrl.searchParams.get('u');
    const encodedReferer = proxyUrl.searchParams.get('r');
    const signature = proxyUrl.searchParams.get('s');
    const expiresAt = proxyUrl.searchParams.get('e');

    assert.equal(Buffer.from(encodedReferer, 'base64url').toString('utf8'), referer);
    assert.equal(verifySignature('vidsrc', encodedUrl, signature, encodedReferer, expiresAt), true);
    assert.equal(verifySignature('vidsrc', encodedUrl, signature, '', expiresAt), false);
    assert.equal(verifySignature('vidsrc', encodedUrl, signature, encodedReferer, ''), false);
});

test('rejects an expired proxy signature', () => {
    const proxyUrl = new URL(buildProxyUrl(PROXY_ORIGIN, 'vidzee', PLAYLIST_URL, 'm3u8', { ttlMs: -1000 }));
    const encodedUrl = proxyUrl.searchParams.get('u');
    const signature = proxyUrl.searchParams.get('s');
    const expiresAt = proxyUrl.searchParams.get('e');

    assert.equal(verifySignature('vidzee', encodedUrl, signature, '', expiresAt), false);
});

test('rewrites VidRock .jpg segments as MPEG-TS proxy segments', () => {
    const playlistUrl = 'https://img1.hscow.com/hls_mps/example/720/index.m3u8?token=test';
    const playlist = [
        '#EXTM3U',
        '#EXT-X-VERSION:3',
        '#EXTINF:4.0,',
        'https://img.hscow.com/hls_mps/example/720/0.jpg?t=123'
    ].join('\n');

    const rewritten = rewritePlaylist(playlist, playlistUrl, (uri, extension) =>
        buildProxyUrl(PROXY_ORIGIN, 'vidrock', uri, extension)
    );
    const segmentUrl = new URL(rewritten.split('\n')[3]);

    assert.equal(segmentUrl.pathname, '/proxy/vidrock/file.ts');
    assert.equal(
        Buffer.from(segmentUrl.searchParams.get('u'), 'base64url').toString('utf8'),
        'https://img.hscow.com/hls_mps/example/720/0.jpg?t=123'
    );
    assert.equal(
        verifySignature(
            'vidrock',
            segmentUrl.searchParams.get('u'),
            segmentUrl.searchParams.get('s'),
            '',
            segmentUrl.searchParams.get('e')
        ),
        true
    );
});

test('propagates the VidSrc token to same-origin child URIs', () => {
    const masterUrl = 'https://willowandwisp.space/pl/hash?token=segment-token';
    const playlist = [
        '#EXTM3U',
        '#EXT-X-STREAM-INF:BANDWIDTH=5145364,RESOLUTION=1920x1072',
        '/pl/hash/high',
        '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",URI="https://cdn.example.test/audio.m3u8"'
    ].join('\n');

    const rewritten = rewritePlaylist(
        playlist,
        masterUrl,
        (uri, extension) => buildProxyUrl(PROXY_ORIGIN, 'vidsrc', uri, extension),
        { propagateQuery: ['token'] }
    );

    const lines = rewritten.split('\n');
    const variantUrl = new URL(lines[2]);
    const variantUpstream = Buffer.from(variantUrl.searchParams.get('u'), 'base64url').toString('utf8');
    assert.equal(variantUpstream, 'https://willowandwisp.space/pl/hash/high?token=segment-token');

    const audioMatch = lines[3].match(/URI="([^"]+)"/);
    const audioUpstream = Buffer.from(new URL(audioMatch[1]).searchParams.get('u'), 'base64url').toString('utf8');
    assert.equal(audioUpstream, 'https://cdn.example.test/audio.m3u8');
});

test('rewrites playlist URIs and variant URLs through the proxy', () => {
    const playlist = [
        '#EXTM3U',
        '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="English",URI="audio/eng.m3u8"',
        '#EXT-X-KEY:METHOD=AES-128,URI="https://keys.example.test/key.bin"',
        '#EXT-X-MAP:URI="/init.mp4"',
        '#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080',
        'https://cdn.example.test/seg/variant.m3u8',
        '#EXTINF:6.0,',
        'segments/0001.ts'
    ].join('\n');

    const rewritten = rewritePlaylist(playlist, PLAYLIST_URL, (uri, extension) =>
        buildProxyUrl(PROXY_ORIGIN, 'vidzee', uri, extension)
    );

    const lines = rewritten.split('\n');
    assert.equal(lines[0], '#EXTM3U');
    assert.ok(lines[1].includes(`URI="${PROXY_ORIGIN}/proxy/vidzee/file.m3u8?u=`));
    assert.ok(lines[2].includes(`URI="${PROXY_ORIGIN}/proxy/vidzee/file.key?u=`));
    assert.ok(lines[3].includes(`URI="${PROXY_ORIGIN}/proxy/vidzee/file.mp4?u=`));
    assert.ok(lines[5].startsWith(`${PROXY_ORIGIN}/proxy/vidzee/file.m3u8?u=`));
    assert.ok(lines[7].startsWith(`${PROXY_ORIGIN}/proxy/vidzee/file.ts?u=`));
    assert.ok(!rewritten.includes('https://cdn.example.test/seg/variant.m3u8'));

    const relativeVariant = new URL(lines[5]);
    const encodedVariant = relativeVariant.searchParams.get('u');
    assert.equal(
        Buffer.from(encodedVariant, 'base64url').toString('utf8'),
        'https://cdn.example.test/seg/variant.m3u8'
    );

    const relativeSegment = new URL(lines[7]);
    const encodedSegment = relativeSegment.searchParams.get('u');
    assert.equal(
        Buffer.from(encodedSegment, 'base64url').toString('utf8'),
        'https://vercetti.org/movie/example/segments/0001.ts'
    );
});

test('keeps data URIs untouched', () => {
    const playlist = '#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="data:text/plain;base64,AAAA"\n';
    const rewritten = rewritePlaylist(playlist, PLAYLIST_URL, (uri) => `proxied:${uri}`);

    assert.ok(rewritten.includes('data:text/plain;base64,AAAA'));
});

function makePngChunk(type, data) {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    return Buffer.concat([length, Buffer.from(type, 'ascii'), data, Buffer.alloc(4)]);
}

test('extracts MPEG-TS payload from VidZee PNG-wrapped segments', () => {
    const ts = Buffer.alloc(600);
    for (let offset = 0; offset < ts.length; offset += 188) ts[offset] = 0x47;

    const png = Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        makePngChunk('IHDR', Buffer.alloc(13)),
        makePngChunk('tsDa', ts),
        makePngChunk('IEND', Buffer.alloc(0))
    ]);

    const extracted = _extractTsPayload(png);
    assert.ok(extracted);
    assert.equal(extracted.length, ts.length);
    assert.deepEqual(extracted, ts);
});

test('ignores buffers that are not PNG-wrapped TS', () => {
    assert.equal(_extractTsPayload(Buffer.from('not a png')), null);
    assert.equal(_extractTsPayload(Buffer.alloc(1024, 0x47)), null);
});

test('uses forwarded protocol and host for proxy origin', () => {
    const req = {
        headers: { 'x-forwarded-proto': 'https,http' },
        protocol: 'http',
        get: (name) => (name === 'host' ? 'addon.example.test' : null)
    };

    assert.equal(getRequestOrigin(req), 'https://addon.example.test');
});
