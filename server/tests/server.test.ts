import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loadConfig } from '../src/config.ts';
import { TraceDatabase } from '../src/db.ts';
import { createAtharServer } from '../src/app.ts';
import { nodeSha256 } from '../src/attestationVerifier.ts';
import { createSealProof } from '../../src/utils/sealCrypto.ts';
import { offsetGeoPoint } from '../../src/utils/geo.ts';

async function startTempServer(overrides: { rateLimitPerMinute?: number; maxBodyBytes?: number; reportHideThreshold?: number } = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'athar-srv-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const config = loadConfig({
    port: 0,
    host: '127.0.0.1',
    dbPath,
    rateLimitPerMinute: overrides.rateLimitPerMinute ?? 100,
    maxBodyBytes: overrides.maxBodyBytes ?? 65_536,
    reportHideThreshold: overrides.reportHideThreshold ?? 2,
  });
  const db = new TraceDatabase(dbPath);
  await db.seedIfEmpty();
  const server = createAtharServer({ config, db });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    baseUrl,
    db,
    dbPath,
    async close() {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

test('server: health check and server-side proximity redaction (never leaks locked body)', async () => {
  const srv = await startTempServer();
  try {
    const h = await fetch(`${srv.baseUrl}/health`);
    assert.equal(h.status, 200);
    const hJson = (await h.json()) as { status: string; stats: { visibleTraces: number } };
    assert.equal(hJson.status, 'ok');
    assert.equal(hJson.stats.visibleTraces, 3);

    // Far away (10km north): ALL trace bodies must be null!
    const farRes = await fetch(`${srv.baseUrl}/v1/traces?lat=24.8036&lng=46.6753&accuracyM=8`);
    const farJson = (await farRes.json()) as { items: Array<{ unlocked: boolean; body: string | null }> };
    assert.equal(farJson.items.length, 3);
    assert.ok(farJson.items.every((i) => i.unlocked === false && i.body === null));

    // At seed-1 origin (within 25m): closest trace unlocks and reveals body!
    const nearRes = await fetch(`${srv.baseUrl}/v1/traces?lat=24.7136&lng=46.6753&accuracyM=8`);
    const nearJson = (await nearRes.json()) as { items: Array<{ unlocked: boolean; body: string | null }> };
    assert.equal(nearJson.items[0]?.unlocked, true);
    assert.ok(typeof nearJson.items[0]?.body === 'string' && nearJson.items[0].body.length > 20);

    // Weak GPS accuracy (>2x radius) must NOT unlock even at exact origin!
    const weakRes = await fetch(`${srv.baseUrl}/v1/traces?lat=24.7136&lng=46.6753&accuracyM=120`);
    const weakJson = (await weakRes.json()) as { items: Array<{ unlocked: boolean; body: string | null }> };
    assert.ok(weakJson.items.every((i) => i.unlocked === false && i.body === null));
  } finally {
    await srv.close();
  }
});

test('server: rejects tampered seal hash, supports idempotency, verifies 1-char edits, and renders safe proof HTML', async () => {
  const srv = await startTempServer();
  try {
    const loc = offsetGeoPoint({ lat: 24.7136, lng: 46.6753, accuracyMeters: 8 }, 5, 5);
    const capturedAtIso = new Date().toISOString();
    const proof = await createSealProof(
      {
        title: 'اختبار تكامل حي',
        category: 'witness',
        mediaType: 'note',
        body: 'هذه شهادة حيّة موثّقة لاختبار الخادم الحقيقي.',
        lat: loc.lat,
        lng: loc.lng,
        radiusM: 25,
        capturedAtIso,
        deviceKeyId: 'DEV-INT-01',
      },
      nodeSha256,
    );

    const payload = {
      title: 'اختبار تكامل حي',
      category: 'witness',
      mediaType: 'note',
      teaser: 'معاينة الاختبار',
      body: 'هذه شهادة حيّة موثّقة لاختبار الخادم الحقيقي.',
      placeLabel: 'مختبر التكامل',
      location: loc,
      unlockRadiusMeters: 25,
      expiry: '7d',
      proof,
    };

    // Tampered body must be rejected with 400
    const badRes = await fetch(`${srv.baseUrl}/v1/traces`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, body: 'تم تعديل النص بعد التوقيع بشكل غير مصرح به.' }),
    });
    assert.equal(badRes.status, 400);

    // Authentic seal creates 201
    const okRes = await fetch(`${srv.baseUrl}/v1/traces`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'idem-key-123' },
      body: JSON.stringify(payload),
    });
    assert.equal(okRes.status, 201);

    // Idempotent replay returns 200 without duplicating row
    const replayRes = await fetch(`${srv.baseUrl}/v1/traces`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'idem-key-123' },
      body: JSON.stringify(payload),
    });
    assert.equal(replayRes.status, 200);
    const replayJson = (await replayRes.json()) as { idempotentReplay: boolean };
    assert.equal(replayJson.idempotentReplay, true);
    assert.equal(srv.db.stats().totalTraces, 4);

    // /v1/verify checks exact match vs 1-char tamper
    const vOk = await fetch(`${srv.baseUrl}/v1/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sealId: proof.sealId, body: payload.body }),
    });
    assert.equal(((await vOk.json()) as { status: string }).status, 'verified');

    const vBad = await fetch(`${srv.baseUrl}/v1/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sealId: proof.sealId, body: payload.body + '!' }),
    });
    assert.equal(((await vBad.json()) as { status: string }).status, 'tampered');

    // Proof HTML must not leak locked body
    const proofRes = await fetch(`${srv.baseUrl}/v1/traces/${proof.sealId}/proof`);
    assert.equal(proofRes.status, 200);
    const html = await proofRes.text();
    assert.ok(html.includes(proof.sealId));
    assert.ok(!html.includes(payload.body));
  } finally {
    await srv.close();
  }
});

test('server: community reporting auto-hides trace, enforces rate limit (429), and blocks oversized bodies (413)', async () => {
  const srv = await startTempServer({ rateLimitPerMinute: 6, maxBodyBytes: 1024, reportHideThreshold: 2 });
  try {
    const listRes = await fetch(`${srv.baseUrl}/v1/traces`);
    const listJson = (await listRes.json()) as { items: Array<{ id: string }> };
    const targetId = listJson.items[0]!.id;

    // Report twice -> auto-hidden
    const r1 = await fetch(`${srv.baseUrl}/v1/traces/${targetId}/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'محتوى غير ملائم' }),
    });
    assert.equal(((await r1.json()) as { hidden: boolean }).hidden, false);

    const r2 = await fetch(`${srv.baseUrl}/v1/traces/${targetId}/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'تكرار وسبام' }),
    });
    assert.equal(((await r2.json()) as { hidden: boolean }).hidden, true);

    // Oversized body -> 413
    const huge = await fetch(`${srv.baseUrl}/v1/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sealId: 'x'.repeat(2048) }),
    });
    assert.equal(huge.status, 413);

    // Exhaust rate limit -> 429 with Retry-After
    await fetch(`${srv.baseUrl}/health`);
    await fetch(`${srv.baseUrl}/health`);
    const limited = await fetch(`${srv.baseUrl}/health`);
    assert.equal(limited.status, 429);
    assert.ok(limited.headers.get('retry-after'));
  } finally {
    await srv.close();
  }
});
