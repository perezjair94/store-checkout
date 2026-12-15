/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'jsdom',
  roots: ['<rootDir>/src', '<rootDir>/test'],
  testRegex: '.*\\.spec\\.tsx?$',
  transform: { '^.+\\.tsx?$': ['ts-jest', { tsconfig: 'tsconfig.jest.json' }] },
  moduleNameMapper: {
    '\\.css$': 'identity-obj-proxy',
    // runtime-config.ts reads import.meta.env, which only exists under Vite.
    '^(\\.{1,2}/)+runtime-config$': '<rootDir>/test/support/runtime-config.ts',
  },
  setupFilesAfterEnv: ['<rootDir>/test/setup.ts'],
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/main.tsx', '!src/runtime-config.ts', '!src/vite-env.d.ts'],
  coverageReporters: ['text', 'text-summary', 'lcov'],
  coverageThreshold: { global: { branches: 80, functions: 80, lines: 80, statements: 80 } },
};
