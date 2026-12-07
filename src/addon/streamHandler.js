/**
 * Stream handler: content resolution, provider dispatch, and response formatting.
 *
 * Provider fetching/caching lives in src/services/streamService.js. This module
 * keeps the existing Stremio-facing stream shape and title/formatting behavior.
 */

const { normalizeStreams } = require('../protocol/stream');

function createStreamHandler(deps) {
    const {
        getRequestConfig,
        fetchWithRetry,
        sendAnalyticsEvent,
        TMDB_API_URL,
        TMDB_API_KEY,
        convertImdbToTmdb,
        hasCookieConfigured,
        ENABLE_4KHDHUB_PROVIDER,
        EXTERNAL_UHDMOVIES_URL,
        EXTERNAL_MOVIESMOD_URL,
        EXTERNAL_TOPMOVIES_URL,
        streamCache,
        fetchAllProviderStreams,
        formatDuration
    } = deps;

    return async (args) => {
        const requestStartTime = Date.now(); // Start total request timer
        let providerTimings = {};

        const { type, id, config: sdkConfig } = args;

        // Read request-scoped config from AsyncLocalStorage; never from a global.
        const requestSpecificConfig = getRequestConfig();

        // Defense in depth: server.js rejects unauthorized stream requests first.
        if (process.env.ADDON_ACCESS_KEY && requestSpecificConfig.authorized !== true) {
            throw new Error('Addon key missing or invalid.');
        }

        // Mask sensitive fields for logs
        const maskedForLog = (() => {
            try {
                const clone = JSON.parse(JSON.stringify(requestSpecificConfig));
                if (clone.cookie) clone.cookie = '[PRESENT: ****]';
                if (clone.cookies && Array.isArray(clone.cookies)) clone.cookies = `[${clone.cookies.length} cookies]`;
                if (clone.scraper_api_key) clone.scraper_api_key = '[PRESENT: ****]';
                if (clone.chosenFebboxBaseCookieForRequest) clone.chosenFebboxBaseCookieForRequest = '[PRESENT: ****]';
                if (clone.accessKey) clone.accessKey = '[PRESENT: ****]';
                if (clone.sdkConfig) clone.sdkConfig = '[PRESENT: ****]';
                return clone;
            } catch (_) {
                return { masked: true };
            }
        })();
        console.log(`[addon.js] Read request config: ${JSON.stringify(maskedForLog)}`);

        // NEW: Get minimum quality preferences
        const minQualitiesPreferences = requestSpecificConfig.minQualities || {};
        if (Object.keys(minQualitiesPreferences).length > 0) {
            console.log(`[addon.js] Minimum quality preferences: ${JSON.stringify(minQualitiesPreferences)}`);
        } else {
            console.log(`[addon.js] No minimum quality preferences set by user.`);
        }

        // NEW: Get codec exclude preferences
        const excludeCodecsPreferences = requestSpecificConfig.excludeCodecs || {};
        if (Object.keys(excludeCodecsPreferences).length > 0) {
            console.log(`[addon.js] Codec exclude preferences: ${JSON.stringify(excludeCodecsPreferences)}`);
        } else {
            console.log(`[addon.js] No codec exclude preferences set by user.`);
        }

        console.log('--- FULL ARGS OBJECT (from SDK) ---');
        console.log(
            JSON.stringify(
                {
                    ...args,
                    config:
                        sdkConfig && typeof sdkConfig === 'object'
                            ? `[keys: ${Object.keys(sdkConfig).join(', ')}]`
                            : undefined
                },
                null,
                2
            )
        );
        console.log('--- SDK ARGS.CONFIG ---');
        console.log(
            sdkConfig && typeof sdkConfig === 'object' ? `[keys: ${Object.keys(sdkConfig).join(', ')}]` : 'none'
        );
        console.log('---------------------------------');

        // Helper to get flag emoji from URL hostname
        const getFlagEmojiForUrl = (url) => {
            try {
                const hostname = new URL(url).hostname;
                // Match common patterns like xx, xxN, xxNN at the start of a part of the hostname
                const match = hostname.match(/^([a-zA-Z]{2,3})[0-9]{0,2}(?:[.-]|$)/i);
                if (match && match[1]) {
                    const countryCode = match[1].toLowerCase();
                    const flagMap = {
                        us: '🇺🇸',
                        usa: '🇺🇸',
                        gb: '🇬🇧',
                        uk: '🇬🇧',
                        ca: '🇨🇦',
                        de: '🇩🇪',
                        fr: '🇫🇷',
                        nl: '🇳🇱',
                        hk: '🇭🇰',
                        sg: '🇸🇬',
                        jp: '🇯🇵',
                        au: '🇦🇺',
                        in: '🇮🇳'
                        // Add more as needed
                    };
                    return flagMap[countryCode] || ''; // Return empty string if no match
                }
            } catch (e) {
                // Invalid URL or other error
            }
            return ''; // Default to empty string
        };

        // Use values from requestSpecificConfig (derived from global)
        let userRegionPreference = requestSpecificConfig.region || null;
        let userCookie = requestSpecificConfig.cookie || null; // Already decoded by server.js
        let userScraperApiKey = requestSpecificConfig.scraper_api_key || null; // NEW: Get ScraperAPI Key

        // Combine single cookie + cookies array into unified list for ShowBox
        // This ensures both single cookie and multi-cookie setups work
        const cookiesFromArray = Array.isArray(requestSpecificConfig.cookies) ? requestSpecificConfig.cookies : [];
        const allCookies = [];

        // Add single cookie first (priority)
        if (userCookie && userCookie.trim()) {
            allCookies.push(userCookie.trim());
        }

        // Add cookies from array (deduplicate)
        for (const c of cookiesFromArray) {
            if (c && c.trim() && !allCookies.includes(c.trim())) {
                allCookies.push(c.trim());
            }
        }

        if (allCookies.length > 0) {
            console.log(`[addon.js] Combined ${allCookies.length} unique cookie(s) for ShowBox`);
        }

        // Log the request information in a more detailed way
        console.log(`Stream request for Stremio type: '${type}', id: '${id}'`);

        let selectedProvidersArray = null;
        if (requestSpecificConfig.providers) {
            selectedProvidersArray = requestSpecificConfig.providers.split(',').map((p) => p.trim().toLowerCase());
        }

        // Detect presence of cookies (single or array)
        const hasAnyCookies =
            allCookies.length > 0 || (typeof hasCookieConfigured === 'function' && hasCookieConfigured());
        console.log(
            `Effective request details: ${JSON.stringify({
                regionPreference: userRegionPreference || 'none',
                hasCookie: hasAnyCookies,
                cookieCount: allCookies.length,
                selectedProviders: selectedProvidersArray ? selectedProvidersArray.join(', ') : 'all'
            })}`
        );

        if (userRegionPreference) {
            console.log(`[addon.js] Using region from global config: ${userRegionPreference}`);
        } else {
            console.log(`[addon.js] No region preference found in global config.`);
        }

        if (allCookies.length > 0) {
            const cookieSource = userCookie ? 'single' : 'array';
            console.log(
                `[addon.js] Using personal cookie(s): ${allCookies.length} cookie(s) available (source: ${cookieSource})`
            );
        } else if (hasAnyCookies) {
            console.log('[addon.js] Using local FebBox cookie from cookies.txt or environment.');
        } else {
            console.log(`[addon.js] No cookie found in global config.`);
        }

        if (selectedProvidersArray) {
            console.log(`[addon.js] Using providers from global config: ${selectedProvidersArray.join(', ')}`);
        } else {
            console.log('[addon.js] No specific providers selected by user in global config, will attempt all.');
        }

        if (type !== 'movie' && type !== 'series' && type !== 'tv') {
            return { streams: [] };
        }

        let tmdbId;
        let tmdbTypeFromId;
        let seasonNum = null;
        let episodeNum = null;
        let initialTitleFromConversion = null;
        let isAnimation = false; // <--- New flag to track if content is animation

        const idParts = id.split(':');

        if (idParts[0] === 'tmdb') {
            tmdbId = idParts[1];
            tmdbTypeFromId = type === 'movie' ? 'movie' : 'tv';
            console.log(`  Received TMDB ID directly: ${tmdbId} for type ${tmdbTypeFromId}`);

            // Check for season and episode
            if (idParts.length >= 4 && (type === 'series' || type === 'tv')) {
                seasonNum = parseInt(idParts[2], 10);
                episodeNum = parseInt(idParts[3], 10);
                console.log(`  Parsed season ${seasonNum}, episode ${episodeNum} from Stremio ID`);
            }
        } else if (id.startsWith('tt')) {
            console.log(`  Received IMDb ID: ${id}. Attempting to convert to TMDB ID.`);

            const imdbParts = id.split(':');
            let baseImdbId = id; // Default to full ID for movies

            if (imdbParts.length >= 3 && (type === 'series' || type === 'tv')) {
                seasonNum = parseInt(imdbParts[1], 10);
                episodeNum = parseInt(imdbParts[2], 10);
                baseImdbId = imdbParts[0]; // Use only the IMDb ID part for conversion
                console.log(`  Parsed season ${seasonNum}, episode ${episodeNum} from IMDb ID parts`);
            }

            // Pass userRegionPreference and expected type to convertImdbToTmdb
            const conversionResult = await convertImdbToTmdb(baseImdbId, userRegionPreference, type);
            if (conversionResult && conversionResult.tmdbId && conversionResult.tmdbType) {
                tmdbId = conversionResult.tmdbId;
                tmdbTypeFromId = conversionResult.tmdbType;
                initialTitleFromConversion = conversionResult.title; // Capture title from conversion
                console.log(
                    `  Successfully converted IMDb ID ${baseImdbId} to TMDB ${tmdbTypeFromId} ID ${tmdbId} (${initialTitleFromConversion || 'No title returned'})`
                );
            } else {
                console.log(`  Failed to convert IMDb ID ${baseImdbId} to TMDB ID.`);
                return { streams: [] };
            }
        } else {
            console.log(`  Unrecognized ID format: ${id}`);
            return { streams: [] };
        }

        if (!tmdbId || !tmdbTypeFromId) {
            console.log('  Could not determine TMDB ID or type after processing Stremio ID.');
            return { streams: [] };
        }

        let movieOrSeriesTitle = initialTitleFromConversion;
        let movieOrSeriesYear = null;
        let seasonTitle;

        if (tmdbId && TMDB_API_KEY) {
            try {
                let detailsUrl;
                if (tmdbTypeFromId === 'movie') {
                    detailsUrl = `${TMDB_API_URL}/movie/${tmdbId}?api_key=${TMDB_API_KEY}&language=en-US`;
                } else {
                    // 'tv'
                    detailsUrl = `${TMDB_API_URL}/tv/${tmdbId}?api_key=${TMDB_API_KEY}&language=en-US`;
                }

                console.log(`Fetching details from TMDB: ${detailsUrl}`);
                const tmdbDetailsResponse = await fetchWithRetry(detailsUrl, {});
                if (!tmdbDetailsResponse.ok) throw new Error(`TMDB API error: ${tmdbDetailsResponse.status}`);
                const tmdbDetails = await tmdbDetailsResponse.json();

                if (tmdbTypeFromId === 'movie') {
                    if (!movieOrSeriesTitle) movieOrSeriesTitle = tmdbDetails.title;
                    movieOrSeriesYear = tmdbDetails.release_date ? tmdbDetails.release_date.substring(0, 4) : null;
                } else {
                    // 'tv'
                    if (!movieOrSeriesTitle) movieOrSeriesTitle = tmdbDetails.name;
                    movieOrSeriesYear = tmdbDetails.first_air_date ? tmdbDetails.first_air_date.substring(0, 4) : null;
                }
                console.log(
                    `  Fetched/Confirmed TMDB details: Title='${movieOrSeriesTitle}', Year='${movieOrSeriesYear}'`
                );

                // NEW: Fetch season-specific title for TV shows
                if (tmdbTypeFromId === 'tv' && seasonNum) {
                    const seasonDetailsUrl = `${TMDB_API_URL}/tv/${tmdbId}/season/${seasonNum}?api_key=${TMDB_API_KEY}&language=en-US`;
                    console.log(`Fetching season details from TMDB: ${seasonDetailsUrl}`);
                    try {
                        const seasonDetailsResponse = await fetchWithRetry(seasonDetailsUrl, {});
                        if (seasonDetailsResponse.ok) {
                            const seasonDetails = await seasonDetailsResponse.json();
                            seasonTitle = seasonDetails.name;
                            console.log(`  Fetched season title: "${seasonTitle}"`);
                        }
                    } catch (e) {
                        console.warn(`Could not fetch season-specific title: ${e.message}`);
                    }
                }

                // Check for Animation genre
                if (tmdbDetails.genres && Array.isArray(tmdbDetails.genres)) {
                    if (tmdbDetails.genres.some((genre) => genre.name.toLowerCase() === 'animation')) {
                        isAnimation = true;
                        console.log('  Content identified as Animation based on TMDB genres.');
                    }
                }
            } catch (e) {
                console.error(`  Error fetching details from TMDB: ${e.message}`);
            }
        } else if (tmdbId && !TMDB_API_KEY) {
            console.warn('TMDB_API_KEY is not configured. Cannot fetch full title/year/genres.');
        }

        // --- Send Analytics Event ---
        if (movieOrSeriesTitle) {
            sendAnalyticsEvent('stream_request', {
                content_type: tmdbTypeFromId,
                content_id: tmdbId,
                content_title: movieOrSeriesTitle,
                content_year: movieOrSeriesYear || 'N/A',
                selected_providers: selectedProvidersArray ? selectedProvidersArray.join(',') : 'all',
                // Custom dimension for tracking if it's an animation
                is_animation: isAnimation ? 'true' : 'false'
            });
        }

        let combinedRawStreams = [];

        // --- Registry-driven provider fetching with caching ---
        console.log('[Stream Service] Fetching streams from enabled providers...');

        try {
            const providerResult = await fetchAllProviderStreams({
                tmdbId,
                imdbId: id.startsWith('tt') ? id.split(':')[0] : null,
                mediaType: tmdbTypeFromId,
                title: movieOrSeriesTitle,
                year: movieOrSeriesYear,
                seasonNum,
                episodeNum,
                region: userRegionPreference,
                cookie: userCookie,
                cookies: allCookies,
                scraperApiKey: userScraperApiKey,
                selectedProviders: selectedProvidersArray,
                minQualities: minQualitiesPreferences,
                excludeCodecs: excludeCodecsPreferences,
                externalProviders: {
                    uhdmovies: EXTERNAL_UHDMOVIES_URL,
                    moviesmod: EXTERNAL_MOVIESMOD_URL,
                    topmovies: EXTERNAL_TOPMOVIES_URL
                },
                cache: streamCache,
                bypassCache: requestSpecificConfig.bypassCache === true,
                timeoutMs: 45000
            });

            providerTimings = providerResult.timings;

            // Preserve the existing combined-stream ordering.
            const providerOrder = [
                'showbox',
                'cimacloud',
                'akwam',
                'arabseed',
                'moviebox',
                '7movies',
                'movy',
                'nxsha',
                'nocturne',
                'vidrock',
                'uhdmovies',
                '4khdhub',
                'vidlink',
                'castle',
                'vegamovies',
                'streamflix',
                'hdhub4u',
                'moviesmod',
                'topmovies',
                'moviesdrive',
                'soapertv',
                'vidzee',
                'mp4hydra',
                'vidsrc',
                'vixsrc'
            ];
            for (const providerId of providerOrder) {
                const streams = providerResult.providers[providerId] || [];
                if (streams.length > 0) combinedRawStreams.push(...streams);
            }

            console.log(`Total raw streams after provider-ordered fetch: ${combinedRawStreams.length}`);
        } catch (error) {
            console.error('Error during provider fetching:', error);
        }

        if (combinedRawStreams.length === 0) {
            console.log(`  No streams found from any provider for TMDB ${tmdbTypeFromId}/${tmdbId}`);
            return { streams: [] };
        }

        console.log(`Total streams after provider-level sorting: ${combinedRawStreams.length}`);

        // Format and send the response
        const stremioStreamObjects = combinedRawStreams.map((stream) => {
            // --- Special handling for MoviesMod which has pre-formatted titles ---
            if (stream.provider === 'MoviesMod') {
                return {
                    name: stream.name, // Use the simple name from provider
                    title: stream.title, // Use the detailed title from provider
                    url: stream.url,
                    type: 'url',
                    availability: 2,
                    behaviorHints: {
                        notWebReady: true
                    }
                };
            }

            // --- NEW: Special handling for TopMovies to use its pre-formatted titles ---
            if (stream.provider === 'TopMovies') {
                return {
                    name: stream.name, // Use the name from the provider, e.g., "TopMovies - 1080p"
                    title: stream.title, // Use the title from the provider, e.g., "Filename.mkv\nSize"
                    url: stream.url,
                    type: 'url',
                    availability: 2,
                    behaviorHints: {
                        notWebReady: true
                    }
                };
            }

            // --- NEW: Special handling for MoviesDrive to use its pre-formatted titles ---
            if (stream.provider === 'MoviesDrive') {
                return {
                    name: stream.name, // Use the name from the provider, e.g., "MoviesDrive (Pixeldrain) - 2160p"
                    title: stream.title, // Use the title from the provider, e.g., "Title\nSize\nFilename"
                    url: stream.url,
                    type: 'url',
                    availability: 2,
                    behaviorHints: {
                        notWebReady: true
                    }
                };
            }

            let displayTitle;

            if (stream.provider === 'ShowBox' && stream.title) {
                displayTitle = stream.title; // Use the raw filename from ShowBox
            } else if (stream.provider === 'UHDMovies' && stream.fileName) {
                const cleanFileName = stream.fileName.replace(/\.[^/.]+$/, '').replace(/[._]/g, ' ');
                displayTitle = cleanFileName; // Use the cleaned filename as the main title
            } else if (stream.provider === 'UHDMovies' && stream.fullTitle) {
                displayTitle = stream.fullTitle;
            } else if (stream.provider === '4KHDHub' && stream.title) {
                displayTitle = stream.title; // Use the enhanced title that includes filename and size
            } else if (tmdbTypeFromId === 'tv' && seasonNum !== null && episodeNum !== null && movieOrSeriesTitle) {
                displayTitle = `${movieOrSeriesTitle} S${String(seasonNum).padStart(2, '0')}E${String(episodeNum).padStart(2, '0')}`;
            } else if (movieOrSeriesTitle) {
                if (tmdbTypeFromId === 'movie' && movieOrSeriesYear) {
                    displayTitle = `${movieOrSeriesTitle} (${movieOrSeriesYear})`;
                } else {
                    displayTitle = movieOrSeriesTitle;
                }
            } else {
                displayTitle = stream.title || 'Unknown Title'; // Fallback to the title from the raw stream data
            }

            const flagEmoji = getFlagEmojiForUrl(stream.url);

            let providerDisplayName = stream.provider; // Default to the existing provider name
            if (stream.provider === 'ShowBox') {
                providerDisplayName = 'ShowBox';
                if (hasAnyCookies) {
                    providerDisplayName += ' ⚡';
                } else {
                    providerDisplayName += ' (SLOW)';
                }
            } else if (stream.provider === 'Soaper TV') {
                providerDisplayName = 'Soaper TV';
            } else if (stream.provider === 'VidZee') {
                if (stream.language) {
                    providerDisplayName = `VidZee ${stream.language.toUpperCase()}`;
                }
            } else if (stream.provider === 'MP4Hydra') {
                // Extract server number from title if present
                const serverMatch = stream.title && stream.title.match(/\[MP4Hydra (#\d+)\]/);
                if (serverMatch && serverMatch[1]) {
                    providerDisplayName = `MP4Hydra ${serverMatch[1]}`;
                } else {
                    providerDisplayName = 'MP4Hydra';
                }
            } else if (stream.provider === 'UHDMovies') {
                providerDisplayName = 'UHDMovies';
            } else if (stream.provider === 'MoviesMod') {
                providerDisplayName = 'MoviesMod';
            } else if (stream.provider === 'TopMovies') {
                providerDisplayName = 'TopMovies';
            } else if (stream.provider === 'MoviesDrive') {
                providerDisplayName = 'MoviesDrive';
            } else if (stream.provider === '4KHDHub') {
                providerDisplayName = '4KHDHub';
            } else if (stream.provider === 'Vixsrc') {
                providerDisplayName = 'Vixsrc';
            } else if (stream.provider === 'MovieBox') {
                providerDisplayName = 'MovieBox';
            } else if (stream.provider === 'PStream') {
                providerDisplayName = '🌐 ShowBox ⚡'; // PStream streams should show as ShowBox with lightning
            }

            let nameDisplay;
            if (stream.provider === 'MP4Hydra') {
                // For MP4Hydra, we want to show the server number prominently
                const qualityLabel = stream.quality || 'UNK';
                nameDisplay = `${providerDisplayName} - ${qualityLabel}`;
            } else if (stream.provider === 'UHDMovies') {
                // For UHDMovies, show quality prominently
                const qualityLabel = stream.quality || 'UNK';
                nameDisplay = `${providerDisplayName} - ${qualityLabel}`;
            } else if (stream.provider === 'MoviesMod') {
                // For MoviesMod, use the enhanced stream title that comes from the provider
                // which includes detailed quality, codec, size, language and method information
                nameDisplay = stream.title || `${providerDisplayName} - ${stream.quality || 'UNK'}`;
            } else if (stream.provider === 'TopMovies') {
                nameDisplay = stream.title || `${providerDisplayName} - ${stream.quality || 'UNK'}`;
            } else if (stream.provider === 'MoviesDrive') {
                // For MoviesDrive, use the enhanced stream title that comes from the provider
                // which includes detailed quality, source, and size information
                nameDisplay = stream.name || `${providerDisplayName} - ${stream.quality || 'UNK'}`;
            } else if (stream.provider === 'VidRock') {
                // Keep the server and language in the label; several VidRock
                // servers can expose the same quality.
                nameDisplay = stream.name || `${providerDisplayName} - ${stream.quality || 'UNK'}`;
            } else if (stream.provider === '4KHDHub') {
                // For 4KHDHub, extract metadata from stream title and enhance the name
                const extractMetadata = (title) => {
                    if (!title) return { nameMetadata: [], audioMetadata: [] };
                    const nameMetadata = [];
                    const audioMetadata = [];

                    // Check for HDR formats
                    if (/HDR10/i.test(title)) nameMetadata.push('HDR10');
                    if (/\bDV\b|Dolby.?Vision/i.test(title)) nameMetadata.push('DV');
                    if (/HDR/i.test(title) && !nameMetadata.includes('HDR10')) nameMetadata.push('HDR');

                    // Check for source formats
                    if (/BluRay|Blu-ray|BDRip|BRRip/i.test(title)) nameMetadata.push('BluRay');
                    if (/WEB-?DL|WEBRip/i.test(title)) nameMetadata.push('WEB');
                    if (/REMUX/i.test(title)) nameMetadata.push('REMUX');
                    if (/DVD/i.test(title)) nameMetadata.push('DVD');

                    // Check for special formats
                    if (/IMAX/i.test(title)) nameMetadata.push('IMAX');

                    // Check for audio formats (for title field)
                    if (/ATMOS/i.test(title)) audioMetadata.push('ATMOS');
                    if (/DTS/i.test(title)) audioMetadata.push('DTS');

                    return { nameMetadata, audioMetadata };
                };

                // Create abbreviated server name mapping for 4KHDHub
                const getAbbreviatedServerName = (streamName) => {
                    if (!streamName) return `${providerDisplayName} - ${stream.quality || 'UNK'}`;

                    const serverMappings = {
                        HubCloud: '[HC]',
                        Pixeldrain: '[PD]',
                        'FSL Server': '[FSL]',
                        BuzzServer: '[BS]',
                        'S3 Server': '[S3]',
                        '10Gbps Server': '[10G]',
                        HubDrive: '[HD]',
                        'Direct Link': '[DL]'
                    };

                    // Extract server name from stream.name (format: "4KHDHub - ServerName - Quality")
                    const match = streamName.match(/4KHDHub - ([^-]+)/);
                    if (match) {
                        const serverName = match[1].trim();
                        const abbreviation =
                            serverMappings[serverName] || `[${serverName.substring(0, 3).toUpperCase()}]`;

                        // Format quality display
                        const quality = stream.quality || 'UNK';
                        let qualityDisplay;
                        if (quality === '2160' || quality === 2160 || quality === '2160p') {
                            qualityDisplay = '4K';
                        } else if (typeof quality === 'string' && quality.endsWith('p')) {
                            qualityDisplay = quality; // Already has 'p' suffix
                        } else {
                            qualityDisplay = `${quality}p`;
                        }

                        return `4KHDHub ${abbreviation} - ${qualityDisplay}`;
                    }

                    return streamName;
                };

                const baseName = getAbbreviatedServerName(stream.name);
                const { nameMetadata, audioMetadata } = extractMetadata(stream.title);

                // Store audio metadata for later use in title field
                stream.audioMetadata = audioMetadata;

                if (nameMetadata.length > 0) {
                    nameDisplay = `${baseName} | ${nameMetadata.join(' | ')}`;
                } else {
                    nameDisplay = baseName;
                }
            } else if (stream.provider === 'Vixsrc') {
                // For Vixsrc, show quality prominently
                const qualityLabel = stream.quality || 'UNK';
                nameDisplay = `${providerDisplayName} - ${qualityLabel}`;
            } else if (stream.provider === 'MovieBox') {
                // For MovieBox, use the name field from the provider (includes language if detected)
                nameDisplay = stream.name || `${providerDisplayName} - ${stream.quality || 'UNK'}`;
            } else {
                // For other providers
                const qualityLabel = stream.quality || 'UNK';
                // Skip flag emoji for PStream streams
                if (stream.provider === 'PStream') {
                    nameDisplay = `${providerDisplayName} - ${qualityLabel}`;
                } else if (flagEmoji) {
                    nameDisplay = `${flagEmoji} ${providerDisplayName} - ${qualityLabel}`;
                } else {
                    nameDisplay = `${providerDisplayName} - ${qualityLabel}`;
                }
            }

            const nameVideoTechTags = [];
            if (stream.codecs && Array.isArray(stream.codecs)) {
                // For ShowBox, include all HDR-related codecs
                if (stream.provider === 'ShowBox') {
                    if (stream.codecs.includes('DV')) {
                        nameVideoTechTags.push('DV');
                    }
                    if (stream.codecs.includes('HDR10+')) {
                        nameVideoTechTags.push('HDR10+');
                    }
                    if (stream.codecs.includes('HDR')) {
                        nameVideoTechTags.push('HDR');
                    }
                }
                // For any other provider (that isn't UHDMovies), use the original behavior
                else if (stream.provider !== 'UHDMovies') {
                    if (stream.codecs.includes('DV')) {
                        nameVideoTechTags.push('DV');
                    } else if (stream.codecs.includes('HDR10+')) {
                        nameVideoTechTags.push('HDR10+');
                    } else if (stream.codecs.includes('HDR')) {
                        nameVideoTechTags.push('HDR');
                    }
                }
            }
            if (nameVideoTechTags.length > 0) {
                nameDisplay += ` | ${nameVideoTechTags.join(' | ')}`;
            }

            let titleParts = [];

            if (stream.codecs && Array.isArray(stream.codecs) && stream.codecs.length > 0) {
                // A more specific order for codecs
                const codecOrder = ['DV', 'HDR', 'Atmos', 'DTS-HD', 'DTS', 'EAC3', 'AC3', 'H.265', 'H.264', '10-bit'];
                const sortedCodecs = stream.codecs.slice().sort((a, b) => {
                    const indexA = codecOrder.indexOf(a);
                    const indexB = codecOrder.indexOf(b);
                    if (indexA === -1 && indexB === -1) return 0;
                    if (indexA === -1) return 1;
                    if (indexB === -1) return -1;
                    return indexA - indexB;
                });
                titleParts.push(...sortedCodecs);
            }

            // Prepare optional quota line for ShowBox personal cookie usage
            let quotaLine = '';

            if (stream.size && stream.size !== 'Unknown size' && !stream.size.toLowerCase().includes('n/a')) {
                let sizeWithAudio = stream.size;

                // Add audio metadata for 4KHDHub after size with dot separation
                if (stream.provider === '4KHDHub' && stream.audioMetadata && stream.audioMetadata.length > 0) {
                    sizeWithAudio += ' • ' + stream.audioMetadata.join(' • ');
                }

                // Quota remaining is not part of the request context yet. When it
                // is added, it belongs in the context, not a global variable.

                titleParts.push(sizeWithAudio);
            }

            const titleSecondLine = titleParts.join(' • ');
            let finalTitle = titleSecondLine
                ? `${displayTitle}
${titleSecondLine}`
                : displayTitle;

            // Append quota line (if any) right after size/codec line
            if (quotaLine) {
                finalTitle += `${quotaLine}`;
            }

            // Add warning for ShowBox if no personal cookie is present
            if (stream.provider === 'ShowBox' && !hasAnyCookies) {
                const warningMessage = '⚠️ Slow? Add personal FebBox cookie in addon config for faster streaming.';
                finalTitle += `
${warningMessage}`;
            }

            // Use provider's behaviorHints if available, otherwise default to notWebReady: true
            const behaviorHints = stream.behaviorHints || { notWebReady: true };

            return {
                name: nameDisplay,
                title: finalTitle,
                url: stream.url,
                type: 'url', // CRITICAL: This is the type of the stream itself, not the content
                availability: 2,
                behaviorHints: behaviorHints
            };
        });

        console.log('--- BEGIN Stremio Stream Objects to be sent ---');
        // Log first 3 streams to keep logs shorter
        const streamSample = stremioStreamObjects.slice(0, 3);
        console.log(JSON.stringify(streamSample, null, 2));
        if (stremioStreamObjects.length > 3) {
            console.log(`... and ${stremioStreamObjects.length - 3} more streams`);
        }
        console.log('--- END Stremio Stream Objects to be sent ---');

        // No need to clean up global variables since we're not using them anymore
        const requestEndTime = Date.now();
        const totalRequestTime = requestEndTime - requestStartTime;
        console.log(`Request for ${id} completed successfully`);

        // --- Timings Summary ---
        console.log('--- Request Timings Summary ---');
        console.log(JSON.stringify(providerTimings, null, 2));
        console.log(`Total Request Time: ${formatDuration(totalRequestTime)}`);
        console.log('-------------------------------');

        // Check if 4KHDHub is not selected and add informational stream
        const is4KHDHubSelected = !selectedProvidersArray || selectedProvidersArray.includes('4khdhub');
        if (!is4KHDHubSelected && ENABLE_4KHDHUB_PROVIDER) {
            console.log('[4KHDHub] Not selected by user - adding informational stream');

            // Create informational stream about 4KHDHub
            const infoStream = {
                name: '🎯 4KHDHub - Wide Content Available',
                title: `Enable 4KHDHub Provider

• Multiple servers (HubCloud, Pixeldrain, BuzzServer)
• Extensive movie & TV collection
• Fast streaming with quality options

Add "4khdhub" to your provider configuration`,
                url: 'https://github.com/tapframe/NuvioStreamsAddon#4khdhub-provider',
                type: 'url',
                availability: 1,
                behaviorHints: {
                    notWebReady: false // This is informational, so web-ready
                }
            };

            stremioStreamObjects.push(infoStream);
        }

        return {
            streams: normalizeStreams(stremioStreamObjects)
        };
    };
}

module.exports = {
    createStreamHandler
};
