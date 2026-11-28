### What's New in Nivrok v1.0.17
- **Fast HTTP/2 Fallback & Stale-Session Eviction (`proxyServer.js`):**
  - Added a 4-second HTTP/2 response-header timeout (`h2HeaderTimer`), a 25-second idle TTL on pooled `h2Sessions`, and an `h2UnsupportedOrigins` cache so HTTP/1.1-only or stalled hosts fall back immediately to HTTP/1.1 instead of waiting 20–25 seconds per request.
- **Upgrade Compatibility:** Preserves package ID `io.github.itripathiharsh.nivrok` and existing user data.
