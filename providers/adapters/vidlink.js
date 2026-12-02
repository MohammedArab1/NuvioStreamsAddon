const { getVidLinkStreams } = require('../vidlink');

module.exports = {
    id: 'vidlink',
    name: 'VidLink',
    supports: { movie: true, tv: true },
    requiresTitle: false,
    getStreams(context) {
        return getVidLinkStreams(
            context.tmdbId,
            context.mediaType,
            context.seasonNum,
            context.episodeNum,
            context.title || null,
            context.year || null
        );
    }
};
