const { getNocturneStreams } = require('../nocturne');

module.exports = {
    id: 'nocturne',
    name: 'Nocturne',
    supports: { movie: true, tv: true },
    requiresTitle: false,
    getStreams(context) {
        return getNocturneStreams(
            context.tmdbId,
            context.mediaType,
            context.seasonNum,
            context.episodeNum,
            context.title || null,
            context.year || null
        );
    }
};
