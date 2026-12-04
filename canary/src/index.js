#!/usr/bin/env node
'use strict';

const crypto = require('node:crypto');

const { loadCases, loadConfig } = require('./config');
const { buildLatest, buildMarkdown, buildReportReadme } = require('./report');
const {
    publishReport,
    readPublishMeta,
    shouldPublishReport,
    writeLocalReport,
    writePublishMeta
} = require('./publish');
const { runAll } = require('./runner');
const {
    appendEvent,
    appendIncident,
    deriveProviderState,
    ensureDir,
    loadState,
    readIncidents,
    saveState,
    stateSignature
} = require('./state');
const { nowIso } = require('./util');

function parseArgs(argv) {
    const parsed = {
        provider: null,
        case: null,
        noPublish: false,
        forcePublish: false,
        list: false
    };
    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index];
        if (arg === '--no-publish') parsed.noPublish = true;
        else if (arg === '--force-publish') parsed.forcePublish = true;
        else if (arg === '--list') parsed.list = true;
        else if (arg === '--help' || arg === '-h') parsed.help = true;
        else if (arg === '--provider') parsed.provider = argv[++index] || null;
        else if (arg.startsWith('--provider=')) parsed.provider = arg.slice('--provider='.length);
        else if (arg === '--case') parsed.case = argv[++index] || null;
        else if (arg.startsWith('--case=')) parsed.case = arg.slice('--case='.length);
        else throw new Error(`Unknown argument: ${arg}`);
    }
    return parsed;
}

function printHelp() {
    console.log(`Usage: node src/index.js [options]

  --provider <id>   Only run one provider
  --case <id>       Only run one case (id or provider/id)
  --list            List configured providers/cases
  --no-publish      Write the local report but do not push
  --force-publish   Push even when the state signature is unchanged
  --help            Show this help
`);
}

function listCases(providers) {
    for (const provider of providers) {
        console.log(`${provider.id} (${provider.label})`);
        for (const testCase of provider.cases) {
            console.log(`  ${testCase.id}: ${testCase.title || testCase.imdbId}`);
        }
    }
}

function reportFiles(state, config, incidents, meta) {
    const latest = buildLatest(state, config, meta);
    return {
        latest,
        files: {
            'README.md': buildReportReadme(),
            'latest.json': `${JSON.stringify(latest, null, 2)}\n`,
            'REPORT.md': buildMarkdown(latest, incidents),
            'incidents.jsonl':
                incidents.map((incident) => JSON.stringify(incident)).join('\n') + (incidents.length ? '\n' : '')
        }
    };
}

function printSummary(latest) {
    console.log('');
    console.log('Provider state:');
    for (const provider of latest.providers) {
        console.log(
            `  ${provider.id.padEnd(14)} ${provider.state.padEnd(10)}` +
                ` streak=${provider.failureStreak} lastSuccess=${provider.lastSuccessAt || 'never'}`
        );
    }
    console.log(
        `Summary: ${latest.summary.healthy} healthy, ${latest.summary.degraded} degraded, ` +
            `${latest.summary.broken} broken, ${latest.summary.blocked} blocked, ` +
            `${latest.summary.unknown} unknown`
    );
}

async function main() {
    const args = parseArgs(process.argv.slice(2));
    if (args.help) {
        printHelp();
        return;
    }

    const providers = loadCases();
    if (args.list) {
        listCases(providers);
        return;
    }

    const config = loadConfig(args);
    ensureDir(config.dataDir);
    const state = loadState(config.dataDir);
    const runId = crypto.randomUUID();
    const startedAt = nowIso();
    const results = await runAll(config, providers);
    if (results.length === 0) {
        console.warn('[canary] No cases matched the requested filters');
    }

    const resultsByProvider = new Map();
    for (const result of results) {
        if (!resultsByProvider.has(result.providerId)) {
            resultsByProvider.set(result.providerId, []);
        }
        resultsByProvider.get(result.providerId).push(result);
        appendEvent(config.dataDir, {
            runId,
            at: startedAt,
            provider: result.providerId,
            providerLabel: result.providerLabel,
            case: result.caseId,
            status: result.status,
            errorClass: result.errorClass || null,
            message: result.message || null,
            quality: result.quality || null,
            host: result.host || null,
            streamCount: result.streamCount ?? null,
            latencyMs: result.latencyMs || null,
            playback: result.playback || null
        });
    }

    for (const provider of providers) {
        const providerResults = resultsByProvider.get(provider.id);
        if (!providerResults || providerResults.length === 0) continue;

        const previous = state.providers[provider.id] || null;
        const next = deriveProviderState(previous, providerResults, startedAt);
        next.label = provider.label;
        state.providers[provider.id] = next;

        if (previous && previous.state !== next.state) {
            const failing = next.cases
                .filter((entry) => entry.status !== 'pass')
                .map((entry) => `${entry.id}:${entry.status}`)
                .join(', ');
            const incident = {
                at: startedAt,
                runId,
                provider: provider.id,
                label: provider.label,
                from: previous.state,
                to: next.state,
                reason: failing || next.state
            };
            appendIncident(config.dataDir, incident);
        }
    }

    if (!config.providerFilter && !config.caseFilter) {
        const configured = new Set(providers.map((provider) => provider.id));
        for (const id of Object.keys(state.providers)) {
            if (!configured.has(id)) delete state.providers[id];
        }
    }

    state.lastRunAt = startedAt;
    saveState(config.dataDir, state);

    const incidents = readIncidents(config.dataDir, 500);
    const { latest, files } = reportFiles(state, config, incidents, {
        runId,
        generatedAt: startedAt
    });

    const signature = stateSignature(state);
    const previousPublish = readPublishMeta(config.dataDir);
    const shouldPublish = shouldPublishReport({
        signature,
        previous: previousPublish,
        forcePublish: args.forcePublish,
        publishAlways: config.publishAlways,
        now: new Date(startedAt)
    });

    let publishResult;
    if (shouldPublish) {
        publishResult = publishReport(config, files);
        if (publishResult.published) {
            writePublishMeta(config.dataDir, {
                signature,
                date: startedAt.slice(0, 10),
                publishedAt: nowIso(),
                branch: publishResult.branch,
                commit: publishResult.commit
            });
        }
    } else {
        publishResult = {
            published: false,
            reason: 'state unchanged',
            local: writeLocalReport(config.dataDir, files)
        };
    }

    printSummary(latest);
    console.log(`Local report: ${publishResult.local}`);
    if (publishResult.published) {
        console.log(`Published ${publishResult.branch} (${publishResult.commit})`);
    } else {
        console.log(`Not published: ${publishResult.reason}`);
    }
}

main().catch((error) => {
    console.error(`[canary] fatal: ${error.message}`);
    process.exitCode = 1;
});
