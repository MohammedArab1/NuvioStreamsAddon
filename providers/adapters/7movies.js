const { get7MoviesStreams } = require('../7movies');

module.exports = {
    id: '7movies',
    name: '7Movies',
    supports: { movie: true, tv: true },
    requiresTitle: false,
    getStreams(context) {
        return get7MoviesStreams(
            context.tmdbId,
            context.mediaType,
            context.seasonNum,
            context.episodeNum,
            context.title || null,
            context.year || null
        );
    }
};
