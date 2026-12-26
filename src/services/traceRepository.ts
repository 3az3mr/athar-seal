import AsyncStorage from '@react-native-async-storage/async-storage';
import type { GeoPoint, SealDraft, TraceRecord } from '../types/trace.ts';
import { offsetGeoPoint } from '../utils/geo.ts';
import { createSealProof, type Sha256DigestFn } from '../utils/sealCrypto.ts';
import type { AttestationProvider } from './attestation.ts';

/**
 * NOTE (react-native-architecture):
 * AsyncStorage is unencrypted; persist ONLY allowlisted public trace records
 * and pending non-secret outbox drafts. Never store tokens or private keys here.
 */
const CACHE_KEY = 'athar_seal:public_traces_v1';
const OUTBOX_KEY = 'athar_seal:pending_outbox_v1';

export const DEFAULT_ORIGIN: GeoPoint = {
  lat: 24.7136,
  lng: 46.6753,
  accuracyMeters: 8,
};

function computeExpiryIso(createdAtIso: string, expiry: SealDraft['expiry']): string | null {
  if (expiry === 'permanent') return null;
  const createdMs = new Date(createdAtIso).getTime();
  const hours = expiry === '24h' ? 24 : 24 * 7;
  return new Date(createdMs + hours * 3_600_000).toISOString();
}

export async function buildSeedTraces(sha256: Sha256DigestFn, origin: GeoPoint = DEFAULT_ORIGIN): Promise<TraceRecord[]> {
  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3_600_000).toISOString();
  const seeds: Array<{
    id: string;
    title: string;
    category: TraceRecord['category'];
    mediaType: TraceRecord['mediaType'];
    teaser: string;
    body: string;
    placeLabel: string;
    northM: number;
    eastM: number;
    radiusM: TraceRecord['unlockRadiusMeters'];
    expiry: TraceRecord['expiry'];
    capturedAtIso: string;
  }> = [
    {
      id: 'seed-1',
      title: 'تحذير مهم عن عزل الصوت في المبنى',
      category: 'warning',
      mediaType: 'voice',
      teaser: 'ملاحظة مختومة من ساكن سابق على بُعد أمتار منك.',
      body: 'قبل ما توقّع عقد الإيجار: الشقة ممتازة في الشتا لكن عزل الصوت ناحية الشارع الشرقي ضعيف بعد الساعة 11 مساءً، والضغط في الموية بيقل بالدور الرابع الصبح.',
      placeLabel: 'مدخل المبنى السكني — طريق الملك فهد',
      northM: 12,
      eastM: 8,
      radiusM: 25,
      expiry: 'permanent',
      capturedAtIso: hoursAgo(36),
    },
    {
      id: 'seed-2',
      title: 'أفضل طاولة هادية للشغل وقت الغروب',
      category: 'secret',
      mediaType: 'photo',
      teaser: 'سر صغير تركه شخص واقف عند الزاوية الغربية.',
      body: 'الطاولة رقم 4 عند الشباك الجانبي فيها فيش كهرباء مخفي تحت الرف، وضوء الغروب ما يضرب الشاشة بين 4:30 و6:00 مساءً.',
      placeLabel: 'ركن المقهى الغربي — حي العليا',
      northM: 42,
      eastM: 20,
      radiusM: 50,
      expiry: '7d',
      capturedAtIso: hoursAgo(12),
    },
    {
      id: 'seed-3',
      title: 'توثيق لحظي لازدحام البوابة الشمالية',
      category: 'witness',
      mediaType: 'photo',
      teaser: 'شهادة حيّة غير معدّلة لحالة المدخل الآن.',
      body: 'الصف عند البوابة الشمالية متحرّك خلال 6 دقائق فقط، بينما البوابة الشرقية مقفولة للصيانة حاليًا. الأفضل استخدام المسار الأيمن.',
      placeLabel: 'الساحة الشمالية — الممر الرئيسي',
      northM: 95,
      eastM: 60,
      radiusM: 50,
      expiry: '24h',
      capturedAtIso: hoursAgo(2),
    },
  ];

  const records: TraceRecord[] = [];
  for (const s of seeds) {
    const location = offsetGeoPoint(origin, s.northM, s.eastM);
    const proof = await createSealProof(
      {
        title: s.title,
        category: s.category,
        mediaType: s.mediaType,
        body: s.body,
        lat: location.lat,
        lng: location.lng,
        radiusM: s.radiusM,
        capturedAtIso: s.capturedAtIso,
        deviceKeyId: 'DEV-SEED-001',
      },
      sha256,
    );
    records.push({
      id: s.id,
      title: s.title,
      category: s.category,
      mediaType: s.mediaType,
      teaser: s.teaser,
      body: s.body,
      placeLabel: s.placeLabel,
      location,
      unlockRadiusMeters: s.radiusM,
      expiry: s.expiry,
      createdAtIso: s.capturedAtIso,
      expiresAtIso: computeExpiryIso(s.capturedAtIso, s.expiry),
      proof,
      syncState: 'synced',
    });
  }
  return records;
}

export async function loadCachedTraces(provider: AttestationProvider): Promise<TraceRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) return parsed as TraceRecord[];
    }
  } catch {
    // Fall back to deterministic seed list when cache is unavailable or corrupt.
  }
  const seeds = await buildSeedTraces(provider.getDigestFn());
  await saveCachedTraces(seeds);
  return seeds;
}

export async function saveCachedTraces(traces: TraceRecord[]): Promise<void> {
  try {
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(traces));
  } catch {
    // Non-fatal in preview/restricted storage environments.
  }
}

export async function loadOutbox(): Promise<TraceRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(OUTBOX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as TraceRecord[]) : [];
  } catch {
    return [];
  }
}

export async function enqueueSealedTrace(
  draft: SealDraft,
  provider: AttestationProvider,
  isOnline: boolean,
): Promise<TraceRecord> {
  const capturedAtIso = new Date().toISOString();
  const attestation = await provider.attestCapture();
  const proof = await createSealProof(
    {
      title: draft.title,
      category: draft.category,
      mediaType: draft.mediaType,
      body: draft.body,
      lat: draft.location.lat,
      lng: draft.location.lng,
      radiusM: draft.unlockRadiusMeters,
      capturedAtIso,
      deviceKeyId: attestation.deviceKeyId,
      attestationLevel: attestation.level,
      attestationNote: attestation.note,
    },
    provider.getDigestFn(),
  );

  const record: TraceRecord = {
    id: proof.sealId,
    title: draft.title.trim(),
    category: draft.category,
    mediaType: draft.mediaType,
    teaser: draft.teaser.trim() || 'أثر مختوم حي ينتظرك عند الاقتراب من النقطة.',
    body: draft.body.trim(),
    placeLabel: draft.placeLabel.trim() || 'موقع مختوم مباشر',
    location: {
      lat: Number(draft.location.lat.toFixed(6)),
      lng: Number(draft.location.lng.toFixed(6)),
      accuracyMeters: draft.location.accuracyMeters ?? 8,
    },
    unlockRadiusMeters: draft.unlockRadiusMeters,
    expiry: draft.expiry,
    createdAtIso: capturedAtIso,
    expiresAtIso: computeExpiryIso(capturedAtIso, draft.expiry),
    proof,
    syncState: isOnline ? 'synced' : 'pending_outbox',
  };

  const existing = await loadCachedTraces(provider);
  const next = [record, ...existing.filter((t) => t.id !== record.id)];
  await saveCachedTraces(next);

  if (!isOnline) {
    const outbox = await loadOutbox();
    const deduped = [record, ...outbox.filter((t) => t.id !== record.id)];
    try {
      await AsyncStorage.setItem(OUTBOX_KEY, JSON.stringify(deduped));
    } catch {
      // Keep record in main cache.
    }
  }

  return record;
}
