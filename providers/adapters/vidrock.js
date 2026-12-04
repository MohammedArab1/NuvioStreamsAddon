const { getVidRockStreams } = require('../vidrock');

module.exports = {
    id: 'vidrock',
    name: 'VidRock',
    supports: { movie: true, tv: true },
    requiresTitle: false,
    getStreams(context) {
        return getVidRockStreams(
            context.tmdbId,
            context.mediaType,
            context.seasonNum,
            context.episodeNum,
            context.title || null,
            context.year || null
        );
    }
};
