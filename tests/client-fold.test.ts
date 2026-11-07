import { describe, it, expect } from 'vitest';
import { setupDgmoFold } from '../src/client-fold.js';

// Runs under `environment: 'node'`: VitePress calls `enhanceApp` during SSR
// too, and a module that reached for the DOM there would break the build.
describe('setupDgmoFold', () => {
  it('does nothing during SSR, where there is no document', () => {
    expect(typeof document).toBe('undefined');
    expect(() => setupDgmoFold()).not.toThrow();
  });

  it('is safe to call repeatedly, as a route change would', () => {
    expect(() => {
      setupDgmoFold();
      setupDgmoFold();
    }).not.toThrow();
  });
});
