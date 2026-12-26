import crypto from 'node:crypto';
import type { SealProof, TraceCategory, CaptureMediaType } from '../../src/types/trace.ts';
import {
  buildCanonicalPayload,
  serializeCanonicalPayload,
  type Sha256DigestFn,
} from '../../src/utils/sealCrypto.ts';

export const nodeSha256: Sha256DigestFn = async (input: string) =>
  crypto.createHash('sha256').update(input, 'utf8').digest('hex');

export interface AttestationVerificationInput {
  title: string;
  category: TraceCategory;
  mediaType: CaptureMediaType;
  body: string;
  lat: number;
  lng: number;
  radiusM: number;
  proof: SealProof;
  mediaDigestHex?: string;
}

export interface AttestationVerificationResult {
  valid: boolean;
  reason?: string;
  expectedCanonicalHash?: string;
  expectedContentHash?: string;
}

/**
 * Port interface for verifying hardware attestation proofs.
 * Swap localSha256Verifier with an Apple App Attest + Google Play Integrity
 * verifier in production without changing route handlers.
 */
export interface AttestationVerifier {
  verify(input: AttestationVerificationInput): Promise<AttestationVerificationResult>;
}

export const localSha256Verifier: AttestationVerifier = {
  async verify(input): Promise<AttestationVerificationResult> {
    if (input.proof.captureSource !== 'live_sensor') {
      return {
        valid: false,
        reason: 'مصدر الالتقاط غير مصرح به — يُقبل الالتقاط الحي فقط.',
      };
    }

    const expectedContentHash = await nodeSha256(input.body.trim());
    if (expectedContentHash !== input.proof.contentHash) {
      return {
        valid: false,
        reason: 'بصمة المحتوى (contentHash) غير مطابقة للنص المرسل.',
        expectedContentHash,
      };
    }

    const canonical = buildCanonicalPayload({
      title: input.title,
      category: input.category,
      mediaType: input.mediaType,
      body: input.body,
      lat: input.lat,
      lng: input.lng,
      radiusM: input.radiusM,
      capturedAtIso: input.proof.capturedAtIso,
      contentHash: expectedContentHash,
    });

    const expectedCanonicalHash = await nodeSha256(serializeCanonicalPayload(canonical));
    if (expectedCanonicalHash !== input.proof.canonicalHash) {
      return {
        valid: false,
        reason: 'البصمة المعيارية (canonicalHash) غير مطابقة لبيانات الأثر.',
        expectedCanonicalHash,
        expectedContentHash,
      };
    }

    const expectedSealId = `AS-${expectedCanonicalHash.slice(0, 6).toUpperCase()}-${expectedCanonicalHash.slice(6, 10).toUpperCase()}`;
    if (input.proof.sealId !== expectedSealId) {
      return {
        valid: false,
        reason: 'رقم الختم (sealId) لا يطابق البصمة المشفّرة.',
        expectedCanonicalHash,
      };
    }

    return {
      valid: true,
      expectedCanonicalHash,
      expectedContentHash,
    };
  },
};
