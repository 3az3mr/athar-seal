export type TraceCategory = 'warning' | 'moment' | 'secret' | 'witness';

export type CaptureMediaType = 'photo' | 'voice' | 'note';

export type UnlockRadiusMeters = 25 | 50 | 100;

export type ExpiryPolicy = '24h' | '7d' | 'permanent';

export type AttestationLevel = 'local_sha256_mvp' | 'hardware_attested';

export type SyncState = 'synced' | 'pending_outbox' | 'failed';

export interface GeoPoint {
  lat: number;
  lng: number;
  accuracyMeters?: number;
}

export interface SealProof {
  sealId: string;
  contentHash: string;
  canonicalHash: string;
  capturedAtIso: string;
  captureSource: 'live_sensor';
  attestationLevel: AttestationLevel;
  attestationNote: string;
  deviceKeyId: string;
}

export interface TraceRecord {
  id: string;
  title: string;
  category: TraceCategory;
  mediaType: CaptureMediaType;
  /** Visible preview text even while locked (never leaks secret body). */
  teaser: string;
  /** Only shown when user stands within unlockRadiusMeters. */
  body: string;
  placeLabel: string;
  location: GeoPoint;
  unlockRadiusMeters: UnlockRadiusMeters;
  expiry: ExpiryPolicy;
  createdAtIso: string;
  expiresAtIso: string | null;
  proof: SealProof;
  syncState: SyncState;
}

export interface RadarTraceItem {
  trace: TraceRecord;
  distanceMeters: number;
  isUnlockedByProximity: boolean;
}

export type VerificationStatus = 'verified' | 'tampered' | 'not_found' | 'invalid_input';

export interface VerificationResult {
  status: VerificationStatus;
  recomputedHash?: string;
  expectedHash?: string;
  reason: string;
  trace?: TraceRecord;
}

export type RadarUiState =
  | { kind: 'loading' }
  | { kind: 'permission_denied'; permission: 'location' | 'camera' }
  | { kind: 'offline_empty' }
  | { kind: 'error'; message: string; retryable: boolean }
  | { kind: 'ready'; items: RadarTraceItem[]; isOffline: boolean; staleCache: boolean; pendingOutboxCount: number };

export interface SealDraft {
  title: string;
  category: TraceCategory;
  mediaType: CaptureMediaType;
  teaser: string;
  body: string;
  placeLabel: string;
  unlockRadiusMeters: UnlockRadiusMeters;
  expiry: ExpiryPolicy;
  location: GeoPoint;
}
