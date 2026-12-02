#!/usr/bin/env node

/**
 * Runs the provider diagnostic matrix from scripts/provider-cases.json.
 *
 *   npm run providers:matrix -- --cases shawshank --providers all
 *   npm run providers:matrix -- --cases all --providers vixsrc,4khdhub
 *   npm run providers:matrix -- --json
 */

require('dotenv').config();

const fs = require('fs');
const path = require('path');
const { PROVIDERS, getProvider } = require('../providers/registry');
const { DEFAULT_TIMEOUT_MS, parseArgs, runCheck } = require('./provider-check');

const CASES_PATH = path.join(__dirname, 'provider-cases.json');

function loadCases() {
    return JSON.parse(fs.readFileSync(CASES_PATH, 'utf8'));
}

function toNumber(value, name) {
    if (value === undefined || value === null || value === '') return null;
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
        throw new Error(`--${name} must be a number, got "${value}"`);
    }
    return parsed;
}

function parseSelection(value, allItems) {
    if (!value || String(value).toLowerCase() === 'all') return allItems;
    const ids = String(value)
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean);
    return ids.map((id) => {
        const match = allItems.find((item) => String(item.id || item).toLowerCase() === id.toLowerCase());
        if (!match) {
            throw new Error(`Unknown selection "${id}"`);
        }
        return match;
    });
}

function buildCaseContext(testCase) {
    const mediaType = testCase.type === 'tv' ? 'tv' : 'movie';
    return {
        mediaType,
        tmdbId: testCase.tmdbId || null,
        imdbId: testCase.imdbId || null,
        title: testCase.title || null,
        year: testCase.year || null,
        seasonNum: mediaType === 'tv' ? testCase.season || null : null,
        episodeNum: mediaType === 'tv' ? testCase.episode || null : null,
        region: null,
        cookie: null
    };
}

function pad(value, length) {
    return String(value).padEnd(length, ' ');
}

function printResults(testCase, results) {
    console.log(`\nCASE: ${testCase.label} [${testCase.type} ${testCase.tmdbId || testCase.imdbId}]`);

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
        const notes =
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
        printRow([result.name, result.status, String(result.streams), `${result.durationMs}ms`, notes]);
    }
}

async function main() {
    const options = parseArgs(process.argv.slice(2));

    if (options.help || options.h) {
        console.log(`Usage:
  npm run providers:matrix -- [options]

Options:
  --cases <all|id,id>       Test cases from scripts/provider-cases.json (default: all)
  --providers <all|id,id>   Providers from providers/registry.js (default: all)
  --timeout <ms>            Per-provider timeout (default ${DEFAULT_TIMEOUT_MS})
  --json                    Print JSON instead of tables
  --verbose                 Stream provider logs
  --debug                   Include captured provider logs in JSON output
  --ignore-env              Run providers even when ENABLE_*_PROVIDER=false
  --use-cache               Respect provider caches (default: bypass them)`);
        return;
    }

    const allCases = loadCases();
    const cases = parseSelection(options.cases, allCases);
    const providers = parseSelection(options.providers, PROVIDERS);
    const timeoutMs = options.timeout ? toNumber(options.timeout, 'timeout') : DEFAULT_TIMEOUT_MS;
    const report = [];

    for (const testCase of cases) {
        const ctx = buildCaseContext(testCase);
        const results = [];

        for (const provider of providers) {
            const result = await runCheck(getProvider(provider.id), ctx, {
                timeoutMs,
                verbose: Boolean(options.verbose),
                debug: Boolean(options.debug),
                ignoreEnv: Boolean(options['ignore-env']),
                useCache: Boolean(options['use-cache'])
            });
            results.push(result);

            if (!options.json) {
                console.log(`[${testCase.id}] ${result.name}: ${result.status} (${result.streams})`);
            }
        }

        report.push({ case: testCase, results });

        if (!options.json) {
            printResults(testCase, results);
        }
    }

    if (options.json) {
        console.log(
            JSON.stringify(
                {
                    generatedAt: new Date().toISOString(),
                    cases: report
                },
                null,
                2
            )
        );
    } else {
        const allResults = report.flatMap((entry) => entry.results);
        const counts = allResults.reduce((accumulator, result) => {
            accumulator[result.status] = (accumulator[result.status] || 0) + 1;
            return accumulator;
        }, {});
        console.log(`\nSummary: ${allResults.length} checks`);
        Object.entries(counts)
            .sort((a, b) => a[0].localeCompare(b[0]))
            .forEach(([status, count]) => console.log(`  ${status}: ${count}`));
    }

    const hardFailures = report
        .flatMap((entry) => entry.results)
        .filter((result) => ['ERROR', 'TIMEOUT', 'UPSTREAM_ERROR'].includes(result.status));
    process.exitCode = hardFailures.length > 0 ? 1 : 0;

    setTimeout(() => process.exit(process.exitCode || 0), 250).unref();
}

if (require.main === module) {
    main().catch((error) => {
        console.error(error);
        process.exit(1);
    });
}
