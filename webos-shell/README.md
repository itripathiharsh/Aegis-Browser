# LG webOS TV Shell (`io.github.itripathiharsh.nivrok`)

Nivrok packages both the built React/TypeScript browser shell (`core-ui/dist`) and a bundled Node.js Luna loopback proxy service (`webos-shell/service/` -> `io.github.itripathiharsh.nivrok.service`) into an installable LG webOS `.ipk`.

## Architecture on LG webOS TV

1. **Web App (`webos-shell/appinfo.json` + `core-ui/dist/`)**:
   - Launches on LG TV with D-Pad / Magic Remote navigation, Dark & Light themes, Search Engine switcher, Bookmarks, History, Tabs, Tab Groups, Incognito Tabs, and persisted settings (`localStorage`).
   - Detects `PalmSystem` / `PalmServiceBridge` / `webOS` automatically and starts the bundled background proxy service over Luna (`luna://io.github.itripathiharsh.nivrok.service/startProxy`).
2. **Bundled Ad-Block Loopback Proxy Service (`webos-shell/service/`)**:
   - Pure Node.js HTTP/HTTPS loopback server on `127.0.0.1` (`dependencies: {}`) compatible with webOS TV's built-in Node runtime.
   - Evaluates outbound URLs against the bundled EasyList, EasyPrivacy, uBlock Ads, and Cosmetic rule lists (`shared-filters/*.txt`).
   - Strips `X-Frame-Options` and `Content-Security-Policy` frame-ancestors so sites render cleanly inside Nivrok's TV viewport, injects cosmetic ad-hiding CSS + `window.open` popup guards, and streams media with `Range` support.

## Supported LG TVs

| webOS TV | Years | Web engine | Service Node.js | Status |
|---|---|---|---|---|
| 4.x | 2018–2019 | Chromium 53 | v0.12.2 | UI boots, but the ad-block service can't run (its code needs Node 6+), so pages won't load |
| 5.x | 2020 | Chromium 68 | v8.12.0 | Supported (minimum) |
| 6.x | 2021 | Chromium 79 | v8.12.0 | Supported |
| 22 and later | 2022+ | Chromium 87+ | v12+ | Supported |

Compatibility rules that keep it that way:

- **UI bundle** (`core-ui/vite.config.ts` + `core-ui/build-plugins/tvCompat.ts`): compiled to `chrome53` as a classic deferred IIFE script (no `type="module"`, which old engines and `file://` app origins refuse). CSS gets fallbacks for `:focus-visible` (D-pad focus ring), `dvh` units and `clamp()/min()/max()`.
- **Service** (`webos-shell/service/`): must run on Node 8.12 — no `fs.promises`, `Promise#finally`, optional chaining, `??` or other Node 10+ APIs. `node --test webos-shell/service/proxyServer.test.mjs` includes a Node-8 simulation.
- **Cookies**: loopback cookies only get `SameSite=None; Secure` on Chromium 89+; older TV engines reject those cookies, so they get plain ones.
- **Lifecycle**: the service holds a keep-alive activity while Nivrok is in use and releases it (stopping the proxy) after 10 minutes without traffic. The app re-starts the proxy automatically when it comes back.
- **Known cosmetic gap**: flexbox `gap` needs Chromium 84, so spacing between some buttons collapses on webOS 4–6.

## Building `.ipk` Locally (Strict `F:` drive on Windows)

```powershell
$env:TEMP='F:\temp'; $env:TMP='F:\temp'
node .\scripts\build-webos-ipk.mjs
```

Outputs:
- `webos-shell/dist/io.github.itripathiharsh.nivrok_<version>_all.ipk`
- `webos-shell/dist/Nivrok-v<version>.ipk`

## Installing on Your LG TV (Developer Mode)

1. Open **Developer Mode** on your LG TV (installed from LG Content Store), enable **Dev Mode Status**, **Key Server**, and note your TV's IP address + Passphrase.
2. Register your TV once from PC using `@webos-tools/cli`:
   - `F:\npm-global\ares-setup-device.cmd` (or add device via CLI)
   - `F:\npm-global\ares-novacom.cmd --device lgtv --getkey` (enter the 6-char passphrase shown on TV)
3. Install and launch Nivrok:
   - `F:\npm-global\ares-install.cmd --device lgtv .\webos-shell\dist\io.github.itripathiharsh.nivrok_1.0.10_all.ipk`
   - `F:\npm-global\ares-launch.cmd --device lgtv io.github.itripathiharsh.nivrok`
