import type { TraceRecord } from '../../src/types/trace.ts';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Renders a shareable, XSS-safe RTL Arabic proof certificate HTML page.
 * Notice: NEVER includes the locked `body` content — only public seal metadata.
 */
export function renderProofCertificateHtml(trace: TraceRecord, isHidden: boolean): string {
  const statusText = isHidden
    ? 'معلّق للمراجعة المجتمعية'
    : 'أصيل ومختوم بالبصمة الرقمية';
  const statusColor = isHidden ? '#F59E0B' : '#10B981';

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>شهادة ختم ${escapeHtml(trace.proof.sealId)} — أثَر مختوم</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #0B0F17; color: #F8FAFC; padding: 24px; }
    .card { max-width: 640px; margin: 0 auto; background: #121826; border: 1px solid #253046; border-radius: 16px; padding: 24px; }
    .badge { display: inline-block; padding: 6px 12px; border-radius: 8px; border: 1px solid ${statusColor}; color: ${statusColor}; font-size: 13px; font-weight: 700; }
    h1 { font-size: 22px; margin: 16px 0 8px; }
    p { color: #A8B5C8; line-height: 1.6; margin: 0 0 16px; }
    dl { display: grid; grid-template-columns: 1fr; gap: 10px; border-top: 1px solid #253046; padding-top: 16px; margin: 0; }
    dt { color: #7888A1; font-size: 12px; }
    dd { margin: 2px 0 0; font-family: ui-monospace, SFMono-Regular, monospace; font-size: 13px; word-break: break-all; }
    .note { margin-top: 18px; padding-top: 14px; border-top: 1px solid #253046; font-size: 12px; color: #7888A1; }
  </style>
</head>
<body>
  <main class="card">
    <span class="badge">${escapeHtml(statusText)}</span>
    <h1>${escapeHtml(trace.title)}</h1>
    <p>${escapeHtml(trace.teaser)}</p>
    <dl>
      <div><dt>رقم الختم</dt><dd dir="ltr">${escapeHtml(trace.proof.sealId)}</dd></div>
      <div><dt>المكان</dt><dd>${escapeHtml(trace.placeLabel)}</dd></div>
      <div><dt>الإحداثيات (نطاق الفتح ${trace.unlockRadiusMeters} م)</dt><dd dir="ltr">${trace.location.lat.toFixed(6)}, ${trace.location.lng.toFixed(6)}</dd></div>
      <div><dt>وقت الالتقاط الحي</dt><dd dir="ltr">${escapeHtml(trace.proof.capturedAtIso)}</dd></div>
      <div><dt>البصمة المعيارية (SHA-256)</dt><dd dir="ltr">${escapeHtml(trace.proof.canonicalHash)}</dd></div>
      <div><dt>بصمة المحتوى (SHA-256)</dt><dd dir="ltr">${escapeHtml(trace.proof.contentHash)}</dd></div>
      <div><dt>مصدر الالتقاط</dt><dd>live_sensor — لا يدعم الرفع من المعرض</dd></div>
    </dl>
    <p class="note">
      محتوى الأثر محمي ولا يظهر هنا — افتحه عبر تطبيق «أثَر مختوم» عند وقوفك فعليًا داخل نطاق ${trace.unlockRadiusMeters} م.
    </p>
  </main>
</body>
</html>`;
}
