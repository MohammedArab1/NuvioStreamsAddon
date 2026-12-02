const { getUHDMoviesStreams } = require('../uhdmovies');

module.exports = {
    id: 'uhdmovies',
    name: 'UHDMovies',
    supports: { movie: true, tv: true },
    requiresTitle: false,
    getStreams(context) {
        return getUHDMoviesStreams(context.tmdbId, context.mediaType, context.seasonNum, context.episodeNum);
    }
};
