/**
 * ArabSeed (MySeed) — Arabic movies and series.
 *
 * The current ArabSeed mobile site is `m.myseed.tv`. Its public watch player is
 * blocked by the CDN, but each title exposes a free-download page whose
 * `d.arabseed.top` mirrors resolve to direct MP4 files. This provider resolves
 * those mirrors and serves the result through the signed media proxy so Stremio
 * gets an HTTPS `video/mp4` URL with byte-range support and a valid Referer.
 *
 * The free-download form's countdown is client-side only; the `download2`
 * endpoint returns the direct file link without a CAPTCHA. Third-party hosts
 * (Katfile, DDownload, Turbobit, Uptobox, etc.) are intentionally ignored.
 */

const cheerio = require('cheerio');

const { fetchJson, fetchText } = require('./shared/http');
const mediaProxy = require('../utils/mediaProxy');
const { getRequestOrigin } = require('../src/http/context');
const { assertHttpUrl } = require('../src/net/urlSafety');

const BASE_URL = (process.env.ARABSEED_BASE_URL || 'https://m.myseed.tv').replace(/\/+$/, '');
const DOWNLOAD_HOST = /(?:^|\.)arabseed\.top$/i;
const DOWNLOAD_REFERER = `${BASE_URL}/`;
const TMDB_API = 'https://api.themoviedb.org/3';
const TMDB_API_KEY = process.env.TMDB_API_KEY || '8265bd1679663a7ea12ac168da84d2e8';
const USER_AGENT =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36';
const PROXY_TTL_MS = 30 * 60 * 1000;
const MAX_STREAMS = 2;
const MAX_SERIES_PAGES = 3;

const ARABIC_SEASON_NUMBERS = {
    الاول: 1,
    الأول: 1,
    الثاني: 2,
    الثالث: 3,
    الرابع: 4,
    الخامس: 5,
    السادس: 6,
    السابع: 7,
    الثامن: 8,
    التاسع: 9,
    العاشر: 10,
    'الحادي عشر': 11,
    'الثاني عشر': 12,
    'الثالث عشر': 13,
    'الرابع عشر': 14,
    'الخامس عشر': 15
};

const ARABIC_ORDINALS = {
    1: 'الاول',
    2: 'الثاني',
    3: 'الثالث',
    4: 'الرابع',
    5: 'الخامس',
    6: 'السادس',
    7: 'السابع',
    8: 'الثامن',
    9: 'التاسع',
    10: 'العاشر',
    11: 'الحادي عشر',
    12: 'الثاني عشر',
    13: 'الثالث عشر',
    14: 'الرابع عشر',
    15: 'الخامس عشر'
};

function log(...args) {
    console.log('[ArabSeed]', ...args);
}

function normalizeTitle(value) {
    return String(value || '')
        .toLowerCase()
        .replace(/[\u064b-\u065f\u0670\u0640]/g, '')
        .replace(/[أإآ]/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/ى/g, 'ي')
        .replace(/[^a-z0-9\u0600-\u06ff]+/g, '');
}

function cleanTitle(value) {
    let text = String(value || '');
    text = text.replace(/\s*(?:الحلقة|حلقة|episode)\s*:?\s*\d+.*$/i, '');
    text = text.replace(/\s*(?:الموسم|season)\s*(?:\d{1,2}|[^\s]+(?:\s+[^\s]+)?).*$/i, '');
    text = text.replace(/\s*(?:الجزء)\s*\d+.*$/i, '');
    text = text.replace(/\s+\d{1,2}\s*$/i, '');
    text = text.replace(/^(?:مسلسل|فيلم|برنامج|مسرحية|وثائقي|انمي|أنمي|كرتون)\s+/i, '');
    text = text.replace(/\s+(?:مترجم|مترجمة|مدبلج|مدبلجة|كامل).*$/i, '');
    text = text.replace(/\b(?:19|20)\d{2}\b/g, ' ');
    return text.replace(/\s+/g, ' ').trim();
}

function seasonNumber(value) {
    const text = String(value || '');
    let match = text.match(/(?:الموسم|season)\s*(\d{1,2})/i);
    if (match) return parseInt(match[1], 10);

    match = text.match(/(?:^|\s)S(\d{1,2})(?:E\d{1,3})?\b/i);
    if (match) return parseInt(match[1], 10);

    match = text.match(/الجزء\s*(\d{1,2})/i);
    if (match) return parseInt(match[1], 10);

    const ordinals = Object.entries(ARABIC_SEASON_NUMBERS).sort((a, b) => b[0].length - a[0].length);
    for (const [ordinal, number] of ordinals) {
        if (text.includes(`الموسم ${ordinal}`)) return number;
    }

    match = text.match(/[\s_-](\d{1,2})[\s_-]*(?:الحلقة|حلقة|episode)/i);
    if (match) return parseInt(match[1], 10);
    return null;
}

function episodeNumber(value) {
    const text = String(value || '');
    let match = text.match(/\bS\d{1,2}E(\d{1,3})\b/i);
    if (match) return parseInt(match[1], 10);

    match = text.match(/(?:الحلقة|حلقة|episode)[\s:_-]*(\d{1,3})/i);
    if (match) return parseInt(match[1], 10);

    match = text.match(/(?:^|[\s._-])ep?\s*(\d{1,3})(?:[\s._-]|$)/i);
    if (match) return parseInt(match[1], 10);

    match = text.match(/(?:^|[\s._-])e(\d{1,3})(?:[\s._-]|$)/i);
    if (match) return parseInt(match[1], 10);
    return null;
}

function yearOf(value) {
    const match = String(value || '').match(/\b(19|20)\d{2}\b/);
    return match ? parseInt(match[0], 10) : null;
}

function qualityFrom(value) {
    const match = String(value || '').match(/\b(\d{3,4})p\b/i);
    return match ? `${match[1]}p` : null;
}

function qualityValue(value) {
    const match = String(value || '').match(/(\d{3,4})p/i);
    return match ? parseInt(match[1], 10) : 0;
}

function sizeFrom(value) {
    const match = String(value || '').match(/\b(\d+(?:\.\d+)?\s*(?:MB|GB))\b/i);
    return match ? match[1].replace(/\s+/g, ' ') : null;
}

function isMySeedPageUrl(value) {
    try {
        const host = new URL(value).hostname.toLowerCase();
        return (
            host === 'myseed.tv' ||
            host.endsWith('.myseed.tv') ||
            host === 'myseed.pics' ||
            host.endsWith('.myseed.pics')
        );
    } catch (_) {
        return false;
    }
}

function absoluteUrl(value) {
    try {
        const url = new URL(String(value), `${BASE_URL}/`).href;
        return isMySeedPageUrl(url) ? url : null;
    } catch (_) {
        return null;
    }
}

function extractPageTitle(html) {
    const $ = cheerio.load(html);
    return $('title')
        .first()
        .text()
        .replace(/[\u200e\u200f]/g, '')
        .split('|')[0]
        .trim();
}

function slugify(value) {
    return String(value || '')
        .replace(/[\u200e\u200f]/g, '')
        .replace(/[\\/:*?"<>|،,.:;!?()\[\]{}'’]/g, ' ')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
}

function proxiedStream(stream) {
    const origin = getRequestOrigin();
    if (!origin || !/\.mp4(?:$|\?)/i.test(stream.url)) return stream;

    const referer = stream.headers?.Referer || DOWNLOAD_REFERER;
    return {
        ...stream,
        url: mediaProxy.buildProxyUrl(origin, stream.url, {
            referer,
            preset: 'arabseed',
            ttlMs: PROXY_TTL_MS
        }),
        headers: undefined,
        behaviorHints: { notWebReady: true }
    };
}

async function tmdbMetadata(tmdbId, mediaType) {
    const type = mediaType === 'tv' ? 'tv' : 'movie';
    const data = await fetchJson(
        `${TMDB_API}/${type}/${encodeURIComponent(tmdbId)}?api_key=${TMDB_API_KEY}&append_to_response=alternative_titles,translations`,
        { timeoutMs: 15000 }
    );

    const titles = [
        data.title || data.name,
        data.original_title || data.original_name,
        ...((data.alternative_titles || {}).results || []).map((entry) => entry.title),
        ...((data.translations || {}).translations || []).map(
            (entry) => (entry.data || {}).title || (entry.data || {}).name
        )
    ]
        .map((title) => String(title || '').trim())
        .filter(Boolean);

    return {
        titles: [...new Set(titles)],
        year: parseInt(String(data.release_date || data.first_air_date || '').slice(0, 4), 10) || null
    };
}

async function searchItems(query) {
    const url = `${BASE_URL}/find/?word=${encodeURIComponent(query)}`;
    const html = await fetchText(url, {
        timeoutMs: 15000,
        headers: {
            'User-Agent': USER_AGENT,
            Accept: 'text/html,application/xhtml+xml'
        },
        referer: DOWNLOAD_REFERER
    });

    const $ = cheerio.load(html);
    const items = [];
    $('a.movie__block').each((_, element) => {
        const href = absoluteUrl($(element).attr('href'));
        const title = ($(element).attr('title') || $(element).text()).replace(/\s+/g, ' ').trim();
        if (!href || !title) return;

        const classes = $(element).attr('class') || '';
        items.push({
            href,
            title,
            isEpisode: /is__episode/.test(classes),
            season: seasonNumber(title),
            episode: episodeNumber(title),
            year: yearOf(title)
        });
    });
    return items;
}

async function searchAll(queries) {
    const seen = new Set();
    const items = [];
    for (const query of [...new Set(queries.filter(Boolean))]) {
        try {
            for (const item of await searchItems(query)) {
                if (seen.has(item.href)) continue;
                seen.add(item.href);
                items.push(item);
            }
        } catch (error) {
            log(`search failed for "${query}": ${error.message}`);
        }
    }
    return items;
}

function scoreMovie(item, titles, year) {
    if (item.isEpisode) return 0;
    const candidate = normalizeTitle(cleanTitle(item.title));
    let best = 0;
    for (const title of titles) {
        const query = normalizeTitle(cleanTitle(title));
        if (query && candidate === query) best = 100;
    }
    if (!best) return 0;

    if (year && item.year) {
        if (Math.abs(item.year - year) <= 1) best += 20;
        else return 0;
    }
    return best;
}

function scoreTv(item, titles, season, episode, requireEpisode) {
    if (!item.isEpisode) return 0;
    const candidate = normalizeTitle(cleanTitle(item.title));
    let best = 0;
    for (const title of titles) {
        const query = normalizeTitle(cleanTitle(title));
        if (query && candidate === query) best = 100;
    }
    if (!best) return 0;

    const itemSeason = item.season == null ? 1 : item.season;
    if (itemSeason !== season) return 0;
    if (requireEpisode && item.episode !== episode) return 0;
    return best + 40;
}

async function findMovie(titles, year) {
    const queries = [...titles.slice(0, 5)];
    if (year) {
        for (const title of titles.slice(0, 2)) queries.push(`${title} ${year}`);
    }

    const items = await searchAll(queries);
    let best = null;
    let bestScore = 0;
    for (const item of items) {
        const score = scoreMovie(item, titles, year);
        if (score > bestScore) {
            bestScore = score;
            best = item;
        }
    }

    if (best) log(`matched movie "${best.title}" (score ${bestScore})`);
    return best;
}

async function findSeed(titles, season) {
    const queries = [...titles.slice(0, 3)];
    for (const title of titles.slice(0, 2)) {
        queries.push(`${title} ${season}`);
        const ordinal = ARABIC_ORDINALS[season];
        if (ordinal) queries.push(`${title} الموسم ${ordinal}`);
    }

    const items = await searchAll(queries);
    let best = null;
    let bestScore = 0;
    for (const item of items) {
        const score = scoreTv(item, titles, season, null, false);
        if (score > bestScore) {
            bestScore = score;
            best = item;
        }
    }

    if (best) log(`seed episode "${best.title}" (score ${bestScore})`);
    return best;
}

function seriesPageCandidates(titles, season) {
    const orderedTitles = [...titles].sort((a, b) => {
        const aArabic = /[\u0600-\u06ff]/.test(a) ? 1 : 0;
        const bArabic = /[\u0600-\u06ff]/.test(b) ? 1 : 0;
        return bArabic - aArabic;
    });

    const candidates = [];
    for (const title of orderedTitles.slice(0, 2)) {
        for (const base of [cleanTitle(title), title]) {
            const slug = slugify(base);
            if (!slug) continue;
            for (const candidate of [
                `مسلسل-${slug}-${season}`,
                `مسلسل-${slug}`,
                `${slug}-${season}`,
                `${slug}`
            ]) {
                candidates.push(`${BASE_URL}/selary/${encodeURIComponent(candidate)}/`);
            }
        }
    }
    return [...new Set(candidates)].slice(0, 8);
}

function matchesSeriesTitle(pageTitle, titles) {
    const candidate = normalizeTitle(cleanTitle(pageTitle));
    if (!candidate) return false;
    return titles.some((title) => normalizeTitle(cleanTitle(title)) === candidate);
}

function parseEpisodeAnchors(html, pageUrl) {
    const $ = cheerio.load(html);
    const pageTitle = extractPageTitle(html);
    const pageSeason =
        seasonNumber(`${pageTitle} الحلقة 1`) ||
        seasonNumber(decodeURIComponent(pageUrl).replace(/[-_.]+/g, ' ')) ||
        null;

    const episodes = [];
    $('ul.episodes__list a, .episodes__section a[href]').each((_, element) => {
        const href = absoluteUrl($(element).attr('href'));
        if (!href) return;

        const text = $(element).text().replace(/\s+/g, ' ').trim();
        const decodedHref = decodeURIComponent(href).replace(/[-_.]+/g, ' ');
        const episode = episodeNumber(text) || episodeNumber(decodedHref);
        if (episode == null) return;

        episodes.push({
            href,
            title: text,
            episode,
            season: seasonNumber(decodedHref) || pageSeason || 1
        });
    });
    return { pageTitle, episodes };
}

async function findEpisodeOnSeriesPage(pageUrl, titles, season, episode, depth = 0) {
    let html;
    try {
        html = await fetchText(pageUrl, {
            timeoutMs: 15000,
            headers: {
                'User-Agent': USER_AGENT,
                Accept: 'text/html,application/xhtml+xml'
            },
            referer: DOWNLOAD_REFERER
        });
    } catch (error) {
        if (depth === 0) log(`series page failed: ${error.message}`);
        return null;
    }

    const { pageTitle, episodes } = parseEpisodeAnchors(html, pageUrl);
    if (depth === 0 && !matchesSeriesTitle(pageTitle, titles)) {
        log(`series page title mismatch: ${pageTitle}`);
        return null;
    }

    const match = episodes.find((entry) => entry.season === season && entry.episode === episode);
    if (match) {
        log(`episode ${season}x${episode} matched`);
        return match.href;
    }

    if (depth >= MAX_SERIES_PAGES - 1) return null;
    const $ = cheerio.load(html);
    const nextHref = $('link[rel="next"]').attr('href') || $('a.next.page-numbers').attr('href');
    const nextUrl = nextHref ? absoluteUrl(nextHref) : null;
    if (!nextUrl || nextUrl === pageUrl) return null;
    return findEpisodeOnSeriesPage(nextUrl, titles, season, episode, depth + 1);
}

async function findEpisodePage(titles, season, episode) {
    for (const pageUrl of seriesPageCandidates(titles, season)) {
        const episodeUrl = await findEpisodeOnSeriesPage(pageUrl, titles, season, episode);
        if (episodeUrl) return episodeUrl;
    }

    const seed = await findSeed(titles, season);
    if (!seed) return null;
    if (seed.episode === episode) return seed.href;

    let seedHtml;
    try {
        seedHtml = await fetchText(seed.href, {
            timeoutMs: 15000,
            headers: {
                'User-Agent': USER_AGENT,
                Accept: 'text/html,application/xhtml+xml'
            },
            referer: DOWNLOAD_REFERER
        });
    } catch (_) {
        return null;
    }

    const $ = cheerio.load(seedHtml);
    const seriesHref = $('a[href*="/selary/"]').first().attr('href');
    const seriesUrl = seriesHref ? absoluteUrl(seriesHref) : null;
    if (!seriesUrl) return null;
    return findEpisodeOnSeriesPage(seriesUrl, titles, season, episode);
}

function extractDownloadLinks(html) {
    const $ = cheerio.load(html);
    const seen = new Set();
    const links = [];

    $('a[href*="/l/"]').each((_, element) => {
        const href = absoluteUrl($(element).attr('href'));
        if (!href) return;
        const payload = href.split('/l/')[1];
        if (!payload) return;

        let decoded;
        try {
            const normalized = decodeURIComponent(payload).replace(/-/g, '+').replace(/_/g, '/');
            decoded = Buffer.from(normalized, 'base64').toString('utf8');
        } catch (_) {
            return;
        }

        if (!/^https?:\/\//i.test(decoded)) return;
        let parsed;
        try {
            parsed = new URL(decoded);
        } catch (_) {
            return;
        }
        if (!DOWNLOAD_HOST.test(parsed.hostname) || seen.has(decoded)) return;
        seen.add(decoded);

        const label = $(element).text().replace(/\s+/g, ' ').trim();
        links.push({
            href: decoded,
            label,
            quality: qualityFrom(label) || qualityFrom(decoded),
            size: sizeFrom(label)
        });
    });

    return links.sort((a, b) => qualityValue(b.quality) - qualityValue(a.quality)).slice(0, MAX_STREAMS);
}

async function probeOnce(target) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
        const response = await fetch(target, {
            method: 'GET',
            redirect: 'follow',
            signal: controller.signal,
            headers: {
                'User-Agent': USER_AGENT,
                Referer: DOWNLOAD_REFERER,
                Range: 'bytes=0-1023',
                Accept: '*/*'
            }
        });
        const status = response.status;
        if (response.body) {
            try {
                await response.body.cancel();
            } catch (_) {
                // The body may already be closed.
            }
        }
        return status;
    } catch (_) {
        return 0;
    } finally {
        clearTimeout(timer);
    }
}

async function probeStream(url) {
    let target;
    try {
        target = assertHttpUrl(url).href;
    } catch (_) {
        return false;
    }

    // The CDN occasionally answers 503 while a freshly generated mirror warms
    // up. Retry those transient failures, but never retry 403/404 responses.
    for (let attempt = 0; attempt < 3; attempt += 1) {
        const status = await probeOnce(target);
        if (status >= 200 && status < 300) return true;
        if (status !== 0 && status < 500) return false;
        if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
    }
    return false;
}

async function resolveDownloadLink(link) {
    let landing;
    try {
        landing = await fetchText(link.href, {
            timeoutMs: 15000,
            headers: {
                'User-Agent': USER_AGENT,
                Accept: 'text/html,application/xhtml+xml'
            },
            referer: DOWNLOAD_REFERER
        });
    } catch (error) {
        log(`download page failed: ${error.message}`);
        return null;
    }

    const $ = cheerio.load(landing);
    const id = $('input[name="id"]').attr('value');
    const fname = $('input[name="fname"]').attr('value');
    const referer = $('input[name="referer"]').attr('value') || DOWNLOAD_REFERER;
    if (!id || !fname) return null;

    let origin;
    try {
        origin = new URL(link.href).origin;
    } catch (_) {
        return null;
    }

    const body = new URLSearchParams({
        op: 'download2',
        id,
        rand: '',
        referer,
        method_free: 'Free Download',
        method_premium: ''
    }).toString();

    let response;
    try {
        response = await fetchText(`${origin}/`, {
            method: 'POST',
            body,
            timeoutMs: 15000,
            headers: {
                'User-Agent': USER_AGENT,
                'Content-Type': 'application/x-www-form-urlencoded',
                Accept: 'text/html,application/xhtml+xml'
            },
            referer: link.href
        });
    } catch (error) {
        log(`download POST failed: ${error.message}`);
        return null;
    }

    const match = response.match(/https:\/\/[^"'\s<>]+\.mp4[^"'\s<>]*/i);
    if (!match) return null;

    const url = match[0].replace(/&amp;/g, '&');
    const quality = qualityFrom(fname) || link.quality || '720p';
    const size = sizeFrom($('body').text()) || link.size || null;
    if (!(await probeStream(url))) {
        log(`stream probe failed for ${quality}`);
        return null;
    }

    const headers = {
        'User-Agent': USER_AGENT,
        Referer: DOWNLOAD_REFERER
    };

    return {
        name: `ArabSeed - ${quality}`,
        title: `ArabSeed • ${quality} (MP4 Direct)`,
        url,
        quality,
        size,
        language: 'ar',
        provider: 'ArabSeed',
        type: 'mp4',
        headers,
        subtitles: [],
        behaviorHints: {
            notWebReady: true,
            proxyHeaders: { request: headers }
        }
    };
}

async function extractStreamsFromPage(pageUrl) {
    let html;
    try {
        html = await fetchText(pageUrl, {
            timeoutMs: 15000,
            headers: {
                'User-Agent': USER_AGENT,
                Accept: 'text/html,application/xhtml+xml'
            },
            referer: DOWNLOAD_REFERER
        });
    } catch (error) {
        log(`title page failed: ${error.message}`);
        return [];
    }

    const $ = cheerio.load(html);
    const downloadHref = $('a.download__btn, a[href*="/download/"]').first().attr('href');
    const downloadUrl = downloadHref ? absoluteUrl(downloadHref) : null;
    if (!downloadUrl) {
        log('no download link');
        return [];
    }

    let downloadPage;
    try {
        downloadPage = await fetchText(downloadUrl, {
            timeoutMs: 15000,
            headers: {
                'User-Agent': USER_AGENT,
                Accept: 'text/html,application/xhtml+xml'
            },
            referer: pageUrl
        });
    } catch (error) {
        log(`download page failed: ${error.message}`);
        return [];
    }

    const links = extractDownloadLinks(downloadPage);
    if (!links.length) {
        log('no direct download links');
        return [];
    }

    const results = await Promise.allSettled(links.map((link) => resolveDownloadLink(link)));
    const streams = [];
    const seen = new Set();
    for (const result of results) {
        if (result.status !== 'fulfilled' || !result.value) continue;
        if (seen.has(result.value.url)) continue;
        seen.add(result.value.url);
        streams.push(result.value);
    }

    if (!streams.length) {
        log('no playable streams');
        return [];
    }

    log(`streams: ${streams.length}`);
    return streams.map(proxiedStream);
}

async function getArabSeedStreams(tmdbId, mediaType = 'movie', seasonNum = null, episodeNum = null, titleHint = null) {
    const isMovie = mediaType === 'movie';
    const parts = String(tmdbId || '').split(':');
    if (parts.length >= 3) {
        if (seasonNum == null && /^\d+$/.test(parts[1])) seasonNum = parseInt(parts[1], 10);
        if (episodeNum == null && /^\d+$/.test(parts[2])) episodeNum = parseInt(parts[2], 10);
        tmdbId = parts[0];
    }

    const season = seasonNum || 1;
    const episode = episodeNum || 1;

    try {
        let target = { titles: [], year: null };
        try {
            target = await tmdbMetadata(tmdbId, mediaType);
        } catch (_) {
            // The fallback title hint is enough for a direct search; do not log
            // the request URL because it contains the TMDB API key.
            log('TMDB metadata unavailable; using title fallback');
        }

        const titles = [
            ...new Set([titleHint, ...target.titles].map((title) => String(title || '').trim()).filter(Boolean))
        ];
        if (!titles.length) {
            log('no title metadata');
            return [];
        }

        if (isMovie) {
            const item = await findMovie(titles, target.year);
            if (!item) {
                log('no matching movie');
                return [];
            }
            return extractStreamsFromPage(item.href);
        }

        const episodeUrl = await findEpisodePage(titles, season, episode);
        if (!episodeUrl) {
            log(`episode ${season}x${episode} not found`);
            return [];
        }
        return extractStreamsFromPage(episodeUrl);
    } catch (error) {
        log(`error: ${error.message}`);
        return [];
    }
}

module.exports = {
    getArabSeedStreams,
    _baseTitle: cleanTitle,
    _cleanTitle: cleanTitle,
    _episodeNumber: episodeNumber,
    _extractDownloadLinks: extractDownloadLinks,
    _findEpisodePage: findEpisodePage,
    _normalizeTitle: normalizeTitle,
    _probeStream: probeStream,
    _proxiedStream: proxiedStream,
    _qualityFrom: qualityFrom,
    _seasonNumber: seasonNumber,
    _seriesPageCandidates: seriesPageCandidates
};
