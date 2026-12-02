const express = require('express');
const axios = require('axios');
const logger = require('../../logger');
const { getRequestConfig } = require('../context');
const { apiLimiter } = require('../middleware/rateLimit');

function createApiRouter() {
    const router = express.Router();
    router.use('/api', apiLimiter);

    router.post('/api/validate-cookie', async (req, res) => {
        const { cookie } = req.body || {};

        if (!cookie || typeof cookie !== 'string' || cookie.trim() === '') {
            return res.status(400).json({ isValid: false, message: 'Cookie is required.' });
        }

        const FEBBOX_TEST_SHARE_URL = 'https://www.febbox.com/share/cbaV67Kp';
        const FEBBOX_PLAYER_URL = 'https://www.febbox.com/file/player';
        const cookieForRequest = cookie.startsWith('ui=') ? cookie : `ui=${cookie}`;
        const tokenForHeader = cookie.startsWith('ui=') ? cookie.slice(3) : cookie;

        logger.info('[validate-cookie] Testing supplied cookie', { cookieLength: cookie.length });

        try {
            try {
                const primaryResponse = await axios.get('https://febbox.andresdev.org/movie/950396', {
                    headers: {
                        'User-Agent': 'Mozilla/5.0',
                        Accept: 'application/json',
                        'ui-token': tokenForHeader,
                        Origin: 'https://pstream.mov',
                        Referer: 'https://pstream.mov/settings'
                    },
                    timeout: 12000,
                    maxContentLength: 2 * 1024 * 1024,
                    validateStatus: () => true
                });

                if (primaryResponse.status === 429) {
                    logger.warn('[validate-cookie] Primary API returned 429 (rate limited)');
                    return res.status(429).json({ isValid: false, message: 'Rate limited by validation API' });
                }

                if (
                    primaryResponse.status === 200 &&
                    primaryResponse.data &&
                    Array.isArray(primaryResponse.data.sources) &&
                    primaryResponse.data.sources.length > 0
                ) {
                    logger.info('[validate-cookie] Primary API confirmed the cookie');
                    return res.json({ isValid: true, message: 'Cookie valid (primary API).' });
                }

                logger.info('[validate-cookie] Primary API did not confirm validity', {
                    status: primaryResponse.status
                });
            } catch (primaryError) {
                logger.warn('[validate-cookie] Primary API failed, falling back', {
                    error: primaryError.message
                });
            }

            logger.info('[validate-cookie] Accessing public share page');
            const sharePageResponse = await axios.get(FEBBOX_TEST_SHARE_URL, {
                headers: {
                    'User-Agent': 'Mozilla/5.0',
                    Accept: 'text/html',
                    Cookie: cookieForRequest
                },
                timeout: 10000,
                maxRedirects: 0,
                maxContentLength: 2 * 1024 * 1024,
                validateStatus: () => true
            });

            if (
                sharePageResponse.status !== 200 ||
                !sharePageResponse.data ||
                typeof sharePageResponse.data !== 'string'
            ) {
                let message = 'Failed to load test share page.';
                if (sharePageResponse.status === 301 || sharePageResponse.status === 302) {
                    const location = sharePageResponse.headers.location || '';
                    message =
                        location.includes('/login') || location.includes('/passport')
                            ? 'Redirected to login page.'
                            : `Redirected from share page (${location}).`;
                } else {
                    message = `Share page access error: Status ${sharePageResponse.status}.`;
                }
                logger.info('[validate-cookie] Share page check failed', { message });
                return res.json({ isValid: false, message });
            }

            const htmlContent = sharePageResponse.data;
            let fid = null;
            let shareKey = null;

            const fidMatches = htmlContent.match(/div\s+class="file[^"]*"\s+data-id="(\d+)"/gi);
            if (fidMatches) {
                for (const match of fidMatches) {
                    const fidFromMatch = match.match(/data-id="(\d+)"/i);
                    if (fidFromMatch && fidFromMatch[1] && fidFromMatch[1] !== '0') {
                        fid = fidFromMatch[1];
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
                const urlParts = FEBBOX_TEST_SHARE_URL.split('/');
                const potentialKey = urlParts[urlParts.length - 1];
                if (/^[a-zA-Z0-9-]+$/.test(potentialKey)) shareKey = potentialKey;
            }

            if (!fid || !shareKey) {
                const message = 'Could not extract necessary FID or Share Key from the test page.';
                logger.info('[validate-cookie] Could not extract share identifiers');
                return res.json({ isValid: false, message });
            }

            const playerPostData = new URLSearchParams();
            playerPostData.append('fid', fid);
            playerPostData.append('share_key', shareKey);

            const playerResponse = await axios.post(FEBBOX_PLAYER_URL, playerPostData.toString(), {
                headers: {
                    'User-Agent': 'Mozilla/5.0',
                    'Content-Type': 'application/x-www-form-urlencoded',
                    Cookie: cookieForRequest
                },
                timeout: 15000,
                maxContentLength: 5 * 1024 * 1024
            });

            if (playerResponse.data && typeof playerResponse.data === 'string') {
                if (
                    playerResponse.data.includes('sources = [') ||
                    (playerResponse.data.includes('http') &&
                        (playerResponse.data.includes('.mp4') || playerResponse.data.includes('.m3u8')))
                ) {
                    logger.info('[validate-cookie] Player sources found; cookie is valid');
                    return res.json({ isValid: true, message: 'Cookie successfully fetched video sources.' });
                }
            }

            let playerResponseMessage = 'Player did not return valid video sources.';
            if (playerResponse.data && typeof playerResponse.data === 'object') {
                playerResponseMessage =
                    playerResponse.data.msg || JSON.stringify(playerResponse.data).substring(0, 100);
            } else if (playerResponse.data && typeof playerResponse.data === 'string') {
                playerResponseMessage = `Player returned: ${playerResponse.data.substring(0, 100)}...`;
            }

            logger.info('[validate-cookie] Player did not return valid sources', { message: playerResponseMessage });
            return res.json({ isValid: false, message: playerResponseMessage });
        } catch (error) {
            logger.error('[validate-cookie] Validation failed', { error });
            let errorMessage = 'Failed to validate cookie.';
            if (error.code === 'ECONNABORTED') {
                errorMessage = 'Validation timed out connecting to FebBox.';
            } else if (error.response) {
                errorMessage = `FebBox server error: ${error.response.status}`;
            }
            return res.status(500).json({ isValid: false, message: errorMessage });
        }
    });

    router.post('/api/febbox-flow', async (req, res) => {
        try {
            const { cookie } = req.body || {};
            if (!cookie || typeof cookie !== 'string') {
                return res.status(400).json({ ok: false, message: 'cookie is required' });
            }
            const headers = {
                'User-Agent': 'Mozilla/5.0',
                Accept: 'application/json, text/javascript, */*; q=0.01',
                Cookie: cookie.startsWith('ui=') ? cookie : `ui=${cookie}`
            };
            const response = await axios.get('https://www.febbox.com/console/user_cards', {
                headers,
                timeout: 12000,
                maxContentLength: 1024 * 1024,
                validateStatus: () => true
            });
            if (!response.data || !response.data.data || !response.data.data.flow) {
                return res.status(200).json({
                    ok: false,
                    message: `Unexpected response (status ${response.status})`
                });
            }
            const flow = response.data.data.flow;
            return res.json({
                ok: true,
                flow: {
                    traffic_limit_mb: flow.traffic_limit_mb,
                    traffic_usage_mb: flow.traffic_usage_mb,
                    reset_at: flow.reset_at,
                    is_vip: flow.is_vip
                }
            });
        } catch (error) {
            logger.error('[febbox-flow] Request failed', { error });
            return res.status(500).json({ ok: false, message: 'Failed to fetch FebBox flow.' });
        }
    });

    router.get('/api/region-status', (req, res) => {
        res.json({
            regionAvailability: {},
            usedFallback: null,
            lastRequestedRegion: getRequestConfig().region || null
        });
    });

    return router;
}

module.exports = {
    createApiRouter
};
