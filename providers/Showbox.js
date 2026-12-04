require('dotenv').config();
const axios = require('axios');
const cheerio = require('cheerio');
const fs = require('fs');
const path = require('path');
const stringSimilarity = require('string-similarity');

// TMDB API Configuration (for convertImdbToTmdb helper)
const TMDB_API_KEY = process.env.TMDB_API_KEY || '439c478a771f35c05022f9feabcca01c';
const TMDB_BASE_URL = 'https://api.themoviedb.org/3';

const SHOWBOX_ORIGIN = 'https://www.showbox.media';
const FEBBOX_ORIGIN = 'https://www.febbox.com';
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36';
const REQUEST_TIMEOUT_MS = 20000;
const MAX_RECURSION_DEPTH = 4;
const REQUEST_SPACING_MS = 150;
const MIN_MATCH_SCORE = 0.72;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Parse quality from label string.
 */
const parseQualityFromLabel = (label) => {
    if (!label) return 'ORG';

    const labelLower = String(label).toLowerCase();

    if (labelLower.includes('2160p') || labelLower.includes('2160') ||
        labelLower.includes('4k') || labelLower.includes('uhd')) {
        return '2160p';
    }
    if (labelLower.includes('1080p') || labelLower.includes('1080')) return '1080p';
    if (labelLower.includes('720p') || labelLower.includes('720')) return '720p';
    if (labelLower.includes('480p') || labelLower.includes('480')) return '480p';
    if (labelLower.includes('360p') || labelLower.includes('360')) return '360p';
    if (labelLower.includes('hd')) return '720p';
    if (labelLower.includes('sd')) return '480p';

    return 'ORG';
};

/**
 * Extract codec details from filename/text.
 */
const extractCodecDetails = (text) => {
    if (!text || typeof text !== 'string') return [];
    const details = new Set();
    const lowerText = text.toLowerCase();

    if (lowerText.includes('dolby vision') || lowerText.includes('dovi') || lowerText.includes('.dv.')) details.add('DV');
    if (lowerText.includes('hdr10+') || lowerText.includes('hdr10plus')) details.add('HDR10+');
    else if (lowerText.includes('hdr')) details.add('HDR');
    if (lowerText.includes('sdr')) details.add('SDR');

    if (lowerText.includes('av1')) details.add('AV1');
    else if (lowerText.includes('h265') || lowerText.includes('x265') || lowerText.includes('hevc')) details.add('H.265');
    else if (lowerText.includes('h264') || lowerText.includes('x264') || lowerText.includes('avc')) details.add('H.264');

    if (lowerText.includes('atmos')) details.add('Atmos');
    if (lowerText.includes('truehd') || lowerText.includes('true-hd')) details.add('TrueHD');
    if (lowerText.includes('dts-hd ma') || lowerText.includes('dtshdma') || lowerText.includes('dts-hdhr')) details.add('DTS-HD MA');
    else if (lowerText.includes('dts-hd')) details.add('DTS-HD');
    else if (lowerText.includes('dts')) details.add('DTS');

    if (lowerText.includes('eac3') || lowerText.includes('e-ac-3') || lowerText.includes('dd+') || lowerText.includes('ddplus')) details.add('EAC3');
    else if (lowerText.includes('ac3') || (lowerText.includes('dd') && !lowerText.includes('dd+') && !lowerText.includes('ddp'))) details.add('AC3');

    if (lowerText.includes('aac')) details.add('AAC');
    if (lowerText.includes('opus')) details.add('Opus');
    if (lowerText.includes('mp3')) details.add('MP3');

    if (lowerText.includes('10bit') || lowerText.includes('10-bit')) details.add('10-bit');
    else if (lowerText.includes('8bit') || lowerText.includes('8-bit')) details.add('8-bit');

    return Array.from(details);
};

/**
 * Parse size string to bytes.
 */
const parseSizeToBytes = (sizeString) => {
    if (!sizeString || typeof sizeString !== 'string') return Number.MAX_SAFE_INTEGER;

    const sizeLower = sizeString.toLowerCase();
    if (sizeLower.includes('unknown') || sizeLower.includes('n/a')) {
        return Number.MAX_SAFE_INTEGER;
    }

    const units = {
        gb: 1024 * 1024 * 1024,
        mb: 1024 * 1024,
        kb: 1024,
        b: 1
    };

    const match = sizeString.match(/([\d.]+)\s*(gb|mb|kb|b)/i);
    if (match && match[1] && match[2]) {
        const value = parseFloat(match[1]);
        const unit = match[2].toLowerCase();
        if (!isNaN(value) && units[unit]) {
            return Math.floor(value * units[unit]);
        }
    }
    return Number.MAX_SAFE_INTEGER;
};

/**
 * Sort streams by quality and size.
 */
const sortStreamsByQuality = (streams) => {
    const qualityOrder = {
        ORG: 1,
        '2160p': 2,
        '1080p': 3,
        '720p': 4,
        '480p': 5,
        '360p': 6
    };

    const providerSortKeys = {
        ShowBox: 1,
        'Xprime.tv': 2,
        HollyMovieHD: 3,
        'Soaper TV': 4,
        default: 99
    };

    return [...streams].sort((a, b) => {
        const qualityA = a.quality || 'ORG';
        const qualityB = b.quality || 'ORG';
        const orderA = qualityOrder[qualityA] || 10;
        const orderB = qualityOrder[qualityB] || 10;

        if (orderA !== orderB) return orderA - orderB;

        const sizeAInBytes = parseSizeToBytes(a.size);
        const sizeBInBytes = parseSizeToBytes(b.size);
        if (sizeAInBytes !== sizeBInBytes) return sizeBInBytes - sizeAInBytes;

        const providerA = a.provider || 'default';
        const providerB = b.provider || 'default';
        return (providerSortKeys[providerA] || providerSortKeys.default) -
            (providerSortKeys[providerB] || providerSortKeys.default);
    });
};

/**
 * Convert IMDb ID to TMDB ID (used by addon.js).
 */
const convertImdbToTmdb = async (imdbId, regionPreference = null, expectedType = null) => {
    if (!imdbId || !imdbId.startsWith('tt')) {
        return null;
    }

    try {
        const response = await axios.get(
            `${TMDB_BASE_URL}/find/${imdbId}?api_key=${TMDB_API_KEY}&external_source=imdb_id`,
            { timeout: 10000 }
        );
        const findResults = response.data || {};

        const pick = (result, type) => ({
            tmdbId: String(result.id),
            tmdbType: type,
            title: type === 'tv'
                ? result.name || result.original_name
                : result.title || result.original_title
        });

        if (expectedType === 'tv' || expectedType === 'series') {
            if (findResults.tv_results && findResults.tv_results.length > 0) {
                return pick(findResults.tv_results[0], 'tv');
            }
            if (findResults.movie_results && findResults.movie_results.length > 0) {
                return pick(findResults.movie_results[0], 'movie');
            }
        } else if (expectedType === 'movie') {
            if (findResults.movie_results && findResults.movie_results.length > 0) {
                return pick(findResults.movie_results[0], 'movie');
            }
            if (findResults.tv_results && findResults.tv_results.length > 0) {
                return pick(findResults.tv_results[0], 'tv');
            }
        } else {
            if (findResults.movie_results && findResults.movie_results.length > 0) {
                return pick(findResults.movie_results[0], 'movie');
            }
            if (findResults.tv_results && findResults.tv_results.length > 0) {
                return pick(findResults.tv_results[0], 'tv');
            }
        }
    } catch (error) {
        console.log(`[ShowBox] TMDB lookup failed: ${error.message}`);
    }

    return null;
};

// ---------------------------------------------------------------------------
// Cookie handling
// ---------------------------------------------------------------------------

function normalizeCookie(value) {
    let cookie = String(value || '').trim();
    if (cookie.toLowerCase().startsWith('ui=')) cookie = cookie.slice(3);
    return cookie.trim();
}

function loadCookiesFromFile() {
    try {
        const file = path.join(__dirname, '..', 'cookies.txt');
        if (!fs.existsSync(file)) return [];
        return fs.readFileSync(file, 'utf8')
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter((line) => line && !line.startsWith('#'));
    } catch (error) {
        console.log(`[ShowBox] Could not read cookies.txt: ${error.message}`);
        return [];
    }
}

function collectCookies(passedCookies) {
    const raw = [];

    const append = (value) => {
        if (Array.isArray(value)) value.forEach(append);
        else if (value) raw.push(value);
    };

    append(passedCookies);
    append(process.env.FEBBOX_UI_COOKIE);
    append(process.env.FEBBOX_UI_COOKIES ? process.env.FEBBOX_UI_COOKIES.split(/[\n,;]+/) : null);
    append(loadCookiesFromFile());

    return [...new Set(raw.map(normalizeCookie).filter(Boolean))];
}

function febboxHeaders(cookie, shareKey = null) {
    return {
        'User-Agent': USER_AGENT,
        'X-Requested-With': 'XMLHttpRequest',
        Accept: 'application/json, text/javascript, */*; q=0.01',
        Cookie: `ui=${normalizeCookie(cookie)}`,
        ...(shareKey ? { Referer: `${FEBBOX_ORIGIN}/share/${shareKey}` } : {})
    };
}

async function getCookieQuota(cookie) {
    try {
        const response = await axios.get(`${FEBBOX_ORIGIN}/console/user_cards`, {
            headers: febboxHeaders(cookie),
            timeout: 12000,
            validateStatus: () => true
        });
        const data = response.data;
        const flow = data && data.data && data.data.flow;
        if (!data || data.code !== 1 || !flow) return null;

        const limitMB = Number(flow.traffic_limit_mb) || 0;
        const usageMB = Number(flow.traffic_usage_mb) || 0;
        return {
            cookie,
            remainingMB: limitMB - usageMB,
            limitMB,
            usageMB,
            isVip: Boolean(flow.is_vip)
        };
    } catch (error) {
        return null;
    }
}

function hasCookieConfigured() {
    if (normalizeCookie(process.env.FEBBOX_UI_COOKIE)) return true;
    if (normalizeCookie(process.env.FEBBOX_UI_COOKIES)) return true;
    return loadCookiesFromFile().length > 0;
}

async function selectBestCookie(cookies) {
    const candidates = collectCookies(cookies);
    if (candidates.length === 0) {
        console.log('[ShowBox] No FebBox cookie configured. Add a ui token to cookies.txt or install with ?cookie=...');
        return null;
    }

    const checks = await Promise.all(candidates.map(getCookieQuota));
    const valid = checks.filter(Boolean);
    if (valid.length === 0) {
        console.log(`[ShowBox] ${candidates.length} FebBox cookie(s) found, but all are expired or unauthorized.`);
        return null;
    }

    valid.sort((a, b) => b.remainingMB - a.remainingMB);
    console.log(`[ShowBox] Using FebBox cookie with ${valid[0].remainingMB} MB remaining.`);
    return valid[0];
}

// ---------------------------------------------------------------------------
// ShowBox catalog discovery
// ---------------------------------------------------------------------------

function normalizeTitle(value) {
    return String(value || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

function parseSearchResults(html) {
    const $ = cheerio.load(html);
    const results = [];
    const seen = new Map();

    $('a[href^="/movie/"], a[href^="/tv/"]').each((index, element) => {
        const href = ($(element).attr('href') || '').split('?')[0].replace(/\/+$/, '');
        const match = href.match(/^\/(movie|tv)\/(?:m|t)-(.+?)-(\d{4})$/);
        if (!match) return;

        const [, kind, slug, year] = match;
        const text = $(element).text().replace(/\s+/g, ' ').trim();
        const existing = seen.get(href);

        if (existing) {
            if (!existing.title && text) existing.title = text;
            return;
        }

        const result = {
            title: text,
            year: Number(year) || null,
            tmdbType: kind === 'tv' ? 'tv' : 'movie',
            path: href,
            slug
        };
        seen.set(href, result);
        results.push(result);
    });

    return results.map(({ slug, ...result }) => ({
        ...result,
        title: result.title || slug.replace(/-/g, ' ')
    }));
}

function scoreMatch(candidate, target) {
    const targetTitle = normalizeTitle(target.title);
    const candidateTitle = normalizeTitle(candidate.title);
    if (!targetTitle || !candidateTitle) return 0;

    let score = stringSimilarity.compareTwoStrings(targetTitle, candidateTitle);

    if (target.year && candidate.year) {
        const diff = Math.abs(Number(candidate.year) - Number(target.year));
        if (diff === 0) score += 0.15;
        else if (diff === 1) score -= 0.05;
        else score -= 0.35;
    }

    return score;
}

function pickBestMatch(results, target) {
    const wantType = target.tmdbType === 'tv' ? 'tv' : 'movie';
    const ranked = results
        .filter((result) => result.tmdbType === wantType)
        .map((candidate) => ({ candidate, score: scoreMatch(candidate, target) }))
        .filter((entry) => entry.score >= MIN_MATCH_SCORE)
        .sort((a, b) => b.score - a.score);

    return ranked.length > 0 ? ranked[0].candidate : null;
}

async function searchShowBox(title) {
    try {
        const response = await axios.get(`${SHOWBOX_ORIGIN}/search`, {
            params: { keyword: title },
            headers: { 'User-Agent': USER_AGENT },
            timeout: REQUEST_TIMEOUT_MS,
            validateStatus: () => true
        });

        if (response.status !== 200 || typeof response.data !== 'string') return [];
        return parseSearchResults(response.data);
    } catch (error) {
        console.log(`[ShowBox] Search failed for "${title}": ${error.message}`);
        return [];
    }
}

function extractShareLinkParams(html) {
    const match = String(html || '').match(
        /url:\s*['"]\/index\/share_link['"][\s\S]{0,200}?data:\s*\{\s*['"]id['"]:\s*(\d+)\s*,\s*['"]type['"]:\s*(\d)\s*\}/
    );
    if (!match) return null;
    return { id: match[1], type: Number(match[2]) };
}

async function getFebBoxShareKey(pathname) {
    try {
        const detail = await axios.get(`${SHOWBOX_ORIGIN}${pathname}`, {
            headers: { 'User-Agent': USER_AGENT },
            timeout: REQUEST_TIMEOUT_MS,
            validateStatus: () => true
        });
        if (detail.status !== 200 || typeof detail.data !== 'string') return null;

        const params = extractShareLinkParams(detail.data);
        if (!params) return null;

        const share = await axios.get(`${SHOWBOX_ORIGIN}/index/share_link`, {
            params: { id: params.id, type: params.type },
            headers: { 'User-Agent': USER_AGENT, 'X-Requested-With': 'XMLHttpRequest' },
            timeout: REQUEST_TIMEOUT_MS,
            validateStatus: () => true
        });

        const data = share.data;
        if (!data || data.code !== 1) return null;
        const link = data.data && data.data.link;
        if (!link || typeof link !== 'string') return null;

        return link.split('/').filter(Boolean).pop() || null;
    } catch (error) {
        console.log(`[ShowBox] Share lookup failed: ${error.message}`);
        return null;
    }
}

// ---------------------------------------------------------------------------
// FebBox resolver
// ---------------------------------------------------------------------------

function isLikelyVideo(name) {
    return /\.(mp4|mkv|avi|mov|webm|m3u8|ts)$/i.test(String(name || ''));
}

function matchesEpisode(filename, season, episode) {
    if (!filename || season == null || episode == null) return false;
    const s = String(season).padStart(2, '0');
    const e = String(episode).padStart(2, '0');

    const patterns = [
        new RegExp(`s${s}[\\s._-]*e${e}`, 'i'),
        new RegExp(`season\\s*0?${Number(season)}[\\s._-]*episode\\s*0?${Number(episode)}`, 'i'),
        new RegExp(`\\b${Number(season)}x${e}\\b`, 'i')
    ];

    return patterns.some((pattern) => pattern.test(filename));
}

async function listShareFiles(shareKey, parentId, cookie) {
    const response = await axios.get(`${FEBBOX_ORIGIN}/file/file_share_list`, {
        params: { share_key: shareKey, pwd: '', parent_id: parentId, is_html: 0 },
        headers: febboxHeaders(cookie, shareKey),
        timeout: REQUEST_TIMEOUT_MS,
        validateStatus: () => true
    });

    const data = response.data;
    if (!data || data.code !== 1) {
        if (data && data.login_required) {
            throw new Error('FebBox login required');
        }
        throw new Error(data && data.msg ? data.msg : 'FebBox file list failed');
    }

    return data.data && Array.isArray(data.data.file_list) ? data.data.file_list : [];
}

async function listAllFiles(shareKey, parentId, cookie, depth = 0) {
    if (depth > MAX_RECURSION_DEPTH) return [];

    const entries = await listShareFiles(shareKey, parentId, cookie);
    let files = [];

    for (const entry of entries) {
        const isDir = Boolean(entry.is_dir) || entry.type === 'folder';
        if (isDir) {
            await sleep(REQUEST_SPACING_MS);
            files = files.concat(await listAllFiles(shareKey, entry.fid, cookie, depth + 1));
        } else {
            files.push({
                fid: String(entry.fid),
                name: entry.file_name || entry.name || '',
                size: entry.file_size || entry.size || '',
                isDir: false
            });
        }
    }

    return files;
}

async function findSeasonFolder(shareKey, season, cookie) {
    const entries = await listShareFiles(shareKey, 0, cookie);
    return entries.find((entry) => {
        if (!entry.is_dir) return false;
        const match = String(entry.file_name || '').match(/season[^0-9]{0,3}0*(\d+)\b/i);
        return match && Number(match[1]) === Number(season);
    }) || null;
}

function parseQualityListHtml(html) {
    if (!html || typeof html !== 'string') return [];
    const $ = cheerio.load(html);
    const links = [];

    $('.file_quality').each((index, element) => {
        const rawUrl = $(element).attr('data-url');
        if (!rawUrl) return;

        let url = rawUrl;
        try {
            url = new URL(rawUrl, FEBBOX_ORIGIN).href;
        } catch (_) {
            return;
        }

        links.push({
            url,
            quality: parseQualityFromLabel($(element).attr('data-quality') || $(element).find('.name').text()),
            name: $(element).find('.name').text().trim(),
            size: $(element).find('.size').text().trim()
        });
    });

    return links;
}

async function getQualityLinks(shareKey, fid, cookie) {
    const response = await axios.get(`${FEBBOX_ORIGIN}/console/video_quality_list`, {
        params: { fid },
        headers: febboxHeaders(cookie, shareKey),
        timeout: REQUEST_TIMEOUT_MS,
        validateStatus: () => true
    });

    const data = response.data;
    if (!data || data.code !== 1 || typeof data.html !== 'string') {
        if (data && data.login_required) {
            throw new Error('FebBox login required');
        }
        throw new Error(data && data.msg ? data.msg : 'FebBox quality list failed');
    }

    return parseQualityListHtml(data.html);
}

function isAllowedFebBoxHost(hostname) {
    const host = String(hostname || '').toLowerCase();
    return host === 'febbox.com' || host.endsWith('.febbox.com') ||
        host === 'shegu.net' || host.endsWith('.shegu.net');
}

function hasVideoExtension(url) {
    try {
        return /\.(mp4|m4v|webm|mkv)(?:$|\?)/i.test(new URL(url).pathname);
    } catch (_) {
        return false;
    }
}

function looksLikeVideoContentType(contentType) {
    const type = String(contentType || '').toLowerCase();
    return type.startsWith('video/') || type === 'application/octet-stream';
}

async function validateDirectUrl(url) {
    let parsed;
    try {
        parsed = new URL(url);
    } catch (_) {
        return false;
    }

    if (parsed.protocol !== 'https:' || !isAllowedFebBoxHost(parsed.hostname) || !hasVideoExtension(url)) {
        return false;
    }

    const options = {
        timeout: 8000,
        maxRedirects: 5,
        validateStatus: () => true,
        headers: { 'User-Agent': USER_AGENT }
    };

    try {
        let response = await axios.head(url, options);
        if (response.status === 405 || response.status === 501 || response.status >= 400) {
            response = await axios.get(url, {
                ...options,
                headers: { ...options.headers, Range: 'bytes=0-1023' }
            });
        }

        if (response.status < 200 || response.status >= 400) return false;

        const finalUrl = response.request && response.request.res && response.request.res.responseUrl;
        if (finalUrl && !isAllowedFebBoxHost(new URL(finalUrl).hostname)) return false;

        return looksLikeVideoContentType(response.headers && response.headers['content-type']);
    } catch (_) {
        return false;
    }
}

async function resolveFileStreams(shareKey, file, cookie) {
    const links = await getQualityLinks(shareKey, file.fid, cookie);
    const direct = links.filter((link) => !/\.m3u8(?:\?|$)/i.test(link.url));
    const hls = links.filter((link) => /\.m3u8(?:\?|$)/i.test(link.url));

    const streams = [];
    for (const link of direct) {
        if (await validateDirectUrl(link.url)) {
            streams.push({
                name: `ShowBox - ${link.quality || parseQualityFromLabel(file.name)}`,
                title: `${file.name}${link.size || file.size ? `\n${link.size || file.size}` : ''}`,
                url: link.url,
                quality: link.quality || parseQualityFromLabel(file.name),
                size: link.size || file.size,
                codecs: extractCodecDetails(file.name),
                provider: 'ShowBox'
            });
        }
    }

    if (streams.length === 0) {
        for (const link of hls) {
            streams.push({
                name: `ShowBox - ${link.quality || parseQualityFromLabel(file.name)}`,
                title: `${file.name}${link.size || file.size ? `\n${link.size || file.size}` : ''}\nHLS`,
                url: link.url,
                quality: link.quality || parseQualityFromLabel(file.name),
                size: link.size || file.size,
                codecs: extractCodecDetails(file.name),
                provider: 'ShowBox'
            });
        }
    }

    return streams;
}

async function resolveShare(shareKey, tmdbType, seasonNum, episodeNum, cookie) {
    let files;

    if (tmdbType === 'tv' || tmdbType === 'series') {
        const seasonFolder = await findSeasonFolder(shareKey, seasonNum, cookie);
        files = seasonFolder
            ? await listAllFiles(shareKey, seasonFolder.fid, cookie, 1)
            : await listAllFiles(shareKey, 0, cookie);
        files = files.filter((file) => isLikelyVideo(file.name) && matchesEpisode(file.name, seasonNum, episodeNum));
    } else {
        files = await listAllFiles(shareKey, 0, cookie);
        files = files.filter((file) => isLikelyVideo(file.name));
    }

    if (files.length === 0) {
        console.log(`[ShowBox] No matching video files in FebBox share ${shareKey}`);
        return [];
    }

    files.sort((a, b) => parseSizeToBytes(b.size) - parseSizeToBytes(a.size));
    const candidates = tmdbType === 'tv' || tmdbType === 'series' ? files : files.slice(0, 4);

    const streams = [];
    for (const file of candidates) {
        try {
            streams.push(...await resolveFileStreams(shareKey, file, cookie));
        } catch (error) {
            console.log(`[ShowBox] Could not resolve ${file.name}: ${error.message}`);
        }
        await sleep(REQUEST_SPACING_MS);
    }

    return sortStreamsByQuality(streams);
}

// ---------------------------------------------------------------------------
// Main provider entry point
// ---------------------------------------------------------------------------

const getStreamsFromTmdbId = async (tmdbType, tmdbId, seasonNum = null, episodeNum = null, regionPreference = null, cookies = null, userScraperApiKey = null) => {
    const timerLabel = `getStreamsFromTmdbId_total_${tmdbType}_${tmdbId}` +
        (seasonNum ? `_s${seasonNum}` : '') + (episodeNum ? `_e${episodeNum}` : '');
    console.time(timerLabel);
    console.log(`[ShowBox] Getting streams for TMDB ${tmdbType}/${tmdbId}${seasonNum !== null ? `, Season ${seasonNum}` : ''}${episodeNum !== null ? `, Episode ${episodeNum}` : ''}`);

    try {
        if ((tmdbType === 'tv' || tmdbType === 'series') && (seasonNum === null || episodeNum === null)) {
            console.log('[ShowBox] TV show requires both season and episode numbers');
            return [];
        }

        const selectedCookie = await selectBestCookie(cookies);
        if (!selectedCookie) {
            console.log('[ShowBox] A FebBox ui cookie is required for playback. See docs/PROVIDERS.md.');
            return [];
        }

        const type = tmdbType === 'tv' || tmdbType === 'series' ? 'tv' : 'movie';
        const details = await axios.get(
            `${TMDB_BASE_URL}/${type}/${tmdbId}?api_key=${TMDB_API_KEY}&language=en-US`,
            { timeout: 10000 }
        );

        const title = type === 'tv' ? details.data.name : details.data.title;
        const originalTitle = type === 'tv' ? details.data.original_name : details.data.original_title;
        const releaseDate = type === 'tv' ? details.data.first_air_date : details.data.release_date;
        const year = Number(String(releaseDate || '').slice(0, 4)) || null;

        if (!title) {
            console.log(`[ShowBox] TMDB did not return a title for ${type}/${tmdbId}`);
            return [];
        }

        const searchTitles = [...new Set([title, originalTitle].filter(Boolean))];
        const candidates = [];

        for (const searchTitle of searchTitles) {
            const results = await searchShowBox(searchTitle);
            candidates.push(...results);
        }

        const uniqueCandidates = [...new Map(candidates.map((item) => [item.path, item])).values()];
        const best = pickBestMatch(uniqueCandidates, { title, year, tmdbType: type });

        if (!best) {
            console.log(`[ShowBox] No confident ShowBox match for "${title}" (${year})`);
            return [];
        }

        console.log(`[ShowBox] Best match: ${best.title} (${best.year || 'unknown'}) -> ${best.path}`);
        const shareKey = await getFebBoxShareKey(best.path);
        if (!shareKey) {
            console.log('[ShowBox] ShowBox did not return a FebBox share key');
            return [];
        }

        console.log(`[ShowBox] Resolving FebBox share ${shareKey}`);
        const streams = await resolveShare(shareKey, type, seasonNum, episodeNum, selectedCookie.cookie);
        console.log(`[ShowBox] Returning ${streams.length} streams`);
        return streams;
    } catch (error) {
        console.error(`[ShowBox] Error fetching streams: ${error.message}`);
        return [];
    } finally {
        console.timeEnd(timerLabel);
    }
};

module.exports = {
    getStreamsFromTmdbId,
    parseQualityFromLabel,
    convertImdbToTmdb,
    sortStreamsByQuality,
    _collectCookies: collectCookies,
    _extractShareLinkParams: extractShareLinkParams,
    _findSeasonFolder: findSeasonFolder,
    _getFebBoxShareKey: getFebBoxShareKey,
    _listAllFiles: listAllFiles,
    hasCookieConfigured,
    _listShareFiles: listShareFiles,
    _matchesEpisode: matchesEpisode,
    _parseQualityListHtml: parseQualityListHtml,
    _parseSearchResults: parseSearchResults,
    _pickBestMatch: pickBestMatch,
    _searchShowBox: searchShowBox,
    _validateDirectUrl: validateDirectUrl
};
