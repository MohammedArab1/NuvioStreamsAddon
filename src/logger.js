/**
 * Minimal structured logger with secret redaction.
 *
 * This is intentionally small: Phase 3 moves request logging to a dedicated
 * middleware. The important guarantee is that capability URLs, cookies, tokens,
 * and signed proxy parameters are masked before they reach stdout.
 */

const addonAuth = require('../utils/addonAuth');

const SECRET_KEYS = new Set([
    'accesskey',
    'addonaccesskey',
    'authorization',
    'chosenfebboxbasecookieforrequest',
    'cookie',
    'cookies',
    'hlsproxysecret',
    'key',
    'password',
    'scraper_api_key',
    'sdkconfig',
    'secret',
    'token',
    'uitoken'
]);

const SECRET_QUERY_PATTERN = /([?&](?:key|cookie|cookies|token|ui|scraper_api_key|seed|s|r|u)=)[^&\s/]+/gi;

function maskText(value) {
    const text = String(value ?? '');
    return addonAuth.maskSdkConfigPath(text).replace(SECRET_QUERY_PATTERN, '$1[MASKED]');
}

function isSecretKey(key) {
    return SECRET_KEYS.has(String(key || '').toLowerCase());
}

function redact(value, depth = 0) {
    if (depth > 6) return '[DEPTH_LIMIT]';
    if (value === null || value === undefined) return value;

    if (typeof value === 'string') return maskText(value);
    if (typeof value === 'number' || typeof value === 'boolean') return value;
    if (value instanceof Error) {
        return {
            name: value.name,
            message: maskText(value.message),
            code: value.code
        };
    }
    if (Array.isArray(value)) {
        return value.map((entry) => redact(entry, depth + 1));
    }
    if (typeof value === 'object') {
        const result = {};
        for (const [key, entry] of Object.entries(value)) {
            if (isSecretKey(key)) {
                if (Array.isArray(entry)) {
                    result[key] = `[${entry.length} redacted]`;
                } else {
                    result[key] = entry ? '[REDACTED]' : entry;
                }
            } else {
                result[key] = redact(entry, depth + 1);
            }
        }
        return result;
    }
    return '[UNSERIALIZABLE]';
}

function emit(level, args) {
    console[level](...args.map((arg) => (typeof arg === 'string' ? maskText(arg) : redact(arg))));
}

module.exports = {
    debug: (...args) => emit('debug', args),
    info: (...args) => emit('log', args),
    warn: (...args) => emit('warn', args),
    error: (...args) => emit('error', args),
    maskText,
    redact
};
