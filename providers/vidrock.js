/**
 * VidRock — general English movies and TV.
 *
 * The current API returns a map of server names to AES-256-GCM-encrypted HLS
 * URLs. Decryption is local; no external crypto service is required. The HLS
 * hosts require `Referer`/`Origin`, and some serve MPEG-TS with `.jpg` or
 * extensionless segment URLs, so playback goes through the signed `vidrock`
 * HLS proxy preset.
 */

const crypto = require('node:crypto');

const { fetchJson, fetchText, maskUrl } = require('./shared/http');
const hlsProxy = require('../utils/hlsProxy');
const { getRequestOrigin } = require('../src/http/context');

const BASE_URL = String(process.env.VIDROCK_BASE_URL || 'https://vidrock.net').replace(/\/+$/, '');
const STREAM_KEY_HEX =
    '7f3e9c2a8b5d1f4e6a9c3b7d2e5f8a1c4b6d9e2f5a8c1b4d7e9f2a5c8b1d4e7f';
const STREAM_KEY = Buffer.from(STREAM_KEY_HEX, 'hex');
const USER_AGENT =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36';
const API_HEADERS = {
    'User-Agent': USER_AGENT,
    Accept: 'application/json, text/plain, */*',
    'Accept-Language': 'en-US,en;q=0.9',
    Referer: `${BASE_URL}/`,
    Origin: BASE_URL,
    DNT: '1'
};
const PLAYBACK_HEADERS = {
    'User-Agent': USER_AGENT,
    Referer: `${BASE_URL}/`,
    Origin: BASE_URL
};
const PROXY_TTL_MS = 30 * 60 * 1000;
const QUALITY_HEIGHTS = new Set([240, 360, 480, 576, 720, 1080, 1440, 2160]);

function log(...args) {
    console.log('[VidRock]', ...args);
}

function decryptStreamUrl(value) {
    const payload = Buffer.from(
        String(value || '')
            .replace(/-/g, '+')
            .replace(/_/g, '/'),
        'base64'
    );
    if (payload.length <= 28) {
        throw new Error('VidRock encrypted stream URL is too short');
    }

    const iv = payload.subarray(0, 12);
    const tag = payload.subarray(-16);
    const ciphertext = payload.subarray(12, -16);
    const decipher = crypto.createDecipheriv('aes-256-gcm', STREAM_KEY, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

function qualityLabel(height) {
    if (height >= 2000) return '4K';
    if (height >= 1080) return '1080p';
    if (height >= 720) return '720p';
    if (height >= 480) return '480p';
    if (height >= 360) return '360p';
    if (height >= 240) return '240p';
    return 'Auto';
}

function qualityFromUrl(value) {
    try {
        const path = new URL(String(value)).pathname;
        const matches = path.matchAll(/\/(\d{3,4})(?:\/|$)/g);
        for (const match of matches) {
            const height = Number(match[1]);
            if (QUALITY_HEIGHTS.has(height)) return qualityLabel(height);
        }
    } catch (_) {
        // Fall through to Auto.
    }
    return null;
}

function qualityFromPlaylist(playlist) {
    let maxHeight = 0;
    for (const match of String(playlist || '').matchAll(/RESOLUTION=(\d{2,5})x(\d{2,5})/gi)) {
        const height = Number(match[2]);
        if (height > maxHeight) maxHeight = height;
    }
    return maxHeight ? qualityLabel(maxHeight) : null;
}

async function resolveQuality(url) {
    const fromUrl = qualityFromUrl(url);
    if (fromUrl) return fromUrl;

    try {
        const playlist = await fetchText(url, {
            timeoutMs: 15000,
            headers: PLAYBACK_HEADERS
        });
        return qualityFromPlaylist(playlist);
    } catch (error) {
        log(`quality probe failed for ${maskUrl(url)}: ${error.message}`);
        return null;
    }
}

function formatTitle(titleHint, mediaType, seasonNum, episodeNum, yearHint) {
    const base = String(titleHint || 'VidRock').trim();
    if (mediaType === 'tv' || mediaType === 'series') {
        return `${base} S${String(seasonNum || 1).padStart(2, '0')}E${String(episodeNum || 1).padStart(2, '0')}`;
    }
    return yearHint ? `${base} (${yearHint})` : base;
}

function buildApiUrl(tmdbId, mediaType, seasonNum, episodeNum) {
    const id = encodeURIComponent(String(tmdbId));
    if (mediaType === 'tv' || mediaType === 'series') {
        return `${BASE_URL}/api/tv/${id}/${seasonNum || 1}/${episodeNum || 1}`;
    }
    return `${BASE_URL}/api/movie/${id}`;
}

function buildStream({ serverName, url, quality, language, title, origin }) {
    const stream = {
        name: `VidRock ${serverName} - ${quality}${language ? ` (${language})` : ''}`,
        title: language ? `${title} • ${language}` : title,
        quality,
        provider: 'VidRock',
        type: 'hls'
    };

    if (origin) {
        return {
            ...stream,
            url: hlsProxy.buildProxyUrl(origin, 'vidrock', url, 'm3u8', {
                ttlMs: PROXY_TTL_MS
            }),
            behaviorHints: { notWebReady: true }
        };
    }

    return {
        ...stream,
        url,
        headers: PLAYBACK_HEADERS,
        behaviorHints: {
            notWebReady: true,
            proxyHeaders: { request: PLAYBACK_HEADERS }
        }
    };
}

async function getVidRockStreams(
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
    if (!tmdbId) return [];

    const isTv = mediaType === 'tv' || mediaType === 'series';
    const season = seasonNum || 1;
    const episode = episodeNum || 1;
    const title = formatTitle(titleHint, isTv ? 'tv' : 'movie', season, episode, yearHint);

    try {
        const apiUrl = buildApiUrl(tmdbId, isTv ? 'tv' : 'movie', season, episode);
        const data = await fetchJson(apiUrl, {
            timeoutMs: 20000,
            headers: API_HEADERS
        });
        if (!data || typeof data !== 'object' || data.error) return [];

        const origin = getRequestOrigin();
        const seen = new Set();
        const streams = [];

        for (const [serverName, entry] of Object.entries(data)) {
            if (!entry || typeof entry.url !== 'string' || !entry.url) continue;

            let url;
            try {
                url = decryptStreamUrl(entry.url);
            } catch (error) {
                log(`${serverName}: could not decrypt stream URL (${error.message})`);
                continue;
            }
            if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
            seen.add(url);

            const quality = await resolveQuality(url);
            if (!quality) {
                log(`${serverName}: skipping stream without a playable quality`);
                continue;
            }
            const language =
                entry.language && String(entry.language).toLowerCase() !== 'english'
                    ? String(entry.language)
                    : null;
            streams.push(
                buildStream({
                    serverName,
                    url,
                    quality,
                    language,
                    title,
                    origin
                })
            );
        }

        log(`found ${streams.length} stream(s) for TMDB ${tmdbId}`);
        return streams;
    } catch (error) {
        log(`request failed: ${error.message}`);
        return [];
    }
}

module.exports = {
    buildApiUrl,
    buildStream,
    decryptStreamUrl,
    formatTitle,
    getVidRockStreams,
    qualityFromPlaylist,
    qualityFromUrl,
    resolveQuality
};
