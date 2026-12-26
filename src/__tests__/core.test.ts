import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  calculateDistanceMeters,
  canUnlockAtDistance,
  formatDistanceArabic,
  offsetGeoPoint,
} from '../utils/geo.ts';
import { createSealProof, verifyTraceSeal } from '../utils/sealCrypto.ts';
import { ApiError, dedupedFetch, fetchWithBackoff } from '../services/apiClient.ts';
import type { TraceRecord } from '../types/trace.ts';

const nodeSha256 = async (input: string) =>
  crypto.createHash('sha256').update(input, 'utf8').digest('hex');

test('geo: calculates distance and respects accuracy bounds', () => {
  const origin = { lat: 24.7136, lng: 46.6753, accuracyMeters: 8 };
  const nearby = offsetGeoPoint(origin, 12, 8);
  const d = calculateDistanceMeters(origin, nearby);

  assert.ok(d >= 12 && d <= 18, `Expected ~14m, got ${d}m`);
  assert.equal(canUnlockAtDistance(d, 25, 8), true);
  assert.equal(canUnlockAtDistance(d, 10, 8), false);
  // Weak GPS accuracy (> 2x radius) must NOT falsely unlock a tight geo-fence.
  assert.equal(canUnlockAtDistance(5, 25, 80), false);
  assert.equal(formatDistanceArabic(42), '42 م');
  assert.equal(formatDistanceArabic(1450), '1.5 كم');
});

test('sealCrypto: verifies authentic trace and detects 1-char body or location tampering', async () => {
  const location = { lat: 24.7136, lng: 46.6753, accuracyMeters: 8 };
  const capturedAtIso = '2026-12-22T10:00:00.000Z';

  const proof = await createSealProof(
    {
      title: 'تحذير عزل الصوت',
      category: 'warning',
      mediaType: 'note',
      body: 'عزل الصوت ضعيف بعد الساعة 11 مساءً',
      lat: location.lat,
      lng: location.lng,
      radiusM: 25,
      capturedAtIso,
      deviceKeyId: 'DEV-TEST',
    },
    nodeSha256,
  );

  const trace: TraceRecord = {
    id: proof.sealId,
    title: 'تحذير عزل الصوت',
    category: 'warning',
    mediaType: 'note',
    teaser: 'معاينة',
    body: 'عزل الصوت ضعيف بعد الساعة 11 مساءً',
    placeLabel: 'الرياض',
    location,
    unlockRadiusMeters: 25,
    expiry: 'permanent',
    createdAtIso: capturedAtIso,
    expiresAtIso: null,
    proof,
    syncState: 'synced',
  };

  assert.match(proof.sealId, /^AS-[0-9A-F]{6}-[0-9A-F]{4}$/);

  const ok = await verifyTraceSeal(trace, nodeSha256);
  assert.equal(ok.status, 'verified');

  const bodyTampered = await verifyTraceSeal(
    { ...trace, body: 'عزل الصوت ضعيف بعد الساعة 10 مساءً' },
    nodeSha256,
  );
  assert.equal(bodyTampered.status, 'tampered');

  const locTampered = await verifyTraceSeal(
    { ...trace, location: { ...location, lat: 24.7236 } },
    nodeSha256,
  );
  assert.equal(locTampered.status, 'tampered');
});

test('apiClient: retries only replay-safe transient failures and deduplicates in-flight calls', async () => {
  let attempts = 0;
  const result = await fetchWithBackoff(
    async () => {
      attempts += 1;
      if (attempts < 2) throw new ApiError('temporary', 'HTTP_ERROR', 503);
      return 'ok';
    },
    { retries: 2, baseDelayMs: 5, replaySafe: true, jitter: false },
  );
  assert.equal(result, 'ok');
  assert.equal(attempts, 2);

  let nonSafeAttempts = 0;
  await assert.rejects(() =>
    fetchWithBackoff(
      async () => {
        nonSafeAttempts += 1;
        throw new ApiError('server error', 'HTTP_ERROR', 500);
      },
      { retries: 3, baseDelayMs: 5, replaySafe: false, jitter: false },
    ),
  );
  assert.equal(nonSafeAttempts, 1);

  let callCount = 0;
  const [a, b] = await Promise.all([
    dedupedFetch('radar:24.7,46.6', async () => {
      callCount += 1;
      await new Promise((r) => setTimeout(r, 15));
      return { count: 3 };
    }),
    dedupedFetch('radar:24.7,46.6', async () => {
      callCount += 1;
      return { count: 99 };
    }),
  ]);
  assert.equal(callCount, 1);
  assert.deepEqual(a, b);
});
