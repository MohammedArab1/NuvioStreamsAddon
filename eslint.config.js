const js = require('@eslint/js');
const globals = require('globals');

/**
 * Guardrails for new and refactored code.
 *
 * Legacy provider implementations remain ignored until Phase 5 cleanup is
 * complete. New server modules, adapters, tests, and public browser assets are
 * linted.
 */
module.exports = [
    {
        ignores: [
            'node_modules/**',
            'scrapersdirect/**',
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
    },
    {
        files: ['public/assets/**/*.js'],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: 'script',
            globals: {
                ...globals.browser
            }
        }
    }
];
