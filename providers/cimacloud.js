/**
 * CimaCloud | سيما كلاود — Arabic movies, series, and anime.
 *
 * Upstream flow:
 *   config_v1.3.json -> current API base
 *   API search -> movie/series item
 *   movie|episode servers -> encrypted server list
 *   extractor.php / JW / Google Photos / Worker links -> playable HLS or MP4
 *
 * The upstream client attests via an RSA-wrapped AES key and identifies the
 * install with a cloudflare-id header. This port uses Node's crypto module for
 * the same protocol and never bypasses a CAPTCHA or login gate.
 */

const crypto = require('node:crypto');

const { fetchJson, fetchText } = require('./shared/http');
const { assertHttpUrl } = require('../src/net/urlSafety');
const { normalizeQualityLabel } = require('./shared/parse');
const hlsProxy = require('../utils/hlsProxy');
const { getRequestOrigin } = require('../src/http/context');

const TMDB_API = 'https://api.themoviedb.org/3';
const TMDB_API_KEY = process.env.TMDB_API_KEY || '1c29a5198ee1854bd5eb45dbe8d17d92';

const CONFIG_URL = process.env.CIMACLOUD_CONFIG_URL
    || 'https://cloud-day.online/v1.3/CloudDay/uploads/config_v1.3.json';
const FALLBACK_API_BASE = process.env.CIMACLOUD_API_BASE || 'https://1654865.xyz';
const API_PATH = '/v1.3/api';
const EXTRACTOR_URL = process.env.CIMACLOUD_EXTRACTOR_URL
    || 'https://cloud-day.online/cimacloud/extractor.php?url=';

const UA_OKHTTP = 'okhttp/4.10.0';
const UA_CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/70.0.3538.77 Safari/537.36';
const UA_MOBILE = 'Mozilla/5.0 (Linux; Android 12; Pixel 6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/112.0.0.0 Mobile Safari/537.36';

const ATTEST_APP_ID = '21406135';
const ATTEST_CERT_PATH =
    '021bb8f6029e4e63e4b5b0ff922788b4fe24739e261e637dddf70bf95e0aacd7' +
    '|/data/app/com.app.cimacloud-1/base.apk';
const RSA_MODULUS_HEX =
    'c033d8129a446f7c72b3f47df7ece6656e78be171021c57eebe06d1c8fd099be' +
    '08d0cda1c347d0f5fccb63f46128cdf7cae38e64d02e969ab807227b6f9e7a7e' +
    '492995a3cc237bdb1129a826a0a4dd00a1eb935b8b898a445149c8390955ea41' +
    '5f6043af7fb3102cdd4b2d285529fe9c5ab0e5825c4be774e8b832cabe686526' +
    '9949e1a1f45b60264bb3d7b9f6eb9acb07aaee514ac74157840e5f29877b7fc7' +
    'f3729f0b70403039557f9afc056679d81bd8964240baf2f196bf96fb2ae0b86e' +
    'b6172db3a82d56adee3c4c5229d2c1a5ba9bc1036f851801dc8118578ecec9d7' +
    '46df6a9bae225bc5dbd6fa7e4ece8c22610aec0bc846eb918f0460ae8f7cceef';
const RSA_EXPONENT = 65537;
const EXTRACTOR_DOMAINS = [
    'vidtube',
    'fasel',
    'ukrcdn',
    'upns',
    'uns.bio',
    'videoland',
    'rpmhub',
    'lalalala',
    'web51018x',
    'web71512x',
    'uqload',
    'streamwish',
    'dwapp'
];

const DEVICE_ID = (process.env.CIMACLOUD_DEVICE_ID || crypto.randomBytes(8).toString('hex')).slice(0, 16);
const KEY_BASE = (() => {
    const bytes = [0x1d, 0x51, 0x45, 0x47, 0x04, 0x5d, 0x08, 0x23, 0x6a, 0x7b, 0x1d, 0x1d, 0x46, 0x5e, 0x20, 0x7e];
    const mask = [0x5a, 0x3c, 0x71, 0x2e, 0x68, 0x1d, 0x4f, 0x13];
    return bytes.map((value, index) => String.fromCharCode(value ^ mask[index % mask.length])).join('');
})();
const CF_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

let apiBaseCache = null;

function log(...args) {
    console.log('[CimaCloud]', ...args);
}

function md5Hex(value) {
    return crypto.createHash('md5').update(String(value), 'utf8').digest('hex');
}

function decryptServers(body) {
    try {
        const key = Buffer.from(md5Hex(KEY_BASE + DEVICE_ID), 'utf8');
        const iv = Buffer.from(md5Hex(DEVICE_ID + KEY_BASE).slice(0, 16), 'utf8');
        const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
        const plain = Buffer.concat([
            decipher.update(Buffer.from(String(body).trim(), 'base64')),
            decipher.final()
        ]);
        const parsed = JSON.parse(plain.toString('utf8'));
        if (parsed.status !== true || !Array.isArray(parsed.servers)) return null;
        return parsed.servers.map((server) => server && server.link).filter((url) => typeof url === 'string' && /^http/.test(url));
    } catch (_) {
        return null;
    }
}

function makeFirebaseId() {
    const payload = JSON.stringify({
        a: ATTEST_APP_ID,
        b: ATTEST_CERT_PATH,
        c: 'false',
        d: 'empty',
        e: 'empty',
        f: 'false',
        g: 'false',
        h: 'false',
        t: Math.floor(Date.now() / 1000),
        n: crypto.randomBytes(8).toString('hex')
    });

    const aesKey = crypto.randomBytes(32);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', aesKey, iv);
    const ciphertext = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    const sealed = Buffer.concat([ciphertext, tag]);

    const publicKey = crypto.createPublicKey({
        key: {
            kty: 'RSA',
            n: Buffer.from(RSA_MODULUS_HEX, 'hex').toString('base64url'),
            e: Buffer.from([1, 0, 1]).toString('base64url')
        },
        format: 'jwk'
    });
    const wrapped = crypto.publicEncrypt(
        { key: publicKey, padding: crypto.constants.RSA_PKCS1_PADDING },
        aesKey
    );

    return `${wrapped.toString('base64')}.${iv.toString('base64')}.${sealed.toString('base64')}`;
}

function makeCloudflareId() {
    let prefix = '';
    for (let index = 0; index < 15; index += 1) {
        prefix += CF_ALPHABET[Math.floor(Math.random() * CF_ALPHABET.length)];
    }
    return prefix + DEVICE_ID;
}

async function getApiBase() {
    if (apiBaseCache) return apiBaseCache;
    if (process.env.CIMACLOUD_API_BASE) {
        apiBaseCache = String(process.env.CIMACLOUD_API_BASE).replace(/\/+$/, '');
        return apiBaseCache;
    }
    try {
        const config = await fetchJson(CONFIG_URL, {
            timeoutMs: 15000,
            headers: { 'User-Agent': UA_OKHTTP }
        });
        const first = (config && Array.isArray(config.data) && config.data[0]) || {};
        const base = String(first.cloudday || '').trim().replace(/\/+$/, '');
        apiBaseCache = /^https?:/.test(base) ? base : FALLBACK_API_BASE;
    } catch (error) {
        log('config lookup failed, using fallback API', error.message);
        apiBaseCache = FALLBACK_API_BASE;
    }
    return apiBaseCache;
}

async function apiGetRaw(path, headers = {}) {
    const base = await getApiBase();
    return fetchText(`${base}${API_PATH}/${path}`, {
        timeoutMs: 20000,
        maxBytes: 8 * 1024 * 1024,
        headers: { 'User-Agent': UA_OKHTTP, ...headers }
    });
}

async function apiGet(path, headers = {}) {
    try {
        return JSON.parse(await apiGetRaw(path, headers));
    } catch (_) {
        return null;
    }
}

async function apiPostForm(path, form) {
    const body = Object.keys(form)
        .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(form[key])}`)
        .join('&');
    const base = await getApiBase();
    const text = await fetchText(`${base}${API_PATH}/${path}`, {
        method: 'POST',
        timeoutMs: 20000,
        maxBytes: 8 * 1024 * 1024,
        headers: {
            'User-Agent': UA_OKHTTP,
            'Content-Type': 'application/x-www-form-urlencoded'
        },
        body
    });
    try {
        return JSON.parse(text);
    } catch (_) {
        return null;
    }
}

async function tmdbTitles(tmdbId, mediaType) {
    const type = mediaType === 'tv' ? 'tv' : 'movie';
    const data = await fetchJson(
        `${TMDB_API}/${type}/${encodeURIComponent(tmdbId)}?api_key=${TMDB_API_KEY}&append_to_response=alternative_titles,translations`,
        { timeoutMs: 15000 }
    );
    const main = data.name || data.title || '';
    const alternatives = ((data.alternative_titles || {}).results || []).map((entry) => entry.title);
    const translations = ((data.translations || {}).translations || []).map(
        (entry) => (entry.data || {}).title || (entry.data || {}).name || ''
    );
    return {
        titles: [...new Set([main, ...alternatives, ...translations].map((value) => String(value || '').trim()).filter(Boolean))],
        year: String(data.first_air_date || data.release_date || '').split('-')[0] || null
    };
}

const normalize = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, '');
const numberFrom = (value) => parseInt((String(value || '').match(/\d+/) || ['0'])[0], 10);
const pad2 = (value) => (value < 10 ? '0' : '') + value;
const hostOf = (url) => {
    const match = String(url).match(/^https?:\/\/([^/:?#]+)/i);
    return match ? match[1].toLowerCase() : null;
};
const isDirect = (url) => /\.(mp4|m3u8|mpd)$/.test(String(url).split('?')[0].toLowerCase());

function itemYear(item) {
    return parseInt(item.year, 10) || parseInt(String(item.release_date || '').slice(0, 4), 10) || null;
}

function yearOk(item, year) {
    const value = itemYear(item);
    return !year || !value || value <= 1900 || Math.abs(value - year) <= 1;
}

function typeOk(item, isMovie) {
    return Boolean(item && (isMovie ? ['movie'] : ['serie', 'series']).includes(String(item.type || '').toLowerCase()));
}

async function findItem(titles, year, isMovie) {
    const pool = [];
    const seen = new Set();

    for (const title of titles.slice(0, 8)) {
        const result = await apiPostForm('search', {
            title: String(title),
            type: '0',
            sort: '1',
            page: '1'
        });
        for (const item of result && Array.isArray(result.results) ? result.results : []) {
            const id = item && String(item.id);
            if (!id || seen.has(id)) continue;
            seen.add(id);
            if (typeOk(item, isMovie)) pool.push(item);
        }
        const query = normalize(title);
        if (query.length >= 3) {
            const strong = pool.find((item) => normalize(item.name) === query && yearOk(item, year));
            if (strong) return strong;
        }
    }

    const candidates = pool.filter((item) => yearOk(item, year));
    const titlesNormalized = titles.map(normalize).filter((title) => title.length >= 3);

    for (const query of titlesNormalized) {
        const hit = candidates.find((item) => normalize(item.name) === query);
        if (hit) return hit;
    }
    for (const query of titlesNormalized) {
        if (query.length < 4) continue;
        const hit = candidates.find((item) => {
            const name = normalize(item.name);
            return name.length >= 4 && (name.includes(query) || query.includes(name));
        });
        if (hit) return hit;
    }
    return null;
}

function serverLabel(url) {
    const host = hostOf(url);
    if (!host) return 'سيرفر';
    return `سيرفر ${host.replace(/^www\./, '').replace(/^s1\./, '').split('.')[0]}`;
}

function mkStream(label, url, streamTitle, headers, quality) {
    return {
        name: `CimaCloud - ${label}`,
        title: streamTitle,
        url,
        quality: normalizeQualityLabel(quality),
        size: 'Unknown',
        headers,
        provider: 'cimaCloud'
    };
}

function gphotosUrl(link) {
    const host = hostOf(link);
    if (!host) return null;
    if (host.includes('photos.google.com')) return link;
    if (!link.includes('googlefinal.php')) return null;
    const match = link.match(/[?&]url=(https?[^&]+)/);
    if (!match) return null;
    try {
        const inner = decodeURIComponent(match[1]);
        return hostOf(inner)?.includes('photos.google.com') ? inner : null;
    } catch (_) {
        return null;
    }
}

async function resolveGooglePhotos(shareUrl, streamTitle, out) {
    let page;
    try {
        page = await fetchText(shareUrl, {
            timeoutMs: 15000,
            headers: {
                'User-Agent': UA_MOBILE,
                'Accept-Language': 'ar,en;q=0.9',
                Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
            }
        });
    } catch (_) {
        return false;
    }

    const headers = {
        Origin: 'https://photos.google.com',
        Referer: 'https://photos.google.com',
        'User-Agent': UA_CHROME
    };
    let found = false;
    const download = page.match(/(https?:\/\/video-downloads[^"\\\s]+)/);
    if (download) {
        out.push(mkStream('سيرفر Google (تنزيل)', download[1], streamTitle, headers));
        found = true;
    }
    const mpd = page.match(/data-url=\\?"([^"\\]+)/);
    if (mpd) {
        out.push(mkStream('سيرفر Google Photos', mpd[1] + '=mm,dash-vm-vf,dr.sdr,sdrCodec.vp9.h264?alr=true&mpd_version=5&pacing=0', streamTitle, headers));
        found = true;
    }
    return found;
}

async function resolveWorkers(url, streamTitle, out) {
    let text;
    try {
        text = await fetchText(url, { timeoutMs: 15000, headers: { 'User-Agent': UA_CHROME } });
    } catch (_) {
        return false;
    }

    const urls = new Set();
    try {
        const walk = (value) => {
            if (typeof value === 'string') {
                if (/^http/.test(value)) urls.add(value);
            } else if (Array.isArray(value)) {
                value.forEach(walk);
            } else if (value && typeof value === 'object') {
                Object.keys(value).forEach((key) => walk(value[key]));
            }
        };
        walk(JSON.parse(text));
    } catch (_) {
        // Fall through to the URL regex.
    }
    const matches = text.match(/https?:\/\/[^\s"'\\]+/g) || [];
    for (const value of matches) urls.add(value.trim());

    let found = false;
    for (const value of urls) {
        const clean = value.split('?')[0].toLowerCase();
        if ((hostOf(value) || '').includes('photos.google.com')) {
            if (await resolveGooglePhotos(value, streamTitle, out)) found = true;
        } else if (clean.endsWith('.mp4') || clean.endsWith('.m3u8')) {
            out.push(mkStream('سيرفر Worker', value, streamTitle, { 'User-Agent': UA_CHROME }));
            found = true;
        }
    }
    return found;
}

async function resolveViaExtractorPhp(link, streamTitle, out) {
    let result;
    try {
        result = await fetchJson(EXTRACTOR_URL + encodeURIComponent(link), {
            timeoutMs: 15000,
            headers: { 'User-Agent': UA_OKHTTP }
        });
    } catch (_) {
        return false;
    }

    const servers = result && Array.isArray(result.servers) ? result.servers : null;
    if (!servers) return false;

    let found = false;
    for (const server of servers) {
        if (!server || typeof server.url !== 'string' || !/^http/.test(server.url)) continue;
        const label = String(server.name || '').trim() || 'سيرفر';
        const headers = { 'User-Agent': UA_CHROME };
        if (server.origin) headers.Origin = server.origin;
        if (server.referer) headers.Referer = server.referer;
        const qualityMatch = label.match(/(\d{3,4})p/);
        out.push(mkStream(label, server.url, streamTitle, headers, qualityMatch ? qualityMatch[0] : 'Auto'));
        found = true;
    }
    return found;
}

function deobfuscate(payload, base, count, words) {
    const chars = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const toBase = (value) => {
        if (value === 0) return '0';
        let output = '';
        while (value > 0) {
            output = chars[value % base] + output;
            value = Math.floor(value / base);
        }
        return output;
    };
    const map = {};
    for (let index = 0; index < count; index += 1) {
        if (words[index]) map[toBase(index)] = words[index];
    }
    return payload.replace(/\b\w+\b/g, (value) => (map[value] !== undefined ? map[value] : value));
}

function unpackPackedJs(page) {
    const evalMatch = page.match(/eval\s*\(\s*function\s*\([\s\S]*?\)\s*\{[\s\S]*?\}\s*\(([\s\S]*)\)\s*\)/);
    if (!evalMatch) return null;
    const params = evalMatch[1].match(
        /['"]([\s\S]*?)['"]\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*['"]([\s\S]*?)['"]\.split\s*\(['"]\|['"]\)/
    );
    if (!params) return null;
    return deobfuscate(params[1], parseInt(params[2], 10), parseInt(params[3], 10), params[4].split('|'));
}

async function resolveJwEmbed(embedUrl, label, streamTitle, out) {
    const host = hostOf(embedUrl);
    const headers = { 'User-Agent': UA_CHROME, Referer: embedUrl };
    if (host) headers.Origin = `https://${host}`;

    let page;
    try {
        page = await fetchText(embedUrl, { timeoutMs: 15000, headers });
    } catch (_) {
        return false;
    }

    let stream = (page.match(/sources\s*:\s*\[\s*\{\s*file\s*:\s*["']([^"']+)["']/) || [])[1];
    if (!stream) {
        const unpacked = unpackPackedJs(page);
        if (unpacked) stream = (unpacked.match(/["']?file["']?\s*:\s*["']([^"']+)["']/) || [])[1];
        if (!stream) stream = (page.match(/["']?file["']?\s*:\s*["']([^"']+)["']/) || [])[1];
    }

    const url = stream ? stream.replace(/\\\//g, '/') : null;
    if (!url || !/^http/.test(url) || !isDirect(url)) return false;

    out.push(mkStream(label, url, streamTitle, { 'User-Agent': UA_CHROME, Referer: embedUrl }));
    return true;
}

async function resolveServer(link, streamTitle, out) {
    const host = hostOf(link) || '';
    const label = serverLabel(link);

    if (isDirect(link)) {
        out.push(mkStream(label, link, streamTitle, { 'User-Agent': UA_CHROME }));
        return;
    }

    const photos = gphotosUrl(link);
    if (photos) {
        await resolveGooglePhotos(photos, streamTitle, out);
        return;
    }

    if (host.endsWith('developer-pro.workers.dev')) {
        await resolveWorkers(link, streamTitle, out);
        return;
    }

    if (EXTRACTOR_DOMAINS.some((domain) => host.includes(domain))) {
        if (await resolveViaExtractorPhp(link, streamTitle, out)) return;
    }

    await resolveJwEmbed(link, label, streamTitle, out);
}

async function fetchServerLinks(path) {
    const raw = (await apiGetRaw(path, {
        firebase_id: makeFirebaseId(),
        'cloudflare-id': makeCloudflareId()
    })).trim();

    const decrypted = decryptServers(raw);
    if (decrypted) return decrypted;

    try {
        const parsed = JSON.parse(raw);
        if (parsed.status === true && Array.isArray(parsed.servers)) {
            return parsed.servers.map((server) => server && server.link).filter((url) => typeof url === 'string' && /^http/.test(url));
        }
    } catch (_) {
        // Not a plaintext response.
    }
    return null;
}

async function playable(stream) {
    try {
        assertHttpUrl(stream.url);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
            const response = await fetch(stream.url, {
                headers: { ...(stream.headers || {}), Range: 'bytes=0-511' },
                signal: controller.signal
            });
            if (response.status !== 200 && response.status !== 206) return false;
            const bytes = Buffer.from(await response.arrayBuffer()).subarray(0, 512);
            if (bytes.length < 8) return false;
            const text = bytes.subarray(0, 16).toString('utf8').trimStart();
            return (
                text.startsWith('#EXTM3U') ||
                (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) ||
                (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) ||
                bytes[0] === 0x47
            );
        } finally {
            clearTimeout(timer);
        }
    } catch (_) {
        return false;
    }
}

function proxiedStream(stream) {
    const headers = { ...(stream.headers || {}) };
    const referer = headers.Referer || headers.referer || headers.Origin || headers.origin || null;
    const isHls = /\.m3u8(?:$|\?)/i.test(stream.url);

    if (isHls) {
        const origin = getRequestOrigin();
        if (origin) {
            return {
                ...stream,
                url: hlsProxy.buildProxyUrl(origin, 'cimacloud', stream.url, 'm3u8', referer ? { referer } : {}),
                headers: undefined,
                behaviorHints: { notWebReady: true }
            };
        }
    }

    return {
        ...stream,
        behaviorHints: {
            notWebReady: true,
            ...(Object.keys(headers).length > 0 ? { proxyHeaders: { request: headers } } : {})
        }
    };
}

async function getCimaCloudStreams(tmdbId, mediaType = 'movie', seasonNum = null, episodeNum = null) {
    const isMovie = mediaType === 'movie';

    const parts = String(tmdbId || '').split(':');
    if (parts.length >= 3) {
        if (seasonNum == null && /^\d+$/.test(parts[1])) seasonNum = parseInt(parts[1], 10);
        if (episodeNum == null && /^\d+$/.test(parts[2])) episodeNum = parseInt(parts[2], 10);
        tmdbId = parts[0];
    }

    const season = seasonNum || 1;
    const episode = episodeNum || 1;

    log(`tmdb=${tmdbId} type=${mediaType}${isMovie ? '' : ` S${seasonNum || 1}E${episodeNum || 1}`}`);

    try {
        const target = await tmdbTitles(tmdbId, mediaType);
        if (!target.titles.length) return [];

        const title = target.titles[0];
        const item = await findItem(target.titles, parseInt(target.year || '0', 10) || null, isMovie);
        if (!item) {
            log('not found on CimaCloud');
            return [];
        }
        log(`matched: "${item.name}" (id=${item.id})`);

        let serversPath;
        if (isMovie) {
            serversPath = `movie/${item.id}/servers`;
        } else {
            const episodes = await apiGet(`series/${item.id}/episodes`);
            const seasons = (episodes && episodes.seasons) || [];
            let selectedSeason = seasons.find((entry) => String(entry.season_number) === String(season));
            if (!selectedSeason && seasons.length === 1) selectedSeason = seasons[0];
            const list = selectedSeason && Array.isArray(selectedSeason.episodes) ? selectedSeason.episodes : [];
            const selectedEpisode = list.find((entry) => numberFrom(entry.title) === episode) || list[episode - 1];
            if (!selectedEpisode || !selectedEpisode.id) {
                log(`S${season}E${episode} not found`);
                return [];
            }
            serversPath = `episode/${selectedEpisode.id}/servers`;
        }

        const links = await fetchServerLinks(serversPath);
        if (!links || !links.length) {
            log('no servers');
            return [];
        }
        log(`servers: ${links.length}`);

        const streamTitle = isMovie
            ? `${title}${target.year ? ` (${target.year})` : ''}`
            : `${title} S${pad2(season)}E${pad2(episode)}`;

        const resolved = [];
        await Promise.all(links.map((link) => resolveServer(link, streamTitle, resolved).catch(() => false)));

        const seen = new Set();
        const unique = [];
        for (const stream of resolved) {
            if (!stream.url || seen.has(stream.url)) continue;
            seen.add(stream.url);
            unique.push(stream);
        }

        const playability = await Promise.all(unique.map(playable));
        const playableStreams = unique.filter((_, index) => playability[index]);
        log(`streams: ${playableStreams.length} of ${unique.length} play`);

        return playableStreams.map((stream) => {
            const proxied = proxiedStream(stream);
            return {
                ...proxied,
                provider: 'CimaCloud'
            };
        });
    } catch (error) {
        log(`error: ${error.message}`);
        return [];
    }
}

module.exports = {
    getCimaCloudStreams,
    _decryptServers: decryptServers,
    _findItem: findItem,
    _isDirect: isDirect,
    _normalize: normalize,
    _proxiedStream: proxiedStream
};
