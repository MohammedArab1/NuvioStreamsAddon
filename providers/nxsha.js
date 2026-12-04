/**
 * Nxsha — general English/Hindi movies and TV.
 *
 * Nxsha's API encrypts its server and source payloads with an EVP-BytesToKey
 * AES-256-CBC envelope. Decryption is local; no external crypto service is
 * required. The site's CastVid and AwsPly HLS sources are the reliable subset
 * and need `Referer`/`Origin`, so playback goes through the signed `nxsha` HLS
 * proxy preset.
 */

const crypto = require('node:crypto');

const { fetchJson, fetchText } = require('./shared/http');
const hlsProxy = require('../utils/hlsProxy');
const { getRequestOrigin } = require('../src/http/context');

const NX_BASE = String(process.env.NXSHA_BASE_URL || 'https://nxsha.space').replace(/\/+$/, '');
const DEFAULT_PASS = '38c8cd65d781936f4b9fe1fd985234fd7335699855051abf76ea3493bcfc0120';
const USER_AGENT =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const API_HEADERS = {
    'User-Agent': USER_AGENT,
    Referer: `${NX_BASE}/`,
    Accept: 'application/json'
};
const PLAYBACK_HEADERS = {
    'User-Agent': USER_AGENT,
    Referer: `${NX_BASE}/`
};
const WORKING_SCRAPERS = ['castle', 'awsind'];
const SCRAPER_LABELS = {
    castle: 'CastVid',
    awsind: 'AwsPly'
};
const PROXY_TTL_MS = 2 * 60 * 60 * 1000;
const PASS_REFRESH_TTL_MS = 10 * 60 * 1000;

let activePass = DEFAULT_PASS;
let passRefreshedAt = 0;

function log(...args) {
    console.log('[Nxsha]', ...args);
}

function evpBytesToKey(password, salt, keyLength, ivLength) {
    const pass = Buffer.from(password, 'latin1');
    let derived = Buffer.alloc(0);
    let previous = Buffer.alloc(0);

    while (derived.length < keyLength + ivLength) {
        const hash = crypto
            .createHash('md5')
            .update(Buffer.concat([previous, pass, salt]))
            .digest();
        derived = Buffer.concat([derived, hash]);
        previous = hash;
    }

    return {
        key: derived.subarray(0, keyLength),
        iv: derived.subarray(keyLength, keyLength + ivLength)
    };
}

function encryptQuery(payload, pass = activePass) {
    const salt = crypto.randomBytes(8);
    const body = JSON.stringify({
        ...payload,
        _req_ts: Date.now(),
        _req_salt: crypto.randomBytes(4).toString('hex')
    });
    const { key, iv } = evpBytesToKey(pass, salt, 32, 16);
    const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
    const ciphertext = Buffer.concat([cipher.update(Buffer.from(body, 'utf8')), cipher.final()]);
    return Buffer.concat([Buffer.from('Salted__', 'ascii'), salt, ciphertext]).toString('base64url');
}

function decryptHash(hash, pass = activePass) {
    const envelope = Buffer.from(String(hash || ''), 'base64url');
    if (envelope.length <= 16) throw new Error('Nxsha payload is too short');
    const salt = envelope.subarray(8, 16);
    const ciphertext = envelope.subarray(16);
    const { key, iv } = evpBytesToKey(pass, salt, 32, 16);
    const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(plaintext);
    delete parsed._req_ts;
    delete parsed._req_salt;
    return parsed;
}

async function refreshPass(sample) {
    if (Date.now() - passRefreshedAt < PASS_REFRESH_TTL_MS) return false;
    passRefreshedAt = Date.now();

    try {
        const html = await fetchText(`${NX_BASE}/embed/movie/27205`, {
            timeoutMs: 7000,
            headers: PLAYBACK_HEADERS
        });
        const chunks = [...html.matchAll(/\/_next\/(static\/chunks\/[A-Za-z0-9_.-]+\.js)/g)]
            .map((match) => match[1])
            .slice(0, 12);
        const bodies = await Promise.all(
            chunks.map((chunk) =>
                fetchText(`${NX_BASE}/_next/${chunk}`, {
                    timeoutMs: 7000,
                    headers: PLAYBACK_HEADERS
                }).catch(() => '')
            )
        );
        const candidates = new Set();
        for (const body of bodies) {
            for (const match of body.matchAll(/"([0-9a-f]{64})"/g)) candidates.add(match[1]);
        }

        for (const candidate of candidates) {
            if (candidate === activePass) continue;
            try {
                decryptHash(sample, candidate);
                activePass = candidate;
                log('rotated the Nxsha API key');
                return true;
            } catch (_) {
                // Try the next candidate.
            }
        }
    } catch (error) {
        log(`API key refresh failed: ${error.message}`);
    }

    return false;
}

async function decodeHash(hash) {
    try {
        return decryptHash(hash);
    } catch (error) {
        if (await refreshPass(hash)) return decryptHash(hash);
        throw error;
    }
}

function buildQueryPayload({ tmdbId, mediaType, seasonNum, episodeNum, scraper }) {
    const isTv = mediaType === 'tv' || mediaType === 'series';
    return {
        ...(scraper ? { ex_lang: true, provider: scraper } : {}),
        tmdbId: String(tmdbId),
        imdb_id: '',
        type: isTv ? 'tv' : 'movie',
        season: isTv ? seasonNum || 1 : 0,
        episode: isTv ? episodeNum || 1 : 0
    };
}

async function fetchServers(context) {
    const query = encryptQuery(buildQueryPayload(context));
    const data = await fetchJson(`${NX_BASE}/api/servers?q=${encodeURIComponent(query)}`, {
        timeoutMs: 15000,
        headers: API_HEADERS
    });
    if (!data || !data._hash) throw new Error('Nxsha server response is missing a payload');
    const decoded = await decodeHash(data._hash);
    return Array.isArray(decoded.servers) ? decoded.servers : [];
}

async function fetchSources(context, scraper) {
    const query = encryptQuery(buildQueryPayload({ ...context, scraper }));
    const data = await fetchJson(`${NX_BASE}/api/sources?q=${encodeURIComponent(query)}`, {
        timeoutMs: 15000,
        headers: API_HEADERS
    });
    if (!data || !data._hash) throw new Error('Nxsha source response is missing a payload');
    const decoded = await decodeHash(data._hash);
    return Array.isArray(decoded.sources) ? decoded.sources : [];
}

function isExpired(url) {
    const match =
        /[?&]expire=(\d{10,13})/.exec(String(url)) || /\/v\d\/[^/]+\/(\d{10})\//.exec(String(url));
    if (!match) return false;
    let timestamp = Number(match[1]);
    if (timestamp < 1e12) timestamp *= 1000;
    return timestamp < Date.now() + 60 * 1000;
}

function languageFromLabel(label) {
    const text = String(label || '');
    const bracketed = text.match(/^\[([^\]]+)\]/);
    const value = bracketed ? bracketed[1] : text;
    const normalized = value.toLowerCase();
    if (/hindi|हिंदी|हिन्दी|\bhin\b/.test(normalized)) return { code: 'hi', name: 'Hindi' };
    if (/tamil/.test(normalized)) return { code: 'ta', name: 'Tamil' };
    if (/telugu/.test(normalized)) return { code: 'te', name: 'Telugu' };
    if (/malayalam/.test(normalized)) return { code: 'ml', name: 'Malayalam' };
    if (/kannada/.test(normalized)) return { code: 'kn', name: 'Kannada' };
    if (/urdu/.test(normalized)) return { code: 'ur', name: 'Urdu' };
    if (/bengali|bangla/.test(normalized)) return { code: 'bn', name: 'Bengali' };
    if (/english|\beng\b/.test(normalized)) return { code: 'en', name: 'English' };
    if (/ost|original/.test(normalized)) return { code: 'und', name: 'Original' };
    if (/multi/.test(normalized)) return { code: 'und', name: 'Multi' };
    return { code: '', name: '' };
}

function qualityFromLabel(label) {
    const text = String(label || '');
    if (/\b(2160|4k|uhd)\b/i.test(text)) return '4K';
    const match = text.match(/\b(1080|720|480|360|240)p?\b/i);
    if (match) return `${match[1]}p`;
    if (/\bhd\b/i.test(text)) return '720p';
    return 'Auto';
}

function qualityRank(value) {
    const rank = { '4K': 6, '1440p': 5, '1080p': 4, '720p': 3, '480p': 2, '360p': 1, Auto: 0 };
    return rank[value] ?? 0;
}

function formatTitle(titleHint, mediaType, seasonNum, episodeNum, yearHint) {
    const base = String(titleHint || 'Nxsha').trim();
    if (mediaType === 'tv' || mediaType === 'series') {
        return `${base} S${String(seasonNum || 1).padStart(2, '0')}E${String(episodeNum || 1).padStart(2, '0')}`;
    }
    return yearHint ? `${base} (${yearHint})` : base;
}

function buildStream({ scraper, source, title, origin }) {
    const directUrl = String(source.url || source.file || '').trim();
    if (!directUrl) return null;
    const label = String(source.label || source.quality || '');
    const language = languageFromLabel(label);
    const quality = qualityFromLabel(label);
    const scraperLabel = SCRAPER_LABELS[scraper] || scraper;
    const nameParts = [`Nxsha ${scraperLabel}`];
    if (language.name) nameParts.push(language.name);
    if (quality !== 'Auto') nameParts.push(quality);

    const stream = {
        name: nameParts.join(' - '),
        title: `${title} • ${quality === 'Auto' ? 'HLS' : `${quality} HLS`}`,
        quality,
        provider: 'Nxsha',
        type: 'hls',
        ...(language.code ? { language: language.code } : {})
    };

    if (origin) {
        return {
            ...stream,
            url: hlsProxy.buildProxyUrl(origin, 'nxsha', directUrl, 'm3u8', {
                ttlMs: PROXY_TTL_MS
            }),
            behaviorHints: { notWebReady: true }
        };
    }

    return {
        ...stream,
        url: directUrl,
        headers: PLAYBACK_HEADERS,
        behaviorHints: {
            notWebReady: true,
            proxyHeaders: { request: PLAYBACK_HEADERS }
        }
    };
}

async function getNxshaStreams(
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
    const context = { tmdbId: String(tmdbId), mediaType: type, seasonNum: season, episodeNum: episode };

    try {
        const servers = await fetchServers(context);
        const available = new Set(
            servers
                .filter((server) => server && server.scraper && server.status !== 'offline' && server.isDisable !== true)
                .map((server) => server.scraper)
        );
        const scrapers = WORKING_SCRAPERS.filter((scraper) => available.has(scraper));
        if (scrapers.length === 0) {
            log(`no working scrapers for TMDB ${tmdbId}`);
            return [];
        }

        const results = await Promise.allSettled(
            scrapers.map((scraper) => fetchSources(context, scraper))
        );
        const streams = [];
        const seen = new Set();

        results.forEach((result, index) => {
            if (result.status !== 'fulfilled') {
                log(`${scrapers[index]}: ${result.reason?.message || 'request failed'}`);
                return;
            }
            for (const source of result.value) {
                const url = String(source.url || source.file || '').trim();
                if (!url || source.isEmbed === true || /embed/i.test(String(source.type || ''))) continue;
                if (/\bsub\b/i.test(String(source.label || ''))) continue;
                if (isExpired(url)) continue;
                const quality = qualityFromLabel(source.label || source.quality);
                const key = `${scrapers[index]}:${quality}`;
                if (seen.has(key)) continue;
                seen.add(key);
                const stream = buildStream({ scraper: scrapers[index], source, title, origin });
                if (stream) streams.push(stream);
            }
        });

        streams.sort((left, right) => qualityRank(right.quality) - qualityRank(left.quality));
        log(`found ${streams.length} stream(s) for TMDB ${tmdbId}`);
        return streams;
    } catch (error) {
        log(`request failed: ${error.message}`);
        return [];
    }
}

module.exports = {
    buildStream,
    decryptHash,
    encryptQuery,
    evpBytesToKey,
    fetchServers,
    fetchSources,
    formatTitle,
    getNxshaStreams,
    languageFromLabel,
    qualityFromLabel,
    qualityRank
};
