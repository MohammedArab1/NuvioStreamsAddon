/**
 * Input validation helpers for request config and Stremio IDs.
 *
 * These helpers throw `ValidationError` for malformed or oversized input. The
 * HTTP layer decides whether to reject the request or ignore an optional field.
 */

const { ValidationError } = require('../errors');

const MAX_CONFIG_LENGTH = 8192;
const MAX_COOKIE_LENGTH = 16384;
const MAX_COOKIES = 20;
const MAX_PROVIDERS = 32;
const MAX_STREAM_ID_LENGTH = 128;
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const PROVIDER_KEY_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/i;
const REGION_PATTERN = /^[A-Z]{2}$/;
const CODE_LABEL_PATTERN = /^[a-z0-9][a-z0-9+._-]{0,31}$/i;

function isPlainObject(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
}

function assertSafeObject(value, { depth = 0, maxDepth = 8 } = {}) {
    if (depth > maxDepth) {
        throw new ValidationError('Request configuration is nested too deeply');
    }
    if (Array.isArray(value)) {
        for (const entry of value) {
            if (entry && typeof entry === 'object') {
                assertSafeObject(entry, { depth: depth + 1, maxDepth });
            }
        }
        return value;
    }
    if (!isPlainObject(value)) {
        throw new ValidationError('Request configuration must be an object');
    }
    for (const [key, entry] of Object.entries(value)) {
        if (DANGEROUS_KEYS.has(key)) {
            throw new ValidationError('Request configuration contains a forbidden key');
        }
        if (entry && typeof entry === 'object') {
            assertSafeObject(entry, { depth: depth + 1, maxDepth });
        }
    }
    return value;
}

function optionalString(value, { field = 'value', maxLength = MAX_CONFIG_LENGTH } = {}) {
    if (value === undefined || value === null || value === '') return null;
    if (typeof value !== 'string') {
        throw new ValidationError(`${field} must be a string`);
    }
    if (value.length > maxLength) {
        throw new ValidationError(`${field} is too long`);
    }
    return value;
}

function safeDecode(value, { field = 'value', maxLength = MAX_CONFIG_LENGTH } = {}) {
    const text = optionalString(value, { field, maxLength });
    if (text === null) return null;
    try {
        const decoded = decodeURIComponent(text);
        if (decoded.length > maxLength) {
            throw new ValidationError(`${field} is too long`);
        }
        return decoded;
    } catch (error) {
        if (error instanceof ValidationError) throw error;
        throw new ValidationError(`${field} is not valid URL encoding`);
    }
}

function parseJsonObject(value, { field = 'value', maxLength = MAX_CONFIG_LENGTH } = {}) {
    const text = optionalString(value, { field, maxLength });
    if (text === null) return null;
    let parsed;
    try {
        parsed = JSON.parse(text);
    } catch (_) {
        throw new ValidationError(`${field} must be valid JSON`);
    }
    if (!isPlainObject(parsed)) {
        throw new ValidationError(`${field} must be a JSON object`);
    }
    return assertSafeObject(parsed);
}

function normalizeRegion(value) {
    const text = optionalString(value, { field: 'region', maxLength: 8 });
    if (text === null) return null;
    const region = text.toUpperCase();
    if (!REGION_PATTERN.test(region)) {
        throw new ValidationError('region must be a two-letter country code');
    }
    return region;
}

function normalizeProviders(value) {
    const text = optionalString(value, { field: 'providers', maxLength: 1024 });
    if (text === null) return null;
    const providers = text
        .split(',')
        .map((provider) => provider.trim().toLowerCase())
        .filter(Boolean);
    if (providers.length > MAX_PROVIDERS) {
        throw new ValidationError(`providers must contain at most ${MAX_PROVIDERS} entries`);
    }
    if (providers.some((provider) => !PROVIDER_KEY_PATTERN.test(provider))) {
        throw new ValidationError('providers contains an invalid provider id');
    }
    return [...new Set(providers)].join(',');
}

function normalizeMinQualities(value) {
    const parsed = parseJsonObject(value, { field: 'min_qualities' });
    if (parsed === null) return null;

    const result = {};
    for (const [provider, quality] of Object.entries(parsed)) {
        if (!PROVIDER_KEY_PATTERN.test(provider)) continue;
        if (typeof quality !== 'string' && typeof quality !== 'number') continue;
        const text = String(quality).trim();
        if (!text || text.length > 32) continue;
        result[provider.toLowerCase()] = text;
    }
    return result;
}

function normalizeExcludeCodecs(value) {
    const parsed = parseJsonObject(value, { field: 'exclude_codecs' });
    if (parsed === null) return null;

    const result = {};
    for (const [provider, settings] of Object.entries(parsed)) {
        if (!PROVIDER_KEY_PATTERN.test(provider) || !isPlainObject(settings)) continue;
        result[provider.toLowerCase()] = {
            excludeDV: settings.excludeDV === true,
            excludeHDR: settings.excludeHDR === true
        };
    }
    return result;
}

function normalizeCookies(value) {
    const text = optionalString(value, { field: 'cookies', maxLength: 64 * 1024 });
    if (text === null) return null;
    let parsed;
    try {
        parsed = JSON.parse(text);
    } catch (_) {
        throw new ValidationError('cookies must be valid JSON');
    }
    if (!Array.isArray(parsed)) {
        throw new ValidationError('cookies must be an array');
    }
    if (parsed.length > MAX_COOKIES) {
        throw new ValidationError(`cookies must contain at most ${MAX_COOKIES} entries`);
    }
    return parsed
        .filter((cookie) => typeof cookie === 'string')
        .map((cookie) => cookie.trim())
        .filter((cookie) => cookie.length > 0 && cookie.length <= MAX_COOKIE_LENGTH);
}

function normalizeScraperApiKey(value) {
    const text = safeDecode(value, { field: 'scraper_api_key', maxLength: 4096 });
    return text && text.trim() ? text.trim() : null;
}

function validateStreamParams(type, id) {
    if (type !== 'movie' && type !== 'series' && type !== 'tv') {
        throw new ValidationError('Unsupported stream type');
    }
    const streamId = optionalString(id, { field: 'id', maxLength: MAX_STREAM_ID_LENGTH });
    if (!streamId) {
        throw new ValidationError('Stream id is required');
    }
    const valid = /^(?:tt\d{1,10}|tmdb:\d{1,10})(?::\d{1,4}:\d{1,4})?$/.test(streamId);
    if (!valid) {
        throw new ValidationError('Unsupported stream id');
    }
    return { type, id: streamId };
}

function normalizeCodecLabel(value) {
    if (typeof value !== 'string') return null;
    const label = value.trim();
    return CODE_LABEL_PATTERN.test(label) ? label.toUpperCase() : null;
}

module.exports = {
    MAX_CONFIG_LENGTH,
    MAX_COOKIE_LENGTH,
    MAX_COOKIES,
    MAX_STREAM_ID_LENGTH,
    assertSafeObject,
    isPlainObject,
    normalizeCodecLabel,
    normalizeCookies,
    normalizeExcludeCodecs,
    normalizeMinQualities,
    normalizeProviders,
    normalizeRegion,
    normalizeScraperApiKey,
    optionalString,
    parseJsonObject,
    safeDecode,
    validateStreamParams
};
