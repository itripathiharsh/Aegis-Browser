import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {
  createFilterProxyServer,
  rewriteHtmlDocument,
  rewriteSetCookieHeader,
  normalizeDesktopTargetUrl,
  buildProxyErrorHtml,
  detectSearchBotChallengeHtml,
  toBrowserCookieName,
  toUpstreamCookieName,
  encodeOriginToken,
  decodeOriginToken,
} = require('./proxyServer.js');

test('webOS proxy strips X-Frame-Options, blocks ads, and injects cosmetic/popup guard + drag-to-scroll + nivrok:back', async () => {
  const upstream = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('ok');
  });

  await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve));
  const upstreamPort = upstream.address().port;

  const proxy = createFilterProxyServer();
  const info = await proxy.start();

  try {
    assert.ok(info.filterStats.domainRuleCount > 40000, 'Expected 40k+ domain block rules loaded');

    // Ad domain should abort socket via /_nivrok/res (so fetch no-cors rejects cleanly)
    let adFailed = false;
    try {
      await fetch(
        `${info.baseUrl}/_nivrok/res?url=${encodeURIComponent('https://doubleclick.net/ad.js')}&referer=${encodeURIComponent('https://example.com/')}`
      );
    } catch {
      adFailed = true;
    }
    assert.equal(adFailed, true, 'Blocked subresource should abort connection rather than returning HTTP 200');

    // Loopback target should be rejected
    const loopRes = await fetch(
      `${info.baseUrl}/_nivrok/res?url=${encodeURIComponent(`http://127.0.0.1:${upstreamPort}/page`)}`
    );
    assert.equal(loopRes.status, 400);

    // Stats endpoint
    const statsRes = await fetch(`${info.baseUrl}/stats`);
    const statsJson = await statsRes.json();
    assert.equal(statsJson.returnValue, true);
    assert.equal(statsJson.telemetry.totalBlocked, 1);

    // Rewritten HTML should include nivrok-webos-runtime, cosmetic style, drag-to-scroll, and nivrok:back handler
    const rewritten = rewriteHtmlDocument(
      '<html><head><meta http-equiv="Content-Security-Policy" content="default-src *"><title>Test</title></head><body><a href="/watch?v=42">Go</a></body></html>',
      {
        finalUrl: 'https://video.example.org/home',
        proxyBaseUrl: info.baseUrl,
        tabId: 'tab-9',
        incognito: false,
        desktop: true,
        blockPopups: true,
        cosmeticCss: '.ad-banner { display: none !important; }',
      }
    );
    assert.ok(!rewritten.includes('http-equiv="Content-Security-Policy"'), 'CSP meta should be stripped');
    assert.ok(rewritten.includes('nivrok-webos-runtime'), 'Should inject bridge script');
    assert.ok(rewritten.includes('nivrok-cosmetic-style'), 'Should inject cosmetic CSS');
    assert.ok(rewritten.includes('dragState'), 'Should inject drag-to-scroll handler');
    assert.ok(rewritten.includes('nivrok:back'), 'Should inject back key handler');
    assert.ok(rewritten.includes('nivrok:page-meta'), 'Should inject page meta reporter');

    // /_nivrok/yt-embed should return YouTube embed page
    const ytRes = await fetch(`${info.baseUrl}/_nivrok/yt-embed?v=dQw4w9WgXcQ&tabId=tab-1`);
    assert.equal(ytRes.status, 200);
    const ytHtml = await ytRes.text();
    assert.ok(ytHtml.includes('youtube.com/embed/dQw4w9WgXcQ'), 'Should contain YouTube embed iframe');
    assert.ok(ytHtml.includes('nivrok:back'), 'YT embed should handle back key');

    // /_nivrok/go should 302-redirect to target path
    const goRes = await fetch(
      `${info.baseUrl}/_nivrok/go?url=${encodeURIComponent('https://en.wikipedia.org/wiki/WebOS')}&tabId=tab-2`,
      { redirect: 'manual' }
    );
    assert.equal(goRes.status, 302);
    assert.equal(goRes.headers.get('location'), '/wiki/WebOS');
    const setCookies = goRes.headers.getSetCookie ? goRes.headers.getSetCookie() : [];
    const hasOriginCookie = setCookies.some(c => c.startsWith('__nivrok_origin='));
    assert.ok(hasOriginCookie, 'Should set __nivrok_origin cookie');
  } finally {
    await proxy.stop();
    await new Promise((resolve) => upstream.close(resolve));
  }
});

test('Set-Cookie rewriting strips Domain/Partitioned, normalizes __Secure- prefix, sets Path=/ and SameSite=None; Secure', () => {
  const rewritten = rewriteSetCookieHeader(
    'SID=abc123; Domain=.youtube.com; Path=/watch; Secure; HttpOnly; SameSite=none; Partitioned'
  );
  assert.equal(rewritten, 'SID=abc123; Path=/; HttpOnly; SameSite=None; Secure');

  const secCookie = rewriteSetCookieHeader(
    '__Secure-captcha-test=xyz; max-age=60; secure; path=/; samesite=strict'
  );
  assert.equal(secCookie, '__nvsec_captcha-test=xyz; max-age=60; Path=/; SameSite=None; Secure');
  assert.equal(toBrowserCookieName('__Secure-foo'), '__nvsec_foo');
  assert.equal(toUpstreamCookieName('__nvsec_foo'), '__Secure-foo');
  assert.equal(toBrowserCookieName('__Host-bar'), '__nvhost_bar');
  assert.equal(toUpstreamCookieName('__nvhost_bar'), '__Host-bar');
});

test('rewriteHtmlDocument offloads static CDN resources after adblock check, routes navigation through /_nivrok/go, and preserves inline scripts', () => {
  const blocked = [];
  const html =
    '<html><head><link rel="preload" href="https://links.duckduckgo.com/d.js?q=1" as="script">' +
    '<script src="https://doubleclick.net/ad.js"></script></head>' +
    '<body><a href="https://other.example.org/page">Go</a>' +
    '<button type="button">Verify</button>' +
    '<script>var rawTpl = "<a href=\\"https://inline.example.org\\">x</a>";</script></body></html>';
  const out = rewriteHtmlDocument(html, {
    finalUrl: 'https://duckduckgo.com/?q=1',
    proxyBaseUrl: 'http://127.0.0.1:41234',
    tabId: 'tab-1',
    incognito: false,
    desktop: true,
    tvScale: 1.2,
    blockPopups: true,
    cosmeticCss: '',
    filterEngine: {
      evaluate(u) {
        if (String(u).includes('doubleclick.net')) {
          return { blocked: true, matchedRule: '||doubleclick.net^', category: 'ads' };
        }
        return { blocked: false };
      },
    },
    shields: { enabled: true, blockAdsAndTrackers: true, blockPopups: true, cosmeticFiltering: true, disabledHosts: [] },
    onBlocked(u) {
      blocked.push(u);
    },
  });
  assert.ok(out.includes('href="https://links.duckduckgo.com/d.js?q=1"'), 'Safe cross-origin static asset should offload to native browser stack');
  assert.ok(!out.includes('src="https://doubleclick.net/ad.js"'), 'Ad script src should be blocked at HTML rewrite stage');
  assert.equal(blocked.length, 1, 'Blocked static script should increment telemetry');
  assert.ok(out.includes('/_nivrok/go?url=https%3A%2F%2Fother.example.org%2Fpage'), '<a> should route through /_nivrok/go');
  assert.ok(out.includes('var rawTpl = "<a href=\\"https://inline.example.org\\">x</a>";'), 'Inline <script> strings must not be corrupted by HTML rewriting');
  assert.ok(out.includes('__TV_SCALE=1.2'), 'Requested tvScale should inject TV scale initializer');
  assert.ok(out.includes('nivrok:set-tv-scale'), 'Bridge script should support live TV scale updates');
  assert.ok(out.includes('nivrok:focus-content'), 'Bridge script should handle remote Down focus handoff');
  assert.ok(out.includes('nivrok:page-stage'), 'Bridge script should emit granular load stages');
  assert.ok(out.includes('__DOM_TAG='), 'Bridge script should isolate cookies per upstream domain');
  assert.ok(out.includes('sendBeacon'), 'Bridge script should proxy sendBeacon requests');
});

test('origin token encode/decode round-trips correctly', () => {
  const origin = 'https://search.brave.com';
  const token = encodeOriginToken(origin);
  assert.equal(decodeOriginToken(token), origin);
  assert.equal(decodeOriginToken(''), null);
  assert.equal(decodeOriginToken('not-valid-base64!!!'), null);
});

test('normalizeDesktopTargetUrl upgrades mobile hosts and buildProxyErrorHtml returns focusable recovery UI', () => {
  assert.equal(
    normalizeDesktopTargetUrl('https://m.youtube.com/watch?v=abc', true),
    'https://www.youtube.com/watch?v=abc'
  );
  assert.equal(
    normalizeDesktopTargetUrl('https://en.m.wikipedia.org/wiki/WebOS', true),
    'https://en.wikipedia.org/wiki/WebOS'
  );
  const errHtml = buildProxyErrorHtml(502, 'Unable to connect to site', 'ENOTFOUND bad.example', 'https://bad.example/', 'http://127.0.0.1:41234', 'tab-1');
  assert.ok(errHtml.includes('role="alert"'), 'Should render alert recovery card');
  assert.ok(errHtml.includes('id="retry-btn"'), 'Should render Try Again button');
  assert.ok(errHtml.includes('nivrok:back'), 'Should wire remote back handler');
});

test('rewriteHtmlDocument normalizes target="blank", adds Navigation API redirect guard, and avoids false adHint match on track substrings', () => {
  const out = rewriteHtmlDocument(
    '<html><head><title>Redirect Guard</title></head><body><a href="https://new.example.org/?utm=1" target="blank">Enter</a></body></html>',
    {
      finalUrl: 'https://hub.example.org/',
      proxyBaseUrl: 'http://127.0.0.1:41234',
      tabId: 'tab-1',
      incognito: false,
      desktop: true,
      tvScale: 1.2,
      blockPopups: true,
      cosmeticCss: '',
    }
  );
  assert.ok(!out.includes('target="blank"'), 'Non-underscore target="blank" should be normalized to _self');
  assert.ok(out.includes('target="_self"'), 'Normalized target should become _self');
  assert.ok(out.includes('navigation.addEventListener("navigate"'), 'Should install Navigation API guard against JS frame escapes');
  assert.ok(out.includes('destPath===curPath'), 'Navigation API guard should cancel same-URL self-reload loops');
  assert.ok(out.includes('tgt&&tgt!=="_self"'), 'Click handler should trap any non-_self target');
  assert.ok(!out.includes('|pixel|analytics|track/i'), 'adHint should not blindly match generic track/pixel substrings');
  assert.ok(out.includes('-webkit-user-drag:none'), 'Should disable native browser image/link dragging');
  assert.ok(out.includes('document.addEventListener("dragstart"'), 'Should cancel dragstart so movie card grids drag smoothly');
  assert.ok(out.includes('pointerdown'), 'Should handle PointerEvent dragging for TV Magic Remote');
  assert.ok(out.includes('unwrapRes'), 'Should unwrap /_nivrok/res responseURL & Response.url for HLS/DASH relative streams');
  assert.ok(out.includes('nivrok:video-state'), 'Should report active playing video state for fullscreen mode');
  assert.ok(out.includes('nivrok:video-fullscreen'), 'Should support toggling video fullscreen inside proxied pages');
});

test('filters still load on webOS 5/6 Node 8.12 (no fs.promises)', async () => {
  const fs = require('node:fs');
  const original = Object.getOwnPropertyDescriptor(fs, 'promises');
  Object.defineProperty(fs, 'promises', { value: undefined, configurable: true });
  try {
    const { FilterEngineLite } = require('./filterEngineLite.js');
    const stats = await new FilterEngineLite().compileFromDirAsync();
    assert.ok(stats.domainRuleCount > 40000, `expected 40k+ rules, got ${stats.domainRuleCount}`);
  } finally {
    Object.defineProperty(fs, 'promises', original);
  }
});

test('cookies drop SameSite=None/Secure for TV engines older than Chromium 89', () => {
  const { supportsLoopbackSecureCookies, clientChromeMajor } = require('./proxyServer.js');
  const webos5 = 'Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/68.0.3440.106 Safari/537.36 WebAppManager';
  const webos24 = 'Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/108.0.5359.211 Safari/537.36 WebAppManager';
  assert.equal(supportsLoopbackSecureCookies(webos5), false);
  assert.equal(supportsLoopbackSecureCookies(webos24), true);
  assert.equal(rewriteSetCookieHeader('SID=abc; Secure; SameSite=None', false), 'SID=abc; Path=/');
  assert.equal(rewriteSetCookieHeader('SID=abc; Secure; SameSite=None', true), 'SID=abc; Path=/; SameSite=None; Secure');
  // Sites are told the TV's real Chromium version so they serve bundles it can run.
  assert.equal(clientChromeMajor(webos5), 68);
  assert.equal(clientChromeMajor('curl/8'), 132);
});

test('POST /shields requires the per-launch control token; concurrent starts share one server', async () => {
  const proxy = createFilterProxyServer();
  const [a, b] = await Promise.all([proxy.start(), proxy.start()]);
  try {
    assert.equal(a.baseUrl, b.baseUrl, 'two quick starts must not open two servers');
    assert.ok(a.controlToken && a.controlToken.length >= 32);

    const body = JSON.stringify({ enabled: false });
    const denied = await fetch(`${a.baseUrl}/shields`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    assert.equal(denied.status, 403);
    assert.equal(proxy.getStats().shields.enabled, true, 'a page without the token must not turn shields off');

    const stats = await (await fetch(`${a.baseUrl}/stats`)).json();
    assert.equal(stats.controlToken, undefined, 'token must never be exposed over HTTP');

    const ok = await fetch(`${a.baseUrl}/shields`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Nivrok-Token': a.controlToken },
      body,
    });
    assert.equal(ok.status, 200);
    assert.equal(proxy.getStats().shields.enabled, false);
  } finally {
    await proxy.stop();
  }
});

test('server cookies are stored per site and stale/oversized 127.0.0.1 cookies get expired', () => {
  const { staleCookieExpiries, getDomainCookiePrefix } = require('./proxyServer.js');
  const yt = getDomainCookiePrefix('youtube.com');
  const bing = getDomainCookiePrefix('bing.com');
  assert.equal(rewriteSetCookieHeader('VISITOR=1; Path=/; HttpOnly', true, yt), `${yt}VISITOR=1; Path=/; HttpOnly; SameSite=None; Secure`);

  // Unprefixed leftovers from older builds are always expired; Nivrok's own and per-site cookies stay.
  const small = `__nivrok_tab=tab-1; ${yt}A=1; legacyJunk=xyz`;
  assert.deepEqual(staleCookieExpiries(small, yt, ''), ['legacyJunk=; Path=/; Max-Age=0']);

  // When the header gets too big (Node used to answer 431), other sites' cookies go too.
  const big = `__nivrok_tab=tab-1; ${yt}A=1; ${bing}B=${'x'.repeat(30 * 1024)}`;
  assert.deepEqual(staleCookieExpiries(big, yt, ''), [`${bing}B=; Path=/; Max-Age=0`]);
});

test('proxy accepts large Cookie headers instead of answering 431', async () => {
  const proxy = createFilterProxyServer();
  const info = await proxy.start();
  try {
    const res = await fetch(`${info.baseUrl}/health`, { headers: { Cookie: `junk=${'x'.repeat(40 * 1024)}` } });
    assert.equal(res.status, 200);
  } finally {
    await proxy.stop();
  }
});

test('proxy blocks private RFC1918 LAN targets, protects /stats recentEvents without token, gates DNS fallback, and clears proxy data/cookies', async () => {
  const proxy = createFilterProxyServer();
  const info = await proxy.start();
  try {
    // 1. SSRF / LAN targets must be rejected
    for (const lanTarget of [
      'http://192.168.1.1/admin',
      'http://10.0.0.1/',
      'http://172.16.0.5/',
      'http://169.254.169.254/latest/meta-data/',
    ]) {
      const lanRes = await fetch(`${info.baseUrl}/_nivrok/res?url=${encodeURIComponent(lanTarget)}`);
      assert.equal(lanRes.status, 400, `Expected LAN target ${lanTarget} to be blocked`);
    }

    // 2. Public DNS fallback defaults OFF and can only be toggled via authenticated /shields
    assert.equal(proxy.getStats().shields.allowPublicDnsFallback, false);
    const dnsSync = await fetch(`${info.baseUrl}/shields`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Nivrok-Token': info.controlToken },
      body: JSON.stringify({ allowPublicDnsFallback: true }),
    });
    assert.equal(dnsSync.status, 200);
    assert.equal(proxy.getStats().shields.allowPublicDnsFallback, true);

    // 3. Record blocked event -> unauthenticated /stats hides recentEvents URLs, token sees them
    proxy.recordClientBlocked('https://ad.example/banner.js', 'https://news.example/', 'ads');
    const unauthStats = await (await fetch(`${info.baseUrl}/stats`)).json();
    assert.equal(unauthStats.telemetry.totalBlocked, 1);
    assert.deepEqual(unauthStats.telemetry.recentEvents, []);

    const authStats = await (
      await fetch(`${info.baseUrl}/stats`, { headers: { 'X-Nivrok-Token': info.controlToken } })
    ).json();
    assert.equal(authStats.telemetry.recentEvents.length, 1);

    // 4. /_nivrok/clear-data and /_nivrok/clear-cookies require control token and clear telemetry + loopback cookies
    const denyClear = await fetch(`${info.baseUrl}/_nivrok/clear-data`, { method: 'POST' });
    assert.equal(denyClear.status, 403);

    const okClear = await fetch(`${info.baseUrl}/_nivrok/clear-data`, {
      method: 'POST',
      headers: { 'X-Nivrok-Token': info.controlToken },
    });
    assert.equal(okClear.status, 200);
    assert.equal(proxy.getStats().telemetry.totalBlocked, 0);

    const cookieClear = await fetch(`${info.baseUrl}/_nivrok/clear-cookies`, {
      method: 'POST',
      headers: {
        'X-Nivrok-Token': info.controlToken,
        Cookie: '__nvdc_1234_sid=abc; __nivrok_tab=tab-1',
      },
    });
    assert.equal(cookieClear.status, 200);
    const setCookies = cookieClear.headers.getSetCookie ? cookieClear.headers.getSetCookie() : [];
    assert.ok(setCookies.some((c) => c.startsWith('__nvdc_1234_sid=; Path=/; Max-Age=0')));
  } finally {
    await proxy.stop();
  }
});

test('detectSearchBotChallengeHtml replaces blank bot-check search pages with DuckDuckGo fallback card', () => {
  const braveHtml = detectSearchBotChallengeHtml(
    'https://search.brave.com/search?q=lg+webos+tv',
    429,
    '<html><body>Your request has been flagged as being suspicious and Brave Search decided to schedule a captcha for you.</body></html>',
    'http://127.0.0.1:45555',
    'tab-1'
  );
  assert.ok(braveHtml && braveHtml.includes('Brave Search requires verification on TV'));
  assert.ok(braveHtml.includes('Search with DuckDuckGo'));
  assert.ok(braveHtml.includes('html.duckduckgo.com'));
  assert.ok(braveHtml.includes('lg%20webos%20tv') || braveHtml.includes('lg+webos+tv'));

  const startpageHtml = detectSearchBotChallengeHtml(
    'https://www.startpage.com/do/search?q=smart+tv',
    200,
    '<html><body>Verifying your request... Anubis could not load its JavaScript.</body></html>',
    'http://127.0.0.1:45555',
    'tab-1'
  );
  assert.ok(startpageHtml && startpageHtml.includes('Startpage requires verification on TV'));

  const normalHtml = detectSearchBotChallengeHtml(
    'https://html.duckduckgo.com/html/?q=lg+webos+tv',
    200,
    '<html><body><div>Normal results</div></body></html>',
    'http://127.0.0.1:45555',
    'tab-1'
  );
  assert.equal(normalHtml, null);
});

test('rewriteHtmlDocument injects visible D-Pad focus CSS and spatial navigation script for websites', () => {
  const html = '<!doctype html><html><head><title>HDHub4u Test</title></head><body><a href="/m1">Movie 1</a><button>Play</button></body></html>';
  const rewritten = rewriteHtmlDocument(html, {
    finalUrl: 'https://example.org/',
    proxyBaseUrl: 'http://127.0.0.1:45555',
    tabId: 'tab-1',
    incognito: false,
    desktop: true,
    tvScale: 1,
    modernCookies: true,
    blockPopups: true,
  });
  assert.ok(rewritten.includes('[data-nivrok-dpad="true"]'));
  assert.ok(rewritten.includes('findNextWebTarget'));
  assert.ok(rewritten.includes('getWebFocusables'));
  assert.ok(rewritten.includes('nivrok:focus-topbar'));
  assert.ok(rewritten.includes('nivrok:dpad-key'));
  assert.ok(rewritten.includes('openSelectEl'));

  const ddgRewritten = rewriteHtmlDocument(
    '<html><body><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.org%2Fwatch%3Fv%3D1&amp;rut=abc">Result</a></body></html>',
    {
      finalUrl: 'https://html.duckduckgo.com/html/?q=test',
      proxyBaseUrl: 'http://127.0.0.1:45555',
      tabId: 'tab-1',
      incognito: false,
      desktop: true,
      tvScale: 1,
      modernCookies: true,
      blockPopups: true,
    }
  );
  assert.ok(!ddgRewritten.includes('duckduckgo.com%2Fl%2F'), 'DDG /l/ redirect should be unwrapped');
  assert.ok(ddgRewritten.includes(encodeURIComponent('https://example.org/watch?v=1')));

  const errHtml = detectSearchBotChallengeHtml(
    'https://www.google.com/sorry/index?continue=https%3A%2F%2Fwww.google.com%2Fsearch%3Fq%3Dhdhub&q=EgRnpCaptchaToken',
    429,
    '<html><body>Please click here if you are not redirected within a few seconds</body></html>',
    'http://127.0.0.1:45555',
    'tab-1'
  );
  assert.ok(errHtml && errHtml.includes('nivrok:dpad-key') && errHtml.includes('handleErrDpad'));
  assert.ok(errHtml.includes('html.duckduckgo.com%2Fhtml%2F%3Fq%3Dhdhub'));
});
