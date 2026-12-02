/**
 * Signed DASH proxy for VidLink.
 *
 * VidLink's player wraps its DASH manifest in a signed `surge.flooderrr.store`
 * URL. Both the manifest and its segments require `Referer: https://vidlink.pro/`
 * and the MPD uses relative `SegmentTemplate` URLs. Stremio expects a plain
 * manifest and does not reliably forward the Referer to child requests, so this
 * proxy fetches the manifest, rewrites its segment templates through a signed
 * route, and forwards the Referer on every segment request.
 */

const crypto = require('node:crypto');
const { Readable } = require('node:stream');

const { getConfig } = require('../src/config');
const logger = require('../src/logger');
const { getRequestOrigin } = require('../src/http/context');
const { assertHttpUrl } = require('../src/net/urlSafety');

const config = getConfig();
const SECRET = config.hlsProxySecret || crypto.randomBytes(32).toString('hex');
const DEFAULT_TTL_MS = 30 * 60 * 1000;
const USER_AGENT =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36';
const REFERER = 'https://vidlink.pro/';
const SURGE_ORIGIN = 'https://surge.flooderrr.store';
const ALLOWED_HOSTS = new Set(['surge.flooderrr.store']);
const REPRESENTATION_PLACEHOLDER = '$RepresentationID$';
const NUMBER_PLACEHOLDER = '$Number%05d$';

function sign(value) {
    return crypto.createHmac('sha256', SECRET).update(value).digest('base64url');
}

function verify(value, signature) {
    const expected = sign(value);
    const actualBuffer = Buffer.from(String(signature || ''));
    const expectedBuffer = Buffer.from(expected);
    if (actualBuffer.length !== expectedBuffer.length) return false;
    return crypto.timingSafeEqual(actualBuffer, expectedBuffer);
}

function signManifest(encodedUrl, expiresAt) {
    return sign(`vidlink:manifest:${encodedUrl}:${expiresAt}`);
}

function signSegment(encodedTemplate, expiresAt) {
    return sign(`vidlink:segment:${encodedTemplate}:${expiresAt}`);
}

function verifyManifestSignature(encodedUrl, expiresAt, signature) {
    if (!encodedUrl || !expiresAt || !signature) return false;
    const expiry = Number(expiresAt);
    if (!Number.isInteger(expiry) || expiry < Math.floor(Date.now() / 1000)) return false;
    return verify(`vidlink:manifest:${encodedUrl}:${expiresAt}`, signature);
}

function verifySegmentSignature(encodedTemplate, expiresAt, signature) {
    if (!encodedTemplate || !expiresAt || !signature) return false;
    const expiry = Number(expiresAt);
    if (!Number.isInteger(expiry) || expiry < Math.floor(Date.now() / 1000)) return false;
    return verify(`vidlink:segment:${encodedTemplate}:${expiresAt}`, signature);
}

function allowedUrl(value) {
    const parsed = assertHttpUrl(value);
    if (!ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())) {
        throw new Error(`DASH host is not allowed: ${parsed.hostname}`);
    }
    return parsed.href;
}

function buildManifestUrl(origin, upstreamUrl, options = {}) {
    const target = allowedUrl(upstreamUrl);
    const encodedUrl = Buffer.from(target, 'utf8').toString('base64url');
    const ttlMs = Number.isFinite(options.ttlMs) ? options.ttlMs : DEFAULT_TTL_MS;
    const expiresAt = String(Math.floor((Date.now() + ttlMs) / 1000));
    const signature = signManifest(encodedUrl, expiresAt);
    const base = String(origin).replace(/\/+$/, '');
    return `${base}/proxy/vidlink/manifest?u=${encodeURIComponent(encodedUrl)}` +
        `&e=${expiresAt}&s=${encodeURIComponent(signature)}`;
}

function rewriteManifest(mpd, origin, options = {}) {
    const ttlMs = Number.isFinite(options.ttlMs) ? options.ttlMs : DEFAULT_TTL_MS;
    const expiresAt = String(Math.floor((Date.now() + ttlMs) / 1000));
    const base = String(origin).replace(/\/+$/, '');

    return String(mpd).replace(/(initialization|media)="([^"]+)"/g, (_, attribute, value) => {
        let absolute;
        try {
            absolute = allowedUrl(new URL(value.replace(/&amp;/g, '&'), SURGE_ORIGIN).href);
        } catch (error) {
            logger.warn('[dash-proxy] Skipping invalid manifest URL', { error: error.message });
            return `${attribute}="${value}"`;
        }

        const encodedTemplate = Buffer.from(absolute, 'utf8').toString('base64url');
        const signature = signSegment(encodedTemplate, expiresAt);
        let proxyUrl = `${base}/proxy/vidlink/segment?t=${encodeURIComponent(encodedTemplate)}` +
            `&r=${REPRESENTATION_PLACEHOLDER}&e=${expiresAt}&s=${encodeURIComponent(signature)}`;
        if (absolute.includes(NUMBER_PLACEHOLDER)) {
            proxyUrl += `&n=${NUMBER_PLACEHOLDER}`;
        }

        return `${attribute}="${proxyUrl.replace(/&/g, '&amp;')}"`;
    });
}

function reconstructSegmentUrl(encodedTemplate, representation, number) {
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(representation)) {
        throw new Error('Invalid DASH representation');
    }
    if (number && !/^\d{1,6}$/.test(number)) {
        throw new Error('Invalid DASH segment number');
    }

    const template = Buffer.from(String(encodedTemplate), 'base64url').toString('utf8');
    const replaced = template
        .replace(/\$RepresentationID\$/g, representation)
        .replace(/\$Number%05d\$/g, number || '');
    return allowedUrl(replaced);
}

function requestOrigin(req) {
    return getRequestOrigin() || `${req.protocol}://${req.get('host')}`;
}

async function fetchUpstream(url, headers, method = 'GET', timeoutMs = 20000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const response = await fetch(url, {
            method,
            redirect: 'follow',
            signal: controller.signal,
            headers
        });
        return { response, controller };
    } finally {
        clearTimeout(timer);
    }
}

async function handleManifest(req, res) {
    const encodedUrl = String(req.query.u || '');
    const expiresAt = String(req.query.e || '');
    const signature = String(req.query.s || '');

    if (!verifyManifestSignature(encodedUrl, expiresAt, signature)) {
        return res.status(403).type('text/plain').send('Invalid or expired DASH manifest signature');
    }

    let upstreamUrl;
    try {
        upstreamUrl = allowedUrl(Buffer.from(encodedUrl, 'base64url').toString('utf8'));
    } catch (_) {
        return res.status(400).type('text/plain').send('Invalid DASH manifest URL');
    }

    let upstream;
    try {
        upstream = await fetchUpstream(upstreamUrl, {
            'User-Agent': USER_AGENT,
            Referer: REFERER,
            Accept: 'application/dash+xml,*/*'
        });
    } catch (error) {
        logger.warn('[dash-proxy] Manifest fetch failed', { error: error.message });
        return res.status(502).type('text/plain').send('DASH manifest upstream failed');
    }

    if (!upstream.response.ok) {
        upstream.response.body?.cancel().catch(() => {});
        return res.status(upstream.response.status).type('text/plain').send('DASH manifest upstream failed');
    }

    let mpd;
    try {
        mpd = await upstream.response.text();
    } catch (error) {
        logger.warn('[dash-proxy] Manifest read failed', { error: error.message });
        return res.status(502).type('text/plain').send('DASH manifest read failed');
    }

    const rewritten = rewriteManifest(mpd, requestOrigin(req));
    return res
        .status(200)
        .type('application/dash+xml')
        .set('Cache-Control', 'no-store')
        .send(rewritten);
}

async function handleSegment(req, res) {
    const encodedTemplate = String(req.query.t || '');
    const representation = String(req.query.r || '');
    const number = String(req.query.n || '');
    const expiresAt = String(req.query.e || '');
    const signature = String(req.query.s || '');

    if (!verifySegmentSignature(encodedTemplate, expiresAt, signature)) {
        return res.status(403).type('text/plain').send('Invalid or expired DASH segment signature');
    }

    let upstreamUrl;
    try {
        upstreamUrl = reconstructSegmentUrl(encodedTemplate, representation, number);
    } catch (_) {
        return res.status(400).type('text/plain').send('Invalid DASH segment URL');
    }

    const headers = {
        'User-Agent': USER_AGENT,
        Referer: REFERER,
        Accept: '*/*'
    };
    if (req.headers.range) headers.Range = req.headers.range;

    let upstream;
    try {
        upstream = await fetchUpstream(upstreamUrl, headers, req.method === 'HEAD' ? 'HEAD' : 'GET', 30000);
    } catch (error) {
        logger.warn('[dash-proxy] Segment fetch failed', { error: error.message });
        return res.status(502).type('text/plain').send('DASH segment upstream failed');
    }

    const response = upstream.response;
    const status = response.status || 502;
    res.status(status);
    res.set('Cache-Control', 'no-store');
    res.set('Content-Type', response.headers.get('content-type') || 'application/octet-stream');
    if (response.headers.get('content-length')) {
        res.set('Content-Length', response.headers.get('content-length'));
    }
    if (response.headers.get('content-range')) {
        res.set('Content-Range', response.headers.get('content-range'));
    }
    if (response.headers.get('accept-ranges')) {
        res.set('Accept-Ranges', response.headers.get('accept-ranges'));
    }

    if (!response.ok || req.method === 'HEAD' || !response.body) {
        response.body?.cancel().catch(() => {});
        return res.end();
    }

    res.on('close', () => upstream.controller.abort());
    Readable.fromWeb(response.body).on('error', () => {
        upstream.controller.abort();
        res.destroy();
    }).pipe(res);
}

async function handleRequest(req, res) {
    if (req.path.endsWith('/manifest')) return handleManifest(req, res);
    if (req.path.endsWith('/segment')) return handleSegment(req, res);
    return res.status(404).type('text/plain').send('Not found');
}

module.exports = {
    buildManifestUrl,
    handleRequest,
    rewriteManifest,
    verifyManifestSignature,
    verifySegmentSignature,
    _reconstructSegmentUrl: reconstructSegmentUrl
};
