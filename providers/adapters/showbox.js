const { getStreamsFromTmdbId } = require('../Showbox');

module.exports = {
    id: 'showbox',
    name: 'ShowBox',
    supports: { movie: true, tv: true },
    requiresTitle: false,
    getStreams(context) {
        return getStreamsFromTmdbId(
            context.mediaType,
            context.tmdbId,
            context.seasonNum,
            context.episodeNum,
            context.region,
            context.cookies,
            context.scraperApiKey
        );
    }
};
