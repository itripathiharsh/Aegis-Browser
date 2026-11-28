# Nivrok Browser — LG webOS QA Known Risks & Pre-Submission Review Notes (`v1.0.13`)

This document tracks technical risks, resolved QA defects, and LG Seller Lounge policy notes for Nivrok `v1.0.13` (`io.github.itripathiharsh.nivrok`).

---

## 1. Defects Resolved & Verified on Live LG TV (`55UT80506LA`)

1. **`DEF-001` — Downloads UI on webOS (`Fixed & Verified`):**
   - *Root Cause:* `HomeStartPage.tsx`, `TopBar.tsx`, and `LinkContextMenuSheet.tsx` exposed Downloads controls that invoked `StandalonePreviewBridge` no-ops on webOS, while `DownloadsDrawer.tsx` showed Android-only wording.
   - *Fix:* Hid webOS Downloads entry points on `platform === 'webos'` and updated `DownloadsDrawer.tsx` copy for webOS. Verified via `qa/evidence/10-def001-home-no-downloads.png`.
2. **`DEF-002` — Brave Search Blank Screen (`Fixed & Verified`):**
   - *Root Cause:* Upstream `search.brave.com` returned `HTTP 429` anti-bot/PoW HTML whose SvelteKit module imports & `.noscript-hide` CSS rendered completely blank white inside the `http://127.0.0.1` proxy iframe. (`Startpage` Anubis & `Google` JS-redirect gates behaved similarly.)
   - *Fix:* Added `detectSearchBotChallengeHtml()` in `webos-shell/service/proxyServer.js` + `tvVerifies: true` on `startpage` in `urlResolver.ts` so bot-gated search responses render a clean Nivrok recovery card with 1-click **"Search with DuckDuckGo"** fallback (`qa/evidence/11-def002-brave-recovery.png`).
3. **`DEF-003` — Fullscreen Exit Button Overlapping YouTube Controls (`Fixed & Verified`):**
   - *Root Cause:* `.video-fs-exit-btn` was positioned at `top: 18px; right: 22px;`, directly covering YouTube's top-right `CC` (Subtitles) and `Settings` gear icons.
   - *Fix:* Centered `.video-fs-exit-btn` at `top: 14px; left: 50%; transform: translateX(-50%);` (`x=903..1018` on 1920px viewport), keeping top-left titles and top-right player controls completely clear (`qa/evidence/12-def003-fullscreen-centered.png`).
4. **`DEF-004` — D-Pad Directional Navigation Inside Websites (`Fixed & Verified`):**
   - *Root Cause:* `useDpadNavigation.ts` hijacked `ArrowDown` back onto TopBar whenever the cross-origin `http://127.0.0.1` iframe held focus, and `proxyServer.js` only scrolled on `ArrowDown`/`ArrowUp` without spatial focus or visible `[data-nivrok-dpad="true"]` CSS.
   - *Fix:* Added cross-origin `nivrok:dpad-key` forwarding from `useDpadNavigation.ts` + `App.tsx`, spatial 2D focus navigation and `#FF4D00` focus indicator inside `proxyServer.js` (with `<select>` open-on-Enter, `<input>` escape, TopBar return, and Magic Remote pointer coexistence), and D-Pad support on `.video-fs-exit-btn` and YouTube embed fallback (`qa/evidence/13-dpad-duckduckgo-focus.png`–`16-dpad-youtube-fs.png`).

---

## 2. Remaining Technical & Policy Sensitivities

### Risk A — Third-Party DRM (`encrypted-media`) Over `http://127.0.0.1` Proxy (`TC #52`)
- `App.tsx` passes `allow="autoplay; fullscreen; encrypted-media; picture-in-picture"`, but proxied pages load from `http://127.0.0.1:<port>` inside `file://` app origin, which can restrict Widevine/PlayReady EME on third-party paid DRM streams. Documented transparently as a general-purpose browser without first-party DRM media.

### Risk B — Open Web Browser vs Parental Controls (`TC #23`)
- Nivrok hosts zero adult content (`N/A` on `#23`), and Seller Lounge reviewers should be reminded via UX Scenario notes that Nivrok is a neutral general browser where LG TV parental locks and SafeSearch apply at user/OS level.

### Risk C — Physical Hardware Checks Pending Manual Sign-Off
- Remote hardware keys (`HOME`, `EXIT`, `LIVE`, `VOLUME`/`MUTE`), TV speaker audio, DC/AC power cycle reboot (`#3`), physical Wi-Fi toggle (`#14`), physical LG Virtual Keyboard Voice Search Mic (`#17`), and TV Factory Reset (`#53`) cannot be simulated over Developer Mode CDP and must be signed off manually in front of the TV before Seller Lounge upload.
