import { afterEach, describe, expect, it, vi } from 'vitest';
import { PRIVACY_POLICY_VERSION } from '../legal/legalContent';
import { DEFAULT_SETTINGS, StandalonePreviewBridge } from './nativeBridge';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('LG webOS privacy & compliance defaults and controls', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defaults all optional processing and DNS fallback switches to false until user opt-in', () => {
    expect(DEFAULT_SETTINGS.privacyPolicyAcknowledgedVersion).toBeNull();
    expect(DEFAULT_SETTINGS.saveHistory).toBe(false);
    expect(DEFAULT_SETTINGS.showRecommendations).toBe(false);
    expect(DEFAULT_SETTINGS.autoSyncFilters).toBe(false);
    expect(DEFAULT_SETTINGS.autoCheckUpdates).toBe(false);
    expect(DEFAULT_SETTINGS.allowPublicDnsFallback).toBe(false);
  });

  it('blocks history and shortcut recording until current policy version is acknowledged AND opted in', () => {
    const storage = createMemoryStorage();
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('window', {
      localStorage: storage,
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
    });

    const bridge = new StandalonePreviewBridge();
    const tabId = bridge.getState().activeTabId;

    // 1. Before acknowledging current privacy policy (even if saveHistory was flipped on): zero history/recs
    bridge.updateSettings({
      ...(bridge.getState().settings ?? DEFAULT_SETTINGS),
      saveHistory: true,
      showRecommendations: true,
      privacyPolicyAcknowledgedVersion: null,
    });
    bridge.navigate(tabId, 'https://example.com/before-consent', 'duckduckgo');
    expect(bridge.getHistory()).toHaveLength(0);
    expect(bridge.getState().recommendations ?? []).toHaveLength(0);

    // 2. Old policy version is treated as unaccepted on material policy updates while keeping bookmarks
    bridge.addBookmark('Saved Doc', 'https://example.com/doc', 'Tools');
    bridge.updateSettings({
      ...(bridge.getState().settings ?? DEFAULT_SETTINGS),
      privacyPolicyAcknowledgedVersion: '2025-01-01-obsolete',
    });
    bridge.navigate(tabId, 'https://example.com/stale-consent', 'duckduckgo');
    expect(bridge.getHistory()).toHaveLength(0);
    expect(bridge.getBookmarks().some((b) => b.url === 'https://example.com/doc')).toBe(true);

    // 3. Acknowledging current policy WITHOUT enabling optional toggles still records nothing
    bridge.updateSettings({
      ...(bridge.getState().settings ?? DEFAULT_SETTINGS),
      privacyPolicyAcknowledgedVersion: PRIVACY_POLICY_VERSION,
      saveHistory: false,
      showRecommendations: false,
    });
    bridge.navigate(tabId, 'https://example.com/ack-only', 'duckduckgo');
    expect(bridge.getHistory()).toHaveLength(0);
    expect(bridge.getState().recommendations ?? []).toHaveLength(0);

    // 4. Enabling opt-in toggles with current policy version records local history & recommendations
    bridge.updateSettings({
      ...(bridge.getState().settings ?? DEFAULT_SETTINGS),
      privacyPolicyAcknowledgedVersion: PRIVACY_POLICY_VERSION,
      saveHistory: true,
      showRecommendations: true,
    });
    bridge.navigate(tabId, 'https://example.com/opted-in', 'duckduckgo');
    expect(bridge.getHistory().some((h) => h.url === 'https://example.com/opted-in')).toBe(true);
    expect((bridge.getState().recommendations ?? []).some((r) => r.host === 'example.com')).toBe(true);
  });

  it('clearLocalBrowsingData wipes history, tabs, and proxy data while keeping bookmarks; clearAllBookmarks stays empty across restarts', async () => {
    const storage = createMemoryStorage();
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ ok: true, cleared: true }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('window', {
      localStorage: storage,
      PalmSystem: {},
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
    });

    const bridge = new StandalonePreviewBridge();
    bridge.updateSettings({
      ...(bridge.getState().settings ?? DEFAULT_SETTINGS),
      privacyPolicyAcknowledgedVersion: PRIVACY_POLICY_VERSION,
      saveHistory: true,
      showRecommendations: true,
    });
    bridge.addBookmark('Custom Site', 'https://nivrok.pages.dev/', 'Saved');
    bridge.navigate(bridge.getState().activeTabId, 'https://example.org/watch', 'duckduckgo');
    expect(bridge.getHistory().length).toBeGreaterThan(0);

    const clearDetail = await bridge.clearLocalBrowsingData();
    expect(clearDetail).toContain('TV Chromium disk cache');
    expect(bridge.getHistory()).toHaveLength(0);
    expect(bridge.getState().recommendations ?? []).toHaveLength(0);
    expect(bridge.getState().tabs).toHaveLength(1);
    expect(bridge.getState().tabs[0].url).toBe('nivrok://home');
    expect(bridge.getBookmarks().some((b) => b.url === 'https://nivrok.pages.dev/')).toBe(true);

    // Explicit Clear All Bookmarks must remain empty even on next bridge instantiation
    bridge.clearAllBookmarks();
    expect(bridge.getBookmarks()).toHaveLength(0);

    const relaunchedBridge = new StandalonePreviewBridge();
    expect(relaunchedBridge.getBookmarks()).toHaveLength(0);
  });
});
