const helmet = require('helmet');
const cors = require('cors');
const { getConfig } = require('../../config');

/**
 * Security headers apply to every response. CSP starts in report-only mode
 * because the legacy landing page still contains inline scripts; Phase 6
 * removes those and flips it to enforcing.
 */
function createSecurityHeaders(config = getConfig()) {
    return helmet({
        contentSecurityPolicy: {
            reportOnly: true,
            directives: {
                defaultSrc: ["'self'"],
                baseUri: ["'self'"],
                fontSrc: ["'self'", 'https:', 'data:'],
                imgSrc: ["'self'", 'data:', 'https:'],
                objectSrc: ["'none'"],
                scriptSrc: ["'self'", "'unsafe-inline'"],
                styleSrc: ["'self'", "'unsafe-inline'"],
                connectSrc: ["'self'"],
                frameAncestors: ["'none'"],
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
