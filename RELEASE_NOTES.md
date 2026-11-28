### What's New in Nivrok v1.0.12
- **LG webOS QA Defect Fixes:**
  - **DEF-001 (Downloads UI on webOS):** Removed non-functional Android-only Downloads actions from LG webOS Home, Overflow Menu, and Link Context Menu, and updated `DownloadsDrawer` copy so LG webOS exposes zero dead controls.
  - **DEF-002 (Brave Search & Bot-Gated Search Recovery):** Added `detectSearchBotChallengeHtml()` in `proxyServer.js` so upstream anti-bot challenges (`Brave Search` HTTP 429, `Startpage` Anubis, `Google` JS gate) show a clean Nivrok recovery card with 1-click **"Search with DuckDuckGo"** fallback instead of a blank white screen.
  - **DEF-003 (YouTube Fullscreen Exit Control Positioning):** Centered `.video-fs-exit-btn` at the top-center of the TV viewport so YouTube's top-right **CC** (Subtitles) and **Settings** controls remain unobstructed.
- **Upgrade Compatibility:** Preserves package ID `io.github.itripathiharsh.nivrok` and existing user bookmarks, preferences, and privacy consent state from `v1.0.10` / `v1.0.11`.
