import type {
  BlockCategory,
  BrowserState,
  FilterStats,
  ShieldsConfig,
  TabInfo,
  TelemetrySnapshot,
} from '../adblock/types';
import { NIVROK_APP_VERSION, NIVROK_GITHUB_REPO } from '../config/updaterConfig';
import { parseSemver } from '../utils/semver';
import { normalizeUrlForDesktopMode } from '../utils/urlResolver';

export const WEBOS_SERVICE_ID = 'io.github.itripathiharsh.nivrok.service';

export interface WebOSNativeHost {
  getInitialState(): string;
  navigate(tabId: string, url: string): void;
  goBack(tabId: string): void;
  goForward(tabId: string): void;
  reload(tabId: string): void;
  stopLoading(tabId: string): void;
  createTab(url?: string): void;
  switchTab(tabId: string): void;
  closeTab(tabId: string): void;
  setDesktopMode(tabId: string, enabled: boolean): void;
  setShieldsConfig(configJson: string): void;
  toggleSiteShields(host: string, enabled: boolean): void;
  syncFilterLists(): void;
  testUrlAgainstFilters(url: string, pageHost: string): string;
  checkForUpdates?(manual: boolean): void;
  downloadAndInstallUpdate?(): void;
  cancelUpdateDownload?(): void;
  dismissUpdateModal?(): void;
  retryPendingInstall?(): void;
}

interface PalmServiceBridgeInstance {
  onservicecallback: ((response: string) => void) | null;
  call(uri: string, params: string): void;
  cancel(): void;
}

declare global {
  interface Window {
    NivrokWebOS?: WebOSNativeHost;
    PalmSystem?: unknown;
    PalmServiceBridge?: new () => PalmServiceBridgeInstance;
    webOS?: {
      platformBack?: () => void;
      service?: {
        request: (
          uri: string,
          params: {
            method?: string;
            parameters?: Record<string, unknown>;
            onSuccess?: (res: unknown) => void;
            onFailure?: (err: unknown) => void;
          }
        ) => void;
      };
    };
  }
}

export interface WebOSProxyStartResult {
  returnValue: boolean;
  baseUrl?: string;
  port?: number;
  filterStats?: FilterStats;
  /** Per-launch secret required by the proxy's POST /shields route. */
  controlToken?: string;
  errorText?: string;
}

export interface WebOSProxyStatsResult {
  returnValue: boolean;
  baseUrl?: string | null;
  /** Only present on Luna getStats: false once the service has shut the proxy down. */
  running?: boolean;
  filterStats?: FilterStats;
  telemetry?: TelemetrySnapshot;
  shields?: ShieldsConfig;
}

/** Default Luna call timeout. */
const LUNA_TIMEOUT_MS = 8000;
/**
 * startProxy cold-starts the Node service and compiles ~50k filter rules before replying.
 * That takes ~0.1 s on a PC but several seconds on a TV's ARM CPU, so give it more room.
 */
const START_PROXY_TIMEOUT_MS = 25000;

export type WebOSViewportMode =
  | { kind: 'proxy'; src: string }
  | { kind: 'youtube-embed'; videoId: string; src: string };

function parseSafeUrl(rawUrl: string): URL | null {
  try {
    return new URL(rawUrl);
  } catch {
    return null;
  }
}

export function isWebOSRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.NivrokWebOS || window.webOS || window.PalmSystem || window.PalmServiceBridge) {
    return true;
  }
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  return /Web0S|webOS|NetCast|SmartTV/i.test(ua);
}

export function hasLunaBridge(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.webOS?.service?.request || window.PalmServiceBridge);
}

export function extractYouTubeVideoId(targetUrl: string): string | null {
  const parsed = parseSafeUrl(targetUrl);
  if (!parsed) return null;
  const host = parsed.hostname.toLowerCase();
  if (host === 'youtu.be') {
    const seg = parsed.pathname.replace(/^\//, '').split('/')[0];
    return /^[a-zA-Z0-9_-]{11}$/.test(seg) ? seg : null;
  }
  if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
    const v = parsed.searchParams.get('v');
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
    const shortMatch = parsed.pathname.match(/^\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{11})/);
    if (shortMatch) return shortMatch[1];
  }
  return null;
}

export function computeAutoTvScale(textZoom = 100, viewportWidth?: number): number {
  const width =
    typeof viewportWidth === 'number' && viewportWidth > 0
      ? viewportWidth
      : typeof window !== 'undefined'
        ? window.innerWidth || 1920
        : 1920;
  const baseTvFactor = width >= 1600 ? 1.2 : width >= 1200 ? 1.1 : 1.0;
  const userFactor = Number.isFinite(textZoom) && textZoom > 0 ? textZoom / 100 : 1;
  const clamped = Math.min(1.8, Math.max(0.75, baseTvFactor * userFactor));
  return Math.round(clamped * 100) / 100;
}

export function buildWebOSProxiedUrl(
  proxyBaseUrl: string,
  targetUrl: string,
  tab: Pick<TabInfo, 'id' | 'incognito' | 'desktopMode'>,
  tvScale?: number
): string {
  const desktop = Boolean(tab.desktopMode);
  const effectiveUrl = normalizeUrlForDesktopMode(targetUrl, desktop);
  const params = [`url=${encodeURIComponent(effectiveUrl)}`, `tabId=${encodeURIComponent(tab.id)}`];
  if (tab.incognito) params.push('incognito=1');
  params.push(`desktop=${desktop ? '1' : '0'}`);
  if (typeof tvScale === 'number' && Number.isFinite(tvScale) && tvScale > 0 && Math.abs(tvScale - 1) >= 0.01) {
    params.push(`scale=${tvScale.toFixed(2)}`);
  }
  return `${proxyBaseUrl}/_nivrok/go?${params.join('&')}`;
}

export function resolveWebOSViewportMode(
  proxyBaseUrl: string,
  targetUrl: string,
  tab: Pick<TabInfo, 'id' | 'incognito' | 'desktopMode'>,
  forceProxy = false,
  tvScale?: number
): WebOSViewportMode {
  if (!forceProxy) {
    const videoId = extractYouTubeVideoId(targetUrl);
    if (videoId) {
      return {
        kind: 'youtube-embed',
        videoId,
        src: `${proxyBaseUrl}/_nivrok/yt-embed?v=${encodeURIComponent(videoId)}&tabId=${encodeURIComponent(tab.id)}`,
      };
    }
  }
  return {
    kind: 'proxy',
    src: buildWebOSProxiedUrl(proxyBaseUrl, targetUrl, tab, tvScale),
  };
}

export function requestLunaService<T extends { returnValue?: boolean; errorText?: string }>(
  serviceUri: string,
  method: string,
  parameters: Record<string, unknown> = {},
  timeoutMs: number = LUNA_TIMEOUT_MS
): Promise<T> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') {
      reject(new Error('Window is not available'));
      return;
    }

    if (window.webOS?.service?.request) {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error(`Luna call timed out: ${serviceUri}/${method}`));
      }, timeoutMs);
      window.webOS.service.request(serviceUri, {
        method,
        parameters,
        onSuccess: (res) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          const parsed = res as T;
          if (parsed && parsed.returnValue === false) {
            reject(new Error(parsed.errorText ?? 'Luna service returned failure'));
          } else {
            resolve(parsed);
          }
        },
        onFailure: (err) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          reject(err);
        },
      });
      return;
    }

    if (window.PalmServiceBridge) {
      try {
        const bridge = new window.PalmServiceBridge();
        const timer = window.setTimeout(() => {
          try {
            bridge.cancel();
          } catch {
            // Ignore cleanup failure
          }
          reject(new Error(`Luna call timed out: ${serviceUri}/${method}`));
        }, timeoutMs);

        bridge.onservicecallback = (raw: string) => {
          window.clearTimeout(timer);
          try {
            const parsed = JSON.parse(raw) as T;
            if (parsed.returnValue === false) {
              reject(new Error(parsed.errorText ?? 'Luna service returned failure'));
            } else {
              resolve(parsed);
            }
          } catch (err) {
            reject(err);
          }
        };

        const fullUri = `${serviceUri.replace(/\/$/, '')}/${method}`;
        bridge.call(fullUri, JSON.stringify(parameters));
      } catch (err) {
        reject(err);
      }
      return;
    }

    reject(new Error('No webOS Luna service bridge present'));
  });
}

export async function startWebOSProxyService(): Promise<WebOSProxyStartResult | null> {
  if (!hasLunaBridge()) return null;
  return requestLunaService<WebOSProxyStartResult>(
    `luna://${WEBOS_SERVICE_ID}`,
    'startProxy',
    {},
    START_PROXY_TIMEOUT_MS
  );
}

export async function fetchWebOSProxyStats(
  proxyBaseUrl?: string | null,
  controlToken?: string | null
): Promise<WebOSProxyStatsResult | null> {
  if (proxyBaseUrl) {
    try {
      const headers: Record<string, string> = {};
      if (controlToken) headers['X-Nivrok-Token'] = controlToken;
      const res = await fetch(`${proxyBaseUrl}/stats`, { cache: 'no-store', headers });
      if (res.ok) {
        return (await res.json()) as WebOSProxyStatsResult;
      }
    } catch {
      // Fall back to Luna request below
    }
  }
  if (!hasLunaBridge()) return null;
  try {
    return await requestLunaService<WebOSProxyStatsResult>(
      `luna://${WEBOS_SERVICE_ID}`,
      'getStats',
      {}
    );
  } catch {
    return null;
  }
}

export async function syncWebOSProxyShields(
  shields: ShieldsConfig,
  proxyBaseUrl?: string | null,
  controlToken?: string | null,
  allowPublicDnsFallback?: boolean
): Promise<void> {
  const payload =
    allowPublicDnsFallback === undefined
      ? shields
      : { ...shields, allowPublicDnsFallback: Boolean(allowPublicDnsFallback) };
  if (proxyBaseUrl && controlToken) {
    try {
      const res = await fetch(`${proxyBaseUrl}/shields`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Nivrok-Token': controlToken },
        body: JSON.stringify(payload),
      });
      if (res.ok) return;
    } catch {
      // Fall through to Luna call
    }
  }
  if (!hasLunaBridge()) return;
  try {
    await requestLunaService(`luna://${WEBOS_SERVICE_ID}`, 'updateShields', { shields: payload });
  } catch {
    // Ignore transient Luna errors
  }
}

export async function clearWebOSProxyData(
  proxyBaseUrl?: string | null,
  controlToken?: string | null
): Promise<boolean> {
  let cleared = false;
  if (proxyBaseUrl && controlToken) {
    try {
      const res = await fetch(`${proxyBaseUrl}/_nivrok/clear-data`, {
        method: 'POST',
        headers: { 'X-Nivrok-Token': controlToken },
      });
      if (res.ok) cleared = true;
    } catch {
      // Fall through to Luna call
    }
    try {
      await fetch(`${proxyBaseUrl}/_nivrok/clear-cookies`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Nivrok-Token': controlToken },
      });
    } catch {
      // Ignore credentialed loopback fetch errors under strict origins
    }
  }
  if (hasLunaBridge()) {
    try {
      const res = await requestLunaService<{ returnValue?: boolean }>(
        `luna://${WEBOS_SERVICE_ID}`,
        'clearData',
        {}
      );
      if (res?.returnValue !== false) cleared = true;
    } catch {
      // Ignore transient Luna errors
    }
  }
  return cleared;
}

export async function reportWebOSProxyBlocked(
  url: string,
  pageUrl: string,
  category: BlockCategory
): Promise<void> {
  if (!hasLunaBridge()) return;
  try {
    await requestLunaService(`luna://${WEBOS_SERVICE_ID}`, 'reportBlocked', {
      url,
      pageUrl,
      category,
    });
  } catch {
    // Ignore transient Luna errors
  }
}

export function createInitialWebOSFallbackState(): BrowserState {
  return {
    platform: 'webos',
    activeTabId: 'tab-1',
    tabs: [
      {
        id: 'tab-1',
        title: 'Nivrok Start',
        url: 'nivrok://home',
        isLoading: false,
        progress: 100,
        canGoBack: false,
        canGoForward: false,
        desktopMode: false,
        incognito: false,
        readerMode: false,
        blockedCount: 0,
      },
    ],
    shields: {
      enabled: true,
      blockAdsAndTrackers: true,
      blockPopups: true,
      cosmeticFiltering: true,
      disabledHosts: [],
    },
    filterStats: {
      domainRuleCount: 0,
      patternRuleCount: 0,
      exceptionRuleCount: 0,
      cosmeticSelectorCount: 0,
      lastUpdatedIso: null,
    },
    filterSources: [],
    telemetry: {
      totalBlocked: 0,
      adsBlocked: 0,
      trackersBlocked: 0,
      popupsBlocked: 0,
      recentEvents: [],
    },
    appUpdate: (() => {
      const parsed = parseSemver(NIVROK_APP_VERSION);
      const versionCode = parsed
        ? parsed.major * 1000000 + parsed.minor * 1000 + parsed.patch
        : 1000011;
      return {
        status: 'idle',
        popupVisible: false,
        installedVersion: NIVROK_APP_VERSION,
        installedVersionCode: versionCode,
        githubRepo: NIVROK_GITHUB_REPO,
        latestVersion: null,
        releaseTitle: null,
        changelog: null,
        downloadUrl: null,
        assetName: null,
        assetSizeBytes: 0,
        downloadedBytes: 0,
        progressPercent: 0,
        message: null,
        checkedAtIso: null,
      };
    })(),
  };
}

/**
 * With `disableBackHistoryAPI: true` the app owns the Back key, so Back on the start page
 * must hand control back to webOS itself (launcher / previous app). Returns false off-TV.
 */
export function requestWebOSPlatformBack(): boolean {
  if (typeof window === 'undefined') return false;
  const palm = window.PalmSystem as { platformBack?: () => void } | undefined;
  try {
    if (palm && typeof palm.platformBack === 'function') {
      palm.platformBack();
      return true;
    }
    if (window.webOS?.platformBack) {
      window.webOS.platformBack();
      return true;
    }
  } catch {
    // Fall through: nothing to exit to
  }
  return false;
}

/** Messages from the content frame must come from the loopback proxy origin, nowhere else. */
export function isTrustedWebOSFrameOrigin(origin: string, proxyBaseUrl: string | null | undefined): boolean {
  if (!origin || !proxyBaseUrl) return false;
  try {
    return new URL(proxyBaseUrl).origin === origin;
  } catch {
    return false;
  }
}

export function registerWebOSBackHandler(onBack: () => void): () => void {
  const onKeyDown = (e: KeyboardEvent) => {
    const active = document.activeElement as HTMLElement | null;
    const inEditable = Boolean(
      active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT' ||
          active.isContentEditable)
    );
    if (
      e.key === 'GoBack' ||
      e.key === 'BrowserBack' ||
      e.key === 'Escape' ||
      e.keyCode === 461 ||
      (e.key === 'Backspace' && !inEditable)
    ) {
      e.preventDefault();
      onBack();
    }
  };
  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
}
