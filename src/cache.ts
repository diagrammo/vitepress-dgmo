import { createHash } from 'node:crypto';
import {
  ReferenceBuildError,
  renderDgmoFence,
  type DgmoOptions,
  type RenderBlockResult,
} from 'remark-dgmo';

/**
 * Signature of the function that turns a single ```dgmo block (source + fence
 * meta + integration options) into inline HTML. Defaults to remark-dgmo's
 * `renderDgmoFence`; injectable so tests can substitute a fast stub instead of
 * driving the full dgmo render pipeline.
 *
 * 🔴 `renderDgmoFence`, NOT `renderDgmoBlock`. The block renderer treats the
 * fence body as diagram source, so a live link — a fence holding a share URL or
 * `live-link <id>` — was handed to the parser as if the URL were DGMO. The fence
 * renderer classifies the body first and fetches when it names a published
 * diagram. Every other wrapper gets this from the remark plugin; this one has no
 * remark plugin, which is exactly how it was missed.
 */
export type RenderFn = (
  source: string,
  meta: string | null,
  options: DgmoOptions
) => Promise<RenderBlockResult>;

/**
 * The two-phase bridge between VitePress's async build and markdown-it's
 * strictly-synchronous fence renderer.
 *
 * VitePress renders fenced code blocks through markdown-it, whose
 * `renderer.rules.fence` cannot `await`. But `@diagrammo/dgmo`'s `render()` is
 * async. We close that gap with a cache:
 *
 *   1. A Vite `transform` pre-pass (see ./vite-plugin.ts) scans every `.md`
 *      module, `await`s the render of each ```dgmo block, and `warm()`s the
 *      HTML into this cache — keyed by a stable hash of (source, meta,
 *      options).
 *   2. The synchronous markdown-it fence override (see ./markdown.ts) recomputes
 *      the same key from the token and `get()`s the pre-rendered HTML.
 *
 * The key deliberately hashes `source.trim()` + `meta.trim()` so the two phases
 * agree even though their tokenizers differ slightly in trailing-whitespace
 * handling (the Vite pre-pass uses a lightweight scanner; markdown-it appends a
 * trailing newline to fence content). `renderDgmoBlock` trims the source before
 * rendering anyway, so trimming for the key changes nothing about the output.
 */
export interface DgmoCache {
  /** Stable cache key for a (source, meta) pair under this cache's options. */
  keyOf(source: string, meta: string | null): string;
  /** Render `source` and store the resulting HTML under `keyOf(source, meta)`. */
  warm(source: string, meta: string | null): Promise<void>;
  /** Look up already-warmed HTML. `undefined` on a miss. */
  get(source: string, meta: string | null): string | undefined;
  /** Direct access to the underlying map (used by tests). */
  readonly map: Map<string, string>;
}

export function createDgmoCache(
  options: DgmoOptions = {},
  renderFn: RenderFn = renderDgmoFence
): DgmoCache {
  const map = new Map<string, string>();
  // Stable per-cache salt so two caches with different integration options
  // never collide, even for identical source.
  const salt = stableStringify(options);

  function keyOf(source: string, meta: string | null): string {
    const h = createHash('sha256');
    h.update(source.trim());
    h.update('\0');
    h.update((meta ?? '').trim());
    h.update('\0');
    h.update(salt);
    return h.digest('hex');
  }

  async function warm(source: string, meta: string | null): Promise<void> {
    const key = keyOf(source, meta);
    if (map.has(key)) return;
    try {
      const { html } = await renderFn(source, meta, options);
      map.set(key, neutralizeBakedStyles(html));
    } catch (err) {
      // A live link that resolves to NOTHING fails the build, deliberately.
      // Bad DGMO is the author's block to fix and gets an inline error card, but
      // a pointer to a diagram that does not exist would otherwise deploy as a
      // small red box on a page nobody looks at again — and the id it names is
      // the only clue. remark-dgmo makes the same distinction.
      if (err instanceof ReferenceBuildError) throw err;
      map.set(key, errorHtml(err, source, options));
    }
  }

  function get(source: string, meta: string | null): string | undefined {
    return map.get(keyOf(source, meta));
  }

  return { keyOf, warm, get, map };
}

/**
 * Deterministic JSON stringify with sorted keys — so option objects that differ
 * only in key order still hash identically.
 */
function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_k, v) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      return Object.fromEntries(
        Object.entries(v as Record<string, unknown>).sort(([a], [b]) =>
          a < b ? -1 : a > b ? 1 : 0
        )
      );
    }
    return v;
  });
}

/**
 * VitePress compiles every page — including the HTML that markdown-it emits for
 * a fenced block — as a Vue template. Vue's compiler treats `<style>` (and
 * `<script>`) as "side-effect tags" and strips/ignores them, EVEN inside a
 * `v-pre` island: `v-pre` skips directive/interpolation compilation but the
 * `ignoreSideEffectTags` transform still runs. dgmo bakes its no-JS hover CSS
 * as an inline `<svg><style>…</style>` (needed for portable `:has()`
 * cross-highlighting), so a diagram with baked hover would have its `<style>`
 * mangled — and the resulting SSR-vs-client hydration mismatch silently drops
 * the sibling geometry `<g>`, rendering the diagram blank.
 *
 * We sidestep the whole class of bug by rewriting each inline `<style>` into an
 * inert `<desc class="dgmo-baked-css">` before the HTML reaches Vue. `<desc>` is
 * valid SVG metadata that never paints and is NOT a side-effect tag, so it
 * compiles and hydrates cleanly. `vitepress-dgmo/client` re-promotes each
 * `<desc>` back into a real `<style>` after hydration, restoring baked hover.
 * With JS off the diagram still renders — it just loses the hover effect.
 *
 * This transform is VitePress/Vue-specific: the other remark-dgmo wrappers do
 * not compile the SVG as a template, so they keep the inline `<style>` intact.
 */
export function neutralizeBakedStyles(html: string): string {
  return html.replace(
    /<style\b[^>]*>([\s\S]*?)<\/style>/g,
    (_m, css) => `<desc class="dgmo-baked-css">${css}</desc>`
  );
}

/**
 * Inline error card, mirroring remark-dgmo's `dgmo--error` output shape, cached
 * in place of a failed render so the build never throws on a bad block.
 */
function errorHtml(err: unknown, source: string, options: DgmoOptions): string {
  const msg =
    err instanceof Error ? err.message : 'Failed to render dgmo block.';
  const baseClass = options.className ?? 'dgmo';
  const legacy = (options.legacyClassNames ?? []).join(' ');
  const cls = legacy
    ? `${baseClass} ${legacy} ${baseClass}--error`
    : `${baseClass} ${baseClass}--error`;
  return (
    `<div class="${cls}" role="alert">` +
    `<strong>dgmo render error:</strong> ${escapeHtml(msg)}` +
    `<pre>${escapeHtml(source)}</pre></div>`
  );
}

function escapeHtml(s: string): string {
  return s.replace(/[<>&]/g, (ch) =>
    ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : '&amp;'
  );
}
