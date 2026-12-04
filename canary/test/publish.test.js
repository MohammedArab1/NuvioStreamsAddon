'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const {
    cleanWorktree,
    createAskpassScript,
    publishReport,
    readPublishMeta,
    shouldPublishReport,
    writeLocalReport,
    writePublishMeta
} = require('../src/publish');

function temporaryDir(t) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuvio-canary-test-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return dir;
}

test('writes a local report without touching the network', (t) => {
    const dir = temporaryDir(t);
    const target = writeLocalReport(dir, {
        'REPORT.md': '# report\n',
        'latest.json': '{}\n'
    });

    assert.equal(fs.readFileSync(path.join(target, 'REPORT.md'), 'utf8'), '# report\n');
    assert.equal(fs.readFileSync(path.join(target, 'latest.json'), 'utf8'), '{}\n');
});

test('round-trips publish metadata', (t) => {
    const dir = temporaryDir(t);
    assert.equal(readPublishMeta(dir), null);

    writePublishMeta(dir, {
        signature: 'abc',
        date: '2026-12-02',
        publishedAt: '2026-12-02T04:15:00.000Z'
    });

    assert.deepEqual(readPublishMeta(dir), {
        signature: 'abc',
        date: '2026-12-02',
        publishedAt: '2026-12-02T04:15:00.000Z'
    });
});

test('publishes on the first run, state changes, and a new day', () => {
    const now = new Date('2026-12-02T04:15:00.000Z');
    const previous = {
        signature: 'same',
        date: '2026-12-02'
    };

    assert.equal(shouldPublishReport({ signature: 'same', previous: null, now }), true);
    assert.equal(shouldPublishReport({ signature: 'changed', previous, now }), true);
    assert.equal(
        shouldPublishReport({
            signature: 'same',
            previous,
            now: new Date('2026-12-03T04:15:00.000Z')
        }),
        true
    );
    assert.equal(shouldPublishReport({ signature: 'same', previous, now }), false);
});

test('force and always options override the cadence', () => {
    const now = new Date('2026-12-02T04:15:00.000Z');
    const previous = { signature: 'same', date: '2026-12-02' };

    assert.equal(shouldPublishReport({ signature: 'same', previous, forcePublish: true, now }), true);
    assert.equal(shouldPublishReport({ signature: 'same', previous, publishAlways: true, now }), true);
});

test('keeps the askpass script outside the cleaned worktree', (t) => {
    const repo = temporaryDir(t);
    fs.mkdirSync(path.join(repo, '.git'));
    fs.writeFileSync(path.join(repo, 'REPORT.md'), '# stale\n');

    const auth = temporaryDir(t);
    const askpass = createAskpassScript(auth);

    cleanWorktree(repo);

    assert.equal(fs.existsSync(askpass), true);
    assert.equal(fs.existsSync(path.join(repo, 'REPORT.md')), false);
    assert.equal(fs.statSync(askpass).mode & 0o777, 0o700);
});

test('publishReport can write only the local report', (t) => {
    const dir = temporaryDir(t);
    const result = publishReport(
        {
            dataDir: dir,
            publish: false,
            githubRepository: '',
            githubToken: '',
            gitRemote: '',
            reportBranch: 'canary-reports'
        },
        { 'REPORT.md': '# local\n' }
    );

    assert.equal(result.published, false);
    assert.equal(result.reason, 'publishing disabled');
    assert.equal(fs.readFileSync(path.join(result.local, 'REPORT.md'), 'utf8'), '# local\n');
});
