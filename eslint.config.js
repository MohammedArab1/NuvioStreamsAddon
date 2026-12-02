const js = require('@eslint/js');
const globals = require('globals');

/**
 * Guardrails for new and refactored code.
 *
 * The legacy entrypoints, providers, and views are intentionally ignored for
 * now. They will be brought into the linted surface as they are split in
 * REFACTOR_PLAN.md Phase 3-5. This keeps the first refactor slice from turning
 * into a whole-repository formatting change.
 */
module.exports = [
    {
        ignores: [
            'node_modules/**',
            'scrapersdirect/**',
            'views/**',
            'providers/*.js',
            'utils/**',
            'addon.js',
            'server.js',
            '.streams_cache/**',
            'providers/.cache/**'
        ]
    },
    js.configs.recommended,
    {
        files: ['**/*.js'],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: 'commonjs',
            globals: {
                ...globals.node
            }
        },
        rules: {
            'no-unused-vars': [
                'warn',
                {
                    args: 'none',
                    caughtErrors: 'none',
                    varsIgnorePattern: '^_'
                }
            ],
            'no-console': 'off',
            'no-process-exit': 'off'
        }
    }
];
