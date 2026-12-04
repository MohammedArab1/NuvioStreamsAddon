'use strict';

function nowIso() {
    return new Date().toISOString();
}

function hostOf(value) {
    try {
        return new URL(String(value)).host;
    } catch (_) {
        return 'unknown-host';
    }
}

function redactUrl(value) {
    try {
        const parsed = new URL(String(value));
        return `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
    } catch (_) {
        return String(value || '').split('?')[0];
    }
}

function redactText(value) {
    return String(value || '')
        .replace(/https?:\/\/[^\s"'<>]+/g, (url) => redactUrl(url))
        .replace(
            /(\b(?:key|token|sign|signature|sig|s|e|u|r|auth|expires|cookie|ui|session|sid)=)[^&;\s"']+/gi,
            '$1***'
        )
        .replace(/(Bearer\s+)[A-Za-z0-9._~+/-]+/gi, '$1***')
        .slice(0, 1000);
}

function qualityFrom(value) {
    const text = String(value || '');
    if (/\b(?:2160p|4k|uhd)\b/i.test(text)) return '4K';
    const match = text.match(/\b(1080p|720p|480p|360p)\b/i);
    return match ? match[1].toLowerCase() : 'unknown';
}

function qualityValue(quality) {
    if (quality === '4K') return 2160;
    if (quality === '1080p') return 1080;
    if (quality === '720p') return 720;
    if (quality === '480p') return 480;
    if (quality === '360p') return 360;
    return 0;
}

function isPlaceholderStream(stream) {
    const name = String(stream?.name || '');
    const url = String(stream?.url || '');
    return /wide content available/i.test(name) || /github\.com\/tapframe\/NuvioStreamsAddon/i.test(url);
}

function isHttpUrl(value) {
    try {
        const parsed = new URL(String(value));
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch (_) {
        return false;
    }
}

module.exports = {
    hostOf,
    isHttpUrl,
    isPlaceholderStream,
    nowIso,
    qualityFrom,
    qualityValue,
    redactText,
    redactUrl
};
