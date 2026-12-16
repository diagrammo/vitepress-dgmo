import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p: string) => readFileSync(resolve(root, p), 'utf8');

/**
 * knip 6.49+ pulls an oxc-parser whose native binary dies with SIGILL on a
 * CPU without AVX2, and the pre-push gate runs knip on one
 * (diagrammo/diagrammo#3132).
 */
describe('knip', () => {
  it('is held at an exact version', () => {
    const pkg = JSON.parse(read('package.json')) as {
      devDependencies: Record<string, string>;
    };
    expect(pkg.devDependencies['knip']).toBe('6.48.0');
  });

  // Dependabot proposes no npm versions here today. An npm entry added later
  // has to ignore knip, or its first weekly PR undoes the pin.
  it('is ignored by every Dependabot npm entry', () => {
    const npm = read('.github/dependabot.yml')
      .split(/^\s*- package-ecosystem:/m)
      .slice(1)
      .filter((e) => /^\s*['"]?npm['"]?\s*$/m.test(e.split('\n')[0]));
    for (const entry of npm) {
      expect(entry).toMatch(/^\s*- dependency-name: ['"]knip['"]\s*$/m);
    }
  });
});
