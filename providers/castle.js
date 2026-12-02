/**
 * Castle — general English movies and TV.
 *
 * Castle's app API returns AES-CBC-encrypted JSON. The security key is combined
 * with a fixed suffix, truncated to 16 bytes, and used as both the AES key and
 * IV. Stream URLs are HLS playlists whose segments are MPEG-TS with `.jpg`
 * filenames, so playback goes through the signed `castle` HLS proxy preset.
 */

const crypto = require('node:crypto');

const { fetchJson, fetchText } = require('./shared/http');
const hlsProxy = require('../utils/hlsProxy');
const { getRequestOrigin } = require('../src/http/context');

const CASTLE_BASE = 'https://api.hlowb.com';
const CASTLE_PACKAGE = 'com.external.castle';
const CASTLE_CHANNEL = 'IndiaA';
const CASTLE_CLIENT = '1';
const CASTLE_LANG = 'en-US';
const CASTLE_SUFFIX = 'T!BgJB';
const APK_SIGN_KEY = 'ED0955EB04E67A1D9F3305B95454FED485261475';
const TMDB_API = 'https://api.themoviedb.org/3';
const TMDB_API_KEY = process.env.TMDB_API_KEY || '8265bd1679663a7ea12ac168da84d2e8';
const PROXY_TTL_MS = 30 * 60 * 1000;

const API_HEADERS = {
    'User-Agent': 'okhttp/4.9.3',
    Accept: 'application/json',
    'Accept-Language': 'en-US,en;q=0.9',
    Connection: 'Keep-Alive',
    Referer: CASTLE_BASE
};

const PLAYBACK_HEADERS = {
    'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36',
    Accept: 'video/webm,video/ogg,video/*;q=0.9,application/ogg;q=0.7,audio/*;q=0.6,*/*;q=0.5',
    'Accept-Language': 'en-US,en;q=0.9',
    'Accept-Encoding': 'identity',
    Connection: 'keep-alive',
    'Sec-Fetch-Dest': 'video',
    'Sec-Fetch-Mode': 'no-cors',
    'Sec-Fetch-Site': 'cross-site',
    DNT: '1'
};

function log(...args) {
    console.log('[Castle]', ...args);
}

function normalizeTitle(value) {
    return String(value || '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
}

function normalizeQuality(value) {
    const text = String(value || '')
        .replace(/^(?:SD|HD|FHD|UHD|4K)\s+/i, '')
        .trim();
    const match = text.match(/(\d{3,4})/);
    if (!match) return null;
    return match[1] === '2160' ? '4K' : `${match[1]}p`;
}

function resolutionToQuality(resolution) {
    const map = { 1: '480p', 2: '720p', 3: '1080p' };
    return map[Number(resolution)] || `${resolution}p`;
}

function formatSize(value) {
    const bytes = Number(value);
    if (!Number.isFinite(bytes) || bytes <= 0) return null;
    if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
}

function formatTitle(title, mediaType, seasonNum, episodeNum, year) {
    const base = String(title || 'Castle').trim();
    if (mediaType === 'tv') {
        return `${base} S${String(seasonNum || 1).padStart(2, '0')}E${String(episodeNum || 1).padStart(2, '0')}`;
    }
    return year ? `${base} (${year})` : base;
}

function extractCipher(text) {
    const trimmed = String(text || '').trim();
    try {
        const json = JSON.parse(trimmed);
        if (json && typeof json.data === 'string' && json.data.trim()) {
            return json.data.trim();
        }
    } catch (_) {
        // The response may already be the raw cipher.
    }
    return trimmed;
}

function decryptCastle(encryptedB64, securityKeyB64) {
    const material = Buffer.concat([
        Buffer.from(String(securityKeyB64 || ''), 'base64'),
        Buffer.from(CASTLE_SUFFIX, 'utf8')
    ]);
    let key = material.subarray(0, 16);
    if (key.length < 16) key = Buffer.concat([key, Buffer.alloc(16 - key.length)]);

    const decipher = crypto.createDecipheriv('aes-128-cbc', key, key);
    const plaintext = Buffer.concat([
        decipher.update(Buffer.from(String(encryptedB64 || ''), 'base64')),
        decipher.final()
    ]);
    return plaintext.toString('utf8');
}

function extractDataBlock(value) {
    if (value && value.data && typeof value.data === 'object') return value.data;
    return value || {};
}

function rowYear(row) {
    const value = row?.year ?? row?.releaseYear ?? row?.videoYear;
    const year = Number(value);
    return Number.isFinite(year) && year > 1900 ? year : null;
}

function findBestRow(rows, titles, year, mediaType) {
    const wantedType = mediaType === 'tv' ? 1 : 2;
    const queries = (Array.isArray(titles) ? titles : [titles])
        .map(normalizeTitle)
        .filter(Boolean);

    let best = null;
    let bestScore = 0;
    for (const row of rows || []) {
        if (Number(row.movieType) && Number(row.movieType) !== wantedType) continue;
        const candidate = normalizeTitle(row.title || row.name);
        if (!candidate) continue;

        let score = 0;
        for (const query of queries) {
            if (candidate === query) score = Math.max(score, 100);
            else if (candidate.startsWith(query) || candidate.includes(query)) {
                score = Math.max(score, 70);
            }
        }
        if (!score) continue;

        if (Number(row.movieType) === wantedType) score += 20;
        const candidateYear = rowYear(row);
        if (year && candidateYear) {
            if (Math.abs(candidateYear - Number(year)) <= 1) score += 15;
            else score = 0;
        }
        if (score > bestScore) {
            bestScore = score;
            best = row;
        }
    }
    return best;
}

async function getSecurityKey() {
    const data = await fetchJson(
        `${CASTLE_BASE}/v0.1/system/getSecurityKey/1?channel=${CASTLE_CHANNEL}` +
            `&clientType=${CASTLE_CLIENT}&lang=${CASTLE_LANG}`,
        { timeoutMs: 15000, headers: API_HEADERS }
    );
    if (!data || data.code !== 200 || !data.data) {
        throw new Error('Castle security key request failed');
    }
    return String(data.data);
}

async function castleGet(path, securityKey) {
    const text = await fetchText(`${CASTLE_BASE}${path}`, {
        timeoutMs: 20000,
        headers: API_HEADERS
    });
    return JSON.parse(decryptCastle(extractCipher(text), securityKey));
}

async function castlePost(path, body, securityKey) {
    const text = await fetchText(`${CASTLE_BASE}${path}`, {
        method: 'POST',
        timeoutMs: 20000,
        headers: {
            ...API_HEADERS,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(body)
    });
    return JSON.parse(decryptCastle(extractCipher(text), securityKey));
}

async function tmdbInfo(tmdbId, mediaType) {
    const type = mediaType === 'tv' ? 'tv' : 'movie';
    const data = await fetchJson(
        `${TMDB_API}/${type}/${encodeURIComponent(tmdbId)}?api_key=${TMDB_API_KEY}`,
        { timeoutMs: 15000 }
    );
    return {
        title: data.title || data.name || null,
        year: parseInt(String(data.release_date || data.first_air_date || '').slice(0, 4), 10) || null
    };
}

async function findMovieId(securityKey, title, year, mediaType) {
    const keyword = year ? `${title} ${year}` : title;
    const params = new URLSearchParams({
        channel: CASTLE_CHANNEL,
        clientType: CASTLE_CLIENT,
        keyword,
        lang: CASTLE_LANG,
        mode: '1',
        packageName: CASTLE_PACKAGE,
        page: '1',
        size: '30'
    });
    const search = await castleGet(
        `/film-api/v1.1.0/movie/searchByKeyword?${params.toString()}`,
        securityKey
    );
    const data = extractDataBlock(search);
    const rows = Array.isArray(data.rows) ? data.rows : [];
    const best = findBestRow(rows, [title, ...(year ? [`${title} ${year}`] : [])], year, mediaType);
    if (!best) return null;
    const movieId = best.id || best.redirectId || best.redirectIdStr;
    return movieId ? String(movieId) : null;
}

async function getDetails(securityKey, movieId) {
    const params = new URLSearchParams({
        channel: CASTLE_CHANNEL,
        clientType: CASTLE_CLIENT,
        lang: CASTLE_LANG,
        movieId: String(movieId),
        packageName: CASTLE_PACKAGE
    });
    return castleGet(`/film-api/v1.9.9/movie?${params.toString()}`, securityKey);
}

async function getVideo(securityKey, { movieId, episodeId, languageId = null, resolution = 2 }) {
    const params = new URLSearchParams({
        clientType: CASTLE_CLIENT,
        packageName: CASTLE_PACKAGE,
        channel: CASTLE_CHANNEL,
        lang: CASTLE_LANG
    });
    const body = {
        mode: '1',
        appMarket: 'GuanWang',
        clientType: CASTLE_CLIENT,
        woolUser: 'false',
        apkSignKey: APK_SIGN_KEY,
        androidVersion: '13',
        movieId: String(movieId),
        episodeId: String(episodeId),
        isNewUser: 'true',
        resolution: String(resolution),
        packageName: CASTLE_PACKAGE
    };
    if (languageId != null) body.languageId = String(languageId);
    return castlePost(`/film-api/v2.0.1/movie/getVideo2?${params.toString()}`, body, securityKey);
}

function buildStreams(videoData, info, mediaType, seasonNum, episodeNum, resolution, languageLabel) {
    const data = extractDataBlock(videoData);
    if (!data || !data.videoUrl) return [];

    const videos = Array.isArray(data.videos) ? data.videos : [];
    const videoMeta = videos.find((video) => Number(video.resolution) === Number(resolution));
    const quality =
        normalizeQuality(videoMeta?.resolutionDescription) || resolutionToQuality(resolution);
    const size = formatSize(videoMeta?.size || data.size);
    const subtitles = (Array.isArray(data.subtitles) ? data.subtitles : [])
        .filter((subtitle) => subtitle && subtitle.url)
        .map((subtitle) => ({
            url: subtitle.url,
            lang: subtitle.abbreviate || 'und',
            name: subtitle.title || subtitle.abbreviate || 'Subtitle'
        }));

    const mediaTitle = formatTitle(info.title, mediaType, seasonNum, episodeNum, info.year);
    const stream = {
        name: `Castle${languageLabel ? ` [${languageLabel}]` : ''} - ${quality}`,
        title: languageLabel ? `${mediaTitle} • ${languageLabel}` : mediaTitle,
        quality,
        size,
        provider: 'Castle',
        type: 'hls',
        subtitles
    };

    const origin = getRequestOrigin();
    if (!origin) {
        return [
            {
                ...stream,
                url: data.videoUrl,
                headers: PLAYBACK_HEADERS,
                behaviorHints: {
                    notWebReady: true,
                    proxyHeaders: { request: PLAYBACK_HEADERS }
                }
            }
        ];
    }

    return [
        {
            ...stream,
            url: hlsProxy.buildProxyUrl(origin, 'castle', data.videoUrl, 'm3u8', {
                ttlMs: PROXY_TTL_MS
            }),
            behaviorHints: { notWebReady: true }
        }
    ];
}

async function getCastleStreams(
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
        let info = { title: titleHint, year: yearHint };
        if (!info.title) info = await tmdbInfo(tmdbId, mediaType);
        if (!info.title) return [];

        const securityKey = await getSecurityKey();
        const movieId = await findMovieId(securityKey, info.title, info.year, mediaType);
        if (!movieId) {
            log('no matching catalogue row');
            return [];
        }

        let details = await getDetails(securityKey, movieId);
        let currentMovieId = movieId;
        if (!isMovie) {
            const seriesData = extractDataBlock(details);
            const seasonRow = (seriesData.seasons || []).find(
                (entry) => Number(entry.number) === season
            );
            if (!seasonRow || !seasonRow.movieId) {
                log(`season ${season} not found`);
                return [];
            }
            currentMovieId = String(seasonRow.movieId);
            details = await getDetails(securityKey, currentMovieId);
        }

        const detailsData = extractDataBlock(details);
        const episodes = Array.isArray(detailsData.episodes) ? detailsData.episodes : [];
        const episodeRow = isMovie
            ? episodes[0]
            : episodes.find((entry) => Number(entry.number) === episode);
        if (!episodeRow || !episodeRow.id) {
            log(`${isMovie ? 'movie' : `episode ${season}x${episode}`} not found`);
            return [];
        }

        const episodeId = String(episodeRow.id);
        const tracks = Array.isArray(episodeRow.tracks) ? episodeRow.tracks : [];
        const streams = [];
        const seen = new Set();
        const add = (videoData, languageLabel) => {
            for (const stream of buildStreams(
                videoData,
                info,
                isMovie ? 'movie' : 'tv',
                season,
                episode,
                2,
                languageLabel
            )) {
                if (seen.has(stream.url)) continue;
                seen.add(stream.url);
                streams.push(stream);
            }
        };

        try {
            add(await getVideo(securityKey, { movieId: currentMovieId, episodeId, resolution: 2 }), null);
        } catch (error) {
            log(`shared video failed: ${error.message}`);
        }

        for (const track of tracks) {
            if (!track || !track.existIndividualVideo || !track.languageId) continue;
            try {
                add(
                    await getVideo(securityKey, {
                        movieId: currentMovieId,
                        episodeId,
                        languageId: track.languageId,
                        resolution: 2
                    }),
                    track.languageName || track.abbreviate || null
                );
            } catch (error) {
                log(`track ${track.languageName || track.languageId} failed: ${error.message}`);
            }
        }

        if (!streams.length) log('no playable streams');
        else log(`streams: ${streams.length}`);
        return streams;
    } catch (error) {
        log(`error: ${error.message}`);
        return [];
    }
}

module.exports = {
    getCastleStreams,
    _buildStreams: buildStreams,
    _decryptCastle: decryptCastle,
    _extractCipher: extractCipher,
    _findBestRow: findBestRow,
    _formatSize: formatSize,
    _normalizeQuality: normalizeQuality,
    _normalizeTitle: normalizeTitle
};
