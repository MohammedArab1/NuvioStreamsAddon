const crypto = require('node:crypto');

const hlsProxy = require('../../../utils/hlsProxy');
const addonAuth = require('../../../utils/addonAuth');
const logger = require('../../logger');
const { ValidationError } = require('../../errors');
const { runWithContext } = require('../context');
const { parseRequestConfig } = require('../requestConfig');

const SAFE_REQUEST_ID = /^[a-z0-9._-]{1,64}$/i;

function requestIdFor(req) {
    const supplied = String(req.get('x-request-id') || '').trim();
    return SAFE_REQUEST_ID.test(supplied) ? supplied : crypto.randomUUID();
}

function requestContextMiddleware(req, res, next) {
    const requestId = requestIdFor(req);
    const startedAt = process.hrtime.bigint();
    res.setHeader('X-Request-Id', requestId);

    let parsed;
    try {
        parsed = parseRequestConfig({
            pathname: req.path,
            query: req.query,
            headers: req.headers
        });
    } catch (error) {
        if (error instanceof ValidationError) {
            logger.warn('[request] Rejected invalid request configuration', {
                requestId,
                path: addonAuth.maskSdkConfigPath(req.path),
                error: error.message
            });
            return res.status(400).json({ error: 'Invalid request configuration' });
        }
        return next(error);
    }

    const { config: requestConfig, pathParams } = parsed;
    const requestOrigin = requestConfig.canaryOrigin || hlsProxy.getRequestOrigin(req);

    res.on('finish', () => {
        const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
        logger.info('[request]', {
            requestId,
            method: req.method,
            path: addonAuth.maskSdkConfigPath(req.originalUrl || req.url),
            status: res.statusCode,
            durationMs: Math.round(durationMs * 10) / 10,
            ip: req.ip
        });
    });

    runWithContext({ config: requestConfig, origin: requestOrigin, requestId }, () => {
        req.nuvioConfig = requestConfig;
        req.nuvioPathParams = pathParams;
        next();
    });
}

module.exports = {
    requestContextMiddleware
};
