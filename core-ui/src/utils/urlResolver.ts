import type { SearchEngineId } from '../adblock/types';

export const SEARCH_ENGINES: Record<
  SearchEngineId,
  {
    label: string;
    template: string;
    /** LG TV: pages load through the on-TV proxy; this endpoint serves results there without a bot check. */
    tvTemplate?: string;
    /** LG TV: this engine shows "verify you're human" pages when reached through the on-TV proxy. */
    tvVerifies?: boolean;
  }
> = {
  duckduckgo: {
    label: 'DuckDuckGo',
    template: 'https://duckduckgo.com/?q=',
    // Lightweight results page: ~1.7 s on the TV, where the JS site shows a picture challenge.
    tvTemplate: 'https://html.duckduckgo.com/html/?q=',
  },
  brave: {
    label: 'Brave Search',
    template: 'https://search.brave.com/search?q=',
    tvVerifies: true,
  },
  startpage: {
    label: 'Startpage',
    template: 'https://www.startpage.com/do/search?q=',
    tvVerifies: true,
  },
  google: {
    label: 'Google',
    template: 'https://www.google.com/search?q=',
    tvVerifies: true,
  },
};

export function normalizeUrlForDesktopMode(rawUrl: string, desktop: boolean): string {
  if (!desktop || !rawUrl) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return rawUrl;
    const host = parsed.hostname.toLowerCase();
    let nextHost = host;
    if (host === 'm.youtube.com' || host === 'mobile.youtube.com') {
      nextHost = 'www.youtube.com';
    } else if (/^[a-z-]{2,8}\.m\.wikipedia\.org$/.test(host)) {
      nextHost = host.replace('.m.wikipedia.org', '.wikipedia.org');
    } else if (host === 'm.facebook.com' || host === 'mobile.facebook.com') {
      nextHost = 'www.facebook.com';
    } else if (host.startsWith('mobile.') && host.length > 7) {
      nextHost = 'www.' + host.slice(7);
    } else if (host.startsWith('m.') && host !== 'm.me' && host.split('.').length === 3) {
      nextHost = 'www.' + host.slice(2);
    }
    if (nextHost === host) return rawUrl;
    parsed.hostname = nextHost;
    if (nextHost === 'www.youtube.com') {
      parsed.searchParams.delete('app');
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function resolveOmniboxInput(
  rawInput: string,
  engine: SearchEngineId = 'duckduckgo',
  tv = false
): string {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.startsWith('nivrok://') || trimmed.startsWith('aegis://')) return 'nivrok://home';

  const lower = trimmed.toLowerCase();
  if (lower.startsWith('http://') || lower.startsWith('https://')) {
    return trimmed;
  }

  const looksLikeHost =
    !trimmed.includes(' ') &&
    (trimmed.includes('.') || lower === 'localhost' || lower.startsWith('localhost:'));
  if (looksLikeHost) {
    return lower.startsWith('localhost')
      ? `http://${trimmed}`
      : `https://${trimmed}`;
  }

  const def = SEARCH_ENGINES[engine] ?? SEARCH_ENGINES.duckduckgo;
  const base = (tv && def.tvTemplate) || def.template;
  return `${base}${encodeURIComponent(trimmed)}`;
}

export function formatDisplayUrl(url: string): {
  hostLabel: string;
  isSecure: boolean;
  isInternal: boolean;
} {
  if (url.startsWith('nivrok://') || url.startsWith('aegis://')) {
    return {
      hostLabel: 'Nivrok Start',
      isSecure: true,
      isInternal: true,
    };
  }
  try {
    const parsed = new URL(url);
    return {
      hostLabel: parsed.hostname.replace(/^www\./, '') + (parsed.pathname !== '/' ? parsed.pathname : ''),
      isSecure: parsed.protocol === 'https:',
      isInternal: false,
    };
  } catch {
    return { hostLabel: url, isSecure: false, isInternal: false };
  }
}
