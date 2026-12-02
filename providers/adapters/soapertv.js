const { getSoaperTvStreams } = require('../soapertv');

module.exports = {
    id: 'soapertv',
    name: 'SoaperTV',
    supports: { movie: true, tv: true },
    requiresTitle: false,
    getStreams(context) {
        return getSoaperTvStreams(context.tmdbId, context.mediaType, context.seasonNum, context.episodeNum);
    }
};
