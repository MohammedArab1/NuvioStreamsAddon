'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { buildLatest, buildMarkdown, buildReportReadme, sortProviders } = require('../src/report');

const NOW = '2026-12-02T04:15:00.000Z';

function sampleState() {
    return {
        providers: {
            akwam: {
                label: 'Akwam',
                state: 'healthy',
                failureStreak: 0,
                lastSuccessAt: NOW,
                lastFailureAt: null,
                lastRunAt: NOW,
                cases: [
                    {
                        id: 'inception',
                        title: 'Inception',
                        status: 'pass',
                        quality: '1080p',
                        host: 'cdn.example'
                    }
                ]
            },
            castle: {
                label: 'Castle',
                state: 'broken',
                failureStreak: 2,
                lastSuccessAt: null,
                lastFailureAt: NOW,
                lastRunAt: NOW,
                cases: [
                    {
                        id: 'inception',
                        title: 'Inception',
                        status: 'fail',
                        errorClass: 'decode_start',
                        message: 'failed https://cdn.example/video.m3u8?token=secret'
                    }
                ]
            }
        }
    };
}

test('builds a redacted machine-readable report', () => {
    const latest = buildLatest(
        sampleState(),
        { addonUrl: 'http://127.0.0.1:7777?key=super-secret' },
        { generatedAt: NOW, runId: 'run-1' }
    );

    assert.equal(latest.addon, 'http://127.0.0.1:7777/');
    assert.equal(latest.summary.total, 2);
    assert.equal(latest.summary.healthy, 1);
    assert.equal(latest.summary.broken, 1);
    assert.equal(latest.providers[0].id, 'castle');
    assert.doesNotMatch(JSON.stringify(latest), /super-secret/);
});

test('renders attention details and recent incidents without leaking secrets', () => {
    const latest = buildLatest(sampleState(), { addonUrl: 'http://127.0.0.1:7777' });
    const markdown = buildMarkdown(latest, [
        {
            at: NOW,
            provider: 'castle',
            from: 'degraded',
            to: 'broken',
            reason: 'inception:fail'
        }
    ]);

    assert.match(markdown, /Nuvio provider canary/);
    assert.match(markdown, /Castle/);
    assert.match(markdown, /degraded -> broken/);
    assert.match(markdown, /decode_start/);
    assert.doesNotMatch(markdown, /token=secret/);
});

test('sorts providers by severity and then id', () => {
    const providers = sortProviders([
        { id: 'z-healthy', state: 'healthy' },
        { id: 'b-broken', state: 'broken' },
        { id: 'a-broken', state: 'broken' },
        { id: 'c-blocked', state: 'blocked' }
    ]);

    assert.deepEqual(
        providers.map((provider) => provider.id),
        ['a-broken', 'b-broken', 'c-blocked', 'z-healthy']
    );
});

test('report readme points at the report-only branch', () => {
    const readme = buildReportReadme();

    assert.match(readme, /orphan branch/);
    assert.match(readme, /REPORT\.md/);
    assert.match(readme, /Do not publish signed stream URLs/);
});
