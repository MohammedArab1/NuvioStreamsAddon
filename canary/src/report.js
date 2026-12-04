'use strict';

const { redactText, redactUrl } = require('./util');

const STATE_ORDER = {
    broken: 0,
    blocked: 1,
    degraded: 2,
    unknown: 3,
    healthy: 4
};

function sortProviders(providers) {
    return [...providers].sort((a, b) => {
        const stateDiff = (STATE_ORDER[a.state] ?? 99) - (STATE_ORDER[b.state] ?? 99);
        if (stateDiff !== 0) return stateDiff;
        return String(a.id).localeCompare(String(b.id));
    });
}

function buildLatest(state, config, meta = {}) {
    const providers = sortProviders(
        Object.entries(state.providers || {}).map(([id, provider]) => ({
            id,
            label: provider.label || id,
            state: provider.state || 'unknown',
            failureStreak: provider.failureStreak || 0,
            lastSuccessAt: provider.lastSuccessAt || null,
            lastFailureAt: provider.lastFailureAt || null,
            lastRunAt: provider.lastRunAt || null,
            cases: (provider.cases || []).map((entry) => ({
                ...entry,
                message: entry.message ? redactText(entry.message) : null
            }))
        }))
    );

    return {
        generatedAt: meta.generatedAt || new Date().toISOString(),
        runId: meta.runId || null,
        addon: redactUrl(config.addonUrl),
        summary: {
            total: providers.length,
            healthy: providers.filter((provider) => provider.state === 'healthy').length,
            degraded: providers.filter((provider) => provider.state === 'degraded').length,
            broken: providers.filter((provider) => provider.state === 'broken').length,
            blocked: providers.filter((provider) => provider.state === 'blocked').length,
            unknown: providers.filter((provider) => provider.state === 'unknown').length
        },
        providers
    };
}

function caseLine(entry) {
    const parts = [`${entry.id}: ${entry.status}`];
    if (entry.errorClass) parts.push(`(${entry.errorClass})`);
    if (entry.quality && entry.quality !== 'unknown') parts.push(`[${entry.quality}]`);
    if (Number.isInteger(entry.streamCount)) parts.push(`streams=${entry.streamCount}`);
    if (entry.host) parts.push(`host=${entry.host}`);
    if (entry.message) parts.push(`- ${entry.message}`);
    return `- ${parts.join(' ')}`;
}

function buildMarkdown(latest, incidents = []) {
    const lines = [
        '# Nuvio provider canary',
        '',
        `Generated: ${latest.generatedAt}`,
        `Addon: ${latest.addon}`,
        '',
        '## Summary',
        '',
        `- Healthy: ${latest.summary.healthy}`,
        `- Degraded: ${latest.summary.degraded}`,
        `- Broken: ${latest.summary.broken}`,
        `- Blocked: ${latest.summary.blocked}`,
        `- Unknown: ${latest.summary.unknown}`,
        '',
        '## Providers',
        '',
        '| Provider | State | Failure streak | Last success | Failing cases |',
        '|---|---|---:|---|---|'
    ];

    for (const provider of latest.providers) {
        const failing = provider.cases
            .filter((entry) => entry.status !== 'pass')
            .map((entry) => `${entry.id}:${entry.status}`)
            .join(', ');
        lines.push(
            `| ${provider.label} (\`${provider.id}\`) | **${provider.state}** | ${provider.failureStreak} | ${provider.lastSuccessAt || 'never'} | ${failing || '-'} |`
        );
    }

    const attention = latest.providers.filter((provider) => provider.state !== 'healthy');
    if (attention.length > 0) {
        lines.push('', '## Needs attention', '');
        for (const provider of attention) {
            lines.push(`### ${provider.label} (\`${provider.id}\`)`, '');
            lines.push(`State: **${provider.state}**`);
            lines.push(`Last success: ${provider.lastSuccessAt || 'never'}`);
            lines.push(`Last failure: ${provider.lastFailureAt || 'never'}`);
            lines.push('');
            for (const entry of provider.cases) {
                lines.push(caseLine(entry));
            }
            lines.push('');
        }
    }

    if (incidents.length > 0) {
        lines.push('## Recent incidents', '');
        for (const incident of incidents.slice(-10).reverse()) {
            lines.push(
                `- ${incident.at}: ${incident.provider} ${incident.from} -> ${incident.to}` +
                    (incident.reason ? ` (${incident.reason})` : '')
            );
        }
        lines.push('');
    }

    lines.push('');
    lines.push(
        '## How to use this with an AI',
        '',
        'Use this report as the input to a manual maintenance session:',
        '',
        '1. Ignore `blocked` providers (Cloudflare/geo/CAPTCHA); do not bypass them.',
        '2. Prioritize `broken` and `degraded` providers.',
        '3. Read the failing cases and error classes; inspect the provider code in the main repo.',
        '4. Patch only the provider module, adapter, registry notes, and tests.',
        '5. Run `npm test` and the provider harness, then open a PR. Do not push directly to master.',
        '',
        'The report contains no signed stream URLs, cookies, access keys, or query parameters.'
    );

    return `${lines.join('\n')}\n`;
}

function buildReportReadme() {
    return `# Nuvio canary reports

This orphan branch is generated by the Nuvio Streams canary. It contains only
the latest provider health report and the incident history.

- \`latest.json\` — machine-readable state
- \`REPORT.md\` — human/AI-readable summary
- \`incidents.jsonl\` — state-transition history

The main addon code and deployment files are on \`master\`. This branch is
report-only and is not deployed.

## Manual AI workflow

From the main checkout:

\`\`\`bash
git fetch origin canary-reports
git show FETCH_HEAD:REPORT.md
\`\`\`

Give the report and the provider source to the AI. Ask it to fix only the
provider module/adapter, run the tests and provider harness, and open a PR.

Do not publish signed stream URLs, cookies, or access keys in this branch.
`;
}

module.exports = {
    buildLatest,
    buildMarkdown,
    buildReportReadme,
    sortProviders
};
