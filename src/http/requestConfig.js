/**
 * Build the per-request configuration from the URL path and query string.
 *
 * This is deliberately independent of Express so it can be tested directly and
 * reused by the Phase 3 route modules.
 */

const addonAuth = require('../../utils/addonAuth');
const logger = require('../logger');
const {
    normalizeCookies,
    normalizeExcludeCodecs,
    normalizeMinQualities,
    normalizeProviders,
    normalizeRegion,
    normalizeScraperApiKey,
    safeDecode
} = require('./validation');

function extractPathParams(pathname) {
    const pathParams = {};
    const path = String(pathname || '');

    if (path === '/manifest.json' || path.endsWith('/manifest.json')) {
        return pathParams;
    }

    const segments = path.split('/').filter(Boolean);
    const streamIndex = segments.indexOf('stream');
    const paramSegments = streamIndex !== -1 ? segments.slice(0, streamIndex) : segments;

    for (const segment of paramSegments) {
        const separator = segment.indexOf('=');
        if (separator <= 0) continue;

        const key = segment.slice(0, separator);
        const value = segment.slice(separator + 1);
        if (key && value) pathParams[key] = value;
    }

    return pathParams;
}

function firstValue(value) {
    return Array.isArray(value) ? value[0] : value;
}

function readParam(pathParams, query, key) {
    return pathParams[key] !== undefined ? pathParams[key] : firstValue(query[key]);
}

function normalizeCanaryOrigin(value) {
    try {
        const parsed = new URL(String(value));
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
        if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(parsed.hostname)) return null;
        if (parsed.username || parsed.password || parsed.search || parsed.hash) return null;
        return parsed.origin;
    } catch (_) {
        return null;
    }
}

function parseRequestConfig({ pathname, query = {}, headers = {} } = {}) {
    const sdkConfig = addonAuth.parseSdkConfigFromPath(pathname);
    const pathParams = extractPathParams(pathname);
    const config = {};

    if (sdkConfig) {
        config.sdkConfig = sdkConfig;
    }

    const accessKey = readParam(pathParams, query, 'key') || (sdkConfig && sdkConfig.key);
    if (accessKey) {
        config.accessKey = safeDecode(accessKey, { field: 'key', maxLength: 4096 });
    }
    config.authorized = addonAuth.isValidAccessKey(config.accessKey);

    if (String(headers['x-canary'] || '') === '1') {
        config.bypassCache = true;
        const canaryOrigin = normalizeCanaryOrigin(headers['x-canary-origin']);
        if (canaryOrigin && config.authorized === true) {
            config.canaryOrigin = canaryOrigin;
        }
    }

    const cookie = readParam(pathParams, query, 'cookie');
    if (cookie) {
        config.cookie = safeDecode(cookie, { field: 'cookie', maxLength: 16 * 1024 });
    }

    const region = readParam(pathParams, query, 'region');
    if (region) {
        config.region = normalizeRegion(region);
    }

    const providers = readParam(pathParams, query, 'providers');
    if (providers) {
        config.providers = normalizeProviders(providers);
    }

    const minQualities = readParam(pathParams, query, 'min_qualities');
    if (minQualities) {
        const decoded = safeDecode(minQualities, { field: 'min_qualities', maxLength: 8192 });
        config.minQualities = normalizeMinQualities(decoded);
    }

    const cookies = readParam(pathParams, query, 'cookies');
    if (cookies) {
        const decoded = safeDecode(cookies, { field: 'cookies', maxLength: 64 * 1024 });
        config.cookies = normalizeCookies(decoded);
    }

    const excludeCodecs = readParam(pathParams, query, 'exclude_codecs');
    if (excludeCodecs) {
        const decoded = safeDecode(excludeCodecs, { field: 'exclude_codecs', maxLength: 8192 });
        config.excludeCodecs = normalizeExcludeCodecs(decoded);
    }

    const scraperApiKey = readParam(pathParams, query, 'scraper_api_key');
    if (scraperApiKey) {
        config.scraper_api_key = normalizeScraperApiKey(scraperApiKey);
    }

    return { config, pathParams };
}

function redactConfigForLog(config) {
    return logger.redact(config || {});
}

module.exports = {
    extractPathParams,
    parseRequestConfig,
    redactConfigForLog
};
