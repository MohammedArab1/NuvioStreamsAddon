/**
 * VidLink — general English movies and TV.
 *
 * VidLink encrypts the TMDB ID through `enc-dec.app`, then serves a DASH
 * manifest through its signed `surge.flooderrr.store` wrapper. The manifest and
 * every segment require `Referer: https://vidlink.pro/`, so playback is routed
 * through the signed DASH proxy in `utils/dashProxy.js`.
 *
 * The webkit API currently exposes a 480p HEVC DASH transcode. The raw MP4
 * qualities are visible through the non-webkit API, but their CDN rejects
 * direct requests with 428/429; only the DASH path is returned.
 */

const { fetchJson } = require('./shared/http');
const dashProxy = require('../utils/dashProxy');
const { getRequestOrigin } = require('../src/http/context');

const VIDLINK_BASE = 'https://vidlink.pro';
const VIDLINK_API = `${VIDLINK_BASE}/api/b`;
const ENC_DEC_API = 'https://enc-dec.app/api/enc-vidlink';
const SURGE_ORIGIN = 'https://surge.flooderrr.store';
const SURGE_HOST = /(?:^|\.)hakunaymatata\.com$/i;
const USER_AGENT =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36';
const VIDLINK_REFERER = `${VIDLINK_BASE}/`;
const PROXY_TTL_MS = 30 * 60 * 1000;

function log(...args) {
    console.log('[VidLink]', ...args);
}

function formatQuality(value) {
    const values = Array.isArray(value) ? value : [value];
    const first = values.map((entry) => String(entry || '').trim()).find(Boolean);
    if (!first) return '480p';

    const text = first.toLowerCase();
    if (text.includes('2160') || text.includes('4k')) return '4K';
    if (text.includes('1440')) return '1440p';
    if (text.includes('1080')) return '1080p';
    if (text.includes('720')) return '720p';
    if (text.includes('480')) return '480p';
    const match = text.match(/(\d{3,4})/);
    return match ? `${match[1]}p` : '480p';
}

function formatSize(value) {
    const bytes = Number(value);
    if (!Number.isFinite(bytes) || bytes <= 0) return null;

    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let size = bytes;
    let unit = 0;
    while (size >= 1024 && unit < units.length - 1) {
        size /= 1024;
        unit += 1;
    }
    return `${size.toFixed(size >= 100 ? 0 : 1)} ${units[unit]}`;
}

function formatTitle(titleHint, mediaType, seasonNum, episodeNum, yearHint) {
    const base = String(titleHint || 'VidLink').trim();
    if (mediaType === 'tv') {
        return `${base} S${String(seasonNum || 1).padStart(2, '0')}E${String(episodeNum || 1).padStart(2, '0')}`;
    }
    return yearHint ? `${base} (${yearHint})` : base;
}

function buildSurgeUrl(playlist, cookie) {
    if (!playlist || !cookie) throw new Error('VidLink DASH response is incomplete');

    let parsed;
    try {
        parsed = new URL(String(playlist));
    } catch (_) {
        throw new Error('VidLink returned an invalid playlist URL');
    }
    if (parsed.protocol !== 'https:' || !SURGE_HOST.test(parsed.hostname)) {
        throw new Error('VidLink playlist host is not allowed');
    }

    const sc = Buffer.from(String(cookie), 'utf8').toString('base64url');
    const originalQuery = parsed.search ? parsed.search.slice(1) : '';
    const query = [
        originalQuery,
        `host=${encodeURIComponent(parsed.origin)}`,
        `sc=${encodeURIComponent(sc)}`
    ]
        .filter(Boolean)
        .join('&');
    return `${SURGE_ORIGIN}/sacdn${parsed.pathname}?${query}`;
}

function apiUrl(encryptedId, mediaType, seasonNum, episodeNum) {
    if (mediaType === 'tv') {
        return `${VIDLINK_API}/tv/${encodeURIComponent(encryptedId)}` +
            `/${seasonNum}/${episodeNum}?multiLang=0`;
    }
    return `${VIDLINK_API}/movie/${encodeURIComponent(encryptedId)}?multiLang=0`;
}

function requestReferer(tmdbId, mediaType, seasonNum, episodeNum) {
    if (mediaType === 'tv') {
        return `${VIDLINK_BASE}/tv/${tmdbId}/${seasonNum}/${episodeNum}`;
    }
    return `${VIDLINK_BASE}/movie/${tmdbId}`;
}

async function encryptTmdbId(tmdbId) {
    const data = await fetchJson(`${ENC_DEC_API}?text=${encodeURIComponent(tmdbId)}`, {
        timeoutMs: 15000,
        headers: {
            'User-Agent': USER_AGENT,
            Accept: 'application/json'
        }
    });
    if (!data || !data.result) throw new Error('VidLink encryption failed');
    return String(data.result);
}

async function fetchApiData(url, referer) {
    return fetchJson(url, {
        timeoutMs: 20000,
        headers: {
            'User-Agent': USER_AGENT,
            Referer: referer,
            Origin: VIDLINK_BASE,
            'X-Playback-Environment': 'webkit',
            Accept: 'application/json,*/*'
        }
    });
}

function proxiedOrDirect(stream, surgeUrl, origin) {
    if (!origin) {
        const headers = {
            'User-Agent': USER_AGENT,
            Referer: VIDLINK_REFERER
        };
        return {
            ...stream,
            url: surgeUrl,
            headers,
            behaviorHints: {
                notWebReady: true,
                proxyHeaders: { request: headers }
            }
        };
    }

    return {
        ...stream,
        url: dashProxy.buildManifestUrl(origin, surgeUrl, { ttlMs: PROXY_TTL_MS }),
        headers: undefined,
        behaviorHints: { notWebReady: true }
    };
}

async function getVidLinkStreams(
    tmdbId,
    mediaType = 'movie',
    seasonNum = null,
    episodeNum = null,
    titleHint = null,
    yearHint = null
) {
    const isMovie = mediaType === 'movie';
    const parts = String(tmdbId || '').split(':');
    if (parts.length >= 3) {
        if (seasonNum == null && /^\d+$/.test(parts[1])) seasonNum = parseInt(parts[1], 10);
        if (episodeNum == null && /^\d+$/.test(parts[2])) episodeNum = parseInt(parts[2], 10);
        tmdbId = parts[0];
    }
    if (!tmdbId) return [];

    const season = seasonNum || 1;
    const episode = episodeNum || 1;

    try {
        const encryptedId = await encryptTmdbId(tmdbId);
        const referer = requestReferer(tmdbId, mediaType, season, episode);
        const data = await fetchApiData(apiUrl(encryptedId, mediaType, season, episode), referer);
        const stream = data && data.stream;
        if (!stream || stream.type !== 'dash' || !stream.playlist) {
            log('no DASH playlist in response');
            return [];
        }

        const cookie = stream.playlistHeaders?.Cookie || stream.playlistHeaders?.cookie;
        const surgeUrl = buildSurgeUrl(stream.playlist, cookie);
        const quality = formatQuality(stream.playbackMetadata?.resolutions);
        const size = formatSize(stream.playbackMetadata?.size);
        const title = formatTitle(titleHint, isMovie ? 'movie' : 'tv', season, episode, yearHint);

        const result = {
            name: `VidLink - ${quality}`,
            title,
            quality,
            size,
            provider: 'VidLink',
            type: 'dash',
            language: 'en',
            subtitles: [],
            url: surgeUrl
        };

        const origin = getRequestOrigin();
        const finalStream = proxiedOrDirect(result, surgeUrl, origin);
        log(`streams: 1 (${quality} DASH)`);
        return [finalStream];
    } catch (error) {
        log(`error: ${error.message}`);
        return [];
    }
}

module.exports = {
    getVidLinkStreams,
    _apiUrl: apiUrl,
    _buildSurgeUrl: buildSurgeUrl,
    _formatQuality: formatQuality,
    _formatSize: formatSize,
    _formatTitle: formatTitle,
    _proxiedOrDirect: proxiedOrDirect,
    _requestReferer: requestReferer
};
