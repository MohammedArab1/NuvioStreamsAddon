/**
 * Provider contract (documentation only).
 *
 * Provider modules may keep their existing implementation during the refactor.
 * New adapters should expose this shape so the registry can drive dispatch,
 * caching, and error isolation.
 *
 * @typedef {Object} ProviderContext
 * @property {string} tmdbId
 * @property {string} [imdbId]
 * @property {'movie'|'tv'} mediaType
 * @property {string} [title]
 * @property {number} [year]
 * @property {number} [season]
 * @property {number} [episode]
 * @property {Object} requestConfig
 * @property {AbortSignal} [signal]
 *
 * @typedef {Object} ProviderStream
 * @property {string} url
 * @property {string} name
 * @property {string} title
 * @property {string} quality
 * @property {string} [size]
 * @property {Object} [headers]
 * @property {Object} [behaviorHints]
 *
 * Adapter shape:
 *
 * module.exports = {
 *   id: 'vixsrc',
 *   name: 'Vixsrc',
 *   supports: { movie: true, tv: true },
 *   requiresTitle: false,
 *   async getStreams(context) {}
 * };
 */

module.exports = {};
