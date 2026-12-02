const { getAkwamStreams } = require('../akwam');

module.exports = {
    id: 'akwam',
    name: 'Akwam',
    supports: { movie: true, tv: true },
    requiresTitle: false,
    getStreams(context) {
        return getAkwamStreams(context.tmdbId, context.mediaType, context.seasonNum, context.episodeNum);
    }
};
