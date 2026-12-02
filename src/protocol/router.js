const { getRouter } = require('stremio-addon-sdk');

/**
 * Thin adapter around the retained Stremio SDK router.
 *
 * Keeping this in one place lets the HTTP layer own security, logging, and
 * request context without forking the SDK's protocol parsing.
 */
function createProtocolRouter(addonInterface) {
    return getRouter(addonInterface);
}

module.exports = {
    createProtocolRouter
};
