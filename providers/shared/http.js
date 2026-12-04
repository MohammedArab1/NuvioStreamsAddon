/**
 * Shared outbound HTTP helpers for provider modules.
 *
 * Keeps timeouts, user agents, referers, response-size limits, and error
 * masking consistent. Private/loopback targets are rejected before a request.
 */

const logger = require('../../src/logger');
const { assertHttpUrl } = require('../../src/net/urlSafety');

const DEFAULT_TIMEOUT_MS = 15000;
const DEFAULT_MAX_BYTES = 8 * 1024 * 1024;
const DEFAULT_USER_AGENT =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

function maskUrl(url) {
    return logger.maskText(url);
}

async function fetchText(url, options = {}) {
    const target = assertHttpUrl(url).href;
    const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
    const maxBytes = options.maxBytes || DEFAULT_MAX_BYTES;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const headers = {
        'User-Agent': options.userAgent || DEFAULT_USER_AGENT,
        Accept: options.accept || '*/*',
        ...(options.headers || {})
    };
    if (options.referer) headers.Referer = options.referer;

    try {
        const response = await fetch(target, {
            method: options.method || 'GET',
            redirect: options.redirect || 'follow',
            signal: controller.signal,
            headers,
            ...(options.body ? { body: options.body } : {})
        });

        if (!response.ok) {
            const error = new Error(
                `HTTP ${response.status} ${response.statusText} for ${maskUrl(target)}`
            );
            error.status = response.status;
            throw error;
        }

        const contentLength = Number(response.headers.get('content-length') || 0);
        if (contentLength > maxBytes) {
            throw new Error(`Response too large (${contentLength} bytes) for ${maskUrl(target)}`);
        }

        const text = await response.text();
        if (Buffer.byteLength(text, 'utf8') > maxBytes) {
            throw new Error(`Response too large for ${maskUrl(target)}`);
        }
        return text;
    } catch (error) {
        if (error.name === 'AbortError') {
            throw new Error(`Request timed out after ${timeoutMs}ms for ${maskUrl(target)}`, {
                cause: error
            });
        }
        throw error;
    } finally {
        clearTimeout(timer);
    }
}

async function fetchJson(url, options = {}) {
    const text = await fetchText(url, {
        ...options,
        accept: options.accept || 'application/json',
        headers: {
            Accept: 'application/json',
            ...(options.headers || {})
        }
    });

    try {
        return JSON.parse(text);
    } catch (error) {
        throw new Error(`Invalid JSON from ${maskUrl(url)}: ${error.message}`, { cause: error });
    }
}

module.exports = {
    DEFAULT_MAX_BYTES,
    DEFAULT_TIMEOUT_MS,
    DEFAULT_USER_AGENT,
    fetchJson,
    fetchText,
    maskUrl
};
