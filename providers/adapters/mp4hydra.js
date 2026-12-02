const { getMP4HydraStreams } = require('../MP4Hydra');

module.exports = {
    id: 'mp4hydra',
    name: 'MP4Hydra',
    supports: { movie: true, tv: true },
    requiresTitle: false,
    getStreams(context) {
        return getMP4HydraStreams(context.tmdbId, context.mediaType, context.seasonNum, context.episodeNum);
    }
};
