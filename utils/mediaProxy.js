/**
 * Signed media proxy for large MP4 files (Akwam, ArabSeed).
 *
 * HLS has its own playlist-aware proxy. This one streams a single file with
 * byte-range support so Stremio can seek without buffering the whole video in
 * memory. It also fixes HTTP-only CDN URLs and expired upstream TLS by exposing
 * an HTTPS URL from the addon.
 */

const crypto = require('node:crypto');
const http = require('node:http');
const https = require('node:https');

const { getConfig } = require('../src/config');
const logger = require('../src/logger');
const { assertHttpUrl, safeLookup } = require('../src/net/urlSafety');

const config = getConfig();
const SECRET = config.hlsProxySecret || crypto.randomBytes(32).toString('hex');
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
const USER_AGENT =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const PRESET_REFERERS = {
    akwam: 'https://akwam.ss/',
    arabseed: 'https://m.myseed.tv/'
};
const DEFAULT_PRESET = 'akwam';

function safePreset(value) {
    const preset = String(value || '').toLowerCase();
    return /^[a-z0-9-]+$/.test(preset) ? preset : DEFAULT_PRESET;
}

function signUrl(encodedUrl, encodedReferer, expiresAt, preset = DEFAULT_PRESET) {
    return crypto
        .createHmac('sha256', SECRET)
        .update(`${safePreset(preset)}:${encodedUrl}:${encodedReferer}:${expiresAt}`)
        .digest('base64url');
}

function verifySignature(encodedUrl, encodedReferer, expiresAt, signature, preset = DEFAULT_PRESET) {
    if (!encodedUrl || !expiresAt || !signature) return false;
    const expiry = Number(expiresAt);
    if (!Number.isInteger(expiry) || expiry < Math.floor(Date.now() / 1000)) return false;

    const expected = signUrl(encodedUrl, encodedReferer, expiresAt, preset);
    const actualBuffer = Buffer.from(String(signature));
    const expectedBuffer = Buffer.from(expected);
    if (actualBuffer.length !== expectedBuffer.length) return false;
    return crypto.timingSafeEqual(actualBuffer, expectedBuffer);
}

function buildProxyUrl(origin, upstreamUrl, options = {}) {
    const encodedUrl = Buffer.from(String(upstreamUrl), 'utf8').toString('base64url');
    const encodedReferer = options.referer
        ? Buffer.from(String(options.referer), 'utf8').toString('base64url')
        : '';
    const ttlMs = Number.isFinite(options.ttlMs) ? options.ttlMs : DEFAULT_TTL_MS;
    const expiresAt = String(Math.floor((Date.now() + ttlMs) / 1000));
    const preset = safePreset(options.preset);
    const signature = signUrl(encodedUrl, encodedReferer, expiresAt, preset);
    const base = String(origin).replace(/\/+$/, '');

    let url = `${base}/proxy/${preset}/file.mp4?u=${encodeURIComponent(encodedUrl)}` +
        `&e=${expiresAt}&s=${encodeURIComponent(signature)}`;
    if (encodedReferer) url += `&r=${encodeURIComponent(encodedReferer)}`;
    return url;
}

function requestUpstream(url, headers, redirects = 0) {
    return new Promise((resolve, reject) => {
        let parsed;
        try {
            parsed = assertHttpUrl(url);
        } catch (error) {
            reject(error);
            return;
        }

        const transport = parsed.protocol === 'https:' ? https : http;
        const request = transport.request(
            {
                protocol: parsed.protocol,
                hostname: parsed.hostname,
                port: parsed.port || undefined,
                path: `${parsed.pathname}${parsed.search}`,
                method: 'GET',
                headers,
                lookup: safeLookup,
                timeout: 30000
            },
            (response) => {
                const status = response.statusCode || 502;
                if ([301, 302, 303, 307, 308].includes(status) && response.headers.location && redirects < 3) {
                    response.resume();
                    let next;
                    try {
                        next = new URL(response.headers.location, parsed.href).href;
                        assertHttpUrl(next);
                    } catch (error) {
                        reject(error);
                        return;
                    }
                    resolve(requestUpstream(next, headers, redirects + 1));
                    return;
                }
                resolve({ request, response, url: parsed.href });
            }
        );

        request.on('timeout', () => request.destroy(new Error('Upstream media timeout')));
        request.on('error', reject);
        request.end();
    });
}

async function handleRequest(req, res, preset = DEFAULT_PRESET) {
    const activePreset = safePreset(preset);
    const encodedUrl = req.query.u ? String(req.query.u) : '';
    const encodedReferer = req.query.r ? String(req.query.r) : '';
    const expiresAt = req.query.e ? String(req.query.e) : '';
    const signature = req.query.s ? String(req.query.s) : '';

    if (!verifySignature(encodedUrl, encodedReferer, expiresAt, signature, activePreset)) {
        return res.status(403).type('text/plain').send('Invalid or expired media signature');
    }

    let upstreamUrl;
    let referer = PRESET_REFERERS[activePreset] || PRESET_REFERERS[DEFAULT_PRESET];
    try {
        upstreamUrl = Buffer.from(encodedUrl, 'base64url').toString('utf8');
        assertHttpUrl(upstreamUrl);
        if (encodedReferer) {
            referer = Buffer.from(encodedReferer, 'base64url').toString('utf8');
            assertHttpUrl(referer);
        }
    } catch (_) {
        return res.status(400).type('text/plain').send('Invalid media URL');
    }

    const headers = {
        'User-Agent': USER_AGENT,
        Accept: '*/*',
        Referer: referer
    };
    if (req.headers.range) headers.Range = req.headers.range;

    let upstream;
    try {
        upstream = await requestUpstream(upstreamUrl, headers);
    } catch (error) {
        logger.warn('[media-proxy] Upstream request failed', { error: error.message });
        return res.status(502).type('text/plain').send('Media upstream failed');
    }

    const { request, response } = upstream;
    const status = response.statusCode || 502;

    res.status(status);
    res.set('Cache-Control', 'no-store');
    res.set('Content-Type', 'video/mp4');
    res.set('Accept-Ranges', response.headers['accept-ranges'] || 'bytes');
    if (response.headers['content-length']) res.set('Content-Length', response.headers['content-length']);
    if (response.headers['content-range']) res.set('Content-Range', response.headers['content-range']);

    if (status >= 400) {
        response.resume();
        return res.end();
    }

    if (req.method === 'HEAD') {
        response.resume();
        return res.end();
    }

    res.on('close', () => request.destroy());
    response.on('error', () => {
        request.destroy();
        res.destroy();
    });
    response.pipe(res);
}

module.exports = {
    buildProxyUrl,
    handleRequest,
    verifySignature,
    _signUrl: signUrl
};
