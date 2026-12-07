/**
 * Central provider registry.
 *
 * This is intentionally metadata-only: provider modules are loaded lazily by
 * the diagnostic scripts so that simply reading the registry has no side
 * effects (no dotenv, no network clients, no console output).
 *
 * `status` values:
 *   working        - returns streams in the latest baseline
 *   degraded       - reachable, but returns no streams or partial results
 *   api-changed    - upstream is alive but the API/schema changed
 *   parser-broken  - upstream is alive but HTML/playlist parsing is broken
 *   dead-domain    - upstream domain no longer resolves
 *   blocked        - TLS/Cloudflare/geo block from the test network
 *   untested       - not yet evaluated
 */

const PROVIDERS = [
    {
        id: 'showbox',
        name: 'ShowBox',
        modulePath: './Showbox',
        adapterPath: './adapters/showbox',
        exportName: 'getStreamsFromTmdbId',
        envFlag: null,
        input: 'tmdb',
        requiresTitle: false,
        domains: ['www.showbox.media', 'www.febbox.com', 'shegu.net'],
        status: 'working',
        notes: 'Fixed 2026-11-30: showbox.media search -> /index/share_link -> FebBox file API. Discovery and public file listing are anonymous; quality links and playback require a valid FebBox ui cookie (cookies.txt or FEBBOX_UI_COOKIE). Verified Shawshank 4K/1080p and Breaking Bad S01E01 1080p/4K with ffprobe.',
        buildArgs: (ctx) => [
            ctx.mediaType,
            ctx.tmdbId,
            ctx.seasonNum,
            ctx.episodeNum,
            ctx.region || null,
            Array.isArray(ctx.cookies) && ctx.cookies.length > 0
                ? ctx.cookies
                : ctx.cookie
                  ? [ctx.cookie]
                  : [],
            ctx.scraperApiKey || null
        ]
    },
    {
        id: 'cimacloud',
        name: 'CimaCloud',
        modulePath: './cimacloud',
        adapterPath: './adapters/cimacloud',
        exportName: 'getCimaCloudStreams',
        envFlag: 'ENABLE_CIMACLOUD_PROVIDER',
        input: 'tmdb',
        requiresTitle: false,
        domains: ['cima-cloud.com', 'cloud-day.online', '1654865.xyz'],
        status: 'working',
        notes: 'Arabic-focused catalogue with Arabic subs/dubs. Live-verified with Inception and Breaking Bad S01E01; HLS playback uses the cimacloud signed proxy preset. Several Arabic-title searches were not found, so coverage needs further auditing.',
        buildArgs: (ctx) => [ctx.tmdbId, ctx.mediaType, ctx.seasonNum, ctx.episodeNum]
    },
    {
        id: 'akwam',
        name: 'Akwam',
        modulePath: './akwam',
        adapterPath: './adapters/akwam',
        exportName: 'getAkwamStreams',
        envFlag: 'ENABLE_AKWAM_PROVIDER',
        input: 'tmdb',
        requiresTitle: false,
        domains: ['akwam.ss', 'akwam.cx', 'downet.net', 'dl365s.com'],
        status: 'working',
        notes: 'Arabic movies and series. Search is title/season/year-scored so season pages such as Bab Al-Hara S01 resolve correctly. Direct MP4 CDN hosts with expired TLS are served over HTTP with Referer headers.',
        buildArgs: (ctx) => [ctx.tmdbId, ctx.mediaType, ctx.seasonNum, ctx.episodeNum]
    },
    {
        id: 'arabseed',
        name: 'ArabSeed',
        modulePath: './arabseed',
        adapterPath: './adapters/arabseed',
        exportName: 'getArabSeedStreams',
        envFlag: 'ENABLE_ARABSEED_PROVIDER',
        input: 'tmdb',
        requiresTitle: false,
        domains: ['m.myseed.tv', 'd.arabseed.top', 'cdn.makeup'],
        status: 'working',
        notes: 'Arabic movies and series via the MySeed (ArabSeed) mirror. Resolves the public d.arabseed.top direct-download mirrors, probes each MP4, and serves it through the signed /proxy/arabseed range proxy. Verified Inception 1080p/720p and Bab Al-Hara S13E01 720p/480p with ffprobe; Paranormal and Al Hayba resolve but their mirrors currently return transient CDN errors and are dropped.',
        buildArgs: (ctx) => [
            ctx.tmdbId,
            ctx.mediaType,
            ctx.seasonNum,
            ctx.episodeNum,
            ctx.title || null
        ]
    },
    {
        id: 'vidlink',
        name: 'VidLink',
        modulePath: './vidlink',
        adapterPath: './adapters/vidlink',
        exportName: 'getVidLinkStreams',
        envFlag: 'ENABLE_VIDLINK_PROVIDER',
        input: 'tmdb',
        requiresTitle: false,
        domains: ['vidlink.pro', 'enc-dec.app', 'surge.flooderrr.store', 'hakunaymatata.com'],
        status: 'working',
        notes: 'General English movies and TV. Encrypts the TMDB ID via enc-dec.app and returns VidLink’s 480p HEVC DASH transcode through the signed /proxy/vidlink DASH proxy. Verified with dash.js in Chrome (readyState 4, playback); ffprobe in this environment cannot parse DASH. Raw MP4 qualities are not returned because the CDN currently rejects direct requests with 428/429.',
        buildArgs: (ctx) => [
            ctx.tmdbId,
            ctx.mediaType,
            ctx.seasonNum,
            ctx.episodeNum,
            ctx.title || null,
            ctx.year || null
        ]
    },
    {
        id: 'castle',
        name: 'Castle',
        modulePath: './castle',
        adapterPath: './adapters/castle',
        exportName: 'getCastleStreams',
        envFlag: 'ENABLE_CASTLE_PROVIDER',
        input: 'tmdb',
        requiresTitle: false,
        domains: ['api.hlowb.com', 'img1.hscow.com', 'img.hscow.com'],
        status: 'working',
        notes: 'General English movies and TV. Decrypts Castle’s AES-CBC API responses and serves its 720p HLS streams through the signed /proxy/castle preset; Castle’s .jpg segment URLs are MPEG-TS and are exposed as .ts with video/mp2t. Verified Inception and Breaking Bad S01E01 with ffprobe.',
        buildArgs: (ctx) => [
            ctx.tmdbId,
            ctx.mediaType,
            ctx.seasonNum,
            ctx.episodeNum,
            ctx.title || null,
            ctx.year || null
        ]
    },
    {
        id: 'vegamovies',
        name: 'VegaMovies',
        modulePath: './vegamovies',
        adapterPath: './adapters/vegamovies',
        exportName: 'getVegaMoviesStreams',
        envFlag: 'ENABLE_VEGAMOVIES_PROVIDER',
        input: 'tmdb',
        requiresTitle: false,
        domains: [
            'vegamovies.latino',
            'nexdrive.beer',
            'fastdl.beer',
            'video-downloads.googleusercontent.com',
            'pixeldrain.com'
        ],
        status: 'working',
        notes: 'Hindi/English movies and TV. Uses VegaMovies Typesense search (with a WordPress fallback), season-aware post sections, and Nexdrive -> fastdl.beer -> direct Google MKV resolution. Verified Inception and Breaking Bad S01E01 with ffprobe.',
        buildArgs: (ctx) => [
            ctx.tmdbId,
            ctx.mediaType,
            ctx.seasonNum,
            ctx.episodeNum,
            ctx.title || null,
            ctx.year || null,
            ctx.imdbId || null
        ]
    },
    {
        id: 'streamflix',
        name: 'StreamFlix',
        modulePath: './streamflix',
        adapterPath: './adapters/streamflix',
        exportName: 'getStreamFlixStreams',
        envFlag: 'ENABLE_STREAMFLIX_PROVIDER',
        input: 'tmdb',
        requiresTitle: false,
        domains: [
            'api.streamflix.app',
            's1.streamflixserver.site',
            's2.streamflixserver.site',
            's3.streamflixserver.site'
        ],
        status: 'working',
        notes: 'General English movies. Uses the TMDB-keyed data.json catalogue and current s1/s2/s3 MKV mirrors with range support. Movies verified with Inception via ffprobe. TV is intentionally unsupported because the Firebase episode path returns permission_denied.',
        buildArgs: (ctx) => [
            ctx.tmdbId,
            ctx.mediaType,
            ctx.seasonNum,
            ctx.episodeNum,
            ctx.title || null,
            ctx.year || null
        ]
    },
    {
        id: 'soapertv',
        name: 'SoaperTV',
        modulePath: './soapertv',
        adapterPath: './adapters/soapertv',
        exportName: 'getSoaperTvStreams',
        envFlag: 'ENABLE_SOAPERTV_PROVIDER',
        input: 'tmdb',
        requiresTitle: false,
        domains: ['soaper.cc', 'soaper.tv', 'soaper.live', 'soapermovies.tv'],
        status: 'dead-domain',
        notes: 'Upstream shut down: soaper.cc/soaper.tv/soaper.live/soapermovies.tv are parked or for sale; no working official mirror found.',
        buildArgs: (ctx) => [ctx.tmdbId, ctx.mediaType, ctx.seasonNum, ctx.episodeNum]
    },
    {
        id: 'vidsrc',
        name: 'VidSrc',
        modulePath: './vidsrcextractor',
        adapterPath: './adapters/vidsrc',
        exportName: 'getStreamContent',
        envFlag: null,
        input: 'imdb',
        requiresTitle: false,
        domains: ['vidsrc.sh', 'stellarconductornexus.com', 'data.vidsrc.sh'],
        status: 'working',
        notes: 'Fixed 2026-11-30: vidsrc.sh -> vs_src.php -> stellar player -> encrypted data.vidsrc.sh API. Decrypts the ChaCha20 WASM stream list and plays through the signed HLS proxy with token propagation and a player-origin Referer. Movie and TV verified.',
        buildArgs: (ctx) => {
            const id = ctx.mediaType === 'tv'
                ? `${ctx.imdbId}:${ctx.seasonNum}:${ctx.episodeNum}`
                : ctx.imdbId;
            return [id, ctx.mediaType === 'movie' ? 'movie' : 'series'];
        }
    },
    {
        id: 'vidzee',
        name: 'VidZee',
        modulePath: './VidZee',
        adapterPath: './adapters/vidzee',
        exportName: 'getVidZeeStreams',
        envFlag: 'ENABLE_VIDZEE_PROVIDER',
        input: 'tmdb',
        requiresTitle: false,
        domains: ['core.vidzee.wtf', 'player.vidzee.wtf', 'vercetti.org'],
        status: 'working',
        notes: 'Fixed 2026-11-30: uses core.vidzee.wtf/streams with e=0 and plays through the signed HLS proxy (Origin/Referer, file extensions, PNG-wrapped TS unwrapping).',
        buildArgs: (ctx) => [ctx.tmdbId, ctx.mediaType, ctx.seasonNum, ctx.episodeNum]
    },
    {
        id: 'mp4hydra',
        name: 'MP4Hydra',
        modulePath: './MP4Hydra',
        adapterPath: './adapters/mp4hydra',
        exportName: 'getMP4HydraStreams',
        envFlag: 'ENABLE_MP4HYDRA_PROVIDER',
        input: 'tmdb',
        requiresTitle: false,
        domains: ['mp4hydra.org'],
        status: 'blocked',
        notes: 'Upstream shows "Mp4Hydra - Back soon" on every route; info2?v=8 returns 302. Not a parser issue.',
        buildArgs: (ctx) => [ctx.tmdbId, ctx.mediaType, ctx.seasonNum, ctx.episodeNum]
    },
    {
        id: 'uhdmovies',
        name: 'UHDMovies',
        modulePath: './uhdmovies',
        adapterPath: './adapters/uhdmovies',
        exportName: 'getUHDMoviesStreams',
        envFlag: 'ENABLE_UHDMOVIES_PROVIDER',
        input: 'tmdb',
        requiresTitle: false,
        domains: ['uhdmovies.ceo', 'en.thenaukriadda.in', 'driveseed.org'],
        status: 'blocked',
        notes: 'Search and content matching work; download buttons now route through a thenaukriadda SID gate. Driveseed instant links return 400 Invalid or expired link.',
        buildArgs: (ctx) => [ctx.tmdbId, ctx.mediaType, ctx.seasonNum, ctx.episodeNum]
    },
    {
        id: 'moviesmod',
        name: 'MoviesMod',
        modulePath: './moviesmod',
        adapterPath: './adapters/moviesmod',
        exportName: 'getMoviesModStreams',
        envFlag: 'ENABLE_MOVIESMOD_PROVIDER',
        input: 'tmdb',
        requiresTitle: false,
        domains: ['moviesmod.free', 'links.modpro.blog', 'en.thenaukriadda.in', 'driveseed.org'],
        status: 'blocked',
        notes: 'Search works; ModPro links now route through a thenaukriadda ad/SID gate. Driveseed instant links return 400 Invalid or expired link.',
        buildArgs: (ctx) => [ctx.tmdbId, ctx.mediaType, ctx.seasonNum, ctx.episodeNum]
    },
    {
        id: 'topmovies',
        name: 'TopMovies',
        modulePath: './topmovies',
        adapterPath: './adapters/topmovies',
        exportName: 'getTopMoviesStreams',
        envFlag: 'ENABLE_TOPMOVIES_PROVIDER',
        input: 'tmdb',
        requiresTitle: false,
        domains: ['moviesleech.help', 'leechpro.blog', 'en.thenaukriadda.in', 'driveseed.org'],
        status: 'blocked',
        notes: 'Search fixed via /?s=; downloads now route through a thenaukriadda ad/SID gate and driveseed instant links return 400 Invalid or expired link.',
        buildArgs: (ctx) => [ctx.tmdbId, ctx.mediaType, ctx.seasonNum, ctx.episodeNum]
    },
    {
        id: 'moviesdrive',
        name: 'MoviesDrive',
        modulePath: './moviesdrive',
        adapterPath: './adapters/moviesdrive',
        exportName: 'getMoviesDriveStreams',
        envFlag: 'ENABLE_MOVIESDRIVE_PROVIDER',
        input: 'tmdb',
        requiresTitle: false,
        domains: ['new5.moviesdrive.cyou', 'mdrive.lol', 'hubcloud.mov', 'pixeldrain.dev'],
        status: 'working',
        notes: 'Fixed 2026-11-30: uses the WordPress REST search, follows mdrive.lol archives to HubCloud, and returns validated PixelDrain mirrors. Older posts using the retired HubCloud search-recover index are skipped because it returns unrelated files. Requires TMDB_API_KEY.',
        buildArgs: (ctx) => [ctx.tmdbId, ctx.mediaType, ctx.seasonNum, ctx.episodeNum]
    },
    {
        id: '4khdhub',
        name: '4KHDHub',
        modulePath: './4khdhub',
        adapterPath: './adapters/4khdhub',
        exportName: 'get4KHDHubStreams',
        envFlag: 'ENABLE_4KHDHUB_PROVIDER',
        input: 'tmdb',
        requiresTitle: false,
        domains: ['4khdhub.fans'],
        status: 'working',
        notes: 'Returns streams in baseline.',
        buildArgs: (ctx) => [ctx.tmdbId, ctx.mediaType, ctx.seasonNum, ctx.episodeNum]
    },
    {
        id: 'hdhub4u',
        name: 'HDHub4u',
        modulePath: './hdhub4u',
        adapterPath: './adapters/hdhub4u',
        exportName: 'getHDHub4uStreams',
        envFlag: 'ENABLE_HDHUB4U_PROVIDER',
        input: 'tmdb',
        requiresTitle: true,
        domains: ['new17.hdhub4u.cl', 'video-downloads.googleusercontent.com'],
        status: 'working',
        notes: 'Fixed 2026-11-30: uses /search/<query>, resolves relative result URLs, and drops dead Pixeldrain links. Verified movie + TV.',
        buildArgs: (ctx) => [
            ctx.tmdbId,
            ctx.mediaType,
            ctx.title || null,
            ctx.year || null,
            ctx.seasonNum,
            ctx.episodeNum
        ]
    },
    {
        id: 'vixsrc',
        name: 'Vixsrc',
        modulePath: './vixsrc',
        adapterPath: './adapters/vixsrc',
        exportName: 'getVixsrcStreams',
        envFlag: 'ENABLE_VIXSRC_PROVIDER',
        input: 'tmdb',
        requiresTitle: false,
        domains: ['vixsrc.to'],
        status: 'working',
        notes: 'Fixed 2026-11-30: uses /api/{movie,tv} -> embed page -> tokenized master playlist.',
        buildArgs: (ctx) => [ctx.tmdbId, ctx.mediaType, ctx.seasonNum, ctx.episodeNum]
    },
    {
        id: 'moviebox',
        name: 'MovieBox',
        modulePath: './moviebox',
        adapterPath: './adapters/moviebox',
        exportName: 'getMovieBoxStreams',
        envFlag: 'ENABLE_MOVIEBOX_PROVIDER',
        input: 'tmdb',
        requiresTitle: false,
        domains: ['api.aoneroom.com', 'h5-api.aoneroom.com', 'bcdnxw.hakunaymatata.com'],
        status: 'working',
        notes: 'Fixed 2026-11-30: signed guest token + H5 playback. Needs XFF region header; CDN MP4s need Referer https://movieboxhd.net/.',
        buildArgs: (ctx) => [ctx.tmdbId, ctx.mediaType, ctx.seasonNum, ctx.episodeNum]
    },
    {
        id: 'vidrock',
        name: 'VidRock',
        modulePath: './vidrock',
        adapterPath: './adapters/vidrock',
        exportName: 'getVidRockStreams',
        envFlag: 'ENABLE_VIDROCK_PROVIDER',
        input: 'tmdb',
        requiresTitle: false,
        domains: [
            'vidrock.net',
            'planetaryodyssey.xyz',
            'cdn2.ngcloud.app',
            'cdn.ngcloud.app',
            'img1.hscow.com',
            'img.hscow.com'
        ],
        status: 'working',
        notes: 'Added 2026-12-03: general English movies/TV. API returns AES-256-GCM-encrypted HLS URLs; playback uses the signed /proxy/vidrock HLS preset because hosts require Referer/Origin and use .jpg or extensionless MPEG-TS segments. Verified Inception 1080p and Breaking Bad S01E01 720p with the canary. Atlas/Astra currently return 502/PNG placeholders and are skipped. The AES key may rotate with the web bundle; decryption failures should be treated as an upstream change.',
        buildArgs: (ctx) => [
            ctx.tmdbId,
            ctx.mediaType,
            ctx.seasonNum,
            ctx.episodeNum,
            ctx.title || null,
            ctx.year || null
        ]
    },
    {
        id: '7movies',
        name: '7Movies',
        modulePath: './7movies',
        adapterPath: './adapters/7movies',
        exportName: 'get7MoviesStreams',
        envFlag: 'ENABLE_7MOVIES_PROVIDER',
        input: 'tmdb',
        requiresTitle: false,
        domains: ['vidlink.pro', 'enc-dec.app', 'hakunaymatata.com'],
        status: 'working',
        notes: 'Added 2026-12-04: general English movies/TV. Encrypts the TMDB ID through enc-dec.app, then uses VidLink’s non-webkit API to return direct bcdn MP4 qualities (4K/1080p/480p). The CDN rejects a desktop Chrome user agent, so streams carry the provider’s okhttp user agent through Stremio proxy headers; no signed proxy route is needed. Verified Inception and Breaking Bad S01E01 with ffprobe and ffmpeg decode.',
        buildArgs: (ctx) => [
            ctx.tmdbId,
            ctx.mediaType,
            ctx.seasonNum,
            ctx.episodeNum,
            ctx.title || null,
            ctx.year || null
        ]
    },
    {
        id: 'movy',
        name: 'Movy',
        modulePath: './movy',
        adapterPath: './adapters/movy',
        exportName: 'getMovyStreams',
        envFlag: 'ENABLE_MOVY_PROVIDER',
        input: 'tmdb',
        requiresTitle: false,
        domains: [
            'movy.sx',
            'wecollege.net',
            'goldenkite.top',
            'stormhive.top',
            'olivewave.top',
            'vidy.st'
        ],
        status: 'working',
        notes: 'Added 2026-12-04: general English movies/TV. Fetches a short-lived API seed, decrypts the mvm1 sources payload locally, and queries Miami/Boise with the remaining servers as fallback. Playback uses the signed /proxy/movy HLS preset because playlist and segment hosts require Referer/Origin and the okhttp media user agent. Verified Inception 4K/1080p and Breaking Bad S01E01 4K/1080p with ffprobe and ffmpeg decode.',
        buildArgs: (ctx) => [
            ctx.tmdbId,
            ctx.mediaType,
            ctx.seasonNum,
            ctx.episodeNum,
            ctx.title || null,
            ctx.year || null
        ]
    },
    {
        id: 'nxsha',
        name: 'Nxsha',
        modulePath: './nxsha',
        adapterPath: './adapters/nxsha',
        exportName: 'getNxshaStreams',
        envFlag: 'ENABLE_NXSHA_PROVIDER',
        input: 'tmdb',
        requiresTitle: false,
        domains: ['nxsha.space', 'catflix.alessiorizzo0127.workers.dev', 'quske451vub.com'],
        status: 'working',
        notes: 'Added 2026-12-04: general English/Hindi movies/TV. Fetches and locally decrypts Nxsha’s EVP/AES server and source payloads, then keeps the reliable CastVid and AwsPly HLS sources. Playback uses the signed /proxy/nxsha preset because the hosts require Referer/Origin and child requests need consistent headers. Verified Inception, Shawshank, and Breaking Bad S01E01 with ffprobe and ffmpeg decode; the temporary signed proxy also passed 1080p movie and TV. Nitro and 4K-Hub worker paths are intentionally skipped, and AwsPly labels understate the actual resolution.',
        buildArgs: (ctx) => [
            ctx.tmdbId,
            ctx.mediaType,
            ctx.seasonNum,
            ctx.episodeNum,
            ctx.title || null,
            ctx.year || null
        ]
    },
    {
        id: 'nocturne',
        name: 'Nocturne',
        modulePath: './nocturne',
        adapterPath: './adapters/nocturne',
        exportName: 'getNocturneStreams',
        envFlag: 'ENABLE_NOCTURNE_PROVIDER',
        input: 'tmdb',
        requiresTitle: false,
        domains: ['nocturne.rip'],
        status: 'working',
        notes: 'Added 2026-12-07: general English movies/TV. Calls the public /api/s/s1 server lookup, then parses the signed fMP4 HLS master playlist into 4K/1080p/720p/480p variants. Falls back to s4 (low quality) when s1 has no playable playlist. Playback uses the signed /proxy/nocturne preset to keep the signed playlist fetches server-side and forward the nocturne.rip Referer. Verified Inception, Shawshank, Breaking Bad S01E01/E02, and Dune: Part Two with ffprobe and ffmpeg decode. s1 can transiently return 504/403; s4 is the fallback.',
        buildArgs: (ctx) => [
            ctx.tmdbId,
            ctx.mediaType,
            ctx.seasonNum,
            ctx.episodeNum,
            ctx.title || null,
            ctx.year || null
        ]
    }
];

function getProvider(id) {
    const provider = PROVIDERS.find((entry) => entry.id === String(id).toLowerCase());
    if (!provider) {
        const available = PROVIDERS.map((entry) => entry.id).join(', ');
        throw new Error(`Unknown provider "${id}". Available providers: ${available}`);
    }
    return provider;
}

function isProviderEnabled(provider) {
    if (!provider.envFlag) return true;
    return process.env[provider.envFlag] !== 'false';
}

function loadProvider(id) {
    const provider = getProvider(id);
    const moduleExports = require(provider.modulePath);
    const fn = moduleExports[provider.exportName];

    if (typeof fn !== 'function') {
        throw new Error(
            `Provider "${provider.id}" does not export a function named "${provider.exportName}"`
        );
    }

    return { ...provider, fn };
}

module.exports = {
    PROVIDERS,
    getProvider,
    isProviderEnabled,
    loadProvider
};
