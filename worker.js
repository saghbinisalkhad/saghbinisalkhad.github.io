// worker.js — مؤسسة السغبيني التجارية (فرع صلخد) v2
// Cloudflare Worker + KV (SAGHBINI_KV) + HMAC-SHA256 Admin Auth + VAPID Web Push (with auto-pruning & test endpoint)

const DEFAULT_PRODUCTS = [
  { itemNo: "02102", code: "2101", name: "تي اس طويل فضي", unit: "كروز", warehouse: "1", price: 82000, category: "دخان" },
  { itemNo: "02101", code: "2100", name: "تي اس طويل ازرق", unit: "كروز", warehouse: "1", price: 82000, category: "دخان" },
  { itemNo: "02091", code: "2090", name: "مانشستر قصير نقستين", unit: "كروز", warehouse: "1", price: 100000, category: "دخان" },
  { itemNo: "02095", code: "2094", name: "كابتن بلاك كولد", unit: "كروز", warehouse: "1", price: 89500, category: "دخان" },
  { itemNo: "02139", code: "2138", name: "1970 كوين ابيض", unit: "كروز", warehouse: "1", price: 88000, category: "دخان" },
  { itemNo: "02088", code: "2087", name: "مانشستر كوين كريمي", unit: "كروز", warehouse: "1", price: 55000, category: "دخان" },
  { itemNo: "02116", code: "2115", name: "ماستر رفيع ازرق /مخصص", unit: "كروز", warehouse: "1", price: 97000, category: "دخان" },
  { itemNo: "02125", code: "2124", name: "سيدرز قصير", unit: "كروز", warehouse: "1", price: 95000, category: "دخان" },
  { itemNo: "02086", code: "2085", name: "مانشستر طويل فضي", unit: "كروز", warehouse: "1", price: 77000, category: "دخان" },
  { itemNo: "02074", code: "2074", name: "كينغ دوم كوين ابيض", unit: "كروز", warehouse: "1", price: 88000, category: "دخان" },
  { itemNo: "02163", code: "", name: "معسل فاخر تفاحتين مثلج", unit: "كروز", warehouse: "1", price: 233000, category: "معسل" },
  { itemNo: "03002", code: "", name: "عرق ريان نص ليتر", unit: "نص ليتر", warehouse: "1", price: 26000, category: "مشروبات" }
];

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization"
};

function jsonRes(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS }
  });
}

function b64url(bytes) {
  let str = "";
  for (let i = 0; i < bytes.length; i++) str += String.fromCharCode(bytes[i]);
  return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function strToB64url(str) {
  return b64url(new TextEncoder().encode(str));
}

async function signToken(secret, expMs) {
  const payload = String(expMs);
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return payload + "." + b64url(new Uint8Array(sig));
}

async function verifyAdmin(request, env) {
  const auth = request.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return false;
  const token = auth.slice(7);
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const exp = Number(parts[0]);
  if (!exp || Date.now() > exp) return false;
  const expected = await signToken(env.AUTH_SECRET || "saghbini-secret", exp);
  return token === expected;
}

async function sendVapidPush(subscription, env) {
  if (!env.VAPID_PRIVATE_JWK || !env.VAPID_PUBLIC_KEY || !subscription || !subscription.endpoint) {
    return { ok: false, status: 0, reason: "VAPID keys missing" };
  }
  try {
    const endpointUrl = new URL(subscription.endpoint);
    const aud = endpointUrl.origin;
    const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
    const header = strToB64url(JSON.stringify({ typ: "JWT", alg: "ES256" }));
    const claims = strToB64url(JSON.stringify({
      aud,
      exp,
      sub: env.VAPID_SUBJECT || "mailto:saghbini.salkhad@gmail.com"
    }));
    const unsigned = header + "." + claims;

    const jwk = JSON.parse(env.VAPID_PRIVATE_JWK);
    const key = await crypto.subtle.importKey(
      "jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]
    );
    const sigBuf = await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(unsigned)
    );
    const jwt = unsigned + "." + b64url(new Uint8Array(sigBuf));

    const res = await fetch(subscription.endpoint, {
      method: "POST",
      headers: {
        "TTL": "86400",
        "Urgency": "high",
        "Content-Length": "0",
        "Authorization": `vapid t=${jwt}, k=${env.VAPID_PUBLIC_KEY}`
      }
    });
    return { ok: res.ok, status: res.status };
  } catch (e) {
    return { ok: false, status: 500, reason: String(e && e.message ? e.message : e) };
  }
}

async function notifyTarget(env, kvSubKey, kvMsgKey, notifObj) {
  await env.SAGHBINI_KV.put(kvMsgKey, JSON.stringify({ ...notifObj, ts: Date.now() }));
  const subs = (await env.SAGHBINI_KV.get(kvSubKey, "json")) || [];
  if (!subs.length) return { sent: 0, results: [] };

  const results = await Promise.all(subs.map(async (s) => {
    const r = await sendVapidPush(s, env);
    return { endpoint: s.endpoint, ...r };
  }));

  // Auto-prune expired/unsubscribed endpoints (404 / 410)
  const alive = subs.filter((s, idx) => results[idx].status !== 404 && results[idx].status !== 410);
  if (alive.length !== subs.length) {
    await env.SAGHBINI_KV.put(kvSubKey, JSON.stringify(alive));
  }
  return { sent: results.filter(r => r.ok).length, total: subs.length, results };
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/api/health") {
      return jsonRes({
        ok: true,
        branch: "فرع صلخد",
        phone: "380279",
        pushReady: Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_JWK)
      });
    }
    if (path === "/api/push/public-key") {
      return jsonRes({ publicKey: env.VAPID_PUBLIC_KEY || "" });
    }

    if (path === "/api/admin/login" && request.method === "POST") {
      const body = await request.json();
      const validPass = env.ADMIN_PASS || "1234";
      if (String(body.password || "") !== String(validPass)) {
        return jsonRes({ error: "رمز المرور غير صحيح" }, 401);
      }
      const token = await signToken(env.AUTH_SECRET || "saghbini-secret", Date.now() + 7 * 86400000);
      return jsonRes({ ok: true, token });
    }

    if (path === "/api/products" && request.method === "GET") {
      let products = await env.SAGHBINI_KV.get("products", "json");
      if (!products) {
        products = DEFAULT_PRODUCTS;
        await env.SAGHBINI_KV.put("products", JSON.stringify(products));
      }
      const isAdmin = await verifyAdmin(request, env);
      const out = isAdmin ? products : products.map(p => ({
        itemNo: p.itemNo, code: p.code, name: p.name, unit: p.unit, warehouse: p.warehouse, category: p.category
      }));
      return jsonRes({ products: out });
    }

    if (path === "/api/products/import" && request.method === "POST") {
      if (!(await verifyAdmin(request, env))) return jsonRes({ error: "غير مصرح" }, 401);
      const { items } = await request.json();
      let current = (await env.SAGHBINI_KV.get("products", "json")) || DEFAULT_PRODUCTS;
      const map = new Map(current.map(p => [String(p.itemNo), p]));
      let added = 0, updated = 0;

      for (const it of (items || [])) {
        const itemNo = String(it.itemNo || "").trim();
        if (!itemNo) continue;
        const clean = {
          itemNo,
          code: String(it.code || "").trim(),
          name: String(it.name || "").trim(),
          unit: String(it.unit || "كروز").trim(),
          warehouse: String(it.warehouse || "1").trim(),
          price: Number(it.price) || 0,
          category: String(it.category || "عام").trim()
        };
        if (map.has(itemNo)) updated++; else added++;
        map.set(itemNo, clean);
      }

      const merged = Array.from(map.values());
      await env.SAGHBINI_KV.put("products", JSON.stringify(merged));
      return jsonRes({ ok: true, added, updated, total: merged.length, products: merged });
    }

    if (path === "/api/orders" && request.method === "GET") {
      const orders = (await env.SAGHBINI_KV.get("orders", "json")) || [];
      const isAdmin = await verifyAdmin(request, env);
      if (isAdmin) return jsonRes({ orders });
      const phone = (url.searchParams.get("phone") || "").trim();
      if (!phone) return jsonRes({ orders: [] });
      return jsonRes({ orders: orders.filter(o => o.customerPhone === phone) });
    }

    if (path === "/api/orders" && request.method === "POST") {
      const body = await request.json();
      const orders = (await env.SAGHBINI_KV.get("orders", "json")) || [];
      const products = (await env.SAGHBINI_KV.get("products", "json")) || DEFAULT_PRODUCTS;
      const prodMap = new Map(products.map(p => [String(p.itemNo), p]));

      const lastNo = orders.length ? Math.max(...orders.map(o => Number(o.invoiceNo) || 7210)) : 7210;
      const invoiceNo = lastNo + 1;

      const items = (body.items || []).map(i => {
        const p = prodMap.get(String(i.itemNo)) || {};
        const qty = Number(i.qty) || 0;
        const price = Number(p.price) || 0;
        return {
          itemNo: String(i.itemNo),
          code: p.code || "",
          name: p.name || i.name || "",
          unit: p.unit || "كروز",
          warehouse: p.warehouse || "1",
          qty,
          price,
          total: Math.round(qty * price)
        };
      }).filter(i => i.qty > 0);

      if (!items.length) return jsonRes({ error: "الطلب فارغ" }, 400);

      const newOrder = {
        id: "ORD-" + invoiceNo,
        invoiceNo,
        customerName: String(body.customerName || "زبون").trim(),
        customerPhone: String(body.customerPhone || "").trim(),
        accountNo: String(body.accountNo || "").trim(),
        status: "new",
        createdAt: new Date().toISOString(),
        receivedAt: null,
        preparedAt: null,
        approvedAt: null,
        items,
        totalAmount: items.reduce((s, x) => s + x.total, 0)
      };

      orders.unshift(newOrder);
      await env.SAGHBINI_KV.put("orders", JSON.stringify(orders.slice(0, 300)));

      await notifyTarget(env, "push:admin", "notif:admin", {
        title: `طلب جديد #${invoiceNo}`,
        body: `من ${newOrder.customerName} (${items.length} أصناف)`
      });

      return jsonRes({ ok: true, order: newOrder }, 201);
    }

    if (path.startsWith("/api/orders/") && request.method === "PATCH") {
      if (!(await verifyAdmin(request, env))) return jsonRes({ error: "غير مصرح" }, 401);
      const id = path.split("/").pop();
      const body = await request.json();
      const orders = (await env.SAGHBINI_KV.get("orders", "json")) || [];
      const idx = orders.findIndex(o => o.id === id);
      if (idx === -1) return jsonRes({ error: "الطلب غير موجود" }, 404);

      const ord = orders[idx];
      const now = new Date().toISOString();

      if (Array.isArray(body.items)) {
        ord.items = body.items.map(i => {
          const qty = Number(i.qty) || 0;
          const price = Number(i.price) || 0;
          return { ...i, qty, price, total: Math.round(qty * price) };
        });
        ord.totalAmount = ord.items.reduce((s, x) => s + x.total, 0);
      }

      if (body.status && body.status !== ord.status) {
        ord.status = body.status;
        if (body.status === "received") ord.receivedAt = now;
        if (body.status === "prepared") ord.preparedAt = now;
        if (body.status === "approved") ord.approvedAt = now;

        const labels = {
          received: "تم استلام طلبك وجاري المراجعة",
          prepared: "تم تجهيز طلبك بالكامل",
          approved: `تم اعتماد وتسعير الفاتورة (${ord.totalAmount.toLocaleString()} ل.س)`
        };
        if (ord.customerPhone && labels[body.status]) {
          await notifyTarget(env, `push:cust:${ord.customerPhone}`, `notif:cust:${ord.customerPhone}`, {
            title: `مؤسسة السغبيني – فاتورة #${ord.invoiceNo}`,
            body: labels[body.status]
          });
        }
      }

      orders[idx] = ord;
      await env.SAGHBINI_KV.put("orders", JSON.stringify(orders));
      return jsonRes({ ok: true, order: ord });
    }

    if (path === "/api/push/subscribe" && request.method === "POST") {
      const { subscription, role, phone } = await request.json();
      if (!subscription || !subscription.endpoint) return jsonRes({ error: "اشتراك غير صالح" }, 400);

      let kvKey = "";
      if (role === "admin") {
        if (!(await verifyAdmin(request, env))) return jsonRes({ error: "غير مصرح" }, 401);
        kvKey = "push:admin";
      } else {
        kvKey = `push:cust:${String(phone || "").trim()}`;
      }

      const list = (await env.SAGHBINI_KV.get(kvKey, "json")) || [];
      if (!list.some(s => s.endpoint === subscription.endpoint)) {
        list.push(subscription);
        await env.SAGHBINI_KV.put(kvKey, JSON.stringify(list.slice(-10)));
      }
      return jsonRes({ ok: true, count: list.length });
    }

    if (path === "/api/push/test" && request.method === "POST") {
      if (!(await verifyAdmin(request, env))) return jsonRes({ error: "غير مصرح" }, 401);
      const report = await notifyTarget(env, "push:admin", "notif:admin", {
        title: "اختبار إشعارات مؤسسة السغبيني",
        body: "الإشعارات الخلفية شغّالة بنجاح 100%"
      });
      return jsonRes({ ok: true, ...report });
    }

    if (path === "/api/push/latest" && request.method === "GET") {
      const role = url.searchParams.get("role") || "cust";
      const phone = (url.searchParams.get("phone") || "").trim();
      const key = role === "admin" ? "notif:admin" : `notif:cust:${phone}`;
      const msg = (await env.SAGHBINI_KV.get(key, "json")) || {
        title: "مؤسسة السغبيني – فرع صلخد",
        body: "يوجد تحديث جديد على الطلبات"
      };
      return jsonRes(msg);
    }

    return jsonRes({ error: "Not Found" }, 404);
  }
};
