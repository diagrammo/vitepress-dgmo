import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// Default path stays clean: no fold code reachable from the entries every
// site imports.
describe('default client path', () => {
  it.each(['src/client.ts', 'src/client-render.ts', 'src/index.ts'])(
    '%s names no fold entry',
    (file) => {
      expect(readFileSync(file, 'utf8')).not.toContain(
        "import('remark-dgmo/client-fold.js')"
      );
      expect(readFileSync(file, 'utf8')).not.toMatch(
        /from 'remark-dgmo\/client-fold/
      );
    }
  );
});
