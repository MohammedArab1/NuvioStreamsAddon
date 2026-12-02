/**
 * Small signed HLS proxy used by providers whose playlists/segments require
 * upstream headers (Origin/Referer). Stremio does not reliably forward
 * behaviorHints.proxyHeaders to child playlist and segment requests, so we
 * rewrite the playlist to route every request back through the addon.
 */

const crypto = require('crypto');
const axios = require('axios');
const { getConfig } = require('../src/config');

const config = getConfig();
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const SECRET = config.hlsProxySecret || crypto.randomBytes(32).toString('hex');
const REQUEST_TIMEOUT_MS = 30000;

const PRESETS = {
    vidzee: {
        origin: 'https://player.vidzee.wtf',
        referer: 'https://player.vidzee.wtf/',
        userAgent: USER_AGENT,
        unwrapPngTs: true
    },
    vidsrc: {
        origin: 'https://stellarconductornexus.com',
        referer: 'https://stellarconductornexus.com/',
        userAgent: USER_AGENT,
        // The /pl/ playlists require the segment token on every child request.
        propagateQuery: ['token'],
        // The stream host serves MPEG-TS with a text/html header.
        forceMediaType: 'video/mp2t'
    }
};

function maskUrl(url) {
    return String(url).replace(/([?&]token=)[^&]+/g, '$1***');
}

function getPreset(name) {
    const preset = PRESETS[name];
    if (!preset) {
        throw new Error(`Unknown HLS proxy preset: ${name}`);
    }
    return preset;
}

function signUrl(presetName, encodedUrl, encodedReferer = '') {
    return crypto
        .createHmac('sha256', SECRET)
        .update(`${presetName}:${encodedUrl}:${encodedReferer}`)
        .digest('base64url');
}

function verifySignature(presetName, encodedUrl, signature, encodedReferer = '') {
    if (!encodedUrl || !signature) return false;

    const expected = signUrl(presetName, encodedUrl, encodedReferer);
    const actualBuffer = Buffer.from(String(signature));
    const expectedBuffer = Buffer.from(expected);

    if (actualBuffer.length !== expectedBuffer.length) return false;
    return crypto.timingSafeEqual(actualBuffer, expectedBuffer);
}

function buildProxyUrl(origin, presetName, upstreamUrl, extension = 'bin', options = {}) {
    getPreset(presetName);

    const encodedUrl = Buffer.from(String(upstreamUrl), 'utf8').toString('base64url');
    const encodedReferer = options.referer
        ? Buffer.from(String(options.referer), 'utf8').toString('base64url')
        : '';
    const signature = signUrl(presetName, encodedUrl, encodedReferer);
    const base = String(origin).replace(/\/+$/, '');
    const safeExtension = String(extension || 'bin').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'bin';

    // HLS players (libmpv/ffmpeg) use the URL extension to decide whether a
    // child URI is a playlist or a media segment, so keep an explicit filename.
    let url = `${base}/proxy/${presetName}/file.${safeExtension}` +
        `?u=${encodeURIComponent(encodedUrl)}&s=${encodeURIComponent(signature)}`;
    if (encodedReferer) {
        url += `&r=${encodeURIComponent(encodedReferer)}`;
    }
    return url;
}

function getRequestOrigin(req) {
    if (config.publicBaseUrl) return config.publicBaseUrl;

    const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
        .split(',')[0]
        .trim();
    const protocol = forwardedProto || req.protocol;
    const host = req.get('host');

    if (host) return `${protocol}://${host}`;
    return `${protocol}://localhost:${config.port}`;
}

const MEDIA_EXTENSIONS = new Set([
    'ts', 'm4s', 'mp4', 'm4v', 'm4a', 'aac', 'mp3', 'vtt', 'webvtt', 'cmfv', 'cmfa'
]);

function getPathExtension(url) {
    try {
        const match = new URL(url).pathname.toLowerCase().match(/\.([a-z0-9]{1,5})$/);
        return match ? match[1] : null;
    } catch (_) {
        return null;
    }
}

function getTagExtension(line, uri) {
    if (/^#EXT-X-(?:SESSION-)?KEY/i.test(line)) return 'key';
    if (/^#EXT-X-MAP/i.test(line)) return getPathExtension(uri) || 'mp4';
    if (/^#EXT-X-I-FRAME-STREAM-INF/i.test(line)) return 'm3u8';
    if (/^#EXT-X-MEDIA/i.test(line)) {
        return /TYPE=SUBTITLES/i.test(line) ? 'vtt' : 'm3u8';
    }
    return getPathExtension(uri) || 'bin';
}

function getSegmentExtension(uri) {
    const extension = getPathExtension(uri);
    return extension && MEDIA_EXTENSIONS.has(extension) ? extension : 'ts';
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * VidZee wraps MPEG-TS segments in a PNG container. The browser player handles
 * it, but Stremio's bundled ffmpeg detects png_pipe and rejects the segment.
 * Extract the TS payload from the custom tsDa chunk, or scan for TS sync bytes.
 */
function extractTsPayload(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length < 16) return null;
    if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) return null;

    let position = 8;
    while (position + 8 <= buffer.length) {
        const length = buffer.readUInt32BE(position);
        const type = buffer.subarray(position + 4, position + 8).toString('ascii');
        const dataStart = position + 8;
        const dataEnd = dataStart + length;

        if (dataEnd > buffer.length) break;

        if (length > 0) {
            const startsWithTs = buffer[dataStart] === 0x47;
            const hasSync = dataStart + 376 < buffer.length
                && buffer[dataStart + 188] === 0x47
                && buffer[dataStart + 376] === 0x47;

            if (type === 'tsDa' || (startsWithTs && hasSync)) {
                return buffer.subarray(dataStart, dataEnd);
            }
        }

        if (type === 'IEND') break;
        position = dataEnd + 4; // skip CRC
    }

    // Fallback for PNG variants: locate three TS sync bytes at 188-byte spacing.
    const limit = Math.min(buffer.length - 376, 2048);
    for (let offset = 0; offset < limit; offset++) {
        if (buffer[offset] === 0x47
            && buffer[offset + 188] === 0x47
            && buffer[offset + 376] === 0x47) {
            return buffer.subarray(offset);
        }
    }

    return null;
}

function rewritePlaylist(playlist, playlistUrl, makeProxyUrl, options = {}) {
    const propagateQuery = Array.isArray(options.propagateQuery) ? options.propagateQuery : [];
    const playlistOrigin = (() => {
        try {
            return new URL(playlistUrl).origin;
        } catch (_) {
            return '';
        }
    })();

    const resolveUri = (uri) => {
        if (!uri || /^(data:|blob:)/i.test(uri)) return null;
        try {
            const resolved = new URL(uri, playlistUrl);
            const parent = new URL(playlistUrl);

            // Static VidSrc playlists omit the token on child URIs; the player
            // stamps it on every request. Keep it on same-origin children.
            if (resolved.origin === playlistOrigin) {
                for (const name of propagateQuery) {
                    if (!resolved.searchParams.has(name) && parent.searchParams.has(name)) {
                        resolved.searchParams.set(name, parent.searchParams.get(name));
                    }
                }
            }

            return resolved.toString();
        } catch (_) {
            return null;
        }
    };

    let nextLineIsPlaylist = false;

    return playlist
        .split(/\r?\n/)
        .map((line) => {
            if (!line) return line;

            if (line.startsWith('#')) {
                const rewritten = line.replace(/URI="([^"]+)"/g, (match, uri) => {
                    const resolved = resolveUri(uri);
                    return resolved ? `URI="${makeProxyUrl(resolved, getTagExtension(line, resolved))}"` : match;
                });

                if (/^#EXT-X-STREAM-INF/i.test(line)) {
                    nextLineIsPlaylist = true;
                }

                return rewritten;
            }

            const resolved = resolveUri(line.trim());
            if (!resolved) return line;

            const proxyUrl = makeProxyUrl(
                resolved,
                nextLineIsPlaylist ? 'm3u8' : getSegmentExtension(resolved)
            );
            nextLineIsPlaylist = false;
            return proxyUrl;
        })
        .join('\n');
}

async function handleRequest(req, res, presetName) {
    let preset;
    try {
        preset = getPreset(presetName);
    } catch (error) {
        return res.status(404).type('text/plain').send(error.message);
    }

    const encodedUrl = req.query.u ? String(req.query.u) : '';
    const signature = req.query.s ? String(req.query.s) : '';
    const encodedReferer = req.query.r ? String(req.query.r) : '';

    if (!verifySignature(presetName, encodedUrl, signature, encodedReferer)) {
        console.warn(
            `[HLS Proxy] Invalid signature from ua="${req.get('user-agent') || ''}" ` +
            `path="${req.path}"`
        );
        return res.status(403).type('text/plain').send('Invalid proxy signature');
    }

    let upstreamUrl;
    try {
        upstreamUrl = Buffer.from(encodedUrl, 'base64url').toString('utf8');
        const parsed = new URL(upstreamUrl);
        if (!/^https?:$/.test(parsed.protocol)) throw new Error('Unsupported protocol');
    } catch (_) {
        return res.status(400).type('text/plain').send('Invalid upstream URL');
    }

    let upstreamReferer = preset.referer;
    let upstreamOrigin = preset.origin;
    if (encodedReferer) {
        try {
            upstreamReferer = Buffer.from(encodedReferer, 'base64url').toString('utf8');
            const parsedReferer = new URL(upstreamReferer);
            if (!/^https?:$/.test(parsedReferer.protocol)) throw new Error('Unsupported protocol');
            upstreamOrigin = parsedReferer.origin;
        } catch (_) {
            return res.status(400).type('text/plain').send('Invalid upstream referer');
        }
    }

    // Log playlist requests only: this is enough to identify which stream was
    // selected without flooding the log with every media segment.
    if (req.path.endsWith('.m3u8') || req.path === `/proxy/${presetName}`) {
        console.log(
            `[HLS Proxy] ${req.method} ${req.originalUrl} ` +
            `ua="${req.get('user-agent') || ''}"`
        );
    }

    const requestHeaders = {
        'User-Agent': preset.userAgent,
        'Accept': '*/*',
        'Origin': upstreamOrigin,
        'Referer': upstreamReferer
    };

    if (req.headers.range) {
        requestHeaders.Range = req.headers.range;
    }

    try {
        const upstream = await axios.get(upstreamUrl, {
            headers: requestHeaders,
            responseType: 'arraybuffer',
            timeout: REQUEST_TIMEOUT_MS,
            maxRedirects: 5,
            maxContentLength: Infinity,
            maxBodyLength: Infinity,
            validateStatus: () => true
        });

        if (upstream.status >= 400) {
            console.error(`[HLS Proxy] Upstream ${upstream.status} for ${maskUrl(upstreamUrl)}`);
            return res.status(upstream.status).type('text/plain').send('Upstream request failed');
        }

        const body = Buffer.from(upstream.data);
        const contentType = String(upstream.headers['content-type'] || '');
        const looksLikePlaylist = /mpegurl/i.test(contentType)
            || /\.m3u8(?:$|\?)/i.test(upstreamUrl)
            || body.slice(0, 16).toString('utf8').trimStart().startsWith('#EXTM3U');

        if (looksLikePlaylist) {
            const origin = getRequestOrigin(req);
            const text = body.toString('utf8');
            const rewritten = rewritePlaylist(
                text,
                upstreamUrl,
                (uri, extension) => buildProxyUrl(
                    origin,
                    presetName,
                    uri,
                    extension,
                    encodedReferer ? { referer: upstreamReferer } : {}
                ),
                { propagateQuery: preset.propagateQuery }
            );

            res.status(200);
            res.set('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
            res.set('Cache-Control', 'no-store');
            return res.send(rewritten);
        }

        let payload = body;
        let responseType = contentType;

        if (preset.forceMediaType) {
            responseType = preset.forceMediaType;
        }

        if (preset.unwrapPngTs) {
            const tsPayload = extractTsPayload(body);
            if (tsPayload) {
                payload = tsPayload;
                responseType = 'video/mp2t';
            }
        }

        res.status(upstream.status);
        if (responseType) res.set('Content-Type', responseType);
        if (upstream.headers['content-range']) {
            res.set('Content-Range', upstream.headers['content-range']);
        }
        if (upstream.headers['accept-ranges']) {
            res.set('Accept-Ranges', upstream.headers['accept-ranges']);
        }
        res.set('Cache-Control', 'no-store');
        return res.send(payload);
    } catch (error) {
        console.error(`[HLS Proxy] Error for ${maskUrl(upstreamUrl)}: ${error.message}`);
        return res.status(502).type('text/plain').send('Proxy request failed');
    }
}

module.exports = {
    PRESETS,
    buildProxyUrl,
    getRequestOrigin,
    handleRequest,
    rewritePlaylist,
    verifySignature,
    _extractTsPayload: extractTsPayload,
    _signUrl: signUrl
};
