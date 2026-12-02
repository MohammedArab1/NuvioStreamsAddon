/**
 * Stremio stream object normalization.
 *
 * Providers have historically returned slightly different shapes. Keep the
 * protocol-facing invariants in one place: a playable locator, a name/title,
 * and `notWebReady` whenever proxy headers are supplied.
 */

function hasPlayableLocator(stream) {
    return Boolean(
        stream && (stream.url || stream.ytId || stream.infoHash || stream.nzbUrl || stream.rarUrls || stream.zipUrls)
    );
}

function normalizeStream(stream) {
    if (!hasPlayableLocator(stream)) return null;

    const normalized = { ...stream };
    normalized.name = normalized.name || 'Unknown provider';
    normalized.title = normalized.title || normalized.name;

    if (normalized.behaviorHints && normalized.behaviorHints.proxyHeaders) {
        normalized.behaviorHints = {
            ...normalized.behaviorHints,
            notWebReady: true
        };
    }

    return normalized;
}

function normalizeStreams(streams) {
    if (!Array.isArray(streams)) return [];
    return streams.map(normalizeStream).filter(Boolean);
}

module.exports = {
    hasPlayableLocator,
    normalizeStream,
    normalizeStreams
};
