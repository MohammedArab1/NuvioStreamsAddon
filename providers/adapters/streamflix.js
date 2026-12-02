const { getStreamFlixStreams } = require('../streamflix');

module.exports = {
    id: 'streamflix',
    name: 'StreamFlix',
    supports: { movie: true, tv: false },
    requiresTitle: false,
    getStreams(context) {
        return getStreamFlixStreams(
            context.tmdbId,
            context.mediaType,
            context.seasonNum,
            context.episodeNum,
            context.title || null,
            context.year || null
        );
    }
};
