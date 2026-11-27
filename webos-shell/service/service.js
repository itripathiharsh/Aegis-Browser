'use strict';

const { createFilterProxyServer } = require('./proxyServer');

const SERVICE_ID = 'io.github.itripathiharsh.nivrok.service';
// The keep-alive activity stops webOS from killing the service while Nivrok is browsing
// (proxied page traffic is plain HTTP, which the Luna idle timer can't see). Once nothing has
// touched the proxy for this long, the user has left Nivrok: release everything so the
// service can exit instead of holding a port and memory on the TV forever.
const IDLE_SHUTDOWN_MS = 10 * 60 * 1000;
const IDLE_CHECK_MS = 60 * 1000;

const proxy = createFilterProxyServer();

function registerWebOSService() {
  let ServiceCtor = null;
  try {
    ServiceCtor = require('webos-service');
  } catch (err) {
    return null;
  }

  const service = new ServiceCtor(SERVICE_ID);
  let keepAliveActivity = null;
  let idleTimer = null;

  function ensureKeepAlive() {
    if (keepAliveActivity || !service.activityManager) return;
    try {
      service.activityManager.create('nivrok-proxy-keepalive', function (activity) {
        keepAliveActivity = activity;
      });
    } catch (err) {
      // Ignore if activityManager is unavailable on older webOS builds
    }
  }

  function releaseKeepAlive() {
    if (keepAliveActivity && service.activityManager) {
      try {
        service.activityManager.complete(keepAliveActivity);
      } catch (err) {}
    }
    keepAliveActivity = null;
  }

  function stopIdleWatch() {
    if (idleTimer) clearInterval(idleTimer);
    idleTimer = null;
  }

  function startIdleWatch() {
    if (idleTimer) return;
    idleTimer = setInterval(function () {
      if (proxy.getIdleMs() < IDLE_SHUTDOWN_MS) return;
      stopIdleWatch();
      proxy.stop().then(releaseKeepAlive, releaseKeepAlive);
    }, IDLE_CHECK_MS);
  }

  service.register('startProxy', function (message) {
    ensureKeepAlive();
    proxy
      .start()
      .then(function (info) {
        startIdleWatch();
        message.respond({
          returnValue: true,
          baseUrl: info.baseUrl,
          port: info.port,
          filterStats: info.filterStats,
          controlToken: info.controlToken,
        });
      })
      .catch(function (err) {
        message.respond({
          returnValue: false,
          errorText: err ? err.message : 'Failed to start loopback proxy',
        });
      });
  });

  service.register('getStats', function (message) {
    proxy.touch();
    const stats = proxy.getStats();
    stats.running = proxy.isRunning();
    message.respond(stats);
  });

  service.register('updateShields', function (message) {
    proxy.touch();
    const payload = message && message.payload ? message.payload : {};
    const updated = proxy.updateShields(payload.shields || payload);
    message.respond({
      returnValue: true,
      shields: updated,
    });
  });

  service.register('reportBlocked', function (message) {
    proxy.touch();
    const payload = message && message.payload ? message.payload : {};
    proxy.recordClientBlocked(payload.url, payload.pageUrl, payload.category);
    message.respond({
      returnValue: true,
      telemetry: proxy.getStats().telemetry,
    });
  });

  service.register('clearData', function (message) {
    proxy.touch();
    if (typeof proxy.clearBrowsingData === 'function') {
      proxy.clearBrowsingData();
    } else if (typeof proxy.clearCookies === 'function') {
      proxy.clearCookies();
    }
    message.respond({ returnValue: true, cleared: true });
  });

  service.register('stopProxy', function (message) {
    stopIdleWatch();
    proxy.stop().then(function () {
      releaseKeepAlive();
      message.respond({ returnValue: true });
    });
  });

  return service;
}

const registered = registerWebOSService();
if (!registered && require.main === module) {
  proxy.start().then(function (info) {
    console.log('[nivrok.service] standalone proxy listening on ' + info.baseUrl);
  });
}

module.exports = {
  SERVICE_ID,
  proxy,
};
