const { getStreamContent } = require('../vidsrcextractor');

function normalizeQuality(quality) {
    const value = String(quality || 'Auto');
    if (value.includes('x')) {
        const resolution = value.split('x')[1];
        return resolution ? `${resolution}p` : value;
    }
    return value;
}

function transformResults(results) {
    if (!Array.isArray(results)) return [];

    return results.flatMap((result) => {
        if (!result || !Array.isArray(result.streams)) return [];
        return result.streams.map((stream) => ({
            title: result.name || 'VidSrc Stream',
            url: stream.url,
            quality: normalizeQuality(stream.quality),
            provider: 'VidSrc',
            size: 'Unknown size',
            languages: ['Unknown'],
            subtitles: [],
            headers: result.referer ? { referer: result.referer } : undefined
        }));
    });
}

module.exports = {
    id: 'vidsrc',
    name: 'VidSrc',
    supports: { movie: true, tv: true },
    requiresTitle: false,
    async getStreams(context) {
        if (!context.imdbId) return [];

        const id =
            context.mediaType === 'tv'
                ? `${context.imdbId}:${context.seasonNum}:${context.episodeNum}`
                : context.imdbId;
        const type = context.mediaType === 'movie' ? 'movie' : 'series';
        return transformResults(await getStreamContent(id, type));
    },
    _transformResults: transformResults
};
