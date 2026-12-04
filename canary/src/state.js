'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { nowIso } = require('./util');

const MAX_INCIDENTS = 500;

function ensureDir(dir) {
    fs.mkdirSync(dir, { recursive: true });
}

function readJson(file, fallback) {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (_) {
        return fallback;
    }
}

function writeJson(file, value) {
    ensureDir(path.dirname(file));
    const temporary = `${file}.tmp`;
    fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
    fs.renameSync(temporary, file);
}

function appendJsonl(file, value) {
    ensureDir(path.dirname(file));
    fs.appendFileSync(file, `${JSON.stringify(value)}\n`, 'utf8');
}

function readJsonl(file, limit = null) {
    try {
        const lines = fs
            .readFileSync(file, 'utf8')
            .split('\n')
            .filter(Boolean)
            .map((line) => {
                try {
                    return JSON.parse(line);
                } catch (_) {
                    return null;
                }
            })
            .filter(Boolean);
        return limit ? lines.slice(-limit) : lines;
    } catch (_) {
        return [];
    }
}

function statePath(dataDir) {
    return path.join(dataDir, 'state.json');
}

function eventsPath(dataDir) {
    return path.join(dataDir, 'events.jsonl');
}

function incidentsPath(dataDir) {
    return path.join(dataDir, 'incidents.jsonl');
}

function loadState(dataDir) {
    const state = readJson(statePath(dataDir), null);
    return state && state.providers ? state : { providers: {}, lastRunAt: null };
}

function saveState(dataDir, state) {
    writeJson(statePath(dataDir), state);
}

function appendEvent(dataDir, event) {
    appendJsonl(eventsPath(dataDir), event);
}

function appendIncident(dataDir, incident) {
    appendJsonl(incidentsPath(dataDir), incident);
}

function readIncidents(dataDir, limit = MAX_INCIDENTS) {
    return readJsonl(incidentsPath(dataDir), limit);
}

function deriveProviderState(previous, caseResults, now = nowIso()) {
    const results = Array.isArray(caseResults) ? caseResults : [];
    const passCount = results.filter((result) => result.status === 'pass').length;
    const failed = results.filter((result) => result.status !== 'pass');
    const skippedCount = results.filter((result) => result.status === 'skipped').length;
    const allSkipped = results.length > 0 && skippedCount === results.length;
    const allPass = results.length > 0 && passCount === results.length;
    const allFailed = results.length > 0 && passCount === 0 && !allSkipped;
    const previousState = previous || {};
    const previousStreak = Number(previousState.failureStreak) || 0;

    let state = 'unknown';
    let failureStreak = 0;

    if (allPass) {
        state = 'healthy';
    } else if (allSkipped) {
        state = 'unknown';
        failureStreak = previousStreak;
    } else if (allFailed) {
        failureStreak = previousStreak + 1;
        const blocked = failed.every((result) => result.errorClass === 'blocked');
        if (blocked) state = 'blocked';
        else state = failureStreak >= 2 ? 'broken' : 'degraded';
    } else if (passCount > 0) {
        state = 'degraded';
    }

    const lastSuccessAt = allPass || passCount > 0 ? now : previousState.lastSuccessAt || null;
    const lastFailureAt = allFailed || (passCount > 0 && failed.length > 0) ? now : previousState.lastFailureAt || null;

    return {
        state,
        failureStreak,
        lastSuccessAt,
        lastFailureAt,
        lastRunAt: now,
        cases: results.map((result) => ({
            id: result.caseId,
            title: result.title || null,
            status: result.status,
            errorClass: result.errorClass || null,
            message: result.message || null,
            quality: result.quality || null,
            host: result.host || null,
            streamCount: result.streamCount ?? null,
            latencyMs: result.latencyMs || null,
            playback: result.playback || null
        }))
    };
}

function stateSignature(state) {
    const providers = Object.entries(state.providers || {})
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([id, value]) => ({
            id,
            label: value.label || id,
            state: value.state,
            cases: (value.cases || []).map((entry) => ({
                id: entry.id,
                status: entry.status,
                errorClass: entry.errorClass,
                quality: entry.quality || null
            }))
        }));
    return JSON.stringify({ providers });
}

module.exports = {
    appendEvent,
    appendIncident,
    deriveProviderState,
    ensureDir,
    eventsPath,
    incidentsPath,
    loadState,
    readIncidents,
    saveState,
    statePath,
    stateSignature,
    writeJson
};
