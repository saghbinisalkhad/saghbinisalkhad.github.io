# تطبيق مؤسسة السغبيني التجارية – فرع صلخد (PWA v2)

تطبيق ويب تقدمي (PWA) مربوط جاهز على:
- **الواجهة:** `https://saghbinisalkhad.github.io`
- **السيرفر (Cloudflare Worker):** `https://saghbini-salkhad-api.saghbinisalkhad.workers.dev`

## التحديثات في هذه النسخة (v2)
1. **PWA كامل وقابل للتثبيت:** تسجيل تلقائي للـ Service Worker، تخزين مؤقت لملفات الواجهة للعمل السريع على الـ 3G، وزر **تثبيت التطبيق** في الشريط العلوي.
2. **إصلاح وتقوية إشعارات الخلفية (VAPID Web Push):**
   - حفظ هوية الإشعارات (أدمن / رقم زبون) داخل Cache API في `sw.js` حتى لا تضيع عند نوم الـ Service Worker.
   - انتظار `navigator.serviceWorker.ready` قبل الاشتراك لتجنب أخطاء التفعيل من أول مرة.
   - إضافة `Urgency: high` وحذف الاشتراكات المنتهية تلقائياً في `worker.js`، مع زر **تجربة إشعار** داخل لوحة الأدمن.

## خطوات التحديث السريع
1. ارفع كل الملفات (ما عدا `worker.js`) إلى مستودع `saghbinisalkhad.github.io` واستبدل القديمة.
2. انسخ محتوى `worker.js` المحدّث إلى Cloudflare Worker واضغط **Deploy** (نفس المتغيرات والـ KV بدون أي تغيير).
