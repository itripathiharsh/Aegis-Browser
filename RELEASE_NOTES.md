### What's New in Nivrok v1.0.16
- **HTTP/2 Upstream Proxy & Native Search Engine Support:**
  - Added pooled **HTTP/2 (`node:http2`)** upstream support in `proxyServer.js` (with automatic HTTP/1.1 fallback) so modern websites, Google Search, Brave Search, and Startpage load natively over HTTP/2 instead of failing on HTTP/1.1 TLS/ALPN checks.
  - Removed automatic DuckDuckGo hijacking so **Google**, **Brave Search**, **Startpage**, and **DuckDuckGo** each render their own real results or native interactive human-verification challenge directly in the viewport.
- **Upgrade Compatibility:** Preserves package ID `io.github.itripathiharsh.nivrok` and existing user data.
