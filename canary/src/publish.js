'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function writeLocalReport(dataDir, files) {
    const target = path.join(dataDir, 'report');
    fs.mkdirSync(target, { recursive: true });
    for (const [name, content] of Object.entries(files)) {
        fs.writeFileSync(path.join(target, name), String(content), 'utf8');
    }
    return target;
}

function publishMetaPath(dataDir) {
    return path.join(dataDir, 'published.json');
}

function readPublishMeta(dataDir) {
    try {
        const parsed = JSON.parse(fs.readFileSync(publishMetaPath(dataDir), 'utf8'));
        return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (_) {
        return null;
    }
}

function writePublishMeta(dataDir, meta) {
    fs.mkdirSync(dataDir, { recursive: true });
    const target = publishMetaPath(dataDir);
    const temporary = `${target}.tmp`;
    fs.writeFileSync(temporary, `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
    fs.renameSync(temporary, target);
}

function shouldPublishReport({
    signature,
    previous = null,
    forcePublish = false,
    publishAlways = false,
    now = new Date()
}) {
    if (forcePublish || publishAlways) return true;
    if (!previous || !previous.signature) return true;
    if (previous.signature !== signature) return true;

    // Publish at most one digest per UTC day even when nothing changed.
    const date = now.toISOString().slice(0, 10);
    return previous.date !== date;
}

function gitEnv(config, askpass) {
    return {
        ...process.env,
        GIT_ASKPASS: askpass || '',
        GIT_TERMINAL_PROMPT: '0',
        GIT_AUTHOR_NAME: 'Nuvio Canary',
        GIT_AUTHOR_EMAIL: 'canary@users.noreply.github.com',
        GIT_COMMITTER_NAME: 'Nuvio Canary',
        GIT_COMMITTER_EMAIL: 'canary@users.noreply.github.com',
        CANARY_GITHUB_TOKEN: config.githubToken
    };
}

function runGit(args, cwd, env) {
    return execFileSync('git', args, {
        cwd,
        env,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 120000
    });
}

function cleanWorktree(dir) {
    for (const entry of fs.readdirSync(dir)) {
        if (entry === '.git') continue;
        fs.rmSync(path.join(dir, entry), { recursive: true, force: true });
    }
}

function createAskpassScript(dir) {
    const askpass = path.join(dir, 'askpass.sh');
    fs.writeFileSync(
        askpass,
        [
            '#!/bin/sh',
            'case "$1" in',
            '  *Username*) printf \'%s\\n\' "x-access-token" ;;',
            '  *Password*) printf \'%s\\n\' "$CANARY_GITHUB_TOKEN" ;;',
            'esac',
            ''
        ].join('\n'),
        { mode: 0o700 }
    );
    return askpass;
}

function publishReport(config, files) {
    const local = writeLocalReport(config.dataDir, files);
    if (!config.publish) {
        return { published: false, reason: 'publishing disabled', local };
    }
    if (!config.gitRemote && (!config.githubRepository || !config.githubToken)) {
        return {
            published: false,
            reason: 'CANARY_GITHUB_REPOSITORY/CANARY_GITHUB_TOKEN not configured',
            local
        };
    }

    const remote = config.gitRemote || `https://github.com/${config.githubRepository.replace(/^\/+|\/+$/g, '')}.git`;
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'nuvio-canary-'));
    let askpassDir = null;
    let askpass = null;

    try {
        if (!config.gitRemote) {
            // Keep this outside the report worktree: cleanWorktree() would
            // otherwise delete the script before git push runs.
            askpassDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nuvio-canary-auth-'));
            askpass = createAskpassScript(askpassDir);
        }

        const env = gitEnv(config, askpass);
        runGit(['init', '-q'], temp, env);
        runGit(['remote', 'add', 'origin', remote], temp, env);

        let branchExists = true;
        try {
            runGit(['fetch', 'origin', config.reportBranch, '--depth=1'], temp, env);
        } catch (_) {
            branchExists = false;
        }

        if (branchExists) {
            runGit(['checkout', '-q', '-B', config.reportBranch, 'FETCH_HEAD'], temp, env);
        } else {
            runGit(['checkout', '-q', '--orphan', config.reportBranch], temp, env);
        }

        cleanWorktree(temp);
        for (const [name, content] of Object.entries(files)) {
            fs.writeFileSync(path.join(temp, name), String(content), 'utf8');
        }

        runGit(['add', '-A'], temp, env);
        let changed = false;
        try {
            runGit(['diff', '--cached', '--quiet'], temp, env);
        } catch (error) {
            if (error.status === 1) changed = true;
            else throw error;
        }

        if (!changed) {
            return { published: false, reason: 'report unchanged', local };
        }

        runGit(['commit', '-q', '-m', 'canary: update provider report'], temp, env);
        runGit(['push', 'origin', `HEAD:${config.reportBranch}`], temp, env);
        const commit = runGit(['rev-parse', '--short', 'HEAD'], temp, env).trim();
        return {
            published: true,
            branch: config.reportBranch,
            commit,
            local
        };
    } finally {
        fs.rmSync(temp, { recursive: true, force: true });
        if (askpassDir) fs.rmSync(askpassDir, { recursive: true, force: true });
    }
}

module.exports = {
    cleanWorktree,
    createAskpassScript,
    publishMetaPath,
    publishReport,
    readPublishMeta,
    shouldPublishReport,
    writeLocalReport,
    writePublishMeta
};
