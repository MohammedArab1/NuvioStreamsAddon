const crypto = require('node:crypto');

const addonAuth = require('../../utils/addonAuth');
const logger = require('../logger');
const { AuthError } = require('../errors');

/**
 * Build the manifest for the current request.
 *
 * The base manifest is cloned so personalization never mutates the shared
 * addon interface. Invalid supplied keys are rejected; an unconfigured root
 * manifest advertises that configuration is required.
 */
function buildPersonalizedManifest({ baseManifest, requestConfig = {} }) {
    const originalManifest = baseManifest;
    const manifest = JSON.parse(JSON.stringify(originalManifest));
    const userCookie = requestConfig.cookie;
    const userRegion = requestConfig.region;
    const userProviders = requestConfig.providers;

    manifest.name = originalManifest.name;
    if (!manifest.config) manifest.config = [];

    let isPersonalized = false;
    const authEnabled = addonAuth.isAuthEnabled();
    const accessKey = requestConfig.accessKey;
    const hasConfiguredKey = Boolean(accessKey);
    const keyValid = !authEnabled || !hasConfiguredKey || addonAuth.isValidAccessKey(accessKey);

    if (authEnabled && hasConfiguredKey && !keyValid) {
        throw new AuthError();
    }

    if (authEnabled) {
        const keyConfigIndex = manifest.config.findIndex((entry) => entry.key === 'key');
        const keyConfig = {
            key: 'key',
            title: 'Addon Access Key',
            type: 'password',
            required: true
        };

        if (keyConfigIndex > -1) {
            manifest.config[keyConfigIndex] = keyConfig;
        } else {
            manifest.config.unshift(keyConfig);
        }

        manifest.behaviorHints = {
            ...(manifest.behaviorHints || {}),
            configurable: true
        };

        if (hasConfiguredKey && keyValid) {
            delete manifest.behaviorHints.configurationRequired;
            delete manifest.behaviorHints.configurable;
            isPersonalized = true;
        } else {
            manifest.behaviorHints.configurationRequired = true;
        }
    }

    if (userCookie) {
        isPersonalized = true;
        const cookieConfigIndex = manifest.config.findIndex((entry) => entry.key === 'userFebBoxCookie');
        const cookieValueForManifest = userCookie.startsWith('ui=') ? userCookie : `ui=${userCookie}`;

        if (cookieConfigIndex > -1) {
            manifest.config[cookieConfigIndex].default = cookieValueForManifest;
        } else {
            manifest.config.push({
                key: 'userFebBoxCookie',
                type: 'text',
                title: 'Your FebBox Cookie (auto-set)',
                default: cookieValueForManifest,
                required: false,
                hidden: true
            });
        }
        logger.info('[manifest] Cookie will be part of the config');
    }

    if (userRegion) {
        isPersonalized = true;
        const regionConfigIndex = manifest.config.findIndex((entry) => entry.key === 'userRegionChoice');

        if (regionConfigIndex > -1) {
            manifest.config[regionConfigIndex].default = userRegion;
        } else {
            manifest.config.push({
                key: 'userRegionChoice',
                type: 'text',
                title: 'Selected Region (auto-set)',
                default: userRegion,
                required: false,
                hidden: true
            });
        }

        manifest.name = `${originalManifest.name} (${userRegion} Region)`;
        manifest.description = `${originalManifest.description} (Using your ${userRegion} Region for enhanced access.)`;
        manifest.isRegionPersonalized = true;
        logger.info('[manifest] Region applied', { region: userRegion });
    }

    if (!userRegion) {
        manifest.description = originalManifest.description;
    }

    if (userProviders) {
        isPersonalized = true;
        const providersString = userProviders
            .split(',')
            .map((provider) => provider.trim().toLowerCase())
            .join(',');
        const providersConfigIndex = manifest.config.findIndex((entry) => entry.key === 'selectedProviders');

        if (providersConfigIndex > -1) {
            manifest.config[providersConfigIndex].default = providersString;
        } else {
            manifest.config.push({
                key: 'selectedProviders',
                type: 'text',
                title: 'Selected Providers (auto-set)',
                default: providersString,
                required: false
            });
        }
        logger.info('[manifest] Providers applied', { providers: providersString });
    }

    if (requestConfig.minQualities) {
        isPersonalized = true;
        const minQualitiesString = JSON.stringify(requestConfig.minQualities);
        const minQualitiesConfigIndex = manifest.config.findIndex((entry) => entry.key === 'minQualities');

        if (minQualitiesConfigIndex > -1) {
            manifest.config[minQualitiesConfigIndex].default = minQualitiesString;
        } else {
            manifest.config.push({
                key: 'minQualities',
                type: 'text',
                title: 'Minimum Quality Settings (auto-set)',
                default: minQualitiesString,
                required: false,
                hidden: true
            });
        }
        logger.info('[manifest] Minimum qualities applied');
    }

    if (requestConfig.scraper_api_key) {
        isPersonalized = true;
        manifest.config.push({
            key: 'hasScraperApiKey',
            type: 'text',
            title: 'ScraperAPI Key (Hidden for Security)',
            default: 'true',
            required: false,
            hidden: true
        });
        logger.info('[manifest] ScraperAPI key marker added');
    }

    if (isPersonalized) {
        let identifierSource = `${userCookie || 'nocookie'}-${userRegion || 'noregion'}-${userProviders || 'allproviders'}`;
        if (authEnabled && accessKey) {
            identifierSource += `-${crypto.createHash('sha1').update(accessKey).digest('hex').substring(0, 8)}`;
        }
        const hash = crypto.createHash('sha1').update(identifierSource).digest('hex').substring(0, 8);
        manifest.id = `${originalManifest.id}_${hash}`;
        logger.info('[manifest] Personalized manifest ID set', { id: manifest.id });
    } else {
        delete manifest.isRegionPersonalized;
    }

    return manifest;
}

module.exports = {
    buildPersonalizedManifest
};
