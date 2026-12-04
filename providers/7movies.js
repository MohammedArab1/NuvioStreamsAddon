/**
 * 7Movies — general English movies and TV.
 *
 * 7Movies uses VidLink's non-webkit API, which exposes direct MP4 qualities
 * instead of the 480p DASH path used by the VidLink provider. It encrypts the
 * TMDB ID through enc-dec.app, then requests bcdn MP4 URLs. The CDN rejects a
 * desktop Chrome user agent, so playback uses the provider's `okhttp` user agent
 * through Stremio proxy headers.
 */

const { fetchJson } = require('./shared/http');

const ENC_API = 'https://enc-dec.app/api/enc-vidlink';
const VIDLINK_API = 'https://vidlink.pro/api/b';
const USER_AGENT =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36';
const MEDIA_USER_AGENT = 'okhttp/4.12.0';
const API_HEADERS = {
    'User-Agent': USER_AGENT,
    Referer: 'https://vidlink.pro/',
    Origin: 'https://vidlink.pro'
};
const LANGUAGE_CODES = {
    english: 'en',
    spanish: 'es',
    french: 'fr',
    german: 'de',
    italian: 'it',
    portuguese: 'pt',
    russian: 'ru',
    japanese: 'ja',
    korean: 'ko',
    chinese: 'zh',
    hindi: 'hi',
    arabic: 'ar',
    vietnamese: 'vi',
    indonesian: 'id',
    filipino: 'tl',
    turkish: 'tr',
    polish: 'pl',
    dutch: 'nl',
    swedish: 'sv',
    thai: 'th'
};

function log(...args) {
    console.log('[7Movies]', ...args);
}

function qualityLabel(value) {
    const key = String(value || '').trim();
    const height = /^\d{3,4}$/.test(key) ? Number(key) : null;
    if (Number.isFinite(height)) {
        if (height >= 2160) return '4K';
        if (height >= 1440) return '1440p';
        if (height >= 1080) return '1080p';
        if (height >= 720) return '720p';
        if (height >= 480) return '480p';
        if (height >= 360) return '360p';
        return `${height}p`;
    }

    const text = key.toLowerCase();
    if (text.includes('2160') || text.includes('4k')) return '4K';
    if (text.includes('1440')) return '1440p';
    if (text.includes('1080')) return '1080p';
    if (text.includes('720')) return '720p';
    if (text.includes('480')) return '480p';
    if (text.includes('360')) return '360p';
    return 'Unknown';
}

function qualityRank(value) {
    const rank = { '4K': 6, '1440p': 5, '1080p': 4, '720p': 3, '480p': 2, '360p': 1, Unknown: 0 };
    return rank[value] ?? 0;
}

function formatSize(value) {
    const bytes = Number(value);
    if (!Number.isFinite(bytes) || bytes <= 0) return null;
    if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
}

function formatTitle(titleHint, mediaType, seasonNum, episodeNum, yearHint) {
    const base = String(titleHint || '7Movies').trim();
    if (mediaType === 'tv' || mediaType === 'series') {
        return `${base} S${String(seasonNum || 1).padStart(2, '0')}E${String(episodeNum || 1).padStart(2, '0')}`;
    }
    return yearHint ? `${base} (${yearHint})` : base;
}

function buildApiUrl(encryptedId, mediaType, seasonNum, episodeNum) {
    const id = encodeURIComponent(String(encryptedId));
    if (mediaType === 'tv' || mediaType === 'series') {
        return `${VIDLINK_API}/tv/${id}/${seasonNum || 1}/${episodeNum || 1}`;
    }
    return `${VIDLINK_API}/movie/${id}`;
}

function buildPlaybackHeaders(qualityData, streamData) {
    const headers = { 'User-Agent': MEDIA_USER_AGENT };
    for (const source of [streamData?.headers, qualityData?.headers]) {
        if (!source || typeof source !== 'object') continue;
        for (const [name, value] of Object.entries(source)) {
            if (!value) continue;
            if (name.toLowerCase() === 'referer') headers.Referer = String(value);
            else if (name.toLowerCase() === 'origin') headers.Origin = String(value);
        }
    }
    return headers;
}

function mapSubtitles(captions) {
    if (!Array.isArray(captions)) return [];
    const seen = new Set();
    const subtitles = [];
    for (const caption of captions) {
        if (!caption || !caption.url || seen.has(caption.url)) continue;
        seen.add(caption.url);
        const name = caption.language || caption.label || caption.name || 'Unknown';
        const language =
            LANGUAGE_CODES[String(name).trim().toLowerCase()] ||
            (String(name).length === 2 ? String(name).toLowerCase() : 'und');
        subtitles.push({
            url: caption.url,
            language,
            name: String(name)
        });
    }
    return subtitles;
}

function mapApiStreams(data, { title, mediaType, seasonNum, episodeNum, yearHint } = {}) {
    const stream = data && data.stream;
    if (!stream) return [];

    const mediaTitle = formatTitle(title, mediaType, seasonNum, episodeNum, yearHint);
    const subtitles = mapSubtitles(stream.captions || data.captions);
    const streams = [];
    const qualities = stream.qualities && typeof stream.qualities === 'object' ? stream.qualities : {};

    for (const [key, qualityData] of Object.entries(qualities)) {
        if (!qualityData || !qualityData.url) continue;
        const quality = qualityLabel(key);
        if (quality === 'Unknown') continue;
        const headers = buildPlaybackHeaders(qualityData, stream);
        streams.push({
            name: `7Movies - ${quality}`,
            title: `${mediaTitle}${qualityData.type ? ` • ${String(qualityData.type).toUpperCase()}` : ''}`,
            url: String(qualityData.url),
            quality,
            size: formatSize(qualityData.size),
            provider: '7Movies',
            type: qualityData.type === 'hls' ? 'hls' : 'mp4',
            headers,
            subtitles,
            behaviorHints: {
                notWebReady: true,
                proxyHeaders: { request: headers }
            }
        });
    }

    if (streams.length === 0 && stream.playlist) {
        const headers = buildPlaybackHeaders(null, stream);
        streams.push({
            name: '7Movies - Auto',
            title: mediaTitle,
            url: String(stream.playlist),
            quality: 'Auto',
            provider: '7Movies',
            type: 'hls',
            headers,
            subtitles,
            behaviorHints: {
                notWebReady: true,
                proxyHeaders: { request: headers }
            }
        });
    }

    return streams.sort((a, b) => qualityRank(b.quality) - qualityRank(a.quality));
}

async function get7MoviesStreams(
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

    try {
        const encrypted = await fetchJson(`${ENC_API}?text=${encodeURIComponent(tmdbId)}`, {
            timeoutMs: 15000,
            headers: { 'User-Agent': USER_AGENT }
        });
        if (!encrypted || !encrypted.result) return [];

        const data = await fetchJson(buildApiUrl(encrypted.result, isTv ? 'tv' : 'movie', season, episode), {
            timeoutMs: 20000,
            headers: API_HEADERS
        });
        const streams = mapApiStreams(data, {
            title: titleHint,
            mediaType: isTv ? 'tv' : 'movie',
            seasonNum: season,
            episodeNum: episode,
            yearHint
        });
        log(`found ${streams.length} stream(s) for TMDB ${tmdbId}`);
        return streams;
    } catch (error) {
        log(`request failed: ${error.message}`);
        return [];
    }
}

module.exports = {
    buildApiUrl,
    buildPlaybackHeaders,
    formatSize,
    formatTitle,
    get7MoviesStreams,
    mapApiStreams,
    mapSubtitles,
    qualityLabel
};
