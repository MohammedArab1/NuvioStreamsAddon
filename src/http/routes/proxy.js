const express = require('express');
const hlsProxy = require('../../../utils/hlsProxy');
const { proxyLimiter } = require('../middleware/rateLimit');

function createProxyRouter() {
    const router = express.Router();
    router.use('/proxy', proxyLimiter);

    const handleVidzeeProxy = (req, res) => hlsProxy.handleRequest(req, res, 'vidzee');
    router.get('/proxy/vidzee', handleVidzeeProxy);
    router.get('/proxy/vidzee/:file', handleVidzeeProxy);
    router.head('/proxy/vidzee', handleVidzeeProxy);
    router.head('/proxy/vidzee/:file', handleVidzeeProxy);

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

    return router;
}

module.exports = {
    createProxyRouter
};
