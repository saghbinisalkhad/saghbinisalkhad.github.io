// sw.js — Service Worker (ES2017)
// استبدل YOUR-SUBDOMAIN برابط الـ Worker الخاص بك بعد النشر على Cloudflare
var API_BASE = "https://saghbini-salkhad-api.YOUR-SUBDOMAIN.workers.dev";
var PUSH_ROLE = "cust";
var PUSH_PHONE = "";

self.addEventListener("install", function () {
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("message", function (event) {
  if (event.data && event.data.type === "SET_PUSH_META") {
    PUSH_ROLE = event.data.role || "cust";
    PUSH_PHONE = event.data.phone || "";
    if (event.data.apiBase) {
      API_BASE = event.data.apiBase;
    }
  }
});

self.addEventListener("push", function (event) {
  var url = API_BASE + "/api/push/latest?role=" + encodeURIComponent(PUSH_ROLE) + "&phone=" + encodeURIComponent(PUSH_PHONE);
  event.waitUntil(
    fetch(url)
      .then(function (r) { return r.json(); })
      .catch(function () { return { title: "مؤسسة السغبيني – فرع صلخد", body: "يوجد تحديث جديد على الطلبات" }; })
      .then(function (msg) {
        return self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (clients) {
          clients.forEach(function (c) { c.postMessage({ type: "REFRESH_ORDERS" }); });
          return self.registration.showNotification(msg.title || "مؤسسة السغبيني", {
            body: msg.body || "تحديث جديد",
            icon: "logo-192.png",
            badge: "logo-192.png",
            dir: "rtl",
            lang: "ar",
            vibrate: [200, 100, 200]
          });
        });
      })
  );
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then(function (clients) {
      if (clients.length > 0) return clients[0].focus();
      return self.clients.openWindow("./index.html");
    })
  );
});
