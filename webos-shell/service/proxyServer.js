'use strict';

const dns = require('dns');
const http = require('http');
const https = require('https');
let http2 = null;
try {
  http2 = require('http2');
} catch (err) {
  http2 = null;
}
const url = require('url');
const zlib = require('zlib');
const { FilterEngineLite, extractHost, isHostShieldsEnabled } = require('./filterEngineLite');

const MAX_REDIRECTS = 5;
const MAX_HTML_BYTES = 4096 * 1024;
const MAX_CSS_BYTES = 1024 * 1024;
const DNS_CACHE_TTL_MS = 5 * 60 * 1000;

const dnsCache = new Map();
const fallbackResolver = new dns.Resolver();
try {
  fallbackResolver.setServers(['1.1.1.1', '8.8.8.8', '9.9.9.9']);
} catch (err) {}

function isDisallowedIpAddress(rawIp) {
  if (!rawIp || typeof rawIp !== 'string') return false;
  let ip = rawIp.trim().toLowerCase();
  if (ip.startsWith('[') && ip.endsWith(']')) ip = ip.slice(1, -1);
  if (ip.indexOf('::ffff:') === 0) ip = ip.slice(7);

  if (ip === '::' || ip === '::1') return true;
  if (/^(?:fc|fd)[0-9a-f]{2}:/i.test(ip) || /^fe[89ab][0-9a-f]:/i.test(ip)) return true;

  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return false;
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function resolveHostIPv4(hostname, callback, allowPublicFallback) {
  if (!hostname) {
    callback(new Error('Empty hostname'));
    return;
  }
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)) {
    if (isDisallowedIpAddress(hostname)) {
      callback(new Error('Disallowed private/loopback IP target'));
      return;
    }
    callback(null, hostname, 4);
    return;
  }
  const key = hostname.toLowerCase();
  const cached = dnsCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    if (isDisallowedIpAddress(cached.address)) {
      dnsCache.delete(key);
      callback(new Error('Disallowed resolved private/loopback IP'));
      return;
    }
    callback(null, cached.address, 4);
    return;
  }

  let finished = false;
  let headStartTimer = null;
  let lastErr = null;
  let pending = allowPublicFallback ? 2 : 1;

  function done(err, addr) {
    if (finished) return;
    if (!err && addr) {
      if (isDisallowedIpAddress(addr)) {
        finished = true;
        if (headStartTimer) clearTimeout(headStartTimer);
        callback(new Error('Disallowed private/loopback IP target'));
        return;
      }
      finished = true;
      if (headStartTimer) clearTimeout(headStartTimer);
      if (dnsCache.size > 512) dnsCache.clear();
      dnsCache.set(key, { address: addr, expiresAt: Date.now() + DNS_CACHE_TTL_MS });
      callback(null, addr, 4);
      return;
    }
    if (err) lastErr = err;
    pending -= 1;
    if (pending <= 0) {
      finished = true;
      if (headStartTimer) clearTimeout(headStartTimer);
      callback(lastErr || new Error('DNS lookup failed for ' + hostname));
    }
  }

  dns.lookup(key, { family: 4 }, function (err, address) {
    done(err, address);
  });

  // Race public resolvers ONLY if user explicitly opted into Public DNS Fallback and OS DNS takes >220ms
  if (allowPublicFallback) {
    headStartTimer = setTimeout(function () {
      if (finished) return;
      fallbackResolver.resolve4(key, function (fbErr, addrs) {
        done(fbErr, Array.isArray(addrs) && addrs.length > 0 ? addrs[0] : null);
      });
    }, 220);
  }
}

function cachedLookup(hostname, options, callback) {
  let cb = callback;
  let opts = options;
  if (typeof opts === 'function') {
    cb = opts;
    opts = {};
  }
  resolveHostIPv4(hostname, function (err, address, family) {
    if (opts && opts.all) {
      cb(err, err ? [] : [{ address, family: family || 4 }]);
    } else {
      cb(err, address, family || 4);
    }
  });
}

const sharedHttpAgent = new http.Agent({
  keepAlive: true,
  keepAliveMsecs: 30000,
  maxSockets: 48,
  maxFreeSockets: 16,
  scheduling: 'lifo',
  lookup: cachedLookup,
});

const sharedHttpsAgent = new https.Agent({
  keepAlive: true,
  keepAliveMsecs: 30000,
  maxSockets: 48,
  maxFreeSockets: 16,
  scheduling: 'lifo',
  lookup: cachedLookup,
});

const STRIP_RESPONSE_HEADERS = new Set([
  'x-frame-options',
  'content-security-policy',
  'content-security-policy-report-only',
  'x-content-security-policy',
  'x-webkit-csp',
  'cross-origin-embedder-policy',
  'cross-origin-opener-policy',
  'cross-origin-resource-policy',
  'strict-transport-security',
  'transfer-encoding',
  'connection',
]);

function isLoopbackHost(host) {
  if (!host) return false;
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0' || h === '::1') return true;
  if (h.endsWith('.localhost') || h.endsWith('.local')) return true;
  return isDisallowedIpAddress(h);
}

function isAllowedUpstreamUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const lower = rawUrl.trim().toLowerCase();
  if (!lower.startsWith('http://') && !lower.startsWith('https://')) return false;
  const parsed = url.parse(rawUrl);
  if (!parsed || !parsed.hostname) return false;
  if (isLoopbackHost(parsed.hostname)) return false;
  return true;
}

function toBrowserCookieName(name) {
  const s = String(name || '');
  if (s.indexOf('__Secure-') === 0) return '__nvsec_' + s.slice(9);
  if (s.indexOf('__Host-') === 0) return '__nvhost_' + s.slice(7);
  return s;
}

function toUpstreamCookieName(name) {
  const s = String(name || '');
  if (s.indexOf('__nvsec_') === 0) return '__Secure-' + s.slice(8);
  if (s.indexOf('__nvhost_') === 0) return '__Host-' + s.slice(9);
  return s;
}

// Cookies on http://127.0.0.1 inside the file:// app frame:
//  - Chromium >= 89 accepts `Secure` on loopback, so `SameSite=None; Secure` works.
//  - Chromium 51-66 (webOS 4.x = Chromium 53) rejects any cookie marked SameSite=None.
//  - Chromium < 89 (webOS 5.x/6.x/22 = Chromium 68/79/87) rejects `Secure` cookies set over http,
//    and SameSite=None without Secure is rejected from Chromium 80.
// So on every pre-89 engine the only cookie that sticks is one without SameSite/Secure.
function supportsLoopbackSecureCookies(userAgent) {
  const m = /Chrom(?:e|ium)\/(\d+)/.exec(String(userAgent || ''));
  if (!m) return true;
  return Number(m[1]) >= 89;
}

function cookieContextAttrs(modernCookies) {
  return modernCookies === false ? '' : '; SameSite=None; Secure';
}

const SPOOF_CHROME_MAJOR = 132;
function clientChromeMajor(userAgent) {
  const m = /Chrom(?:e|ium)\/(\d+)/.exec(String(userAgent || ''));
  const n = m ? Number(m[1]) : 0;
  return n >= 38 && n < SPOOF_CHROME_MAJOR ? n : SPOOF_CHROME_MAJOR;
}

// Every proxied site shares the 127.0.0.1 cookie jar in the TV browser. Server cookies are
// therefore stored under a per-site name prefix (`__nvdc_<hash>_`), which the document.cookie
// shim and buildJarCookieHeader already use: a site only ever sees its own cookies again.
const COOKIE_HEADER_SOFT_LIMIT = 24 * 1024;

/**
 * Set-Cookie values that delete cookies we no longer want in the 127.0.0.1 jar:
 * unprefixed leftovers from older Nivrok builds (they were never read back and bloated every
 * request until Node answered 431), and, once the header grows too large, other sites' cookies.
 */
function staleCookieExpiries(cookieHeader, keepPrefix, ctxAttrs) {
  const header = String(cookieHeader || '');
  if (!header) return [];
  const oversized = header.length > COOKIE_HEADER_SOFT_LIMIT;
  const names = Object.keys(parseRequestCookies(header));
  const out = [];
  for (let i = 0; i < names.length && out.length < 120; i += 1) {
    const name = names[i];
    if (name.indexOf('__nivrok_') === 0) continue;
    if (name.indexOf('__nvdc_') === 0) {
      if (!oversized || (keepPrefix && name.indexOf(keepPrefix) === 0)) continue;
    }
    out.push(name + '=; Path=/; Max-Age=0' + (ctxAttrs || ''));
  }
  return out;
}

function rewriteCookieAssignment(rawCookie, modernCookies, domPrefix) {
  if (!rawCookie || typeof rawCookie !== 'string') return null;
  const parts = rawCookie.split(';').map(function (p) {
    return p.trim();
  });
  const first = parts[0];
  const eq = first ? first.indexOf('=') : -1;
  if (eq <= 0) return null;

  const mappedName = (domPrefix || '') + toBrowserCookieName(first.slice(0, eq).trim());
  const val = first.slice(eq + 1);
  const kept = [mappedName + '=' + val];
  let hasPath = false;
  for (let i = 1; i < parts.length; i += 1) {
    const attr = parts[i];
    if (!attr) continue;
    const lower = attr.toLowerCase();
    if (
      lower.startsWith('domain=') ||
      lower === 'secure' ||
      lower === 'partitioned' ||
      lower.startsWith('samesite=')
    ) {
      continue;
    }
    if (lower.startsWith('path=')) {
      hasPath = true;
      kept.push('Path=/');
      continue;
    }
    kept.push(attr);
  }
  if (!hasPath) kept.push('Path=/');
  // Chrome treats 127.0.0.1 inside a file:// parent iframe as third-party:
  // SameSite=Lax/Strict is rejected, while SameSite=None; Secure succeeds on 127.0.0.1 (Chromium 89+).
  // Older TV engines drop such cookies, so they get plain cookies instead (see supportsLoopbackSecureCookies).
  if (modernCookies !== false) {
    kept.push('SameSite=None');
    kept.push('Secure');
  }
  return kept.join('; ');
}

function rewriteSetCookieHeader(rawCookie, modernCookies, domPrefix) {
  return rewriteCookieAssignment(rawCookie, modernCookies, domPrefix);
}

function getCookieDomainKey(host) {
  if (!host) return '';
  const parts = host.toLowerCase().split('.').filter(Boolean);
  if (parts.length <= 2) return host.toLowerCase();
  return parts.slice(-2).join('.');
}

function getDomainCookiePrefix(domainKey) {
  let h = 0;
  const s = String(domainKey || '');
  for (let i = 0; i < s.length; i += 1) {
    h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  }
  return '__nvdc_' + (h >>> 0).toString(36) + '_';
}

function parseRequestCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  const parts = String(cookieHeader).split(';');
  for (let i = 0; i < parts.length; i += 1) {
    const item = parts[i].trim();
    const eq = item.indexOf('=');
    if (eq > 0) {
      out[item.slice(0, eq).trim()] = item.slice(eq + 1).trim();
    }
  }
  return out;
}

function encodeOriginToken(origin) {
  return Buffer.from(String(origin || ''), 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function decodeOriginToken(token) {
  if (!token) return null;
  try {
    let b64 = String(token).replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4 !== 0) b64 += '=';
    const decoded = Buffer.from(b64, 'base64').toString('utf8');
    return isAllowedUpstreamUrl(decoded + '/') ? decoded : null;
  } catch (err) {
    return null;
  }
}

function isSameOriginUrl(rawTarget, baseOrigin) {
  try {
    const resolved = url.resolve(baseOrigin + '/', rawTarget);
    const parsed = url.parse(resolved);
    const originParsed = url.parse(baseOrigin);
    return (
      Boolean(parsed && originParsed) &&
      parsed.protocol === originParsed.protocol &&
      parsed.host === originParsed.host
    );
  } catch (err) {
    return false;
  }
}

function normalizeDesktopTargetUrl(rawTarget, desktop) {
  if (!desktop || !rawTarget) return rawTarget;
  try {
    const parsed = url.parse(rawTarget, true);
    if (!parsed || !parsed.hostname) return rawTarget;
    const host = parsed.hostname.toLowerCase();
    let nextHost = host;
    if (host === 'm.youtube.com' || host === 'mobile.youtube.com') {
      nextHost = 'www.youtube.com';
    } else if (/^[a-z-]{2,8}\.m\.wikipedia\.org$/.test(host)) {
      nextHost = host.replace('.m.wikipedia.org', '.wikipedia.org');
    } else if (host === 'm.facebook.com' || host === 'mobile.facebook.com') {
      nextHost = 'www.facebook.com';
    } else if (host.startsWith('mobile.') && host.length > 7) {
      nextHost = 'www.' + host.slice(7);
    } else if (host.startsWith('m.') && host !== 'm.me' && host.split('.').length === 3) {
      nextHost = 'www.' + host.slice(2);
    }
    if (nextHost === host) return rawTarget;
    parsed.host = parsed.port ? nextHost + ':' + parsed.port : nextHost;
    parsed.hostname = nextHost;
    if (nextHost === 'www.youtube.com' && parsed.query && parsed.query.app === 'm') {
      delete parsed.query.app;
      delete parsed.search;
    }
    return url.format(parsed);
  } catch (err) {
    return rawTarget;
  }
}

function decodeHtmlAttrEntities(str) {
  return String(str || '')
    .replace(/&amp;/gi, '&')
    .replace(/&#38;/g, '&')
    .replace(/&#x26;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

function buildNavHref(proxyBaseUrl, rawTarget, baseUrl, tabId, incognito, desktop, tvScale) {
  if (!rawTarget) return rawTarget;
  const decoded = decodeHtmlAttrEntities(rawTarget);
  const trimmed = decoded.trim();
  if (
    !trimmed ||
    trimmed.startsWith('#') ||
    /^(javascript:|data:|blob:|mailto:|tel:|sms:|about:|nivrok:\/\/)/i.test(trimmed)
  ) {
    return rawTarget;
  }
  if (trimmed.indexOf(proxyBaseUrl + '/_nivrok/') === 0 || trimmed.indexOf(proxyBaseUrl + '/proxy?') === 0) {
    return trimmed;
  }
  let resolved;
  try {
    resolved = url.resolve(baseUrl, trimmed);
  } catch (err) {
    return rawTarget;
  }
  if (!resolved.startsWith('http://') && !resolved.startsWith('https://')) {
    return rawTarget;
  }
  // Unwrap DuckDuckGo /l/?uddg=... redirect links directly to their clean target URL
  try {
    const ddgParsed = new URL(resolved);
    if (
      (ddgParsed.hostname === 'duckduckgo.com' || ddgParsed.hostname.endsWith('.duckduckgo.com')) &&
      (ddgParsed.pathname === '/l/' || ddgParsed.pathname === '/l')
    ) {
      const uddg = ddgParsed.searchParams.get('uddg');
      if (uddg && (uddg.startsWith('http://') || uddg.startsWith('https://'))) {
        resolved = uddg;
      }
    }
  } catch (e) {
    // Keep resolved URL
  }
  resolved = normalizeDesktopTargetUrl(resolved, desktop);
  const baseParsed = url.parse(baseUrl);
  const resParsed = url.parse(resolved);
  // Keep same-origin relative paths intact so SPAs retain real pathname/search
  if (baseParsed && resParsed && resParsed.protocol === baseParsed.protocol && resParsed.host === baseParsed.host) {
    return resParsed.path || '/';
  }
  const params = ['url=' + encodeURIComponent(resolved)];
  if (tabId) params.push('tabId=' + encodeURIComponent(tabId));
  if (incognito) params.push('incognito=1');
  params.push(desktop ? 'desktop=1' : 'desktop=0');
  if (tvScale && tvScale !== 1) params.push('scale=' + encodeURIComponent(String(tvScale)));
  return proxyBaseUrl + '/_nivrok/go?' + params.join('&');
}

function buildResourceHref(proxyBaseUrl, rawTarget, baseUrl, tabId, incognito, desktop, opts) {
  if (!rawTarget) return rawTarget;
  const trimmed = decodeHtmlAttrEntities(rawTarget).trim();
  if (
    !trimmed ||
    trimmed.startsWith('#') ||
    /^(javascript:|data:|blob:|mailto:|tel:|sms:|about:|nivrok:\/\/)/i.test(trimmed)
  ) {
    return rawTarget;
  }
  if (trimmed.indexOf(proxyBaseUrl + '/_nivrok/') === 0 || trimmed.indexOf(proxyBaseUrl + '/proxy?') === 0) {
    return rawTarget;
  }
  let resolved;
  try {
    resolved = url.resolve(baseUrl, trimmed);
  } catch (err) {
    return rawTarget;
  }
  if (!resolved.startsWith('http://') && !resolved.startsWith('https://')) {
    return rawTarget;
  }
  const o = opts || {};
  if (o.filterEngine && o.shields) {
    const decision = o.filterEngine.evaluate(resolved, baseUrl, o.shields, Boolean(o.isScript));
    if (decision && decision.blocked) {
      if (typeof o.onBlocked === 'function') o.onBlocked(resolved, baseUrl, decision);
      return proxyBaseUrl + '/_nivrok/blocked';
    }
  }
  const baseParsed = url.parse(baseUrl);
  const resParsed = url.parse(resolved);
  if (baseParsed && resParsed && resParsed.protocol === baseParsed.protocol && resParsed.host === baseParsed.host) {
    return resParsed.path || '/';
  }
  // Allow cross-origin images, media, fonts, stylesheets, and static scripts to load
  // directly over Chrome's HTTP/2+3 C++ network stack + disk cache rather than saturating Node.
  if (o.directStatic) {
    return resolved;
  }
  const params = ['url=' + encodeURIComponent(resolved)];
  if (tabId) params.push('tabId=' + encodeURIComponent(tabId));
  if (incognito) params.push('incognito=1');
  params.push(desktop ? 'desktop=1' : 'desktop=0');
  params.push('referer=' + encodeURIComponent(baseUrl));
  return proxyBaseUrl + '/_nivrok/res?' + params.join('&');
}

function rewriteCssUrls(css, baseUrl, proxyBaseUrl, tabId, incognito, desktop) {
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, function (match, quote, inner) {
    const trimmed = String(inner || '').trim();
    if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('#')) {
      return match;
    }
    const rewritten = buildResourceHref(proxyBaseUrl, trimmed, baseUrl, tabId, incognito, desktop);
    const q = quote || '"';
    return 'url(' + q + rewritten + q + ')';
  });
}

function rewriteSrcset(srcset, baseUrl, proxyBaseUrl, tabId, incognito, desktop, opts) {
  return srcset
    .split(',')
    .map(function (item) {
      const trimmed = item.trim();
      if (!trimmed) return item;
      const parts = trimmed.split(/\s+/);
      parts[0] = buildResourceHref(proxyBaseUrl, parts[0], baseUrl, tabId, incognito, desktop, opts);
      return parts.join(' ');
    })
    .join(', ');
}

function escapeHtmlText(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildProxyErrorHtml(statusCode, title, detail, targetUrl, proxyBaseUrl, tabId, extraActionHtml) {
  const retryHref =
    proxyBaseUrl +
    '/_nivrok/go?url=' +
    encodeURIComponent(targetUrl) +
    (tabId ? '&tabId=' + encodeURIComponent(tabId) : '') +
    '&desktop=1';
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + escapeHtmlText(title) + ' - Nivrok</title>' +
    '<style>*{box-sizing:border-box;margin:0;padding:0}' +
    'body{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:32px;background:#0B0C0E;color:#F4F6F9;font-family:system-ui,-apple-system,sans-serif}' +
    '.card{max-width:680px;width:100%;padding:28px;border-radius:18px;background:#14161A;border:1px solid #24272E}' +
    '.badge{display:inline-block;padding:5px 12px;border-radius:999px;font-size:13px;font-weight:700;background:rgba(255,77,0,.16);color:#FF7A42;margin-bottom:14px}' +
    'h1{font-size:26px;line-height:1.25;margin-bottom:10px}' +
    '.url{font-size:14px;color:#A1A8B5;word-break:break-all;margin-bottom:10px}' +
    '.detail{font-family:monospace;font-size:13px;color:#FCA5A5;background:#101216;border:1px solid #24272E;border-radius:10px;padding:12px;margin-bottom:20px;word-break:break-word}' +
    '.actions{display:flex;gap:12px;flex-wrap:wrap}' +
    'button{min-height:46px;padding:0 22px;border-radius:10px;border:1px solid #323741;background:#1A1D23;color:#F4F6F9;font-size:15px;font-weight:600;cursor:pointer}' +
    'button.primary{background:#FF4D00;border-color:#FF4D00;color:#fff}' +
    'button:focus-visible,[data-nivrok-dpad="true"]{outline:3px solid #FF4D00!important;outline-offset:3px!important;box-shadow:0 0 0 4px rgba(255,77,0,.28)!important}' +
    '</style></head><body><main class="card" role="alert">' +
    '<div class="badge">HTTP ' + escapeHtmlText(statusCode) + '</div>' +
    '<h1>' + escapeHtmlText(title) + '</h1>' +
    '<p class="url">' + escapeHtmlText(targetUrl) + '</p>' +
    '<div class="detail">' + escapeHtmlText(detail) + '</div>' +
    '<div class="actions">' +
    (extraActionHtml || '') +
    '<button id="retry-btn"' +
    (extraActionHtml ? '' : ' class="primary"') +
    ' type="button" onclick="location.assign(' + JSON.stringify(retryHref) + ')">Try Again</button>' +
    '<button type="button" onclick="if(window.parent&&window.parent!==window){window.parent.postMessage({type:\'nivrok:back\'},\'*\');}else{history.back();}">Go Back</button>' +
    '<button type="button" onclick="if(window.parent&&window.parent!==window){window.parent.postMessage({type:\'nivrok:open-url\',url:\'nivrok://home\'},\'*\');}">Home</button>' +
    '</div></main><script>' +
    '(function(){' +
    'var btns=Array.prototype.slice.call(document.querySelectorAll(".actions button"));' +
    'var activeIdx=0;' +
    'function setBtn(i){if(!btns.length)return;activeIdx=Math.max(0,Math.min(btns.length-1,i));for(var j=0;j<btns.length;j++){btns[j].removeAttribute("data-nivrok-dpad");}var b=btns[activeIdx];b.setAttribute("data-nivrok-dpad","true");try{b.focus();}catch(e){}}' +
    'var focusBtn=document.getElementById("primary-action-btn")||document.getElementById("retry-btn");' +
    'if(focusBtn&&btns.indexOf(focusBtn)>=0){setBtn(btns.indexOf(focusBtn));}else{setBtn(0);}' +
    'function handleErrDpad(key,keyCode){' +
      'if(!btns.length)return false;' +
      'if(key==="ArrowLeft"){setBtn(activeIdx>0?activeIdx-1:0);return true;}' +
      'if(key==="ArrowRight"){setBtn(activeIdx<btns.length-1?activeIdx+1:btns.length-1);return true;}' +
      'if(key==="ArrowDown"){setBtn(activeIdx);return true;}' +
      'if(key==="ArrowUp"){if(window.parent&&window.parent!==window){window.parent.postMessage({type:"nivrok:focus-topbar"},"*");}return true;}' +
      'if(key==="Enter"||keyCode===13){var b=btns[activeIdx]||document.activeElement;if(b&&b.click)b.click();return true;}' +
      'return false;' +
    '}' +
    'window.addEventListener("message",function(ev){var d=ev&&ev.data;if(!d||typeof d!=="object")return;if(d.type==="nivrok:dpad-key"){handleErrDpad(d.key,d.keyCode);}else if(d.type==="nivrok:focus-content"){setBtn(activeIdx);}});' +
    'window.addEventListener("keydown",function(e){if(e.key==="GoBack"||e.key==="BrowserBack"||e.key==="Escape"||e.keyCode===461){e.preventDefault();if(window.parent&&window.parent!==window)window.parent.postMessage({type:"nivrok:back"},"*");return;}if(handleErrDpad(e.key,e.keyCode)){e.preventDefault();}},true);' +
    '})();' +
    '</script></body></html>'
  );
}

function extractBotChallengeFallback(targetUrl, statusCode, html) {
  if (!targetUrl || !html) return null;
  let parsed = null;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  let engineLabel = null;
  if (
    host === 'search.brave.com' &&
    (statusCode === 429 || /scheduled a captcha|flagged as being suspicious|verify you are human/i.test(html))
  ) {
    engineLabel = 'Brave Search';
  } else if (
    (host === 'www.startpage.com' || host === 'startpage.com') &&
    (statusCode === 503 || statusCode === 429 || /Anubis could not load|Verifying your request|Making sure you/i.test(html))
  ) {
    engineLabel = 'Startpage';
  } else if (
    (host === 'www.google.com' || host === 'google.com') &&
    (parsed.pathname.indexOf('/sorry') === 0 ||
      /Please click here if you are not redirected within a few seconds|unusual traffic/i.test(html))
  ) {
    engineLabel = 'Google Search';
  }
  if (!engineLabel) return null;

  let query = (parsed.searchParams.get('q') || '').trim();
  if (parsed.pathname.indexOf('/sorry') === 0) {
    const cont = parsed.searchParams.get('continue');
    if (cont) {
      try {
        query = (new URL(cont).searchParams.get('q') || '').trim();
      } catch (e) {
        query = '';
      }
    } else {
      query = '';
    }
  }
  const ddgTarget = query
    ? 'https://html.duckduckgo.com/html/?q=' + encodeURIComponent(query)
    : 'https://html.duckduckgo.com/html/';
  return { engineLabel, query, ddgTarget };
}

function detectSearchBotChallengeHtml(targetUrl, statusCode, html, proxyBaseUrl, tabId) {
  const info = extractBotChallengeFallback(targetUrl, statusCode, html);
  if (!info) return null;
  const { engineLabel, ddgTarget } = info;
  const ddgHref =
    proxyBaseUrl +
    '/_nivrok/go?url=' +
    encodeURIComponent(ddgTarget) +
    (tabId ? '&tabId=' + encodeURIComponent(tabId) : '') +
    '&desktop=1';
  const extraAction =
    '<button id="primary-action-btn" class="primary" type="button" onclick="location.assign(' +
    JSON.stringify(ddgHref) +
    ')">Search with DuckDuckGo</button>';
  const detail =
    engineLabel +
    ' returned a TV/proxy anti-bot verification challenge (HTTP ' +
    statusCode +
    ') that cannot run inside the TV viewport. Use DuckDuckGo HTML below for instant TV results, or retry.';
  return buildProxyErrorHtml(
    statusCode,
    engineLabel + ' requires verification on TV',
    detail,
    targetUrl,
    proxyBaseUrl,
    tabId,
    extraAction
  );
}

function renderYouTubeEmbedPage(videoId, proxyBaseUrl, tabId) {
  const safeId = /^[a-zA-Z0-9_-]{11}$/.test(String(videoId || '')) ? String(videoId) : '';
  const safeTab = JSON.stringify(tabId || '');
  const safeProxy = JSON.stringify(proxyBaseUrl || '');
  const embedSrc =
    'https://www.youtube.com/embed/' +
    encodeURIComponent(safeId) +
    '?autoplay=1&rel=0&playsinline=1&enablejsapi=1';

  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="referrer" content="strict-origin-when-cross-origin">' +
    '<link rel="dns-prefetch" href="https://www.youtube.com">' +
    '<link rel="dns-prefetch" href="https://i.ytimg.com">' +
    '<link rel="dns-prefetch" href="https://googlevideo.com">' +
    '<link rel="preconnect" href="https://www.youtube.com" crossorigin>' +
    '<link rel="preconnect" href="https://i.ytimg.com" crossorigin>' +
    '<link rel="preconnect" href="https://www.gstatic.com" crossorigin>' +
    '<title>YouTube - Nivrok</title>' +
    '<style>*{box-sizing:border-box;margin:0;padding:0}html,body{width:100%;height:100%;background:#0B0C0E;overflow:hidden;font-family:system-ui,-apple-system,sans-serif;color:#F4F6F9}' +
    'iframe{width:100%;height:100%;border:0;display:block}' +
    '.err-box{position:fixed;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#0B0C0E;padding:24px;text-align:center}' +
    '.err-box.show{display:flex}.btn{padding:12px 24px;border-radius:999px;border:0;background:#FF4D00;color:#fff;font-size:1rem;font-weight:700;cursor:pointer}' +
    '</style></head><body>' +
    '<iframe id="yt-frame" src="' + embedSrc + '" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>' +
    '<div id="err-box" class="err-box"><h2>Video owner disabled external embedding</h2><p style="color:#A1A8B5">Opening full YouTube page inside Nivrok...</p>' +
    '<button id="open-yt" class="btn" type="button">Watch on Full YouTube</button></div>' +
    '<script>(function(){' +
    'var vid=' + JSON.stringify(safeId) + ';var tabId=' + safeTab + ';var proxy=' + safeProxy + ';' +
    'function openFull(){' +
      'var target="https://www.youtube.com/watch?v="+encodeURIComponent(vid);' +
      'if(window.parent&&window.parent!==window){window.parent.postMessage({type:"nivrok:force-proxy-url",tabId:tabId,url:target},"*");}' +
      'else{location.href=proxy+"/_nivrok/go?url="+encodeURIComponent(target);}' +
    '}' +
    'document.getElementById("yt-frame").addEventListener("load",function(){' +
      'try{if(window.parent&&window.parent!==window){' +
        'window.parent.postMessage({type:"nivrok:page-stage",tabId:tabId,stage:"visually-ready"},"*");' +
        'window.parent.postMessage({type:"nivrok:video-state",tabId:tabId,active:true},"*");' +
      '}}catch(e){}' +
    '});' +
    'document.getElementById("open-yt").addEventListener("click",openFull);' +
    'function handleYtDpad(key,keyCode){' +
      'var errShown=document.getElementById("err-box").classList.contains("show");' +
      'if(key==="ArrowUp"){if(window.parent&&window.parent!==window){window.parent.postMessage({type:"nivrok:focus-topbar"},"*");}return true;}' +
      'if(errShown&&(key==="Enter"||keyCode===13)){openFull();return true;}' +
      'return false;' +
    '}' +
    'window.addEventListener("message",function(ev){' +
      'var d=ev&&ev.data;' +
      'if(d&&typeof d==="object"){' +
        'if(d.type==="nivrok:dpad-key"){handleYtDpad(d.key,d.keyCode);}' +
        'else if(d.type==="nivrok:focus-content"){var b=document.getElementById("open-yt");if(document.getElementById("err-box").classList.contains("show")&&b){try{b.focus();}catch(e){}}}' +
        'return;' +
      '}' +
      'if(!ev||typeof ev.data!=="string"||ev.data[0]!=="{")return;' +
      'try{var p=JSON.parse(ev.data);if(p&&p.event==="onError"&&(p.info===101||p.info===150||p.info===153)){' +
        'document.getElementById("yt-frame").style.display="none";' +
        'document.getElementById("err-box").classList.add("show");' +
        'try{document.getElementById("open-yt").focus();}catch(e){}' +
      '}}catch(e){}' +
    '});' +
    'window.addEventListener("keydown",function(e){' +
      'if(e.key==="Escape"||e.key==="GoBack"||e.key==="BrowserBack"||e.keyCode===461){' +
        'e.preventDefault();' +
        'if(window.parent&&window.parent!==window){window.parent.postMessage({type:"nivrok:back"},"*");}' +
        'return;' +
      '}' +
      'if(handleYtDpad(e.key,e.keyCode)){e.preventDefault();}' +
    '},true);' +
    '})();</script></body></html>'
  );
}

function buildInjectedBridgeScript(opts) {
  const safeBase = JSON.stringify(opts.finalUrl);
  const safeProxy = JSON.stringify(opts.proxyBaseUrl);
  const safeTabId = JSON.stringify(opts.tabId || '');
  const safeIncognito = opts.incognito ? 'true' : 'false';
  const safeDesktop = opts.desktop ? 'true' : 'false';
  const safeScale = Number(opts.tvScale) > 0 ? Number(opts.tvScale) : 1;
  const blockPopups = opts.blockPopups ? 'true' : 'false';
  const safeDomTag = JSON.stringify(getDomainCookiePrefix(getCookieDomainKey(extractHost(opts.finalUrl))));

  return (
    '<script id="nivrok-webos-runtime">(function(){' +
    'var __ORIGIN_URL=' + safeBase + ';' +
    'var __ORIGIN_OBJ=new URL(__ORIGIN_URL);' +
    'var __PROXY_BASE=' + safeProxy + ';' +
    'var __TAB_ID=' + safeTabId + ';' +
    'var __INCOG=' + safeIncognito + ';' +
    'var __DESKTOP=' + safeDesktop + ';' +
    'var __TV_SCALE=' + safeScale + ';' +
    'var __BLOCK_POPUPS=' + blockPopups + ';' +
    'var __DOM_TAG=' + safeDomTag + ';' +
    'function toGo(u){' +
      'if(!u)return u;' +
      'var s=String(u).trim();' +
      'if(!s||s[0]==="#"||/^(javascript:|data:|blob:|mailto:|tel:|sms:|about:|nivrok:\\/\\/)/i.test(s))return u;' +
      'if(s.indexOf(__PROXY_BASE+"/_nivrok/")===0)return s;' +
      'try{var abs=new URL(s,__ORIGIN_URL);' +
        'if(abs.protocol!=="http:"&&abs.protocol!=="https:")return u;' +
        'if(__DESKTOP&&(abs.hostname==="m.youtube.com"||abs.hostname==="mobile.youtube.com")){abs.hostname="www.youtube.com";}' +
        'if(abs.origin===window.location.origin)return abs.pathname+abs.search+abs.hash;' +
        'if(abs.origin===__ORIGIN_OBJ.origin)return abs.pathname+abs.search+abs.hash;' +
        'var p="url="+encodeURIComponent(abs.href);' +
        'if(__TAB_ID)p+="&tabId="+encodeURIComponent(__TAB_ID);' +
        'if(__INCOG)p+="&incognito=1";' +
        'p+=__DESKTOP?"&desktop=1":"&desktop=0";' +
        'if(__TV_SCALE&&__TV_SCALE!==1)p+="&scale="+encodeURIComponent(String(__TV_SCALE));' +
        'return __PROXY_BASE+"/_nivrok/go?"+p;' +
      '}catch(e){return u;}' +
    '}' +
    'function toRes(u){' +
      'if(!u)return u;' +
      'var s=String(u).trim();' +
      'if(!s||s[0]==="#"||/^(javascript:|data:|blob:|mailto:|tel:|sms:|about:|nivrok:\\/\\/)/i.test(s))return u;' +
      'if(s.indexOf(__PROXY_BASE+"/_nivrok/")===0)return s;' +
      'try{var abs=new URL(s,__ORIGIN_URL);' +
        'if(abs.protocol!=="http:"&&abs.protocol!=="https:")return u;' +
        'if(abs.origin===window.location.origin)return abs.pathname+abs.search+abs.hash;' +
        'if(abs.origin===__ORIGIN_OBJ.origin)return abs.pathname+abs.search+abs.hash;' +
        'var p="url="+encodeURIComponent(abs.href);' +
        'if(__TAB_ID)p+="&tabId="+encodeURIComponent(__TAB_ID);' +
        'if(__INCOG)p+="&incognito=1";' +
        'p+=__DESKTOP?"&desktop=1":"&desktop=0";' +
        'p+="&referer="+encodeURIComponent(__ORIGIN_URL);' +
        'return __PROXY_BASE+"/_nivrok/res?"+p;' +
      '}catch(e){return u;}' +
    '}' +
    'function currentRealUrl(){' +
      'try{return __ORIGIN_OBJ.origin+window.location.pathname+window.location.search+window.location.hash;}catch(e){return __ORIGIN_URL;}' +
    '}' +
    'function postMeta(){' +
      'try{if(window.parent&&window.parent!==window){' +
        'window.parent.postMessage({type:"nivrok:page-meta",tabId:__TAB_ID,url:currentRealUrl(),title:document.title||__ORIGIN_URL},"*");' +
      '}}catch(e){}' +
    '}' +
    'function postStage(stage){' +
      'try{if(window.parent&&window.parent!==window){' +
        'window.parent.postMessage({type:"nivrok:page-stage",tabId:__TAB_ID,stage:stage,url:currentRealUrl(),title:document.title||__ORIGIN_URL},"*");' +
      '}}catch(e){}' +
    '}' +
    'function applyScale(s){' +
      'try{if(document.documentElement){document.documentElement.dataset.nivrokScale=(s&&s!==1)?String(s):"1";}}catch(e){}' +
    '}' +
    'if(__TV_SCALE&&__TV_SCALE!==1){applyScale(__TV_SCALE);}' +
    'postStage("committed");' +
    'if(window.navigation&&window.navigation.addEventListener){' +
      'window.navigation.addEventListener("navigate",function(ev){' +
        'try{' +
          'if(ev.formData||!ev.cancelable||ev.downloadRequest)return;' +
          'var dest=ev.destination&&ev.destination.url?String(ev.destination.url):"";' +
          'if(!dest)return;' +
          'var du=new URL(dest);' +
          'if(du.protocol!=="http:"&&du.protocol!=="https:")return;' +
          'if(du.origin===window.location.origin)return;' +
          'ev.preventDefault();' +
          'if(du.port&&du.port===window.location.port&&du.protocol==="http:")return;' +
          'var curPath=window.location.pathname+window.location.search;' +
          'var destPath=du.pathname+du.search;' +
          'if(du.origin===__ORIGIN_OBJ.origin&&(destPath===curPath||(!ev.userInitiated&&du.pathname===window.location.pathname&&/\\b(?:utm_?|re)=/i.test(du.search+window.location.search)))&&(!du.hash||du.hash===window.location.hash))return;' +
          'var nxt=toGo(dest);' +
          'if(nxt&&nxt.indexOf(__PROXY_BASE+"/_nivrok/go?")===0){' +
            'try{var spN=new URL(nxt).searchParams.get("url");' +
              'if(spN&&window.parent&&window.parent!==window){' +
                'window.parent.postMessage({type:"nivrok:open-url",url:spN},"*");return;' +
              '}' +
            '}catch(e){}' +
          '}' +
          'if(nxt&&nxt!==dest){location.replace(nxt);}' +
        '}catch(e){}' +
      '});' +
    '}' +
    'try{if(navigator.serviceWorker&&navigator.serviceWorker.register){navigator.serviceWorker.register=function(){return Promise.reject(new DOMException("ServiceWorker isolated on loopback","SecurityError"));};}}catch(e){}' +
    'try{Object.defineProperty(navigator,"cookieEnabled",{get:function(){return true;},configurable:true});}catch(e){}' +
    'try{(function(){' +
      'var proto=Document.prototype;var desc=Object.getOwnPropertyDescriptor(proto,"cookie")||(typeof HTMLDocument!=="undefined"?Object.getOwnPropertyDescriptor(HTMLDocument.prototype,"cookie"):null);' +
      'if(!desc||!desc.get||!desc.set)return;' +
      'var g=desc.get,s=desc.set;' +
      'Object.defineProperty(document,"cookie",{configurable:true,enumerable:true,' +
        'get:function(){var raw=g.call(document);if(!raw)return "";return raw.split(";").map(function(p){var i=p.indexOf("=");if(i<0)return null;var k=p.slice(0,i).trim(),v=p.slice(i+1);if(k.indexOf("__nivrok_")===0)return null;if(k.indexOf("__nvdc_")===0){if(k.indexOf(__DOM_TAG)!==0)return null;k=k.slice(__DOM_TAG.length);}if(k.indexOf("__nvsec_")===0)k="__Secure-"+k.slice(8);else if(k.indexOf("__nvhost_")===0)k="__Host-"+k.slice(9);return k+"="+v;}).filter(Boolean).join("; ");},' +
        'set:function(val){if(typeof val!=="string")return;var parts=val.split(";").map(function(x){return x.trim();});var eq=parts[0]?parts[0].indexOf("="):-1;if(eq<=0)return;var k=parts[0].slice(0,eq).trim(),v=parts[0].slice(eq+1);if(k.indexOf("__Secure-")===0)k="__nvsec_"+k.slice(9);else if(k.indexOf("__Host-")===0)k="__nvhost_"+k.slice(7);k=__DOM_TAG+k;var kept=[k+"="+v],hp=false;for(var j=1;j<parts.length;j++){var a=parts[j];if(!a)continue;var l=a.toLowerCase();if(l.indexOf("domain=")===0||l==="secure"||l==="partitioned"||l.indexOf("samesite=")===0)continue;if(l.indexOf("path=")===0)hp=true;kept.push(a);}if(!hp)kept.push("Path=/");' + (opts.modernCookies === false ? '' : 'kept.push("SameSite=None");kept.push("Secure");') + 'return s.call(document,kept.join("; "));}' +
      '});' +
    '})();}catch(e){}' +
    'if(window.history){' +
      'var oPush=history.pushState,oReplace=history.replaceState;' +
      'if(oPush)history.pushState=function(){var r=oPush.apply(this,arguments);setTimeout(postMeta,60);return r;};' +
      'if(oReplace)history.replaceState=function(){var r=oReplace.apply(this,arguments);setTimeout(postMeta,60);return r;};' +
    '}' +
    'var origOpen=window.open;' +
    'window.open=function(u){' +
      'if(__BLOCK_POPUPS){' +
        'try{if(window.parent&&window.parent!==window){' +
          'window.parent.postMessage({type:"nivrok:blocked",category:"popups",url:String(u||""),pageUrl:currentRealUrl()},"*");' +
        '}}catch(e){}' +
        'return null;' +
      '}' +
      'if(u){location.assign(toGo(u));return window;}' +
      'return origOpen.apply(window,arguments);' +
    '};' +
    'function unwrapRes(u){' +
      'if(!u)return u;' +
      'var s=String(u);' +
      'if(s.indexOf("/_nivrok/res?")>=0||s.indexOf("/proxy?")>=0){' +
        'try{var sp=new URL(s,window.location.origin).searchParams.get("url");if(sp)return sp;}catch(e){}' +
      '}' +
      'return s;' +
    '}' +
    'if(window.fetch){' +
      'var origFetch=window.fetch;' +
      'window.fetch=function(input,init){' +
        'try{' +
          'var reqUrl=typeof input==="string"?input:(input&&input.url?input.url:"");' +
          'if(reqUrl&&!/^data:|^blob:/i.test(reqUrl)&&reqUrl.indexOf(__PROXY_BASE)!==0){' +
            'var proxied=toRes(reqUrl);' +
            'if(typeof input==="string")input=proxied;' +
            'else if(input&&typeof Request!=="undefined")input=new Request(proxied,input);' +
          '}' +
        '}catch(e){}' +
        'return origFetch.call(this,input,init);' +
      '};' +
    '}' +
    'try{if(typeof Response!=="undefined"&&Response.prototype){' +
      'var resUrlDesc=Object.getOwnPropertyDescriptor(Response.prototype,"url");' +
      'if(resUrlDesc&&resUrlDesc.get){' +
        'Object.defineProperty(Response.prototype,"url",{configurable:true,get:function(){' +
          'try{var fu=this.headers&&this.headers.get&&this.headers.get("x-nivrok-final-url");if(fu)return fu;return unwrapRes(resUrlDesc.get.call(this));}catch(e){return resUrlDesc.get.call(this);}' +
        '}});' +
      '}' +
    '}}catch(e){}' +
    'if(window.XMLHttpRequest&&XMLHttpRequest.prototype){' +
      'var origXhrOpen=XMLHttpRequest.prototype.open;' +
      'XMLHttpRequest.prototype.open=function(method,u){' +
        'try{' +
          'if(u&&!/^data:|^blob:/i.test(String(u))&&String(u).indexOf(__PROXY_BASE)!==0){' +
            'arguments[1]=toRes(String(u));' +
          '}' +
        '}catch(e){}' +
        'return origXhrOpen.apply(this,arguments);' +
      '};' +
      'try{var xhrUrlDesc=Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype,"responseURL");' +
      'if(xhrUrlDesc&&xhrUrlDesc.get){' +
        'Object.defineProperty(XMLHttpRequest.prototype,"responseURL",{configurable:true,get:function(){' +
          'try{var fu=this.getResponseHeader&&this.getResponseHeader("x-nivrok-final-url");if(fu)return fu;return unwrapRes(xhrUrlDesc.get.call(this));}catch(e){return xhrUrlDesc.get.call(this);}' +
        '}});' +
      '}}catch(e){}' +
    '}' +
    'try{if(navigator&&navigator.sendBeacon){var origBeacon=navigator.sendBeacon.bind(navigator);navigator.sendBeacon=function(u,d){return origBeacon(toRes(String(u||"")),d);};}}catch(e){}' +
    'try{var adHint=/pagead|adsbygoogle|doubleclick|googlesyndication|adservice|amazon-adsystem|ads\\.js|ad\\.js|advertisement\\.js|popunder|popads|adcolony|mouseflow|bugsnag|freshmarketer|luckyorange|posthog|yandex|unityads|analytics|tracker\\.|tracking\\.|\\/pixel\\./i;' +
      'var scDesc=Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype,"src");' +
      'if(scDesc&&scDesc.set&&scDesc.get){' +
        'Object.defineProperty(HTMLScriptElement.prototype,"src",{configurable:true,enumerable:true,' +
          'get:function(){return scDesc.get.call(this);},' +
          'set:function(v){try{if(typeof v==="string"&&v&&v.indexOf(__PROXY_BASE)!==0&&adHint.test(v)){return scDesc.set.call(this,toRes(v));}}catch(e){}return scDesc.set.call(this,v);}' +
        '});' +
      '}' +
    '}catch(e){}' +
    'var dragState={active:false,moved:false,pointerId:null,startX:0,startY:0,lastX:0,lastY:0,target:null,suppressClick:false};' +
    'function findScrollable(el){' +
      'var cur=el;' +
      'while(cur&&cur!==document.body&&cur!==document.documentElement){' +
        'try{var cs=getComputedStyle(cur);' +
          'if((cs.overflowY==="auto"||cs.overflowY==="scroll")&&cur.scrollHeight>cur.clientHeight+4)return cur;' +
          'if((cs.overflowX==="auto"||cs.overflowX==="scroll")&&cur.scrollWidth>cur.clientWidth+4)return cur;' +
        '}catch(e){}' +
        'cur=cur.parentElement;' +
      '}' +
      'return null;' +
    '}' +
    'function scrollDocBy(dx,dy){' +
      'var beforeY=window.scrollY||0;' +
      'try{window.scrollBy({left:dx,top:dy,behavior:"instant"});}catch(e){window.scrollBy(dx,dy);}' +
      'if(dy!==0&&(window.scrollY||0)===beforeY){' +
        'var se=document.scrollingElement||document.documentElement||document.body;' +
        'if(se){se.scrollTop+=dy;se.scrollLeft+=dx;}' +
      '}' +
    '}' +
    'function startDrag(t,x,y,pid){' +
      'if(t&&t.closest&&t.closest("input,textarea,select,option,video,audio,[contenteditable],[role=slider]"))return;' +
      'dragState.active=true;dragState.moved=false;dragState.pointerId=pid;' +
      'dragState.startX=x;dragState.startY=y;dragState.lastX=x;dragState.lastY=y;' +
      'dragState.target=findScrollable(t);' +
    '}' +
    'function moveDrag(x,y){' +
      'if(!dragState.active)return;' +
      'var dx=dragState.lastX-x;var dy=dragState.lastY-y;' +
      'if(!dragState.moved&&Math.abs(x-dragState.startX)<5&&Math.abs(y-dragState.startY)<5)return;' +
      'if(!dragState.moved){dragState.moved=true;try{if(document.documentElement)document.documentElement.classList.add("nivrok-dragging");}catch(e){}}' +
      'if(dragState.target){try{dragState.target.scrollBy({left:dx,top:dy,behavior:"instant"});}catch(e){dragState.target.scrollTop+=dy;dragState.target.scrollLeft+=dx;}}' +
      'else{scrollDocBy(dx,dy);}' +
      'dragState.lastX=x;dragState.lastY=y;' +
    '}' +
    'function endDrag(){' +
      'try{if(document.documentElement)document.documentElement.classList.remove("nivrok-dragging");}catch(e){}' +
      'if(dragState.active&&dragState.moved){dragState.suppressClick=true;setTimeout(function(){dragState.suppressClick=false;},80);}' +
      'dragState.active=false;dragState.moved=false;dragState.pointerId=null;' +
    '}' +
    'document.addEventListener("dragstart",function(ev){' +
      'var el=ev.target;' +
      'if(!el||!el.closest||!el.closest("[data-nivrok-allow-drag]")){ev.preventDefault();}' +
    '},true);' +
    'if(window.PointerEvent){' +
      'document.addEventListener("pointerdown",function(ev){if(ev.button!==undefined&&ev.button!==0&&ev.pointerType!=="touch")return;startDrag(ev.target,ev.clientX,ev.clientY,ev.pointerId);},true);' +
      'document.addEventListener("pointermove",function(ev){if(!dragState.active||(dragState.pointerId!==null&&ev.pointerId!==dragState.pointerId))return;moveDrag(ev.clientX,ev.clientY);},true);' +
      'document.addEventListener("pointerup",function(ev){if(dragState.pointerId!==null&&ev.pointerId!==dragState.pointerId)return;endDrag();},true);' +
      'document.addEventListener("pointercancel",function(){endDrag();},true);' +
    '}else{' +
      'document.addEventListener("mousedown",function(ev){if(ev.button!==0)return;startDrag(ev.target,ev.clientX,ev.clientY,null);},true);' +
      'document.addEventListener("mousemove",function(ev){moveDrag(ev.clientX,ev.clientY);},true);' +
      'document.addEventListener("mouseup",function(){endDrag();},true);' +
    '}' +
    'window.addEventListener("blur",endDrag);' +
    'document.addEventListener("click",function(ev){' +
      'if(dragState.suppressClick){ev.preventDefault();ev.stopPropagation();dragState.suppressClick=false;return;}' +
      'var el=ev.target;' +
      'while(el&&el.tagName!=="A")el=el.parentElement;' +
      'if(!el)return;' +
      'var raw=el.getAttribute("href");' +
      'if(!raw||raw[0]==="#"||/^(javascript:|mailto:|tel:)/i.test(raw))return;' +
      'if(raw.indexOf(__PROXY_BASE+"/_nivrok/go?")===0){' +
        'try{var sp=new URL(raw).searchParams;var extUrl=sp.get("url");' +
          'if(extUrl&&window.parent&&window.parent!==window){' +
            'ev.preventDefault();window.parent.postMessage({type:"nivrok:open-url",url:extUrl},"*");return;' +
          '}' +
        '}catch(e){}' +
      '}' +
      'var tgt=(el.getAttribute("target")||"").trim().toLowerCase();' +
      'if(tgt&&tgt!=="_self"){' +
        'ev.preventDefault();' +
        'var nextGo=toGo(raw);' +
        'if(nextGo&&nextGo.indexOf(__PROXY_BASE+"/_nivrok/go?")===0){' +
          'try{var spT=new URL(nextGo).searchParams.get("url");' +
            'if(spT&&window.parent&&window.parent!==window){' +
              'window.parent.postMessage({type:"nivrok:open-url",url:spT},"*");return;' +
            '}' +
          '}catch(e){}' +
        '}' +
        'location.assign(nextGo);' +
      '}' +
    '},true);' +
    'document.addEventListener("submit",function(ev){' +
      'var form=ev.target;' +
      'if(!form||form.tagName!=="FORM")return;' +
      'if(form.getAttribute("target")){form.setAttribute("target","_self");}' +
      'var rawAction=form.getAttribute("action");' +
      'if(rawAction&&rawAction.indexOf("http")===0&&!isSameHost(rawAction)){' +
        'form.setAttribute("action",toGo(rawAction));' +
      '}' +
    '},true);' +
    'function isSameHost(u){try{return new URL(u,__ORIGIN_URL).origin===__ORIGIN_OBJ.origin;}catch(e){return true;}}' +
    'function clearPageVideoFs(){' +
      'try{if(document.documentElement)document.documentElement.classList.remove("nivrok-video-fs-page");' +
        'document.querySelectorAll(".nivrok-video-fs-target").forEach(function(n){n.classList.remove("nivrok-video-fs-target");});' +
        'document.querySelectorAll(".nivrok-video-fs-ancestor").forEach(function(n){n.classList.remove("nivrok-video-fs-ancestor");});' +
      '}catch(e){}' +
    '}' +
    'function findActiveVideo(){' +
      'var vids=document.querySelectorAll("video");var best=null;var bestArea=0;' +
      'for(var i=0;i<vids.length;i++){' +
        'var v=vids[i];var r=v.getBoundingClientRect();' +
        'if(r.width<60||r.height<40)continue;' +
        'if(!v.paused&&!v.ended)return v;' +
        'if((v.readyState>=1||v.currentSrc||v.src)&&r.width*r.height>bestArea){best=v;bestArea=r.width*r.height;}' +
      '}' +
      'return best;' +
    '}' +
    'var __lastVidActive=null;' +
    'function reportVideoState(){' +
      'var v=findActiveVideo();var active=Boolean(v&&(!v.paused&&!v.ended||v.readyState>=2&&(v.videoWidth>0||v.duration>0)));' +
      'if(active!==__lastVidActive){' +
        '__lastVidActive=active;' +
        'try{if(window.parent&&window.parent!==window){window.parent.postMessage({type:"nivrok:video-state",tabId:__TAB_ID,active:active},"*");}}catch(e){}' +
      '}' +
    '}' +
    'function setPageVideoFs(enabled){' +
      'clearPageVideoFs();if(!enabled)return;' +
      'var v=findActiveVideo();if(!v)return;' +
      'var vr=v.getBoundingClientRect();' +
      'if(vr.width>=window.innerWidth*0.92&&vr.height>=window.innerHeight*0.85)return;' +
      'var host=v.closest("[class*=player],[id*=player],.video-js,.plyr,.jwplayer,[data-player]")||v;' +
      'var hr=host.getBoundingClientRect();' +
      'if(hr.width>=window.innerWidth*0.92&&hr.height>=window.innerHeight*0.85)return;' +
      'if(document.documentElement)document.documentElement.classList.add("nivrok-video-fs-page");' +
      'host.classList.add("nivrok-video-fs-target");' +
      'var cur=host.parentElement;while(cur&&cur!==document.documentElement){cur.classList.add("nivrok-video-fs-ancestor");cur=cur.parentElement;}' +
    '}' +
    '["play","playing","pause","ended","loadeddata","emptied"].forEach(function(evName){' +
      'document.addEventListener(evName,function(){setTimeout(reportVideoState,40);},true);' +
    '});' +
    'setInterval(reportVideoState,1200);' +
    'function clearWebDpad(){' +
      'var old=document.querySelectorAll("[data-nivrok-dpad=\\"true\\"]");' +
      'for(var i=0;i<old.length;i++)old[i].removeAttribute("data-nivrok-dpad");' +
    '}' +
    'function setWebDpadFocus(el){' +
      'if(!el)return;' +
      'clearWebDpad();' +
      'el.setAttribute("data-nivrok-dpad","true");' +
      'try{el.focus({preventScroll:true});}catch(e){try{el.focus();}catch(e2){}}' +
      'try{el.scrollIntoView({block:"nearest",inline:"nearest"});}catch(e3){}' +
    '}' +
    'function getWebFocusables(){' +
      'var sel="a[href],button:not([disabled]),input:not([disabled]):not([type=\\"hidden\\"]),textarea:not([disabled]),select:not([disabled]),summary,video[controls],audio[controls],[role=\\"button\\"]:not([aria-disabled=\\"true\\"]),[role=\\"link\\"],[role=\\"menuitem\\"],[role=\\"tab\\"],[role=\\"option\\"],[role=\\"checkbox\\"],[role=\\"switch\\"],[tabindex]:not([tabindex=\\"-1\\"]),[onclick]";' +
      'var raw=document.querySelectorAll(sel);' +
      'var vh=window.innerHeight||1080;var out=[];' +
      'for(var i=0;i<raw.length;i++){' +
        'var el=raw[i];' +
        'var st=window.getComputedStyle(el);' +
        'if(st.display==="none"||st.visibility==="hidden"||st.opacity==="0")continue;' +
        'var r=el.getBoundingClientRect();' +
        'if(r.width<6||r.height<6)continue;' +
        'if(r.bottom<-900||r.top>vh+900)continue;' +
        'out.push({el:el,rect:r});' +
      '}' +
      'return out;' +
    '}' +
    'function pickTopVisibleFocusable(items){' +
      'var vh=window.innerHeight||1080;var best=null;var bestTop=Infinity;var bestLeft=Infinity;' +
      'for(var i=0;i<items.length;i++){' +
        'var r=items[i].rect;' +
        'if(r.bottom<=0||r.top>=vh)continue;' +
        'if(r.top<bestTop-4||(Math.abs(r.top-bestTop)<=4&&r.left<bestLeft)){bestTop=r.top;bestLeft=r.left;best=items[i];}' +
      '}' +
      'return best||(items.length?items[0]:null);' +
    '}' +
    'function findNextWebTarget(curEl,items,dir){' +
      'if(!items.length)return null;' +
      'var curItem=null;' +
      'for(var i=0;i<items.length;i++){if(items[i].el===curEl){curItem=items[i];break;}}' +
      'if(!curItem)return pickTopVisibleFocusable(items);' +
      'var cur=curItem.rect;var cx=cur.left+cur.width/2;var cy=cur.top+cur.height/2;' +
      'var best=null;var bestScore=Infinity;' +
      'for(var j=0;j<items.length;j++){' +
        'if(items[j].el===curEl)continue;' +
        'var r=items[j].rect;var rx=r.left+r.width/2;var ry=r.top+r.height/2;' +
        'var dx=rx-cx;var dy=ry-cy;var p=0;var s=0;' +
        'if(dir==="right"){if(dx<=4)continue;p=dx;s=Math.abs(dy);}' +
        'else if(dir==="left"){if(dx>=-4)continue;p=-dx;s=Math.abs(dy);}' +
        'else if(dir==="down"){if(dy<=4)continue;p=dy;s=Math.abs(dx);}' +
        'else{if(dy>=-4)continue;p=-dy;s=Math.abs(dx);}' +
        'var score=p+s*2.2;' +
        'if(score<bestScore){bestScore=score;best=items[j];}' +
      '}' +
      'return best;' +
    '}' +
    'var openSelectEl=null;' +
    'document.addEventListener("change",function(ev){if(ev.target&&ev.target.tagName==="SELECT")openSelectEl=null;},true);' +
    'document.addEventListener("blur",function(ev){if(ev.target===openSelectEl)openSelectEl=null;},true);' +
    'function handleWebDpadKey(key,keyCode,preventFn){' +
      'var active=document.activeElement;' +
      'var tag=active?active.tagName:"";' +
      'var isTextArea=tag==="TEXTAREA"||Boolean(active&&active.isContentEditable);' +
      'var isSelect=tag==="SELECT"&&active===openSelectEl;' +
      'var isSingleInput=tag==="INPUT"&&active.type!=="button"&&active.type!=="submit"&&active.type!=="reset"&&active.type!=="checkbox"&&active.type!=="radio"&&active.type!=="range";' +
      'var inEditable=isTextArea||isSelect||isSingleInput;' +
      'if(key==="GoBack"||key==="BrowserBack"||key==="Escape"||keyCode===461||(key==="Backspace"&&!inEditable)){' +
        'if(isSelect){openSelectEl=null;return true;}' +
        'if(preventFn)preventFn();' +
        'if(window.parent&&window.parent!==window){window.parent.postMessage({type:"nivrok:back"},"*");}' +
        'return true;' +
      '}' +
      'if(isTextArea||isSelect)return false;' +
      'if(key==="Enter"||keyCode===13){' +
        'var dpadEl=active&&active.getAttribute("data-nivrok-dpad")==="true"?active:document.querySelector("[data-nivrok-dpad=\\"true\\"]");' +
        'if(dpadEl&&dpadEl.tagName==="SELECT"){openSelectEl=dpadEl;return false;}' +
        'if(dpadEl){' +
          'var dtag=dpadEl.tagName;' +
          'if(dtag==="INPUT"&&dpadEl.type!=="button"&&dpadEl.type!=="submit"&&dpadEl.type!=="checkbox"&&dpadEl.type!=="radio")return false;' +
          'if(dtag!=="A"&&dtag!=="BUTTON"){if(preventFn)preventFn();dpadEl.click();return true;}' +
          'if(dpadEl!==active){if(preventFn)preventFn();dpadEl.click();return true;}' +
        '}' +
        'return false;' +
      '}' +
      'var dirMap={ArrowUp:"up",ArrowDown:"down",ArrowLeft:"left",ArrowRight:"right"};' +
      'var dir=dirMap[key];' +
      'if(dir){' +
        'if(isSingleInput&&(dir==="left"||dir==="right")){' +
          'try{' +
            'if(dir==="left"&&(active.selectionStart||0)>0)return false;' +
            'if(dir==="right"&&(active.selectionEnd||0)<(active.value||"").length)return false;' +
          '}catch(err){}' +
        '}' +
        'if(tag==="INPUT"&&active.type==="range"&&(dir==="left"||dir==="right"))return false;' +
        'if(preventFn)preventFn();' +
        'var curEl=document.querySelector("[data-nivrok-dpad=\\"true\\"]")||active;' +
        'var items=getWebFocusables();' +
        'var next=findNextWebTarget(curEl,items,dir);' +
        'var vh=window.innerHeight||1080;' +
        'if(dir==="down"){' +
          'if(!next||next.rect.top>vh-12){' +
            'window.scrollBy({top:Math.round(vh*0.45),behavior:"smooth"});' +
            'if(next&&next.rect.top<=vh+520){setWebDpadFocus(next.el);}' +
            'else{setTimeout(function(){var after=pickTopVisibleFocusable(getWebFocusables());if(after)setWebDpadFocus(after.el);},180);}' +
          '}else{setWebDpadFocus(next.el);}' +
        '}else if(dir==="up"){' +
          'if(!next||next.rect.bottom<12){' +
            'if((window.scrollY||0)>8){' +
              'window.scrollBy({top:-Math.round(vh*0.45),behavior:"smooth"});' +
              'if(next&&next.rect.bottom>=-520){setWebDpadFocus(next.el);}' +
            '}else if(!next&&window.parent&&window.parent!==window){' +
              'clearWebDpad();window.parent.postMessage({type:"nivrok:focus-topbar"},"*");' +
            '}' +
          '}else{setWebDpadFocus(next.el);}' +
        '}else if(next){' +
          'setWebDpadFocus(next.el);' +
        '}' +
        'return true;' +
      '}' +
      'return false;' +
    '}' +
    'document.addEventListener("pointerdown",clearWebDpad,true);' +
    'document.addEventListener("mousemove",function(ev){if(Math.abs(ev.movementX||0)>2||Math.abs(ev.movementY||0)>2)clearWebDpad();},true);' +
    'window.addEventListener("message",function(ev){' +
      'var d=ev&&ev.data;if(!d||typeof d!=="object")return;' +
      'if(d.type==="nivrok:set-tv-scale"){__TV_SCALE=Number(d.scale)||1;applyScale(__TV_SCALE);}' +
      'else if(d.type==="nivrok:video-fullscreen"){setPageVideoFs(Boolean(d.enabled));}' +
      'else if(d.type==="nivrok:focus-content"){' +
        'try{var items=getWebFocusables();var cand=pickTopVisibleFocusable(items);if(cand){setWebDpadFocus(cand.el);}else{window.focus();}}catch(e){}' +
      '}' +
      'else if(d.type==="nivrok:dpad-key"){handleWebDpadKey(d.key,d.keyCode,null);}' +
    '});' +
    'window.addEventListener("keydown",function(e){' +
      'if(handleWebDpadKey(e.key,e.keyCode,function(){e.preventDefault();}))return;' +
      'var active=document.activeElement;var tag=active?active.tagName:"";' +
      'var inEditable=tag==="INPUT"||tag==="TEXTAREA"||tag==="SELECT"||Boolean(active&&active.isContentEditable);' +
      'if(inEditable)return;' +
      'var onInteractive=active&&(tag==="BUTTON"||tag==="A"||tag==="SUMMARY"||active.getAttribute("role")==="button");' +
      'if(e.key==="PageDown"||(e.key===" "&&!onInteractive)){e.preventDefault();window.scrollBy({top:Math.round(window.innerHeight*0.8),behavior:"smooth"});}' +
      'else if(e.key==="PageUp"){e.preventDefault();window.scrollBy({top:-Math.round(window.innerHeight*0.8),behavior:"smooth"});}' +
    '},true);' +
    'function onDomReady(){if(__TV_SCALE&&__TV_SCALE!==1)applyScale(__TV_SCALE);postMeta();postStage("dom-ready");' +
      'if(window.requestAnimationFrame){requestAnimationFrame(function(){postStage("visually-ready");});}else{setTimeout(function(){postStage("visually-ready");},50);}' +
    '}' +
    'if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",onDomReady);' +
    'else onDomReady();' +
    'window.addEventListener("load",function(){postMeta();postStage("loaded");});' +
    'window.addEventListener("popstate",postMeta);' +
    '})();</script>'
  );
}

function rewriteHtmlTagChunk(chunk, opts) {
  const baseUrl = opts.finalUrl;
  const proxyBaseUrl = opts.proxyBaseUrl;
  const tabId = opts.tabId;
  const incognito = opts.incognito;
  const desktop = opts.desktop;
  const tvScale = opts.tvScale;
  const filterEngine = opts.filterEngine;
  const shields = opts.shields;
  const onBlocked = opts.onBlocked;

  let out = chunk.replace(
    /<meta[^>]+http-equiv\s*=\s*(['"]?)(?:content-security-policy|x-frame-options)\1[^>]*>/gi,
    ''
  );

  if (desktop) {
    out = out.replace(
      /<meta\b([^>]*?\bname\s*=\s*(['"]?)viewport\2[^>]*)>/gi,
      function (fullTag, attrs) {
        if (!/maximum-scale\s*=\s*1|user-scalable\s*=\s*(?:no|0)/i.test(attrs)) {
          return fullTag;
        }
        return '<meta name="viewport" content="width=device-width, initial-scale=1.0, user-scalable=yes">';
      }
    );
  }

  out = out.replace(
    /\btarget\s*=\s*(['"])(?:_top|_parent|_blank|blank)\1/gi,
    'target="_self"'
  );

  out = out.replace(
    /(<meta[^>]+http-equiv\s*=\s*(['"]?)refresh\2[^>]*content\s*=\s*(['"]))([^'"]*)(\3[^>]*>)/gi,
    function (match, pre, q1, q2, contentVal, post) {
      const rewritten = contentVal.replace(/(url\s*=\s*)([^\s;]+)/i, function (m, p, target) {
        return p + buildNavHref(proxyBaseUrl, target, baseUrl, tabId, incognito, desktop, tvScale);
      });
      return pre + rewritten + post;
    }
  );

  out = out.replace(
    /<(a|area)\b((?:"[^"]*"|'[^']*'|[^>"'])*?)>/gi,
    function (fullTag, tagName, attrs) {
      const nextAttrs = attrs.replace(
        /\bhref\s*=\s*(['"])([^'"]*)\1/i,
        function (m, quote, val) {
          if (val.trim().startsWith('#')) return m;
          return (
            'href=' +
            quote +
            buildNavHref(proxyBaseUrl, val, baseUrl, tabId, incognito, desktop, tvScale) +
            quote
          );
        }
      );
      return '<' + tagName + nextAttrs + '>';
    }
  );

  out = out.replace(
    /<link\b((?:"[^"]*"|'[^']*'|[^>"'])*?)>/gi,
    function (fullTag, attrs) {
      if (/\brel\s*=\s*(['"]?)(?:preconnect|dns-prefetch)\b/i.test(attrs)) {
        return fullTag;
      }
      const nextAttrs = attrs.replace(
        /\bhref\s*=\s*(['"])([^'"]*)\1/i,
        function (m, quote, val) {
          if (!val || val.trim().startsWith('#')) return m;
          return (
            'href=' +
            quote +
            buildResourceHref(proxyBaseUrl, val, baseUrl, tabId, incognito, desktop, {
              directStatic: true,
              filterEngine,
              shields,
              onBlocked,
            }) +
            quote
          );
        }
      );
      return '<link' + nextAttrs + '>';
    }
  );

  out = out.replace(
    /\baction\s*=\s*(['"])([^'"]*)\1/gi,
    function (match, quote, val) {
      return 'action=' + quote + buildNavHref(proxyBaseUrl, val, baseUrl, tabId, incognito, desktop, tvScale) + quote;
    }
  );

  out = out.replace(
    /<(i?frame)\b((?:"[^"]*"|'[^']*'|[^>"'])*?)>/gi,
    function (fullTag, tagName, attrs) {
      const nextAttrs = attrs.replace(
        /\bsrc\s*=\s*(['"])([^'"]*)\1/i,
        function (m, quote, val) {
          return (
            'src=' +
            quote +
            buildResourceHref(proxyBaseUrl, val, baseUrl, tabId, incognito, desktop, {
              directStatic: false,
              filterEngine,
              shields,
              onBlocked,
            }) +
            quote
          );
        }
      );
      return '<' + tagName + nextAttrs + '>';
    }
  );

  out = out.replace(
    /\b(src|poster|data-src)\s*=\s*(['"])([^'"]*)\2/gi,
    function (match, attr, quote, val) {
      if (val && (val.indexOf(proxyBaseUrl + '/_nivrok/') === 0 || val.indexOf(proxyBaseUrl + '/proxy?') === 0)) {
        return match;
      }
      const nextVal = buildResourceHref(proxyBaseUrl, val, baseUrl, tabId, incognito, desktop, {
        directStatic: true,
        isImage: attr.toLowerCase() !== 'src' || /\.(?:png|jpe?g|gif|webp|avif|svg|ico)(?:$|\?)/i.test(val),
        isScript: !/\.css(?:$|\?)/i.test(val) && attr.toLowerCase() === 'src',
        filterEngine,
        shields,
        onBlocked,
      });
      return attr + '=' + quote + nextVal + quote;
    }
  );

  out = out.replace(/\bsrcset\s*=\s*(['"])([^'"]*)\1/gi, function (match, quote, val) {
    return (
      'srcset=' +
      quote +
      rewriteSrcset(val, baseUrl, proxyBaseUrl, tabId, incognito, desktop, {
        directStatic: true,
        isImage: true,
        filterEngine,
        shields,
        onBlocked,
      }) +
      quote
    );
  });

  out = out.replace(/\s+integrity\s*=\s*(['"])[^'"]*\1/gi, '');
  return out;
}

function rewriteHtmlDocument(html, opts) {
  const tokenRegex = /(<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>)/gi;
  const parts = [];
  let lastIndex = 0;
  let match;

  while ((match = tokenRegex.exec(html)) !== null) {
    if (match.index > lastIndex) {
      parts.push(rewriteHtmlTagChunk(html.slice(lastIndex, match.index), opts));
    }
    const block = match[0];
    if (block.slice(0, 6).toLowerCase() === '<style') {
      const openEnd = block.indexOf('>');
      const closeStart = block.lastIndexOf('<');
      if (openEnd > 0 && closeStart > openEnd) {
        const innerCss = block.slice(openEnd + 1, closeStart);
        parts.push(
          block.slice(0, openEnd + 1) +
            rewriteCssUrls(innerCss, opts.finalUrl, opts.proxyBaseUrl, opts.tabId, opts.incognito, opts.desktop) +
            block.slice(closeStart)
        );
      } else {
        parts.push(block);
      }
    } else {
      // Rewrite script tag's own opening tag attributes only, never touching JS payload inside
      const openEnd = block.indexOf('>');
      if (openEnd > 0) {
        const openTag = rewriteHtmlTagChunk(block.slice(0, openEnd + 1), opts);
        parts.push(openTag + block.slice(openEnd + 1));
      } else {
        parts.push(block);
      }
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < html.length) {
    parts.push(rewriteHtmlTagChunk(html.slice(lastIndex), opts));
  }

  let out = parts.join('');
  const tvFocusAndBoundsCss =
    'html,body{max-width:100%;overflow-x:clip}img,a{-webkit-user-drag:none;user-drag:none}html.nivrok-dragging,html.nivrok-dragging *{user-select:none!important;-webkit-user-select:none!important}html.nivrok-video-fs-page,html.nivrok-video-fs-page body{overflow:hidden!important}.nivrok-video-fs-ancestor{transform:none!important;filter:none!important;contain:none!important;overflow:visible!important;z-index:2147483640!important}.nivrok-video-fs-target{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;max-width:100vw!important;max-height:100vh!important;margin:0!important;z-index:2147483646!important;background:#000!important}.nivrok-video-fs-target video{width:100%!important;height:100%!important;max-height:100vh!important;object-fit:contain!important}:focus-visible,[data-nivrok-dpad="true"]{outline:3px solid #FF4D00!important;outline-offset:3px!important;box-shadow:0 0 0 6px rgba(255,77,0,0.28)!important;border-radius:4px!important}';
  const styleTag =
    '<style id="nivrok-cosmetic-style">' +
    tvFocusAndBoundsCss +
    (opts.cosmeticCss ? '\n' + opts.cosmeticCss : '') +
    '</style>';
  const headPayload = styleTag + '\n' + buildInjectedBridgeScript(opts);

  if (/<head[^>]*>/i.test(out)) {
    out = out.replace(/<head[^>]*>/i, function (tag) {
      return tag + '\n' + headPayload;
    });
  } else if (/<html[^>]*>/i.test(out)) {
    out = out.replace(/<html[^>]*>/i, function (tag) {
      return tag + '\n<head>' + headPayload + '</head>';
    });
  } else {
    out = headPayload + '\n' + out;
  }

  return out;
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendHtml(res, statusCode, html) {
  const buf = Buffer.from(html, 'utf8');
  res.writeHead(statusCode, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': buf.length,
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store',
  });
  res.end(buf);
}

function decompressBody(buffer, encoding, callback) {
  const enc = String(encoding || '').toLowerCase();
  if (enc.indexOf('gzip') >= 0) {
    zlib.gunzip(buffer, function (err, out) {
      callback(null, err ? buffer : out);
    });
    return;
  }
  if (enc.indexOf('deflate') >= 0) {
    zlib.inflate(buffer, function (err, out) {
      callback(null, err ? buffer : out);
    });
    return;
  }
  if (enc.indexOf('br') >= 0 && typeof zlib.brotliDecompress === 'function') {
    zlib.brotliDecompress(buffer, function (err, out) {
      callback(null, err ? buffer : out);
    });
    return;
  }
  callback(null, buffer);
}

function createFilterProxyServer(options) {
  const opts = options || {};
  const filterEngine = opts.filterEngine || new FilterEngineLite();
  let filterCompilePromise = opts.initialStats ? Promise.resolve(opts.initialStats) : null;
  let compiledStats = opts.initialStats || null;
  const cosmeticCssCache = new Map();
  const cookieJar = new Map();
  const tabOrigins = new Map();
  // Per-launch secret for state-changing control routes. Every proxied site runs on this same
  // 127.0.0.1 origin, so without it any page could POST /shields and switch blocking off.
  // It is only handed to the app through the Luna `startProxy` response, never over HTTP.
  const controlToken = opts.controlToken || require('crypto').randomBytes(16).toString('hex');
  let lastActivityAt = Date.now();
  let lastOrigin = null;
  let lastFlags = { incognito: false, desktop: true, tvScale: 1, tabId: 'tab-1' };

  function ensureFiltersCompiled() {
    if (compiledStats) return Promise.resolve(compiledStats);
    if (!filterCompilePromise) {
      filterCompilePromise = filterEngine.compileFromDirAsync(opts.filtersDir).then(function (stats) {
        compiledStats = stats;
        cosmeticCssCache.clear();
        return stats;
      });
    }
    return filterCompilePromise;
  }

  let shields = {
    enabled: true,
    blockAdsAndTrackers: true,
    blockPopups: true,
    cosmeticFiltering: true,
    disabledHosts: [],
    allowPublicDnsFallback: false,
  };

  function perServerLookup(hostname, options, callback) {
    let cb = callback;
    let optsArg = options;
    if (typeof optsArg === 'function') {
      cb = optsArg;
      optsArg = {};
    }
    resolveHostIPv4(
      hostname,
      function (err, address, family) {
        if (optsArg && optsArg.all) {
          cb(err, err ? [] : [{ address, family: family || 4 }]);
        } else {
          cb(err, address, family || 4);
        }
      },
      Boolean(shields.allowPublicDnsFallback)
    );
  }

  const serverHttpAgent = new http.Agent({
    keepAlive: true,
    keepAliveMsecs: 30000,
    maxSockets: 48,
    maxFreeSockets: 16,
    scheduling: 'lifo',
    lookup: perServerLookup,
  });

  const serverHttpsAgent = new https.Agent({
    keepAlive: true,
    keepAliveMsecs: 30000,
    maxSockets: 48,
    maxFreeSockets: 16,
    scheduling: 'lifo',
    lookup: perServerLookup,
  });

  const telemetry = {
    totalBlocked: 0,
    adsBlocked: 0,
    trackersBlocked: 0,
    popupsBlocked: 0,
    recentEvents: [],
  };

  function storeUpstreamCookies(targetUrl, setCookieHeader) {
    if (!setCookieHeader) return;
    const domainKey = getCookieDomainKey(extractHost(targetUrl));
    if (!domainKey) return;
    let map = cookieJar.get(domainKey);
    if (!map) {
      map = new Map();
      cookieJar.set(domainKey, map);
    }
    const list = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
    for (let i = 0; i < list.length; i += 1) {
      const firstPart = String(list[i] || '').split(';')[0].trim();
      const eq = firstPart.indexOf('=');
      if (eq > 0) {
        const name = firstPart.slice(0, eq).trim();
        const val = firstPart.slice(eq + 1).trim();
        if (val === '') map.delete(name);
        else map.set(name, val);
      }
    }
  }

  function buildJarCookieHeader(targetUrl, browserCookieHeader) {
    const merged = new Map();
    const host = extractHost(targetUrl) || '';
    const domainKey = getCookieDomainKey(host);
    const domPrefix = domainKey ? getDomainCookiePrefix(domainKey) : '';

    // Send parent/host cookies strictly for matching upstream domain only (never leak across sites)
    const hostKey = host.toLowerCase();
    const domainKeys = domainKey && domainKey !== hostKey ? [domainKey, hostKey] : [domainKey || hostKey];
    for (let d = 0; d < domainKeys.length; d += 1) {
      const stored = domainKeys[d] ? cookieJar.get(domainKeys[d]) : null;
      if (stored) {
        stored.forEach(function (v, k) {
          merged.set(k, v);
        });
      }
    }

    if (browserCookieHeader && domPrefix) {
      const parts = String(browserCookieHeader).split(';');
      for (let i = 0; i < parts.length; i += 1) {
        const pair = parts[i].trim();
        const eq = pair.indexOf('=');
        if (eq > 0) {
          const name = pair.slice(0, eq).trim();
          if (!name.startsWith(domPrefix)) continue;
          const origName = name.slice(domPrefix.length);
          if (!origName) continue;
          merged.set(toUpstreamCookieName(origName), pair.slice(eq + 1).trim());
        }
      }
    }
    if (merged.size === 0) return '';
    const out = [];
    merged.forEach(function (v, k) {
      out.push(k + '=' + v);
    });
    return out.join('; ');
  }

  function recordBlocked(targetUrl, pageUrl, decision) {
    const category = decision && decision.category ? decision.category : 'ads';
    telemetry.totalBlocked += 1;
    if (category === 'trackers') telemetry.trackersBlocked += 1;
    else if (category === 'popups') telemetry.popupsBlocked += 1;
    else telemetry.adsBlocked += 1;

    telemetry.recentEvents.unshift({
      url: targetUrl,
      host: extractHost(targetUrl) || targetUrl,
      pageHost: extractHost(pageUrl) || '',
      rule: (decision && decision.matchedRule) || 'blocked',
      category,
      timestampMs: Date.now(),
    });
    if (telemetry.recentEvents.length > 30) {
      telemetry.recentEvents.length = 30;
    }
  }

  let server = null;
  let boundPort = 0;
  const h2Sessions = new Map();
  const h2UnsupportedOrigins = new Set();

  function getH2Session(origin) {
    const now = Date.now();
    const existing = h2Sessions.get(origin);
    if (existing && existing.client && !existing.client.closed && !existing.client.destroyed) {
      if (now - existing.lastUsedMs < 25000) {
        existing.lastUsedMs = now;
        return existing.client;
      }
      h2Sessions.delete(origin);
      try { existing.client.close(); } catch (e) {}
    }
    if (h2Sessions.size >= 24) {
      const oldestKey = h2Sessions.keys().next().value;
      const oldEntry = h2Sessions.get(oldestKey);
      h2Sessions.delete(oldestKey);
      try { if (oldEntry && oldEntry.client && !oldEntry.client.destroyed) oldEntry.client.close(); } catch (e) {}
    }
    const client = http2.connect(origin, { lookup: cachedLookup });
    const drop = function () {
      const cur = h2Sessions.get(origin);
      if (cur && cur.client === client) h2Sessions.delete(origin);
    };
    client.on('error', drop);
    client.on('close', drop);
    client.on('goaway', drop);
    h2Sessions.set(origin, { client, lastUsedMs: now });
    return client;
  }

  function getBaseUrl() {
    return boundPort ? 'http://127.0.0.1:' + boundPort : null;
  }

  function getCachedCosmeticCss(pageHost) {
    const cacheKey = (pageHost || '') + '|' + (shields.enabled ? '1' : '0') + '|' + (shields.cosmeticFiltering ? '1' : '0') + '|' + (shields.disabledHosts ? shields.disabledHosts.join(',') : '');
    if (cosmeticCssCache.has(cacheKey)) return cosmeticCssCache.get(cacheKey);
    const selectors = filterEngine.getCosmeticSelectors(pageHost, shields);
    const css = selectors.length > 0 ? selectors.slice(0, 600).join(',') + '{display:none!important}' : '';
    if (cosmeticCssCache.size >= 64) cosmeticCssCache.clear();
    cosmeticCssCache.set(cacheKey, css);
    return css;
  }

  function fetchUpstream(req, res, rawTargetUrl, reqOpts, redirectsLeft) {
    const isDesktop = reqOpts.desktop !== false;
    const targetUrl = normalizeDesktopTargetUrl(rawTargetUrl, isDesktop);
    if (!isAllowedUpstreamUrl(targetUrl)) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
      res.end('Blocked or invalid upstream URL.');
      return;
    }

    const decision = filterEngine.evaluate(
      targetUrl,
      reqOpts.referer || targetUrl,
      shields,
      /\.(m?js)(\?|$)/i.test(targetUrl)
    );
    const parsed = url.parse(targetUrl);
    const isHttps = parsed.protocol === 'https:';
    const reqMethod = String(req.method || 'GET').toUpperCase();
    const defaultDest = (reqMethod === 'GET' || reqMethod === 'HEAD') && !reqOpts.isResource ? 'document' : 'empty';
    const rawDest = String(req.headers['sec-fetch-dest'] || defaultDest).toLowerCase();
    const isSubresourceDest = rawDest === 'empty' || rawDest === 'script' || rawDest === 'image' || rawDest === 'style' || rawDest === 'font' || rawDest === 'media';
    const isDocNav =
      !reqOpts.isResource &&
      !isSubresourceDest &&
      (rawDest === 'document' ||
        rawDest === 'iframe' ||
        Boolean(reqOpts.updateNavigationOrigin) ||
        req.headers['sec-fetch-mode'] === 'navigate' ||
        /text\/html/i.test(String(req.headers.accept || '')));

    if (decision.blocked) {
      recordBlocked(targetUrl, reqOpts.referer || targetUrl, decision);
      if (isDocNav && !reqOpts.isResource && req.headers['sec-fetch-mode'] === 'navigate') {
        sendHtml(res, 403, buildProxyErrorHtml(403, 'Blocked by Nivrok Shields', 'Matched rule: ' + (decision.matchedRule || 'filter'), targetUrl, getBaseUrl() || '', reqOpts.tabId));
        return;
      }
      // Abort subresource/fetch/XHR sockets immediately so fetch(..., { mode: 'no-cors' }) and script/pixel probes register a block
      try {
        if (res.socket) res.socket.destroy();
        else res.destroy();
      } catch (e) {}
      return;
    }

    const transport = isHttps ? https : http;
    const agent = isHttps ? serverHttpsAgent : serverHttpAgent;
    // Advertise the TV's real Chromium major version: sites that do differential serving then
    // send bundles the TV engine can actually run (Chromium 68/79 can't parse ES2020+ bundles).
    const chromeMajor = clientChromeMajor(req.headers['user-agent']);
    const ua = isDesktop
      ? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + chromeMajor + '.0.0.0 Safari/537.36'
      : 'Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + chromeMajor + '.0.0.0 Mobile Safari/537.36';
    const modernCookies = supportsLoopbackSecureCookies(req.headers['user-agent']);
    const siteCookiePrefix = getDomainCookiePrefix(getCookieDomainKey(extractHost(targetUrl)));
    const rewriteCookie = function (c) {
      return rewriteSetCookieHeader(c, modernCookies, siteCookiePrefix);
    };

    const targetOrigin = (parsed.protocol || 'https:') + '//' + (parsed.host || '');
    const destHdr = rawDest === 'iframe' ? 'document' : rawDest;
    const modeHdr = destHdr === 'document' ? 'navigate' : (req.headers['sec-fetch-mode'] || 'cors');
    const acceptEncoding = typeof zlib.brotliDecompress === 'function' ? 'gzip, deflate, br' : 'gzip, deflate';

    const rawAccept = req.headers.accept && (!isDocNav || req.headers.accept !== '*/*')
      ? req.headers.accept
      : (isDocNav ? 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8' : '*/*');
    const rawLang = req.headers['accept-language'] && req.headers['accept-language'] !== '*'
      ? req.headers['accept-language']
      : 'en-US,en;q=0.9';

    const headers = {
      'User-Agent': ua,
      Accept: rawAccept,
      'Accept-Language': rawLang,
      'Accept-Encoding': acceptEncoding,
      'Sec-Ch-Ua': '"Chromium";v="' + chromeMajor + '", "Google Chrome";v="' + chromeMajor + '", "Not A(Brand";v="24"',
      'Sec-Ch-Ua-Mobile': isDesktop ? '?0' : '?1',
      'Sec-Ch-Ua-Platform': isDesktop ? '"Windows"' : '"Android"',
      'Sec-Fetch-Dest': destHdr,
      'Sec-Fetch-Mode': modeHdr,
      'Sec-Fetch-Site': reqOpts.referer && isSameOriginUrl(targetUrl, targetOrigin) ? 'same-origin' : 'none',
    };
    if (destHdr === 'document') headers['Upgrade-Insecure-Requests'] = '1';
    if (req.headers.range) headers.Range = req.headers.range;
    if (req.headers.origin) headers.Origin = targetOrigin;
    if (reqOpts.referer && isAllowedUpstreamUrl(reqOpts.referer)) {
      headers.Referer = reqOpts.referer;
    }
    if (!reqOpts.incognito) {
      const cookieHeader = buildJarCookieHeader(targetUrl, req.headers.cookie);
      if (cookieHeader) {
        headers.Cookie = cookieHeader;
      }
    }
    if (req.headers['content-type']) headers['Content-Type'] = req.headers['content-type'];
    if (req.headers['content-length']) headers['Content-Length'] = req.headers['content-length'];

    const retryLeft = typeof reqOpts.retryLeft === 'number' ? reqOpts.retryLeft : (req.method === 'GET' || req.method === 'HEAD' || !req.method ? 1 : 0);
    let settled = false;
    let activeReq = null;

    function handleUpstreamResponse(upstreamRes) {
        settled = true;
        try {
          if (activeReq && typeof activeReq.setTimeout === 'function') {
            activeReq.setTimeout(60000);
          }
        } catch (e) {}
        if (!reqOpts.incognito && upstreamRes.headers['set-cookie']) {
          storeUpstreamCookies(targetUrl, upstreamRes.headers['set-cookie']);
        }

        const status = upstreamRes.statusCode || 200;
        if (status >= 300 && status < 400 && upstreamRes.headers.location && redirectsLeft > 0) {
          upstreamRes.resume();
          let nextUrl = url.resolve(targetUrl, upstreamRes.headers.location);
          const upgradedNext = normalizeDesktopTargetUrl(nextUrl, isDesktop);
          if (upgradedNext !== targetUrl) {
            nextUrl = upgradedNext;
          }
          const nextParsed = url.parse(nextUrl);
          const nextOrigin = nextParsed && nextParsed.host ? (nextParsed.protocol || 'https:') + '//' + nextParsed.host : null;
          if (reqOpts.updateNavigationOrigin && nextOrigin) {
            if (reqOpts.tabId) tabOrigins.set(reqOpts.tabId, nextOrigin);
            lastOrigin = nextOrigin;
          }
          if (nextUrl === targetUrl && redirectsLeft <= 1) {
            // Avoid infinite desktop-upgrade redirect loop if server insists
            sendHtml(res, 502, buildProxyErrorHtml(status, 'Redirect loop prevented', targetUrl, targetUrl, getBaseUrl() || '', reqOpts.tabId));
            return;
          }
          const redirectCookies = Array.isArray(reqOpts.extraSetCookies) ? reqOpts.extraSetCookies.slice() : [];
          if (!reqOpts.incognito && upstreamRes.headers['set-cookie']) {
            const rawRedirectCookies = Array.isArray(upstreamRes.headers['set-cookie'])
              ? upstreamRes.headers['set-cookie']
              : [upstreamRes.headers['set-cookie']];
            const rewrittenRedirect = rawRedirectCookies.map(rewriteCookie).filter(Boolean);
            for (let rc = 0; rc < rewrittenRedirect.length; rc += 1) {
              redirectCookies.push(rewrittenRedirect[rc]);
            }
          }
          fetchUpstream(
            req,
            res,
            nextUrl,
            {
              referer: reqOpts.referer || targetUrl,
              tabId: reqOpts.tabId,
              incognito: reqOpts.incognito,
              desktop: isDesktop,
              tvScale: reqOpts.tvScale,
              isResource: reqOpts.isResource,
              updateNavigationOrigin: reqOpts.updateNavigationOrigin,
              extraSetCookies: redirectCookies,
              retryLeft: Math.min(1, retryLeft),
            },
            redirectsLeft - 1
          );
          return;
        }

        const outHeaders = { 'Access-Control-Allow-Origin': '*' };
        const extraCookies = Array.isArray(reqOpts.extraSetCookies) ? reqOpts.extraSetCookies.slice() : [];
        const headerKeys = Object.keys(upstreamRes.headers);
        for (let i = 0; i < headerKeys.length; i += 1) {
          const k = headerKeys[i].toLowerCase();
          if (STRIP_RESPONSE_HEADERS.has(k)) continue;
          if (k === 'set-cookie') {
            if (reqOpts.incognito) continue;
            const rawCookies = Array.isArray(upstreamRes.headers['set-cookie'])
              ? upstreamRes.headers['set-cookie']
              : [upstreamRes.headers['set-cookie']];
            const rewritten = rawCookies.map(rewriteCookie).filter(Boolean);
            for (let c = 0; c < rewritten.length; c += 1) {
              extraCookies.push(rewritten[c]);
            }
            continue;
          }
          outHeaders[k] = upstreamRes.headers[headerKeys[i]];
        }
        if (isDocNav) {
          const expiries = staleCookieExpiries(req.headers.cookie, siteCookiePrefix, cookieContextAttrs(modernCookies));
          for (let x = 0; x < expiries.length; x += 1) extraCookies.push(expiries[x]);
        }
        if (extraCookies.length > 0) {
          outHeaders['set-cookie'] = extraCookies;
        }
        outHeaders['x-nivrok-final-url'] = targetUrl;
        const prevExpose = outHeaders['access-control-expose-headers'];
        outHeaders['access-control-expose-headers'] = prevExpose
          ? String(prevExpose) + ', X-Nivrok-Final-Url, Content-Range, Content-Length, Accept-Ranges'
          : 'X-Nivrok-Final-Url, Content-Range, Content-Length, Accept-Ranges';

        const contentType = String(upstreamRes.headers['content-type'] || '').toLowerCase();
        const isHtml = contentType.indexOf('text/html') >= 0 || contentType.indexOf('application/xhtml+xml') >= 0;
        const isCss = contentType.indexOf('text/css') >= 0;
        const declaredLen = Number(upstreamRes.headers['content-length'] || 0);
        const isMediaOrRange =
          rawDest === 'video' ||
          rawDest === 'audio' ||
          Boolean(req.headers.range) ||
          /\.(?:mp4|webm|m4s|m4v|ts|aac|mp3|ogg|m3u8)(?:\?|$)/i.test(targetUrl);
        const isXhrOrFetch =
          req.headers['sec-fetch-dest'] === 'empty' ||
          Boolean(req.headers['x-requested-with']) ||
          isMediaOrRange ||
          status === 206 ||
          req.method === 'HEAD';
        const maxBytes = isHtml ? MAX_HTML_BYTES : MAX_CSS_BYTES;
        const tooLargeToRewrite = declaredLen > 0 && declaredLen > maxBytes;

        if ((!isHtml && !isCss) || isXhrOrFetch || tooLargeToRewrite) {
          res.writeHead(status, outHeaders);
          upstreamRes.pipe(res);
          return;
        }

        const chunks = [];
        let total = 0;
        let overflowed = false;

        upstreamRes.on('data', function (chunk) {
          if (overflowed) return;
          total += chunk.length;
          if (total > maxBytes) {
            overflowed = true;
            res.writeHead(status, outHeaders);
            for (let i = 0; i < chunks.length; i += 1) res.write(chunks[i]);
            res.write(chunk);
            return;
          }
          chunks.push(chunk);
        });

        upstreamRes.on('end', function () {
          if (overflowed) {
            res.end();
            return;
          }
          const rawBuf = Buffer.concat(chunks);
          decompressBody(rawBuf, upstreamRes.headers['content-encoding'], function (_err, decodedBuf) {
            const text = decodedBuf.toString('utf8');
            const proxyBaseUrl = getBaseUrl() || 'http://127.0.0.1:' + boundPort;
            const pageHost = extractHost(targetUrl);

            let rewrittenText = text;
            if (isHtml) {
              const cosmeticCss = getCachedCosmeticCss(pageHost);
              rewrittenText = rewriteHtmlDocument(text, {
                finalUrl: targetUrl,
                proxyBaseUrl,
                tabId: reqOpts.tabId,
                incognito: reqOpts.incognito,
                desktop: isDesktop,
                tvScale: reqOpts.tvScale || 1,
                modernCookies,
                blockPopups: shields.enabled && shields.blockPopups && isHostShieldsEnabled(shields, pageHost),
                cosmeticCss,
                filterEngine,
                shields,
                onBlocked: function (bUrl, bPage, bDecision) {
                  recordBlocked(bUrl, bPage, bDecision);
                },
              });
            } else if (isCss) {
              rewrittenText = rewriteCssUrls(
                text,
                targetUrl,
                proxyBaseUrl,
                reqOpts.tabId,
                reqOpts.incognito,
                isDesktop
              );
            }

            const finalBuf = Buffer.from(rewrittenText, 'utf8');
            delete outHeaders['content-encoding'];
            outHeaders['content-length'] = finalBuf.length;
            res.writeHead(status, outHeaders);
            res.end(finalBuf);
          });
        });

        upstreamRes.on('error', function (err) {
          if (!res.headersSent) {
            if (isDocNav) {
              sendHtml(res, 502, buildProxyErrorHtml(502, 'Connection interrupted', err.message, targetUrl, getBaseUrl() || '', reqOpts.tabId));
              return;
            }
            res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          }
          res.end('Upstream error: ' + err.message);
        });
    }

    function openH1Request() {
      const upstreamReq = transport.request(
        {
          hostname: parsed.hostname,
          port: parsed.port || (isHttps ? 443 : 80),
          path: parsed.path || '/',
          method: req.method || 'GET',
          headers,
          agent,
          lookup: cachedLookup,
          timeout: reqOpts.isResource ? 20000 : 25000,
        },
        handleUpstreamResponse
      );
      activeReq = upstreamReq;

      upstreamReq.on('timeout', function () {
        upstreamReq.destroy(new Error('Upstream timeout'));
      });

      res.on('close', function () {
        if (!res.writableEnded) {
          try {
            upstreamReq.destroy();
          } catch (e) {}
        }
      });

      upstreamReq.on('error', function (err) {
        if (res.headersSent || settled) return;
        const code = (err && err.code) || '';
        const isTransient = code === 'EAI_AGAIN' || code === 'ECONNRESET' || code === 'ETIMEDOUT' || code === 'EPIPE' || /timeout/i.test(err.message || '');
        if (code === 'EAI_AGAIN' || code === 'ETIMEDOUT') {
          dnsCache.delete((parsed.hostname || '').toLowerCase());
        }
        if (isTransient && retryLeft > 0) {
          setTimeout(function () {
            if (!res.headersSent) {
              fetchUpstream(req, res, targetUrl, Object.assign({}, reqOpts, { retryLeft: retryLeft - 1 }), redirectsLeft);
            }
          }, 120);
          return;
        }
        const statusCode = /timeout/i.test(err.message || '') ? 504 : 502;
        if (isDocNav) {
          const title = statusCode === 504 ? 'Page timed out' : 'Unable to connect to site';
          sendHtml(res, statusCode, buildProxyErrorHtml(statusCode, title, err.message || 'Network error', targetUrl, getBaseUrl() || '', reqOpts.tabId));
        } else {
          res.writeHead(statusCode, { 'Content-Type': 'text/plain; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end('Network error loading ' + targetUrl + ': ' + err.message);
        }
      });

      if (req.method !== 'GET' && req.method !== 'HEAD') {
        req.pipe(upstreamReq);
      } else {
        upstreamReq.end();
      }
    }

    const canUseH2 =
      isHttps &&
      http2 &&
      !h2UnsupportedOrigins.has(targetOrigin) &&
      (!req.method || req.method === 'GET' || req.method === 'HEAD');
    if (!canUseH2) {
      openH1Request();
      return;
    }

    let h2FallbackDone = false;
    let h2HeaderTimer = null;
    function clearH2Timer() {
      if (h2HeaderTimer) {
        clearTimeout(h2HeaderTimer);
        h2HeaderTimer = null;
      }
    }
    function fallbackToH1(markUnsupported) {
      clearH2Timer();
      if (markUnsupported) {
        if (h2UnsupportedOrigins.size >= 128) h2UnsupportedOrigins.clear();
        h2UnsupportedOrigins.add(targetOrigin);
      }
      if (h2FallbackDone || settled || res.headersSent) return;
      h2FallbackDone = true;
      openH1Request();
    }

    try {
      const session = getH2Session(targetOrigin);
      const h2Headers = {
        ':method': req.method || 'GET',
        ':path': parsed.path || '/',
      };
      const hdrKeys = Object.keys(headers);
      for (let hk = 0; hk < hdrKeys.length; hk += 1) {
        const rawK = hdrKeys[hk];
        const lk = rawK.toLowerCase();
        if (lk === 'connection' || lk === 'keep-alive' || lk === 'host' || lk === 'transfer-encoding' || lk === 'upgrade') {
          continue;
        }
        h2Headers[lk] = headers[rawK];
      }
      const h2Req = session.request(h2Headers);
      activeReq = h2Req;
      h2HeaderTimer = setTimeout(function () {
        const cur = h2Sessions.get(targetOrigin);
        if (cur && cur.client === session) h2Sessions.delete(targetOrigin);
        try { h2Req.close(); } catch (e) {}
        fallbackToH1(true);
      }, 4000);
      h2Req.setTimeout(reqOpts.isResource ? 15000 : 25000, function () {
        clearH2Timer();
        try { h2Req.close(); } catch (e) {}
        fallbackToH1(false);
      });
      res.on('close', function () {
        clearH2Timer();
        if (!res.writableEnded) {
          try { h2Req.close(); } catch (e) {}
        }
      });
      h2Req.on('response', function (h2ResHeaders) {
        clearH2Timer();
        if (h2FallbackDone) return;
        const cur = h2Sessions.get(targetOrigin);
        if (cur && cur.client === session) cur.lastUsedMs = Date.now();
        const cleanHeaders = {};
        const rKeys = Object.keys(h2ResHeaders || {});
        for (let rk = 0; rk < rKeys.length; rk += 1) {
          const k = rKeys[rk];
          if (k && k[0] !== ':') cleanHeaders[k] = h2ResHeaders[k];
        }
        h2Req.statusCode = Number(h2ResHeaders[':status']) || 200;
        h2Req.headers = cleanHeaders;
        handleUpstreamResponse(h2Req);
      });
      h2Req.on('error', function () {
        const cur = h2Sessions.get(targetOrigin);
        if (cur && cur.client === session) h2Sessions.delete(targetOrigin);
        fallbackToH1(true);
      });
      h2Req.end();
    } catch (h2Err) {
      fallbackToH1(true);
    }
  }

  function resolveFallbackOrigin(req, cookies) {
    if (cookies.__nivrok_origin) {
      const fromCookie = decodeOriginToken(cookies.__nivrok_origin);
      if (fromCookie) return fromCookie;
    }
    if (req.headers.referer) {
      try {
        const refParsed = url.parse(req.headers.referer, true);
        if (refParsed && refParsed.query && refParsed.query.url) {
          const refTarget = url.parse(String(refParsed.query.url));
          if (refTarget && refTarget.host) {
            return (refTarget.protocol || 'https:') + '//' + refTarget.host;
          }
        }
      } catch (err) {}
    }
    if (cookies.__nivrok_tab && tabOrigins.has(cookies.__nivrok_tab)) {
      return tabOrigins.get(cookies.__nivrok_tab);
    }
    return lastOrigin;
  }

  function applyShieldsUpdate(next) {
    if (!next || typeof next !== 'object') return shields;
    shields = {
      enabled: next.enabled !== undefined ? Boolean(next.enabled) : shields.enabled,
      blockAdsAndTrackers:
        next.blockAdsAndTrackers !== undefined ? Boolean(next.blockAdsAndTrackers) : shields.blockAdsAndTrackers,
      blockPopups: next.blockPopups !== undefined ? Boolean(next.blockPopups) : shields.blockPopups,
      cosmeticFiltering:
        next.cosmeticFiltering !== undefined ? Boolean(next.cosmeticFiltering) : shields.cosmeticFiltering,
      allowPublicDnsFallback:
        next.allowPublicDnsFallback !== undefined
          ? Boolean(next.allowPublicDnsFallback)
          : Boolean(shields.allowPublicDnsFallback),
      disabledHosts: Array.isArray(next.disabledHosts)
        ? next.disabledHosts
            .filter(function (h) {
              return typeof h === 'string' && h.length > 0 && h.length <= 253;
            })
            .slice(0, 2000)
        : shields.disabledHosts,
    };
    cosmeticCssCache.clear();
    return shields;
  }

  function handleRequest(req, res) {
    lastActivityAt = Date.now();
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Range, X-Requested-With, X-Nivrok-Token',
      });
      res.end();
      return;
    }

    const parsedReq = url.parse(req.url || '/', true);
    const pathname = parsedReq.pathname || '/';
    const cookies = parseRequestCookies(req.headers.cookie);

    if (pathname === '/health') {
      sendJson(res, 200, {
        returnValue: true,
        status: 'ok',
        baseUrl: getBaseUrl(),
        filterStats: filterEngine.getStats(),
      });
      return;
    }

    if (pathname === '/stats') {
      const hasToken = String(req.headers['x-nivrok-token'] || '') === controlToken;
      sendJson(res, 200, {
        returnValue: true,
        baseUrl: getBaseUrl(),
        filterStats: filterEngine.getStats(),
        telemetry: hasToken
          ? telemetry
          : {
              totalBlocked: telemetry.totalBlocked,
              adsBlocked: telemetry.adsBlocked,
              trackersBlocked: telemetry.trackersBlocked,
              popupsBlocked: telemetry.popupsBlocked,
              recentEvents: [],
            },
        shields,
      });
      return;
    }

    if (pathname === '/_nivrok/clear-data' && req.method === 'POST') {
      if (String(req.headers['x-nivrok-token'] || '') !== controlToken) {
        sendJson(res, 403, { returnValue: false, errorText: 'Missing or invalid control token' });
        return;
      }
      cookieJar.clear();
      dnsCache.clear();
      tabOrigins.clear();
      cosmeticCssCache.clear();
      lastOrigin = null;
      telemetry.totalBlocked = 0;
      telemetry.adsBlocked = 0;
      telemetry.trackersBlocked = 0;
      telemetry.popupsBlocked = 0;
      telemetry.recentEvents.length = 0;
      sendJson(res, 200, { returnValue: true, cleared: true });
      return;
    }

    if (pathname === '/_nivrok/clear-cookies') {
      const tok = String(req.headers['x-nivrok-token'] || (parsedReq.query && parsedReq.query.token) || '');
      if (tok !== controlToken) {
        sendJson(res, 403, { returnValue: false, errorText: 'Missing or invalid control token' });
        return;
      }
      cookieJar.clear();
      const ctxAttrs = cookieContextAttrs(supportsLoopbackSecureCookies(req.headers['user-agent']));
      const names = Object.keys(cookies || {});
      const expiries = [];
      for (let i = 0; i < names.length; i += 1) {
        expiries.push(names[i] + '=; Path=/; Max-Age=0' + (ctxAttrs || ''));
      }
      const reqOrigin = req.headers.origin ? String(req.headers.origin) : '*';
      const hdrs = {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': reqOrigin,
        'Access-Control-Allow-Credentials': 'true',
        'Cache-Control': 'no-store',
      };
      if (expiries.length > 0) hdrs['Set-Cookie'] = expiries;
      res.writeHead(200, hdrs);
      res.end(JSON.stringify({ returnValue: true, expiredCount: expiries.length }));
      return;
    }

    if (pathname === '/test') {
      const q = parsedReq.query || {};
      const testTarget = Array.isArray(q.url) ? q.url[0] : q.url;
      const pageHost = Array.isArray(q.pageHost) ? q.pageHost[0] : q.pageHost;
      const pageUrl = pageHost ? 'https://' + pageHost + '/' : null;
      sendJson(res, 200, filterEngine.evaluate(testTarget || '', pageUrl, shields, true));
      return;
    }

    if (pathname === '/shields' && req.method === 'POST') {
      if (String(req.headers['x-nivrok-token'] || '') !== controlToken) {
        sendJson(res, 403, { returnValue: false, errorText: 'Missing or invalid control token' });
        return;
      }
      let body = '';
      let tooLarge = false;
      req.on('data', function (chunk) {
        if (tooLarge) return;
        body += chunk;
        if (body.length > 64 * 1024) tooLarge = true;
      });
      req.on('end', function () {
        if (tooLarge) {
          sendJson(res, 413, { returnValue: false, errorText: 'Shields payload too large' });
          return;
        }
        try {
          applyShieldsUpdate(JSON.parse(body || '{}'));
          sendJson(res, 200, { returnValue: true, shields });
        } catch (err) {
          sendJson(res, 400, { returnValue: false, errorText: 'Invalid shields payload' });
        }
      });
      return;
    }

    if (pathname === '/_nivrok/blocked') {
      try {
        if (res.socket) res.socket.destroy();
        else res.destroy();
      } catch (e) {}
      return;
    }

    if (pathname === '/_nivrok/yt-embed') {
      const q = parsedReq.query || {};
      const v = Array.isArray(q.v) ? q.v[0] : q.v;
      const tabId = Array.isArray(q.tabId) ? q.tabId[0] : q.tabId;
      sendHtml(res, 200, renderYouTubeEmbedPage(v, getBaseUrl() || '', tabId || ''));
      return;
    }

    if (pathname === '/_nivrok/go') {
      const q = parsedReq.query || {};
      const rawUrl = Array.isArray(q.url) ? q.url[0] : q.url;
      const tabId = (Array.isArray(q.tabId) ? q.tabId[0] : q.tabId) || 'tab-1';
      const incognito = q.incognito === '1' || q.incognito === 'true';
      const desktop = q.desktop === '0' || q.desktop === 'false' ? false : true;
      const rawScale = Number(Array.isArray(q.scale) ? q.scale[0] : q.scale);
      const tvScale = rawScale > 0.5 && rawScale <= 2.5 ? rawScale : 1;
      const targetUrl = normalizeDesktopTargetUrl(rawUrl, desktop);

      if (!isAllowedUpstreamUrl(targetUrl)) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Invalid URL');
        return;
      }

      const decision = filterEngine.evaluate(targetUrl, targetUrl, shields, false);
      if (decision.blocked) {
        recordBlocked(targetUrl, targetUrl, decision);
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Nivrok-Blocked': '1' });
        res.end('');
        return;
      }

      const parsedTarget = url.parse(targetUrl);
      const origin = (parsedTarget.protocol || 'https:') + '//' + (parsedTarget.host || '');
      tabOrigins.set(tabId, origin);
      lastOrigin = origin;
      lastFlags = { incognito, desktop, tvScale, tabId };

      const originToken = encodeOriginToken(origin);
      const flagVal = (incognito ? '1' : '0') + '|' + (desktop ? '1' : '0') + '|' + String(tvScale);
      const ctxAttrs = cookieContextAttrs(supportsLoopbackSecureCookies(req.headers['user-agent']));
      const keepPrefix = getDomainCookiePrefix(getCookieDomainKey(extractHost(targetUrl)));
      res.writeHead(302, {
        Location: parsedTarget.path || '/',
        'Set-Cookie': [
          '__nivrok_origin=' + originToken + '; Path=/' + ctxAttrs,
          '__nivrok_tab=' + encodeURIComponent(tabId) + '; Path=/' + ctxAttrs,
          '__nivrok_flags=' + flagVal + '; Path=/' + ctxAttrs,
        ].concat(staleCookieExpiries(req.headers.cookie, keepPrefix, ctxAttrs)),
        'Cache-Control': 'no-store',
      });
      res.end();
      return;
    }

    if (pathname === '/_nivrok/res' || pathname === '/proxy') {
      const q = parsedReq.query || {};
      const targetUrl = Array.isArray(q.url) ? q.url[0] : q.url;
      const referer = Array.isArray(q.referer) ? q.referer[0] : q.referer;
      const tabId = Array.isArray(q.tabId) ? q.tabId[0] : q.tabId;
      const incognito = q.incognito === '1' || q.incognito === 'true';
      const desktop = q.desktop === '0' || q.desktop === 'false' ? false : true;
      fetchUpstream(
        req,
        res,
        targetUrl,
        { referer, tabId, incognito, desktop, tvScale: lastFlags.tvScale || 1, isResource: true, updateNavigationOrigin: false },
        MAX_REDIRECTS
      );
      return;
    }

    // Origin-preserving catch-all for document paths & root-relative chunks (/search, /dist/..., /_app/...)
    const origin = resolveFallbackOrigin(req, cookies);
    if (!origin) {
      sendJson(res, 404, { returnValue: false, errorText: 'Unknown route (no active proxy origin)' });
      return;
    }
    const tabId = cookies.__nivrok_tab ? decodeURIComponent(cookies.__nivrok_tab) : lastFlags.tabId;
    const flagParts = String(cookies.__nivrok_flags || '').split('|');
    const incognito = cookies.__nivrok_flags ? flagParts[0] === '1' : lastFlags.incognito;
    const desktop = cookies.__nivrok_flags ? flagParts[1] !== '0' : lastFlags.desktop;
    const tvScale = cookies.__nivrok_flags && Number(flagParts[2]) > 0 ? Number(flagParts[2]) : (lastFlags.tvScale || 1);
    const targetUrl = url.resolve(origin + '/', req.url || '/');
    const catchDest = String(req.headers['sec-fetch-dest'] || '').toLowerCase();

    fetchUpstream(
      req,
      res,
      targetUrl,
      {
        referer: origin + '/',
        tabId,
        incognito,
        desktop,
        tvScale,
        updateNavigationOrigin:
          catchDest === 'document' || catchDest === 'iframe' || req.headers['sec-fetch-mode'] === 'navigate',
      },
      MAX_REDIRECTS
    );
  }

  // Shared while a listen is in flight, so two quick startProxy calls (launch + Retry)
  // can't create two servers and leak the first one's port.
  let listenPromise = null;

  function listen() {
    if (server && boundPort) return Promise.resolve(boundPort);
    if (listenPromise) return listenPromise;
    listenPromise = new Promise(function (resolve, reject) {
      // All sites' cookies arrive on 127.0.0.1, so allow large request headers instead of
      // Node's 8-16 KB default (which answered 431 and blanked every page). Node < 13 ignores it.
      const srv = http.createServer({ maxHeaderSize: 512 * 1024 }, handleRequest);
      srv.on('error', function (err) {
        if (server === srv) {
          server = null;
          boundPort = 0;
        }
        listenPromise = null;
        reject(err);
      });
      server = srv;
      srv.listen(opts.port || 0, '127.0.0.1', function () {
        const addr = srv.address();
        boundPort = addr && typeof addr === 'object' ? addr.port : opts.port || 0;
        listenPromise = null;
        resolve(boundPort);
      });
    });
    return listenPromise;
  }

  return {
    start: function () {
      lastActivityAt = Date.now();
      return Promise.all([ensureFiltersCompiled(), listen()]).then(function () {
        return {
          baseUrl: getBaseUrl(),
          port: boundPort,
          filterStats: filterEngine.getStats(),
          controlToken,
        };
      });
    },
    stop: function () {
      return new Promise(function (resolve) {
        try {
          serverHttpAgent.destroy();
          serverHttpsAgent.destroy();
          h2Sessions.forEach(function (entry) {
            try { if (entry && entry.client && !entry.client.destroyed) entry.client.close(); } catch (e) {}
          });
          h2Sessions.clear();
        } catch (err) {}
        if (!server) {
          resolve();
          return;
        }
        const srv = server;
        server = null;
        boundPort = 0;
        srv.close(function () {
          resolve();
        });
      });
    },
    isRunning: function () {
      return Boolean(server && boundPort);
    },
    getIdleMs: function () {
      return Date.now() - lastActivityAt;
    },
    touch: function () {
      lastActivityAt = Date.now();
    },
    getStats: function () {
      return {
        returnValue: true,
        baseUrl: getBaseUrl(),
        filterStats: filterEngine.getStats(),
        telemetry,
        shields,
      };
    },
    updateShields: function (next) {
      return applyShieldsUpdate(next);
    },
    recordClientBlocked: function (urlStr, pageUrl, category) {
      recordBlocked(urlStr || 'popup://blocked', pageUrl || '', {
        category: category || 'popups',
        matchedRule: 'scriptlet-popup-guard',
      });
    },
    clearCookies: function () {
      cookieJar.clear();
    },
    clearBrowsingData: function () {
      cookieJar.clear();
      dnsCache.clear();
      tabOrigins.clear();
      cosmeticCssCache.clear();
      lastOrigin = null;
      telemetry.totalBlocked = 0;
      telemetry.adsBlocked = 0;
      telemetry.trackersBlocked = 0;
      telemetry.popupsBlocked = 0;
      telemetry.recentEvents.length = 0;
    },
  };
}

module.exports = {
  createFilterProxyServer,
  supportsLoopbackSecureCookies,
  clientChromeMajor,
  staleCookieExpiries,
  getDomainCookiePrefix,
  rewriteHtmlDocument,
  rewriteCssUrls,
  rewriteSetCookieHeader,
  normalizeDesktopTargetUrl,
  buildProxyErrorHtml,
  detectSearchBotChallengeHtml,
  toBrowserCookieName,
  toUpstreamCookieName,
  encodeOriginToken,
  decodeOriginToken,
};
