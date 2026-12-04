'use strict';

const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_CASES_FILE = path.join(__dirname, '..', 'cases.json');
const DEFAULT_DATA_DIR = path.join(__dirname, '..', 'data');

function numberEnv(name, fallback) {
    const value = Number(process.env[name]);
    return Number.isFinite(value) && value > 0 ? value : fallback;
}

function loadCases(file = DEFAULT_CASES_FILE) {
    const raw = fs.readFileSync(file, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.providers)) {
        throw new Error('cases.json must contain a providers array');
    }

    const providerIds = new Set();
    for (const provider of parsed.providers) {
        if (!provider || !provider.id || !provider.label) {
            throw new Error('Each provider needs an id and label');
        }
        if (providerIds.has(provider.id)) {
            throw new Error(`Duplicate provider id: ${provider.id}`);
        }
        providerIds.add(provider.id);
        if (!Array.isArray(provider.cases) || provider.cases.length === 0) {
            throw new Error(`Provider ${provider.id} needs at least one case`);
        }
        const caseIds = new Set();
        for (const testCase of provider.cases) {
            if (!testCase || !testCase.id || !testCase.imdbId) {
                throw new Error(`Provider ${provider.id} has a case without id/imdbId`);
            }
            if (caseIds.has(testCase.id)) {
                throw new Error(`Provider ${provider.id} has duplicate case id: ${testCase.id}`);
            }
            caseIds.add(testCase.id);
            if (!['movie', 'series'].includes(testCase.type)) {
                throw new Error(`Case ${provider.id}/${testCase.id} has an invalid type`);
            }
            if (
                testCase.type === 'series' &&
                (!Number.isInteger(testCase.season) || !Number.isInteger(testCase.episode))
            ) {
                throw new Error(`Series case ${provider.id}/${testCase.id} needs season and episode`);
            }
        }
    }
    return parsed.providers;
}

function loopbackOrigin(value) {
    try {
        const parsed = new URL(String(value));
        if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(parsed.hostname)) return null;
        return parsed.origin;
    } catch (_) {
        return null;
    }
}

function loadConfig(argv = {}) {
    const addonUrl = String(process.env.CANARY_ADDON_URL || 'http://127.0.0.1:7777').replace(/\/+$/, '');
    const accessKey = String(process.env.ADDON_ACCESS_KEY || '').trim();
    if (!accessKey) {
        throw new Error('ADDON_ACCESS_KEY is required');
    }

    let parsedAddonUrl;
    try {
        parsedAddonUrl = new URL(addonUrl);
    } catch (error) {
        throw new Error('CANARY_ADDON_URL must be an absolute http(s) URL without credentials', {
            cause: error
        });
    }
    if (!['http:', 'https:'].includes(parsedAddonUrl.protocol) || parsedAddonUrl.username || parsedAddonUrl.password) {
        throw new Error('CANARY_ADDON_URL must be an absolute http(s) URL without credentials');
    }

    const dataDir = path.resolve(process.env.CANARY_DATA_DIR || DEFAULT_DATA_DIR);
    const casesFile = path.resolve(process.env.CANARY_CASES_FILE || DEFAULT_CASES_FILE);
    const concurrency = Math.min(5, Math.max(1, numberEnv('CANARY_CONCURRENCY', 2)));
    const publishAlways = String(process.env.CANARY_PUBLISH_ALWAYS || '') === 'true';
    const publish = argv.noPublish === true || String(process.env.CANARY_PUBLISH || 'true') === 'false' ? false : true;

    return {
        addonUrl,
        canaryOrigin: loopbackOrigin(addonUrl),
        accessKey,
        dataDir,
        casesFile,
        concurrency,
        addonTimeoutMs: numberEnv('CANARY_ADDON_TIMEOUT_MS', 45000),
        ffprobeTimeoutMs: numberEnv('CANARY_FFPROBE_TIMEOUT_MS', 25000),
        ffmpegTimeoutMs: numberEnv('CANARY_FFMPEG_TIMEOUT_MS', 45000),
        maxStreamsPerCase: Math.min(3, Math.max(1, numberEnv('CANARY_MAX_STREAMS', 2))),
        ffmpegPath: process.env.FFMPEG_PATH || 'ffmpeg',
        ffprobePath: process.env.FFPROBE_PATH || 'ffprobe',
        providerFilter: argv.provider || process.env.CANARY_PROVIDER || null,
        caseFilter: argv.case || null,
        publish,
        publishAlways,
        githubRepository: String(process.env.CANARY_GITHUB_REPOSITORY || '').trim(),
        githubToken: String(process.env.CANARY_GITHUB_TOKEN || '').trim(),
        gitRemote: String(process.env.CANARY_GIT_REMOTE || '').trim(),
        reportBranch: String(process.env.CANARY_REPORT_BRANCH || 'canary-reports').trim(),
        userAgent: 'NuvioCanary/1.0 (+https://github.com/MohammedArab1/NuvioStreamsAddon)'
    };
}

module.exports = {
    DEFAULT_CASES_FILE,
    DEFAULT_DATA_DIR,
    loadCases,
    loadConfig,
    loopbackOrigin
};
