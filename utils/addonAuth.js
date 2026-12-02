/**
 * Stremio addon access-key support.
 *
 * Stremio's SDK config pattern encodes user configuration as a URL path
 * segment:
 *
 *   /<encodeURIComponent(JSON.stringify(config))>/manifest.json
 *   /<encoded-config>/stream/...
 *
 * This module keeps the parsing and comparison logic testable and independent
 * of Express.
 */

const crypto = require('crypto');
const {
    assertSafeObject,
    isPlainObject,
    MAX_CONFIG_LENGTH
} = require('../src/http/validation');

function getConfiguredKey() {
    return String(process.env.ADDON_ACCESS_KEY || '').trim();
}

function isAuthEnabled() {
    return getConfiguredKey().length > 0;
}

function normalizeKey(value) {
    return typeof value === 'string' ? value.trim() : '';
}

function constantTimeEqual(a, b) {
    const left = Buffer.from(String(a || ''), 'utf8');
    const right = Buffer.from(String(b || ''), 'utf8');
    if (left.length !== right.length) return false;
    return crypto.timingSafeEqual(left, right);
}

function isValidAccessKey(value) {
    if (!isAuthEnabled()) return true;
    const provided = normalizeKey(value);
    if (!provided) return false;
    return constantTimeEqual(provided, getConfiguredKey());
}

function parseSdkConfigFromPath(pathname) {
    const path = String(pathname || '');
    if (path.length > MAX_CONFIG_LENGTH * 4) return null;

    const segments = path.split('/').filter(Boolean);

    for (const segment of segments) {
        const candidates = [segment];
        try {
            candidates.push(decodeURIComponent(segment));
        } catch (_) {
            // Ignore malformed percent-encoding.
        }

        for (const candidate of candidates) {
            const value = String(candidate || '').trim();
            if (value.length > MAX_CONFIG_LENGTH) continue;
            if (!value.startsWith('{') || !value.endsWith('}')) continue;

            try {
                const parsed = JSON.parse(value);
                if (!isPlainObject(parsed)) continue;
                assertSafeObject(parsed);
                return parsed;
            } catch (_) {
                // Not a valid or safe JSON config segment.
            }
        }
    }

    return null;
}

function getAccessKeyFromPath(pathname) {
    const config = parseSdkConfigFromPath(pathname);
    return config && typeof config.key === 'string' ? config.key : '';
}

function maskSdkConfigPath(value) {
    return String(value || '')
        // Encoded or decoded JSON config segments, with or without a leading slash.
        .replace(/(?:%7B|\{)[^/]*(?:%7D|\})/gi, '[MASKED_CONFIG]')
        // Legacy/manual key path and query forms.
        .replace(/([?&/]key=)[^&/]+/gi, '$1[MASKED]')
        .replace(/([?&]cookie=)[^&]+/gi, '$1[MASKED]')
        .replace(/([?&]cookies=)[^&]+/gi, '$1[MASKED]')
        .replace(/([?&]scraper_api_key=)[^&]+/gi, '$1[MASKED]');
}

module.exports = {
    getConfiguredKey,
    getAccessKeyFromPath,
    isAuthEnabled,
    isValidAccessKey,
    maskSdkConfigPath,
    parseSdkConfigFromPath
};
