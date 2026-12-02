import js from '@eslint/js';
import globals from 'globals';

const recommendedRules = js.configs.recommended.rules;

export default [
  {
    ignores: ['node_modules/**', 'FocusPulse/js/config.local.js']
  },
  {
    files: ['server.js', 'server/**/*.js', 'tests/**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals.node
    },
    rules: {
      ...recommendedRules,
      'no-unused-vars': 'off',
      'no-useless-assignment': 'off',
      'preserve-caught-error': 'off'
    }
  },
  {
    files: ['tests/**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals.node
    },
    rules: recommendedRules
  },
  {
    files: ['FocusPulse/js/**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'script',
      globals: globals.browser
    },
    rules: {
      ...recommendedRules,
      'no-undef': 'off',
      'no-unused-vars': 'off',
      'no-useless-assignment': 'off',
      'no-empty': 'off',
      'no-redeclare': 'off',
      'no-misleading-character-class': 'off',
      'preserve-caught-error': 'off'
    }
  }
];
