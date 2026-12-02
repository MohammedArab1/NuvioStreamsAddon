#!/usr/bin/env node

require('dotenv').config();

const addonAuth = require('../utils/addonAuth');
const { createApp } = require('./app');
const { getConfig } = require('./config');
const logger = require('./logger');

const config = getConfig();
const app = createApp({ config });
const server = app.listen(config.port, () => {
    if (addonAuth.isAuthEnabled()) {
        logger.info(`Addon access key enabled. Configure at http://localhost:${config.port}/configure`);
    } else {
        logger.info(`Nuvio Streams Addon landing page available at http://localhost:${config.port}`);
        logger.info(`Default Addon Manifest available at: http://localhost:${config.port}/manifest.json`);
        logger.info('To generate a personalized manifest, append ?cookie=YOUR_URL_ENCODED_COOKIE to the manifest URL.');
        logger.info('Example: http://localhost:7777/manifest.json?cookie=ui%3Dyourcookievalue');
        logger.info('Install example: stremio://localhost:7777/manifest.json?cookie=ui%3Dyourcookievalue');
    }
});

let shuttingDown = false;
function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`[shutdown] Received ${signal}; closing HTTP server`);

    const forceExit = setTimeout(() => {
        logger.error('[shutdown] Timed out waiting for connections to close');
        process.exit(1);
    }, 10_000);
    forceExit.unref();

    server.close((error) => {
        clearTimeout(forceExit);
        if (error) {
            logger.error('[shutdown] Server close failed', { error });
            process.exit(1);
        }
        process.exit(0);
    });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
