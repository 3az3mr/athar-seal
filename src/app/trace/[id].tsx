import React, { useEffect, useState } from 'react';
import { ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Lock, MapPin, Unlock } from 'lucide-react-native';
import type { TraceRecord } from '../../types/trace.ts';
import { localMvpAttestationProvider } from '../../services/attestation.ts';
import { DEFAULT_ORIGIN, loadCachedTraces } from '../../services/traceRepository.ts';
import {
  buildProofShareUrl,
  fetchRemoteTraceDetail,
  reportRemoteTrace,
} from '../../services/traceApi.ts';
import {
  calculateDistanceMeters,
  canUnlockAtDistance,
  formatDistanceArabic,
} from '../../utils/geo.ts';
import { formatShortHash } from '../../utils/sealCrypto.ts';
import { tokens } from '../../theme/tokens.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Card } from '../../components/ui/Card.tsx';
import { StateView } from '../../components/ui/StateView.tsx';
import { SealProofBadge } from '../../components/features/SealProofBadge.tsx';

export default function TraceDetailScreen() {
  const { id, userLat, userLng } = useLocalSearchParams<{
    id: string;
    userLat?: string;
    userLng?: string;
  }>();
  const [trace, setTrace] = useState<TraceRecord | null>(null);
  const [distance, setDistance] = useState(0);
  const [unlocked, setUnlocked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportFeedback, setReportFeedback] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);

  const parsedLat = userLat ? Number(userLat) : NaN;
  const parsedLng = userLng ? Number(userLng) : NaN;
  const activePoint =
    Number.isFinite(parsedLat) && Number.isFinite(parsedLng)
      ? { lat: parsedLat, lng: parsedLng, accuracyMeters: 8 }
      : DEFAULT_ORIGIN;

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const remote = await fetchRemoteTraceDetail(id, activePoint, controller.signal);
        if (controller.signal.aborted) return;
        setTrace(remote.trace);
        setDistance(
          remote.distanceMeters ?? calculateDistanceMeters(activePoint, remote.trace.location),
        );
        setUnlocked(remote.unlocked);
        setLoading(false);
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        // Fall back to cached local trace if backend is offline.
      }

      const list = await loadCachedTraces(localMvpAttestationProvider);
      if (controller.signal.aborted) return;
      const found = list.find((t) => t.id === id) ?? null;
      if (found) {
        const dist = calculateDistanceMeters(activePoint, found.location);
        setTrace(found);
        setDistance(dist);
        setUnlocked(canUnlockAtDistance(dist, found.unlockRadiusMeters, activePoint.accuracyMeters));
      }
      setLoading(false);
    })();
    return () => controller.abort();
  }, [id, activePoint.lat, activePoint.lng, activePoint.accuracyMeters]);

  const handleShareProof = async () => {
    if (!trace) return;
    const url = await buildProofShareUrl(trace.proof.sealId);
    await Share.share({
      title: `شهادة ختم ${trace.proof.sealId}`,
      message: `أثَر مختوم — ${trace.title}\nرقم الختم: ${trace.proof.sealId}\nSHA-256: ${formatShortHash(trace.proof.canonicalHash)}\nتحقق من الشهادة:\n${url}`,
    });
  };

  const handleReport = async () => {
    if (!trace || reporting || reportReason.trim().length < 3) return;
    setReporting(true);
    setReportFeedback(null);
    try {
      const res = await reportRemoteTrace(trace.id, reportReason.trim());
      setReportFeedback(
        res.hidden
          ? 'شكرًا لك — تم إخفاء الأثر مؤقتًا للمراجعة.'
          : `تم تسجيل البلاغ بنجاح (عدد البلاغات: ${res.reportCount}).`,
      );
      setReportReason('');
      setReportOpen(false);
    } catch (err) {
      setReportFeedback(
        err instanceof Error ? err.message : 'تعذّر إرسال البلاغ الآن.',
      );
    } finally {
      setReporting(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.screen}>
        <StateView kind="loading" title="جارٍ فتح الأثر" message="يتم التحقق من النطاق الجغرافي والبصمة." />
      </View>
    );
  }

  if (!trace) {
    return (
      <View style={styles.screen}>
        <StateView
          kind="empty"
          title="الأثر غير موجود"
          message="ربما انتهت مدة صلاحيته أو تم إخفاؤه للمراجعة."
        />
      </View>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Card>
        <SealProofBadge status={trace.syncState === 'pending_outbox' ? 'pending_outbox' : 'verified'} />
        <Text style={styles.title}>{trace.title}</Text>
        <View style={styles.metaRow}>
          <MapPin size={15} color={tokens.colors.textSecondary} />
          <Text style={styles.metaText}>
            {trace.placeLabel} • {formatDistanceArabic(distance)}
          </Text>
        </View>
      </Card>

      <Card raised>
        <View style={styles.lockRow}>
          {unlocked ? (
            <Unlock size={18} color={tokens.colors.verified} />
          ) : (
            <Lock size={18} color={tokens.colors.warning} />
          )}
          <Text
            style={[
              styles.lockTitle,
              { color: unlocked ? tokens.colors.verified : tokens.colors.warning },
            ]}
          >
            {unlocked ? 'محتوى الأثر مفتوح' : `مقفول — اقترب لنطاق ${trace.unlockRadiusMeters} م`}
          </Text>
        </View>
        <Text style={styles.body}>{unlocked ? trace.body : trace.teaser}</Text>
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>شهادة الختم الرقمي</Text>
        <Text style={styles.proofLine}>رقم الختم: {trace.proof.sealId}</Text>
        <Text style={styles.proofLine}>المصدر: التقاط حي مباشر (لا يُسمح برفع من المعرض)</Text>
        <Text style={styles.proofLine}>البصمة: {formatShortHash(trace.proof.canonicalHash)}</Text>
        <Text style={styles.proofLine}>الوقت: {trace.proof.capturedAtIso}</Text>
        <Text style={styles.note}>{trace.proof.attestationNote}</Text>

        <View style={styles.actionRow}>
          <Button
            label="مشاركة الشهادة"
            onPress={() => void handleShareProof()}
            style={styles.flex}
          />
          <Button
            label="إبلاغ"
            variant="danger"
            onPress={() => setReportOpen((v) => !v)}
          />
        </View>

        {reportOpen ? (
          <View style={styles.reportBox}>
            <TextInput
              value={reportReason}
              onChangeText={setReportReason}
              placeholder="اكتب سبب البلاغ (سبام، مضلل، محتوى مسيء)..."
              placeholderTextColor={tokens.colors.textMuted}
              style={styles.reportInput}
            />
            <Button
              label="إرسال البلاغ"
              variant="danger"
              loading={reporting}
              onPress={() => void handleReport()}
            />
          </View>
        ) : null}

        {reportFeedback ? <Text style={styles.feedbackText}>{reportFeedback}</Text> : null}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: tokens.colors.background,
  },
  flex: {
    flex: 1,
  },
  content: {
    padding: tokens.spacing.lg,
    gap: tokens.spacing.lg,
    paddingBottom: tokens.spacing.xxl,
  },
  title: {
    ...tokens.typography.heading,
    color: tokens.colors.textPrimary,
    textAlign: 'right',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
  },
  metaText: {
    ...tokens.typography.caption,
    color: tokens.colors.textSecondary,
  },
  lockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  lockTitle: {
    ...tokens.typography.title,
  },
  body: {
    ...tokens.typography.body,
    color: tokens.colors.textPrimary,
    textAlign: 'right',
  },
  sectionTitle: {
    ...tokens.typography.title,
    color: tokens.colors.textPrimary,
    textAlign: 'right',
  },
  proofLine: {
    ...tokens.typography.mono,
    color: tokens.colors.textSecondary,
    textAlign: 'right',
  },
  note: {
    ...tokens.typography.caption,
    color: tokens.colors.textMuted,
    textAlign: 'right',
    paddingTop: tokens.spacing.xs,
    borderTopWidth: 1,
    borderTopColor: tokens.colors.border,
  },
  actionRow: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
    marginTop: tokens.spacing.sm,
  },
  reportBox: {
    gap: tokens.spacing.sm,
    marginTop: tokens.spacing.sm,
    paddingTop: tokens.spacing.sm,
    borderTopWidth: 1,
    borderTopColor: tokens.colors.border,
  },
  reportInput: {
    minHeight: tokens.controlHeight,
    borderRadius: tokens.radius.md,
    borderWidth: 1,
    borderColor: tokens.colors.border,
    backgroundColor: tokens.colors.background,
    paddingHorizontal: tokens.spacing.md,
    color: tokens.colors.textPrimary,
    fontSize: 14,
    textAlign: 'right',
  },
  feedbackText: {
    ...tokens.typography.caption,
    color: tokens.colors.warning,
    textAlign: 'right',
  },
});
