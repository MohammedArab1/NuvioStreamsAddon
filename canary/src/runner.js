'use strict';

const { performance } = require('node:perf_hooks');

const { playbackCheck } = require('./playback');
const { hostOf, isHttpUrl, isPlaceholderStream, qualityFrom, qualityValue, redactText } = require('./util');

function streamUrl(config, provider, testCase) {
    const mediaId =
        testCase.type === 'series' ? `${testCase.imdbId}:${testCase.season}:${testCase.episode}` : testCase.imdbId;
    const resource = testCase.type === 'series' ? 'series' : 'movie';
    const url = new URL(`/stream/${resource}/${encodeURIComponent(mediaId)}.json`, `${config.addonUrl}/`);
    url.searchParams.set('key', config.accessKey);
    url.searchParams.set('providers', provider.id);
    return url.href;
}

function providerAliases(provider) {
    return new Set(
        [provider.id, provider.label, ...(provider.aliases || [])]
            .filter(Boolean)
            .map((value) => String(value).toLowerCase())
    );
}

function streamMatchesProvider(stream, provider) {
    const aliases = providerAliases(provider);
    const streamProvider = String(stream.provider || '').toLowerCase();
    if (streamProvider) return aliases.has(streamProvider);

    const text = `${stream.name || ''} ${stream.title || ''}`.toLowerCase();
    return [...aliases].some((alias) => text.includes(alias));
}

function selectStreams(streams, provider, config) {
    const matching = (Array.isArray(streams) ? streams : [])
        .filter((stream) => stream && isHttpUrl(stream.url))
        .filter((stream) => !isPlaceholderStream(stream))
        .filter((stream) => streamMatchesProvider(stream, provider));
    const selected = matching
        .map((stream) => ({
            ...stream,
            quality: qualityFrom(`${stream.name || ''} ${stream.title || ''}`)
        }))
        .sort((a, b) => qualityValue(b.quality) - qualityValue(a.quality));

    const seen = new Set();
    const unique = [];
    for (const stream of selected) {
        if (seen.has(stream.url)) continue;
        seen.add(stream.url);
        unique.push(stream);
        if (unique.length >= config.maxStreamsPerCase) break;
    }
    return {
        streams: unique,
        matchingCount: new Set(matching.map((stream) => stream.url)).size
    };
}

async function runCase(config, provider, testCase) {
    const startedAt = performance.now();
    const base = {
        providerId: provider.id,
        providerLabel: provider.label,
        caseId: testCase.id,
        title: testCase.title || testCase.id
    };

    const headers = {
        Accept: 'application/json',
        'User-Agent': config.userAgent,
        'X-Canary': '1'
    };
    if (config.canaryOrigin) headers['X-Canary-Origin'] = config.canaryOrigin;

    let response;
    try {
        response = await fetch(streamUrl(config, provider, testCase), {
            headers,
            signal: AbortSignal.timeout(config.addonTimeoutMs)
        });
    } catch (error) {
        return {
            ...base,
            status: 'fail',
            errorClass: error.name === 'TimeoutError' ? 'timeout' : 'addon_request',
            message: redactText(error.message),
            latencyMs: Math.round(performance.now() - startedAt)
        };
    }

    const latencyMs = Math.round(performance.now() - startedAt);
    if (!response.ok) {
        return {
            ...base,
            status: 'fail',
            errorClass: response.status === 429 ? 'rate_limited' : `http_${response.status}`,
            message: `addon returned HTTP ${response.status}`,
            latencyMs
        };
    }

    let body;
    try {
        body = await response.json();
    } catch (_) {
        return {
            ...base,
            status: 'fail',
            errorClass: 'invalid_json',
            message: 'addon returned invalid JSON',
            latencyMs
        };
    }

    const { streams, matchingCount } = selectStreams(body.streams, provider, config);
    if (streams.length === 0) {
        return {
            ...base,
            status: 'no_streams',
            errorClass: 'no_streams',
            message: 'provider returned no usable streams',
            latencyMs,
            streamCount: 0
        };
    }

    let lastFailure = null;
    let skipped = null;
    for (const stream of streams) {
        const result = await playbackCheck(stream.url, config, {
            headers: stream.behaviorHints?.proxyHeaders?.request
        });
        if (result.status === 'pass') {
            return {
                ...base,
                status: 'pass',
                quality: stream.quality,
                host: hostOf(stream.url),
                streamCount: matchingCount,
                latencyMs: Math.round(performance.now() - startedAt),
                playback: {
                    duration: result.duration,
                    hasAudio: result.hasAudio,
                    hasVideo: result.hasVideo,
                    format: result.format
                }
            };
        }
        if (result.status === 'skipped') {
            skipped = result;
            continue;
        }
        lastFailure = result;
    }

    if (skipped && !lastFailure) {
        return {
            ...base,
            status: 'skipped',
            errorClass: skipped.reason || 'playback_skipped',
            message: 'playback tooling cannot test this stream',
            latencyMs: Math.round(performance.now() - startedAt),
            streamCount: matchingCount
        };
    }

    return {
        ...base,
        status: 'fail',
        errorClass: lastFailure?.errorClass || 'playback',
        message: redactText(lastFailure?.message || 'playback failed'),
        quality: streams[0]?.quality || null,
        host: hostOf(streams[0]?.url),
        streamCount: matchingCount,
        latencyMs: Math.round(performance.now() - startedAt)
    };
}

async function runAll(config, providers) {
    const providerTasks = [];
    for (const provider of providers) {
        if (config.providerFilter && provider.id !== config.providerFilter) continue;

        const cases = provider.cases.filter((testCase) => {
            if (!config.caseFilter) return true;
            return testCase.id === config.caseFilter || `${provider.id}/${testCase.id}` === config.caseFilter;
        });
        if (cases.length > 0) providerTasks.push({ provider, cases });
    }

    const results = [];
    let cursor = 0;
    async function worker() {
        while (cursor < providerTasks.length) {
            const index = cursor;
            cursor += 1;
            const { provider, cases } = providerTasks[index];

            // Run cases for one provider sequentially to avoid rate limits.
            for (const testCase of cases) {
                console.log(`[canary] ${provider.id}/${testCase.id} ...`);
                const result = await runCase(config, provider, testCase);
                console.log(
                    `[canary] ${provider.id}/${testCase.id} ${result.status}` +
                        (result.errorClass ? ` (${result.errorClass})` : '')
                );
                results.push(result);
            }
        }
    }

    const workers = Array.from({ length: Math.min(config.concurrency, Math.max(1, providerTasks.length)) }, () =>
        worker()
    );
    await Promise.all(workers);
    return results;
}

module.exports = {
    providerAliases,
    runAll,
    runCase,
    selectStreams,
    streamMatchesProvider,
    streamUrl
};
