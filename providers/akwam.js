/**
 * Akwam | أكوام — Arabic movies and series.
 *
 * The upstream search returns season pages as separate entries. The old matcher
 * selected the first series result, which could return an unrelated title. This
 * implementation scores exact normalized titles, season numbers, and years, and
 * refuses to fall back to an unrelated result.
 */

const cheerio = require('cheerio');

const { fetchJson, fetchText } = require('./shared/http');
const mediaProxy = require('../utils/mediaProxy');
const { getRequestOrigin } = require('../src/http/context');

const BASE_URL = (process.env.AKWAM_BASE_URL || 'https://akwam.ss').replace(/\/+$/, '');
const TMDB_API = 'https://api.themoviedb.org/3';
const TMDB_API_KEY = process.env.TMDB_API_KEY || '8265bd1679663a7ea12ac168da84d2e8';
const USER_AGENT =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const HTTP_FALLBACK_HOSTS = /(?:^|\.)(?:downet\.net|dl365s\.com)$/i;

const ARABIC_SEASON_NUMBERS = {
    'الاول': 1,
    'الأول': 1,
    'الثاني': 2,
    'الثالث': 3,
    'الرابع': 4,
    'الخامس': 5,
    'السادس': 6,
    'السابع': 7,
    'الثامن': 8,
    'التاسع': 9,
    'العاشر': 10,
    'الحادي عشر': 11,
    'الثاني عشر': 12,
    'الثالث عشر': 13
};

function log(...args) {
    console.log('[Akwam]', ...args);
}

function playableUrl(value) {
    try {
        const parsed = new URL(String(value));
        if (parsed.protocol === 'https:' && HTTP_FALLBACK_HOSTS.test(parsed.hostname)) {
            parsed.protocol = 'http:';
        }
        return parsed.href;
    } catch (_) {
        return String(value || '');
    }
}

function proxiedStream(stream) {
    const origin = getRequestOrigin();
    if (!origin || !/\.mp4(?:$|\?)/i.test(stream.url)) return stream;

    const referer = stream.headers?.Referer || stream.headers?.referer || null;
    return {
        ...stream,
        url: mediaProxy.buildProxyUrl(origin, stream.url, referer ? { referer } : {}),
        headers: undefined,
        behaviorHints: { notWebReady: true }
    };
}

function absoluteUrl(value) {
    try {
        return new URL(String(value), BASE_URL + '/').href;
    } catch (_) {
        return null;
    }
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

function arabicOrdinal(number) {
    const ordinals = {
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
        13: 'الثالث عشر'
    };
    return ordinals[number] || null;
}

function seasonNumber(value) {
    const text = String(value || '');
    const digitMatch = text.match(/(?:الموسم|season|s)\s*(\d{1,2})/i);
    if (digitMatch) return parseInt(digitMatch[1], 10);

    const ordinals = Object.entries(ARABIC_SEASON_NUMBERS).sort((a, b) => b[0].length - a[0].length);
    for (const [ordinal, value] of ordinals) {
        if (text.includes(`الموسم ${ordinal}`)) return value;
    }
    return null;
}

function baseTitle(value) {
    let text = String(value || '');
    text = text.replace(/\s*(?:الموسم|season)\s*(?:\d{1,2}|[^\s]+(?:\s+[^\s]+)?).*$/i, '');
    text = text.replace(/\s*(?:الجزء)\s*\d+.*$/i, '');
    return text.trim();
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

async function searchItems(query, isMovie) {
    const section = isMovie ? 'movie' : 'series';
    const searchUrl = `${BASE_URL}/search?q=${encodeURIComponent(query)}&section=${section}`;
    const html = await fetchText(searchUrl, {
        timeoutMs: 15000,
        maxBytes: 8 * 1024 * 1024,
        headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml' }
    });
    const $ = cheerio.load(html);
    const items = [];

    $('h3.entry-title a').each((_, element) => {
        const rawUrl = $(element).attr('href');
        const url = absoluteUrl(rawUrl);
        const title = $(element).text().trim();
        if (!url || !title) return;
        if (isMovie && !url.includes('/movie/')) return;
        if (!isMovie && !url.includes('/series/') && !url.includes('/shows/')) return;

        const box = $(element).closest('.entry-box');
        const badgeText = box.find('.badge').first().text().trim();
        const year = parseInt((badgeText.match(/\d{4}/) || [])[0], 10) || null;
        items.push({ url, title, year, season: seasonNumber(title) });
    });

    return items;
}

function scoreItem(item, titles, year, isMovie, season) {
    const candidateBase = normalizeTitle(baseTitle(item.title));
    const candidateFull = normalizeTitle(item.title);
    let best = 0;

    for (const title of titles) {
        const query = normalizeTitle(title);
        if (!query) continue;
        if (candidateBase === query) best = Math.max(best, 100);
        else if (candidateFull === query) best = Math.max(best, 95);
        else if (candidateBase.includes(query) || query.includes(candidateBase)) {
            best = Math.max(best, 65);
        }
    }

    if (best === 0) return 0;

    if (!isMovie) {
        if (season != null) {
            if (item.season === season) best += 50;
            else if (item.season != null) return 0;
            else best -= 10;
        }
    } else if (year && item.year) {
        if (Math.abs(item.year - year) <= 1) best += 20;
        else return 0;
    }

    return best;
}

async function findItem(titles, year, isMovie, season) {
    const queries = [...titles.slice(0, 5)];
    if (!isMovie && season != null) {
        const ordinal = arabicOrdinal(season);
        for (const title of titles.slice(0, 2)) {
            if (ordinal) queries.push(`${title} الموسم ${ordinal}`);
            queries.push(`${title} season ${season}`);
        }
    }

    const seen = new Set();
    const candidates = [];
    for (const query of [...new Set(queries)]) {
        try {
            for (const item of await searchItems(query, isMovie)) {
                if (seen.has(item.url)) continue;
                seen.add(item.url);
                candidates.push(item);
            }
        } catch (error) {
            log(`search failed for "${query}": ${error.message}`);
        }
    }

    let bestItem = null;
    let bestScore = 0;
    for (const item of candidates) {
        const score = scoreItem(item, titles, year, isMovie, season);
        if (score > bestScore) {
            bestScore = score;
            bestItem = item;
        }
    }

    if (bestItem) log(`matched "${bestItem.title}" (score ${bestScore})`);
    return bestItem;
}

async function getAkwamStreams(tmdbId, mediaType = 'movie', seasonNum = null, episodeNum = null) {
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
        const target = await tmdbMetadata(tmdbId, mediaType);
        if (!target.titles.length) return [];

        const item = await findItem(target.titles, target.year, isMovie, isMovie ? null : season);
        if (!item) {
            log('no matching title found');
            return [];
        }

        let pageUrl = item.url;
        let page = await fetchText(pageUrl, {
            timeoutMs: 15000,
            headers: { 'User-Agent': USER_AGENT, Referer: BASE_URL + '/' }
        });

        if (!isMovie && page.includes('/episode/')) {
            const $ = cheerio.load(page);
            const episodes = [];
            $('a[href*="/episode/"]').each((_, element) => {
                const rawHref = $(element).attr('href');
                const href = absoluteUrl(rawHref);
                const label = $(element).text().replace(/\s+/g, ' ').trim();
                if (!href) return;
                const match = label.match(/(?:الحلقة|حلقة|Episode)\s*:?\s*(\d+)/i)
                    || href.match(/\/episode\/\d+\/[^/]+\/[^/]+-(\d+)$/i);
                episodes.push({
                    url: href,
                    episode: match ? parseInt(match[1], 10) : null
                });
            });

            const selected = episodes.find((entry) => entry.episode === episode);
            if (!selected) {
                log(`episode ${episode} not found`);
                return [];
            }
            pageUrl = selected.url;
            page = await fetchText(pageUrl, {
                timeoutMs: 15000,
                headers: { 'User-Agent': USER_AGENT, Referer: item.url }
            });
        }

        const watchUrls = [];
        const watchRegex = /href=["'](https?:\/\/[^"']*\/watch\/\d+\/[^"']+)["']/gi;
        let watchMatch;
        while ((watchMatch = watchRegex.exec(page)) !== null) {
            const watchUrl = absoluteUrl(watchMatch[1]);
            if (watchUrl && !watchUrls.includes(watchUrl)) watchUrls.push(watchUrl);
        }

        const streams = [];
        const seenMedia = new Set();

        for (const watchUrl of watchUrls.slice(0, 3)) {
            let watchPage;
            try {
                watchPage = await fetchText(watchUrl, {
                    timeoutMs: 15000,
                    headers: { 'User-Agent': USER_AGENT, Referer: pageUrl }
                });
            } catch (error) {
                log(`watch page failed: ${error.message}`);
                continue;
            }

            const sourceRegex = /<source[^>]*src=["']([^"']+)["'][^>]*>/gi;
            let sourceMatch;
            while ((sourceMatch = sourceRegex.exec(watchPage)) !== null) {
                const tag = sourceMatch[0];
                const mediaUrl = playableUrl(sourceMatch[1].trim());
                if (!mediaUrl || seenMedia.has(mediaUrl)) continue;
                seenMedia.add(mediaUrl);

                const sizeMatch = tag.match(/size=["']?(\d+)["']?/i) || mediaUrl.match(/\.(\d{3,4})p\./i);
                const quality = sizeMatch ? `${sizeMatch[1]}p` : '720p';
                const headers = {
                    'User-Agent': USER_AGENT,
                    Referer: watchUrl
                };

                streams.push({
                    name: `Akwam - ${quality}`,
                    title: `Akwam • ${quality} (MP4 Direct)`,
                    url: mediaUrl,
                    quality,
                    language: 'ar',
                    provider: 'Akwam',
                    type: 'mp4',
                    headers,
                    subtitles: [],
                    behaviorHints: {
                        notWebReady: true,
                        proxyHeaders: { request: headers }
                    }
                });
            }
        }

        const unique = [];
        const seenUrls = new Set();
        for (const stream of streams) {
            if (seenUrls.has(stream.url)) continue;
            seenUrls.add(stream.url);
            unique.push(stream);
        }

        log(`streams: ${unique.length}`);
        return unique.map(proxiedStream);
    } catch (error) {
        log(`error: ${error.message}`);
        return [];
    }
}

module.exports = {
    getAkwamStreams,
    _baseTitle: baseTitle,
    _findItem: findItem,
    _normalizeTitle: normalizeTitle,
    _playableUrl: playableUrl,
    _proxiedStream: proxiedStream,
    _seasonNumber: seasonNumber
};
