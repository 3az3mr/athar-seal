import type {
  GeoPoint,
  TraceCategory,
  TraceRecord,
  VerificationResult,
} from '../types/trace.ts';
import { apiClient, dedupedFetch, fetchWithBackoff } from './apiClient.ts';
import { getApiBaseUrl } from './config.ts';

export interface ServerTraceDto {
  id: string;
  title: string;
  category: TraceCategory;
  mediaType: TraceRecord['mediaType'];
  teaser: string;
  body: string | null;
  unlocked: boolean;
  distanceMeters: number | null;
  placeLabel: string;
  location: GeoPoint;
  unlockRadiusMeters: TraceRecord['unlockRadiusMeters'];
  expiry: TraceRecord['expiry'];
  createdAtIso: string;
  expiresAtIso: string | null;
  proof: TraceRecord['proof'];
}

export interface ServerHealthResponse {
  status: string;
  service: string;
  timestamp: string;
  stats: {
    totalTraces: number;
    visibleTraces: number;
    hiddenTraces: number;
    totalReports: number;
  };
}

export interface CreateTraceResponse {
  idempotentReplay: boolean;
  trace: ServerTraceDto;
}

export interface ReportTraceResponse {
  status: 'reported';
  reportCount: number;
  hidden: boolean;
}

function dtoToTraceRecord(dto: ServerTraceDto): TraceRecord {
  return {
    id: dto.id,
    title: dto.title,
    category: dto.category,
    mediaType: dto.mediaType,
    teaser: dto.teaser,
    body: dto.body ?? '',
    placeLabel: dto.placeLabel,
    location: dto.location,
    unlockRadiusMeters: dto.unlockRadiusMeters,
    expiry: dto.expiry,
    createdAtIso: dto.createdAtIso,
    expiresAtIso: dto.expiresAtIso,
    proof: dto.proof,
    syncState: 'synced',
  };
}

export async function checkServerHealth(signal?: AbortSignal): Promise<ServerHealthResponse> {
  const baseUrl = await getApiBaseUrl();
  return fetchWithBackoff(
    () => apiClient<ServerHealthResponse>(`${baseUrl}/health`, { signal, timeoutMs: 4_000 }),
    { retries: 1, replaySafe: true, baseDelayMs: 250 },
  );
}

export async function fetchRemoteTraces(params: {
  location: GeoPoint;
  category?: TraceCategory | 'all';
  query?: string;
  signal?: AbortSignal;
}): Promise<Array<{ trace: TraceRecord; distanceMeters: number | null; unlocked: boolean }>> {
  const baseUrl = await getApiBaseUrl();
  const qs = new URLSearchParams({
    lat: String(params.location.lat),
    lng: String(params.location.lng),
    accuracyM: String(params.location.accuracyMeters ?? 10),
  });
  if (params.category && params.category !== 'all') qs.set('category', params.category);
  if (params.query?.trim()) qs.set('q', params.query.trim());

  const url = `${baseUrl}/v1/traces?${qs.toString()}`;
  const data = await dedupedFetch(url, () =>
    fetchWithBackoff(
      () =>
        apiClient<{ items: ServerTraceDto[]; count: number }>(url, {
          signal: params.signal,
          timeoutMs: 6_000,
        }),
      { retries: 2, replaySafe: true, baseDelayMs: 300 },
    ),
  );

  return data.items.map((dto) => ({
    trace: dtoToTraceRecord(dto),
    distanceMeters: dto.distanceMeters,
    unlocked: dto.unlocked,
  }));
}

export async function fetchRemoteTraceDetail(
  id: string,
  location: GeoPoint,
  signal?: AbortSignal,
): Promise<{ trace: TraceRecord; distanceMeters: number | null; unlocked: boolean }> {
  const baseUrl = await getApiBaseUrl();
  const qs = new URLSearchParams({
    lat: String(location.lat),
    lng: String(location.lng),
    accuracyM: String(location.accuracyMeters ?? 10),
  });
  const dto = await fetchWithBackoff(
    () =>
      apiClient<ServerTraceDto>(`${baseUrl}/v1/traces/${encodeURIComponent(id)}?${qs.toString()}`, {
        signal,
        timeoutMs: 6_000,
      }),
    { retries: 1, replaySafe: true, baseDelayMs: 250 },
  );
  return {
    trace: dtoToTraceRecord(dto),
    distanceMeters: dto.distanceMeters,
    unlocked: dto.unlocked,
  };
}

export async function publishRemoteTrace(
  trace: TraceRecord,
  idempotencyKey = trace.proof.sealId,
): Promise<CreateTraceResponse> {
  const baseUrl = await getApiBaseUrl();
  return apiClient<CreateTraceResponse>(`${baseUrl}/v1/traces`, {
    method: 'POST',
    timeoutMs: 8_000,
    headers: { 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify({
      title: trace.title,
      category: trace.category,
      mediaType: trace.mediaType,
      teaser: trace.teaser,
      body: trace.body,
      placeLabel: trace.placeLabel,
      location: trace.location,
      unlockRadiusMeters: trace.unlockRadiusMeters,
      expiry: trace.expiry,
      proof: trace.proof,
    }),
  });
}

export async function verifyRemoteTrace(
  sealId: string,
  candidateBody: string,
  signal?: AbortSignal,
): Promise<VerificationResult> {
  const baseUrl = await getApiBaseUrl();
  return apiClient<VerificationResult>(`${baseUrl}/v1/verify`, {
    method: 'POST',
    signal,
    timeoutMs: 6_000,
    body: JSON.stringify({ sealId, body: candidateBody }),
  });
}

export async function reportRemoteTrace(
  traceId: string,
  reason: string,
): Promise<ReportTraceResponse> {
  const baseUrl = await getApiBaseUrl();
  return apiClient<ReportTraceResponse>(`${baseUrl}/v1/traces/${encodeURIComponent(traceId)}/report`, {
    method: 'POST',
    timeoutMs: 6_000,
    body: JSON.stringify({ reason }),
  });
}

export async function buildProofShareUrl(sealId: string): Promise<string> {
  const baseUrl = await getApiBaseUrl();
  return `${baseUrl}/v1/traces/${encodeURIComponent(sealId)}/proof`;
}
