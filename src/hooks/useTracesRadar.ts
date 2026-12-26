import { useCallback, useEffect, useRef, useState } from 'react';
import * as Location from 'expo-location';
import type { GeoPoint, RadarTraceItem, RadarUiState, TraceRecord } from '../types/trace.ts';
import { calculateDistanceMeters, canUnlockAtDistance } from '../utils/geo.ts';
import { localMvpAttestationProvider } from '../services/attestation.ts';
import { fetchRemoteTraces } from '../services/traceApi.ts';
import {
  DEFAULT_ORIGIN,
  loadCachedTraces,
  loadOutbox,
  saveCachedTraces,
} from '../services/traceRepository.ts';

interface UseTracesRadarOptions {
  /** Preview toggle to simulate network failure / offline mode cleanly. */
  isOfflineSimulated?: boolean;
}

export function useTracesRadar(options: UseTracesRadarOptions = {}) {
  const { isOfflineSimulated = false } = options;
  const [state, setState] = useState<RadarUiState>({ kind: 'loading' });
  const [userLocation, setUserLocation] = useState<GeoPoint>(DEFAULT_ORIGIN);
  const controllerRef = useRef<AbortController | null>(null);

  const loadRadar = useCallback(
    async (overrideLocation?: GeoPoint) => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;

      setState((prev) => (prev.kind === 'ready' ? prev : { kind: 'loading' }));

      try {
        let activeLocation = overrideLocation ?? userLocation;

        if (!overrideLocation) {
          const perm = await Location.requestForegroundPermissionsAsync();
          if (controller.signal.aborted || controllerRef.current !== controller) return;

          if (perm.status !== 'granted') {
            setState({ kind: 'permission_denied', permission: 'location' });
            return;
          }

          try {
            const pos = await Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.Balanced,
            });
            activeLocation = {
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
              accuracyMeters: pos.coords.accuracy ?? 10,
            };
            setUserLocation(activeLocation);
          } catch {
            // Retain last known / default origin on simulator GPS unavailability.
          }
        } else {
          setUserLocation(overrideLocation);
        }

        const outbox = await loadOutbox();

        if (!isOfflineSimulated) {
          try {
            const remoteItems = await fetchRemoteTraces({
              location: activeLocation,
              signal: controller.signal,
            });
            if (controller.signal.aborted || controllerRef.current !== controller) return;

            const remoteTraces = remoteItems.map((r) => r.trace);
            // Keep pending local outbox traces visible on top until flushed to server.
            const merged = [
              ...outbox,
              ...remoteTraces.filter((r) => !outbox.some((o) => o.id === r.id)),
            ];
            await saveCachedTraces(merged);

            const items: RadarTraceItem[] = remoteItems.map((r) => ({
              trace: r.trace,
              distanceMeters: r.distanceMeters ?? calculateDistanceMeters(activeLocation, r.trace.location),
              isUnlockedByProximity: r.unlocked,
            }));

            for (const pending of outbox) {
              if (!items.some((i) => i.trace.id === pending.id)) {
                const distanceMeters = calculateDistanceMeters(activeLocation, pending.location);
                items.unshift({
                  trace: pending,
                  distanceMeters,
                  isUnlockedByProximity: canUnlockAtDistance(
                    distanceMeters,
                    pending.unlockRadiusMeters,
                    activeLocation.accuracyMeters ?? 10,
                  ),
                });
              }
            }

            setState({
              kind: 'ready',
              items: items.sort((a, b) => a.distanceMeters - b.distanceMeters),
              isOffline: false,
              staleCache: false,
              pendingOutboxCount: outbox.length,
            });
            return;
          } catch (err) {
            if (err instanceof Error && err.name === 'AbortError') return;
            // Gracefully fall back to local cache if backend server is unreachable.
          }
        }

        const cached = await loadCachedTraces(localMvpAttestationProvider);
        if (controller.signal.aborted || controllerRef.current !== controller) return;

        const items = buildSortedRadarItems(cached, activeLocation);

        if (isOfflineSimulated && items.length === 0) {
          setState({ kind: 'offline_empty' });
          return;
        }

        setState({
          kind: 'ready',
          items,
          isOffline: true,
          staleCache: true,
          pendingOutboxCount: outbox.length,
        });
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (controllerRef.current !== controller) return;
        setState({
          kind: 'error',
          message: 'تعذّر تحديث رادار الآثار القريبة. تأكد من الاتصال وحاول مجددًا.',
          retryable: true,
        });
      }
    },
    [isOfflineSimulated, userLocation],
  );

  useEffect(() => {
    void loadRadar();
    return () => {
      controllerRef.current?.abort();
    };
  }, [loadRadar]);

  return { state, userLocation, reload: loadRadar };
}

function buildSortedRadarItems(traces: TraceRecord[], userLocation: GeoPoint): RadarTraceItem[] {
  return traces
    .map((trace) => {
      const distanceMeters = calculateDistanceMeters(userLocation, trace.location);
      return {
        trace,
        distanceMeters,
        isUnlockedByProximity: canUnlockAtDistance(
          distanceMeters,
          trace.unlockRadiusMeters,
          userLocation.accuracyMeters ?? 10,
        ),
      };
    })
    .sort((a, b) => a.distanceMeters - b.distanceMeters);
}
