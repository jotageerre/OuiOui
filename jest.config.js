// Tests de interfaz (Jest + jest-expo + Testing Library). Solo src/**/__ui__/*.test.tsx: los tests de lógica siguen en
// node --test (src/**/__tests__/*.test.ts). Nada de esto entra en el bundle de la app.
module.exports = {
  preset: 'jest-expo',
  testMatch: ['<rootDir>/src/**/__ui__/**/*.test.tsx'],
  setupFiles: ['<rootDir>/jest.setup.js'],
  // mismos alias que tsconfig (@/assets → assets/, @/ → src/)
  moduleNameMapper: { '^@/assets/(.*)$': '<rootDir>/assets/$1', '^@/(.*)$': '<rootDir>/src/$1' },
};
