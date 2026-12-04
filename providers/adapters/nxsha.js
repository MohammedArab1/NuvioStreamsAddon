const { getNxshaStreams } = require('../nxsha');

module.exports = {
    id: 'nxsha',
    name: 'Nxsha',
    supports: { movie: true, tv: true },
    requiresTitle: false,
    getStreams(context) {
        return getNxshaStreams(
            context.tmdbId,
            context.mediaType,
            context.seasonNum,
            context.episodeNum,
            context.title || null,
            context.year || null
        );
    }
};
