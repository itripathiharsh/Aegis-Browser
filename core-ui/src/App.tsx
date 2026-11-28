import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { extractHost, isHostShieldsEnabled } from './adblock/filterEngine';
import type {
  BookmarkItem,
  BrowserSettings,
  BrowserState,
  DownloadRecord,
  FilterSyncResult,
  HistoryEntry,
  LoadPhase,
  SearchEngineId,
} from './adblock/types';
import { DEFAULT_SETTINGS, getBrowserBridge } from './bridge/nativeBridge';
import {
  computeAutoTvScale,
  isTrustedWebOSFrameOrigin,
  requestWebOSPlatformBack,
  resolveWebOSViewportMode,
} from './bridge/webosAdapter';
import { BookmarksDrawer } from './components/BookmarksDrawer';
import { DownloadsDrawer } from './components/DownloadsDrawer';
import {
  FirstLaunchConsentModal,
  type OptionalConsentChoices,
} from './components/FirstLaunchConsentModal';
import { HistoryDrawer } from './components/HistoryDrawer';
import { LegalDocumentModal } from './components/LegalDocumentModal';
import { HomeStartPage } from './components/HomeStartPage';
import { LinkContextMenuSheet } from './components/LinkContextMenuSheet';
import { SettingsDrawer } from './components/SettingsDrawer';
import { ShieldsPanel } from './components/ShieldsPanel';
import { TabsDrawer } from './components/TabsDrawer';
import { TopBar, type DrawerKind } from './components/TopBar';
import { UpdateModal } from './components/UpdateModal';
import { useDpadNavigation } from './hooks/useDpadNavigation';
import {
  ONLINE_PRIVACY_POLICY_URL,
  PRIVACY_CONTACT_EMAIL,
  PRIVACY_POLICY_VERSION,
  type LegalDocId,
} from './legal/legalContent';

const LEGACY_BOOKMARKS_KEY = 'aegis_bookmarks_v2';
const ENGINE_STORAGE_KEY = 'nivrok_search_engine_v1';
const THEME_STORAGE_KEY = 'nivrok_theme_v1';

function loadFallbackSearchEngine(): SearchEngineId {
  try {
    const raw = localStorage.getItem(ENGINE_STORAGE_KEY) as SearchEngineId | null;
    return raw ?? 'duckduckgo';
  } catch {
    return 'duckduckgo';
  }
}

export const App: React.FC = () => {
  const bridge = useMemo(() => getBrowserBridge(), []);
  const [state, setState] = useState<BrowserState>(() => bridge.getState());
  const [localEngine, setLocalEngine] = useState<SearchEngineId>(
    () => bridge.getState().searchEngine ?? loadFallbackSearchEngine()
  );
  const [activeDrawer, setActiveDrawer] = useState<DrawerKind | null>(null);
  const [legalModalDoc, setLegalModalDoc] = useState<LegalDocId | null>(null);
  const [forceConsentOpen, setForceConsentOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [findBarOpen, setFindBarOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [omniboxSuggestionsOpen, setOmniboxSuggestionsOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<FilterSyncResult | null>(null);
  const [historyEntries, setHistoryEntries] = useState<HistoryEntry[]>(() =>
    bridge.getHistory()
  );
  const [downloadRecords, setDownloadRecords] = useState<DownloadRecord[]>(() =>
    bridge.getDownloads()
  );

  const barRef = useRef<HTMLDivElement>(null);
  const omniboxInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, 2000);
  }, []);

  // One-time migration from legacy localStorage bookmarks into native BrowserDataStore
  useEffect(() => {
    try {
      const raw = localStorage.getItem(LEGACY_BOOKMARKS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as BookmarkItem[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          const filtered = parsed.filter((b) => !b.url?.startsWith('aegis://player'));
          if (filtered.length > 0) {
            bridge.importLegacyBookmarks(filtered);
          }
        }
        localStorage.removeItem(LEGACY_BOOKMARKS_KEY);
      }
    } catch {
      // Ignore malformed legacy storage
    }
  }, [bridge]);

  const bookmarks = state.bookmarks ?? [];

  const settings: BrowserSettings = useMemo(
    () => ({
      ...DEFAULT_SETTINGS,
      ...(state.settings ?? {}),
      searchEngine: state.settings?.searchEngine ?? state.searchEngine ?? localEngine,
    }),
    [localEngine, state.searchEngine, state.settings]
  );
  const searchEngine: SearchEngineId = settings.searchEngine;

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.dataset.platform = state.platform;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, settings.theme);
    } catch {
      // Ignore storage quota issues
    }
  }, [settings.theme, state.platform]);

  useEffect(() => {
    const unsubState = bridge.subscribe((next) => {
      setState(next);
      if (next.searchEngine) {
        setLocalEngine(next.searchEngine);
      }
    });
    const unsubSync = bridge.onSyncResult((res) => {
      setIsSyncing(false);
      setSyncStatus(res);
    });
    return () => {
      unsubState();
      unsubSync();
    };
  }, [bridge]);

  useEffect(() => {
    const prevVer = state.diagnostics?.updatedFromVersion;
    if (prevVer) {
      showToast(`Updated cleanly to v${state.appUpdate.installedVersion}`);
      bridge.acknowledgeUpdateToast();
    }
  }, [
    bridge,
    showToast,
    state.appUpdate.installedVersion,
    state.diagnostics?.updatedFromVersion,
  ]);

  useEffect(() => {
    const reported = new Set<string>();
    const onError = (ev: ErrorEvent) => {
      const msg = ev.message || 'Unhandled UI error';
      if (reported.has(msg)) return;
      reported.add(msg);
      bridge.reportUiError('CoreUI', msg);
    };
    const onRejection = (ev: PromiseRejectionEvent) => {
      const msg =
        ev.reason instanceof Error
          ? ev.reason.message
          : String(ev.reason ?? 'Unhandled rejection');
      if (reported.has(msg)) return;
      reported.add(msg);
      bridge.reportUiError('CoreUI-Promise', msg);
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, [bridge]);

  const activeTab =
    state.tabs.find((t) => t.id === state.activeTabId) ?? state.tabs[0];
  const [forceProxyTabs, setForceProxyTabs] = useState<Record<string, boolean>>({});
  const [videoActiveByTab, setVideoActiveByTab] = useState<Record<string, boolean>>({});
  const [isVideoFullscreen, setIsVideoFullscreen] = useState(false);
  const webosIframeRef = useRef<HTMLIFrameElement>(null);

  const isInternalPage =
    activeTab.url.startsWith('nivrok://') || activeTab.url.startsWith('aegis://');
  const needsPrivacyDisclosure =
    forceConsentOpen || settings.privacyPolicyAcknowledgedVersion !== PRIVACY_POLICY_VERSION;
  const hasActiveVideo =
    state.platform === 'webos' && !isInternalPage && Boolean(videoActiveByTab[activeTab.id]);

  const setVideoFullscreenMode = useCallback(
    (enabled: boolean) => {
      setIsVideoFullscreen(enabled);
      if (enabled) {
        setMenuOpen(false);
        setActiveDrawer(null);
        setOmniboxSuggestionsOpen(false);
        showToast('Full screen mode · Press Back to exit');
      }
      try {
        webosIframeRef.current?.contentWindow?.postMessage(
          { type: 'nivrok:video-fullscreen', enabled },
          '*'
        );
      } catch {
        // Ignore cross-origin postMessage errors
      }
    },
    [showToast]
  );

  useEffect(() => {
    setIsVideoFullscreen(false);
  }, [activeTab.id, activeTab.url, activeTab.navNonce]);

  useEffect(() => {
    if (isInternalPage) {
      setVideoActiveByTab((prev) =>
        prev[activeTab.id] ? { ...prev, [activeTab.id]: false } : prev
      );
    }
  }, [activeTab.id, isInternalPage]);

  useEffect(() => {
    if (state.platform !== 'webos') return;
    bridge.setWebOSContentFocusHandler?.(() => {
      webosIframeRef.current?.focus();
      try {
        webosIframeRef.current?.contentWindow?.postMessage(
          { type: 'nivrok:focus-content' },
          '*'
        );
      } catch {
        // Ignore cross-origin focus handoff failures
      }
    });
    return () => bridge.setWebOSContentFocusHandler?.(null);
  }, [bridge, state.platform]);

  useEffect(() => {
    if (state.platform !== 'webos') return;
    const onMessage = (ev: MessageEvent) => {
      // Only the loopback proxy frame may drive navigation, Back or focus.
      if (!isTrustedWebOSFrameOrigin(ev.origin, state.webosProxyUrl)) return;
      const data = ev.data as {
        type?: string;
        tabId?: string;
        stage?: LoadPhase;
        url?: string;
        title?: string;
        errorDetail?: string;
        pageUrl?: string;
        category?: 'ads' | 'trackers' | 'popups' | 'cosmetic';
      } | null;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'nivrok:page-meta' && data.url) {
        bridge.notifyWebOSPageMeta?.(data.tabId || activeTab.id, data.url, data.title);
      } else if (data.type === 'nivrok:page-stage' && data.stage) {
        bridge.notifyWebOSPageStage?.(
          data.tabId || activeTab.id,
          data.stage,
          data.url,
          data.title,
          data.errorDetail
        );
      } else if (data.type === 'nivrok:focus-topbar') {
        const firstBtn = barRef.current?.querySelector<HTMLElement>(
          'button:not([disabled]), .omnibox-input'
        );
        if (firstBtn) {
          firstBtn.focus();
          firstBtn.setAttribute('data-dpad-focused', 'true');
        } else {
          omniboxInputRef.current?.focus();
        }
      } else if (data.type === 'nivrok:open-url' && data.url) {
        setForceProxyTabs((prev) => ({ ...prev, [activeTab.id]: false }));
        bridge.navigate(activeTab.id, data.url, searchEngine);
      } else if (data.type === 'nivrok:force-proxy-url' && data.url) {
        setForceProxyTabs((prev) => ({ ...prev, [activeTab.id]: true }));
        bridge.navigate(activeTab.id, data.url, searchEngine);
      } else if (data.type === 'nivrok:back') {
        handleBackKey();
      } else if (data.type === 'nivrok:video-state') {
        const vidTab = data.tabId || activeTab.id;
        const active = Boolean((data as { active?: boolean }).active);
        setVideoActiveByTab((prev) =>
          Boolean(prev[vidTab]) === active ? prev : { ...prev, [vidTab]: active }
        );
      } else if (data.type === 'nivrok:blocked' && data.url) {
        bridge.recordWebOSBlocked?.(
          data.url,
          data.pageUrl || activeTab.url,
          data.category ?? 'popups'
        );
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  });

  const overlayExpanded =
    needsPrivacyDisclosure ||
    legalModalDoc !== null ||
    activeDrawer !== null ||
    menuOpen ||
    omniboxSuggestionsOpen ||
    Boolean(state.pendingContextMenu) ||
    isInternalPage ||
    state.appUpdate.popupVisible;

  useEffect(() => {
    const reportSize = () => {
      const barEl = barRef.current;
      const cssHeight = barEl ? barEl.getBoundingClientRect().height : 52;
      const roundedHeight = Math.ceil(cssHeight);
      document.documentElement.style.setProperty('--browser-chrome-height', `${roundedHeight}px`);
      const physicalPx = Math.ceil(cssHeight * (window.devicePixelRatio || 1));
      bridge.setOverlayExpanded(overlayExpanded, physicalPx);
    };
    reportSize();
    const ro =
      typeof ResizeObserver !== 'undefined' && barRef.current
        ? new ResizeObserver(reportSize)
        : null;
    if (ro && barRef.current) ro.observe(barRef.current);
    return () => ro?.disconnect();
  }, [
    bridge,
    overlayExpanded,
    activeTab.isLoading,
    activeTab.groupId,
    state.tabs.length,
    findBarOpen,
    state.pendingPermission,
    state.diagnostics?.hasUnacknowledgedCrash,
  ]);

  useEffect(() => {
    if (isInternalPage && findBarOpen) {
      setFindBarOpen(false);
    }
  }, [findBarOpen, isInternalPage]);

  useEffect(() => {
    window.__NIVROK_CLOSE_OVERLAY__ = () => {
      setMenuOpen(false);
      setActiveDrawer(null);
      setOmniboxSuggestionsOpen(false);
      bridge.dismissContextMenu();
      omniboxInputRef.current?.blur();
    };
    window.__NIVROK_FOCUS_OMNIBOX__ = () => {
      omniboxInputRef.current?.focus();
      omniboxInputRef.current?.select();
    };
    // The remote's Back key (keyCode 461 / GoBack / Escape) is handled once, by
    // useDpadNavigation -> handleBackKey. A second window keydown handler here used to run
    // on the same key press and navigate back two pages at a time on the TV.
  }, [bridge]);

  const handleBackKey = useCallback(() => {
    if (legalModalDoc !== null) {
      setLegalModalDoc(null);
    } else if (needsPrivacyDisclosure) {
      if (forceConsentOpen) {
        setForceConsentOpen(false);
      } else if (state.platform === 'webos') {
        requestWebOSPlatformBack();
      }
    } else if (isVideoFullscreen) {
      setVideoFullscreenMode(false);
    } else if (state.appUpdate.popupVisible) {
      bridge.dismissUpdateModal();
    } else if (state.pendingContextMenu) {
      bridge.dismissContextMenu();
    } else if (menuOpen) {
      setMenuOpen(false);
    } else if (activeDrawer !== null) {
      setActiveDrawer(null);
    } else if (findBarOpen) {
      setFindBarOpen(false);
      bridge.clearFindInPage(activeTab.id);
    } else if (omniboxSuggestionsOpen) {
      omniboxInputRef.current?.blur();
    } else if (!isInternalPage) {
      bridge.goBack(activeTab.id);
    } else if (state.platform === 'webos') {
      // Nothing left to close or go back to: return control to the TV (launcher / previous app),
      // as LG expects when an app sets disableBackHistoryAPI.
      requestWebOSPlatformBack();
    }
  }, [
    activeDrawer,
    activeTab.id,
    bridge,
    findBarOpen,
    forceConsentOpen,
    isInternalPage,
    isVideoFullscreen,
    legalModalDoc,
    menuOpen,
    needsPrivacyDisclosure,
    omniboxSuggestionsOpen,
    setVideoFullscreenMode,
    state.appUpdate.popupVisible,
    state.pendingContextMenu,
    state.platform,
  ]);

  useDpadNavigation({
    onBack: handleBackKey,
    onExitDownToWebContent: !isInternalPage ? () => bridge.focusContent() : undefined,
    onForwardKeyToWebContent:
      !isInternalPage && state.platform === 'webos'
        ? (key, keyCode) => {
            const win = webosIframeRef.current?.contentWindow;
            if (!win) return false;
            try {
              win.postMessage({ type: 'nivrok:dpad-key', key, keyCode }, '*');
              return true;
            } catch {
              return false;
            }
          }
        : undefined,
  });

  // Sync History & Downloads so omnibox autocomplete and drawers stay fresh
  useEffect(() => {
    setHistoryEntries(bridge.getHistory());
    if (activeDrawer === 'downloads') {
      setDownloadRecords(bridge.getDownloads());
    }
  }, [
    activeDrawer,
    bridge,
    state.downloadsSummary?.activeCount,
    state.downloadsSummary?.totalCount,
    activeTab.url,
    activeTab.isLoading,
  ]);

  const handleUpdateSettings = (next: BrowserSettings) => {
    setLocalEngine(next.searchEngine);
    try {
      localStorage.setItem(ENGINE_STORAGE_KEY, next.searchEngine);
      localStorage.setItem(THEME_STORAGE_KEY, next.theme);
    } catch {
      // Ignore
    }
    bridge.updateSettings(next);
  };

  const effectiveTvScale = useMemo(
    () =>
      state.platform === 'webos'
        ? computeAutoTvScale(settings.textZoom)
        : (settings.textZoom || 100) / 100,
    [settings.textZoom, state.platform]
  );

  useEffect(() => {
    if (state.platform !== 'webos' || isInternalPage) return;
    try {
      webosIframeRef.current?.contentWindow?.postMessage(
        { type: 'nivrok:set-tv-scale', scale: effectiveTvScale },
        '*'
      );
    } catch {
      // Ignore cross-origin embed zoom notifications
    }
  }, [effectiveTvScale, isInternalPage, state.platform]);

  const handleChangeEngine = (engine: SearchEngineId) => {
    handleUpdateSettings({ ...settings, searchEngine: engine });
  };

  const currentHost = extractHost(activeTab.url);
  const shieldsEnabledForSite = isHostShieldsEnabled(state.shields, currentHost);
  const existingBookmark = bookmarks.find((b) => b.url === activeTab.url);
  const isBookmarked = Boolean(existingBookmark);

  const handleToggleCurrentBookmark = () => {
    if (isInternalPage) return;
    if (existingBookmark) {
      bridge.removeBookmark(existingBookmark.id);
      showToast('Bookmark removed');
    } else {
      bridge.addBookmark(activeTab.title || currentHost || activeTab.url, activeTab.url);
      showToast('Saved to bookmarks');
    }
  };

  return (
    <div
      className="nivrok-shell"
      data-platform={state.platform}
      data-bar-only={!overlayExpanded ? 'true' : 'false'}
      data-video-fullscreen={isVideoFullscreen ? 'true' : 'false'}
    >
      <TopBar
        activeTab={activeTab}
        allTabs={state.tabs}
        totalBlocked={state.telemetry.totalBlocked}
        downloadsActiveCount={state.downloadsSummary?.activeCount ?? 0}
        shieldsEnabledForSite={shieldsEnabledForSite}
        isBookmarked={isBookmarked}
        searchEngine={searchEngine}
        historyEntries={historyEntries}
        bookmarks={bookmarks}
        activeDrawer={activeDrawer}
        menuOpen={menuOpen}
        findBarOpen={findBarOpen}
        findState={state.findState ?? null}
        pendingPermission={state.pendingPermission ?? null}
        omniboxInputRef={omniboxInputRef}
        barRef={barRef}
        onToggleMenu={setMenuOpen}
        onSuggestionsVisibleChange={setOmniboxSuggestionsOpen}
        onNavigate={(raw) => {
          setForceProxyTabs((prev) => ({ ...prev, [activeTab.id]: false }));
          bridge.navigate(activeTab.id, raw, searchEngine);
        }}
        onBack={() => bridge.goBack(activeTab.id)}
        onForward={() => bridge.goForward(activeTab.id)}
        onReloadOrStop={() =>
          activeTab.isLoading
            ? bridge.stopLoading(activeTab.id)
            : bridge.reload(activeTab.id)
        }
        onGoHome={() => bridge.navigate(activeTab.id, 'nivrok://home', searchEngine)}
        onToggleBookmark={handleToggleCurrentBookmark}
        onToggleDesktopMode={() =>
          bridge.setDesktopMode(activeTab.id, !activeTab.desktopMode)
        }
        onToggleReaderMode={() => bridge.toggleReaderMode(activeTab.id)}
        onNewTab={() => bridge.createTab('nivrok://home')}
        onNewIncognitoTab={() => bridge.createIncognitoTab('nivrok://home')}
        onSwitchTab={(id) => bridge.switchTab(id)}
        onCloseTab={(id) => bridge.closeTab(id)}
        onAddTabToGroup={(sourceId) => bridge.openInTabGroup(sourceId, 'nivrok://home', true)}
        onCopyCurrentUrl={() => {
          bridge.copyText(activeTab.url);
          showToast('Link copied');
        }}
        onShareCurrentUrl={() => bridge.shareUrl(activeTab.url, activeTab.title)}
        onOpenFindBar={() => setFindBarOpen(true)}
        onCloseFindBar={() => {
          setFindBarOpen(false);
          bridge.clearFindInPage(activeTab.id);
        }}
        onFindQueryChange={(q) => bridge.findInPage(activeTab.id, q)}
        onFindNext={(forward) => bridge.findNextMatch(activeTab.id, forward)}
        onRespondPermission={(id, allow) => bridge.respondPermissionPrompt(id, allow)}
        textZoom={settings.textZoom}
        onAdjustZoom={(nextZoom) =>
          handleUpdateSettings({ ...settings, textZoom: nextZoom })
        }
        hasUnacknowledgedCrash={Boolean(state.diagnostics?.hasUnacknowledgedCrash)}
        onInspectCrashReport={() => {
          bridge.dismissCrashAlert();
          setActiveDrawer('settings');
        }}
        onDismissCrashAlert={() => bridge.dismissCrashAlert()}
        hasActiveVideo={hasActiveVideo}
        isVideoFullscreen={isVideoFullscreen}
        onToggleVideoFullscreen={() => setVideoFullscreenMode(!isVideoFullscreen)}
        platform={state.platform}
        onOpenDrawer={(d) => setActiveDrawer((cur) => (cur === d ? null : d))}
      />

      {isInternalPage && (
        <HomeStartPage
          state={state}
          bookmarks={bookmarks}
          historyEntries={historyEntries}
          searchEngine={searchEngine}
          incognito={Boolean(activeTab.incognito)}
          onChangeEngine={handleChangeEngine}
          onOpenUrl={(url) => {
            setForceProxyTabs((prev) => ({ ...prev, [activeTab.id]: false }));
            bridge.navigate(activeTab.id, url, searchEngine);
          }}
          onAddFavorite={(title, url) => bridge.addBookmark(title, url)}
          onRemoveFavorite={(id) => bridge.removeBookmark(id)}
          onDismissRecommendation={(host) => bridge.dismissRecommendation(host)}
          onOpenIncognitoTab={() => bridge.createIncognitoTab('nivrok://home')}
          onOpenShields={() => setActiveDrawer('shields')}
          onOpenBookmarks={() => setActiveDrawer('bookmarks')}
          onOpenHistory={() => setActiveDrawer('history')}
          onOpenDownloads={() => setActiveDrawer('downloads')}
          onOpenSettings={() => setActiveDrawer('settings')}
        />
      )}

      {!isInternalPage && !bridge.isNativeAndroid && state.platform === 'webos' && (
        <main className="webos-stage" id="main">
          {(() => {
            const targetUrl = activeTab.commitUrl ?? activeTab.url;
            const frameKey = `${activeTab.id}:${activeTab.navNonce ?? 0}:${targetUrl}`;

            if (state.webosProxyUrl && !state.webosProxyError) {
              const mode = resolveWebOSViewportMode(
                state.webosProxyUrl,
                targetUrl,
                activeTab,
                forceProxyTabs[activeTab.id] ?? false,
                effectiveTvScale
              );
              const frameScaleStyle =
                mode.kind === 'proxy' && Math.abs(effectiveTvScale - 1) >= 0.01
                  ? ({
                      width: `${(100 / effectiveTvScale).toFixed(4)}%`,
                      height: `${(100 / effectiveTvScale).toFixed(4)}%`,
                      flex: '0 0 auto',
                      transform: `scale(${effectiveTvScale})`,
                      transformOrigin: '0 0',
                    } as React.CSSProperties)
                  : undefined;
              return (
                <div className="webos-embed-wrap">
                  <iframe
                    ref={webosIframeRef}
                    key={`${frameKey}:${mode.kind}`}
                    className="webos-viewport-frame"
                    title={activeTab.title}
                    src={mode.src}
                    style={frameScaleStyle}
                    sandbox="allow-forms allow-modals allow-orientation-lock allow-pointer-lock allow-presentation allow-same-origin allow-scripts"
                    allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                    onLoad={() => {
                      if (activeTab.loadPhase !== 'error') {
                        bridge.notifyWebOSPageStage?.(activeTab.id, 'loaded');
                      }
                    }}
                  />
                  {activeTab.loadPhase === 'stalled' && (
                    <div className="webos-stalled-banner" role="status" aria-live="polite">
                      <span className="webos-stalled-text">
                        {activeTab.loadError || 'Page is taking longer than expected.'}
                      </span>
                      <div className="webos-stalled-actions">
                        <button
                          type="button"
                          className="primary-btn"
                          onClick={() => bridge.reload(activeTab.id)}
                        >
                          Retry
                        </button>
                        <button
                          type="button"
                          className="secondary-btn"
                          onClick={() => bridge.goBack(activeTab.id)}
                        >
                          Back
                        </button>
                        <button
                          type="button"
                          className="secondary-btn"
                          onClick={() => bridge.navigate(activeTab.id, 'nivrok://home', searchEngine)}
                        >
                          Home
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            }

            return (
              <div className="preview-card webos-proxy-card">
                <h1 className="section-title">
                  {state.webosProxyError
                    ? 'Nivrok Shield Proxy Unavailable'
                    : 'Starting Nivrok TV Shield Engine…'}
                </h1>
                <p className="row-meta">{activeTab.url}</p>
                <p className="stat-label">
                  {state.webosProxyError
                    ? `Loopback proxy error: ${state.webosProxyError}. Tap Retry Shield Proxy to reconnect.`
                    : 'Initializing the bundled webOS loopback filter proxy with 52,000+ ad, tracker, and popup rules.'}
                </p>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="primary-btn"
                    onClick={() => bridge.retryWebOSProxy?.()}
                  >
                    Retry Shield Proxy
                  </button>
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => bridge.navigate(activeTab.id, 'nivrok://home')}
                  >
                    Home
                  </button>
                </div>
              </div>
            );
          })()}
        </main>
      )}

      {!isInternalPage && !bridge.isNativeAndroid && state.platform !== 'webos' && (
        <main className="main-stage" id="main">
          <div className="preview-card">
            <h1 className="section-title">
              Web Viewport — {activeTab.title}
            </h1>
            <p className="row-meta">{activeTab.url}</p>
            <p className="stat-label">
              Renders inside the hardware-accelerated Android WebView or LG webOS Shield Proxy with{' '}
              {(
                state.filterStats.domainRuleCount +
                state.filterStats.patternRuleCount
              ).toLocaleString()}{' '}
              active ad-block rules.
            </p>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="primary-btn"
                onClick={() => setActiveDrawer('shields')}
              >
                Shields ({state.telemetry.totalBlocked} blocked)
              </button>
              <button
                type="button"
                className="secondary-btn"
                onClick={() => bridge.navigate(activeTab.id, 'nivrok://home')}
              >
                Home
              </button>
            </div>
          </div>
        </main>
      )}

      {activeDrawer === 'tabs' && (
        <TabsDrawer
          tabs={state.tabs}
          activeTabId={state.activeTabId}
          canReopenClosedTab={Boolean(state.canReopenClosedTab)}
          onSelectTab={(id) => bridge.switchTab(id)}
          onCloseTab={(id) => bridge.closeTab(id)}
          onNewTab={() => {
            bridge.createTab('nivrok://home');
            setActiveDrawer(null);
          }}
          onNewIncognitoTab={() => {
            bridge.createIncognitoTab('nivrok://home');
            setActiveDrawer(null);
          }}
          onReopenClosedTab={() => bridge.reopenClosedTab()}
          onAddTabToGroup={(sourceId) => bridge.openInTabGroup(sourceId, 'nivrok://home', true)}
          onUngroupTab={(tabId) => bridge.ungroupTab(tabId)}
          onCloseGroup={(groupId) => bridge.closeTabGroup(groupId)}
          onToggleDesktopMode={(tab) =>
            bridge.setDesktopMode(tab.id, !tab.desktopMode)
          }
          onClose={() => setActiveDrawer(null)}
        />
      )}

      {activeDrawer === 'bookmarks' && (
        <BookmarksDrawer
          bookmarks={bookmarks}
          currentUrl={activeTab.url}
          currentTitle={activeTab.title}
          searchEngine={searchEngine}
          onOpenBookmark={(url) => bridge.navigate(activeTab.id, url, searchEngine)}
          onAddBookmark={(title, url) => bridge.addBookmark(title, url)}
          onRemoveBookmark={(id) => bridge.removeBookmark(id)}
          onClose={() => setActiveDrawer(null)}
        />
      )}

      {activeDrawer === 'history' && (
        <HistoryDrawer
          entries={historyEntries}
          saveHistoryEnabled={settings.saveHistory}
          onNavigate={(url) => bridge.navigate(activeTab.id, url, searchEngine)}
          onDeleteItem={(id) => {
            bridge.deleteHistoryItem(id);
            setHistoryEntries(bridge.getHistory());
          }}
          onClearAll={() => {
            bridge.clearHistory();
            setHistoryEntries([]);
          }}
          onClose={() => setActiveDrawer(null)}
        />
      )}

      {activeDrawer === 'downloads' && (
        <DownloadsDrawer
          platform={state.platform}
          records={downloadRecords}
          onOpenFile={(id) => bridge.openDownloadedFile(id)}
          onOpenSystemDownloads={() => bridge.openSystemDownloads()}
          onRemoveRecord={(id) => {
            bridge.removeDownload(id);
            setDownloadRecords(bridge.getDownloads());
          }}
          onClearCompleted={() => {
            bridge.clearCompletedDownloads();
            setDownloadRecords(bridge.getDownloads());
          }}
          onClose={() => setActiveDrawer(null)}
        />
      )}

      {activeDrawer === 'settings' && (
        <SettingsDrawer
          platform={state.platform}
          settings={settings}
          appVersion={state.appUpdate.installedVersion}
          githubRepo={state.appUpdate.githubRepo}
          checkingUpdate={state.appUpdate.status === 'checking'}
          bookmarkCount={bookmarks.length}
          diagnostics={state.diagnostics}
          hasActiveVideo={hasActiveVideo}
          isVideoFullscreen={isVideoFullscreen}
          onToggleVideoFullscreen={() => setVideoFullscreenMode(!isVideoFullscreen)}
          onUpdateSettings={handleUpdateSettings}
          onClearHistory={() => {
            bridge.clearHistory();
            setHistoryEntries([]);
          }}
          onClearCacheAndCookies={() => bridge.clearCacheAndCookies()}
          onClearLocalBrowsingData={async () => {
            const msg = await bridge.clearLocalBrowsingData();
            setHistoryEntries([]);
            return msg;
          }}
          onClearAllBookmarks={() => {
            bridge.clearAllBookmarks();
            showToast('All bookmarks deleted');
          }}
          onOpenLegalDoc={(doc) => setLegalModalDoc(doc)}
          onOpenOnlinePrivacyPolicy={() => {
            setActiveDrawer(null);
            bridge.navigate(activeTab.id, ONLINE_PRIVACY_POLICY_URL, searchEngine);
          }}
          onReviewFirstLaunchConsent={() => setForceConsentOpen(true)}
          onCopyContactEmail={() => {
            bridge.copyText(PRIVACY_CONTACT_EMAIL);
            showToast('Privacy contact email copied');
          }}
          onCheckForUpdates={() => bridge.checkForUpdates(true)}
          onOpenShields={() => setActiveDrawer('shields')}
          onCopyDiagnostics={() => {
            if (state.diagnostics?.reportText) {
              bridge.copyText(state.diagnostics.reportText);
            }
          }}
          onEmailDiagnostics={() => bridge.sendCrashEmail()}
          onOpenIssue={() => bridge.openCrashIssueTab()}
          onClearDiagnostics={() => bridge.clearDiagnostics()}
          onClose={() => setActiveDrawer(null)}
        />
      )}

      {activeDrawer === 'shields' && (
        <ShieldsPanel
          state={state}
          currentUrl={activeTab.url}
          syncStatus={syncStatus}
          isSyncing={isSyncing}
          onUpdateConfig={(cfg) => bridge.setShieldsConfig(cfg)}
          onToggleSite={(host, enabled) => bridge.toggleSiteShields(host, enabled)}
          onSyncFilters={() => {
            setIsSyncing(true);
            void bridge.syncFilterLists();
          }}
          onCheckUpdates={() => bridge.checkForUpdates(true)}
          onTestUrl={(u, host) => bridge.testUrl(u, host)}
          onClose={() => setActiveDrawer(null)}
        />
      )}

      {state.pendingContextMenu && (
        <LinkContextMenuSheet
          platform={state.platform}
          menu={state.pendingContextMenu}
          onOpenNewTab={(url) => bridge.createTab(url)}
          onOpenInGroup={(sourceId, url) => bridge.openInTabGroup(sourceId, url, false)}
          onOpenIncognito={(url) => bridge.createIncognitoTab(url)}
          onCopyLink={(url) => {
            bridge.copyText(url);
            showToast('Link copied');
          }}
          onShareLink={(url, title) => bridge.shareUrl(url, title)}
          onDownload={(url) => {
            bridge.downloadUrl(url);
            showToast('Download started');
          }}
          onDismiss={() => bridge.dismissContextMenu()}
        />
      )}

      {isVideoFullscreen && (
        <button
          type="button"
          className="video-fs-exit-btn"
          aria-label="Exit full screen video"
          onClick={() => setVideoFullscreenMode(false)}
        >
          Exit Full Screen
        </button>
      )}

      {toastMsg && (
        <div className="nivrok-toast" role="status" aria-live="polite">
          {toastMsg}
        </div>
      )}

      {state.appUpdate.popupVisible && (
        <UpdateModal
          update={state.appUpdate}
          onUpdateNow={() => bridge.downloadAndInstallUpdate()}
          onCancelDownload={() => bridge.cancelUpdateDownload()}
          onRetryInstall={() => bridge.retryPendingInstall()}
          onLater={() => bridge.dismissUpdateModal()}
        />
      )}

      {needsPrivacyDisclosure && (
        <FirstLaunchConsentModal
          isPolicyUpdate={
            Boolean(settings.privacyPolicyAcknowledgedVersion) &&
            settings.privacyPolicyAcknowledgedVersion !== PRIVACY_POLICY_VERSION
          }
          onOpenPrivacyPolicy={() => setLegalModalDoc('privacy')}
          onAcknowledge={(choices: OptionalConsentChoices) => {
            handleUpdateSettings({
              ...settings,
              saveHistory: choices.saveHistory,
              showRecommendations: choices.showRecommendations,
              autoSyncFilters: choices.autoSyncFilters,
              autoCheckUpdates: choices.autoCheckUpdates,
              allowPublicDnsFallback: choices.allowPublicDnsFallback,
              privacyPolicyAcknowledgedVersion: PRIVACY_POLICY_VERSION,
              privacyPolicyAcknowledgedAtIso: new Date().toISOString(),
            });
            setForceConsentOpen(false);
            showToast('Privacy preferences saved');
          }}
        />
      )}

      {legalModalDoc !== null && (
        <LegalDocumentModal
          initialDoc={legalModalDoc}
          onCopyEmail={(email) => {
            bridge.copyText(email);
            showToast('Privacy email copied');
          }}
          onOpenOnlineUrl={(url) => {
            if (needsPrivacyDisclosure) {
              showToast('Please tap Continue / Acknowledge before opening external websites');
              return;
            }
            setLegalModalDoc(null);
            setActiveDrawer(null);
            bridge.navigate(activeTab.id, url, searchEngine);
          }}
          onClose={() => setLegalModalDoc(null)}
        />
      )}
    </div>
  );
};

export default App;
