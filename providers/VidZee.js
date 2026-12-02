/**
 * VidZee streaming provider integration for Stremio.
 *
 * The old player API (/api/server?id=...&sr=3|4|5) was removed. VidZee now
 * serves streams through core.vidzee.wtf:
 *
 *   movie: /streams/movie/{tmdbId}?s=peak&e=0
 *   tv:    /streams/tv/{tmdbId}/{season}/{episode}?s=peak&e=0
 *
 * `e=0` returns the plain JSON response with the HLS URL. The playlist and its
 * segments require an Origin/Referer header, which is passed to Stremio through
 * behaviorHints.proxyHeaders.
 */

const axios = require('axios');
const hlsProxy = require('../utils/hlsProxy');
const { getRequestOrigin } = require('../src/http/context');

const CORE_URL = 'https://core.vidzee.wtf';
const PLAYER_ORIGIN = 'https://player.vidzee.wtf';
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const REQUEST_TIMEOUT_MS = 20000;

function buildApiUrl(tmdbId, mediaType, seasonNum, episodeNum) {
    if (mediaType === 'movie') {
        return `${CORE_URL}/streams/movie/${encodeURIComponent(tmdbId)}?s=peak&e=0`;
    }

    if (mediaType !== 'tv') {
        throw new Error(`Unsupported media type: ${mediaType}`);
    }

    if (seasonNum === null || seasonNum === undefined || episodeNum === null || episodeNum === undefined) {
        throw new Error('Season and episode numbers are required for TV streams');
    }

    return `${CORE_URL}/streams/tv/${encodeURIComponent(tmdbId)}/` +
        `${encodeURIComponent(seasonNum)}/${encodeURIComponent(episodeNum)}?s=peak&e=0`;
}

function buildRequestUrl(apiUrl) {
    const proxyBaseUrl = process.env.VIDZEE_PROXY_URL || process.env.SHOWBOX_PROXY_URL_VALUE;
    return proxyBaseUrl ? `${proxyBaseUrl}${encodeURIComponent(apiUrl)}` : apiUrl;
}

function buildRequestHeaders() {
    return {
        'User-Agent': USER_AGENT,
        'Accept': 'application/json,text/plain,*/*',
        'Referer': `${PLAYER_ORIGIN}/`,
        'Origin': PLAYER_ORIGIN
    };
}

function parseStreamResponse(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
        throw new Error('VidZee API returned an invalid response');
    }

    if (data.error) {
        throw new Error(`VidZee API error: ${data.error}`);
    }

    if (typeof data.url !== 'string' || !/^https?:\/\//i.test(data.url)) {
        throw new Error('VidZee API response did not contain a valid stream URL');
    }

    return {
        url: data.url,
        language: data.language || 'Auto',
        headers: data.headers && typeof data.headers === 'object' ? data.headers : {}
    };
}

function buildProxyHeaders(extraHeaders = {}) {
    return {
        ...extraHeaders,
        'User-Agent': USER_AGENT,
        'Referer': `${PLAYER_ORIGIN}/`,
        'Origin': PLAYER_ORIGIN
    };
}

function buildStreamUrl(streamData, origin) {
    if (!origin) return streamData.url;
    return hlsProxy.buildProxyUrl(origin, 'vidzee', streamData.url, 'm3u8');
}

async function getVidZeeStreams(tmdbId, mediaType = 'movie', seasonNum = null, episodeNum = null) {
    console.log(`[VidZee] Fetching streams for TMDB ID: ${tmdbId}, Type: ${mediaType}`);

    try {
        if (!tmdbId) {
            throw new Error('TMDB ID is required');
        }

        const apiUrl = buildApiUrl(tmdbId, mediaType, seasonNum, episodeNum);
        const requestUrl = buildRequestUrl(apiUrl);
        console.log(`[VidZee] Fetching: ${apiUrl}${requestUrl !== apiUrl ? ' (via proxy)' : ''}`);

        const response = await axios.get(requestUrl, {
            headers: buildRequestHeaders(),
            timeout: REQUEST_TIMEOUT_MS,
            validateStatus: () => true
        });

        if (response.status !== 200) {
            throw new Error(`HTTP ${response.status} ${response.statusText || ''}`.trim());
        }

        const streamData = parseStreamResponse(response.data);
        const language = streamData.language && streamData.language !== 'Auto'
            ? ` • ${streamData.language}`
            : '';
        const origin = getRequestOrigin();
        const streamUrl = buildStreamUrl(streamData, origin);
        const behaviorHints = origin
            ? { notWebReady: true }
            : {
                notWebReady: true,
                proxyHeaders: {
                    request: buildProxyHeaders(streamData.headers)
                }
            };

        console.log(
            `[VidZee] Found stream (${streamData.language})` +
            `${origin ? ' via signed HLS proxy' : ''}`
        );

        return [{
            name: 'VidZee',
            title: `Auto Quality${language}`,
            url: streamUrl,
            quality: 'Auto',
            provider: 'VidZee',
            behaviorHints
        }];
    } catch (error) {
        console.error(`[VidZee] Error: ${error.message}`);
        return [];
    }
}

module.exports = {
    getVidZeeStreams,
    _buildApiUrl: buildApiUrl,
    _buildProxyHeaders: buildProxyHeaders,
    _buildRequestUrl: buildRequestUrl,
    _buildStreamUrl: buildStreamUrl,
    _parseStreamResponse: parseStreamResponse
};
