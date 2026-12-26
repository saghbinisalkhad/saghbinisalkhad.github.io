// sw.js — Service Worker (PWA + Persistent VAPID Web Push, ES2017)
var CACHE_NAME = "saghbini-pwa-v2";
var META_CACHE = "saghbini-meta-v1";
var DEFAULT_API_BASE = "https://saghbini-salkhad-api.saghbinisalkhad.workers.dev";
var STATIC_ASSETS = [
  "./",
  "./index.html",
  "./api.js",
  "./manifest.json",
  "./logo.svg",
  "./logo-192.png",
  "./logo-512.png"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(STATIC_ASSETS);
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k !== CACHE_NAME && k !== META_CACHE) {
          return caches.delete(k);
        }
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

// Network-first for HTML/API, Cache-first fallback for offline PWA shell
self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);

  // Never cache API calls
  if (url.pathname.indexOf("/api/") !== -1 || url.origin !== self.location.origin) {
    return;
  }

  event.respondWith(
    fetch(req).then(function (res) {
      if (res && res.status === 200) {
        var copy = res.clone();
        caches.open(CACHE_NAME).then(function (cache) {
          cache.put(req, copy);
        });
      }
      return res;
    }).catch(function () {
      return caches.match(req).then(function (cached) {
        return cached || caches.match("./index.html");
      });
    })
  );
});

function savePushMeta(meta) {
  return caches.open(META_CACHE).then(function (cache) {
    return cache.put("/__push_meta__", new Response(JSON.stringify(meta), {
      headers: { "Content-Type": "application/json" }
    }));
  });
}

function readPushMeta() {
  return caches.open(META_CACHE).then(function (cache) {
    return cache.match("/__push_meta__");
  }).then(function (res) {
    if (!res) return { role: "cust", phone: "", apiBase: DEFAULT_API_BASE };
    return res.json();
  }).catch(function () {
    return { role: "cust", phone: "", apiBase: DEFAULT_API_BASE };
  });
}

self.addEventListener("message", function (event) {
  if (event.data && event.data.type === "SET_PUSH_META") {
    var meta = {
      role: event.data.role || "cust",
      phone: event.data.phone || "",
      apiBase: event.data.apiBase || DEFAULT_API_BASE
    };
    event.waitUntil(savePushMeta(meta));
  }
});

self.addEventListener("push", function (event) {
  event.waitUntil(
    readPushMeta().then(function (meta) {
      var base = meta.apiBase || DEFAULT_API_BASE;
      var url = base + "/api/push/latest?role=" + encodeURIComponent(meta.role || "cust") + "&phone=" + encodeURIComponent(meta.phone || "");
      return fetch(url)
        .then(function (r) { return r.json(); })
        .catch(function () { return { title: "مؤسسة السغبيني – فرع صلخد", body: "يوجد تحديث جديد على الطلبات" }; });
    }).then(function (msg) {
      return self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (clients) {
        clients.forEach(function (c) { c.postMessage({ type: "REFRESH_ORDERS" }); });
        return self.registration.showNotification(msg.title || "مؤسسة السغبيني", {
          body: msg.body || "تحديث جديد",
          icon: "./logo-192.png",
          badge: "./logo-192.png",
          dir: "rtl",
          lang: "ar",
          tag: "saghbini-order-update",
          renotify: true,
          vibrate: [200, 100, 200]
        });
      });
    })
  );
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (clients) {
      for (var i = 0; i < clients.length; i++) {
        if (clients[i].url && "focus" in clients[i]) return clients[i].focus();
      }
      return self.clients.openWindow("./index.html");
    })
  );
});
