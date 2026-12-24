import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  { ignores: ['android', 'dist', 'release', 'node_modules', 'scripts', 'web/assets'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/renderer/**/*.{ts,tsx}', 'src/mobile/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: { ...reactHooks.configs.recommended.rules },
  },
  {
    // сайт (web/) — обычный браузерный JavaScript без сборки, sw.js — service worker
    files: ['web/**/*.js'],
    languageOptions: { globals: { ...globals.browser, ...globals.serviceworker } },
    rules: {
      '@typescript-eslint/no-unused-expressions': [
        'error',
        { allowShortCircuit: true, allowTernary: true },
      ],
    },
  },
  {
    files: ['src/main/**/*.ts', 'src/preload/**/*.ts', 'vite.config.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['server/chat-media/**/*.mjs'],
    languageOptions: { globals: { ...globals.node, URL: 'readonly', fetch: 'readonly', Blob: 'readonly', Response: 'readonly', Request: 'readonly', ReadableStream: 'readonly' } },
  },
  {
    // Тесты запускаются Node.js, а не браузерным окружением.
    files: ['tests/**/*.{js,mjs,cjs,ts}', 'functions/**/*.{js,mjs,cjs}'],
    languageOptions: { globals: { ...globals.node, URL: 'readonly', AbortController: 'readonly' } },
  },
  {
    // Firebase Functions — обычные CommonJS-модули.
    files: ['functions/**/*.cjs'],
    languageOptions: { sourceType: 'commonjs' },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  prettier,
);
