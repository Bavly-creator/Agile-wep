module.exports = {
  testEnvironment: 'jsdom',
  testMatch: ['<rootDir>/tests/unit/**/*.test.js'],
  setupFiles: ['<rootDir>/tests/setup.js'],
  // Coverage is measured on the business-logic modules (streak rule, goals, badges,
  // challenges, history). DOM/audio/page-wiring code is covered by manual + demo testing.
  collectCoverageFrom: [
    'js/streaks.js',
    'js/goals.js',
    'js/badges.js',
    'js/challenges.js',
    'js/history.js'
  ],
  coverageThreshold: { global: { statements: 80, branches: 80, functions: 80, lines: 80 } }
};
