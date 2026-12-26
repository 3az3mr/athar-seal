import AsyncStorage from '@react-native-async-storage/async-storage';
import type { TraceRecord } from '../types/trace.ts';
import type { AttestationProvider } from './attestation.ts';
import { publishRemoteTrace } from './traceApi.ts';
import { loadCachedTraces, loadOutbox, saveCachedTraces } from './traceRepository.ts';

const OUTBOX_KEY = 'athar_seal:pending_outbox_v1';

export interface OutboxFlushReport {
  syncedCount: number;
  remainingCount: number;
  errors: string[];
}

/**
 * Flushes pending locally-sealed traces to the backend using Idempotency-Key
 * so retries never create duplicate database records.
 */
export async function flushPendingOutbox(
  provider: AttestationProvider,
): Promise<OutboxFlushReport> {
  const outbox = await loadOutbox();
  if (outbox.length === 0) {
    return { syncedCount: 0, remainingCount: 0, errors: [] };
  }

  const remaining: TraceRecord[] = [];
  const syncedIds = new Set<string>();
  const errors: string[] = [];

  for (const record of outbox) {
    try {
      await publishRemoteTrace(record, record.proof.sealId);
      syncedIds.add(record.id);
    } catch (err) {
      remaining.push(record);
      errors.push(err instanceof Error ? err.message : 'تعذّر مزامنة أثر معلّق.');
    }
  }

  await AsyncStorage.setItem(OUTBOX_KEY, JSON.stringify(remaining));

  if (syncedIds.size > 0) {
    const cached = await loadCachedTraces(provider);
    const updated = cached.map((item) =>
      syncedIds.has(item.id) ? { ...item, syncState: 'synced' as const } : item,
    );
    await saveCachedTraces(updated);
  }

  return {
    syncedCount: syncedIds.size,
    remainingCount: remaining.length,
    errors,
  };
}
