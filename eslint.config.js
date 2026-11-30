import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
    eslint.configs.recommended,
    tseslint.configs.recommended,
    {
        languageOptions: {
            parserOptions: {
                project: './tsconfig.typecheck.json',
            },
        },
    },
    {
        files: ['**/*.test.ts'],
        rules: {
            '@typescript-eslint/no-explicit-any': 'off',
        },
    },
    {
        rules: {
            '@typescript-eslint/no-unused-vars': ['error', { 'argsIgnorePattern': '^_' }],
            // Die .catch()-Regel aus der CLAUDE.md: eine unbehandelte Rejection killt den ganzen
            // Prozess. Bewusst nur diese zwei typgeprüften Regeln, nicht das volle Set, damit Lint
            // der billigste Schritt im Gate bleibt und nur meldet, was wirklich gefährlich ist.
            '@typescript-eslint/no-floating-promises': 'error',
            '@typescript-eslint/no-misused-promises': 'error',
            // Ein `return promise` ohne await innerhalb von try rutscht am eigenen catch vorbei: die
            // Ablehnung landet beim Aufrufer, mit falschem Fehlertext und ohne Ersatzmeldung. So liefen
            // gescheiterte Ping-Pong-Klicks bis 2026-11 ins Auffangnetz von interaction.handler.ts.
            '@typescript-eslint/return-await': ['error', 'in-try-catch'],
        }
    }
);
