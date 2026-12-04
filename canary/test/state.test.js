'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { deriveProviderState, stateSignature } = require('../src/state');

const NOW = '2026-12-02T04:15:00.000Z';

function result(overrides = {}) {
    return {
        caseId: 'inception',
        title: 'Inception',
        status: 'pass',
        ...overrides
    };
}

test('marks a provider healthy when every case passes', () => {
    const state = deriveProviderState(null, [result(), result({ caseId: 'tv' })], NOW);

    assert.equal(state.state, 'healthy');
    assert.equal(state.failureStreak, 0);
    assert.equal(state.lastSuccessAt, NOW);
    assert.equal(state.lastFailureAt, null);
});

test('requires two consecutive all-failure runs before broken', () => {
    const failed = result({ status: 'fail', errorClass: 'decode_start', message: 'bad stream' });
    const first = deriveProviderState(null, [failed], NOW);
    const second = deriveProviderState(first, [failed], NOW);

    assert.equal(first.state, 'degraded');
    assert.equal(first.failureStreak, 1);
    assert.equal(second.state, 'broken');
    assert.equal(second.failureStreak, 2);
});

test('classifies an all-blocked run separately', () => {
    const blocked = result({ status: 'fail', errorClass: 'blocked', message: 'challenge' });
    const state = deriveProviderState(null, [blocked], NOW);

    assert.equal(state.state, 'blocked');
    assert.equal(state.failureStreak, 1);
});

test('marks a partial run degraded without advancing the failure streak', () => {
    const state = deriveProviderState(
        { failureStreak: 3, lastSuccessAt: null },
        [result(), result({ status: 'fail', errorClass: 'no_streams' })],
        NOW
    );

    assert.equal(state.state, 'degraded');
    assert.equal(state.failureStreak, 0);
    assert.equal(state.lastSuccessAt, NOW);
    assert.equal(state.lastFailureAt, NOW);
});

test('keeps skipped-only runs unknown and preserves the previous streak', () => {
    const state = deriveProviderState(
        { failureStreak: 2, lastSuccessAt: null },
        [result({ status: 'skipped', errorClass: 'dash_demuxer_missing' })],
        NOW
    );

    assert.equal(state.state, 'unknown');
    assert.equal(state.failureStreak, 2);
});

test('state signature ignores streaks and timestamps but tracks case results', () => {
    const base = {
        providers: {
            akwam: {
                state: 'healthy',
                failureStreak: 0,
                cases: [
                    {
                        id: 'inception',
                        status: 'pass',
                        errorClass: null,
                        quality: '1080p'
                    }
                ]
            }
        }
    };
    const streakOnly = {
        providers: {
            akwam: {
                ...base.providers.akwam,
                failureStreak: 9
            }
        }
    };
    const changedQuality = {
        providers: {
            akwam: {
                ...base.providers.akwam,
                cases: [{ ...base.providers.akwam.cases[0], quality: '720p' }]
            }
        }
    };

    assert.equal(stateSignature(base), stateSignature(streakOnly));
    assert.notEqual(stateSignature(base), stateSignature(changedQuality));
});
