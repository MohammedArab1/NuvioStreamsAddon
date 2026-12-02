const { getMoviesDriveStreams } = require('../moviesdrive');

module.exports = {
    id: 'moviesdrive',
    name: 'MoviesDrive',
    supports: { movie: true, tv: true },
    requiresTitle: false,
    getStreams(context) {
        return getMoviesDriveStreams(context.tmdbId, context.mediaType, context.seasonNum, context.episodeNum);
    }
};
