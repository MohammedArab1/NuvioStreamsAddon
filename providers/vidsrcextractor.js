#!/usr/bin/env node
/**
 * VidSrc provider.
 *
 * Upstream flow (2026-11-30):
 *   https://vidsrc.sh/embed/{movie,tv}/...
 *     -> #player_iframe[data-api] -> /vs_src.php JSON
 *     -> stellarconductornexus.com player page -> window.CONFIG
 *     -> https://data.vidsrc.sh/api.php?...&stream_urls&api_token=...
 *     -> encrypted stream_urls (ChaCha20 WASM) -> /pl/<P> HLS playlists
 *     -> <stream-host>/generate.php token -> signed HLS proxy
 *
 * The old vidsrc.xyz/cloudnestra.com chain is gone. HLS child requests need
 * both the per-viewer token and the player-origin Referer, so playback always
 * goes through the signed /proxy/vidsrc route.
 */

const cheerio = require('cheerio');
const hlsProxy = require('../utils/hlsProxy');
const { getRequestOrigin } = require('../src/http/context');

const BASE_URL = (process.env.VIDSRC_BASE_URL || 'https://vidsrc.sh').replace(/\/+$/, '');
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36';
const REQUEST_TIMEOUT_MS = 20000;

function log(message) {
    console.log(`[VidSrc] ${message}`);
}

async function fetchText(url, options = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
        const headers = {
            'User-Agent': USER_AGENT,
            'Accept': '*/*',
            ...(options.headers || {})
        };
        if (options.referer) headers.Referer = options.referer;

        const response = await fetch(url, {
            headers,
            redirect: 'follow',
            signal: controller.signal
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status} for ${url}`);
        }

        return await response.text();
    } finally {
        clearTimeout(timer);
    }
}

async function fetchJson(url, options = {}) {
    const text = await fetchText(url, {
        ...options,
        headers: {
            Accept: 'application/json',
            ...(options.headers || {})
        }
    });

    try {
        return JSON.parse(text);
    } catch (error) {
        throw new Error(`Invalid JSON from ${url}: ${error.message}`);
    }
}

function parseId(id, type) {
    const parts = String(id || '').split(':');
    const imdbId = parts[0];

    if (!/^tt\d+$/.test(imdbId)) {
        throw new Error(`Invalid IMDb ID: ${id}`);
    }

    if (type === 'series' || type === 'tv') {
        const season = parseInt(parts[1], 10);
        const episode = parseInt(parts[2], 10);
        if (!Number.isFinite(season) || !Number.isFinite(episode)) {
            throw new Error(`TV requests need season and episode: ${id}`);
        }
        return { imdbId, season, episode };
    }

    return { imdbId };
}

function buildEmbedUrl(id, type) {
    const parsed = typeof id === 'string' ? parseId(id, type) : id;
    if (type === 'series' || type === 'tv') {
        return `${BASE_URL}/embed/tv/${parsed.imdbId}/${parsed.season}-${parsed.episode}`;
    }
    return `${BASE_URL}/embed/movie/${parsed.imdbId}`;
}

function appendQuery(url, name, value) {
    const parsed = new URL(url);
    parsed.searchParams.set(name, value);
    return parsed.toString();
}

function extractBalancedJson(text, marker) {
    const markerIndex = text.indexOf(marker);
    if (markerIndex < 0) return null;

    const start = text.indexOf('{', markerIndex + marker.length);
    if (start < 0) return null;

    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let index = start; index < text.length; index++) {
        const char = text[index];

        if (inString) {
            if (escaped) escaped = false;
            else if (char === '\\') escaped = true;
            else if (char === '"') inString = false;
            continue;
        }

        if (char === '"') {
            inString = true;
        } else if (char === '{') {
            depth++;
        } else if (char === '}') {
            depth--;
            if (depth === 0) return text.slice(start, index + 1);
        }
    }

    return null;
}

function parseWindowConfig(html, marker) {
    const $ = cheerio.load(html);
    let config = null;

    $('script').each((index, element) => {
        if (config) return;
        const content = $(element).html() || '';
        if (!content.includes(marker)) return;

        const raw = extractBalancedJson(content, marker);
        if (!raw) return;

        try {
            config = JSON.parse(raw);
        } catch (error) {
            log(`Could not parse ${marker}: ${error.message}`);
        }
    });

    return config;
}

function buildStreamApiUrl(config, parsed) {
    let url = config.api;

    if (!url && config.streamBase) {
        url = config.streamBase;
        if (parsed.season != null && parsed.episode != null) {
            url = appendQuery(appendQuery(url, 'season', parsed.season), 'episode', parsed.episode);
        }
    }

    if (!url) {
        throw new Error('Player config did not expose a stream API URL');
    }

    if (!/[?&]stream_urls(?:[=&]|$)/.test(url)) {
        url = appendQuery(url, 'stream_urls', '1');
    }

    return url;
}

function parseTokenText(text) {
    const trimmed = String(text || '').trim();
    if (!trimmed) return '';

    try {
        const parsed = JSON.parse(trimmed);
        if (typeof parsed === 'string') return parsed;
        if (parsed && typeof parsed === 'object') {
            return parsed.token || parsed.data || parsed.string || parsed.result || '';
        }
    } catch (_) {
        // Plain-text token response.
    }

    return trimmed.replace(/^["']|["']$/g, '');
}

function formatQuality(height) {
    const value = Number(height) || 0;
    if (value >= 2000) return '2160p';
    if (value >= 1000) return '1080p';
    if (value >= 700) return '720p';
    if (value >= 400) return '480p';
    if (value >= 300) return '360p';
    return 'Auto';
}

function parseMasterPlaylist(playlist, baseUrl) {
    const lines = String(playlist || '').split(/\r?\n/);
    const variants = [];

    for (let index = 0; index < lines.length; index++) {
        const line = lines[index].trim();
        if (!line.startsWith('#EXT-X-STREAM-INF')) continue;

        const resolution = line.match(/RESOLUTION=(\d+)x(\d+)/i);
        const height = resolution ? parseInt(resolution[2], 10) : 0;

        let next = index + 1;
        while (next < lines.length) {
            const candidate = lines[next].trim();
            if (candidate && !candidate.startsWith('#')) break;
            next++;
        }

        if (next >= lines.length) break;

        try {
            variants.push({
                height,
                quality: formatQuality(height),
                url: new URL(lines[next].trim(), baseUrl).toString()
            });
        } catch (_) {
            // Ignore malformed variant URIs.
        }

        index = next;
    }

    variants.sort((a, b) => b.height - a.height);
    return variants;
}

function toBase64Bytes(value) {
    return Buffer.from(String(value || ''), 'base64');
}

async function decryptStreamUrls(raw, vs) {
    if (Array.isArray(raw)) return raw.filter(Boolean);
    if (typeof raw !== 'string' || !raw) return [];

    // Some responses already contain a plain JSON array.
    if (raw.trim().startsWith('[')) {
        try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) return parsed.filter(Boolean);
        } catch (_) {
            // Fall through to WASM decryption.
        }
    }

    if (!vs) return [];

    let wasmBytes;
    if (vs.wasm_url) {
        const response = await fetch(vs.wasm_url, {
            headers: { 'User-Agent': USER_AGENT }
        });
        if (!response.ok) {
            throw new Error(`Could not fetch stream decryptor: HTTP ${response.status}`);
        }
        wasmBytes = Buffer.from(await response.arrayBuffer());
    } else if (vs.wasm) {
        wasmBytes = toBase64Bytes(vs.wasm);
    } else {
        return [];
    }

    const { instance } = await WebAssembly.instantiate(wasmBytes, {});
    const exports = instance.exports;
    if (!exports.alloc || !exports.decrypt || !exports.memory) {
        throw new Error('Stream decryptor has an unexpected shape');
    }

    const encrypted = toBase64Bytes(raw);
    const pointer = exports.alloc(encrypted.length);
    new Uint8Array(exports.memory.buffer, pointer, encrypted.length).set(encrypted);

    const outputLength = exports.decrypt(pointer, encrypted.length);
    if (!outputLength) return [];

    // The WASM payload starts with a 12-byte nonce.
    const output = new TextDecoder().decode(
        new Uint8Array(exports.memory.buffer, pointer + 12, outputLength)
    );

    return output.split('\n').map(line => line.trim()).filter(Boolean);
}

function getProxyOrigin() {
    return getRequestOrigin() || `http://localhost:${process.env.PORT || 7777}`;
}

async function getPlaylistToken(playlistUrl, apiToken, referer) {
    const origin = new URL(playlistUrl).origin;
    const tokenUrl = `${origin}/generate.php?api_token=${encodeURIComponent(apiToken)}`;
    const tokenText = await fetchText(tokenUrl, { referer });
    const token = parseTokenText(tokenText);

    if (!token) {
        throw new Error(`No segment token from ${origin}/generate.php`);
    }

    return token;
}

async function getStreamContent(id, type) {
    const parsed = parseId(id, type);
    const embedUrl = buildEmbedUrl(parsed, type);

    log(`Fetching embed: ${embedUrl}`);
    const embedHtml = await fetchText(embedUrl, { referer: `${BASE_URL}/` });
    const $ = cheerio.load(embedHtml);
    const dataApi = $('#player_iframe').attr('data-api');

    if (!dataApi) {
        throw new Error('VidSrc embed did not expose a data-api endpoint');
    }

    const sourceData = await fetchJson(new URL(dataApi, BASE_URL).href, { referer: embedUrl });
    if (!sourceData || !sourceData.src) {
        throw new Error('VidSrc did not return a player URL');
    }

    // The host page carries window.CFG, which points at the actual player.
    const hostUrl = new URL(sourceData.src, BASE_URL).href;
    const hostHtml = await fetchText(hostUrl, { referer: `${BASE_URL}/` });
    const hostConfig = parseWindowConfig(hostHtml, 'window.CFG');
    if (!hostConfig || !hostConfig.playerUrl) {
        throw new Error('VidSrc host page did not expose a player URL');
    }

    const playerUrl = new URL(hostConfig.playerUrl, hostUrl).href;
    const playerHtml = await fetchText(playerUrl, { referer: hostUrl });
    const config = parseWindowConfig(playerHtml, 'window.CONFIG');

    if (!config || !config.apiToken) {
        throw new Error('VidSrc player did not expose an API token');
    }

    const streamApiUrl = appendQuery(
        buildStreamApiUrl(config, parsed),
        'api_token',
        config.apiToken
    );

    const streamData = await fetchJson(streamApiUrl, {
        referer: playerUrl,
        headers: { Accept: 'application/json' }
    });

    if (!streamData || !streamData.data) {
        throw new Error('VidSrc stream API returned no data');
    }
    if (streamData.status_code && String(streamData.status_code) !== '200') {
        throw new Error(`VidSrc stream API status ${streamData.status_code}`);
    }

    const playlists = await decryptStreamUrls(streamData.data.stream_urls, streamData.vs);
    if (!playlists.length) {
        throw new Error('VidSrc returned an empty stream list');
    }

    const playerOrigin = new URL(playerUrl).origin;
    const proxyOrigin = getProxyOrigin();
    const results = [];

    for (let index = 0; index < playlists.length; index++) {
        const playlistUrl = playlists[index];

        try {
            const token = await getPlaylistToken(playlistUrl, config.apiToken, `${playerOrigin}/`);
            const masterUrl = appendQuery(playlistUrl, 'token', token);
            const masterText = await fetchText(masterUrl, { referer: `${playerOrigin}/` });
            const variants = parseMasterPlaylist(masterText, masterUrl);

            const streams = (variants.length > 0
                ? variants
                : [{ quality: 'Auto', url: playlistUrl }]
            ).map((variant) => ({
                quality: variant.quality,
                url: hlsProxy.buildProxyUrl(
                    proxyOrigin,
                    'vidsrc',
                    appendQuery(variant.url, 'token', token),
                    'm3u8',
                    { referer: `${playerOrigin}/` }
                )
            }));

            if (streams.length > 0) {
                const suffix = playlists.length > 1 ? ` (Server ${index + 1})` : '';
                results.push({
                    name: `${streamData.data.title || 'VidSrc'}${suffix}`,
                    streams,
                    referer: `${playerOrigin}/`
                });
            }
        } catch (error) {
            log(`Playlist ${index + 1} failed: ${error.message}`);
        }
    }

    log(`Found ${results.reduce((total, result) => total + result.streams.length, 0)} streams`);
    return results;
}

async function main() {
    const args = process.argv.slice(2);
    if (args.length < 2) {
        console.error('Usage: node vidsrcextractor.js <id> <type>');
        console.error('Example (movie): node vidsrcextractor.js tt0111161 movie');
        console.error('Example (series): node vidsrcextractor.js tt0903747:1:1 series');
        process.exit(1);
    }

    const [id, type] = args;
    if (type !== 'movie' && type !== 'series') {
        console.error("Invalid type. Must be 'movie' or 'series'.");
        process.exit(1);
    }

    try {
        const results = await getStreamContent(id, type);
        console.log(JSON.stringify(results, null, 2));
    } catch (error) {
        console.error('Error during extraction:', error.message);
        process.exit(1);
    }
}

module.exports = {
    getStreamContent,
    _buildEmbedUrl: buildEmbedUrl,
    _buildStreamApiUrl: buildStreamApiUrl,
    _extractBalancedJson: extractBalancedJson,
    _formatQuality: formatQuality,
    _parseId: parseId,
    _parseMasterPlaylist: parseMasterPlaylist,
    _parseTokenText: parseTokenText,
    _parseWindowConfig: parseWindowConfig
};

if (require.main === module) {
    main().catch(error => {
        console.error('Unhandled error:', error);
        process.exit(1);
    });
}
