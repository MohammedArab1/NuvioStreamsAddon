const { getTopMoviesStreams } = require('../topmovies');

module.exports = {
    id: 'topmovies',
    name: 'TopMovies',
    supports: { movie: true, tv: false },
    requiresTitle: false,
    getStreams(context) {
        return getTopMoviesStreams(context.tmdbId, context.mediaType);
    }
};
