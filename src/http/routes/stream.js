const express = require('express');

const addonAuth = require('../../../utils/addonAuth');
const logger = require('../../logger');
const { getRequestConfig, setRequestConfigValue } = require('../context');
const { streamLimiter } = require('../middleware/rateLimit');
const { createProtocolRouter } = require('../../protocol/router');
const { validateStreamParams } = require('../validation');
const { ValidationError } = require('../../errors');

function decodeSegment(value) {
    try {
        return decodeURIComponent(String(value || ''));
    } catch (_) {
        throw new ValidationError('Invalid stream path encoding');
    }
}

function mergeBodyConfig(req, res, next) {
    if (req.path === '/stream' && req.body && req.body.config) {
        const requestConfig = getRequestConfig();
        const bodyConfig = req.body.config;

        if (!requestConfig.cookie && typeof bodyConfig.cookie === 'string' && bodyConfig.cookie.length <= 16 * 1024) {
            setRequestConfigValue('cookie', bodyConfig.cookie);
        }
        if (!requestConfig.region && typeof bodyConfig.region === 'string' && /^[A-Za-z]{2}$/.test(bodyConfig.region)) {
            setRequestConfigValue('region', bodyConfig.region.toUpperCase());
        }

        bodyConfig.cookie = requestConfig.cookie;
        bodyConfig.region = requestConfig.region;
    }

    next();
}

function rewritePathParams(req, res, next) {
    const pathMatch = req.path.match(/^\/(.*?)\/stream\/([^/]+)\/([^/]+)\.json$/);

    if (pathMatch) {
        const [, _pathParams, rawType, rawId] = pathMatch;

        try {
            const type = decodeSegment(rawType);
            const id = decodeSegment(rawId);
            logger.info('[stream] Path-based stream request', {
                path: addonAuth.maskSdkConfigPath(req.path),
                type,
                id
            });
            validateStreamParams(type, id);

            const originalQuery = req.url.includes('?') ? req.url.substring(req.url.indexOf('?')) : '';
            req.url = `/stream/${type}/${id}.json${originalQuery}`;
            return next();
        } catch (error) {
            return next(error);
        }
    }

    const directMatch = req.path.match(/^\/stream\/([^/]+)\/([^/]+)\.json$/);
    if (directMatch) {
        try {
            validateStreamParams(decodeSegment(directMatch[1]), decodeSegment(directMatch[2]));
        } catch (error) {
            return next(error);
        }
    }

    next();
}

function createStreamRouter({ addonInterface }) {
    const router = express.Router();
    router.use(streamLimiter);
    router.use(mergeBodyConfig);
    router.use(rewritePathParams);
    router.use(createProtocolRouter(addonInterface));
    return router;
}

module.exports = {
    createStreamRouter,
    mergeBodyConfig,
    rewritePathParams
};
