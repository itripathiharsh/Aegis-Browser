# Nivrok Browser — Complete Architecture, Engineering Log & Development History

> **Status Snapshot:** Covers the entire lifecycle from initial conception (**Aegis Browser `v1.0.0`**) through rebranding (**Nivrok `v1.0.8–v1.0.10`**) and the post-`v1.0.10` live hardware engineering sprint on **Android**, **LG webOS Smart TV (`1920×1080`)**, and the **`website/`** showcase — including the latest uncommitted workspace changes as of **November 27, 2026**.

---

## Table of Contents

1. [Project Identity & Core Vision](#1-project-identity--core-vision)
2. [Repository & Module Architecture](#2-repository--module-architecture)
3. [Chronological Version & Engineering Timeline (`v1.0.0` → Present)](#3-chronological-version--engineering-timeline-v100--present)
4. [Platform 1: Shared Browser UI (`core-ui/`)](#4-platform-1-shared-browser-ui-core-ui)
5. [Platform 2: Native Android & Android TV Shell (`android-shell/`)](#5-platform-2-native-android--android-tv-shell-android-shell)
6. [Platform 3: LG webOS Smart TV App & Luna Proxy Service (`webos-shell/`)](#6-platform-3-lg-webos-smart-tv-app--luna-proxy-service-webos-shell)
7. [Ad-Blocking & Filter Lists (`shared-filters/`)](#7-ad-blocking--filter-lists-shared-filters)
8. [Live LG TV Hardware Debugging & Root-Cause Fixes (Post-`v1.0.10`)](#8-live-lg-tv-hardware-debugging--root-cause-fixes-post-v1010)
9. [Marketing & Download Website (`website/`)](#9-marketing--download-website-website)
10. [Build Pipelines, CI/CD & Packaged Artifacts](#10-build-pipelines-cicd--packaged-artifacts)
11. [Verified Test Results & Live Benchmarks](#11-verified-test-results--live-benchmarks)
12. [Known Constraints & Next Housekeeping Steps](#12-known-constraints--next-housekeeping-steps)

---

## 1. Project Identity & Core Vision

**Nivrok** (`io.github.itripathiharsh.nivrok`, originally launched as **Aegis Browser**) is a zero-cost, privacy-first, aggressive ad-blocking web browser built by a single shared UI layer (`core-ui/`) wrapped by two native platform shells:

1. **Android & Android TV (`android-shell/`):** Dual-WebView Kotlin wrapper (Android API 24–35) with network-level `shouldInterceptRequest` filtering, popup blocking, cosmetic CSS/JS injection, Downloads integration, and GitHub Releases self-updates.
2. **LG webOS Smart TV (`webos-shell/`):** Installable `.ipk` packaging the `core-ui` app together with a pure-Node.js background Luna service (`io.github.itripathiharsh.nivrok.service`) that runs an HTTP/HTTPS ad-blocking loopback proxy on `127.0.0.1`.

### Non-Negotiable Constraints Followed Throughout Development
- **100% Zero-Cost Stack:** No paid APIs, analytics SDKs, cloud backends, user accounts, crypto wallets, news feeds, or "acceptable ads" deals.
- **Obsidian Shield Design Language:** High-contrast dark slate surfaces (`#0B0C0E` canvas, `#14161A` surface, `#1A1D23` elevated) paired with Shield Flame accent & 3-meter TV focus halo (`#FF4D00`), zero-latency system typography (`Inter`/`Roboto` + monospace tabular numbers), and 100% inline vector icons (zero external icon CDNs).
- **Strict `F:` Drive Isolation (`GEMINI.md`):** All builds, caches, JDK/Android SDK paths, Gradle home (`F:\gradle-home`), npm global/cache (`F:\npm-global`, `F:\npm-cache`), webOS CLI config (`F:\webos-cli`), and temporary scratch directories (`F:\temp`) reside strictly on `F:`.

---

## 2. Repository & Module Architecture

```text
nivrok-browser/
├── core-ui/                         # Shared React 18 + TypeScript + Vite browser chrome, D-Pad & TS filter engine
│   ├── build-plugins/tvCompat.ts    # Custom Vite post-build plugin for Chromium 53+ & CSS fallbacks
│   ├── src/
│   │   ├── adblock/                 # FilterEngine (TS), updater, types (LoadPhase, BrowserState, etc.)
│   │   ├── bridge/                  # nativeBridge.ts (Android/Standalone/webOS) & webosAdapter.ts (Luna + TV scaling)
│   │   ├── components/              # 14 React UI components + inline SVG icon packs
│   │   ├── hooks/                   # useDpadNavigation.ts (spatial focus + TV Remote Back handling)
│   │   ├── styles/                  # tokens.css, app.css, home.css (Chromium 68/79 safe layouts)
│   │   └── utils/                   # urlResolver, suggestions, semver, releaseNotes
├── android-shell/                   # Kotlin Android + Android TV Leanback wrapper
│   └── app/src/main/java/com/nivrok/browser/
│       ├── adblock/                 # AdBlockEngine, CosmeticInjector, FilterListUpdater, ShieldsTelemetry
│       ├── bridge/                  # NativeBridge (@JavascriptInterface isolated to local UI WebView)
│       ├── browser/                 # TabManager, BrowserWebViewClient, BrowserWebChromeClient, BrowserDataStore,
│       │                            # DownloadsManager (DownloadsRepository), PullToRefreshWebContainer
│       ├── diagnostics/             # CrashReporter (privacy-safe crash trace & version-upgrade detection)
│       ├── ui/                      # MainActivity (dual-WebView container, file picker, permissions, fullscreen)
│       └── updater/                 # AppUpdater (GitHub Releases + DownloadManager), PackageReplacedReceiver, SemverComparator
├── webos-shell/                     # LG webOS TV packaging + Node.js Luna loopback proxy service
│   ├── appinfo.json                 # id: io.github.itripathiharsh.nivrok, 1920x1080, disableBackHistoryAPI: true
│   ├── README.md                    # TV matrix, Node 8.12 rules, cookie matrix, Developer Mode instructions
│   └── service/
│       ├── service.js               # Luna service registration + keepAlive activity + 10-min idle shutdown
│       ├── proxyServer.js           # 2,006-line loopback proxy, HTML/CSS rewriter, cookie jar, TV runtime injector
│       ├── filterEngineLite.js      # Pure-JS Adblock/Hosts compiler (Node 8.12 compatible)
│       ├── proxyServer.test.mjs     # 11 Node test cases covering proxy, cookies, security token & streaming fixes
│       └── services.json / package.json
├── shared-filters/                  # Single source of truth for bundled filter rules (52,604 lines total)
├── scripts/
│   ├── sync-assets.mjs              # Copies shared-filters + core-ui/dist -> android-shell (strips duplicate ui/filters)
│   └── build-webos-ipk.mjs          # Builds core-ui + stages app + service + invokes ares-package -> .ipk
├── website/                         # Static product showcase, Three.js shield canvas, APK fetch & TV beta form
├── .github/workflows/build-android-apk.yml  # CI: core-ui tests/build -> proxy tests -> IPK -> Android tests/APK -> Release
└── GEMINI.md / DESIGN.md / REQUIREMENTS.md / README.md / RELEASE_NOTES.md
```

---

## 3. Chronological Version & Engineering Timeline (`v1.0.0` → Present)

| Version / Commit | Date (IST) | Key Milestones & Changes |
|---|---|---|
| **`v1.0.0`** (`c2b7403`) | Nov 25, 19:08 | Initial **Aegis Browser** (`com.aegis.browser`): dual-WebView `MainActivity`, Kotlin `AdBlockEngine`, `CosmeticInjector`, `FilterListUpdater`, `AppUpdater` via GitHub Releases, React/Vite `core-ui`, initial `shared-filters/`, webOS scaffold, and GitHub Actions workflow. |
| **`v1.0.1`** (`6ba00e1`) | Nov 25, 19:23 | Resolved Play Store package ID collision by moving `applicationId` to `io.github.itripathiharsh.aegis`; enabled APK Signature Scheme v1/v2/v3 with consistent keystore; tuned release ProGuard rules. |
| **`v1.0.2`** (`a3c8c65`) & CI fix (`a719176`) | Nov 25, 19:39 | **Fixed launch crash:** `TabManager.init{}` called `createTab()` before `MainActivity.tabManager` assignment, causing `UninitializedPropertyAccessException`; introduced `ensureInitialTab()` + thread synchronization + Robolectric `MainActivityLaunchTest`. **Play Protect remediation:** removed `REQUEST_INSTALL_PACKAGES` and `FileProvider` self-installer; switched `AppUpdater` to system `DownloadManager` and added `network_security_config.xml`. Guarded Windows Robolectric dependency path by `os.name`. |
| **`v1.0.3`** (`8bf911a`) | Nov 25, 20:40 | Upgraded filter lists to **52,400+ real rules** (EasyList AdServers, uBlock Privacy/Peter Lowe, uBlock Badware/Popups, expanded mobile/YouTube cosmetic selectors); fixed search engine persistence (Brave/DuckDuckGo/Google/Startpage across `NativeBridge` & `TabManager`); fixed `CosmeticInjector` style re-application bug + full-screen click-overlay neutralizer; added `probeWebView` popup-tab auto-closing back to opener tab; redesigned compact 54px TopBar, HomeStartPage search bar, and clean ShieldsPanel. |
| **`v1.0.4`** (`583a9fd`) | Nov 25, 21:36 | Added `BrowserDataStore`, persisted speed-dial Favorites & Frequently Visited Recommendations, TopBar Quick Bookmark toggle, `HistoryDrawer` (grouped Today/Yesterday/Earlier), `DownloadsManager` & `DownloadsDrawer`, `SettingsDrawer` (themes, desktop mode, zoom, cookie/history clearing), and WebView speed optimizations. |
| **`v1.0.5`** (`a814d4f`) | Nov 26, 01:18 | Clean browser UI overhaul, Dark/Light theme system (`tokens.css`), search autocomplete (`SuggestionDropdown` + `suggestions.ts`), scrubbing ad/search URLs from recommendations, bookmarks cleanup, and removal of deprecated `StreamPlayerView`. |
| **`v1.0.6`** (`46889da`) | Nov 26, 02:05 | Everyday browser feature parity: color-coded Tab Groups, Incognito Mode, long-press `LinkContextMenuSheet`, `<input type="file">` picker (`onShowFileChooser`), `FindBar` (Find in Page), Reader View toggle, `PullToRefreshWebContainer`, custom Dark/Light HTML error & SSL warning pages, native Bookmark CRUD, and `blob:` / `data:` URL downloads via `MediaStore`. |
| **`v1.0.7`** (`f25e424`) | Nov 26, 02:38 | Added structured Markdown release-notes parser (`releaseNotes.ts`), `PackageReplacedReceiver` for post-update greeting notification, privacy-safe local `CrashReporter` (`CrashReporterTest` + diagnostics UI in `SettingsDrawer`), and live download byte progress metrics. |
| **`v1.0.8`** (`c29bda4`) | Nov 26, 03:19 | **Full rebrand to Nivrok:** Package ID `io.github.itripathiharsh.nivrok`, namespace `com.nivrok.browser.*`, `nivrok://home` scheme, geometric N shield crest, updated docs, and initial `website/` landing page. |
| **`v1.0.9`** (`3e0d174`) | Nov 26, 03:22 | Applied official Octagon-N brand mark across Android launcher/notification icons, Android TV Leanback banner, UI header, `.claude/launch.json`, and `website/assets/app.js` (3D Three.js hero scene & phone showcase). |
| **`v1.0.10`** (`1187711`) | Nov 26, 14:36 | **First LG webOS TV `.ipk`:** Implemented bundled Node.js Luna loopback proxy service (`service.js`, `proxyServer.js`, `filterEngineLite.js`), `webosAdapter.ts`, `scripts/build-webos-ipk.mjs`, TV webOS icons, and CI pipeline updates outputting both `.apk` and `.ipk`. |
| **Post-`v1.0.10` (Uncommitted)** | Nov 26–27 | Deep Smart TV audit & multi-round live hardware debugging on **LG `55UT80506LA` (webOS `11.2.0`)**: 10-foot TV UI + `home.css`, Chrome 53–87 / Node 8.12 compatibility (`tvCompat.ts`), DNS race + keep-alive performance overhaul, YouTube desktop + `/_nivrok/yt-embed`, AdBlock socket-abort + filter boost (`130/130` Turtlecute, `454/482` SuperAdBlockTest), per-site cookie isolation + `HTTP 431` fix, control-token security, iframe sandbox + `hdhub4u` self-reload & drag-to-scroll fix, `playdrive.vip`/`neopulse.vip` HLS `responseURL` fix, and auto-appearing Video Full Screen Mode. |

---

## 4. Platform 1: Shared Browser UI (`core-ui/`)

Located in `core-ui/`, compiled with React 18, TypeScript 5.6, Vite 5, and tested with Vitest 2.1.

### UI Components (`core-ui/src/components/`)
- **`TopBar.tsx`:** Single-row cockpit bar (with overflow menu), URL/search omnibox with live suggestions, navigation buttons (Back/Forward/Reload/Stop), Shields blocked badge, Quick Bookmark toggle, Desktop Mode indicator, Page Zoom `-` / `Auto` / `+` (`75%–160%`), Find in Page bar (`FindBar`), site permission prompt bar, crash diagnostic alert dot, and **auto-appearing Video Full Screen chip** (`.video-fs-chip`, visible on webOS only while a video is active).
- **`HomeStartPage.tsx` & `styles/home.css`:** Clean, full-width TV-scaled (`1920px`) & mobile start page featuring brand header, pill Search Bar with inline engine selector (**DuckDuckGo**, **Brave Search** with TV verification notice, **Startpage**, **Google**), privacy stats & Private Tab chips, editable Speed-Dial Shortcuts (`YouTube`, `Google News`, `Cricbuzz`, `Twitch`, `Weather`, `Speed Test`), Frequently Visited pills, and tool dock. Styled with margin spacing rather than flex `gap` for webOS 5/6 Chromium 68/79 compatibility.
- **`TabsDrawer.tsx`:** Multi-tab management, color-coded Tab Groups, Incognito tabs, "Reopen closed tab" stack, and per-tab Desktop Mode switching.
- **`BookmarksDrawer.tsx` & `HistoryDrawer.tsx`:** Searchable bookmarks with 1-tap bookmarking of active page, custom add form, and time-bucketed browsing history (`Today`, `Yesterday`, `Earlier`) excluding Incognito sessions.
- **`DownloadsDrawer.tsx`:** Live download progress bar (`bytes / total`), one-tap open via Android intent, and Downloads folder shortcut.
- **`ShieldsPanel.tsx`:** Hero per-site/global Shields toggle, ads/trackers/popups breakdown, cosmetic & popup switches, real-time URL rule tester (`/test` on webOS or local engine), filter sync button, and recent blocked log.
- **`SettingsDrawer.tsx`:** Auto-appearing **Video Full Screen Mode** card (only rendered when `hasActiveVideo` is true), Light/Dark theme switch, Default Desktop Mode (`desktopPrefExplicit` tracking), Webpage Zoom slider (`75%–160%`), third-party cookie toggle, history/recommendations/filter-sync toggles, local Crash Diagnostics copy/email/issue reporter, and manual GitHub Update check.
- **`LinkContextMenuSheet.tsx` & `UpdateModal.tsx`:** Bottom sheet for Android long-press link/image actions (New Tab, Group Tab, Incognito, Copy, Share, Download) and structured GitHub Release changelog modal.

### TV Remote & Build Compatibility
- **`hooks/useDpadNavigation.ts`:** Spatial nearest-element navigation for `ArrowUp`/`ArrowDown`/`ArrowLeft`/`ArrowRight`, trapping focus inside active dialogs/menus/suggestion sheets, moving focus down into content frames via `focusContent()`, and unified Back handling (`Escape`, `GoBack`, `BrowserBack`, LG `keyCode 461`, and `Backspace` outside inputs).
- **`build-plugins/tvCompat.ts` + `vite.config.ts`:**
  - Targets `chrome53` and bundles as a classic `<script defer>` IIFE (`type="module"` and `modulepreload` removed so `file://` webOS origins never reject ES modules).
  - Rewrites production CSS to add preceding fallbacks for `:focus-visible` (`[data-platform=webos] ...:focus`), `dvh`/`svh`/`lvh` -> `vh`, and `clamp()`/`min()`/`max()` resolved against a `1920×1080` TV viewport.
- **`utils/urlResolver.ts`:** `normalizeUrlForDesktopMode()` rewrites mobile subdomains (`m.youtube.com`, `mobile.youtube.com`, `*.m.wikipedia.org`, `m.facebook.com`, etc.) cleanly to desktop hosts; `resolveOmniboxInput()` supports TV-safe DuckDuckGo endpoint (`https://html.duckduckgo.com/html/?q=`) and flags `tvVerifies: true` for Brave Search / Google when queried via TV proxy.

---

## 5. Platform 2: Native Android & Android TV Shell (`android-shell/`)

Package ID: `io.github.itripathiharsh.nivrok` | Namespace: `com.nivrok.browser` | `minSdk 24` (Android 7.0) | `targetSdk 35` (Android 15)

### Core Architecture & Classes
- **Dual-WebView UI Separation (`ui/MainActivity.kt`):**
  - `chromeUiWebView`: Loads bundled `core-ui` strictly via local `WebViewAssetLoader` (`/assets/ui/`). Only this trusted local WebView holds the `@JavascriptInterface` (`NivrokNativeBridge` in `bridge/NativeBridge.kt`).
  - `contentContainer`: Hosts hardware-accelerated `WebView` instances created by `browser/TabManager.kt`, supporting multiple tabs, Incognito ephemeral profiles, Tab Groups, find-in-page, Reader Mode extraction, swipe pull-to-refresh (`PullToRefreshWebContainer.kt`), fullscreen HTML5 `<video>` (`fullscreenVideoContainer` via `onShowCustomView`), runtime Camera/Mic/Location permission prompts, and `<input type="file">` pickers.
- **Native Ad-Blocking Pipeline (`adblock/`):**
  - `AdBlockEngine.kt`: Thread-safe atomic-snapshot filter engine (`AtomicReference<CompiledSnapshot>`) with O(domain depth) lookup for `blockedDomains`, `exceptionDomains`, `hostPatternRules`, regex/anchor patterns, and domain/global cosmetic selectors. Never blocks `shouldInterceptRequest` with locks.
  - `BrowserWebViewClient.kt`: Intercepts every subresource & frame request, blocks ad/tracker URLs with empty 200 responses, strips/rewrites desktop mobile URLs (Chrome `132.0.0.0` desktop UA), renders focus-ready Dark/Light custom HTML error/SSL pages, and runs post-`v1.0.10` viewport injection (unlocking `user-scalable=no` / `maximum-scale=1` and widening narrow `<980px` TV layouts to `1280px`).
  - `BrowserWebChromeClient.kt`: Gates `onCreateWindow` popups, spawns temporary `probeWebView` to catch hidden redirect/ad-domain destinations, and pairs with `TabManager.kt` (`openerTabId` + `isAutoPopup`) to auto-close popup tabs back to their opener tab.
  - `CosmeticInjector.kt`: Re-verifies and injects `<style id="nivrok-cosmetic-style">`, guards `navigator.sendBeacon`, intercepts unauthorized external `window.open` calls outside real `<a>` clicks, removes invisible click-hijack overlays, and skips HTML5 video ads.
  - `FilterListUpdater.kt`: Background 24-hour GitHub mirror sync (`shared-filters/sources.json`).
- **TV Detection & Defaults (`browser/BrowserDataStore.kt`):**
  - `detectTelevision()` checks `UI_MODE_TYPE_TELEVISION`, `FEATURE_LEANBACK`, and `FEATURE_TELEVISION`.
  - Automatically defaults Android TV devices to `defaultDesktopMode = true` (unless `desktopPrefExplicit`), `textZoom = 115`, upgrades legacy `m.youtube.com` bookmarks to `https://www.youtube.com/`, and performs one-time shortcut migration (`KEY_DEFAULTS_V2`).
- **Downloads, Updates & Diagnostics:**
  - `DownloadsManager.kt` (`DownloadsRepository`): System `DownloadManager` queue + `MediaStore` / Base64 saving for `data:` & `blob:` downloads.
  - `AppUpdater.kt` + `PackageReplacedReceiver.kt`: Checks GitHub Releases API (`nivrokforall/nivrok-releases`), compares SemVer (`SemverComparator.kt`), downloads `.apk` cleanly via Android `DownloadManager`, and shows an in-app post-upgrade notification via `MY_PACKAGE_REPLACED`.
  - `CrashReporter.kt`: Local-only uncaught exception & sanitized non-fatal diagnostic store (zero URLs/cookies/history logged).
- **Release Optimization (`build.gradle.kts` & `proguard-rules.pro`):**
  - Enabled 5-pass R8 optimization + class repackaging, stripped non-English locales (`resourceConfigurations += "en"`), disabled `dependenciesInfo` metadata, stripped `android.util.Log.v/d/i` calls, and pruned unused `ui/filters/` duplication -> shrinking Release APK down to **`1,264,543` bytes (~1.21 MB)** with consistent v1/v2/v3 signing.

---

## 6. Platform 3: LG webOS Smart TV App & Luna Proxy Service (`webos-shell/`)

Because LG webOS does not expose Android's `shouldInterceptRequest` API to web apps (and third-party sites send `X-Frame-Options` / `CSP frame-ancestors` headers blocking iframes), Nivrok bundles its own lightweight pure-Node.js proxy inside the `.ipk`.

### Two-Component `.ipk` Design
1. **Frontend App (`webos-shell/appinfo.json` + `core-ui/dist/`):**
   - App ID `io.github.itripathiharsh.nivrok`, `1920×1080`, `disableBackHistoryAPI: true` (hands physical remote `Back` button `461` to Nivrok rather than hard-exiting on first press, delegating to `requestWebOSPlatformBack()` only when on `nivrok://home` with no open overlays).
   - Starts background proxy via `luna://io.github.itripathiharsh.nivrok.service/startProxy` (`25s` cold-start timeout for TV ARM CPUs) and maintains it across suspend/resume (`visibilitychange`, `webOSRelaunch`, periodic `/stats` heartbeat + automatic restart).
2. **Bundled Node.js Luna Service (`webos-shell/service/`):**
   - `service.js`: Registers `startProxy`, `getStats`, `updateShields`, `reportBlocked`, `stopProxy`. Holds a Luna `activityManager` keep-alive while browsing and automatically shuts down after `10` minutes of inactivity (`IDLE_SHUTDOWN_MS`) to free TV RAM/ports when the user switches apps.
   - `filterEngineLite.js`: Pure-JS filter compiler (`dependencies: {}`) compatible with **Node 8.12** (uses callback-based `readFileUtf8` instead of `fs.promises`).
   - `proxyServer.js` (`2,006` lines):
     - **Routes:** `/health`, `/stats`, `/test`, `/shields` (POST authenticated with per-launch 128-bit `X-Nivrok-Token`), `/_nivrok/go` (sets session/origin cookies and 302s to upstream path), `/_nivrok/res` & `/proxy` (CORS + range-capable subresource proxy), `/_nivrok/yt-embed` (fast embedded player with fallback to full `www.youtube.com/watch`), `/_nivrok/blocked`, and origin-preserving catch-all route for SPAs & root-relative assets.
     - **Performance Stack:** 5-minute in-memory IPv4 DNS cache racing public DNS (`1.1.1.1`, `8.8.8.8`, `9.9.9.9`) after `220ms` OS lookup delay; keep-alive `http.Agent` & `https.Agent` (`maxSockets: 48`, `maxFreeSockets: 16`, `lifo`); offloads safe static cross-origin styles/images/fonts/scripts directly (`directStatic: true`) to Chromium's native HTTP/2+3 C++ network stack after AdBlock evaluation.
     - **Runtime Script (`nivrok-webos-runtime`):** Unwraps `Response.prototype.url` & `XMLHttpRequest.prototype.responseURL` (`unwrapRes`), isolates `document.cookie` per upstream registrable domain (`__nvdc_<hash>_`), installs popup `window.open` guard, blocks top-frame escapes (`window.navigation` `'navigate'` listener + target normalization), provides TV Magic Remote pointer drag-to-scroll & D-pad scrolling, emits granular `nivrok:page-stage` updates (`committed`, `dom-ready`, `visually-ready`, `loaded`) & `nivrok:video-state`, and toggles in-page fullscreen classes (`nivrok-video-fs-*`).

### Supported LG webOS TV Matrix (Documented in `webos-shell/README.md`)
| webOS TV Version | Model Years | Chromium Engine | Node.js Service | Support Status |
|---|---|---|---|---|
| **webOS 4.x** | 2018–2019 | Chromium 53 | Node v0.12.2 | UI boots (`chrome53` IIFE target), but ad-block Node service requires Node 6+ |
| **webOS 5.x** | 2020 | Chromium 68 | Node v8.12.0 | **Supported (Minimum)** |
| **webOS 6.x** | 2021 | Chromium 79 | Node v8.12.0 | **Supported** |
| **webOS 22+** | 2022–2026+ | Chromium 87+ | Node v12+ | **Supported (Verified live on webOS 11.2.0 / Chromium 132)** |

---

## 7. Ad-Blocking & Filter Lists (`shared-filters/`)

All platforms share rules compiled from `shared-filters/` (**`52,604` lines total**):
- **`easylist-core.txt`:** `44,425` lines (`980,843` bytes) — EasyList AdServers
- **`easyprivacy-core.txt`:** `4,029` lines (`85,155` bytes) — Privacy/Tracker filters (Peter Lowe + uAssets)
- **`ublock-ads-core.txt`:** `3,890` lines (`96,395` bytes) — uBlock Badware/Popups + TV telemetry, Amazon S3/Bing/Yahoo/TikTok/Sentry/Datadog/LG/Samsung/Roku telemetry domains (+162 rules added post-`v1.0.10`)
- **`cosmetic-rules.txt`:** `260` lines (`4,504` bytes) — Generic & site-specific ad/overlay selectors including `.adsbox`, `.ad-box`, `.banner-ads`, `.textads`, `.afs_ads`, `[class*="adsbox"]` (+15 rules added post-`v1.0.10`)
- **`sources.json`:** 24h auto-sync manifest pointing to raw GitHub mirrors (EasyList, uBlock Origin Privacy/Filters/Badware, Peter Lowe, StevenBlack optional).

Both `scripts/sync-assets.mjs` and `scripts/build-webos-ipk.mjs` ensure the `.txt` lists are stored **only once** inside each final package (`android-shell/assets/filters/` and `webos-shell/.../service/filters/`), eliminating duplicate payload bloat.

---

## 8. Live LG TV Hardware Debugging & Root-Cause Fixes (Post-`v1.0.10`)

Tested live via Developer Mode SSH & Chromium Web Inspector against LG Smart TV **`55UT80506LA.DTRGLJL`** (`lgtv`, **webOS `11.2.0`**, **Chromium `132.0.6834.207`**, `1920×1080`):

1. **Phone-Sized UI on 55-Inch TV & Tiny Text:**
   - *Cause:* Initial start page and scaling assumed narrow mobile containers (`max-width`) and `html.zoom` caused horizontal overflow (`scrollW: 2304` vs `1920`).
   - *Fix:* Built dedicated `[data-platform="webos"]` 10-foot Start Page layout (`home.css`), automatic viewport factor (`computeAutoTvScale` = `1.2×` at `1920px`), `transform: scale()` + proportional inverse width/height frame sizing on `.webos-viewport-frame`, and zoom controls in TopBar/Settings. DuckDuckGo horizontal overflow dropped to **`overflowX: 0`** (`1600 / 1600`).
2. **YouTube Opening in Mobile Shorts Layout & Slow Playback:**
   - *Cause:* `DEFAULT_BOOKMARKS` hardcoded `https://m.youtube.com`, `defaultDesktopMode` was `false` on TV, and full-page JS hydration on embedded TV CPUs took `12.47s+`.
   - *Fix:* Enabled `defaultDesktopMode = true` by default on TV (`Android` + `webOS`), upgraded `m.`/`mobile.youtube.com` URLs to `www.youtube.com`, switched bookmarked default to `https://www.youtube.com/`, and routed watch/shorts/live URLs to fast `/_nivrok/yt-embed` with `"Watch on Full YouTube"` fallback. Result: desktop `ytd-app` on Home, Search, and Channel pages; YouTube video readiness improved from **`12.47s` → `6,845 ms`**.
3. **Slow Site Loads & Stalled Blank Screens:**
   - *Cause:* Slow TV/router DNS stalls, single-connection overhead, and re-proxying all static CDN images/scripts/fonts through single-threaded Node.js.
   - *Fix:* Added 5-min DNS cache + `220ms` fallback race to public DNS, keep-alive connection pools (`maxSockets: 48`), `directStatic` Chrome HTTP/2+3 offloading, real 8-state `LoadPhase` tracking (`starting` → `committed` → `dom-ready` → `visually-ready` → `loaded` / `stalled` / `error`), `15s` stalled recovery bar, and styled `#0B0C0E` error cards (`Try Again` / `Go Back` / `Home`). Real-world TV loads sped up dramatically: GitHub **`51,123 ms` → `9,710 ms`**, Reddit **`18,491 ms` (6 fails) → `4,671 ms`**, BBC News hydration crash → **`8,615 ms`** clean render.
4. **Ad-Blocker Test Failures (`Turtlecute` `3/130`, `SuperAdBlockTest` `0/482`):**
   - *Cause:* `/proxy` returned HTTP 200 with empty body on blocked subresources (so `fetch(..., { mode: 'no-cors' })` test probes counted blocked hosts as reachable!), `rewriteHtmlDocument` missed script/tag rewrites, `adHint` mistakenly intercepted URLs containing `track` substrings, and test-suite tracker/cosmetic rules were missing.
   - *Fix:* Aborted blocked subresource sockets directly in `fetchUpstream`, fixed `rewriteHtmlTagChunk` attribute handling + `adHint` precision, and added 177 telemetry/cosmetic rules. **Turtlecute jumped to `130/130` (`100%`)** and **SuperAdBlockTest jumped to `454/482` (`94%` raw / `93%` overall protection score)**.
5. **Cookie Loss, Cross-Site Cookie Bleed, `HTTP 431`, & Security Hardening:**
   - *Cause:* All proxied sites shared `127.0.0.1` cookies, hitting Node's default header limit (`HTTP 431` blanking pages), breaking Chromium `<89` TVs if `SameSite=None; Secure` was forced, and exposing `/shields` to arbitrary proxied pages.
   - *Fix:* Prefixed cookies per registrable domain (`__nvdc_<hash>_`), encoded `__Secure-`/`__Host-`, raised `http.createServer({ maxHeaderSize: 512 * 1024 })` with `staleCookieExpiries` cleanup >24 KB, omitted `SameSite=None; Secure` on Chromium `<89`, required `X-Nivrok-Token` on `POST /shields` and verified frame origin (`isTrustedWebOSFrameOrigin`).
6. **Top-Window Frame Escapes & Broken `hdhub4u` Drag-to-Scroll:**
   - *Cause:* Sites like `hdhub4u.hot` escaped Nivrok's iframe to top-level `new17.hdhub4u.cl` via dynamic `target="blank"` links and `window.location` mutations; meanwhile `new17.hdhub4u.cl/?utm=mn1` ran a 2-second self-reload loop resetting scroll position, and native `<a><img></a>` poster dragging (`dragstart`) hijacked Magic Remote drags. Furthermore, SPA `history.pushState` reset Nivrok's loading bar permanently to `74%`.
   - *Fix:* Sandboxed `.webos-viewport-frame`, installed `window.navigation` `'navigate'` guard canceling self-reload loops (`destPath === curPath` & `utm`/`re` traps), normalized `target="blank"` → `_self`, disabled `-webkit-user-drag` / `dragstart`, implemented `PointerEvent` drag-to-scroll with `behavior: "instant"`, and preserved `loaded` state on SPA `pushState`. Verified live on `new17.hdhub4u.cl`: single clean load, dragging scrolled **`0 → 232`** on background and **`0 → 199`** directly across movie posters.
7. **Movie Streaming Hanging 10+ Minutes (`playdrive.vip` / `neopulse.vip`) + Video Full Screen Mode:**
   - *Cause:* `playdrive.vip/e/AQEj78AAAt25RQ` XOR-decodes an external HLS manifest on `neopulse.vip` whose child playlists & segments use root-relative `/range/...` URLs (disguised as `.jpg`, `.html`, `.js`, `.css`). Because `proxyServer.js` rewrote XHR/fetch without unwrapping `XMLHttpRequest.prototype.responseURL` or `Response.prototype.url`, `hls.js` resolved `/range/...` against `127.0.0.1` and sent requests to `playdrive.vip/range/...` -> endless **`HTTP 404`** spinner for 10+ minutes.
   - *Fix:* Added `x-nivrok-final-url` + exposed `Content-Range` / `Content-Length` / `Accept-Ranges` headers, overrode `responseURL` and `Response.prototype.url` via `unwrapRes(u)`, bypassed HTML/CSS buffering for disguised media/Range traffic (`isMediaOrRange`), cleaned up aborted streams (`res.on('close')`), and built auto-appearing **Video Full Screen Mode** (in Settings, TopBar chip, and Overflow menu when `hasActiveVideo` is true; hides browser bar and expands stage to `1920×1080`; Remote `Back` exits fullscreen cleanly). Verified live on `lgtv`: movie loaded & played in **`11,315 ms`** with **`0` HTTP errors** (`readyState: 4`, `paused: false`), and Full Screen Mode toggled cleanly in & out via LG Remote `GoBack`.

---

## 9. Official Website & Legal Centre (`website/`)

Static zero-tracker product, download, and Legal & Trust Centre site (`https://nivrok.pages.dev`, hosted on Cloudflare Pages from `website/`):
- **Primary LG webOS IPK & Interactive Showcase:** Highlights the LG webOS `.ipk` download, interactive Three.js shield hero (`#hero3d`), live animated Shields request console, tilt Phone & 3D LG webOS TV (`#tv3d`), and 4-step Developer Mode sideload guide.
- **Legal & Trust Centre (`/legal/`):** Full static subpages (`/privacy-policy/`, `/terms-of-use/`, `/security/`, `/data-transparency/`) with desktop sticky TOC scroll-spy, mobile accordion TOC, and data-flow diagram.
- **GitHub Releases Integration:** Dynamically fetches the latest release metadata (`Nivrok-vX.X.X.ipk` & secondary `Nivrok-vX.X.X.apk`) from `nivrokforall/nivrok-releases`.
- **Resizable Support & Security Drawer:** Slide-over panel (`cpResize`) composing pre-filled `mailto:nivrok75@gmail.com` drafts (and hiding the public issue link for private security disclosures).

---

## 10. Build Pipelines, CI/CD & Packaged Artifacts

### GitHub Actions (`.github/workflows/build-android-apk.yml` & `.github/workflows/deploy-cloudflare-pages.yml`)
Automated CI pipelines:
1. Installs, tests (`npm test`), and builds `core-ui` (`chrome53` target).
2. Runs `node --test webos-shell/service/proxyServer.test.mjs`.
3. Syncs UI + filter lists (`node scripts/sync-assets.mjs`).
4. Packages LG webOS `.ipk` via `@webos-tools/cli` & `scripts/build-webos-ipk.mjs`.
5. Runs Android Kotlin unit tests (`testDebugUnitTest`) and builds Debug + Release APKs (`assembleDebug assembleRelease`).
6. Automatically deploys `website/` to Cloudflare Pages (`nivrok.pages.dev`) on pushes to `main` touching `website/`.

### Verified Build Outputs on Disk (Latest Local Builds)
| Artifact | Path | Exact Size (Bytes) |
|---|---|---|
| **webOS TV IPK** | `webos-shell/dist/io.github.itripathiharsh.nivrok_1.0.10_all.ipk` (mirrored as `Nivrok-v1.0.10.ipk`) | **`551,262` bytes** (~0.53 MB) |
| **Android Release APK** | `android-shell/app/build/outputs/apk/release/app-release.apk` | **`1,264,543` bytes** (~1.21 MB) |
| **Android Debug APK** | `android-shell/app/build/outputs/apk/debug/app-debug.apk` | **`4,627,684` bytes** |
| **Core UI JS Bundle** | `core-ui/dist/assets/index-CyocnHlJ.js` | **`283,231` bytes** |
| **Core UI CSS Bundle** | `core-ui/dist/assets/style-B2CFGpfl.css` | **`44,789` bytes** |

---

## 11. Verified Test Results & Live Benchmarks

### Automated Test Suites (All Executed Against Current Codebase — `0` Failures, `0` Skipped)

| Suite | Command | Passed |
|---|---|---|
| **Core UI (Vitest)** | `core-ui`: `npx vitest run` | **9 test files / 38 tests passed** (`suggestions`, `filterEngine`, `semver`, `releaseNotes`, `urlResolver`, `tvCompat`, `useDpadNavigation`, `defaultBookmarks`, `webosAdapter`) |
| **webOS Proxy & Service** | `node --test webos-shell/service/proxyServer.test.mjs` | **11 / 11 tests passed** (includes Node 8.12 `fs.promises`-absent sim, Chromium <89 cookie fallback, `POST /shields` control-token auth, cookie prefix isolation & `HTTP 431` test, `unwrapRes` + video fullscreen hooks) |
| **Android Kotlin / Robolectric** | `android-shell`: `gradle testDebugUnitTest --no-daemon` | **17 / 17 tests passed** (`AdBlockEngineTest`: 7, `CrashReporterTest`: 2, `MainActivityLaunchTest`: 6, `AppUpdaterTest`: 2) |

### Live LG webOS TV Verification Summary (`lgtv` — `55UT80506LA`, webOS `11.2.0`, Chromium `132`)

| Test Area | Observed Live Result |
|---|---|
| **`https://adblock.turtlecute.org/`** | **`130 / 130` blocked (`100%`, `0` unblocked)** in `2,924 ms`; all static/dynamic/`ads.js`/`pagead.js` checks **PASS** |
| **`https://superadblocktest.com/`** | **`454 / 482` blocked (`94%` raw block rate / `93%` protection score)** in `4,433 ms` |
| **Movie Streaming (`playdrive.vip/e/AQEj78AAAt25RQ`)** | Loaded & playing in **`11,315 ms`**, `0` bad HTTP requests, `readyState: 4`, `paused: false`, `buffered: [[0, 13.9]]` |
| **Video Full Screen Mode** | Hidden on Wikipedia (`topChip: false`, `settingsFs: false`); auto-appeared on `playdrive.vip` & YouTube; hid TopBar (`height: 0`), filled `1920×1080`, exited cleanly via TV Remote `GoBack` (`461`) |
| **YouTube Desktop & Embed** | `www.youtube.com` rendered desktop `ytd-app` on Home/Search/Channel; playback ready in **`6,845 ms`** |
| **Drag-to-Scroll & Sandbox (`hdhub4u`)** | `hdhub4u.hot` & `new17.hdhub4u.cl` trapped inside sandboxed iframe with `0` reload loops; Magic Remote pointer drag scrolled `0 → 232` (page) and `0 → 199` (movie poster cards) |
| **Shell Memory Footprint** | **`24.80 MB`** start heap & **`24.80 MB`** after 15+ site navigations |

---

## 12. Known Constraints & Next Housekeeping Steps

- **Third-Party CAPTCHA / Bot Verification:** Search engines behind interactive bot challenges (`Brave Search`, `Google` over `127.0.0.1` loopback proxy) display *"May ask you to verify on TV"* in the search selector rather than bypassing security checks; users on LG TV default to fast, challenge-free **DuckDuckGo HTML** (`html.duckduckgo.com`) unless switched manually.
- **webOS Engine Boundaries:** webOS 4.x TVs (`Node 0.12`) can render the compiled `chrome53` UI shell but cannot run the Node 8.12 background proxy service; webOS 5.x/6.x omit flexbox `gap` on Chromium `<84` (mitigated via margins on Start Page).
- **Workspace & Hosting:** Published under `nivrokforall/Nivrok` (source & CI/CD), `nivrokforall/nivrok-releases` (public binaries & issue tracker), and Cloudflare Pages (`https://nivrok.pages.dev`).
