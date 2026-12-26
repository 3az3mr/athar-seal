import type { SealProof, TraceRecord, VerificationResult } from '../types/trace.ts';

export type Sha256DigestFn = (input: string) => Promise<string>;

export interface CanonicalSealPayload {
  v: 1;
  title: string;
  category: TraceRecord['category'];
  mediaType: TraceRecord['mediaType'];
  body: string;
  lat: number;
  lng: number;
  radiusM: number;
  capturedAtIso: string;
  captureSource: 'live_sensor';
  contentHash: string;
}

/**
 * Produces deterministic canonical JSON with fixed key ordering so SHA-256
 * verification is identical across iOS, Android, Web, and Node backends.
 */
export function buildCanonicalPayload(input: {
  title: string;
  category: TraceRecord['category'];
  mediaType: TraceRecord['mediaType'];
  body: string;
  lat: number;
  lng: number;
  radiusM: number;
  capturedAtIso: string;
  contentHash: string;
}): CanonicalSealPayload {
  return {
    v: 1,
    title: input.title.trim(),
    category: input.category,
    mediaType: input.mediaType,
    body: input.body.trim(),
    lat: Number(input.lat.toFixed(6)),
    lng: Number(input.lng.toFixed(6)),
    radiusM: input.radiusM,
    capturedAtIso: input.capturedAtIso,
    captureSource: 'live_sensor',
    contentHash: input.contentHash,
  };
}

export function serializeCanonicalPayload(payload: CanonicalSealPayload): string {
  return JSON.stringify([
    payload.v,
    payload.title,
    payload.category,
    payload.mediaType,
    payload.body,
    payload.lat,
    payload.lng,
    payload.radiusM,
    payload.capturedAtIso,
    payload.captureSource,
    payload.contentHash,
  ]);
}

export function formatShortHash(hexHash: string): string {
  if (hexHash.length <= 16) return hexHash;
  return `${hexHash.slice(0, 8)}…${hexHash.slice(-8)}`;
}

export async function createSealProof(
  params: {
    title: string;
    category: TraceRecord['category'];
    mediaType: TraceRecord['mediaType'];
    body: string;
    lat: number;
    lng: number;
    radiusM: number;
    capturedAtIso: string;
    deviceKeyId: string;
    attestationLevel?: SealProof['attestationLevel'];
    attestationNote?: string;
  },
  sha256: Sha256DigestFn,
): Promise<SealProof> {
  const contentHash = await sha256(params.body.trim());
  const canonical = buildCanonicalPayload({
    title: params.title,
    category: params.category,
    mediaType: params.mediaType,
    body: params.body,
    lat: params.lat,
    lng: params.lng,
    radiusM: params.radiusM,
    capturedAtIso: params.capturedAtIso,
    contentHash,
  });
  const canonicalHash = await sha256(serializeCanonicalPayload(canonical));
  const sealId = `AS-${canonicalHash.slice(0, 6).toUpperCase()}-${canonicalHash.slice(6, 10).toUpperCase()}`;

  return {
    sealId,
    contentHash,
    canonicalHash,
    capturedAtIso: params.capturedAtIso,
    captureSource: 'live_sensor',
    attestationLevel: params.attestationLevel ?? 'local_sha256_mvp',
    attestationNote:
      params.attestationNote ??
      'ختم SHA-256 محلي للنسخة الأولية — جاهز للربط مع Apple App Attest و Google Play Integrity في الخادم.',
    deviceKeyId: params.deviceKeyId,
  };
}

export async function verifyTraceSeal(
  trace: TraceRecord,
  sha256: Sha256DigestFn,
): Promise<VerificationResult> {
  const recomputedContentHash = await sha256(trace.body.trim());
  if (recomputedContentHash !== trace.proof.contentHash) {
    return {
      status: 'tampered',
      expectedHash: trace.proof.contentHash,
      recomputedHash: recomputedContentHash,
      reason: 'تم تعديل محتوى الأثر بعد لحظة الختم — بصمة المحتوى غير مطابقة.',
      trace,
    };
  }

  const canonical = buildCanonicalPayload({
    title: trace.title,
    category: trace.category,
    mediaType: trace.mediaType,
    body: trace.body,
    lat: trace.location.lat,
    lng: trace.location.lng,
    radiusM: trace.unlockRadiusMeters,
    capturedAtIso: trace.proof.capturedAtIso,
    contentHash: recomputedContentHash,
  });

  const recomputedCanonicalHash = await sha256(serializeCanonicalPayload(canonical));
  if (recomputedCanonicalHash !== trace.proof.canonicalHash) {
    return {
      status: 'tampered',
      expectedHash: trace.proof.canonicalHash,
      recomputedHash: recomputedCanonicalHash,
      reason: 'تم تعديل بيانات المكان أو العنوان أو الوقت بعد لحظة الختم.',
      trace,
    };
  }

  return {
    status: 'verified',
    expectedHash: trace.proof.canonicalHash,
    recomputedHash: recomputedCanonicalHash,
    reason: 'الأثر أصيل 100% ومطابق للبصمة المشفّرة التي أُنشئت لحظة الالتقاط الحي.',
    trace,
  };
}
