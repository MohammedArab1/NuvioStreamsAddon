/**
 * MovieBox streaming provider integration for Stremio.
 *
 * MovieBox now requires:
 *   1. A signed guest bootstrap request to obtain an Authorization token.
 *   2. The mobile search API to resolve a title to a subject + detail slug.
 *   3. The H5 play endpoint for full-length streams (the mobile play-info
 *      endpoint only returns a 23-second sample).
 *
 * The region gate is bypassed with the X-Forwarded-For header; override it with
 * MOVIEBOX_XFF if needed. CDN MP4s require Referer: https://movieboxhd.net/.
 */

const crypto = require('crypto');
const CryptoJS = require('crypto-js');

const TMDB_API_KEY = process.env.TMDB_API_KEY || '68e094699525b18a70bab2f86b1fa706';
const PRIMARY_KEY = process.env.MOVIEBOX_PRIMARY_KEY || '76iRl07s0xSN9jqmEWAt79EBJZulIQIsV64FZr2O';
const XFF = process.env.MOVIEBOX_XFF || '49.36.83.1';

const MOBILE_BASE = (process.env.MOVIEBOX_API_BASE || 'https://api.aoneroom.com/wefeed-mobile-bff').replace(/\/+$/, '');
const BOOTSTRAP_URL = process.env.MOVIEBOX_BOOTSTRAP_URL
    || `${MOBILE_BASE}/tab/ranking-list?tabId=0&categoryType=4516404531735022304&page=1&perPage=1`;

const H5_BASES = (process.env.MOVIEBOX_H5_BASE
    || 'https://h5-api.aoneroom.com,https://moviebox.ph,https://netnaija.film,https://123moviesfree.club,https://movie-box.co,https://movieboxonline.net')
    .split(',')
    .map((value) => value.trim().replace(/\/+$/, ''))
    .filter(Boolean);

const CDN_REFERER = process.env.MOVIEBOX_CDN_REFERER || 'https://movieboxhd.net/';
const MOBILE_UA = 'com.community.oneroom/50020126 (Linux; U; Android 14; en_IN; Pixel 6; Build/UD1A.230803.041; Cronet/145.0.7582.0)';
const WEB_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const REQUEST_TIMEOUT_MS = 20000;
const DEVICE_ID = process.env.MOVIEBOX_DEVICE_ID || crypto.randomBytes(8).toString('hex');

const CLIENT_INFO = JSON.stringify({
    package_name: 'com.community.oneroom',
    version_name: '4.0.02',
    version_code: 50020126,
    os: 'android',
    os_version: '14',
    device_id: DEVICE_ID,
    install_store: 'official',
    gaid: '',
    brand: 'Google',
    model: 'Pixel 6',
    system_language: 'en',
    net: 'NETWORK_WIFI',
    region: 'IN',
    timezone: 'Asia/Calcutta',
    sp_code: '404'
});

let authToken = null;
let authTokenExpiresAt = 0;
let authPromise = null;

function md5Hex(data) {
    return CryptoJS.MD5(data).toString(CryptoJS.enc.Hex);
}

function decodeJwtExpiry(token) {
    try {
        const payload = token.split('.')[1];
        if (!payload) return null;
        const padded = payload.replace(/-/g, '+').replace(/_/g, '/')
            .padEnd(Math.ceil(payload.length / 4) * 4, '=');
        const json = Buffer.from(padded, 'base64').toString('utf8');
        const data = JSON.parse(json);
        return typeof data.exp === 'number' ? data.exp : null;
    } catch (_) {
        return null;
    }
}

function signRequest(keyB64, url, method = 'GET', body = '', timestamp = Date.now()) {
    const parsed = new URL(url);
    const path = parsed.pathname || '/';
    const params = [];

    parsed.searchParams.forEach((value, key) => {
        params.push([decodeURIComponent(key), decodeURIComponent(value)]);
    });
    params.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

    const query = params.map(([key, value]) => `${key}=${value}`).join('&');
    const canonicalUrl = query ? `${path}?${query}` : path;

    let bodyHash = '';
    let bodyLength = '';

    if (body) {
        const bodyUtf8 = CryptoJS.enc.Utf8.parse(body);
        bodyLength = String(bodyUtf8.sigBytes);
        bodyHash = md5Hex(bodyUtf8);
    }

    const canonical = [
        method.toUpperCase(),
        'application/json',
        'application/json',
        bodyLength,
        String(timestamp),
        bodyHash,
        canonicalUrl
    ].join('\n');

    const key = CryptoJS.enc.Base64.parse(keyB64);
    const signature = CryptoJS.HmacMD5(canonical, key).toString(CryptoJS.enc.Base64);

    return {
        xTrSignature: `${timestamp}|2|${signature}`,
        xClientToken: `${timestamp},${md5Hex(String(timestamp).split('').reverse().join(''))}`
    };
}

function buildMobileHeaders(url, method = 'GET', body = '', token = null) {
    const { xTrSignature, xClientToken } = signRequest(PRIMARY_KEY, url, method, body);
    const headers = {
        'User-Agent': MOBILE_UA,
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Connection': 'keep-alive',
        'x-client-token': xClientToken,
        'x-tr-signature': xTrSignature,
        'x-client-info': CLIENT_INFO,
        'x-client-status': '0',
        'x-forwarded-for': XFF,
        'x-real-ip': XFF
    };

    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    return headers;
}

async function fetchWithTimeout(url, options = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
        const response = await fetch(url, { ...options, signal: controller.signal });
        const text = await response.text();
        let json = null;
        try {
            json = JSON.parse(text);
        } catch (_) {
            // Non-JSON responses are handled by callers.
        }
        return { response, text, json };
    } finally {
        clearTimeout(timer);
    }
}

function updateAuthTokenFromHeader(response) {
    const xUser = response.headers.get('x-user');
    if (!xUser) return;

    try {
        const data = JSON.parse(xUser);
        if (data && data.token) {
            authToken = data.token;
            const expiry = decodeJwtExpiry(data.token);
            authTokenExpiresAt = expiry ? expiry * 1000 : Date.now() + 3600000;
        }
    } catch (_) {
        // Ignore malformed x-user headers.
    }
}

function hasFreshToken() {
    return Boolean(authToken) && Date.now() < authTokenExpiresAt - 300000;
}

async function bootstrapToken(force = false) {
    if (!force && hasFreshToken()) return authToken;
    if (authPromise) return authPromise;

    authPromise = (async () => {
        const headers = buildMobileHeaders(BOOTSTRAP_URL);
        const { response, text, json } = await fetchWithTimeout(BOOTSTRAP_URL, { headers });

        if (!response.ok) {
            const message = json?.message || text.slice(0, 120);
            throw new Error(`MovieBox bootstrap failed: HTTP ${response.status} ${message}`);
        }

        updateAuthTokenFromHeader(response);
        if (!authToken) {
            throw new Error('MovieBox bootstrap did not return an x-user token');
        }

        return authToken;
    })().finally(() => {
        authPromise = null;
    });

    return authPromise;
}

async function mobileRequest(path, options = {}) {
    const method = options.method || 'GET';
    const body = options.body ? JSON.stringify(options.body) : '';
    const retry = options.retry !== false;
    const token = await bootstrapToken();

    const url = `${MOBILE_BASE}${path}`;
    const { response, text, json } = await fetchWithTimeout(url, {
        method,
        headers: buildMobileHeaders(url, method, body, token),
        body: method === 'POST' ? body : undefined
    });

    updateAuthTokenFromHeader(response);

    if ((response.status === 401 || response.status === 441) && retry) {
        await bootstrapToken(true);
        return mobileRequest(path, { ...options, retry: false });
    }

    if (!response.ok) {
        throw new Error(`MovieBox API ${response.status}: ${json?.message || text.slice(0, 120)}`);
    }

    if (json && typeof json.code !== 'undefined' && json.code !== 0) {
        throw new Error(`MovieBox API ${json.code}: ${json.message || 'Unknown error'}`);
    }

    return json;
}

function normalizeTitle(title) {
    return String(title || '')
        .toLowerCase()
        .replace(/\[[^\]]*\]/g, ' ')
        .replace(/\([^)]*\)/g, ' ')
        .replace(/\b(19|20)\d{2}\b/g, ' ')
        .replace(/[^a-z0-9]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function titleSimilarity(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;

    const wordsA = a.split(' ').filter(Boolean);
    const wordsB = b.split(' ').filter(Boolean);
    if (!wordsA.length || !wordsB.length) return 0;

    const setA = new Set(wordsA);
    const setB = new Set(wordsB);
    let intersection = 0;
    for (const word of setA) {
        if (setB.has(word)) intersection++;
    }

    const containment = (a.includes(b) || b.includes(a))
        ? Math.min(a.length, b.length) / Math.max(a.length, b.length)
        : 0;

    return Math.max(intersection / Math.max(setA.size, setB.size), containment * 0.9);
}

function extractSlug(value) {
    const text = String(value || '').trim();
    if (!text) return '';
    const withoutQuery = text.split('?')[0].replace(/\/+$/, '');
    return withoutQuery.split('/').filter(Boolean).pop() || '';
}

function normalizeSubject(item) {
    return {
        subjectId: String(item.subjectId || item.id || ''),
        subjectType: Number(item.subjectType || 0),
        title: item.title || item.name || '',
        language: item.language || '',
        releaseDate: item.releaseDate || '',
        hasResource: Boolean(item.hasResource),
        detailSlug: extractSlug(item.detailUrl || item.detailPath || ''),
        resourceDetectors: Array.isArray(item.resourceDetectors) ? item.resourceDetectors : [],
        raw: item
    };
}

function subjectScore(subject, targetTitle, targetYear, expectedType) {
    let score = titleSimilarity(targetTitle, normalizeTitle(subject.title));

    if (subject.subjectType !== expectedType) score -= 1;
    if (subject.hasResource) score += 0.05;

    const releaseYear = String(subject.releaseDate || '').slice(0, 4);
    if (targetYear && releaseYear) {
        if (releaseYear === String(targetYear)) score += 0.15;
        else if (Math.abs(Number(releaseYear) - Number(targetYear)) > 1) score -= 0.1;
    }

    return score;
}

async function searchSubjects(keyword) {
    const json = await mobileRequest('/subject-api/search', {
        method: 'POST',
        body: { page: 1, perPage: 10, keyword }
    });

    const data = json?.data || {};
    let items = [];

    if (Array.isArray(data.items)) {
        items = data.items;
    } else if (Array.isArray(data.list)) {
        items = data.list;
    } else if (Array.isArray(data.results)) {
        for (const result of data.results) {
            if (Array.isArray(result.subjects)) items.push(...result.subjects);
            else if (result.subject) items.push(result.subject);
        }
    }

    return items.map(normalizeSubject).filter((subject) => subject.subjectId && subject.title);
}

async function getTmdbInfo(tmdbId, mediaType) {
    const type = mediaType === 'tv' ? 'tv' : 'movie';
    const url = `https://api.themoviedb.org/3/${type}/${encodeURIComponent(tmdbId)}?api_key=${TMDB_API_KEY}`;
    const { response, json } = await fetchWithTimeout(url);

    if (!response.ok || !json) {
        throw new Error(`TMDB request failed: HTTP ${response.status}`);
    }

    const title = mediaType === 'tv' ? json.name : json.title;
    const year = mediaType === 'tv'
        ? String(json.first_air_date || '').slice(0, 4)
        : String(json.release_date || '').slice(0, 4);

    if (!title) throw new Error('TMDB response did not contain a title');
    return { title, year, json };
}

function buildH5PlayUrl(base, subject, mediaType, seasonNum, episodeNum) {
    const se = mediaType === 'tv' ? (seasonNum || 1) : 0;
    const ep = mediaType === 'tv' ? (episodeNum || 1) : 0;
    const slug = subject.detailSlug;

    return `${base}/wefeed-h5api-bff/subject/play` +
        `?subjectId=${encodeURIComponent(subject.subjectId)}` +
        `&se=${se}&ep=${ep}` +
        `&detailPath=${encodeURIComponent(slug)}` +
        '&streamSignType=1&supportCodecs%5Bhevc%5D=1&supportCodecs%5Bh264%5D=1';
}

function buildH5Headers(base, subject, token, mediaType) {
    const slug = subject.detailSlug;
    // The H5 player uses the /movies/ detail path for both movies and series.
    const referer = `${base}/movies/${slug}?id=${subject.subjectId}` +
        '&type=/movie/detail&detailSe=&detailEp=&lang=en';

    return {
        'User-Agent': WEB_UA,
        'Referer': referer,
        'Accept': 'application/json',
        'x-client-info': '{"timezone":"Asia/Calcutta"}',
        'x-request-lang': 'en',
        'x-vip-restrict': '0',
        'x-no-high-risk-restrict': '0',
        'x-source': 'moviebox',
        'Authorization': `Bearer ${token}`,
        'x-forwarded-for': XFF,
        'x-real-ip': XFF
    };
}

async function getH5Play(subject, mediaType, seasonNum, episodeNum) {
    if (!subject.detailSlug) {
        throw new Error('MovieBox subject does not contain a detail slug');
    }

    const token = await bootstrapToken();
    const errors = [];

    for (const base of H5_BASES) {
        const playUrl = buildH5PlayUrl(base, subject, mediaType, seasonNum, episodeNum);

        try {
            const { response, text, json } = await fetchWithTimeout(playUrl, {
                headers: buildH5Headers(base, subject, token, mediaType)
            });

            updateAuthTokenFromHeader(response);

            if (!response.ok) {
                errors.push(`${base}: HTTP ${response.status}`);
                continue;
            }

            if (!json || json.code !== 0) {
                errors.push(`${base}: ${json?.message || text.slice(0, 80)}`);
                continue;
            }

            const data = json.data || {};
            const hasStreams = Array.isArray(data.streams) && data.streams.length > 0;
            const hasDash = Array.isArray(data.dash) && data.dash.length > 0;
            const hasHls = Array.isArray(data.hls) && data.hls.length > 0;

            if (hasStreams || hasDash || hasHls) {
                console.log(`[MovieBox] Playback resolved via ${base}`);
                return data;
            }

            errors.push(`${base}: no streams`);
        } catch (error) {
            errors.push(`${base}: ${error.message}`);
        }
    }

    throw new Error(`MovieBox H5 playback failed (${errors.join('; ')})`);
}

function formatQuality(value) {
    const text = String(value || '').trim();
    const match = text.match(/(\d{3,4})/);
    return match ? `${match[1]}p` : (text || 'Unknown');
}

function formatSize(bytes) {
    const size = Number(bytes);
    if (!Number.isFinite(size) || size <= 0) return '';

    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let value = size;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024;
        unit++;
    }
    return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unit]}`;
}

function detectLanguage(subject) {
    const bracket = String(subject.title || '').match(/\[([^\]]+)\]/);
    if (bracket && bracket[1]) return bracket[1].trim();

    const language = String(subject.language || '').trim();
    return language && language.toLowerCase() !== 'english' ? language : '';
}

function buildCdnProxyHeaders() {
    return {
        'Referer': CDN_REFERER,
        'User-Agent': WEB_UA
    };
}

async function isStreamReachable(url) {
    if (process.env.DISABLE_URL_VALIDATION === 'true') return true;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    try {
        const response = await fetch(url, {
            headers: {
                'User-Agent': WEB_UA,
                'Referer': CDN_REFERER,
                'Range': 'bytes=0-1'
            },
            signal: controller.signal
        });

        if (response.body) {
            try {
                await response.body.cancel();
            } catch (_) {
                // Ignore cancel errors.
            }
        }

        if (response.status === 200 || response.status === 206) {
            return true;
        }

        let host = '';
        try {
            host = new URL(url).host;
        } catch (_) {
            // Ignore malformed URL.
        }
        console.log(`[MovieBox] CDN rejected ${host || 'stream'}: HTTP ${response.status}`);
        return false;
    } catch (error) {
        console.log(`[MovieBox] CDN check failed: ${error.message}`);
        return false;
    } finally {
        clearTimeout(timer);
    }
}

async function filterPlayableStreams(streams) {
    if (streams.length === 0) return streams;

    const checks = await Promise.all(
        streams.map(async (stream) => ((await isStreamReachable(stream.url)) ? stream : null))
    );

    return checks.filter(Boolean);
}

function mapPlaybackStreams(data, subject) {
    const language = detectLanguage(subject);
    const streams = [];
    const seen = new Set();

    for (const item of (data.streams || [])) {
        if (!item || !item.url || item.vipLocked === true) continue;

        const quality = formatQuality(item.resolutions);
        const size = formatSize(item.size);
        const urlKey = `${item.url}|${quality}`;
        if (seen.has(urlKey)) continue;
        seen.add(urlKey);

        const codec = item.codecName ? String(item.codecName).toUpperCase() : '';
        const titleParts = [subject.title, quality];
        if (size) titleParts.push(size);
        if (codec) titleParts.push(codec);

        const nameParts = ['MovieBox', quality];
        if (language) nameParts.push(language);

        streams.push({
            name: nameParts.join(' - '),
            title: titleParts.join(' • '),
            url: item.url,
            quality,
            provider: 'MovieBox',
            size: size || 'Unknown size',
            behaviorHints: {
                notWebReady: true,
                proxyHeaders: {
                    request: buildCdnProxyHeaders()
                }
            }
        });
    }

    // Fallback for movies: full links embedded in the search result.
    if (streams.length === 0 && subject.resourceDetectors.length > 0) {
        for (const detector of subject.resourceDetectors) {
            const resolutions = Array.isArray(detector.resolutionList) ? detector.resolutionList : [];
            for (const resource of resolutions) {
                const url = resource.resourceLink || resource.downloadUrl;
                if (!url || !/^https?:\/\//i.test(url)) continue;

                const quality = formatQuality(resource.resolution);
                const size = formatSize(resource.size);
                const urlKey = `${url}|${quality}`;
                if (seen.has(urlKey)) continue;
                seen.add(urlKey);

                streams.push({
                    name: `MovieBox - ${quality}${language ? ` - ${language}` : ''}`,
                    title: `${subject.title} • ${quality}${size ? ` • ${size}` : ''}`,
                    url,
                    quality,
                    provider: 'MovieBox',
                    size: size || 'Unknown size',
                    behaviorHints: {
                        notWebReady: true,
                        proxyHeaders: {
                            request: buildCdnProxyHeaders()
                        }
                    }
                });
            }
        }
    }

    streams.sort((a, b) => {
        const qualityA = Number((a.quality || '').replace(/[^\d]/g, '')) || 0;
        const qualityB = Number((b.quality || '').replace(/[^\d]/g, '')) || 0;
        return qualityB - qualityA;
    });

    return streams;
}

async function getMovieBoxStreams(tmdbId, mediaType = 'movie', seasonNum = null, episodeNum = null) {
    console.log(`[MovieBox] Fetching streams for TMDB ID: ${tmdbId}, Type: ${mediaType}`);

    try {
        if (mediaType === 'tv' && (seasonNum === null || episodeNum === null)) {
            throw new Error('TV requests require season and episode numbers');
        }

        const tmdb = await getTmdbInfo(tmdbId, mediaType);
        console.log(`[MovieBox] Searching for: "${tmdb.title}" (${tmdb.year})`);

        const subjects = await searchSubjects(tmdb.title);
        if (subjects.length === 0) {
            console.log('[MovieBox] No search results found');
            return [];
        }

        const expectedType = mediaType === 'tv' ? 2 : 1;
        const normalizedTarget = normalizeTitle(tmdb.title);
        const candidates = subjects
            .map((subject) => ({
                subject,
                score: subjectScore(subject, normalizedTarget, tmdb.year, expectedType)
            }))
            .filter((entry) => entry.subject.subjectType === expectedType && entry.score >= 0.65)
            .sort((a, b) => b.score - a.score);

        if (candidates.length === 0) {
            console.log('[MovieBox] No matching movie/series results');
            return [];
        }

        // Try the best matches in order. Dubs can share a title but only some
        // of them have playback resources, so never assume the first is usable.
        for (const candidate of candidates.slice(0, 5)) {
            const subject = candidate.subject;
            console.log(
                `[MovieBox] Trying: "${subject.title}" ` +
                `(${subject.releaseDate || 'unknown'}, score ${candidate.score.toFixed(2)})`
            );

            let playback = null;
            if (subject.detailSlug) {
                try {
                    playback = await getH5Play(subject, mediaType, seasonNum, episodeNum);
                } catch (error) {
                    console.log(`[MovieBox] H5 playback unavailable: ${error.message}`);
                }
            }

            const streams = await filterPlayableStreams(
                mapPlaybackStreams(playback || { streams: [] }, subject)
            );
            if (streams.length > 0) {
                console.log(`[MovieBox] Found ${streams.length} playable streams for "${subject.title}"`);
                return streams;
            }
        }

        console.log('[MovieBox] No playable streams found');
        return [];
    } catch (error) {
        console.error(`[MovieBox] Error in getMovieBoxStreams: ${error.message}`);
        return [];
    }
}

module.exports = {
    getMovieBoxStreams,
    _buildMobileHeaders: buildMobileHeaders,
    _extractSlug: extractSlug,
    _formatQuality: formatQuality,
    _mapPlaybackStreams: mapPlaybackStreams,
    _normalizeTitle: normalizeTitle,
    _signRequest: signRequest,
    _titleSimilarity: titleSimilarity
};
