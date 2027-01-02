import stylistic from '@stylistic/eslint-plugin';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
  // Build output, generated documentation and bundled libraries
  globalIgnores([
    'assets/',
    'deployment/server/Neon-gh/',
    'deployment/public/',
    'dist/',
    'doc/',
  ]),
  {
    files: ['**/*.{js,mjs,ts}'],
    extends: [tseslint.configs.recommended],
    plugins: { '@stylistic': stylistic },
    rules: {
      '@stylistic/indent': ['warn', 2],
      '@stylistic/linebreak-style': ['error', 'unix'],
      '@stylistic/quotes': ['error', 'single'],
      // For braces only, in place of the deprecated object-curly-spacing
      '@stylistic/list-style': [
        'error',
        { overrides: { '()': 'off', '[]': 'off', '<>': 'off' } },
      ],
      '@stylistic/quote-props': ['error', 'as-needed'],
      '@stylistic/semi': ['warn', 'always'],
      '@typescript-eslint/no-require-imports': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', caughtErrors: 'none' },
      ],
      '@typescript-eslint/no-empty-function': 'warn',
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-this-alias': 'warn',
      '@typescript-eslint/no-unused-expressions': 'warn',
    },
  },
);
