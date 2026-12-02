const logger = require('../../logger');
const { getRequestId } = require('../context');
const { AppError } = require('../../errors');

function notFound(req, res) {
    res.status(404).json({ error: 'Not found' });
}

function errorHandler(error, req, res, next) {
    const status = error instanceof AppError ? error.status : 500;
    const expose = error instanceof AppError && error.expose;

    if (status >= 500) {
        logger.error('[request] Unhandled error', {
            requestId: getRequestId(),
            method: req.method,
            path: req.path,
            error
        });
    }

    if (res.headersSent) return;

    res.status(status).json({
        error: expose ? error.message : 'Internal server error'
    });
}

module.exports = {
    errorHandler,
    notFound
};
