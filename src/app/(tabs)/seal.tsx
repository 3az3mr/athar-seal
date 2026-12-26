import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { Camera, CheckCircle2, FileText, Mic, ShieldCheck } from 'lucide-react-native';
import type {
  CaptureMediaType,
  ExpiryPolicy,
  TraceCategory,
  UnlockRadiusMeters,
} from '../../types/trace.ts';
import { localMvpAttestationProvider } from '../../services/attestation.ts';
import { DEFAULT_ORIGIN, enqueueSealedTrace } from '../../services/traceRepository.ts';
import { publishRemoteTrace } from '../../services/traceApi.ts';
import { formatShortHash } from '../../utils/sealCrypto.ts';
import { tokens } from '../../theme/tokens.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Card } from '../../components/ui/Card.tsx';
import { CATEGORY_LABELS } from '../../components/features/TraceCard.tsx';
import {
  LiveCameraModal,
  type LiveCaptureResult,
} from '../../components/features/LiveCameraModal.tsx';

const CATEGORIES: TraceCategory[] = ['warning', 'secret', 'witness', 'moment'];
const RADII: UnlockRadiusMeters[] = [25, 50, 100];
const EXPIRIES: Array<{ id: ExpiryPolicy; label: string }> = [
  { id: '24h', label: '24 ساعة' },
  { id: '7d', label: '7 أيام' },
  { id: 'permanent', label: 'دائم' },
];
const MEDIA_TYPES: Array<{ id: CaptureMediaType; label: string; Icon: typeof Camera }> = [
  { id: 'photo', label: 'لقطة حيّة', Icon: Camera },
  { id: 'voice', label: 'صوت حي', Icon: Mic },
  { id: 'note', label: 'شهادة نصية', Icon: FileText },
];

export default function SealScreen() {
  const [title, setTitle] = useState('');
  const [placeLabel, setPlaceLabel] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<TraceCategory>('warning');
  const [mediaType, setMediaType] = useState<CaptureMediaType>('photo');
  const [radius, setRadius] = useState<UnlockRadiusMeters>(25);
  const [expiry, setExpiry] = useState<ExpiryPolicy>('permanent');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [capture, setCapture] = useState<LiveCaptureResult | null>(null);
  const [errors, setErrors] = useState<{ title?: string; body?: string }>({});
  const [submitting, setSubmitting] = useState(false);
  const [sealBanner, setSealBanner] = useState<{ id: string; synced: boolean } | null>(null);

  const validate = () => {
    const next: { title?: string; body?: string } = {};
    if (title.trim().length < 5) {
      next.title = 'اكتب عنوانًا واضحًا من 5 أحرف على الأقل.';
    }
    if (body.trim().length < 10) {
      next.body = 'اكتب محتوى الأثر أو الشهادة (10 أحرف على الأقل).';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSeal = async () => {
    if (submitting || !validate()) return;
    setSubmitting(true);
    try {
      const finalBody = capture
        ? `${body.trim()}\n[بصمة اللقطة الحيّة SHA-256: ${capture.sha256Hex}]`
        : body.trim();

      // Try live backend first after creating deterministic local seal.
      const draftRecord = await enqueueSealedTrace(
        {
          title,
          category,
          mediaType,
          teaser: `أثر ${CATEGORY_LABELS[category]} مختوم بالحضور الحي — اقترب لفتحه.`,
          body: finalBody,
          placeLabel,
          unlockRadiusMeters: radius,
          expiry,
          location: DEFAULT_ORIGIN,
        },
        localMvpAttestationProvider,
        false, // Mark pending until remote server confirms receipt.
      );

      let synced = false;
      try {
        await publishRemoteTrace(draftRecord, draftRecord.proof.sealId);
        synced = true;
      } catch {
        // Remains safely queued in AsyncStorage pending outbox for later sync.
        synced = false;
      }

      setSealBanner({ id: draftRecord.proof.sealId, synced });
      setTitle('');
      setPlaceLabel('');
      setBody('');
      setCapture(null);
      setErrors({});
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Text style={styles.heading}>ختم أثر حي</Text>
            <Text style={styles.subtitle}>
              لا يوجد رفع من المعرض ولا فلاتر AI. كل أثر يُختم ببصمة SHA-256 مرتبطة بالموقع والوقت ويُرسل للخادم مع حفظ احتياطي دون اتصال.
            </Text>
          </View>

          {sealBanner ? (
            <Card raised style={styles.successCard}>
              <View style={styles.successRow}>
                <ShieldCheck size={20} color={tokens.colors.verified} />
                <Text style={styles.successTitle}>
                  {sealBanner.synced
                    ? 'تم ختم الأثر ومزامنته مع الخادم'
                    : 'تم ختم الأثر وحفظه محليًا (بانتظار المزامنة)'}
                </Text>
              </View>
              <Text style={styles.successMeta}>رقم الختم: {sealBanner.id}</Text>
              <View style={styles.successActions}>
                <Button
                  label="عرض في الرادار"
                  variant="secondary"
                  onPress={() => router.push('/')}
                  style={styles.flex}
                />
                <Button
                  label="التحقق من البصمة"
                  variant="ghost"
                  onPress={() => router.push('/verify')}
                  style={styles.flex}
                />
              </View>
            </Card>
          ) : null}

          <Card>
            <Text style={styles.label}>نوع الالتقاط الحي</Text>
            <View style={styles.optionRow}>
              {MEDIA_TYPES.map(({ id, label, Icon }) => {
                const active = mediaType === id;
                return (
                  <Pressable
                    key={id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => setMediaType(id)}
                    style={[styles.optionChip, active ? styles.optionChipActive : null]}
                  >
                    <Icon
                      size={16}
                      color={active ? tokens.colors.accent : tokens.colors.textSecondary}
                    />
                    <Text style={[styles.optionText, active ? styles.optionTextActive : null]}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {mediaType === 'photo' ? (
              <View style={styles.captureBox}>
                {capture ? (
                  <View style={styles.captureDone}>
                    <CheckCircle2 size={18} color={tokens.colors.verified} />
                    <Text style={styles.captureMeta}>
                      لقطة حيّة مختومة: {formatShortHash(capture.sha256Hex)}
                    </Text>
                  </View>
                ) : null}
                <Button
                  label={capture ? 'إعادة التقاط لقطة حيّة' : 'فتح الكاميرا الحيّة (بدون معرض)'}
                  variant="secondary"
                  onPress={() => setCameraOpen(true)}
                />
              </View>
            ) : null}

            <Text style={styles.label}>التصنيف</Text>
            <View style={styles.optionRow}>
              {CATEGORIES.map((id) => {
                const active = category === id;
                return (
                  <Pressable
                    key={id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => setCategory(id)}
                    style={[styles.optionChip, active ? styles.optionChipActive : null]}
                  >
                    <Text style={[styles.optionText, active ? styles.optionTextActive : null]}>
                      {CATEGORY_LABELS[id]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>عنوان الأثر</Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="مثال: تحذير من ضغط المياه في الدور الرابع"
                placeholderTextColor={tokens.colors.textMuted}
                style={[styles.input, errors.title ? styles.inputError : null]}
              />
              {errors.title ? <Text style={styles.errorText}>{errors.title}</Text> : null}
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>اسم المكان (اختياري)</Text>
              <TextInput
                value={placeLabel}
                onChangeText={setPlaceLabel}
                placeholder="مثال: مدخل العمارة الشرقي — العليا"
                placeholderTextColor={tokens.colors.textMuted}
                style={styles.input}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>محتوى الشهادة أو الرسالة</Text>
              <TextInput
                value={body}
                onChangeText={setBody}
                multiline
                numberOfLines={4}
                placeholder="اكتب الحقيقة التي تراها هنا الآن… لن تظهر إلا لمن يقف في نطاقك."
                placeholderTextColor={tokens.colors.textMuted}
                style={[styles.input, styles.multiline, errors.body ? styles.inputError : null]}
              />
              {errors.body ? <Text style={styles.errorText}>{errors.body}</Text> : null}
            </View>

            <Text style={styles.label}>نطاق الفتح الجغرافي</Text>
            <View style={styles.optionRow}>
              {RADII.map((r) => {
                const active = radius === r;
                return (
                  <Pressable
                    key={r}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => setRadius(r)}
                    style={[styles.optionChip, active ? styles.optionChipActive : null]}
                  >
                    <Text style={[styles.optionText, active ? styles.optionTextActive : null]}>
                      {r} م
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>مدة بقاء الأثر</Text>
            <View style={styles.optionRow}>
              {EXPIRIES.map((e) => {
                const active = expiry === e.id;
                return (
                  <Pressable
                    key={e.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => setExpiry(e.id)}
                    style={[styles.optionChip, active ? styles.optionChipActive : null]}
                  >
                    <Text style={[styles.optionText, active ? styles.optionTextActive : null]}>
                      {e.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Button
              label={submitting ? 'جارٍ التشفير والختم…' : 'ختم الأثر في هذا المكان'}
              loading={submitting}
              onPress={() => void handleSeal()}
            />
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>

      <LiveCameraModal
        visible={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCaptured={(result) => setCapture(result)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: tokens.colors.background,
  },
  flex: {
    flex: 1,
  },
  container: {
    padding: tokens.spacing.lg,
    gap: tokens.spacing.lg,
    paddingBottom: tokens.spacing.xxl,
  },
  header: {
    gap: tokens.spacing.xs,
  },
  heading: {
    ...tokens.typography.display,
    color: tokens.colors.textPrimary,
    textAlign: 'right',
  },
  subtitle: {
    ...tokens.typography.caption,
    color: tokens.colors.textSecondary,
    textAlign: 'right',
  },
  label: {
    ...tokens.typography.caption,
    color: tokens.colors.textSecondary,
    textAlign: 'right',
  },
  field: {
    gap: tokens.spacing.xs,
  },
  input: {
    minHeight: tokens.controlHeight,
    borderRadius: tokens.radius.md,
    borderWidth: 1,
    borderColor: tokens.colors.border,
    backgroundColor: tokens.colors.background,
    paddingHorizontal: tokens.spacing.lg,
    paddingVertical: tokens.spacing.md,
    color: tokens.colors.textPrimary,
    fontSize: 15,
    textAlign: 'right',
  },
  multiline: {
    minHeight: 112,
    textAlignVertical: 'top',
  },
  inputError: {
    borderColor: tokens.colors.danger,
  },
  errorText: {
    ...tokens.typography.caption,
    color: tokens.colors.danger,
    textAlign: 'right',
  },
  optionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  optionChip: {
    minHeight: tokens.touchTargetMin,
    paddingHorizontal: tokens.spacing.md,
    borderRadius: tokens.radius.md,
    borderWidth: 1,
    borderColor: tokens.colors.border,
    backgroundColor: tokens.colors.surfaceRaised,
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
  },
  optionChipActive: {
    borderColor: tokens.colors.accent,
    backgroundColor: tokens.colors.accentSubtle,
  },
  optionText: {
    ...tokens.typography.caption,
    color: tokens.colors.textSecondary,
  },
  optionTextActive: {
    color: tokens.colors.accent,
    fontWeight: '700',
  },
  captureBox: {
    gap: tokens.spacing.sm,
    padding: tokens.spacing.md,
    borderRadius: tokens.radius.md,
    borderWidth: 1,
    borderColor: tokens.colors.border,
    backgroundColor: tokens.colors.background,
  },
  captureDone: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.xs,
  },
  captureMeta: {
    ...tokens.typography.mono,
    color: tokens.colors.verified,
  },
  successCard: {
    borderColor: tokens.colors.verified,
    gap: tokens.spacing.sm,
  },
  successRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  successTitle: {
    ...tokens.typography.title,
    color: tokens.colors.verified,
    flex: 1,
    textAlign: 'right',
  },
  successMeta: {
    ...tokens.typography.mono,
    color: tokens.colors.textPrimary,
    textAlign: 'right',
  },
  successActions: {
    flexDirection: 'row',
    gap: tokens.spacing.sm,
    marginTop: tokens.spacing.xs,
  },
});
