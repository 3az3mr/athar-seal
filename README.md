# أثَر مختوم — Athar Seal (RAW TRACE)

تطبيق موبايل متكامل + خادم API حقيقي بـ SQLite، يدمج فكرتين:
- **أثر المكان (`TRACE`):** كبسولات معرفة وصوت وصور مقفولة جغرافيًا — لا تُنشأ ولا تُفتح إلا وأنت واقف في نطاقها.
- **ختم الحقيقة (`RAW SEAL`):** التقاط حي مباشر بدون رفع من المعرض أو تعديل AI، مع بصمة `SHA-256` معيارية تكشف أي تلاعب ولو بحرف واحد.

## ما تم بناؤه هنا (جاهز للتشغيل)

### 1. تطبيق الموبايل (`src/` — Expo SDK 53 + React Native + TypeScript)
- **الرادار (`src/app/(tabs)/index.tsx`):** خريطة رادار SVG تفاعلية بدون حاجة لمفتاح Google Maps، بحث وتصفية، وضع عدم اتصال مع طابور مزامنة، وإعدادات الخادم.
- **الختم الحي (`src/app/(tabs)/seal.tsx`):** كاميرا حيّة حقيقية (`expo-camera`) بدون زر رفع من الاستوديو، حساب `SHA-256` للقطة لحظة التصوير، حفظ محلي احتياطي (`AsyncStorage` outbox)، وإرسال مباشر للخادم بمفتاح `Idempotency-Key`.
- **مختبر التحقق (`src/app/(tabs)/verify.tsx`):** تجربة تعديل أي حرف وكشف التلاعب فورًا.
- **تفاصيل الأثر (`src/app/trace/[id].tsx`):** فتح/قفل حسب الموقع الفعلي من الخادم، مشاركة شهادة الختم (`Share.share`)، ونظام إبلاغ مجتمعي (`POST /v1/traces/:id/report`).

### 2. الخادم الكامل (`server/` — Node 22 + `node:sqlite`, صفر تبعيات خارجية)
- `GET /health` — حالة الخادم وإحصائيات قاعدة البيانات.
- `GET /v1/traces` — بحث وتصفية جغرافية مع **حجب محتوى الآثار المقفولة من الخادم نفسه** (لا يُرسل `body` عبر الشبكة خارج النطاق).
- `GET /v1/traces/:id` — تفاصيل الأثر مع التحقق الجغرافي ودقة GPS.
- `POST /v1/traces` — التحقق من بصمة `SHA-256` + دعم `Idempotency-Key` + رفض أي تلاعب (`400`).
- `POST /v1/verify` — تحقق مستقل يكشف تعديل أي حرف.
- `GET /v1/traces/:id/proof` — صفحة شهادة ختم HTML آمنة (RTL، محمية من XSS ولا تكشف المحتوى المقفل).
- `POST /v1/traces/:id/report` — إبلاغ مجتمعي مع إخفاء تلقائي بعد تجاوز الحد.
- حماية: Rate Limiting (`429` + `Retry-After`)، حد حجم الطلب (`413`)، رؤوس أمان HTTP، و`CORS`.

### 3. البناء والنشر والاختبارات
- `eas.json` (APK داخلي / AAB & IPA للمتاجر)
- `Dockerfile` و`docker-compose.yml` (خادم غير جذر مع Volume دائم لقاعدة SQLite)
- `.github/workflows/ci.yml` (تشغيل الاختبارات وTypeScript check تلقائيًا)
- `.env.example`

## أوامر التشغيل السريع

```bash
# 1) تشغيل الاختبارات (الوحدة + تكامل الخادم الحقيقي)
npm run test:all

# 2) تشغيل الخادم محليًا (Node 22+)
npm run server
# أو عبر Docker:
docker compose up --build -d

# 3) تشغيل تطبيق الموبايل
npm install
npm run typecheck
EXPO_PUBLIC_API_URL=http://<YOUR_SERVER_IP>:4040 npm run start

# 4) بناء APK للأندرويد عبر Expo EAS
npx eas build -p android --profile preview
```

## ما ستحتاجه فقط خارج هذا المشروع عند النشر العام
1. **استضافة للخادم** (VPS / Fly.io / Railway / Render) باستخدام الـ `Dockerfile` الجاهز عشان الموبايلات توصل لنفس السيرفر.
2. **حسابات المتاجر (اختياري للـ APK المباشر، ومطلوب للنشر العام):**
   - حساب **Expo** مجاني لتشغيل `eas build`.
   - **Google Play Developer** ($25 مرة واحدة) للنشر على Google Play.
   - **Apple Developer** ($99/سنة) للنشر على App Store.
3. **ترقيات ما بعد الإطلاق الأولي (اختياري عند التوسّع):**
   - ربط `server/src/attestationVerifier.ts` بـ **Apple App Attest** و **Google Play Integrity API** وطابع زمني موثوق (RFC 3161).
   - تخزين ملفات الصور/الصوت نفسها على Object Storage (مثل S3 أو Cloudflare R2) بدل تخزين البصمة فقط.
   - إضافة تسجيل صوتي حي كامل (`expo-audio`).
