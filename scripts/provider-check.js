#!/usr/bin/env node

/**
 * Direct provider diagnostic CLI.
 *
 * Calls provider modules without Stremio, addon filtering, or stream caching so
 * failures can be classified reliably:
 *
 *   npm run providers:check -- --provider vixsrc --type movie --id 278 \
 *     --title "The Shawshank Redemption" --year 1994
 *
 *   npm run providers:check -- --provider vixsrc --type tv --id 1396 \
 *     --season 1 --episode 1 --title "Breaking Bad" --year 2008
 *
 * Use --provider all to run every provider against one title. Pass --json for
 * machine-readable output and --verbose to see provider logs.
 */

require('dotenv').config();

const util = require('util');
const { PROVIDERS, getProvider, isProviderEnabled, loadProvider } = require('../providers/registry');

const DEFAULT_TIMEOUT_MS = 45000;

function parseArgs(argv) {
    const options = {};
    let i = 0;

    while (i < argv.length) {
        const arg = argv[i];
        if (!arg.startsWith('--')) {
            i++;
            continue;
        }

        const key = arg.substring(2);
        const next = argv[i + 1];
        if (next && !next.startsWith('--')) {
            options[key] = next;
            i += 2;
        } else {
            options[key] = true;
            i++;
        }
    }

    return options;
}

function normalizeMediaType(value) {
    const type = String(value || 'movie').toLowerCase();
    if (type === 'series' || type === 'show' || type === 'tv') return 'tv';
    if (type === 'movie' || type === 'film') return 'movie';
    throw new Error(`Unsupported --type "${value}". Use "movie" or "tv".`);
}

function toNumber(value, name) {
    if (value === undefined || value === null || value === '') return null;
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
        throw new Error(`--${name} must be a number, got "${value}"`);
    }
    return parsed;
}

function buildContext(options) {
    const mediaType = normalizeMediaType(options.type);
    const rawId = options.id ? String(options.id).trim() : null;
    const imdbId = options.imdb ? String(options.imdb).trim() : rawId && rawId.startsWith('tt') ? rawId : null;

    if (!rawId && !imdbId) {
        throw new Error('Missing input. Pass --id <tmdbId> (or IMDb ID for VidSrc) or --imdb <tt...>.');
    }

    const seasonNum = toNumber(options.season, 'season');
    const episodeNum = toNumber(options.episode, 'episode');

    if (mediaType === 'tv' && (seasonNum === null || episodeNum === null)) {
        throw new Error('TV checks require --season and --episode.');
    }

    return {
        mediaType,
        tmdbId: rawId && !rawId.startsWith('tt') ? rawId : null,
        imdbId,
        title: options.title ? String(options.title) : null,
        year: options.year ? toNumber(options.year, 'year') : null,
        seasonNum,
        episodeNum,
        region: options.region ? String(options.region) : null,
        cookie: options.cookie ? String(options.cookie) : null
    };
}

function classifyResult(streams, error, timedOut) {
    if (timedOut) return 'TIMEOUT';

    if (error) {
        const message = String(error.message || error);
        if (/ENOTFOUND|EAI_AGAIN|ERR_NAME_NOT_RESOLVED|getaddrinfo/i.test(message)) {
            return 'DOMAIN_DEAD';
        }
        if (/HTTP 403|HTTP 429|forbidden|cloudflare|access denied|SSL|EPROTO/i.test(message)) {
            return 'BLOCKED';
        }
        if (/HTTP 404/i.test(message)) {
            return 'API_CHANGED';
        }
        if (/HTTP 5\d\d/i.test(message)) {
            return 'UPSTREAM_ERROR';
        }
        return 'ERROR';
    }

    return streams.length > 0 ? 'OK' : 'NO_RESULTS';
}

/**
 * Many providers catch their own errors and return []. When that happens the
 * only evidence left is their log output, so use it as a secondary signal.
 */
function diagnoseFromLogs(logs) {
    const lines = logs.map((entry) => entry.message);

    const checks = [
        { status: 'BLOCKED', pattern: /SSL alert|EPROTO|tlsv1 alert|handshake failure/i },
        { status: 'BLOCKED', pattern: /HTTP 403|HTTP 429|forbidden|cloudflare|access denied/i },
        { status: 'API_CHANGED', pattern: /Cannot read propert|undefined \(reading|not a function/i },
        { status: 'API_CHANGED', pattern: /HTTP 404|404 Not Found/i },
        { status: 'DOMAIN_DEAD', pattern: /ENOTFOUND|EAI_AGAIN|ERR_NAME_NOT_RESOLVED|getaddrinfo/i },
        { status: 'TIMEOUT', pattern: /timed out|request timeout|timeout (?:reached|after|of)/i },
        { status: 'ERROR', pattern: /Invalid URL|fetch failed|Error fetching|Error in get/i }
    ];

    for (const check of checks) {
        const line = lines.find((entry) => check.pattern.test(entry));
        if (line) {
            return {
                status: check.status,
                detail: line.length > 200 ? `${line.slice(0, 197)}...` : line
            };
        }
    }

    return null;
}

function summarizeStreams(streams) {
    return streams.slice(0, 3).map((stream) => {
        let host = null;
        try {
            host = new URL(stream.url).host;
        } catch (_) {
            // Ignore malformed/relative URLs in the summary.
        }

        return {
            name: stream.name || null,
            title: stream.title || null,
            quality: stream.quality || null,
            host
        };
    });
}

function installConsoleCapture(verbose) {
    const original = {
        log: console.log,
        info: console.info,
        warn: console.warn,
        error: console.error,
        debug: console.debug,
        time: console.time,
        timeEnd: console.timeEnd,
        timeLog: console.timeLog
    };
    const logs = [];
    const timers = new Map();

    const record =
        (level) =>
        (...args) => {
            logs.push({ level, message: util.format(...args) });
            if (verbose) original[level](...args);
        };

    console.log = record('log');
    console.info = record('info');
    console.warn = record('warn');
    console.error = record('error');
    console.debug = record('debug');
    console.time = (label) => {
        timers.set(label, Date.now());
    };
    console.timeEnd = (label) => {
        if (!timers.has(label)) return;
        logs.push({ level: 'time', message: `${label}: ${Date.now() - timers.get(label)}ms` });
        timers.delete(label);
    };
    console.timeLog = (label) => {
        if (!timers.has(label)) return;
        logs.push({ level: 'time', message: `${label}: ${Date.now() - timers.get(label)}ms` });
    };

    return {
        logs,
        restore() {
            console.log = original.log;
            console.info = original.info;
            console.warn = original.warn;
            console.error = original.error;
            console.debug = original.debug;
            console.time = original.time;
            console.timeEnd = original.timeEnd;
            console.timeLog = original.timeLog;
        }
    };
}

async function runWithTimeout(fn, args, timeoutMs) {
    let timer = null;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => {
            const error = new Error(`Provider timed out after ${timeoutMs}ms`);
            error.code = 'PROVIDER_TIMEOUT';
            reject(error);
        }, timeoutMs);
    });

    try {
        return await Promise.race([Promise.resolve().then(() => fn(...args)), timeout]);
    } finally {
        if (timer) clearTimeout(timer);
    }
}

async function runCheck(provider, ctx, options = {}) {
    const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
    const verbose = Boolean(options.verbose);
    const capture = installConsoleCapture(verbose);
    const previousDisableCache = process.env.DISABLE_CACHE;
    const previousDebug = process.env.DEBUG;
    const startedAt = Date.now();
    let streams = [];
    let error = null;
    let timedOut = false;
    let skippedReason = null;

    // Provider-level caches are permanent in several modules. Bypass them by
    // default so diagnostics always exercise the upstream site.
    if (!options.useCache) {
        process.env.DISABLE_CACHE = 'true';
    }

    // Several providers gate their internal logging behind DEBUG. Enable it
    // while capturing so log-based diagnosis has something to inspect.
    process.env.DEBUG = 'true';

    try {
        if (!options.ignoreEnv && !isProviderEnabled(provider)) {
            skippedReason = `disabled by ${provider.envFlag}=false`;
        } else if (provider.input === 'imdb' && !ctx.imdbId) {
            skippedReason = 'requires an IMDb ID (pass --imdb tt... or use an IMDb --id)';
        } else if (provider.input === 'tmdb' && !ctx.tmdbId) {
            skippedReason = 'requires a TMDB ID (pass --id <tmdbId>)';
        } else if (provider.requiresTitle && !ctx.title) {
            skippedReason = 'requires --title (and ideally --year) for its search query';
        }

        if (!skippedReason) {
            const loaded = loadProvider(provider.id);
            const args = provider.buildArgs(ctx);
            const result = await runWithTimeout(loaded.fn, args, timeoutMs);

            if (!Array.isArray(result)) {
                throw new Error(`Provider returned ${typeof result} instead of an array of streams`);
            }
            streams = result;
        }
    } catch (err) {
        error = err;
        timedOut = err && err.code === 'PROVIDER_TIMEOUT';
    } finally {
        capture.restore();
        if (!options.useCache) {
            if (previousDisableCache === undefined) {
                delete process.env.DISABLE_CACHE;
            } else {
                process.env.DISABLE_CACHE = previousDisableCache;
            }
        }

        if (previousDebug === undefined) {
            delete process.env.DEBUG;
        } else {
            process.env.DEBUG = previousDebug;
        }
    }

    const durationMs = Date.now() - startedAt;
    let status = skippedReason
        ? skippedReason.startsWith('disabled')
            ? 'DISABLED'
            : 'SKIPPED'
        : classifyResult(streams, error, timedOut);
    let diagnostic = null;

    if (!skippedReason && status === 'NO_RESULTS') {
        const logDiagnosis = diagnoseFromLogs(capture.logs);
        if (logDiagnosis) {
            status = logDiagnosis.status;
            diagnostic = logDiagnosis.detail;
        }
    }

    return {
        provider: provider.id,
        name: provider.name,
        status,
        streams: streams.length,
        durationMs,
        notes: skippedReason || provider.notes || null,
        diagnostic,
        error: error ? String(error.message || error) : null,
        sample: summarizeStreams(streams),
        logs: options.debug ? capture.logs : undefined
    };
}

function pad(value, length) {
    return String(value).padEnd(length, ' ');
}

function printTable(results) {
    const headers = ['Provider', 'Status', 'Streams', 'Time', 'Notes'];
    const widths = [
        Math.max(headers[0].length, ...results.map((result) => result.name.length)),
        Math.max(headers[1].length, ...results.map((result) => result.status.length)),
        headers[2].length,
        8
    ];

    const printRow = (cells) => {
        console.log(
            `${pad(cells[0], widths[0] + 2)}${pad(cells[1], widths[1] + 2)}` +
                `${pad(cells[2], widths[2] + 2)}${pad(cells[3], widths[3] + 2)}${cells[4]}`
        );
    };

    printRow(headers);
    printRow([...widths.map((width) => '-'.repeat(width)), '']);

    for (const result of results) {
        const note =
            result.diagnostic ||
            (result.error
                ? result.error
                : result.notes ||
                  (result.sample.length > 0
                      ? result.sample
                            .map((stream) => stream.quality || stream.name)
                            .filter(Boolean)
                            .join(', ')
                      : ''));
        printRow([result.name, result.status, String(result.streams), `${result.durationMs}ms`, note]);
    }
}

function usage() {
    console.log(`Usage:
  npm run providers:check -- --provider <id|all> --type <movie|tv> --id <tmdbId> [options]
  npm run providers:check -- --provider vidsrc --type movie --imdb tt0111161

Options:
  --provider <id|all>   Provider id or "all" (default: all)
  --type <movie|tv>     Content type (default: movie)
  --id <id>             TMDB ID, or an IMDb ID for VidSrc
  --imdb <tt...>        IMDb ID (used by VidSrc and logged for context)
  --title <title>       Title used by providers that search by name (HDHub4u)
  --year <year>         Release year for title-based searches
  --season <n>          Season number for TV
  --episode <n>         Episode number for TV
  --region <code>       Region/OSS preference (ShowBox)
  --cookie <cookie>     FebBox cookie for ShowBox (not required for most checks)
  --timeout <ms>        Per-provider timeout (default ${DEFAULT_TIMEOUT_MS})
  --json                Print JSON instead of a table
  --verbose             Stream provider logs
  --debug               Include captured provider logs in JSON output
  --ignore-env          Run providers even when ENABLE_*_PROVIDER=false
  --use-cache           Respect provider caches (default: bypass them)

Examples:
  npm run providers:check -- --provider vixsrc --type movie --id 278 --title "The Shawshank Redemption" --year 1994
  npm run providers:check -- --provider all --type tv --id 1396 --season 1 --episode 1 --title "Breaking Bad" --year 2008
  npm run providers:check -- --provider vidsrc --type movie --imdb tt0111161 --json`);
}

async function main() {
    const options = parseArgs(process.argv.slice(2));

    if (options.help || options.h) {
        usage();
        return;
    }

    const providerArg = options.provider ? String(options.provider) : 'all';
    const timeoutMs = options.timeout ? toNumber(options.timeout, 'timeout') : DEFAULT_TIMEOUT_MS;

    let ctx;
    try {
        ctx = buildContext(options);
    } catch (error) {
        console.error(`Error: ${error.message}\n`);
        usage();
        process.exitCode = 1;
        return;
    }

    const providers = providerArg.toLowerCase() === 'all' ? PROVIDERS : [getProvider(providerArg)];

    const results = [];
    for (const provider of providers) {
        const result = await runCheck(provider, ctx, {
            timeoutMs,
            verbose: Boolean(options.verbose),
            debug: Boolean(options.debug),
            ignoreEnv: Boolean(options['ignore-env']),
            useCache: Boolean(options['use-cache'])
        });
        results.push(result);

        if (!options.json) {
            console.log(`[${result.name}] ${result.status} (${result.streams} streams, ${result.durationMs}ms)`);
        }
    }

    if (options.json) {
        console.log(
            JSON.stringify(
                {
                    generatedAt: new Date().toISOString(),
                    input: ctx,
                    results
                },
                null,
                2
            )
        );
    } else {
        console.log('');
        printTable(results);
    }

    const hardFailures = results.filter((result) => ['ERROR', 'TIMEOUT', 'UPSTREAM_ERROR'].includes(result.status));
    process.exitCode = hardFailures.length > 0 ? 1 : 0;

    // Providers sometimes leave timers or sockets behind. Exit explicitly so the
    // CLI is usable in scripts without hanging indefinitely.
    setTimeout(() => process.exit(process.exitCode || 0), 250).unref();
}

if (require.main === module) {
    main().catch((error) => {
        console.error(error);
        process.exit(1);
    });
}

module.exports = {
    DEFAULT_TIMEOUT_MS,
    buildContext,
    classifyResult,
    parseArgs,
    runCheck
};
