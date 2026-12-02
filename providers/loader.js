/**
 * Provider adapter loader.
 *
 * The registry remains the source of truth for metadata, enablement, and the
 * optional adapter path. Active providers expose a standard adapter; the stream
 * service prefers it over the legacy `buildArgs` call. This lets providers
 * migrate one at a time without changing the HTTP or cache layers.
 */

const { getProvider } = require('./registry');

function hasAdapter(id) {
    if (!id) return false;
    try {
        return Boolean(getProvider(id).adapterPath);
    } catch (_) {
        return false;
    }
}

function loadAdapter(id) {
    const provider = getProvider(id);
    if (!provider.adapterPath) return null;

    const adapter = require(provider.adapterPath);
    if (adapter.id !== provider.id) {
        throw new Error(`Adapter id "${adapter.id}" does not match provider "${provider.id}"`);
    }
    if (typeof adapter.getStreams !== 'function') {
        throw new Error(`Adapter "${provider.id}" must export getStreams(context)`);
    }

    return { provider, adapter };
}

module.exports = {
    hasAdapter,
    loadAdapter
};
