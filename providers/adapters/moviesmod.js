const { getMoviesModStreams } = require('../moviesmod');

module.exports = {
    id: 'moviesmod',
    name: 'MoviesMod',
    supports: { movie: true, tv: true },
    requiresTitle: false,
    getStreams(context) {
        return getMoviesModStreams(context.tmdbId, context.mediaType, context.seasonNum, context.episodeNum);
    }
};
