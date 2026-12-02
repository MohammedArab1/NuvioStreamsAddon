/**
 * VegaMovies — Hindi/English movies and TV.
 *
 * VegaMovies uses a Typesense search endpoint, then WordPress post pages with
 * Nexdrive links. Nexdrive exposes fastdl.beer embeds that resolve to direct
 * Google MKV files. TV posts are split into season/quality sections, and each
 * season's "Episode Links" page lists per-episode G-Direct links.
 */

const cheerio = require('cheerio');

const { fetchJson, fetchText } = require('./shared/http');
const { assertHttpUrl } = require('../src/net/urlSafety');

const DOMAINS_URL = 'https://cdn.jsdelivr.net/gh/phisher98/TVVVV@main/domains.json';
const DEFAULT_BASE_URL = 'https://vegamovies.latino';
const DOMAIN_TTL_MS = 4 * 60 * 60 * 1000;
const TMDB_API = 'https://api.themoviedb.org/3';
const TMDB_API_KEY = process.env.TMDB_API_KEY || '8265bd1679663a7ea12ac168da84d2e8';
const USER_AGENT =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const HOST_RE =
    /(?:nexdrive|hubcloud|fast-?dl|v-?cloud|pixeldrain|filebee|dgdrive|drive\.google|workers\.dev|r2\.dev)/i;

let cachedBaseUrl = (process.env.VEGAMOVIES_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');
let cachedBaseAt = 0;

function log(...args) {
    console.log('[VegaMovies]', ...args);
}

function normalizeTitle(value) {
    return String(value || '')
        .replace(/^download\s+/i, '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
}

function normalizeQuality(value) {
    const match = String(value || '').match(/(2160p|4k|1080p|720p|480p)/i);
    if (!match) return null;
    return match[1].toLowerCase() === '4k' ? '4K' : `${parseInt(match[1], 10)}p`;
}

function qualityValue(value) {
    const quality = normalizeQuality(value);
    if (!quality) return 0;
    return quality === '4K' ? 2160 : parseInt(quality, 10);
}

function extractSize(value) {
    const match = String(value || '').match(/\[([0-9.]+)\s*(MB|GB)(?:\/E)?\]/i);
    return match ? `${match[1]} ${match[2].toUpperCase()}` : null;
}

function pad(value) {
    return String(value || 1).padStart(2, '0');
}

async function getBaseUrl() {
    if (process.env.VEGAMOVIES_BASE_URL) {
        return String(process.env.VEGAMOVIES_BASE_URL).replace(/\/+$/, '');
    }
    if (cachedBaseUrl && Date.now() - cachedBaseAt < DOMAIN_TTL_MS) return cachedBaseUrl;

    try {
        const data = await fetchJson(DOMAINS_URL, { timeoutMs: 10000 });
        const value = data && data.vegamovies;
        if (value && /^https?:\/\//i.test(value)) {
            cachedBaseUrl = String(value).replace(/\/+$/, '');
            cachedBaseAt = Date.now();
        }
    } catch (error) {
        log(`domain refresh failed: ${error.message}`);
    }
    return cachedBaseUrl || DEFAULT_BASE_URL;
}

async function getTmdbInfo(tmdbId, mediaType) {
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

function mapHit(hit, base) {
    const doc = hit && hit.document ? hit.document : {};
    let url = String(doc.permalink || '');
    if (url && !/^https?:\/\//i.test(url)) {
        url = `${base}${url.startsWith('/') ? '' : '/'}${url}`;
    }
    return {
        url,
        title: String(doc.post_title || ''),
        imdbId: String(doc.imdb_id || '')
    };
}

async function searchTypesense(base, query) {
    const referer = `${base}/search.html?q=${encodeURIComponent(query)}`;
    const text = await fetchText(
        `${base}/ts-search.php?q=${encodeURIComponent(query)}&page=1`,
        {
            timeoutMs: 15000,
            headers: {
                'User-Agent': USER_AGENT,
                Accept: 'application/json',
                Referer: referer
            }
        }
    );
    const data = JSON.parse(text);
    return (Array.isArray(data.hits) ? data.hits : [])
        .map((hit) => mapHit(hit, base))
        .filter((hit) => hit.url && hit.title);
}

async function searchWordPress(base, query) {
    const body = new URLSearchParams({
        do: 'search',
        subaction: 'search',
        story: query
    }).toString();
    const html = await fetchText(`${base}/index.php?do=search`, {
        method: 'POST',
        timeoutMs: 15000,
        headers: {
            'User-Agent': USER_AGENT,
            Accept: 'text/html,application/xhtml+xml',
            'Content-Type': 'application/x-www-form-urlencoded',
            Referer: `${base}/`
        },
        body
    });

    const $ = cheerio.load(html);
    const words = normalizeTitle(query).split(/\s+/).filter((word) => word.length > 2);
    const hits = [];
    $('a[href]').each((_, element) => {
        const href = $(element).attr('href') || '';
        const title = ($(element).attr('title') || $(element).text()).replace(/\s+/g, ' ').trim();
        if (!/\.html(?:$|\?)/i.test(href) || !title) return;
        const normalized = normalizeTitle(title);
        if (words.length && !words.some((word) => normalized.includes(word))) return;
        const url = /^https?:\/\//i.test(href)
            ? href
            : `${base}${href.startsWith('/') ? '' : '/'}${href}`;
        hits.push({ url, title, imdbId: '' });
    });
    return hits;
}

async function searchPosts(base, queries) {
    for (const query of [...new Set(queries.filter(Boolean))]) {
        try {
            const hits = await searchTypesense(base, query);
            if (hits.length) return hits;
        } catch (error) {
            log(`typesense search failed for "${query}": ${error.message}`);
        }
        try {
            const hits = await searchWordPress(base, query);
            if (hits.length) return hits;
        } catch (error) {
            log(`WordPress search failed for "${query}": ${error.message}`);
        }
    }
    return [];
}

function pickPost(hits, title, year, mediaType, season) {
    const query = normalizeTitle(title);
    if (!query) return null;

    let best = null;
    let bestScore = 0;
    for (const hit of hits) {
        const postTitle = String(hit.title || '');
        const normalized = normalizeTitle(postTitle);
        if (!normalized.includes(query)) continue;

        const isTvPost = /season|series|episode|complete/i.test(postTitle);
        if (mediaType === 'movie' && isTvPost) continue;
        if (mediaType === 'tv' && !isTvPost) continue;

        let score = 100;
        if (mediaType === 'movie') {
            const yearMatch = postTitle.match(/\b(19|20)\d{2}\b/);
            if (year && yearMatch) {
                if (Math.abs(parseInt(yearMatch[0], 10) - Number(year)) > 1) continue;
                score += 20;
            }
        }

        if (mediaType === 'tv') {
            const seasonMatches = [
                ...postTitle.matchAll(/season\s*(\d+)(?:\s*(?:-|–|to)\s*(\d+))?/gi)
            ];
            if (seasonMatches.length) {
                const includes = seasonMatches.some((match) => {
                    const start = parseInt(match[1], 10);
                    const end = match[2] ? parseInt(match[2], 10) : start;
                    return Number(season) >= start && Number(season) <= end;
                });
                if (!includes) continue;
                score += 40;
            } else if (/complete|all seasons/i.test(postTitle)) {
                score += 10;
            } else {
                continue;
            }
        }

        if (score > bestScore) {
            bestScore = score;
            best = hit;
        }
    }
    return best;
}

function parseSections(html) {
    const $ = cheerio.load(html);
    const sections = [];
    let current = null;

    $('h1,h2,h3,h4,h5,h6,a[href]').each((_, element) => {
        const tag = element.tagName.toLowerCase();
        if (tag === 'a') {
            if (!current) return;
            const href = $(element).attr('href') || '';
            if (!HOST_RE.test(href)) return;
            current.links.push({
                href,
                text: $(element).text().replace(/\s+/g, ' ').trim()
            });
            return;
        }

        const heading = $(element).text().replace(/\s+/g, ' ').trim();
        if (!heading || heading.length > 500) return;
        const quality = normalizeQuality(heading);
        if (!quality && !/season|download/i.test(heading)) return;

        const seasonMatch = heading.match(/season\s*(\d+)/i);
        current = {
            heading,
            quality,
            season: seasonMatch ? parseInt(seasonMatch[1], 10) : null,
            size: extractSize(heading),
            links: []
        };
        sections.push(current);
    });

    return sections;
}

function parseEpisodeLinks(html) {
    const $ = cheerio.load(html);
    const episodes = [];
    let current = null;

    $('h1,h2,h3,h4,h5,h6,p,li,a[href]').each((_, element) => {
        const tag = element.tagName.toLowerCase();
        if (tag === 'a') {
            if (!current) return;
            const href = $(element).attr('href') || '';
            if (!HOST_RE.test(href)) return;
            current.links.push({
                href,
                text: $(element).text().replace(/\s+/g, ' ').trim()
            });
            return;
        }

        const text = $(element).text().replace(/\s+/g, ' ').trim();
        const match = text.match(/Episodes?\s*:\s*(\d+)/i);
        if (!match) return;
        const number = parseInt(match[1], 10);
        current = episodes.find((episode) => episode.episode === number) || {
            episode: number,
            links: []
        };
        if (!episodes.includes(current)) episodes.push(current);
    });

    return episodes;
}

function extractFastdlDirect(html) {
    const match = String(html || '').match(/var\s+reurl\s*=\s*["']([^"']+)["']/i);
    if (!match) return null;

    let direct = match[1];
    if (direct.includes('link=')) direct = direct.split('link=').pop();
    direct = direct.replace(/^\(/, '').replace(/\)$/, '').trim();
    try {
        direct = decodeURIComponent(direct);
    } catch (_) {
        // Keep the original string when it is not percent-encoded.
    }

    try {
        return assertHttpUrl(direct).href;
    } catch (_) {
        return null;
    }
}

async function resolveFastdl(embedUrl, referer) {
    const html = await fetchText(embedUrl, {
        timeoutMs: 15000,
        headers: {
            'User-Agent': USER_AGENT,
            Accept: 'text/html,application/xhtml+xml',
            Referer: referer
        }
    });
    return extractFastdlDirect(html);
}

async function resolveHostLink(linkUrl, referer) {
    if (/fast-?dl/i.test(linkUrl)) {
        return resolveFastdl(linkUrl, referer);
    }
    if (/pixeldrain\.com\/u\//i.test(linkUrl)) {
        const match = linkUrl.match(/pixeldrain\.com\/u\/([a-zA-Z0-9_-]+)/);
        return match ? `https://pixeldrain.com/api/file/${match[1]}` : null;
    }
    if (/hubcloud/i.test(linkUrl)) {
        const hubUrl = linkUrl.replace(
            /hubcloud\.(?:ink|dad|cx|lol|top|rocks|site|buzz)/gi,
            'hubcloud.ist'
        );
        const page = await fetchText(hubUrl, {
            timeoutMs: 15000,
            headers: { 'User-Agent': USER_AGENT, Referer: referer }
        });
        const match =
            page.match(/var\s+url\s*=\s*['"]([^'"]+)['"]/i) ||
            page.match(/id=["']download["'][^>]*href=["']([^"']+)["']/i);
        if (!match) return null;
        const nextUrl = new URL(match[1], hubUrl).href;
        const nextPage = await fetchText(nextUrl, {
            timeoutMs: 15000,
            headers: { 'User-Agent': USER_AGENT, Referer: hubUrl }
        });
        const direct = [
            ...nextPage.matchAll(
                /href=["']([^"']*(?:r2\.dev|workers\.dev|gpdl|pixeldrain)[^"']*)["']/gi
            )
        ].map((entry) => entry[1])[0];
        return direct || null;
    }
    if (/\.(?:mkv|mp4|m3u8)(?:\?|$)/i.test(linkUrl)) {
        return linkUrl;
    }
    return null;
}

function hostLinks(html) {
    const $ = cheerio.load(html);
    const links = [];
    $('a[href]').each((_, element) => {
        const href = $(element).attr('href') || '';
        if (!HOST_RE.test(href)) return;
        links.push({
            href,
            text: $(element).text().replace(/\s+/g, ' ').trim()
        });
    });
    return links;
}

function makeStream({ title, year, mediaType, season, episode, quality, size, url }) {
    const extension = /\.m3u8(?:\?|$)/i.test(url)
        ? 'm3u8'
        : /\.mp4(?:\?|$)/i.test(url)
          ? 'mp4'
          : 'mkv';
    const series =
        mediaType === 'tv' ? ` S${pad(season)}E${pad(episode)}` : '';
    const display = `${title}${year ? ` (${year})` : ''}${series}`;
    const baseName = display
        .replace(/[^a-zA-Z0-9]+/g, '.')
        .replace(/^\.+|\.+$/g, '');
    const filename = `${baseName}.${quality}.VegaMovies.${extension}`;

    return {
        name: `VegaMovies - ${quality}`,
        title: `${display} • ${quality}${size ? ` • ${size}` : ''}`,
        url,
        quality,
        size,
        language: 'hi',
        provider: 'VegaMovies',
        type: extension,
        behaviorHints: {
            notWebReady: true,
            filename
        }
    };
}

async function movieStreams(post, base, title, year) {
    const html = await fetchText(post.url, {
        timeoutMs: 20000,
        headers: {
            'User-Agent': USER_AGENT,
            Accept: 'text/html,application/xhtml+xml',
            Referer: `${base}/`
        }
    });

    const sections = parseSections(html).filter(
        (section) => section.quality && section.season == null && section.links.length
    );
    const byQuality = new Map();
    for (const section of sections) {
        if (!byQuality.has(section.quality)) byQuality.set(section.quality, section);
    }

    const streams = [];
    const ordered = [...byQuality.values()].sort(
        (a, b) => qualityValue(b.quality) - qualityValue(a.quality)
    );
    for (const section of ordered.slice(0, 3)) {
        try {
            const downloadPage = await fetchText(section.links[0].href, {
                timeoutMs: 15000,
                headers: {
                    'User-Agent': USER_AGENT,
                    Referer: post.url
                }
            });
            for (const link of hostLinks(downloadPage)) {
                const direct = await resolveHostLink(link.href, section.links[0].href);
                if (!direct) continue;
                streams.push(
                    makeStream({
                        title,
                        year,
                        mediaType: 'movie',
                        quality: normalizeQuality(section.quality),
                        size: section.size,
                        url: direct
                    })
                );
                break;
            }
        } catch (error) {
            log(`movie section failed: ${error.message}`);
        }
    }
    return streams;
}

async function tvStreams(post, base, title, year, season, episode) {
    const html = await fetchText(post.url, {
        timeoutMs: 20000,
        headers: {
            'User-Agent': USER_AGENT,
            Accept: 'text/html,application/xhtml+xml',
            Referer: `${base}/`
        }
    });

    const sections = parseSections(html);
    let seasonSections = sections.filter(
        (section) => section.season === Number(season) && section.quality && section.links.length
    );

    if (!seasonSections.length) {
        const postSeasons = [...post.title.matchAll(/season\s*(\d+)/gi)].map((match) =>
            parseInt(match[1], 10)
        );
        if (postSeasons.length && !postSeasons.includes(Number(season))) return [];
        seasonSections = sections.filter(
            (section) => section.season == null && section.quality && section.links.length
        );
    }

    const byQuality = new Map();
    for (const section of seasonSections) {
        if (!byQuality.has(section.quality)) byQuality.set(section.quality, section);
    }

    const streams = [];
    const ordered = [...byQuality.values()].sort(
        (a, b) => qualityValue(b.quality) - qualityValue(a.quality)
    );
    for (const section of ordered.slice(0, 3)) {
        const episodePage = section.links.find((link) => /episode links/i.test(link.text))
            || section.links[0];
        try {
            const epHtml = await fetchText(episodePage.href, {
                timeoutMs: 15000,
                headers: {
                    'User-Agent': USER_AGENT,
                    Referer: post.url
                }
            });
            const episodes = parseEpisodeLinks(epHtml);
            const selected = episodes.find((entry) => entry.episode === Number(episode));
            if (!selected) continue;

            for (const link of selected.links) {
                const direct = await resolveHostLink(link.href, episodePage.href);
                if (!direct) continue;
                streams.push(
                    makeStream({
                        title,
                        year,
                        mediaType: 'tv',
                        season,
                        episode,
                        quality: normalizeQuality(section.quality),
                        size: section.size,
                        url: direct
                    })
                );
                break;
            }
        } catch (error) {
            log(`TV section failed: ${error.message}`);
        }
    }
    return streams;
}

async function getVegaMoviesStreams(
    tmdbId,
    mediaType = 'movie',
    seasonNum = null,
    episodeNum = null,
    titleHint = null,
    yearHint = null,
    imdbId = null
) {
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
        let info = { title: titleHint, year: yearHint };
        if (!info.title) info = await getTmdbInfo(tmdbId, mediaType);
        if (!info.title) return [];

        const base = await getBaseUrl();
        const queries = [info.title];
        if (info.year) queries.push(`${info.title} ${info.year}`);
        if (imdbId) queries.push(imdbId);

        const hits = await searchPosts(base, queries);
        const post = pickPost(hits, info.title, info.year, mediaType, season);
        if (!post) {
            log('no matching post');
            return [];
        }

        const streams = isMovie
            ? await movieStreams(post, base, info.title, info.year)
            : await tvStreams(post, base, info.title, info.year, season, episode);

        const unique = [];
        const seen = new Set();
        for (const stream of streams) {
            if (seen.has(stream.url)) continue;
            seen.add(stream.url);
            unique.push(stream);
        }
        unique.sort((a, b) => qualityValue(b.quality) - qualityValue(a.quality));
        log(`streams: ${unique.length}`);
        return unique;
    } catch (error) {
        log(`error: ${error.message}`);
        return [];
    }
}

module.exports = {
    getVegaMoviesStreams,
    _extractFastdlDirect: extractFastdlDirect,
    _extractSize: extractSize,
    _makeStream: makeStream,
    _normalizeQuality: normalizeQuality,
    _normalizeTitle: normalizeTitle,
    _parseEpisodeLinks: parseEpisodeLinks,
    _parseSections: parseSections,
    _pickPost: pickPost,
    _qualityValue: qualityValue
};
