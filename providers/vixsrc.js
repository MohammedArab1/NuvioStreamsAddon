/**
 * Vixsrc streaming provider integration for Stremio.
 *
 * Vixsrc was rewritten as a Next.js app, so the old static-HTML scraping no
 * longer works. The current flow is:
 *
 *   1. GET /api/movie/{tmdbId} or /api/tv/{tmdbId}/{season}/{episode}
 *      -> { src: "/embed/{id}?token=..." }
 *   2. GET the embed page and read window.masterPlaylist (token/expires/url)
 *   3. GET the tokenized master playlist and return it to Stremio
 *
 * The master playlist includes video renditions, audio tracks, and subtitles,
 * so it is returned as a single "Auto" stream (same UX as the old provider).
 */

const BASE_URL = 'https://vixsrc.to';
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const REQUEST_TIMEOUT_MS = 15000;

function maskUrl(url) {
    return String(url).replace(/([?&]token=)[^&]+/g, '$1***');
}

async function fetchText(url, options = {}) {
    const timeoutMs = options.timeoutMs || REQUEST_TIMEOUT_MS;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const response = await fetch(url, {
            method: 'GET',
            redirect: 'follow',
            signal: controller.signal,
            headers: {
                'User-Agent': USER_AGENT,
                'Accept': options.accept || '*/*',
                'Accept-Language': 'en-US,en;q=0.9',
                ...(options.referer ? { Referer: options.referer } : {})
            }
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status} ${response.statusText} for ${maskUrl(url)}`);
        }

        return await response.text();
    } catch (error) {
        if (error.name === 'AbortError') {
            throw new Error(`Request timed out after ${timeoutMs}ms for ${maskUrl(url)}`);
        }
        throw error;
    } finally {
        clearTimeout(timer);
    }
}

function buildApiUrl(tmdbId, mediaType, seasonNum, episodeNum) {
    if (mediaType === 'movie') {
        return `${BASE_URL}/api/movie/${encodeURIComponent(tmdbId)}`;
    }

    if (mediaType !== 'tv') {
        throw new Error(`Unsupported media type: ${mediaType}`);
    }

    if (seasonNum === null || seasonNum === undefined || episodeNum === null || episodeNum === undefined) {
        throw new Error('Season and episode numbers are required for TV streams');
    }

    return `${BASE_URL}/api/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(seasonNum)}/${encodeURIComponent(episodeNum)}`;
}

function extractEmbedData(html) {
    if (!html || !html.includes('window.masterPlaylist')) {
        return null;
    }

    const start = html.indexOf('window.masterPlaylist');
    const scriptEnd = html.indexOf('</script>', start);
    const section = html.slice(start, scriptEnd > start ? scriptEnd : start + 2000);

    const tokenMatch = section.match(/['"]?token['"]?\s*:\s*['"]([^'"]+)['"]/);
    const expiresMatch = section.match(/['"]?expires['"]?\s*:\s*['"]([^'"]+)['"]/);
    const urlMatch = section.match(/['"]?url['"]?\s*:\s*['"]([^'"]+)['"]/);

    if (!tokenMatch || !expiresMatch || !urlMatch) {
        return null;
    }

    return {
        token: tokenMatch[1],
        expires: expiresMatch[1],
        url: urlMatch[1]
    };
}

function buildPlaylistUrl(embedData) {
    const playlistUrl = new URL(embedData.url, BASE_URL);
    playlistUrl.searchParams.set('token', embedData.token);
    playlistUrl.searchParams.set('expires', embedData.expires);
    return playlistUrl.toString();
}

function getQualityFromResolution(resolution) {
    if (!resolution) return 'Unknown';

    if (resolution.includes('2160') || resolution.includes('3840x2160')) {
        return '2160p';
    } else if (resolution.includes('1920x1080') || resolution.includes('1080')) {
        return '1080p';
    } else if (resolution.includes('1280x720') || resolution.includes('720')) {
        return '720p';
    } else if (resolution.includes('854x480') || resolution.includes('640x480') || resolution.includes('480')) {
        return '480p';
    } else if (resolution.includes('640x360') || resolution.includes('360')) {
        return '360p';
    }

    return resolution;
}

function resolveUrl(url, baseUrl) {
    return new URL(url, baseUrl).toString();
}

/**
 * Parse a master HLS playlist. Exported for offline fixture tests.
 */
function parseM3U8Playlist(content, baseUrl) {
    const streams = [];
    const audioTracks = [];
    const lines = content.split('\n');

    let currentStream = null;

    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;

        if (line.startsWith('#EXT-X-STREAM-INF:')) {
            const bandwidthMatch = line.match(/BANDWIDTH=(\d+)/);
            const resolutionMatch = line.match(/RESOLUTION=(\d+x\d+)/);

            currentStream = {
                bandwidth: bandwidthMatch ? parseInt(bandwidthMatch[1], 10) : 0,
                resolution: resolutionMatch ? resolutionMatch[1] : 'Unknown',
                quality: getQualityFromResolution(resolutionMatch ? resolutionMatch[1] : 'Unknown'),
                url: ''
            };
        } else if (line.startsWith('#EXT-X-MEDIA:')) {
            const typeMatch = line.match(/TYPE=([^,]+)/);
            const nameMatch = line.match(/NAME="([^"]+)"/);
            const groupIdMatch = line.match(/GROUP-ID="([^"]+)"/);
            const languageMatch = line.match(/LANGUAGE="([^"]+)"/);
            const uriMatch = line.match(/URI="([^"]+)"/);

            if (typeMatch && typeMatch[1] === 'AUDIO') {
                audioTracks.push({
                    name: nameMatch ? nameMatch[1] : 'Unknown Audio',
                    groupId: groupIdMatch ? groupIdMatch[1] : 'unknown',
                    language: languageMatch ? languageMatch[1] : 'unknown',
                    url: uriMatch ? resolveUrl(uriMatch[1], baseUrl) : null
                });
            }
        } else if (!line.startsWith('#') && currentStream) {
            currentStream.url = resolveUrl(line, baseUrl);
            streams.push(currentStream);
            currentStream = null;
        }
    }

    return { streams, audioTracks };
}

async function getVixsrcStreams(tmdbId, mediaType = 'movie', seasonNum = null, episodeNum = null) {
    console.log(`[Vixsrc] Fetching streams for TMDB ID: ${tmdbId}, Type: ${mediaType}`);

    try {
        const apiUrl = buildApiUrl(tmdbId, mediaType, seasonNum, episodeNum);
        console.log(`[Vixsrc] Fetching API: ${apiUrl}`);

        const apiBody = await fetchText(apiUrl, {
            referer: `${BASE_URL}/`,
            accept: 'application/json,text/plain,*/*'
        });

        let apiData;
        try {
            apiData = JSON.parse(apiBody);
        } catch (error) {
            throw new Error('Vixsrc API returned non-JSON data (possible block or redirect)');
        }

        if (!apiData || !apiData.src) {
            throw new Error('Vixsrc API response did not contain a src field');
        }

        const embedUrl = new URL(apiData.src, BASE_URL).toString();
        console.log(`[Vixsrc] Fetching embed page: ${maskUrl(embedUrl)}`);

        const embedHtml = await fetchText(embedUrl, {
            referer: `${BASE_URL}/`,
            accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
        });

        const embedData = extractEmbedData(embedHtml);
        if (!embedData) {
            throw new Error('Could not find window.masterPlaylist in the embed page');
        }

        const playlistUrl = buildPlaylistUrl(embedData);
        console.log(`[Vixsrc] Fetching master playlist: ${maskUrl(playlistUrl)}`);

        const playlist = await fetchText(playlistUrl, {
            referer: embedUrl,
            accept: 'application/vnd.apple.mpegurl,application/x-mpegURL,*/*'
        });

        if (!playlist.startsWith('#EXTM3U')) {
            throw new Error('Master playlist response was not a valid M3U8 playlist');
        }

        const { streams: renditions, audioTracks } = parseM3U8Playlist(playlist, playlistUrl);
        if (renditions.length === 0) {
            throw new Error('Master playlist did not contain any video renditions');
        }

        const qualities = [...new Set(renditions.map((rendition) => rendition.quality))];
        console.log(
            `[Vixsrc] Found ${renditions.length} renditions (${qualities.join(', ')}) ` +
            `and ${audioTracks.length} audio tracks`
        );

        return [{
            name: 'Vixsrc',
            title: `Auto Quality (${qualities.join(', ')})`,
            url: playlistUrl,
            quality: 'Auto',
            provider: 'Vixsrc',
            behaviorHints: {
                notWebReady: true
            }
        }];
    } catch (error) {
        console.error(`[Vixsrc] Error: ${error.message}`);
        return [];
    }
}

module.exports = {
    getVixsrcStreams,
    _buildPlaylistUrl: buildPlaylistUrl,
    _extractEmbedData: extractEmbedData,
    _parseM3U8Playlist: parseM3U8Playlist
};
