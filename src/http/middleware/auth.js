const addonAuth = require('../../../utils/addonAuth');
const { getRequestConfig } = require('../context');

function isProtectedPath(path) {
    const value = String(path || '');
    return value === '/stream' || value.includes('/stream/') || value.includes('/api/');
}

function authMiddleware(req, res, next) {
    if (!addonAuth.isAuthEnabled()) return next();

    // Let the protocol router answer CORS preflight requests.
    if (req.method === 'OPTIONS' && isProtectedPath(req.path)) return next();

    const requestConfig = getRequestConfig();
    const isStreamRequest = req.path === '/stream' || req.path.includes('/stream/');
    if (isProtectedPath(req.path) && !requestConfig.authorized) {
        // Protocol routes must carry CORS even on an auth failure.
        if (isStreamRequest) res.setHeader('Access-Control-Allow-Origin', '*');
        return res.status(401).json({ error: 'Addon key missing or invalid.' });
    }

    next();
}

module.exports = {
    authMiddleware,
    isProtectedPath
};
