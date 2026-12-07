const express = require('express');
const dashProxy = require('../../../utils/dashProxy');
const hlsProxy = require('../../../utils/hlsProxy');
const mediaProxy = require('../../../utils/mediaProxy');
const { proxyLimiter } = require('../middleware/rateLimit');

function createProxyRouter() {
    const router = express.Router();
    router.use('/proxy', proxyLimiter);

    const handleVidzeeProxy = (req, res) => hlsProxy.handleRequest(req, res, 'vidzee');
    router.get('/proxy/vidzee', handleVidzeeProxy);
    router.get('/proxy/vidzee/:file', handleVidzeeProxy);
    router.head('/proxy/vidzee', handleVidzeeProxy);
    router.head('/proxy/vidzee/:file', handleVidzeeProxy);

    router.get('/proxy/akwam', mediaProxy.handleRequest);
    router.get('/proxy/akwam/:file', mediaProxy.handleRequest);
    router.head('/proxy/akwam', mediaProxy.handleRequest);
    router.head('/proxy/akwam/:file', mediaProxy.handleRequest);

    const handleArabSeedProxy = (req, res) => mediaProxy.handleRequest(req, res, 'arabseed');
    router.get('/proxy/arabseed', handleArabSeedProxy);
    router.get('/proxy/arabseed/:file', handleArabSeedProxy);
    router.head('/proxy/arabseed', handleArabSeedProxy);
    router.head('/proxy/arabseed/:file', handleArabSeedProxy);

    router.get('/proxy/vidlink/manifest', dashProxy.handleRequest);
    router.get('/proxy/vidlink/segment', dashProxy.handleRequest);
    router.head('/proxy/vidlink/manifest', dashProxy.handleRequest);
    router.head('/proxy/vidlink/segment', dashProxy.handleRequest);

    const handleCastleProxy = (req, res) => hlsProxy.handleRequest(req, res, 'castle');
    router.get('/proxy/castle', handleCastleProxy);
    router.get('/proxy/castle/:file', handleCastleProxy);
    router.head('/proxy/castle', handleCastleProxy);
    router.head('/proxy/castle/:file', handleCastleProxy);

    const handleCimacloudProxy = (req, res) => hlsProxy.handleRequest(req, res, 'cimacloud');
    router.get('/proxy/cimacloud', handleCimacloudProxy);
    router.get('/proxy/cimacloud/:file', handleCimacloudProxy);
    router.head('/proxy/cimacloud', handleCimacloudProxy);
    router.head('/proxy/cimacloud/:file', handleCimacloudProxy);

    const handleVidsrcProxy = (req, res) => hlsProxy.handleRequest(req, res, 'vidsrc');
    router.get('/proxy/vidsrc', handleVidsrcProxy);
    router.get('/proxy/vidsrc/:file', handleVidsrcProxy);
    router.head('/proxy/vidsrc', handleVidsrcProxy);
    router.head('/proxy/vidsrc/:file', handleVidsrcProxy);

    const handleVidRockProxy = (req, res) => hlsProxy.handleRequest(req, res, 'vidrock');
    router.get('/proxy/vidrock', handleVidRockProxy);
    router.get('/proxy/vidrock/:file', handleVidRockProxy);
    router.head('/proxy/vidrock', handleVidRockProxy);
    router.head('/proxy/vidrock/:file', handleVidRockProxy);

    const handleMovyProxy = (req, res) => hlsProxy.handleRequest(req, res, 'movy');
    router.get('/proxy/movy', handleMovyProxy);
    router.get('/proxy/movy/:file', handleMovyProxy);
    router.head('/proxy/movy', handleMovyProxy);
    router.head('/proxy/movy/:file', handleMovyProxy);

    const handleNxshaProxy = (req, res) => hlsProxy.handleRequest(req, res, 'nxsha');
    router.get('/proxy/nxsha', handleNxshaProxy);
    router.get('/proxy/nxsha/:file', handleNxshaProxy);
    router.head('/proxy/nxsha', handleNxshaProxy);
    router.head('/proxy/nxsha/:file', handleNxshaProxy);

    const handleNocturneProxy = (req, res) => hlsProxy.handleRequest(req, res, 'nocturne');
    router.get('/proxy/nocturne', handleNocturneProxy);
    router.get('/proxy/nocturne/:file', handleNocturneProxy);
    router.head('/proxy/nocturne', handleNocturneProxy);
    router.head('/proxy/nocturne/:file', handleNocturneProxy);

    return router;
}

module.exports = {
    createProxyRouter
};
