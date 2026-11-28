### What's New in Nivrok v1.0.15
- **Seamless Search Results Across All 4 Engines (Google, Brave, Startpage, DuckDuckGo):**
  - When Brave Search, Startpage, or Google returns an upstream TV/proxy anti-bot challenge (`429`, `503`, `Anubis`, or `/sorry/index`), `proxyServer.js` now **automatically falls back on the server to DuckDuckGo HTML** and returns `200 OK` working search results directly instead of showing a blocking verification error screen.
  - Preserves all `v1.0.14` fixes: DuckDuckGo `/l/?uddg=` redirect unwrapping + `&amp;` decoding (no `400 Bad Request`), D-Pad support on any error/recovery UI, and immediate search history & recommendations on search bar focus.
- **Upgrade Compatibility:** Preserves package ID `io.github.itripathiharsh.nivrok` and existing user data.
