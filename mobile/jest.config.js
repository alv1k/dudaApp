module.exports = {
  preset: 'react-native',
  testMatch: ['<rootDir>/src/**/__tests__/**/*.test.(ts|tsx)'],
  moduleNameMapper: {
    '^@op-engineering/op-sqlite$': '<rootDir>/jest/op-sqlite-mock.js',
  },
  clearMocks: true,
};
