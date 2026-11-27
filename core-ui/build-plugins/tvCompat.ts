/**
 * Build-time compatibility for the LG webOS TV web engines.
 *
 *   webOS TV 4.x  -> Chromium 53      webOS TV 6.x  -> Chromium 79
 *   webOS TV 5.x  -> Chromium 68      webOS TV 22   -> Chromium 87
 *
 * 1. Vite emits `<script type="module" crossorigin>`. Chromium < 61 can't run modules at all,
 *    and module scripts loaded from the app's file:// origin are refused by CORS. We emit a
 *    classic deferred IIFE bundle instead (see vite.config.ts) and rewrite the tags here.
 * 2. CSS features newer than the TV engine make the browser drop the whole declaration, or
 *    the whole rule when one selector in the list is unknown. We add fallbacks for the ones
 *    that break the TV UI:
 *      - `:focus-visible` (Chromium 86): the D-pad focus ring rule
 *        `:focus-visible, [data-dpad-focused="true"] {...}` was discarded entirely, so
 *        remote navigation showed no focus at all. Fallback: same rule using `:focus`,
 *        scoped to `[data-platform=webos]`.
 *      - `dvh`/`svh`/`lvh` (Chromium 108): viewport heights fell back to auto. Fallback: `vh`.
 *      - `clamp()`/`min()`/`max()` (Chromium 79): sizes fell back to 0/auto on webOS 5.
 *        Fallback: the value resolved for the TV's 1920x1080 viewport.
 *    The fallback declaration goes *before* the original, so newer engines still use the
 *    original and older engines keep the fallback.
 */
import type { Plugin } from 'vite';

const TV_VIEWPORT = { width: 1920, height: 1080, rem: 16 };

/** Split on `sep` at parenthesis depth 0 (so `url(data:...;...)` and `fn(a, b)` stay intact). */
function splitTopLevel(input: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = 0;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (quote) {
      if (ch === '\\') i += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(' || ch === '[') depth += 1;
    else if (ch === ')' || ch === ']') depth -= 1;
    else if (ch === sep && depth === 0) {
      out.push(input.slice(start, i));
      start = i + 1;
    }
  }
  out.push(input.slice(start));
  return out;
}

const DYNAMIC_VIEWPORT_RE = /(\d*\.?\d+)[dsl]v(h|w|min|max|b|i)\b/g;
const HAS_DYNAMIC_VIEWPORT = /(\d*\.?\d+)[dsl]v(h|w|min|max|b|i)\b/;

export function replaceDynamicViewportUnits(value: string): string {
  return value.replace(DYNAMIC_VIEWPORT_RE, (_m, num: string, axis: string) => {
    const unit = axis === 'b' ? 'h' : axis === 'i' ? 'w' : axis;
    return `${num}v${unit}`;
  });
}

/** Resolve a single length to px for the TV viewport, or null when it can't be known statically. */
function lengthToPx(raw: string): number | null {
  const s = raw.trim();
  if (s === '0') return 0;
  const m = /^(-?\d*\.?\d+)(px|rem|vw|vh|vmin|vmax)$/.exec(s);
  if (!m) return null;
  const n = Number(m[1]);
  switch (m[2]) {
    case 'px':
      return n;
    case 'rem':
      return n * TV_VIEWPORT.rem;
    case 'vw':
      return (n * TV_VIEWPORT.width) / 100;
    case 'vh':
      return (n * TV_VIEWPORT.height) / 100;
    case 'vmin':
      return (n * Math.min(TV_VIEWPORT.width, TV_VIEWPORT.height)) / 100;
    case 'vmax':
      return (n * Math.max(TV_VIEWPORT.width, TV_VIEWPORT.height)) / 100;
    default:
      return null;
  }
}

function pickArg(fn: 'min' | 'max' | 'clamp', args: string[]): string {
  const px = args.map(lengthToPx);
  if (fn === 'clamp' && args.length === 3) {
    if (px.every((v) => v !== null)) {
      const [lo, val, hi] = px as number[];
      const resolved = Math.max(lo, Math.min(val, hi));
      // Return the original token that produced the resolved value (keeps units readable).
      const idx = px.indexOf(resolved);
      return idx >= 0 ? args[idx].trim() : `${resolved}px`;
    }
    // On a 1920px-wide TV the preferred (viewport-relative) value usually exceeds the cap.
    return args[2].trim();
  }
  if (px.every((v) => v !== null) && px.length > 0) {
    const nums = px as number[];
    const target = fn === 'min' ? Math.min(...nums) : Math.max(...nums);
    return args[nums.indexOf(target)].trim();
  }
  // Prefer a fixed length (px/rem) over %/calc/var when the rest can't be resolved.
  const fixed = args.find((a) => /^-?\d*\.?\d+(px|rem)$/.test(a.trim()));
  return (fixed ?? args[0]).trim();
}

/** Replace clamp()/min()/max() calls (innermost first) with a static TV-resolved argument. */
export function resolveMathFunctions(value: string): string {
  let out = value;
  for (let guard = 0; guard < 50; guard += 1) {
    // The call that starts last can't contain another clamp/min/max, so resolve it first.
    const re = /(^|[^a-z-])(clamp|min|max)\(/gi;
    let last: { start: number; fn: 'min' | 'max' | 'clamp' } | null = null;
    let match: RegExpExecArray | null;
    while ((match = re.exec(out))) {
      last = { start: match.index + match[1].length, fn: match[2].toLowerCase() as 'min' | 'max' | 'clamp' };
      re.lastIndex = match.index + match[0].length;
    }
    if (!last) break;
    const open = last.start + last.fn.length;
    let depth = 0;
    let close = -1;
    for (let i = open; i < out.length; i += 1) {
      if (out[i] === '(') depth += 1;
      else if (out[i] === ')') {
        depth -= 1;
        if (depth === 0) {
          close = i;
          break;
        }
      }
    }
    if (close < 0) return value;
    const picked = pickArg(last.fn, splitTopLevel(out.slice(open + 1, close), ','));
    out = out.slice(0, last.start) + picked + out.slice(close + 1);
  }
  return out;
}

const MATH_FN_RE = /(^|[^a-z-])(clamp|min|max)\(/i;

function fallbackForDeclaration(decl: string): string | null {
  const colon = decl.indexOf(':');
  if (colon <= 0) return null;
  const prop = decl.slice(0, colon).trim();
  if (prop.startsWith('--')) return null; // custom properties are fine as-is
  const value = decl.slice(colon + 1);
  let next = value;
  if (HAS_DYNAMIC_VIEWPORT.test(next)) next = replaceDynamicViewportUnits(next);
  if (MATH_FN_RE.test(next)) next = resolveMathFunctions(next);
  if (next === value) return null;
  return `${decl.slice(0, colon + 1)}${next}`;
}

const WEBOS_SCOPE_RE = /^(html)?\[data-platform=("|')?webos\2?\]/;

function focusFallbackSelector(sel: string): string {
  const trimmed = sel.trim();
  if (!trimmed.includes(':focus-visible')) return trimmed;
  const swapped = trimmed.replace(/:focus-visible/g, ':focus');
  return WEBOS_SCOPE_RE.test(swapped) ? swapped : `[data-platform=webos] ${swapped}`;
}

/** Add old-engine fallbacks to a (minified or pretty) stylesheet. */
export function addTvCssFallbacks(css: string): string {
  // Leaf rules only: `selector{declarations}` with no nested braces.
  return css.replace(/([^{}]+)\{([^{}]*)\}/g, (whole, rawSelector: string, body: string) => {
    // A leading `@charset "...";` / `@import ...;` belongs before the selector, not in it.
    const semi = rawSelector.lastIndexOf(';');
    const prefix = semi >= 0 ? rawSelector.slice(0, semi + 1) : '';
    const selector = rawSelector.slice(prefix.length);
    const lead = selector.match(/^\s*/)?.[0] ?? '';
    const selText = selector.slice(lead.length);
    if (!selText || selText.startsWith('@')) return whole; // e.g. `@font-face{...}` / `@page{...}` bodies

    const decls = splitTopLevel(body, ';');
    let changed = false;
    const outDecls: string[] = [];
    for (const decl of decls) {
      const fb = decl.trim() ? fallbackForDeclaration(decl) : null;
      if (fb) {
        outDecls.push(fb);
        changed = true;
      }
      outDecls.push(decl);
    }
    const newBody = changed ? outDecls.join(';') : body;
    let rule = `${prefix}${selector}{${newBody}}`;

    if (selText.includes(':focus-visible')) {
      const fbSelectors = splitTopLevel(selText, ',').map(focusFallbackSelector);
      rule += `${fbSelectors.join(',')}{${newBody}}`;
    }
    return rule;
  });
}

/** Turn Vite's module script/link tags into classic tags that work from file:// on old engines. */
export function toClassicScriptTags(html: string): string {
  return html
    .replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/g, '<script defer src="$1"></script>')
    .replace(/<script type="module" src="([^"]+)"><\/script>/g, '<script defer src="$1"></script>')
    .replace(/<link rel="modulepreload"[^>]*>\s*/g, '')
    .replace(/(<link rel="stylesheet") crossorigin/g, '$1');
}

export function tvCompatPlugin(): Plugin {
  return {
    name: 'nivrok-tv-compat',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler: (html) => toClassicScriptTags(html),
    },
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type === 'asset' && file.fileName.endsWith('.css')) {
          const source = typeof file.source === 'string' ? file.source : new TextDecoder().decode(file.source);
          file.source = addTvCssFallbacks(source);
        }
      }
    },
  };
}
