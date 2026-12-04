/**
 * Registry-driven provider dispatch.
 *
 * The legacy handler had 13 near-identical fetch/cache/retry blocks. This
 * service keeps the provider-specific arguments in `providers/registry.js` and
 * centralizes enable checks, selection, caching, retries, filtering, sorting,
 * error isolation, and timing.
 */

const axios = require('axios');

const logger = require('../logger');
const { PROVIDERS, isProviderEnabled, loadProvider } = require('../../providers/registry');
const { loadAdapter } = require('../../providers/loader');
const { applyAllStreamFilters, parseQuality, parseSize } = require('./streamFilters');

const DEFAULT_TIMEOUT_MS = 45000;
const PROVIDER_LABELS = {
    soapertv: 'Soaper TV'
};
const MOVIE_ONLY = new Set(['topmovies', 'streamflix']);
const RETRY_COUNTS = {
    showbox: 3
};
const USER_SCOPED_CACHE = new Set(['showbox']);

function providerLabel(provider) {
    return PROVIDER_LABELS[provider.id] || provider.name;
}

function formatDuration(ms) {
    if (ms < 1000) return `${ms}ms`;
    const totalSeconds = ms / 1000;
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    let result = '';
    if (minutes > 0) result += `${minutes}m `;
    if (seconds > 0 || minutes === 0) {
        let secondsText = seconds.toFixed(2);
        if (secondsText.endsWith('.00')) secondsText = secondsText.substring(0, secondsText.length - 3);
        result += `${secondsText}s`;
    }
    return result.trim();
}

function shouldFetch(providerId, selectedProviders) {
    if (!selectedProviders) return true;
    return selectedProviders.includes(providerId.toLowerCase());
}

function sortStreams(streams) {
    return streams.sort((a, b) => {
        const qualityA = parseQuality(a.quality);
        const qualityB = parseQuality(b.quality);
        if (qualityB !== qualityA) return qualityB - qualityA;

        const sizeA = parseSize(a.size);
        const sizeB = parseSize(b.size);
        return sizeB - sizeA;
    });
}

function labelStreams(streams, provider) {
    const label = providerLabel(provider);
    return streams.map((stream) => {
        if (provider.id === 'showbox' && stream.provider === 'PStream') return stream;
        return { ...stream, provider: label };
    });
}

function finalizeStreams(streams, provider, context) {
    const label = providerLabel(provider);
    const filtered = applyAllStreamFilters(
        streams,
        label,
        context.minQualities?.[provider.id],
        context.excludeCodecs?.[provider.id]
    );
    return sortStreams(labelStreams(filtered, provider));
}

async function fetchFromExternalProvider(baseUrl, providerName, context) {
    const endpoint = `/api/streams/${providerName.toLowerCase()}/${context.tmdbId}`;
    const url = `${String(baseUrl).replace(/\/$/, '')}${endpoint}`;
    const query = new URLSearchParams({ type: context.mediaType });
    if (context.seasonNum !== null) query.append('season', context.seasonNum);
    if (context.episodeNum !== null) query.append('episode', context.episodeNum);

    const response = await axios.get(`${url}?${query.toString()}`, {
        timeout: 30000,
        maxContentLength: 10 * 1024 * 1024,
        headers: {
            'User-Agent': 'NuvioStreamsAddon/1.0'
        }
    });

    if (response.data && response.data.success) {
        return response.data.streams || [];
    }
    logger.warn('[stream-service] External provider returned an error', {
        provider: providerName,
        error: response.data?.error || 'Unknown error'
    });
    return [];
}

function buildProviderContext(context) {
    return {
        tmdbId: context.tmdbId,
        imdbId: context.imdbId || null,
        mediaType: context.mediaType,
        title: context.title || null,
        year: context.year || null,
        season: context.seasonNum,
        episode: context.episodeNum,
        seasonNum: context.seasonNum,
        episodeNum: context.episodeNum,
        region: context.region || null,
        cookie: context.cookie || null,
        cookies: context.cookies || [],
        scraperApiKey: context.scraperApiKey || null
    };
}

async function fetchOneProvider(provider, context) {
    if (!isProviderEnabled(provider)) {
        logger.info('[stream-service] Skipping disabled provider', { provider: provider.id });
        return [];
    }
    if (!shouldFetch(provider.id, context.selectedProviders)) {
        logger.info('[stream-service] Skipping unselected provider', { provider: provider.id });
        return [];
    }
    if (MOVIE_ONLY.has(provider.id) && context.mediaType !== 'movie') {
        logger.info('[stream-service] Skipping movie-only provider', { provider: provider.id });
        return [];
    }
    if (provider.input === 'imdb' && !context.imdbId) {
        logger.info('[stream-service] Skipping provider without an IMDb ID', { provider: provider.id });
        return [];
    }

    let adapterEntry;
    try {
        adapterEntry = loadAdapter(provider.id);
    } catch (error) {
        logger.warn('[stream-service] Provider adapter failed to load', {
            provider: provider.id,
            error
        });
        return [];
    }

    if (adapterEntry?.adapter.supports && !adapterEntry.adapter.supports[context.mediaType]) {
        logger.info('[stream-service] Skipping unsupported media type', { provider: provider.id });
        return [];
    }

    const label = providerLabel(provider);
    const cacheRegion = USER_SCOPED_CACHE.has(provider.id) ? context.region : null;
    const cacheCookie = USER_SCOPED_CACHE.has(provider.id) ? context.cookie : null;
    const cacheArgs = [
        provider.id,
        context.mediaType,
        context.tmdbId,
        context.seasonNum,
        context.episodeNum,
        cacheRegion,
        cacheCookie
    ];

    const cacheEnabled = Boolean(context.cache) && context.bypassCache !== true;
    const cached = cacheEnabled ? await context.cache.get(...cacheArgs) : null;
    if (cached) {
        logger.info('[stream-service] Cache hit', { provider: label, streams: cached.length });
        return finalizeStreams(cached, provider, context);
    }

    const maxAttempts = RETRY_COUNTS[provider.id] || 1;
    let lastError = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
            const externalUrl = context.externalProviders?.[provider.id];
            let streams;
            if (externalUrl) {
                streams = await fetchFromExternalProvider(externalUrl, provider.id, context);
            } else if (adapterEntry) {
                streams = await adapterEntry.adapter.getStreams(buildProviderContext(context));
            } else {
                const providerModule = loadProvider(provider.id);
                streams = await providerModule.fn(...provider.buildArgs(buildProviderContext(context)));
            }

            if (streams && streams.length > 0) {
                if (cacheEnabled) {
                    await context.cache.save(...cacheArgs.slice(0, 3), streams, 'ok', ...cacheArgs.slice(3));
                }
                logger.info('[stream-service] Provider returned streams', {
                    provider: label,
                    streams: streams.length,
                    attempt
                });
                return finalizeStreams(streams, provider, context);
            }

            logger.info('[stream-service] Provider returned no streams', {
                provider: label,
                attempt,
                maxAttempts
            });
            if (attempt === maxAttempts && cacheEnabled) {
                await context.cache.save(...cacheArgs.slice(0, 3), [], 'failed', ...cacheArgs.slice(3));
            }
        } catch (error) {
            lastError = error;
            logger.warn('[stream-service] Provider fetch failed', {
                provider: label,
                attempt,
                maxAttempts,
                error
            });
            if (attempt === maxAttempts && cacheEnabled) {
                await context.cache.save(...cacheArgs.slice(0, 3), [], 'failed', ...cacheArgs.slice(3));
            }
        }

        if (attempt < maxAttempts) {
            const delayMs = 1000 * Math.pow(2, attempt - 1);
            await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
    }

    if (lastError) {
        logger.warn('[stream-service] Provider exhausted retries', {
            provider: label,
            error: lastError
        });
    }
    return [];
}

async function fetchAllProviderStreams(context) {
    const timeoutMs = context.timeoutMs || DEFAULT_TIMEOUT_MS;
    const providers = {};
    const timings = {};
    let timeoutHandle;

    const tasks = PROVIDERS.map((provider) => {
        const startedAt = Date.now();
        const label = providerLabel(provider);

        return fetchOneProvider(provider, context)
            .then((streams) => {
                providers[provider.id] = streams;
                return streams;
            })
            .catch((error) => {
                providers[provider.id] = [];
                logger.warn('[stream-service] Provider task failed', {
                    provider: label,
                    error
                });
                return [];
            })
            .finally(() => {
                timings[label] = formatDuration(Date.now() - startedAt);
            });
    });

    const timeoutPromise = new Promise((resolve) => {
        timeoutHandle = setTimeout(() => resolve('timeout'), timeoutMs);
        timeoutHandle.unref?.();
    });

    const settled = Promise.allSettled(tasks).then(() => 'done');
    const outcome = await Promise.race([settled, timeoutPromise]);
    clearTimeout(timeoutHandle);

    if (outcome === 'timeout') {
        logger.warn('[stream-service] Provider deadline reached; returning partial results', {
            timeoutMs
        });
        await new Promise((resolve) => setTimeout(resolve, 100));
    }

    return {
        providers,
        timings,
        timedOut: outcome === 'timeout'
    };
}

module.exports = {
    DEFAULT_TIMEOUT_MS,
    fetchAllProviderStreams,
    formatDuration,
    providerLabel
};
