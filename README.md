# تطبيق مؤسسة السغبيني التجارية – فرع صلخد

تطبيق ويب خفيف (PWA) لطلبات الجملة (التبغ والمشروبات) مع ربط مباشر ببرنامج **الرشيد** (نسخ ولصق + تصدير Excel/CSV) وطباعة الوصل الحراري (80mm)، وإشعارات خلفية (VAPID Web Push) عبر **Cloudflare Workers + KV**.

## محتويات الحزمة
- `index.html`: الواجهة الكاملة (واجهة الزبون + لوحة الموزّع المخفية بـ 5 ضغطات على الشعار).
- `api.js`: طبقة الربط مع Cloudflare Worker (مع وضع تجريبي محلي تلقائي لحين ربط السيرفر).
- `sw.js`: Service Worker لإشعارات الخلفية وتحديث الطلبات تلقائياً.
- `manifest.json`, `logo.svg`, `logo-192.png`, `logo-512.png`: ملفات التثبيت كـ PWA على الموبايل والكمبيوتر.
- `worker.js`: كود السيرفر للرفع على Cloudflare Workers.

## خطوات التشغيل السريع
1. **GitHub Pages:** ارفع كل الملفات (ما عدا `worker.js` اختياري) لمستودع Public وفعّل GitHub Pages من `Settings -> Pages -> main / root`.
2. **Cloudflare Worker:**
   - أنشئ KV Namespace باسم `SAGHBINI_KV`.
   - أنشئ Worker جديد والصق فيه محتوى `worker.js`، ثم اربط `SAGHBINI_KV` من `Settings -> Bindings`.
   - أضف المتغيرات السرية في `Settings -> Variables & Secrets`:
     - `ADMIN_PASS` (رمز دخول الأدمن)
     - `AUTH_SECRET` (نص عشوائي طويل)
     - `VAPID_PUBLIC_KEY` و `VAPID_PRIVATE_JWK`
     - `VAPID_SUBJECT` (مثل `mailto:saghbini.salkhad@gmail.com`)
3. **الربط:** ضع رابط الـ `workers.dev` داخل `api.js` و `sw.js` (أو أدخله مباشرةً من تبويب **المواد والإعدادات** بلوحة الأدمن).

## دخول الأدمن
اضغط **5 مرات متتالية على الشعار (اللوغو)** في أعلى التطبيق وأدخل رمز المرور (الافتراضي بالوضع التجريبي: `1234`).
