import * as Crypto from 'expo-crypto';
import type { AttestationLevel } from '../types/trace.ts';
import type { Sha256DigestFn } from '../utils/sealCrypto.ts';

export interface AttestationResult {
  level: AttestationLevel;
  deviceKeyId: string;
  note: string;
}

/**
 * Port interface allowing clean swap from the honest local MVP adapter
 * to server-verified Apple App Attest (iOS) / Google Play Integrity (Android).
 */
export interface AttestationProvider {
  getDigestFn(): Sha256DigestFn;
  attestCapture(): Promise<AttestationResult>;
}

export const localMvpAttestationProvider: AttestationProvider = {
  getDigestFn(): Sha256DigestFn {
    return async (input: string) =>
      Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, input);
  },
  async attestCapture(): Promise<AttestationResult> {
    const raw = await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      'athar-seal-mvp-local-device-key',
    );
    return {
      level: 'local_sha256_mvp',
      deviceKeyId: `DEV-${raw.slice(0, 8).toUpperCase()}`,
      note: 'ختم SHA-256 محلي للنسخة الأولية — يتطلب ربط الخادم مع App Attest / Play Integrity لإثبات العتاد الكامل.',
    };
  },
};
