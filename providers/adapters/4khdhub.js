const { get4KHDHubStreams } = require('../4khdhub');

module.exports = {
    id: '4khdhub',
    name: '4KHDHub',
    supports: { movie: true, tv: true },
    requiresTitle: false,
    getStreams(context) {
        return get4KHDHubStreams(context.tmdbId, context.mediaType, context.seasonNum, context.episodeNum);
    }
};
