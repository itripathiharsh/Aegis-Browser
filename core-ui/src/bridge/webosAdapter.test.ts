import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildWebOSProxiedUrl,
  computeAutoTvScale,
  createInitialWebOSFallbackState,
  extractYouTubeVideoId,
  isTrustedWebOSFrameOrigin,
  isWebOSRuntime,
  registerWebOSBackHandler,
  requestLunaService,
  requestWebOSPlatformBack,
  resolveWebOSViewportMode,
  syncWebOSProxyShields,
} from './webosAdapter';
import { NIVROK_APP_VERSION, NIVROK_GITHUB_REPO } from '../config/updaterConfig';
import { parseSemver } from '../utils/semver';
import { StandalonePreviewBridge } from './nativeBridge';

describe('webosAdapter', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('detects LG webOS runtime via PalmSystem / PalmServiceBridge', () => {
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0' });
    expect(isWebOSRuntime()).toBe(false);

    vi.stubGlobal('window', { PalmSystem: {} });
    expect(isWebOSRuntime()).toBe(true);
  });

  it('builds /_nivrok/go proxied URLs preserving incognito, desktop flags, and optional tvScale', () => {
    const url = buildWebOSProxiedUrl(
      'http://127.0.0.1:41234',
      'https://example.org/watch?v=1',
      { id: 'tab-inc-7', incognito: true, desktopMode: true }
    );
    expect(url).toBe(
      'http://127.0.0.1:41234/_nivrok/go?url=https%3A%2F%2Fexample.org%2Fwatch%3Fv%3D1&tabId=tab-inc-7&incognito=1&desktop=1'
    );

    const mobileUrl = buildWebOSProxiedUrl(
      'http://127.0.0.1:41234',
      'https://m.youtube.com/',
      { id: 'tab-2', incognito: false, desktopMode: false }
    );
    expect(mobileUrl).toContain('&desktop=0');
    expect(mobileUrl).toContain('url=https%3A%2F%2Fm.youtube.com%2F');

    const scaledDesktopYt = buildWebOSProxiedUrl(
      'http://127.0.0.1:41234',
      'https://m.youtube.com/',
      { id: 'tab-3', incognito: false, desktopMode: true },
      1.2
    );
    expect(scaledDesktopYt).toContain('url=https%3A%2F%2Fwww.youtube.com%2F');
    expect(scaledDesktopYt).toContain('&desktop=1&scale=1.20');
  });

  it('computes responsive auto TV scale and clamps bounds cleanly', () => {
    expect(computeAutoTvScale(100, 1920)).toBe(1.2);
    expect(computeAutoTvScale(100, 1280)).toBe(1.1);
    expect(computeAutoTvScale(125, 1920)).toBe(1.5);
    expect(computeAutoTvScale(250, 1920)).toBe(1.8);
    expect(computeAutoTvScale(50, 800)).toBe(0.75);
  });

  it('extracts YouTube video IDs from various URL formats', () => {
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://m.youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://www.youtube.com/embed/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://en.wikipedia.org/wiki/YouTube')).toBeNull();
    expect(extractYouTubeVideoId('not-a-url')).toBeNull();
  });

  it('resolves youtube-embed via /_nivrok/yt-embed for YouTube video URLs', () => {
    const tab = { id: 'tab-1', incognito: false, desktopMode: false };
    const proxy = 'http://127.0.0.1:41234';

    const ytEmbed = resolveWebOSViewportMode(proxy, 'https://m.youtube.com/watch?v=dQw4w9WgXcQ', tab);
    expect(ytEmbed.kind).toBe('youtube-embed');
    if (ytEmbed.kind === 'youtube-embed') {
      expect(ytEmbed.src).toContain('/_nivrok/yt-embed?v=dQw4w9WgXcQ');
      expect(ytEmbed.videoId).toBe('dQw4w9WgXcQ');
    }
  });

  it('resolves proxy mode via /_nivrok/go for regular sites', () => {
    const tab = { id: 'tab-1', incognito: false, desktopMode: false };
    const proxy = 'http://127.0.0.1:41234';

    const regular = resolveWebOSViewportMode(proxy, 'https://en.wikipedia.org/', tab);
    expect(regular.kind).toBe('proxy');
    if (regular.kind === 'proxy') {
      expect(regular.src).toContain('/_nivrok/go?');
      expect(regular.src).toContain('url=https%3A%2F%2Fen.wikipedia.org%2F');
    }
  });

  it('forces proxy mode for YouTube when forceProxy is true', () => {
    const tab = { id: 'tab-1', incognito: false, desktopMode: false };
    const proxy = 'http://127.0.0.1:41234';

    const forced = resolveWebOSViewportMode(proxy, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', tab, true);
    expect(forced.kind).toBe('proxy');
  });

  it('resolves search engine URLs via /_nivrok/go proxy (no bypass)', () => {
    const tab = { id: 'tab-1', incognito: false, desktopMode: false };
    const proxy = 'http://127.0.0.1:41234';

    const brave = resolveWebOSViewportMode(proxy, 'https://search.brave.com/search?q=test', tab);
    expect(brave.kind).toBe('proxy');

    const ddg = resolveWebOSViewportMode(proxy, 'https://duckduckgo.com/?q=movies', tab);
    expect(ddg.kind).toBe('proxy');

    const google = resolveWebOSViewportMode(proxy, 'https://www.google.com/search?q=weather', tab);
    expect(google.kind).toBe('proxy');
  });

  it('registerWebOSBackHandler fires on keyCode 461, Escape, and Backspace outside inputs', () => {
    // Stub a minimal window with event listeners for test environment
    const listeners: Map<string, Set<(e: KeyboardEvent) => void>> = new Map();
    const fakeWindow = {
      addEventListener: (type: string, fn: (e: KeyboardEvent) => void) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(fn);
      },
      removeEventListener: (type: string, fn: (e: KeyboardEvent) => void) => {
        listeners.get(type)?.delete(fn);
      },
    };
    vi.stubGlobal('window', fakeWindow);
    vi.stubGlobal('document', { activeElement: null });

    const callbacks: string[] = [];
    const cleanup = registerWebOSBackHandler(() => callbacks.push('back'));

    function dispatch(init: KeyboardEventInit) {
      const ev = { ...init, preventDefault: () => {} } as unknown as KeyboardEvent;
      listeners.get('keydown')?.forEach((fn) => fn(ev));
    }

    // keyCode 461 (LG remote Back)
    dispatch({ keyCode: 461 } as KeyboardEventInit);
    expect(callbacks.length).toBe(1);

    callbacks.length = 0;
    dispatch({ key: 'Escape' });
    expect(callbacks.length).toBe(1);

    callbacks.length = 0;
    dispatch({ key: 'GoBack' });
    expect(callbacks.length).toBe(1);

    callbacks.length = 0;
    dispatch({ key: 'BrowserBack' });
    expect(callbacks.length).toBe(1);

    // Backspace outside editable — should fire
    callbacks.length = 0;
    dispatch({ key: 'Backspace' });
    expect(callbacks.length).toBe(1);

    cleanup();
    // After cleanup, dispatching should not fire callback
    callbacks.length = 0;
    dispatch({ key: 'Escape' });
    expect(callbacks.length).toBe(0);
  });

  it('calls Luna services cleanly through PalmServiceBridge fallback', async () => {
    const mockCall = vi.fn();
    class MockPalmServiceBridge {
      onservicecallback: ((raw: string) => void) | null = null;
      call(uri: string, params: string) {
        mockCall(uri, params);
        queueMicrotask(() => {
          this.onservicecallback?.(
            JSON.stringify({ returnValue: true, baseUrl: 'http://127.0.0.1:45555' })
          );
        });
      }
      cancel() {}
    }
    vi.stubGlobal('window', {
      PalmServiceBridge: MockPalmServiceBridge,
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
    });

    const res = await requestLunaService<{ returnValue: boolean; baseUrl: string }>(
      'luna://io.github.itripathiharsh.nivrok.service',
      'startProxy',
      {}
    );
    expect(mockCall).toHaveBeenCalledWith(
      'luna://io.github.itripathiharsh.nivrok.service/startProxy',
      '{}'
    );
    expect(res.baseUrl).toBe('http://127.0.0.1:45555');
  });

  it('notifyWebOSPageMeta preserves loaded/visually-ready state without regressing loading bar to 74%', () => {
    vi.stubGlobal('window', { PalmSystem: {}, setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout });
    const bridge = new StandalonePreviewBridge();
    const tabId = bridge.getState().activeTabId;
    bridge.notifyWebOSPageStage(tabId, 'starting', 'https://search.brave.com/search?q=test', 'Brave');
    bridge.notifyWebOSPageStage(tabId, 'visually-ready', 'https://search.brave.com/search?q=test', 'Brave Search');
    expect(bridge.getState().tabs[0].isLoading).toBe(false);
    expect(bridge.getState().tabs[0].progress).toBe(100);

    // Subsequent SPA pushState metadata update must NOT revert to dom-ready (74%)
    bridge.notifyWebOSPageMeta(tabId, 'https://search.brave.com/search?q=test&_rr=1', 'test - Brave Search');
    const afterVis = bridge.getState().tabs[0];
    expect(afterVis.isLoading).toBe(false);
    expect(afterVis.progress).toBe(100);
    expect(afterVis.loadPhase).toBe('visually-ready');
    expect(afterVis.title).toBe('test - Brave Search');

    bridge.notifyWebOSPageStage(tabId, 'loaded', 'https://search.brave.com/search?q=test&_rr=1', 'test - Brave Search');
    bridge.notifyWebOSPageMeta(tabId, 'https://search.brave.com/search?q=updated', 'updated - Brave Search');
    const afterLoaded = bridge.getState().tabs[0];
    expect(afterLoaded.isLoading).toBe(false);
    expect(afterLoaded.progress).toBe(100);
    expect(afterLoaded.loadPhase).toBe('loaded');
    expect(afterLoaded.url).toBe('https://search.brave.com/search?q=updated');
  });
});

describe('webosAdapter TV hardening', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('only trusts postMessage from the loopback proxy origin', () => {
    expect(isTrustedWebOSFrameOrigin('http://127.0.0.1:45555', 'http://127.0.0.1:45555')).toBe(true);
    expect(isTrustedWebOSFrameOrigin('http://127.0.0.1:1', 'http://127.0.0.1:45555')).toBe(false);
    expect(isTrustedWebOSFrameOrigin('https://evil.example', 'http://127.0.0.1:45555')).toBe(false);
    expect(isTrustedWebOSFrameOrigin('http://127.0.0.1:45555', null)).toBe(false);
  });

  it('hands Back on the start page to webOS via PalmSystem.platformBack', () => {
    const platformBack = vi.fn();
    vi.stubGlobal('window', { PalmSystem: { platformBack } });
    expect(requestWebOSPlatformBack()).toBe(true);
    expect(platformBack).toHaveBeenCalledTimes(1);
    vi.stubGlobal('window', {});
    expect(requestWebOSPlatformBack()).toBe(false);
  });

  it('sends the per-launch control token when syncing shields over HTTP', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('window', {});
    const shields = { enabled: true, blockAdsAndTrackers: true, blockPopups: true, cosmeticFiltering: true, disabledHosts: [] };
    await syncWebOSProxyShields(shields, 'http://127.0.0.1:45555', 'tok123');
    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:45555/shields',
      expect.objectContaining({ headers: expect.objectContaining({ 'X-Nivrok-Token': 'tok123' }) })
    );
  });

  it('derives webOS fallback appUpdate metadata from NIVROK_APP_VERSION and NIVROK_GITHUB_REPO', () => {
    const fallback = createInitialWebOSFallbackState();
    const parsed = parseSemver(NIVROK_APP_VERSION);
    expect(parsed).not.toBeNull();
    const expectedCode = parsed!.major * 1000000 + parsed!.minor * 1000 + parsed!.patch;
    expect(fallback.appUpdate.installedVersion).toBe(NIVROK_APP_VERSION);
    expect(fallback.appUpdate.githubRepo).toBe(NIVROK_GITHUB_REPO);
    expect(fallback.appUpdate.installedVersionCode).toBe(expectedCode);
  });
});
