import { describe, expect, it } from 'vitest';
import {
  addTvCssFallbacks,
  replaceDynamicViewportUnits,
  resolveMathFunctions,
  toClassicScriptTags,
} from './tvCompat';

describe('tvCompat CSS fallbacks for webOS TV engines', () => {
  it('keeps the D-pad focus ring alive on engines without :focus-visible', () => {
    const css = ':focus-visible,[data-dpad-focused=true]{outline:2px solid red}';
    const out = addTvCssFallbacks(css);
    expect(out.startsWith(css)).toBe(true);
    expect(out).toContain('[data-platform=webos] :focus,[data-dpad-focused=true]{outline:2px solid red}');
  });

  it('does not double-scope selectors that are already webOS-scoped', () => {
    const out = addTvCssFallbacks('[data-platform=webos] .tile:focus-visible{outline:0}');
    expect(out).toContain('[data-platform=webos] .tile:focus{outline:0}');
    expect(out).not.toContain('[data-platform=webos] [data-platform=webos]');
  });

  it('adds a vh fallback before dvh declarations', () => {
    const out = addTvCssFallbacks('.stage{height:calc(100dvh - 52px)}');
    expect(out).toBe('.stage{height:calc(100vh - 52px);height:calc(100dvh - 52px)}');
  });

  it('resolves clamp/min/max for a 1920x1080 TV and puts the fallback first', () => {
    expect(resolveMathFunctions('clamp(12px, 2vw, 30px)')).toBe('30px');
    expect(resolveMathFunctions('min(92vw, 640px)')).toBe('640px');
    expect(resolveMathFunctions('max(44px, 2vw)')).toBe('44px');
    expect(resolveMathFunctions('calc(100% - clamp(58px, 4.4vw, 72px))')).toBe('calc(100% - 72px)');
    expect(resolveMathFunctions('repeat(2, minmax(0, 1fr))')).toBe('repeat(2, minmax(0, 1fr))');
    const out = addTvCssFallbacks('.t{font-size:clamp(1rem,1rem + 1vw,2rem)}');
    expect(out).toBe('.t{font-size:2rem;font-size:clamp(1rem,1rem + 1vw,2rem)}');
  });

  it('leaves custom properties, at-rule bodies and plain rules untouched', () => {
    const css = '@charset "UTF-8";:root{--w:min(10px,2vw)}@font-face{src:url(a.woff2)}.a{color:red}';
    expect(addTvCssFallbacks(css)).toBe(css);
    expect(replaceDynamicViewportUnits('100svh 10lvw')).toBe('100vh 10vw');
  });
});

describe('tvCompat HTML', () => {
  it('turns Vite module tags into classic tags that load from file://', () => {
    const html =
      '<script type="module" crossorigin src="./assets/index.js"></script>\n' +
      '<link rel="modulepreload" crossorigin href="./assets/x.js">\n' +
      '<link rel="stylesheet" crossorigin href="./assets/style.css">';
    const out = toClassicScriptTags(html);
    expect(out).toContain('<script defer src="./assets/index.js"></script>');
    expect(out).toContain('<link rel="stylesheet" href="./assets/style.css">');
    expect(out).not.toContain('type="module"');
    expect(out).not.toContain('crossorigin');
    expect(out).not.toContain('modulepreload');
  });
});
