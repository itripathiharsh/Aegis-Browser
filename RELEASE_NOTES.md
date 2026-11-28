### What's New in Nivrok v1.0.14
- **Search, Redirect & Recovery Card Fixes (LG webOS):**
  - **DuckDuckGo Result `400 Bad Request` Fixed:** `buildNavHref()` and `buildResourceHref()` now decode HTML entities (`&amp;` → `&`) before resolving URLs and unwrap DuckDuckGo `/l/?uddg=...` tracking redirects directly to the destination URL.
  - **Google `/sorry/index` Query Extraction Fixed:** `detectSearchBotChallengeHtml()` now reads the user's real search query from Google's `continue=` parameter instead of the captcha token `q=`.
  - **Error & Recovery Card D-Pad Support:** `buildProxyErrorHtml()` now handles `ArrowLeft`, `ArrowRight`, `ArrowUp` (back to TopBar), `ArrowDown`, and `Enter` via `nivrok:dpad-key` and `keydown` with visible `#FF4D00` focus.
  - **Search History & Recommendations on Focus:** `buildOmniboxSuggestions()` now shows recent search queries, visited history, and bookmarks immediately when focusing the Home or TopBar search box, and `HomeStartPage` keeps the dropdown open during D-Pad navigation.
- **Upgrade Compatibility:** Preserves package ID `io.github.itripathiharsh.nivrok` and existing user data.
