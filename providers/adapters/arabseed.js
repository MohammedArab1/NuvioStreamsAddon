const { getArabSeedStreams } = require('../arabseed');

module.exports = {
    id: 'arabseed',
    name: 'ArabSeed',
    supports: { movie: true, tv: true },
    requiresTitle: false,
    getStreams(context) {
        return getArabSeedStreams(
            context.tmdbId,
            context.mediaType,
            context.seasonNum,
            context.episodeNum,
            context.title || null
        );
    }
};
