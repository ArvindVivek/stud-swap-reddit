import { defineConfig } from 'eslint/config';
import globals from 'globals';
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const project = (name) => ({
  parserOptions: { project: [`./tools/tsconfig.${name}.json`], tsconfigRootDir: import.meta.dirname },
});

export default defineConfig([
  { ignores: ['**/node_modules/**', '**/dist/**', 'public/**', 'eslint.config.js'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['src/server/**/*.ts'],
    languageOptions: { ecmaVersion: 2023, globals: globals.node, ...project('server') },
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['src/shared/**/*.ts'],
    languageOptions: { ecmaVersion: 2023, globals: globals.browser, ...project('shared') },
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['src/client/**/*.ts'],
    languageOptions: { ecmaVersion: 2023, globals: globals.browser, ...project('client') },
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['tests/**/*.ts'],
    languageOptions: { ecmaVersion: 2023, globals: globals.node, ...project('tests') },
  },
  {
    files: ['**/*.ts'],
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
]);
