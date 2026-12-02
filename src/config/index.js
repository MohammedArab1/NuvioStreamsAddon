/**
 * Central application configuration.
 *
 * Values are read from the environment once and validated. Production requires
 * the security-sensitive secrets; local development can still run without them
 * so tests and offline tooling keep working.
 */

const DEFAULT_PORT = 7777;
const MIN_SECRET_LENGTH = 32;
const BODY_LIMIT_PATTERN = /^\d+(?:b|kb|mb)$/i;

function trim(value) {
    return typeof value === 'string' ? value.trim() : '';
}

function parsePort(raw) {
    if (raw === undefined || raw === null || raw === '') return DEFAULT_PORT;
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 1 || value > 65535) {
        throw new Error(`PORT must be an integer between 1 and 65535 (received ${JSON.stringify(raw)})`);
    }
    return value;
}

function parseTrustProxy(raw) {
    const value = trim(raw);
    if (!value) return 'loopback';
    if (value === 'true') {
        throw new Error('TRUST_PROXY=true is unsafe; use a hop count, "loopback", or a trusted proxy list');
    }
    if (/^\d+$/.test(value)) return Number(value);
    return value;
}

function normalizeBaseUrl(raw) {
    const value = trim(raw);
    if (!value) return '';
    let parsed;
    try {
        parsed = new URL(value);
    } catch (error) {
        throw new Error('PUBLIC_BASE_URL must be an absolute http(s) URL', { cause: error });
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('PUBLIC_BASE_URL must use http or https');
    }
    return parsed.href.replace(/\/+$/, '');
}

function parseBodyLimit(raw) {
    const value = trim(raw) || '64kb';
    if (!BODY_LIMIT_PATTERN.test(value)) {
        throw new Error('REQUEST_BODY_LIMIT must look like "64kb" or "1mb"');
    }
    return value;
}

function loadConfig(env = process.env) {
    const nodeEnv = trim(env.NODE_ENV) || 'development';
    const isProduction = nodeEnv === 'production';
    const config = {
        nodeEnv,
        isProduction,
        port: parsePort(env.PORT),
        trustProxy: parseTrustProxy(env.TRUST_PROXY),
        bodyLimit: parseBodyLimit(env.REQUEST_BODY_LIMIT),
        publicBaseUrl: normalizeBaseUrl(env.PUBLIC_BASE_URL),
        addonAccessKey: trim(env.ADDON_ACCESS_KEY),
        hlsProxySecret: trim(env.HLS_PROXY_SECRET),
        allowUnauthenticated: trim(env.ALLOW_UNAUTHENTICATED).toLowerCase() === 'true',
        tmdbApiKey: trim(env.TMDB_API_KEY),
        warnings: []
    };

    if (config.isProduction) {
        if (!config.hlsProxySecret) {
            throw new Error('HLS_PROXY_SECRET is required in production');
        }
        if (config.hlsProxySecret.length < MIN_SECRET_LENGTH) {
            throw new Error(`HLS_PROXY_SECRET must be at least ${MIN_SECRET_LENGTH} characters in production`);
        }
        if (!config.addonAccessKey && !config.allowUnauthenticated) {
            throw new Error(
                'ADDON_ACCESS_KEY is required in production; set ALLOW_UNAUTHENTICATED=true to intentionally disable auth'
            );
        }
        if (config.addonAccessKey && config.addonAccessKey.length < MIN_SECRET_LENGTH) {
            throw new Error(`ADDON_ACCESS_KEY must be at least ${MIN_SECRET_LENGTH} characters in production`);
        }
    }

    if (config.addonAccessKey && config.addonAccessKey.length < MIN_SECRET_LENGTH) {
        config.warnings.push(`ADDON_ACCESS_KEY is shorter than ${MIN_SECRET_LENGTH} characters`);
    }
    if (config.isProduction && !config.tmdbApiKey) {
        config.warnings.push('TMDB_API_KEY is not set; TMDB-dependent providers will not work');
    }

    return Object.freeze(config);
}

let cachedConfig = null;

function getConfig() {
    if (!cachedConfig) cachedConfig = loadConfig();
    return cachedConfig;
}

function resetConfigForTests() {
    cachedConfig = null;
}

module.exports = {
    DEFAULT_PORT,
    MIN_SECRET_LENGTH,
    getConfig,
    loadConfig,
    resetConfigForTests
};
