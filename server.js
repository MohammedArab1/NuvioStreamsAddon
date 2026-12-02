#!/usr/bin/env node

require('dotenv').config();

const express = require('express');
// const { serveHTTP } = require('stremio-addon-sdk'); // serveHTTP is not directly used with Express in this setup
const addonInterface = require('./addon');
const path = require('path');
const cors = require('cors');
const crypto = require('crypto'); // For generating a simple hash for personalized manifest ID
const axios = require('axios'); // Added axios for HTTP requests
const hlsProxy = require('./utils/hlsProxy');
const addonAuth = require('./utils/addonAuth');
const { getConfig } = require('./src/config');
const logger = require('./src/logger');
const { getRequestConfig, runWithContext, setRequestConfigValue } = require('./src/http/context');
const { parseRequestConfig, redactConfigForLog } = require('./src/http/requestConfig');
const { ValidationError } = require('./src/errors');

const config = getConfig();
const app = express();

app.set('trust proxy', config.trustProxy);
app.disable('x-powered-by');

for (const warning of config.warnings) {
    logger.warn(`[config] ${warning}`);
}

// REMOVE: User cookies directory and related fs operations
// const USER_COOKIES_DIR = path.join(__dirname, '.user_cookies');
// (async () => { ... })();

// CORS is required by the Stremio protocol. Phase 3 will scope it to protocol
// routes and keep the API routes out of the wildcard policy.
app.use(cors());

app.use(express.json({ limit: config.bodyLimit, strict: true }));

// In key mode the public landing page is just the key configuration page.
// The full provider/cookie UI remains available when auth is disabled.
if (addonAuth.isAuthEnabled()) {
    app.get('/', (req, res) => res.redirect('/configure'));
}

// Serve static files from the 'views' directory (for the landing page)
app.use(express.static(path.join(__dirname, 'views')));

// Serve static files from the 'static' directory (for videos, images, etc.)
app.use('/static', express.static(path.join(__dirname, 'static')));

// Configure route - handles both direct access and path-based parametrized access
app.get('*configure', (req, res) => {
    const configurePage = addonAuth.isAuthEnabled()
        ? 'configure-auth.html'
        : 'index.html';
    res.sendFile(path.join(__dirname, 'views', configurePage));
});

// Build a per-request config and run the rest of the request inside ALS.
app.use((req, res, next) => {
    let parsed;
    try {
        parsed = parseRequestConfig({ pathname: req.path, query: req.query });
    } catch (error) {
        if (error instanceof ValidationError) {
            logger.warn('[request] Rejected invalid request configuration', {
                path: addonAuth.maskSdkConfigPath(req.path),
                error: error.message
            });
            return res.status(400).json({ error: 'Invalid request configuration' });
        }
        return next(error);
    }

    const { config: requestConfig, pathParams } = parsed;
    const requestOrigin = hlsProxy.getRequestOrigin(req);

    if (Object.keys(requestConfig).length > 0) {
        logger.info('[request] config', redactConfigForLog(requestConfig));
    }

    if (req.path.includes('/manifest.json') || req.path.startsWith('/stream')) {
        logger.info(`Incoming request: ${addonAuth.maskSdkConfigPath(req.originalUrl || req.url)}`);
    }

    runWithContext({ config: requestConfig, origin: requestOrigin }, () => {
        req.nuvioConfig = requestConfig;
        req.nuvioPathParams = pathParams;
        next();
    });
});

// Enforce the addon key on stream requests and on APIs that touch cookies,
// provider quota, or request-specific status. The manifest route handles the
// unconfigured/configured manifest flow separately.
const SENSITIVE_API_PATHS = new Set([
    '/api/validate-cookie',
    '/api/febbox-flow',
    '/api/region-status'
]);

app.use((req, res, next) => {
    if (!addonAuth.isAuthEnabled()) return next();

    const requestConfig = getRequestConfig();
    const isStreamRequest = req.path.includes('/stream/') || req.path === '/stream';
    const isSensitiveApi = SENSITIVE_API_PATHS.has(req.path) || req.path.includes('/api/');

    if ((isStreamRequest || isSensitiveApi) && !requestConfig.authorized) {
        return res.status(401).json({ error: 'Addon key missing or invalid.' });
    }

    next();
});

// REMOVE: API endpoint for setting a custom cookie (/api/set-cookie)
// app.post('/api/set-cookie', async (req, res) => { ... });

// REMOVE: API endpoint to verify a cookie exists (/api/check-cookie)
// app.get('/api/check-cookie', async (req, res) => { ... });

// New API endpoint to validate FebBox cookie
app.post('/api/validate-cookie', async (req, res) => {
    const { cookie } = req.body;

    if (!cookie || typeof cookie !== 'string' || cookie.trim() === '') {
        return res.status(400).json({ isValid: false, message: 'Cookie is required.' });
    }

    const FEBBOX_TEST_SHARE_URL = 'https://www.febbox.com/share/cbaV67Kp'; // A known public share
    const FEBBOX_PLAYER_URL = 'https://www.febbox.com/file/player';
    const cookieForRequest = cookie.startsWith('ui=') ? cookie : `ui=${cookie}`;
    const tokenForHeader = cookie.startsWith('ui=') ? cookie.slice(3) : cookie; // for ui-token header

    logger.info('[validate-cookie] Testing supplied cookie', { cookieLength: cookie.length });

    try {
        // PRIMARY VALIDATION: Use febbox.andresdev.org lightweight API
        // Uses a well-known movie id and expects JSON with `sources` if token is valid
        try {
            const primaryResponse = await axios.get('https://febbox.andresdev.org/movie/950396', {
                headers: {
                    'User-Agent': 'Mozilla/5.0',
                    'Accept': 'application/json',
                    'ui-token': tokenForHeader,
                    // optional extra headers seen in example; not strictly required but harmless
                    'Origin': 'https://pstream.mov',
                    'Referer': 'https://pstream.mov/settings'
                },
                timeout: 12000,
                validateStatus: () => true
            });

            if (primaryResponse.status === 429) {
                console.warn('[validate-cookie] Primary API returned 429 (rate limited).');
                return res.status(429).json({ isValid: false, message: 'Rate limited by validation API' });
            }

            if (primaryResponse.status === 200 && primaryResponse.data && Array.isArray(primaryResponse.data.sources)) {
                const hasSources = primaryResponse.data.sources.length > 0;
                if (hasSources) {
                    console.log('[validate-cookie] PRIMARY SUCCESS: Sources present from febbox.andresdev API.');
                    return res.json({ isValid: true, message: 'Cookie valid (primary API).' });
                }
            }

            console.log(`[validate-cookie] PRIMARY did not confirm validity (status ${primaryResponse.status}). Falling back...`);
        } catch (primaryErr) {
            console.warn(`[validate-cookie] PRIMARY API error, falling back: ${primaryErr.message}`);
            // continue to fallback flow below
        }

        // Step 1: Try to access the public share page
        console.log(`[validate-cookie] Step 1: Accessing ${FEBBOX_TEST_SHARE_URL}`);
        const sharePageResponse = await axios.get(FEBBOX_TEST_SHARE_URL, {
            headers: {
                'User-Agent': 'Mozilla/5.0',
                'Accept': 'text/html',
                'Cookie': cookieForRequest
            },
            timeout: 10000,
            maxRedirects: 0,
            validateStatus: () => true // Accept all statuses to analyze them
        });

        if (sharePageResponse.status !== 200 || !sharePageResponse.data || typeof sharePageResponse.data !== 'string') {
            let message = 'Failed to load test share page.';
            if (sharePageResponse.status === 301 || sharePageResponse.status === 302) {
                const location = sharePageResponse.headers.location || '';
                message = location.includes('/login') || location.includes('/passport')
                    ? 'Redirected to login page.'
                    : `Redirected from share page (${location}).`;
            } else {
                message = `Share page access error: Status ${sharePageResponse.status}.`;
            }
            console.log(`[validate-cookie] Step 1 FAILED: ${message}`);
            return res.json({ isValid: false, message });
        }

        const htmlContent = sharePageResponse.data;
        console.log('[validate-cookie] Step 1 SUCCESS: Share page accessed.');

        // Step 2: Extract FID and Share Key from the share page HTML
        let fid = null;
        let shareKey = null;

        const fidMatches = htmlContent.match(/div\s+class="file[^"]*"\s+data-id="(\d+)"/gi);
        if (fidMatches) {
            for (const match of fidMatches) {
                const fidFromMatch = match.match(/data-id="(\d+)"/i);
                if (fidFromMatch && fidFromMatch[1] && fidFromMatch[1] !== '0') {
                    fid = fidFromMatch[1]; // Use the first valid non-zero FID
                    break;
                }
            }
        }

        let shareKeyMatch = htmlContent.match(/var\s+share_key\s*=\s*['"]([a-zA-Z0-9-]+)['"]/);
        if (!shareKeyMatch) shareKeyMatch = htmlContent.match(/share_key:\s*['"]([a-zA-Z0-9-]+)['"]/);
        if (!shareKeyMatch) shareKeyMatch = htmlContent.match(/shareid\s*=\s*['"]([a-zA-Z0-9-]+)['"]/);
        if (shareKeyMatch) {
            shareKey = shareKeyMatch[1];
        } else {
            // Fallback: try to get share_key from the test URL itself
            const urlParts = FEBBOX_TEST_SHARE_URL.split('/');
            const potentialKey = urlParts[urlParts.length - 1];
            if (/^[a-zA-Z0-9-]+$/.test(potentialKey)) shareKey = potentialKey;
        }

        if (!fid || !shareKey) {
            const message = 'Could not extract necessary FID or Share Key from the test page.';
            console.log(`[validate-cookie] Step 2 FAILED: ${message} (FID: ${fid}, ShareKey: ${shareKey})`);
            return res.json({ isValid: false, message });
        }
        console.log(`[validate-cookie] Step 2 SUCCESS: Extracted FID: ${fid}, ShareKey: ${shareKey}`);

        // Step 3: Attempt to fetch player sources with extracted FID and Share Key
        console.log(`[validate-cookie] Step 3: Accessing player with FID ${fid}, ShareKey ${shareKey}`);
        const playerPostData = new URLSearchParams();
        playerPostData.append('fid', fid);
        playerPostData.append('share_key', shareKey);

        const playerResponse = await axios.post(FEBBOX_PLAYER_URL, playerPostData.toString(), {
            headers: {
                'User-Agent': 'Mozilla/5.0',
                'Content-Type': 'application/x-www-form-urlencoded',
                'Cookie': cookieForRequest
            },
            timeout: 15000
        });

        if (playerResponse.data && typeof playerResponse.data === 'string') {
            if (playerResponse.data.includes('sources = [') ||
                (playerResponse.data.includes('http') && (playerResponse.data.includes('.mp4') || playerResponse.data.includes('.m3u8')))) {
                console.log('[validate-cookie] Step 3 SUCCESS: Player sources found. Cookie is VALID.');
                return res.json({ isValid: true, message: 'Cookie successfully fetched video sources.' });
            }
        }

        // If we reach here, player did not return expected sources
        let playerResponseMessage = 'Player did not return valid video sources.';
        if (playerResponse.data && typeof playerResponse.data === 'object') {
            // FebBox often returns JSON like {code: -1, msg: "user not found"}
            playerResponseMessage = playerResponse.data.msg || JSON.stringify(playerResponse.data).substring(0, 100);
        } else if (playerResponse.data && typeof playerResponse.data === 'string') {
            playerResponseMessage = `Player returned: ${playerResponse.data.substring(0, 100)}...`;
        }

        console.log(`[validate-cookie] Step 3 FAILED: ${playerResponseMessage}`);
        return res.json({ isValid: false, message: playerResponseMessage });

    } catch (error) {
        console.error('[validate-cookie] Error during validation process:', error.message);
        let errorMessage = 'Failed to validate cookie.';
        if (error.code === 'ECONNABORTED') {
            errorMessage = 'Validation timed out connecting to FebBox.';
        } else if (error.response) {
            errorMessage = `FebBox server error: ${error.response.status}`;
        }
        return res.status(500).json({ isValid: false, message: errorMessage });
    }
});

// API endpoint to fetch FebBox flow for a cookie (quota/usage)
app.post('/api/febbox-flow', async (req, res) => {
    try {
        const { cookie } = req.body || {};
        if (!cookie || typeof cookie !== 'string') {
            return res.status(400).json({ ok: false, message: 'cookie is required' });
        }
        const headers = {
            'User-Agent': 'Mozilla/5.0',
            'Accept': 'application/json, text/javascript, */*; q=0.01',
            'Cookie': cookie.startsWith('ui=') ? cookie : `ui=${cookie}`
        };
        const resp = await axios.get('https://www.febbox.com/console/user_cards', {
            headers,
            timeout: 12000,
            validateStatus: () => true
        });
        if (resp.status !== 200 || !resp.data || !resp.data.data || !resp.data.data.flow) {
            return res.status(200).json({ ok: false, message: `Unexpected response (status ${resp.status})` });
        }
        const flow = resp.data.data.flow;
        return res.json({
            ok: true, flow: {
                traffic_limit_mb: flow.traffic_limit_mb,
                traffic_usage_mb: flow.traffic_usage_mb,
                reset_at: flow.reset_at,
                is_vip: flow.is_vip
            }
        });
    } catch (e) {
        return res.status(500).json({ ok: false, message: e.message });
    }
});

// Merge SDK config that arrives in a stream request body into the ALS context.
// URL/path config still takes precedence over body config.
app.use((req, res, next) => {
    if (req.path === '/stream' && req.body && req.body.config) {
        const requestConfig = getRequestConfig();
        const bodyConfig = req.body.config;

        if (!requestConfig.cookie && typeof bodyConfig.cookie === 'string' && bodyConfig.cookie.length <= 16 * 1024) {
            setRequestConfigValue('cookie', bodyConfig.cookie);
        }
        if (!requestConfig.region && typeof bodyConfig.region === 'string' && /^[A-Za-z]{2}$/.test(bodyConfig.region)) {
            setRequestConfigValue('region', bodyConfig.region.toUpperCase());
        }

        bodyConfig.cookie = requestConfig.cookie;
        bodyConfig.region = requestConfig.region;
    }

    next();
});

// Add middleware to specifically handle path-based parameters in stream URLs
app.use((req, res, next) => {
    // Check if this is a stream request with path-based parameters
    const pathMatch = req.path.match(/^\/(.*?)\/stream\/([^\/]+)\/([^\/]+)\.json$/);

    if (pathMatch) {
        const [, pathParams, type, id] = pathMatch;
        console.log(`[server.js] Detected path-based stream request: ${addonAuth.maskSdkConfigPath(req.path)}`);
        // Mask any sensitive values in the composed pathParams string
        const maskedParamsStr = addonAuth.maskSdkConfigPath(String(pathParams));
        console.log(`[server.js] Path params: ${maskedParamsStr}, Type: ${type}, ID: ${id}`);

        // Rewrite the URL to the standard format that the SDK expects
        const originalQuery = req.url.includes('?') ? req.url.substring(req.url.indexOf('?')) : '';
        req.url = `/stream/${type}/${id}.json${originalQuery}`;

        console.log(`[server.js] Rewritten URL: ${req.url}`);
    }

    next();
});

// Serve a customized version of manifest.json - catch path-based format first
app.get('*manifest.json', async (req, res) => {
    try {
        const requestConfig = getRequestConfig();
        const userCookie = requestConfig.cookie;
        const userRegion = requestConfig.region;
        const userProviders = requestConfig.providers;

        const originalManifest = addonInterface.manifest;
        let personalizedManifest = JSON.parse(JSON.stringify(originalManifest)); // Deep clone

        // Keep the original name from manifest.json
        personalizedManifest.name = originalManifest.name;

        // Ensure the config array exists
        if (!personalizedManifest.config) {
            personalizedManifest.config = [];
        }

        // Flag to check if any personalization was applied for ID/Name generation
        let isPersonalized = false;

        // Stremio SDK config-key flow. The key arrives as an encoded JSON path
        // segment and is validated here before Stremio is allowed to install.
        const authEnabled = addonAuth.isAuthEnabled();
        const accessKey = requestConfig.accessKey;
        const hasConfiguredKey = Boolean(accessKey);
        const keyValid = !authEnabled || !hasConfiguredKey || addonAuth.isValidAccessKey(accessKey);

        if (authEnabled && hasConfiguredKey && !keyValid) {
            return res.status(401).json({ error: 'Addon key missing or invalid.' });
        }

        if (authEnabled) {
            const keyConfigIndex = personalizedManifest.config.findIndex(c => c.key === 'key');
            const keyConfig = {
                key: 'key',
                title: 'Addon Access Key',
                type: 'password',
                required: true
            };

            if (keyConfigIndex > -1) {
                personalizedManifest.config[keyConfigIndex] = keyConfig;
            } else {
                personalizedManifest.config.unshift(keyConfig);
            }

            personalizedManifest.behaviorHints = {
                ...(personalizedManifest.behaviorHints || {}),
                configurable: true
            };

            if (hasConfiguredKey && keyValid) {
                // Match the SDK behavior: configured installs are immediately installable.
                delete personalizedManifest.behaviorHints.configurationRequired;
                delete personalizedManifest.behaviorHints.configurable;
                isPersonalized = true;
            } else {
                personalizedManifest.behaviorHints.configurationRequired = true;
            }
        }

        if (userCookie) {
            isPersonalized = true;
            // Add/Update cookie in the manifest config
            const cookieConfigIndex = personalizedManifest.config.findIndex(c => c.key === 'userFebBoxCookie');
            const cookieValueForManifest = userCookie.startsWith('ui=') ? userCookie : `ui=${userCookie}`;
            if (cookieConfigIndex > -1) {
                personalizedManifest.config[cookieConfigIndex].default = cookieValueForManifest;
            } else {
                personalizedManifest.config.push({
                    key: 'userFebBoxCookie',
                    type: 'text',
                    title: 'Your FebBox Cookie (auto-set)',
                    default: cookieValueForManifest,
                    required: false,
                    hidden: true // Hide this from user settings as it's set via URL
                });
            }
            console.log(`[Manifest] Cookie will be part of the config.`);
        }

        if (userRegion) {
            isPersonalized = true;
            // Add/Update region in the manifest config
            const regionConfigIndex = personalizedManifest.config.findIndex(c => c.key === 'userRegionChoice');
            if (regionConfigIndex > -1) {
                personalizedManifest.config[regionConfigIndex].default = userRegion;
            } else {
                personalizedManifest.config.push({
                    key: 'userRegionChoice',
                    type: 'text',
                    title: 'Selected Region (auto-set)',
                    default: userRegion,
                    required: false,
                    hidden: true // Hide this from user settings
                });
            }
            // Only append region to the name if specified
            personalizedManifest.name = `${originalManifest.name} (${userRegion} Region)`;
            personalizedManifest.description = `${originalManifest.description} (Using your ${userRegion} Region for enhanced access.)`;
            personalizedManifest.isRegionPersonalized = true; // Custom flag for UI
            console.log(`[Manifest] Region ${userRegion} applied to name, description, and config.`);
        }

        // Keep original description if not modified by region
        if (!userRegion) {
            personalizedManifest.description = originalManifest.description;
        }

        if (userProviders) {
            isPersonalized = true;
            const providersString = userProviders.split(',').map(p => p.trim().toLowerCase()).join(',');
            const providersConfigIndex = personalizedManifest.config.findIndex(c => c.key === 'selectedProviders');
            if (providersConfigIndex > -1) {
                personalizedManifest.config[providersConfigIndex].default = providersString;
            } else {
                personalizedManifest.config.push({
                    key: 'selectedProviders',
                    type: 'text',
                    title: 'Selected Providers (auto-set)',
                    default: providersString,
                    required: false,
                    // hidden: true // Temporarily remove hidden to observe in Stremio settings
                });
            }
            console.log(`[Manifest] Providers (${providersString}) will be part of the config.`);
        }

        // Handle minimum qualities
        if (requestConfig.minQualities) {
            isPersonalized = true;
            const minQualitiesString = JSON.stringify(requestConfig.minQualities);
            const minQualitiesConfigIndex = personalizedManifest.config.findIndex(c => c.key === 'minQualities');
            if (minQualitiesConfigIndex > -1) {
                personalizedManifest.config[minQualitiesConfigIndex].default = minQualitiesString;
            } else {
                personalizedManifest.config.push({
                    key: 'minQualities',
                    type: 'text',
                    title: 'Minimum Quality Settings (auto-set)',
                    default: minQualitiesString,
                    required: false,
                    hidden: true
                });
            }
            console.log(`[Manifest] Minimum qualities (${minQualitiesString}) will be part of the config.`);
        }

        // Handle Scraper API key
        if (requestConfig.scraper_api_key) {
            isPersonalized = true;
            // Don't show the actual key in the manifest for security reasons
            personalizedManifest.config.push({
                key: 'hasScraperApiKey',
                type: 'text',
                title: 'ScraperAPI Key (Hidden for Security)',
                default: 'true',
                required: false,
                hidden: true
            });
            console.log(`[Manifest] ScraperAPI key will be part of the config.`);
        }

        if (isPersonalized) {
            // Create a simple identifier from the combination for the manifest ID
            let identifierSource = (userCookie || 'nocookie') + '-' + (userRegion || 'noregion') + '-' + (userProviders || 'allproviders');
            if (authEnabled && accessKey) {
                // Do not expose the key itself; only a short hash differentiates installs.
                identifierSource += `-${crypto.createHash('sha1').update(accessKey).digest('hex').substring(0, 8)}`;
            }
            const hash = crypto.createHash('sha1').update(identifierSource).digest('hex').substring(0, 8);
            personalizedManifest.id = `${originalManifest.id}_${hash}`;
            console.log(`[Manifest] Personalized manifest ID set to: ${personalizedManifest.id}`);
        } else {
            // If no personalization, explicitly ensure no custom flags are set from previous logic
            delete personalizedManifest.isRegionPersonalized;
        }

        res.setHeader('Content-Type', 'application/json');
        res.send(JSON.stringify(personalizedManifest));

    } catch (error) {
        console.error('Error serving personalized manifest:', error);
        res.status(500).send('Error generating manifest');
    }
});

// REMOVE: Route for /setup as cookie configuration will be on index.html client-side
// app.get('/setup', (req, res) => { ... });

// Signed HLS proxy for providers that require Origin/Referer on every request.
// Register before the SDK router so these routes are never treated as addon routes.
const handleVidzeeProxy = (req, res) => hlsProxy.handleRequest(req, res, 'vidzee');
app.get('/proxy/vidzee', handleVidzeeProxy);
app.get('/proxy/vidzee/:file', handleVidzeeProxy);
app.head('/proxy/vidzee', handleVidzeeProxy);
app.head('/proxy/vidzee/:file', handleVidzeeProxy);

const handleVidsrcProxy = (req, res) => hlsProxy.handleRequest(req, res, 'vidsrc');
app.get('/proxy/vidsrc', handleVidsrcProxy);
app.get('/proxy/vidsrc/:file', handleVidsrcProxy);
app.head('/proxy/vidsrc', handleVidsrcProxy);
app.head('/proxy/vidsrc/:file', handleVidsrcProxy);

// The SDK's router takes care of addon functionality
const { getRouter } = require('stremio-addon-sdk');

app.use(getRouter(addonInterface));

// Region fallback data is not shared across requests. Keep the endpoint shape
// for the existing frontend, but return request-scoped/empty data until a
// per-request region service exists.
app.get('/api/region-status', (req, res) => {
    res.json({
        regionAvailability: {},
        usedFallback: null,
        lastRequestedRegion: getRequestConfig().region || null
    });
});

const PORT = config.port;

app.listen(PORT, () => {
    if (addonAuth.isAuthEnabled()) {
        logger.info(`Addon access key enabled. Configure at http://localhost:${PORT}/configure`);
    } else {
        logger.info(`Nuvio Streams Addon landing page available at http://localhost:${PORT}`);
        logger.info(`Default Addon Manifest available at: http://localhost:${PORT}/manifest.json`);
        logger.info(
            'To generate a personalized manifest, append ?cookie=YOUR_URL_ENCODED_COOKIE to the manifest URL.'
        );
        logger.info('Example: http://localhost:7777/manifest.json?cookie=ui%3Dyourcookievalue');
        logger.info('Install example: stremio://localhost:7777/manifest.json?cookie=ui%3Dyourcookievalue');
    }
}); 