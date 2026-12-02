const { getVidZeeStreams } = require('../VidZee');

module.exports = {
    id: 'vidzee',
    name: 'VidZee',
    supports: { movie: true, tv: true },
    requiresTitle: false,
    getStreams(context) {
        return getVidZeeStreams(context.tmdbId, context.mediaType, context.seasonNum, context.episodeNum);
    }
};
