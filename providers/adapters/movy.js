const { getMovyStreams } = require('../movy');

module.exports = {
    id: 'movy',
    name: 'Movy',
    supports: { movie: true, tv: true },
    requiresTitle: false,
    getStreams(context) {
        return getMovyStreams(
            context.tmdbId,
            context.mediaType,
            context.seasonNum,
            context.episodeNum,
            context.title || null,
            context.year || null
        );
    }
};
