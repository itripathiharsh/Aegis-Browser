import { describe, expect, it } from 'vitest';
import { formatDisplayUrl, normalizeUrlForDesktopMode, resolveOmniboxInput } from './urlResolver';

describe('urlResolver', () => {
  it('routes direct domains, full URLs, media links, and search queries cleanly', () => {
    expect(resolveOmniboxInput('')).toBe('nivrok://home');
    expect(resolveOmniboxInput('wikipedia.org')).toBe('https://wikipedia.org');
    expect(resolveOmniboxInput('http://localhost:8080')).toBe('http://localhost:8080');
    expect(resolveOmniboxInput('privacy browsers for android', 'brave')).toBe(
      'https://search.brave.com/search?q=privacy%20browsers%20for%20android'
    );
    expect(
      resolveOmniboxInput('https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8')
    ).toBe('https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8');
  });

  it('extracts security and internal flags cleanly', () => {
    expect(formatDisplayUrl('nivrok://home')).toEqual({
      hostLabel: 'Nivrok Start',
      isSecure: true,
      isInternal: true,
    });
    expect(formatDisplayUrl('https://www.eff.org/pages/privacy')).toEqual({
      hostLabel: 'eff.org/pages/privacy',
      isSecure: true,
      isInternal: false,
    });
  });

  it('upgrades mobile YouTube and Wikipedia subdomains to desktop when desktop mode is active', () => {
    expect(normalizeUrlForDesktopMode('https://m.youtube.com/', true)).toBe('https://www.youtube.com/');
    expect(normalizeUrlForDesktopMode('https://m.youtube.com/watch?v=abc&app=m', true)).toBe(
      'https://www.youtube.com/watch?v=abc'
    );
    expect(normalizeUrlForDesktopMode('https://en.m.wikipedia.org/wiki/WebOS', true)).toBe(
      'https://en.wikipedia.org/wiki/WebOS'
    );
    expect(normalizeUrlForDesktopMode('https://m.youtube.com/', false)).toBe('https://m.youtube.com/');
  });
});
