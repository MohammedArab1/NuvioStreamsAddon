const { getMovieBoxStreams } = require('../moviebox');

module.exports = {
    id: 'moviebox',
    name: 'MovieBox',
    supports: { movie: true, tv: true },
    requiresTitle: false,
    getStreams(context) {
        return getMovieBoxStreams(context.tmdbId, context.mediaType, context.seasonNum, context.episodeNum);
    }
};
