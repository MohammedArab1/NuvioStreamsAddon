const { getVegaMoviesStreams } = require('../vegamovies');

module.exports = {
    id: 'vegamovies',
    name: 'VegaMovies',
    supports: { movie: true, tv: true },
    requiresTitle: false,
    getStreams(context) {
        return getVegaMoviesStreams(
            context.tmdbId,
            context.mediaType,
            context.seasonNum,
            context.episodeNum,
            context.title || null,
            context.year || null,
            context.imdbId || null
        );
    }
};
