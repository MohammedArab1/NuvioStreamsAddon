const express = require('express');
const path = require('path');

const addonAuth = require('../utils/addonAuth');
const logger = require('./logger');
const { getConfig } = require('./config');
const { authMiddleware } = require('./http/middleware/auth');
const { errorHandler, notFound } = require('./http/middleware/errorHandler');
const { authAbuseLimiter } = require('./http/middleware/rateLimit');
const { createSecurityHeaders } = require('./http/middleware/security');
const { requestContextMiddleware } = require('./http/middleware/requestContext');
const { createApiRouter } = require('./http/routes/api');
const { createConfigureRouter } = require('./http/routes/configure');
const { createManifestRouter } = require('./http/routes/manifest');
const { createProxyRouter } = require('./http/routes/proxy');
const { createStreamRouter } = require('./http/routes/stream');

function createApp(options = {}) {
    const config = options.config || getConfig();
    const addonInterface = options.addonInterface || require('../addon');
    const app = express();

    app.set('trust proxy', config.trustProxy);
    app.disable('x-powered-by');
    app.use(createSecurityHeaders(config));
    app.use(express.json({ limit: config.bodyLimit, strict: true }));

    for (const warning of config.warnings) {
        logger.warn(`[config] ${warning}`);
    }

    app.get('/', (req, res, next) => {
        if (addonAuth.isAuthEnabled()) return res.redirect('/configure');
        next();
    });

    app.get('/index.html', (req, res, next) => {
        if (addonAuth.isAuthEnabled()) return res.redirect('/configure');
        next();
    });

    app.use(createConfigureRouter());
    app.use(express.static(path.join(__dirname, '..', 'public')));

    app.use(requestContextMiddleware);
    app.use(authAbuseLimiter);
    app.use(authMiddleware);

    app.use(createApiRouter());
    app.use(createManifestRouter({ addonInterface }));
    app.use(createProxyRouter());
    app.use(createStreamRouter({ addonInterface }));

    app.use(notFound);
    app.use(errorHandler);

    return app;
}

module.exports = {
    createApp
};
