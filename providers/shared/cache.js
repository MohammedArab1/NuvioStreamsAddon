/**
 * Shared provider cache.
 *
 * All provider-specific caches use one Redis connection and the same file
 * fallback. Provider modules keep their own cache directories and key
 * namespaces so existing cache entries remain compatible.
 */

const fs = require('node:fs').promises;
const path = require('node:path');
const Redis = require('ioredis');

const logger = require('../../src/logger');

const CACHE_DISABLED = () => process.env.DISABLE_CACHE === 'true';
const REDIS_ENABLED = () => process.env.USE_REDIS_CACHE === 'true';

let sharedRedis = null;
let redisInitialized = false;
let keepAlive = null;

function initializeRedis() {
    if (redisInitialized) return sharedRedis;
    redisInitialized = true;

    if (!REDIS_ENABLED()) {
        logger.info('[provider-cache] Redis disabled; using file cache');
        return null;
    }
    if (!process.env.REDIS_URL) {
        logger.warn('[provider-cache] USE_REDIS_CACHE is true but REDIS_URL is missing');
        return null;
    }

    try {
        sharedRedis = new Redis(process.env.REDIS_URL, {
            maxRetriesPerRequest: 5,
            retryStrategy(times) {
                return Math.min(times * 500, 5000);
            },
            reconnectOnError(error) {
                return error.message.includes('READONLY');
            },
            tls: process.env.REDIS_URL.startsWith('rediss://') ? {} : undefined,
            enableOfflineQueue: true,
            enableReadyCheck: true,
            autoResubscribe: true,
            autoResendUnfulfilledCommands: true,
            lazyConnect: false
        });

        sharedRedis.on('connect', () => {
            logger.info('[provider-cache] Redis connected');
            if (keepAlive) clearInterval(keepAlive);
            keepAlive = setInterval(
                () => {
                    sharedRedis.ping().catch((error) => {
                        logger.warn('[provider-cache] Redis keep-alive failed', { error: error.message });
                    });
                },
                4 * 60 * 1000
            );
            keepAlive.unref?.();
        });

        sharedRedis.on('error', (error) => {
            logger.error('[provider-cache] Redis error', { error: error.message });
        });
    } catch (error) {
        logger.error('[provider-cache] Redis initialization failed', { error: error.message });
        sharedRedis = null;
    }

    return sharedRedis;
}

function createProviderCache(providerName) {
    const namespace = String(providerName || 'generic').toLowerCase();
    const redis = initializeRedis();

    function fullKey(cacheKey, subDir = '') {
        return subDir ? `${namespace}:${subDir}:${cacheKey}` : `${namespace}:${cacheKey}`;
    }

    async function ensureCacheDir(dirPath) {
        try {
            await fs.mkdir(dirPath, { recursive: true });
        } catch (error) {
            if (error.code !== 'EEXIST') {
                logger.warn('[provider-cache] Could not create cache directory', {
                    dirPath,
                    error: error.message
                });
            }
        }
    }

    async function getFromCache(cacheKey, subDir = '', cacheDir = null) {
        if (CACHE_DISABLED()) return null;

        const key = fullKey(cacheKey, subDir);
        if (redis && redis.status === 'ready') {
            try {
                const data = await redis.get(key);
                if (data !== null) {
                    logger.info('[provider-cache] Redis hit', { key });
                    try {
                        return JSON.parse(data);
                    } catch (_) {
                        return data;
                    }
                }
            } catch (error) {
                logger.warn('[provider-cache] Redis read failed; using file cache', {
                    key,
                    error: error.message
                });
            }
        }

        if (!cacheDir) return null;

        const cachePath = path.join(cacheDir, subDir, `${cacheKey}.json`);
        try {
            const data = await fs.readFile(cachePath, 'utf-8');
            logger.info('[provider-cache] File hit', { provider: namespace, cacheKey });

            if (redis && redis.status === 'ready') {
                redis.set(key, data).catch((error) => {
                    logger.warn('[provider-cache] Could not warm Redis from file cache', {
                        key,
                        error: error.message
                    });
                });
            }

            try {
                return JSON.parse(data);
            } catch (_) {
                return data;
            }
        } catch (error) {
            if (error.code !== 'ENOENT') {
                logger.warn('[provider-cache] File read failed', {
                    provider: namespace,
                    cacheKey,
                    error: error.message
                });
            }
            return null;
        }
    }

    async function saveToCache(cacheKey, content, subDir = '', cacheDir = null, ttlSeconds = null) {
        if (CACHE_DISABLED()) return;

        const data = typeof content === 'string' ? content : JSON.stringify(content, null, 2);
        const key = fullKey(cacheKey, subDir);

        if (redis && redis.status === 'ready') {
            try {
                if (ttlSeconds) {
                    await redis.setex(key, ttlSeconds, data);
                } else {
                    await redis.set(key, data);
                }
            } catch (error) {
                logger.warn('[provider-cache] Redis write failed; using file cache', {
                    key,
                    error: error.message
                });
            }
        }

        if (!cacheDir) return;

        const fullSubDir = path.join(cacheDir, subDir);
        try {
            await ensureCacheDir(fullSubDir);
            await fs.writeFile(path.join(fullSubDir, `${cacheKey}.json`), data, 'utf-8');
            logger.info('[provider-cache] File write', { provider: namespace, cacheKey });
        } catch (error) {
            logger.warn('[provider-cache] File write failed', {
                provider: namespace,
                cacheKey,
                error: error.message
            });
        }
    }

    return {
        getFromCache,
        saveToCache
    };
}

function resetForTests() {
    if (keepAlive) clearInterval(keepAlive);
    keepAlive = null;
    if (sharedRedis) {
        sharedRedis.disconnect();
        sharedRedis = null;
    }
    redisInitialized = false;
}

module.exports = {
    createProviderCache,
    resetForTests
};
