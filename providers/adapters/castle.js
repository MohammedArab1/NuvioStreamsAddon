const { getCastleStreams } = require('../castle');

module.exports = {
    id: 'castle',
    name: 'Castle',
    supports: { movie: true, tv: true },
    requiresTitle: false,
    getStreams(context) {
        return getCastleStreams(
            context.tmdbId,
            context.mediaType,
            context.seasonNum,
            context.episodeNum,
            context.title || null,
            context.year || null
        );
    }
};
