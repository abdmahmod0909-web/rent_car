module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/test'],
  setupFiles: ['<rootDir>/test/setup.ts'],
  testTimeout: 30000,
  testRegex: '.*\\.spec\\.ts$',
};
