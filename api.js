// api.js — طبقة الربط مع Cloudflare Worker + وضع تجريبي محلي تلقائي (ES2017)
var SAGHBINI_API = (function () {
  var DEFAULT_BASE = "https://saghbini-salkhad-api.YOUR-SUBDOMAIN.workers.dev";

  function getBase() {
    var saved = localStorage.getItem("saghbini_api_base");
    return (saved && saved.trim()) ? saved.trim().replace(/\/+$/, "") : DEFAULT_BASE;
  }

  function setBase(url) {
    if (url && url.trim()) {
      localStorage.setItem("saghbini_api_base", url.trim().replace(/\/+$/, ""));
    } else {
      localStorage.removeItem("saghbini_api_base");
    }
  }

  function isCloudConfigured() {
    var b = getBase();
    return b.indexOf("YOUR-SUBDOMAIN") === -1 && b.indexOf("http") === 0;
  }

  function getToken() {
    return localStorage.getItem("saghbini_admin_token") || "";
  }

  function clearToken() {
    localStorage.removeItem("saghbini_admin_token");
  }

  function req(path, method, body) {
    var headers = { "Content-Type": "application/json" };
    var token = getToken();
    if (token) headers["Authorization"] = "Bearer " + token;
    return fetch(getBase() + path, {
      method: method || "GET",
      headers: headers,
      body: body ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.json().then(function (data) {
        if (!r.ok) {
          var err = new Error(data.error || "خطأ في الاتصال");
          err.status = r.status;
          throw err;
        }
        return data;
      });
    });
  }

  function urlBase64ToUint8Array(base64String) {
    var padding = "=".repeat((4 - (base64String.length % 4)) % 4);
    var base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    var raw = atob(base64);
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  function enablePush(role, phone) {
    if (!isCloudConfigured()) {
      return Promise.reject(new Error("يرجى ربط رابط Cloudflare Worker أولاً من الإعدادات لتفعيل الإشعارات"));
    }
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      return Promise.reject(new Error("المتصفح لا يدعم إشعارات الخلفية"));
    }
    return Notification.requestPermission().then(function (perm) {
      if (perm !== "granted") throw new Error("لم يتم منح إذن الإشعارات");
      return navigator.serviceWorker.register("./sw.js");
    }).then(function (reg) {
      var worker = reg.active || reg.waiting || reg.installing;
      if (worker) {
        worker.postMessage({ type: "SET_PUSH_META", role: role, phone: phone || "", apiBase: getBase() });
      }
      return req("/api/push/public-key", "GET").then(function (res) {
        if (!res.publicKey) throw new Error("مفتاح VAPID غير مضبوط في السيرفر");
        return reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(res.publicKey)
        });
      });
    }).then(function (sub) {
      return req("/api/push/subscribe", "POST", { subscription: sub, role: role, phone: phone || "" });
    });
  }

  return {
    getBase: getBase,
    setBase: setBase,
    isCloudConfigured: isCloudConfigured,
    getToken: getToken,
    clearToken: clearToken,
    loginAdmin: function (password) {
      return req("/api/admin/login", "POST", { password: password }).then(function (res) {
        if (res.ok && res.token) localStorage.setItem("saghbini_admin_token", res.token);
        return res;
      });
    },
    getProducts: function () { return req("/api/products", "GET"); },
    importProducts: function (items) { return req("/api/products/import", "POST", { items: items }); },
    getOrders: function (phone) {
      var q = phone ? ("?phone=" + encodeURIComponent(phone)) : "";
      return req("/api/orders" + q, "GET");
    },
    createOrder: function (orderData) { return req("/api/orders", "POST", orderData); },
    updateOrder: function (id, patchData) { return req("/api/orders/" + encodeURIComponent(id), "PATCH", patchData); },
    enablePush: enablePush
  };
})();
