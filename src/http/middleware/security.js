const helmet = require('helmet');
const cors = require('cors');
const { getConfig } = require('../../config');

/**
 * Security headers apply to every response. The public pages load only
 * same-origin CSS/JS, so CSP is enforced rather than report-only.
 */
function createSecurityHeaders(config = getConfig()) {
    return helmet({
        contentSecurityPolicy: {
            directives: {
                defaultSrc: ["'self'"],
                baseUri: ["'self'"],
                fontSrc: ["'self'"],
                imgSrc: ["'self'", 'data:'],
                objectSrc: ["'none'"],
                scriptSrc: ["'self'"],
                styleSrc: ["'self'"],
                connectSrc: ["'self'"],
                frameAncestors: ["'none'"],
                formAction: ["'self'"],
                upgradeInsecureRequests: config.isProduction ? [] : null
            }
        },
        crossOriginResourcePolicy: { policy: 'cross-origin' },
        referrerPolicy: { policy: 'no-referrer' },
        hsts: config.isProduction ? undefined : false
    });
}

// Stremio Web requires CORS on protocol routes. Keep this off the API and
// configuration pages: they are same-origin browser endpoints.
const protocolCors = cors({
    origin: '*',
    methods: ['GET', 'HEAD', 'OPTIONS'],
    maxAge: 86400
});

module.exports = {
    createSecurityHeaders,
    protocolCors
};
