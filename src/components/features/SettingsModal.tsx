import React, { useEffect, useState } from 'react';
import { Modal, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RefreshCw, Server, ShieldCheck } from 'lucide-react-native';
import { getApiBaseUrl, setApiBaseUrl } from '../../services/config.ts';
import { checkServerHealth } from '../../services/traceApi.ts';
import { flushPendingOutbox } from '../../services/outboxSync.ts';
import { localMvpAttestationProvider } from '../../services/attestation.ts';
import { tokens } from '../../theme/tokens.ts';
import { Button } from '../ui/Button.tsx';
import { Card } from '../ui/Card.tsx';

export interface SettingsModalProps {
  visible: boolean;
  pendingOutboxCount: number;
  onClose: () => void;
  onSynced: () => void;
}

export function SettingsModal({
  visible,
  pendingOutboxCount,
  onClose,
  onSynced,
}: SettingsModalProps) {
  const [urlInput, setUrlInput] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    void getApiBaseUrl().then(setUrlInput);
    setStatusMessage(null);
    setIsError(false);
  }, [visible]);

  const handleSaveAndTest = async () => {
    if (busy) return;
    setBusy(true);
    setStatusMessage(null);
    setIsError(false);
    try {
      const saved = await setApiBaseUrl(urlInput);
      const health = await checkServerHealth();
      setUrlInput(saved);
      setStatusMessage(
        `متصل بنجاح — الخادم يحتوي على ${health.stats.visibleTraces} أثر مرئي.`,
      );
      onSynced();
    } catch (err) {
      setIsError(true);
      setStatusMessage(
        err instanceof Error ? err.message : 'تعذّر الاتصال بالخادم المحدد.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleFlushOutbox = async () => {
    if (busy) return;
    setBusy(true);
    setStatusMessage(null);
    setIsError(false);
    try {
      const report = await flushPendingOutbox(localMvpAttestationProvider);
      if (report.syncedCount === 0 && report.remainingCount === 0) {
        setStatusMessage('لا توجد آثار معلّقة في الطابور.');
      } else if (report.remainingCount === 0) {
        setStatusMessage(`تمت مزامنة ${report.syncedCount} أثر بنجاح.`);
      } else {
        setIsError(true);
        setStatusMessage(
          `تمت مزامنة ${report.syncedCount} وتبقّى ${report.remainingCount} بانتظار الاتصال.`,
        );
      }
      onSynced();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          <Text style={styles.heading}>إعدادات الخادم والمزامنة</Text>
          <Button label="إغلاق" variant="ghost" onPress={onClose} style={styles.closeBtn} />
        </View>

        <View style={styles.body}>
          <Card>
            <View style={styles.rowTitle}>
              <Server size={18} color={tokens.colors.accent} />
              <Text style={styles.title}>رابط خادم أثَر مختوم (API)</Text>
            </View>
            <TextInput
              value={urlInput}
              onChangeText={setUrlInput}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="http://localhost:4040"
              placeholderTextColor={tokens.colors.textMuted}
              style={styles.input}
            />
            <Button
              label="حفظ وفحص الاتصال"
              loading={busy}
              onPress={() => void handleSaveAndTest()}
            />
          </Card>

          <Card>
            <View style={styles.rowTitle}>
              <RefreshCw size={18} color={tokens.colors.accent} />
              <Text style={styles.title}>طابور العمل دون اتصال ({pendingOutboxCount})</Text>
            </View>
            <Text style={styles.desc}>
              الآثار المختومة بدون إنترنت تُحفظ محليًا وتُرفع تلقائيًا بمفتاح عدم تكرار (Idempotency-Key).
            </Text>
            <Button
              label="مزامنة الآثار المعلّقة الآن"
              variant="secondary"
              disabled={busy}
              onPress={() => void handleFlushOutbox()}
            />
          </Card>

          {statusMessage ? (
            <Card style={[styles.statusCard, isError ? styles.statusError : styles.statusOk]}>
              <Text style={[styles.statusText, { color: isError ? tokens.colors.danger : tokens.colors.verified }]}>
                {statusMessage}
              </Text>
            </Card>
          ) : null}

          <Card>
            <View style={styles.rowTitle}>
              <ShieldCheck size={18} color={tokens.colors.verified} />
              <Text style={styles.title}>مستوى الحماية والأمان</Text>
            </View>
            <Text style={styles.desc}>
              يعمل الخادم بـ SQLite مع إخفاء محتوى الآثار المقفولة من الخادم نفسه، والتحقق من بصمة SHA-256 قبل الحفظ. للإطلاق العام اربط منفذ attestationVerifier مع App Attest وPlay Integrity.
            </Text>
          </Card>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: tokens.colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: tokens.spacing.lg,
    paddingVertical: tokens.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colors.border,
  },
  heading: { ...tokens.typography.heading, color: tokens.colors.textPrimary },
  closeBtn: { minHeight: tokens.touchTargetMin, paddingHorizontal: tokens.spacing.md },
  body: { padding: tokens.spacing.lg, gap: tokens.spacing.lg },
  rowTitle: { flexDirection: 'row', alignItems: 'center', gap: tokens.spacing.sm },
  title: { ...tokens.typography.title, color: tokens.colors.textPrimary },
  desc: { ...tokens.typography.caption, color: tokens.colors.textSecondary, textAlign: 'right' },
  input: {
    minHeight: tokens.controlHeight,
    borderRadius: tokens.radius.md,
    borderWidth: 1,
    borderColor: tokens.colors.border,
    backgroundColor: tokens.colors.background,
    paddingHorizontal: tokens.spacing.lg,
    color: tokens.colors.textPrimary,
    fontSize: 14,
  },
  statusCard: { borderWidth: 1 },
  statusOk: { borderColor: tokens.colors.verified, backgroundColor: tokens.colors.verifiedSubtle },
  statusError: { borderColor: tokens.colors.danger, backgroundColor: tokens.colors.dangerSubtle },
  statusText: { ...tokens.typography.body, textAlign: 'right' },
});
