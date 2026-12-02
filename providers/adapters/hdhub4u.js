const { getHDHub4uStreams } = require('../hdhub4u');

module.exports = {
    id: 'hdhub4u',
    name: 'HDHub4u',
    supports: { movie: true, tv: true },
    requiresTitle: true,
    getStreams(context) {
        return getHDHub4uStreams(
            context.tmdbId,
            context.mediaType,
            context.title,
            context.year,
            context.seasonNum,
            context.episodeNum
        );
    }
};
