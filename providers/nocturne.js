/**
 * Nocturne — general English movies and TV.
 *
 * The site exposes an anonymous server lookup at `/api/s/<server>`. It returns
 * signed HLS playlists on nocturne.rip; the `s1` (River) server serves fMP4 HLS
 * with 4K/1080p/720p/480p variants. `s4` (Sirius) is used as a low-quality
 * fallback when `s1` has no playable playlist. Playback goes through the signed
 * `nocturne` HLS proxy so the signed playlist fetches stay server-side and the
 * site Referer is forwarded to child playlists and fMP4 segments.
 */

const { fetchJson, fetchText, maskUrl } = require('./shared/http');
const hlsProxy = require('../utils/hlsProxy');
const { getRequestOrigin } = require('../src/http/context');

const BASE_URL = String(process.env.NOCTURNE_BASE_URL || 'https://nocturne.rip').replace(/\/+$/, '');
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
const SERVER_ORDER = ['s1', 's4'];
const PROXY_TTL_MS = 30 * 60 * 1000;
const QUALITY_RANK = {
    '4K': 6,
    '1440p': 5,
    '1080p': 4,
    '720p': 3,
    '480p': 2,
    '360p': 1,
    '240p': 0,
    Auto: -1
};

function log(...args) {
    console.log('[Nocturne]', ...args);
}

function qualityLabel(height) {
    const value = Number(height);
    if (!Number.isFinite(value) || value <= 0) return 'Auto';
    if (value >= 2000) return '4K';
    if (value >= 1400) return '1440p';
    if (value >= 1000) return '1080p';
    if (value >= 700) return '720p';
    if (value >= 460) return '480p';
    if (value >= 340) return '360p';
    if (value >= 200) return '240p';
    return 'Auto';
}

function formatTitle(titleHint, mediaType, seasonNum, episodeNum, yearHint) {
    const base = String(titleHint || 'Nocturne').trim();
    if (mediaType === 'tv' || mediaType === 'series') {
        return `${base} S${String(seasonNum || 1).padStart(2, '0')}E${String(episodeNum || 1).padStart(2, '0')}`;
    }
    return yearHint ? `${base} (${yearHint})` : base;
}

function buildApiUrl(tmdbId, mediaType, seasonNum, episodeNum, server = 's1') {
    const isTv = mediaType === 'tv' || mediaType === 'series';
    const url = new URL(`/api/s/${server}`, `${BASE_URL}/`);
    url.searchParams.set('tmdb', String(tmdbId));
    url.searchParams.set('type', isTv ? 'tv' : 'movie');
    if (isTv) {
        url.searchParams.set('season', String(seasonNum || 1));
        url.searchParams.set('episode', String(episodeNum || 1));
    }
    return url.href;
}

function toAbsoluteUrl(value) {
    const text = String(value || '').trim();
    if (!text) return null;
    try {
        const url = new URL(text, `${BASE_URL}/`);
        return /^https?:$/.test(url.protocol) ? url.href : null;
    } catch (_) {
        return null;
    }
}

function parseMasterPlaylist(playlist) {
    const lines = String(playlist || '').split(/\r?\n/);
    const candidates = [];
    let pending = null;

    for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;

        if (/^#EXT-X-STREAM-INF:/i.test(trimmed)) {
            const resolution = trimmed.match(/RESOLUTION=(\d{2,5})x(\d{2,5})/i);
            const bandwidth = trimmed.match(/BANDWIDTH=(\d+)/i);
            pending = {
                width: resolution ? Number(resolution[1]) : null,
                height: resolution ? Number(resolution[2]) : null,
                bandwidth: bandwidth ? Number(bandwidth[1]) : 0
            };
            continue;
        }

        if (trimmed.startsWith('#')) continue;
        if (!pending) continue;

        const url = toAbsoluteUrl(trimmed);
        const variant = pending;
        pending = null;
        if (!url) continue;

        candidates.push({
            url,
            bandwidth: variant.bandwidth,
            quality: qualityLabel(variant.height)
        });
    }

    const bestByQuality = new Map();
    for (const candidate of candidates) {
        const existing = bestByQuality.get(candidate.quality);
        if (!existing || candidate.bandwidth > existing.bandwidth) {
            bestByQuality.set(candidate.quality, candidate);
        }
    }

    return [...bestByQuality.values()].sort(
        (a, b) => (QUALITY_RANK[b.quality] ?? -1) - (QUALITY_RANK[a.quality] ?? -1)
    );
}

function isMediaPlaylist(playlist) {
    const text = String(playlist || '');
    return /#EXTINF:/i.test(text) || /#EXT-X-TARGETDURATION/i.test(text);
}

function mapServerEntries(data) {
    const servers = Array.isArray(data?.servers) ? data.servers : [];
    const entries = [];
    const seen = new Set();

    for (const server of servers) {
        const url = toAbsoluteUrl(server?.url);
        if (!url || seen.has(url)) continue;
        seen.add(url);
        entries.push({
            id: server.id ? String(server.id) : null,
            name: server.name ? String(server.name) : 'Nocturne',
            description: server.description ? String(server.description) : null,
            url
        });
    }

    return entries;
}

function buildStream({ serverName, url, quality, title, origin }) {
    const name = serverName ? `Nocturne ${serverName} - ${quality}` : `Nocturne - ${quality}`;
    const stream = {
        name,
        title: `${title} • ${quality} HLS`,
        url,
        quality,
        provider: 'Nocturne',
        type: 'hls'
    };

    if (origin) {
        return {
            ...stream,
            url: hlsProxy.buildProxyUrl(origin, 'nocturne', url, 'm3u8', {
                ttlMs: PROXY_TTL_MS
            }),
            behaviorHints: { notWebReady: true }
        };
    }

    return {
        ...stream,
        headers: PLAYBACK_HEADERS,
        behaviorHints: {
            notWebReady: true,
            proxyHeaders: { request: PLAYBACK_HEADERS }
        }
    };
}

async function resolveServer(serverId, { tmdbId, mediaType, seasonNum, episodeNum }) {
    const apiUrl = buildApiUrl(tmdbId, mediaType, seasonNum, episodeNum, serverId);
    const data = await fetchJson(apiUrl, {
        timeoutMs: 20000,
        headers: API_HEADERS
    });
    const entries = mapServerEntries(data);
    const results = [];

    for (const entry of entries) {
        try {
            const playlist = await fetchText(entry.url, {
                timeoutMs: 15000,
                headers: PLAYBACK_HEADERS
            });
            const variants = parseMasterPlaylist(playlist);
            if (variants.length > 0) {
                results.push({ entry, variants });
            } else if (isMediaPlaylist(playlist)) {
                results.push({ entry, variants: [{ url: entry.url, quality: 'Auto' }] });
            } else {
                log(`${serverId}/${entry.name}: playlist had no variants`);
            }
        } catch (error) {
            log(`${serverId}/${entry.name}: playlist failed for ${maskUrl(entry.url)}: ${error.message}`);
        }
    }

    return results;
}

async function getNocturneStreams(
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
    const origin = getRequestOrigin();
    const streams = [];
    const seen = new Set();

    for (const serverId of SERVER_ORDER) {
        let results;
        try {
            results = await resolveServer(serverId, {
                tmdbId,
                mediaType: isTv ? 'tv' : 'movie',
                seasonNum: season,
                episodeNum: episode
            });
        } catch (error) {
            log(`${serverId}: request failed: ${error.message}`);
            continue;
        }

        for (const { entry, variants } of results) {
            for (const variant of variants) {
                if (seen.has(variant.url)) continue;
                seen.add(variant.url);
                streams.push(
                    buildStream({
                        serverName: entry.name,
                        url: variant.url,
                        quality: variant.quality,
                        title,
                        origin
                    })
                );
            }
        }

        if (streams.length > 0) break;
    }

    streams.sort((a, b) => (QUALITY_RANK[b.quality] ?? -1) - (QUALITY_RANK[a.quality] ?? -1));
    log(`found ${streams.length} stream(s) for TMDB ${tmdbId}`);
    return streams;
}

module.exports = {
    BASE_URL,
    SERVER_ORDER,
    buildApiUrl,
    buildStream,
    formatTitle,
    getNocturneStreams,
    isMediaPlaylist,
    mapServerEntries,
    parseMasterPlaylist,
    qualityLabel,
    resolveServer
};
