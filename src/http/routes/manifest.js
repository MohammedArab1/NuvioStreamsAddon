const express = require('express');
const addonAuth = require('../../../utils/addonAuth');
const { getRequestConfig, getRequestOrigin } = require('../context');
const { manifestLimiter } = require('../middleware/rateLimit');
const { protocolCors } = require('../middleware/security');
const { buildPersonalizedManifest } = require('../../protocol/manifest');

function createManifestRouter({ addonInterface }) {
    const router = express.Router();

    router.get('*manifest.json', protocolCors, manifestLimiter, (req, res, next) => {
        try {
            const manifest = buildPersonalizedManifest({
                baseManifest: addonInterface.manifest,
                requestConfig: getRequestConfig()
            });

            const origin = getRequestOrigin();
            if (origin) manifest.logo = `${origin}/assets/logo.svg`;

            const isPersonalized = manifest.id !== addonInterface.manifest.id;
            const cacheControl = addonAuth.isAuthEnabled() || isPersonalized ? 'no-store' : 'public, max-age=300';

            res.setHeader('Cache-Control', cacheControl);
            res.type('application/json').send(JSON.stringify(manifest));
        } catch (error) {
            next(error);
        }
    });

    return router;
}

module.exports = {
    createManifestRouter
};
