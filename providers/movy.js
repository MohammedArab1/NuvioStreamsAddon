/**
 * Movy — general English movies and TV.
 *
 * Movy's API is seeded per media item and returns `mvm1`-encrypted JSON. The
 * decoder below is a local port of the provider's byte-codec; no external
 * crypto service is used. Stream playlists require `Referer`/`Origin` and an
 * `okhttp` media user agent, so playback goes through the signed `movy` HLS
 * proxy preset.
 */

const { fetchJson, fetchText } = require('./shared/http');
const hlsProxy = require('../utils/hlsProxy');
const { getRequestOrigin } = require('../src/http/context');

const SITE = 'https://www.movy.sx';
const API = 'https://api.wecollege.net';
const SUBS_API = 'https://subtitles.vidy.st/search';
const BROWSER_USER_AGENT =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const MEDIA_USER_AGENT = 'okhttp/4.12.0';
const API_HEADERS = {
    'User-Agent': BROWSER_USER_AGENT,
    Origin: SITE,
    Referer: `${SITE}/`
};
const STREAM_HEADERS = {
    'User-Agent': MEDIA_USER_AGENT,
    Referer: `${SITE}/`,
    Origin: SITE
};
const SERVERS = [
    'miami',
    'boise',
    'nashville',
    'chicago',
    'vegas',
    'reno',
    'oakland',
    'seattle',
    'phoenix',
    'atlanta',
    'portland',
    'austin',
    'dallas'
];
const PRIMARY_SERVERS = SERVERS.slice(0, 2);
const FALLBACK_SERVERS = SERVERS.slice(2);
const FALLBACK_CONCURRENCY = 3;
const REQUEST_TIMEOUT_MS = 4000;
const LOOKUP_BUDGET_MS = 12000;
const PROXY_TTL_MS = 2 * 60 * 60 * 1000;
const SEED_TTL_MS = 30 * 1000;
const MAX_SEED_CACHE = 100;

const MAGIC = [109, 118, 109, 49];
const B64_LOOKUP = (() => {
    const table = new Int8Array(128).fill(-1);
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    for (let index = 0; index < chars.length; index += 1) {
        table[chars.charCodeAt(index)] = index;
    }
    table[45] = 62;
    table[95] = 63;
    return table;
})();

const seedCache = new Map();
const seedInflight = new Map();

function log(...args) {
    console.log('[Movy]', ...args);
}

function mix(value) {
    let next = value >>> 0;
    next ^= next >>> 16;
    next = Math.imul(next, 2246822507) >>> 0;
    next ^= next >>> 13;
    next = Math.imul(next, 3266489909) >>> 0;
    return (next ^ (next >>> 16)) >>> 0;
}

function rotl(value, shift) {
    const next = value >>> 0;
    const amount = shift & 31;
    return amount === 0 ? next : ((next << amount) | (next >>> (32 - amount))) >>> 0;
}

function b64decode(value) {
    const text = String(value || '');
    const output = new Uint8Array(Math.floor((text.length * 3) / 4));
    let offset = 0;
    let buffer = 0;
    let bits = 0;

    for (let index = 0; index < text.length; index += 1) {
        const code = text.charCodeAt(index);
        const digit = code < 128 ? B64_LOOKUP[code] : -1;
        if (digit < 0) continue;
        buffer = (buffer << 6) | digit;
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            output[offset++] = (buffer >>> bits) & 255;
            buffer &= (1 << bits) - 1;
        }
    }

    return output.subarray(0, offset);
}

function utf8decode(bytes) {
    const parts = [];
    const units = new Uint16Array(8193);
    let unitCount = 0;
    let index = 0;

    while (index < bytes.length) {
        const byte = bytes[index++];
        let codepoint;
        if (byte < 128) {
            codepoint = byte;
        } else if (byte < 224) {
            codepoint = ((byte & 31) << 6) | (bytes[index++] & 63);
        } else if (byte < 240) {
            codepoint = ((byte & 15) << 12) | ((bytes[index++] & 63) << 6) | (bytes[index++] & 63);
        } else {
            codepoint =
                ((byte & 7) << 18) |
                ((bytes[index++] & 63) << 12) |
                ((bytes[index++] & 63) << 6) |
                (bytes[index++] & 63);
        }

        if (codepoint > 65535) {
            codepoint -= 65536;
            units[unitCount++] = 55296 + (codepoint >> 10);
            units[unitCount++] = 56320 + (codepoint & 1023);
        } else {
            units[unitCount++] = codepoint;
        }

        if (unitCount >= 8192) {
            parts.push(String.fromCharCode.apply(null, units.subarray(0, unitCount)));
            unitCount = 0;
        }
    }

    if (unitCount > 0) {
        parts.push(String.fromCharCode.apply(null, units.subarray(0, unitCount)));
    }

    return parts.join('');
}

function initState(seed, mediaId) {
    let fnv = 2166136261;
    for (let index = 0; index < seed.length; index += 1) {
        fnv = Math.imul(fnv ^ seed.charCodeAt(index), 16777619) >>> 0;
    }

    const state = new Uint32Array(61);
    const used = new Uint8Array(61);
    let next = mix((mix(fnv) ^ mix(((Number(mediaId) >>> 0) ^ 2654435769) >>> 0)) >>> 0) >>> 0;

    for (let index = 0; index < 8; index += 1) {
        const slot = next % 61;
        next = rotl((next + 2654435769) >>> 0, 7 + (7 & index));
        state[slot] = (next ^ mix(next)) >>> 0;
        used[slot] = 1;
        next = mix((next + slot) >>> 0);
    }

    return { state, used, accumulator: mix(2779096485 ^ next) >>> 0 };
}

function keystream(seed, mediaId, length) {
    const { state, used, accumulator: initialAccumulator } = initState(seed, mediaId);
    let accumulator = initialAccumulator;
    const output = new Uint8Array(length);
    let counter = 0;

    for (let index = 0; index < length; ) {
        const slot = accumulator % 61;
        const negative = used[slot] ? -1 : 0;
        const slotValue = state[slot] >>> 0;
        const counterValue = Math.imul(2654435769, counter + 1) >>> 0;
        const mixedValue = (slotValue ^ counterValue) >>> 0;
        let byte = (((accumulator ^ mixedValue) >>> 0) | (accumulator & mixedValue & negative) >>> 0) >>> 0;
        byte =
            (rotl((byte + accumulator) >>> 0, 31 & slot) ^
                rotl(accumulator, 31 & Math.imul(slot, 7))) >>>
            0;
        accumulator = mix((byte + 2654435769) >>> 0);
        state[slot] = accumulator >>> 0;
        used[slot] = 1;
        const word = accumulator >>> 0;
        counter += 1;
        output[index++] = 255 & word;
        if (index < length) output[index++] = (word >>> 8) & 255;
        if (index < length) output[index++] = (word >>> 16) & 255;
        if (index < length) output[index++] = (word >>> 24) & 255;
    }

    return output;
}

function decryptSources(payloadText, seed, mediaId) {
    const cleaned = String(payloadText || '')
        .replace(/^\s*"|"\s*$/g, '')
        .trim();
    const data = b64decode(cleaned);
    const stream = keystream(seed, Number(mediaId), data.length);
    for (let index = 0; index < data.length; index += 1) {
        data[index] ^= stream[index];
    }
    for (let index = 0; index < MAGIC.length; index += 1) {
        if (data[index] !== MAGIC[index]) {
            throw new Error('Movy encrypted payload has an unexpected header');
        }
    }
    return utf8decode(data.subarray(MAGIC.length));
}

function qualityLabel(value) {
    const text = String(value || '');
    const match = text.match(/(\d{3,4})/);
    if (match) {
        const height = parseInt(match[1], 10);
        if (height >= 2160) return '4K';
        return `${height}p`;
    }
    if (/4k|uhd/i.test(text)) return '4K';
    return 'Unknown';
}

function qualityRank(value) {
    const rank = { '4K': 6, '1440p': 5, '1080p': 4, '720p': 3, '480p': 2, '360p': 1 };
    if (Object.prototype.hasOwnProperty.call(rank, value)) return rank[value];
    const match = /^(\d{3,4})p$/.exec(String(value || ''));
    return match ? Math.max(1, parseInt(match[1], 10) / 360) : 0;
}

function formatTitle(titleHint, mediaType, seasonNum, episodeNum, yearHint) {
    const base = String(titleHint || 'Movy').trim();
    if (mediaType === 'tv' || mediaType === 'series') {
        return `${base} S${String(seasonNum || 1).padStart(2, '0')}E${String(episodeNum || 1).padStart(2, '0')}`;
    }
    return yearHint ? `${base} (${yearHint})` : base;
}

function serverTitle(server) {
    return String(server || '')
        .charAt(0)
        .toUpperCase() + String(server || '').slice(1);
}

function buildQuery(params) {
    return Object.entries(params)
        .filter(([, value]) => value !== undefined && value !== null && value !== '')
        .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
        .join('&');
}

function buildApiUrl(server, params) {
    return `${API}/${encodeURIComponent(server)}/sources?${buildQuery({ ...params, enc: 2 })}`;
}

function buildDetailUrl(tmdbId, mediaType) {
    return `${SITE}/${mediaType === 'tv' ? 'tv' : 'movie'}/${encodeURIComponent(String(tmdbId))}`;
}

function buildSiteParams({ mediaType, tmdbId, detail, seasonNum, episodeNum }) {
    const isTv = mediaType === 'tv' || mediaType === 'series';
    return {
        title: detail.title,
        mediaType: isTv ? 'tv' : 'movie',
        year: detail.year,
        totalSeasons: isTv ? detail.totalSeasons : 0,
        episodeId: isTv ? episodeNum : 1,
        seasonId: isTv ? seasonNum : 1,
        tmdbId: Number(tmdbId),
        imdbId: detail.imdbId
    };
}

async function fetchDetail(tmdbId, mediaType, timeoutMs) {
    try {
        const html = await fetchText(buildDetailUrl(tmdbId, mediaType), {
            timeoutMs,
            headers: { 'User-Agent': BROWSER_USER_AGENT }
        });
        const match = html.match(/__NEXT_DATA__[^>]*>(.*?)<\/script>/s);
        if (!match) return {};
        const details = JSON.parse(match[1]).props?.pageProps?.details || {};
        return {
            title: details.title || null,
            year: details.year || null,
            imdbId: details.imdbId || null,
            totalSeasons: Array.isArray(details.seasons) ? details.seasons.length : null
        };
    } catch (error) {
        log(`detail lookup failed: ${error.message}`);
        return {};
    }
}

async function fetchSubtitles(tmdbId, mediaType, seasonNum, episodeNum, timeoutMs) {
    try {
        let url = `${SUBS_API}?id=${encodeURIComponent(String(tmdbId))}`;
        if (mediaType === 'tv' || mediaType === 'series') {
            url += `&season=${seasonNum || 1}&episode=${episodeNum || 1}`;
        }
        const list = await fetchJson(url, {
            timeoutMs,
            headers: { 'User-Agent': BROWSER_USER_AGENT }
        });
        if (!Array.isArray(list)) return [];
        const seen = new Set();
        const subtitles = [];
        for (const item of list) {
            if (!item || !item.url) continue;
            const language = String(item.language || 'und').toLowerCase();
            if (seen.has(language)) continue;
            seen.add(language);
            subtitles.push({
                url: String(item.url),
                language,
                name: String(item.display || item.language || 'Subtitle')
            });
            if (subtitles.length >= 20) break;
        }
        return subtitles.sort((left, right) => (left.language === 'en' ? -1 : right.language === 'en' ? 1 : 0));
    } catch (error) {
        log(`subtitle lookup failed: ${error.message}`);
        return [];
    }
}

async function getSeed(mediaId, timeoutMs) {
    const key = String(mediaId);
    const cached = seedCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.seed;

    const pending = seedInflight.get(key);
    if (pending) return pending;

    const request = (async () => {
        const data = await fetchJson(`${API}/seed?mediaId=${encodeURIComponent(key)}`, {
            timeoutMs,
            headers: API_HEADERS
        });
        if (!data || !data.seed) throw new Error('Movy seed response is missing a seed');
        const ttlMs = Math.max(1000, Number(data.ttlMs || SEED_TTL_MS) - 5000);
        if (seedCache.size >= MAX_SEED_CACHE) {
            seedCache.delete(seedCache.keys().next().value);
        }
        seedCache.set(key, { seed: data.seed, expiresAt: Date.now() + ttlMs });
        return data.seed;
    })().finally(() => seedInflight.delete(key));

    seedInflight.set(key, request);
    return request;
}

async function fetchSources(server, params, mediaId, timeoutMs) {
    const attempt = async (seed) => {
        const url = `${buildApiUrl(server, params)}&seed=${encodeURIComponent(seed)}`;
        const payload = await fetchText(url, {
            timeoutMs,
            headers: API_HEADERS
        });
        return JSON.parse(decryptSources(payload, seed, mediaId));
    };

    const seed = await getSeed(mediaId, timeoutMs);
    try {
        return await attempt(seed);
    } catch (error) {
        if (error.status === 401) {
            seedCache.delete(String(mediaId));
            return attempt(await getSeed(mediaId, timeoutMs));
        }
        throw error;
    }
}

function mapSubtitles(items) {
    if (!Array.isArray(items)) return [];
    const seen = new Set();
    const subtitles = [];
    for (const item of items) {
        const url = item && (item.url || item.file);
        if (!url || seen.has(url)) continue;
        seen.add(url);
        const language = String(item.language || item.lang || 'und').toLowerCase();
        subtitles.push({
            url: String(url),
            language,
            name: String(item.display || item.label || item.language || 'Subtitle')
        });
    }
    return subtitles;
}

function buildStream({ server, url, quality, title, origin, subtitles }) {
    const stream = {
        name: `Movy ${serverTitle(server)} - ${quality}`,
        title: `${title} • ${quality} HLS`,
        quality,
        provider: 'Movy',
        type: 'hls',
        subtitles
    };

    if (origin) {
        return {
            ...stream,
            url: hlsProxy.buildProxyUrl(origin, 'movy', url, 'm3u8', {
                ttlMs: PROXY_TTL_MS
            }),
            behaviorHints: { notWebReady: true }
        };
    }

    return {
        ...stream,
        url,
        headers: STREAM_HEADERS,
        behaviorHints: {
            notWebReady: true,
            proxyHeaders: { request: STREAM_HEADERS }
        }
    };
}

function collectSources(data, server, context) {
    if (!data || typeof data !== 'object') return;

    if (Array.isArray(data.subtitles) && data.subtitles.length && context.payloadSubtitles.length === 0) {
        context.payloadSubtitles.push(...data.subtitles);
    }

    if (data.playlist && !context.seen.has(data.playlist)) {
        context.seen.add(data.playlist);
        context.streams.push(
            buildStream({
                server,
                url: String(data.playlist),
                quality: 'Auto',
                title: context.title,
                origin: context.origin,
                subtitles: []
            })
        );
    }

    const sources = Array.isArray(data.sources) ? data.sources : [];
    for (const source of sources) {
        if (!source || !source.url || context.seen.has(source.url)) continue;
        const rawQuality = String(source.quality || '');
        const isAuto = /^\s*auto\s*$/i.test(rawQuality);
        const isLanguage = rawQuality && !/\d/.test(rawQuality);
        const quality = isAuto ? 'Auto' : isLanguage ? 'Unknown' : qualityLabel(rawQuality);
        context.seen.add(source.url);
        context.streams.push(
            buildStream({
                server,
                url: String(source.url),
                quality,
                title: isLanguage ? `${context.title} • ${rawQuality}` : context.title,
                origin: context.origin,
                subtitles: []
            })
        );
    }
}

async function getMovyStreams(
    tmdbId,
    mediaType = 'movie',
    seasonNum = null,
    episodeNum = null,
    titleHint = null,
    yearHint = null
) {
    const parts = String(tmdbId || '').split(':');
    if (parts.length >= 3) {
        if (seasonNum == null && /^\d+$/.test(parts[1])) seasonNum = parseInt(parts[1], 10);
        if (episodeNum == null && /^\d+$/.test(parts[2])) episodeNum = parseInt(parts[2], 10);
        tmdbId = parts[0];
    }
    if (!tmdbId || !/^\d+$/.test(String(tmdbId))) return [];

    const isTv = mediaType === 'tv' || mediaType === 'series';
    const type = isTv ? 'tv' : 'movie';
    const season = seasonNum || 1;
    const episode = episodeNum || 1;
    const title = formatTitle(titleHint, type, season, episode, yearHint);
    const origin = getRequestOrigin();
    const startedAt = Date.now();
    const remaining = () => Math.max(0, LOOKUP_BUDGET_MS - (Date.now() - startedAt));
    const requestTimeout = () => Math.max(1000, Math.min(REQUEST_TIMEOUT_MS, remaining()));

    try {
        const [detail, fallbackSubtitles] = await Promise.all([
            fetchDetail(tmdbId, type, requestTimeout()),
            fetchSubtitles(tmdbId, type, season, episode, requestTimeout())
        ]);
        const params = buildSiteParams({
            mediaType: type,
            tmdbId,
            detail: {
                title: detail.title || titleHint,
                year: detail.year || yearHint,
                imdbId: detail.imdbId,
                totalSeasons: detail.totalSeasons
            },
            seasonNum: season,
            episodeNum: episode
        });
        const context = {
            title,
            origin,
            streams: [],
            seen: new Set(),
            payloadSubtitles: []
        };
        let rateLimited = false;

        const primary = await Promise.allSettled(
            PRIMARY_SERVERS.map((server) => fetchSources(server, params, tmdbId, requestTimeout()))
        );
        primary.forEach((result, index) => {
            if (result.status === 'fulfilled') {
                collectSources(result.value, PRIMARY_SERVERS[index], context);
            } else {
                if (result.reason?.status === 429) rateLimited = true;
                log(`${PRIMARY_SERVERS[index]}: ${result.reason?.message || 'request failed'}`);
            }
        });

        if (context.streams.length === 0 && !rateLimited) {
            let cursor = 0;
            const worker = async () => {
                while (cursor < FALLBACK_SERVERS.length && context.streams.length === 0 && remaining() > 500) {
                    const server = FALLBACK_SERVERS[cursor++];
                    try {
                        const data = await fetchSources(server, params, tmdbId, requestTimeout());
                        collectSources(data, server, context);
                    } catch (error) {
                        if (error.status === 429) {
                            rateLimited = true;
                            return;
                        }
                        log(`${server}: ${error.message}`);
                    }
                }
            };
            await Promise.all(
                Array.from({ length: Math.min(FALLBACK_CONCURRENCY, FALLBACK_SERVERS.length) }, worker)
            );
        }

        if (context.streams.length === 0) {
            log(`no streams found for TMDB ${tmdbId}`);
            return [];
        }

        const subtitles =
            context.payloadSubtitles.length > 0
                ? mapSubtitles(context.payloadSubtitles)
                : fallbackSubtitles;
        const streams = context.streams.map((stream) => ({ ...stream, subtitles }));
        streams.sort((left, right) => qualityRank(right.quality) - qualityRank(left.quality));
        log(`found ${streams.length} stream(s) for TMDB ${tmdbId}`);
        return streams;
    } catch (error) {
        log(`request failed: ${error.message}`);
        return [];
    }
}

module.exports = {
    buildApiUrl,
    buildDetailUrl,
    buildSiteParams,
    buildStream,
    decryptSources,
    fetchSubtitles,
    formatTitle,
    getMovyStreams,
    mapSubtitles,
    qualityLabel,
    serverTitle
};
