/**
 * Request-scoped context backed by AsyncLocalStorage.
 *
 * All per-request values must live here. Do not reintroduce module-level
 * mutable state for cookies, config, or region preferences: one process serves
 * every user and concurrent requests can interleave.
 */

const { AsyncLocalStorage } = require('node:async_hooks');

const storage = new AsyncLocalStorage();

function getContext() {
    return storage.getStore() || null;
}

function getRequestConfig() {
    return getContext()?.config || {};
}

function getRequestOrigin() {
    return getContext()?.origin || null;
}

function getRequestId() {
    return getContext()?.requestId || null;
}

function setRequestConfigValue(key, value) {
    const context = getContext();
    if (context && context.config) {
        context.config[key] = value;
    }
}

function runWithContext(context, fn) {
    return storage.run(
        {
            config: context?.config || {},
            origin: context?.origin || null,
            requestId: context?.requestId || null
        },
        fn
    );
}

module.exports = {
    getContext,
    getRequestConfig,
    getRequestId,
    getRequestOrigin,
    runWithContext,
    setRequestConfigValue
};
