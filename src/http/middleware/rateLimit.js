const { rateLimit } = require('express-rate-limit');
const { isProtectedPath } = require('./auth');

function jsonLimiter(options) {
    return rateLimit({
        standardHeaders: 'draft-8',
        legacyHeaders: false,
        handler: (req, res) => {
            res.status(429).json({ error: 'Too many requests' });
        },
        ...options
    });
}

// Counts failed/unauthorized requests, but decrements successful ones so normal
// playback does not consume the auth-abuse budget.
const authAbuseLimiter = jsonLimiter({
    windowMs: 60 * 1000,
    limit: 20,
    skipSuccessfulRequests: true,
    skip: (req) => !isProtectedPath(req.path)
});

const apiLimiter = jsonLimiter({
    windowMs: 60 * 1000,
    limit: 30
});

const manifestLimiter = jsonLimiter({
    windowMs: 60 * 1000,
    limit: 120
});

const isStreamPath = (path) => path === '/stream' || path.includes('/stream/');

const streamLimiter = jsonLimiter({
    windowMs: 60 * 1000,
    limit: 60,
    skip: (req) => !isStreamPath(req.path)
});

// HLS players request many segments. Keep a high ceiling here and enforce the
// real resource bound with the proxy concurrency cap.
const proxyLimiter = jsonLimiter({
    windowMs: 60 * 1000,
    limit: 6000
});

module.exports = {
    apiLimiter,
    authAbuseLimiter,
    manifestLimiter,
    proxyLimiter,
    streamLimiter
};
