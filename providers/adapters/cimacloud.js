const { getCimaCloudStreams } = require('../cimacloud');

module.exports = {
    id: 'cimacloud',
    name: 'CimaCloud',
    supports: { movie: true, tv: true },
    requiresTitle: false,
    getStreams(context) {
        return getCimaCloudStreams(context.tmdbId, context.mediaType, context.seasonNum, context.episodeNum);
    }
};
