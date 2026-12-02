/**
 * Stream cache adapter (Redis first, file fallback).
 *
 * The cache key never contains a raw cookie: user-scoped entries hash it.
 * ShowBox/PStream are intentionally excluded, matching the previous behavior.
 */

const crypto = require('node:crypto');
const fs = require('node:fs').promises;
const path = require('node:path');

const logger = require('../logger');

function createStreamCache({ redis = null, cacheDir, ttlMs = 30 * 60 * 1000, enabled = true }) {
    if (!cacheDir) throw new Error('createStreamCache requires a cacheDir');

    async function ensureDir() {
        if (!enabled) return;
        try {
            await fs.mkdir(cacheDir, { recursive: true });
            logger.info('[stream-cache] Cache directory ready', { cacheDir });
        } catch (error) {
            if (error.code !== 'EEXIST') {
                logger.warn('[stream-cache] Could not create cache directory', {
                    cacheDir,
                    error
                });
            }
        }
    }

    function getCacheKey(provider, type, id, seasonNum = null, episodeNum = null, region = null, cookie = null) {
        let key = `streams_${provider}_${type}_${id}`;
        if (seasonNum !== null && episodeNum !== null) {
            key += `_s${seasonNum}e${episodeNum}`;
        }
        if (provider.toLowerCase() === 'showbox' && (region || cookie)) {
            key += '_custom';
            if (region) key += `_${region}`;
            if (cookie) {
                const cookieHash = crypto.createHash('md5').update(cookie).digest('hex').substring(0, 10);
                key += `_${cookieHash}`;
            }
        }
        return key;
    }

    function isExcluded(provider) {
        return ['showbox', 'pstream'].includes(String(provider || '').toLowerCase());
    }

    async function get(provider, type, id, seasonNum = null, episodeNum = null, region = null, cookie = null) {
        if (!enabled || isExcluded(provider)) return null;

        const cacheKey = getCacheKey(provider, type, id, seasonNum, episodeNum, region, cookie);

        if (redis) {
            try {
                const data = await redis.get(cacheKey);
                if (data) {
                    const cached = JSON.parse(data);
                    if (cached.expiry && Date.now() > cached.expiry) {
                        await redis.del(cacheKey);
                        return null;
                    }
                    if (cached.status === 'failed') return null;
                    logger.info('[stream-cache] Redis hit', { provider, cacheKey });
                    return cached.streams;
                }
            } catch (error) {
                logger.warn('[stream-cache] Redis read failed; using file cache', {
                    provider,
                    cacheKey,
                    error
                });
            }
        }

        const cachePath = path.join(cacheDir, `${cacheKey}.json`);
        try {
            const cached = JSON.parse(await fs.readFile(cachePath, 'utf-8'));
            if (cached.expiry && Date.now() > cached.expiry) {
                await fs.unlink(cachePath).catch(() => {});
                return null;
            }
            if (cached.status === 'failed') return null;
            logger.info('[stream-cache] File hit', { provider, cacheKey });
            return cached.streams;
        } catch (error) {
            if (error.code !== 'ENOENT') {
                logger.warn('[stream-cache] File read failed', { provider, cacheKey, error });
            }
            return null;
        }
    }

    async function save(
        provider,
        type,
        id,
        streams,
        status = 'ok',
        seasonNum = null,
        episodeNum = null,
        region = null,
        cookie = null,
        customTtlMs = null
    ) {
        if (!enabled || isExcluded(provider)) return;

        const cacheKey = getCacheKey(provider, type, id, seasonNum, episodeNum, region, cookie);
        const effectiveTtlMs = customTtlMs !== null ? customTtlMs : ttlMs;
        const cacheData = {
            streams,
            status,
            expiry: Date.now() + effectiveTtlMs,
            timestamp: Date.now()
        };

        let redisSuccess = false;
        if (redis) {
            try {
                await redis.set(cacheKey, JSON.stringify(cacheData), 'PX', effectiveTtlMs);
                redisSuccess = true;
            } catch (error) {
                logger.warn('[stream-cache] Redis write failed; using file cache', {
                    provider,
                    cacheKey,
                    error
                });
            }
        }

        try {
            await fs.writeFile(path.join(cacheDir, `${cacheKey}.json`), JSON.stringify(cacheData), 'utf-8');
            if (!redisSuccess) {
                logger.info('[stream-cache] File write', {
                    provider,
                    cacheKey,
                    status,
                    streams: streams.length
                });
            }
        } catch (error) {
            logger.warn('[stream-cache] File write failed', { provider, cacheKey, error });
        }
    }

    return {
        ensureDir,
        get,
        getCacheKey,
        save
    };
}

module.exports = {
    createStreamCache
};
