// ============================================================
// vitepress-dgmo/client-fold — the opt-in fold in the page
// ============================================================
//
// Lets a reader open and close a fold (mindmap, org, sitemap, group, section,
// note) on the page. Off by default (#1741). Both halves are one decision:
// `fold: true` in your config makes the build emit the fold data and toggles;
// this module is what answers the click. The config half cannot reach your
// theme, so call it yourself, beside `setupDgmo`:
//
//   // .vitepress/theme/index.ts
//   import DefaultTheme from 'vitepress/theme'
//   import { setupDgmo } from 'vitepress-dgmo/client'
//   import { setupDgmoFold } from 'vitepress-dgmo/client-fold'
//   import 'vitepress-dgmo/client.css'
//
//   export default {
//     extends: DefaultTheme,
//     enhanceApp({ router }) {
//       setupDgmo(router)
//       setupDgmoFold()
//     },
//   }
//
// ## Why it is a separate module, and why the import is inside the function
//
// Same reasons as `client-render.ts`: a bundler follows a static dynamic
// `import()` at build time, so naming dgmo's renderer from `./client.ts` would
// put its chunks in every consumer's build. And `remark-dgmo/client-fold.js`
// exports nothing, so a plain side-effect import may be deleted by a bundler
// that honours `sideEffects`; a dynamic import survives.

let started = false;

/**
 * Register the fold handler, once. Safe to call on every route change and
 * safe during SSR, where it does nothing.
 */
export function setupDgmoFold(): void {
  if (started) return;
  if (typeof document === 'undefined') return;
  started = true;
  // Fire and forget: a failed load leaves the baked diagram as built.
  void import('remark-dgmo/client-fold.js').catch(() => {});
}
