/**
 * StreamFlix — general English movies.
 *
 * The catalogue is a 4 MB `data.json` keyed by TMDB ID. Movie files live at
 * `s1/s2/s3.streamflixserver.site` and redirect to signed MKV URLs with range
 * support. TV episodes used the Firebase RTDB WebSocket, but that path now
 * returns `permission_denied`; TV is intentionally unsupported until a new
 * episode API is available.
 */

const { fetchJson } = require('./shared/http');
const { assertHttpUrl } = require('../src/net/urlSafety');

const API_BASE = 'https://api.streamflix.app';
const DATA_URL = `${API_BASE}/data.json`;
const USER_AGENT =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const DEFAULT_BASES = [
    'https://s1.streamflixserver.site/',
    'https://s2.streamflixserver.site/',
    'https://s3.streamflixserver.site/'
];
const DATA_TTL_MS = 30 * 60 * 1000;

let dataCache = null;
let dataCachedAt = 0;

function log(...args) {
    console.log('[StreamFlix]', ...args);
}

function normalizeTitle(value) {
    return String(value || '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
}

function getBases() {
    const configured = String(process.env.STREAMFLIX_CDN_BASES || '')
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean);
    const bases = configured.length ? configured : DEFAULT_BASES;
    const unique = [];
    for (const base of bases) {
        try {
            const normalized = `${assertHttpUrl(base).href.replace(/\/+$/, '')}/`;
            if (!unique.includes(normalized)) unique.push(normalized);
        } catch (_) {
            // Ignore malformed mirror URLs.
        }
    }
    return unique;
}

function movieUrl(base, movielink) {
    const cleanBase = `${String(base).replace(/\/+$/, '')}/`;
    return new URL(String(movielink || '').replace(/^\/+/, ''), cleanBase).href;
}

function formatSize(totalBytes) {
    const bytes = Number(totalBytes);
    if (!Number.isFinite(bytes) || bytes <= 0) return null;
    if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
}

async function getData() {
    if (dataCache && Date.now() - dataCachedAt < DATA_TTL_MS) return dataCache;

    const data = await fetchJson(DATA_URL, {
        timeoutMs: 20000,
        headers: {
            'User-Agent': USER_AGENT,
            Accept: 'application/json'
        }
    });
    if (!data || !Array.isArray(data.data)) {
        throw new Error('StreamFlix data.json is malformed');
    }
    dataCache = data.data;
    dataCachedAt = Date.now();
    log(`catalogue cached (${dataCache.length} items)`);
    return dataCache;
}

function pickMovie(items, tmdbId, title, year) {
    const exact = items.find(
        (item) => !item.isTV && String(item.tmdb) === String(tmdbId)
    );
    if (exact) return exact;

    const query = normalizeTitle(title);
    if (!query) return null;

    let best = null;
    let bestScore = 0;
    for (const item of items) {
        if (item.isTV || !item.movielink) continue;
        const candidate = normalizeTitle(item.moviename);
        if (!candidate.includes(query)) continue;

        let score = 100;
        if (year && item.movieyear) {
            if (Math.abs(parseInt(item.movieyear, 10) - Number(year)) > 1) continue;
            score += 20;
        }
        if (score > bestScore) {
            bestScore = score;
            best = item;
        }
    }
    return best;
}

async function probe(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
        const response = await fetch(url, {
            headers: {
                'User-Agent': USER_AGENT,
                Range: 'bytes=0-0'
            },
            redirect: 'follow',
            signal: controller.signal
        });
        const contentRange = response.headers.get('content-range') || '';
        const total = contentRange.includes('/')
            ? Number(contentRange.split('/').pop())
            : null;
        const ok = response.ok || response.status === 206;
        if (response.body) {
            try {
                await response.body.cancel();
            } catch (_) {
                // Body may already be closed.
            }
        }
        return ok ? { size: formatSize(total) } : null;
    } catch (_) {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

function buildStream(match, index, size) {
    const displayTitle = `${match.moviename}${match.movieyear ? ` (${match.movieyear})` : ''}`;
    const mirror = index > 0 ? ` • Mirror ${index + 1}` : '';
    const filename =
        `${displayTitle.replace(/[^a-zA-Z0-9]+/g, '.')}.720p.StreamFlix.mkv`;

    return {
        name: `StreamFlix${index > 0 ? ` Mirror ${index + 1}` : ''} - 720p`,
        title: `${displayTitle} • 720p${mirror}`,
        quality: '720p',
        size: size || null,
        language: 'en',
        provider: 'StreamFlix',
        type: 'mkv',
        behaviorHints: {
            notWebReady: true,
            filename
        }
    };
}

async function getStreamFlixStreams(
    tmdbId,
    mediaType = 'movie',
    seasonNum = null,
    episodeNum = null,
    titleHint = null,
    yearHint = null
) {
    if (mediaType !== 'movie') return [];

    const parts = String(tmdbId || '').split(':');
    if (parts.length >= 3) tmdbId = parts[0];
    if (!tmdbId) return [];

    try {
        const items = await getData();
        const match = pickMovie(items, tmdbId, titleHint, yearHint);
        if (!match) {
            log('no matching movie');
            return [];
        }
        if (!match.movielink) {
            log('movie has no file link');
            return [];
        }

        const links = getBases().map((base) => movieUrl(base, match.movielink));
        const probes = await Promise.allSettled(links.map((url) => probe(url)));
        const streams = [];
        probes.forEach((result, index) => {
            if (result.status !== 'fulfilled' || !result.value) return;
            streams.push({
                ...buildStream(match, index, result.value.size),
                url: links[index]
            });
        });

        log(`streams: ${streams.length}`);
        return streams;
    } catch (error) {
        log(`error: ${error.message}`);
        return [];
    }
}

module.exports = {
    getStreamFlixStreams,
    _buildStream: buildStream,
    _formatSize: formatSize,
    _getBases: getBases,
    _movieUrl: movieUrl,
    _normalizeTitle: normalizeTitle,
    _pickMovie: pickMovie
};
