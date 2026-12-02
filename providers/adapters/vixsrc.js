const { getVixsrcStreams } = require('../vixsrc');

module.exports = {
    id: 'vixsrc',
    name: 'Vixsrc',
    supports: { movie: true, tv: true },
    requiresTitle: false,
    getStreams(context) {
        return getVixsrcStreams(context.tmdbId, context.mediaType, context.seasonNum, context.episodeNum);
    }
};
