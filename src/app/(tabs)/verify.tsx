import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { TraceRecord, VerificationResult } from '../../types/trace.ts';
import { localMvpAttestationProvider } from '../../services/attestation.ts';
import { loadCachedTraces } from '../../services/traceRepository.ts';
import { formatShortHash, verifyTraceSeal } from '../../utils/sealCrypto.ts';
import { tokens } from '../../theme/tokens.ts';
import { Button } from '../../components/ui/Button.tsx';
import { Card } from '../../components/ui/Card.tsx';
import { SealProofBadge } from '../../components/features/SealProofBadge.tsx';

export default function VerifyScreen() {
  const [traces, setTraces] = useState<TraceRecord[]>([]);
  const [selected, setSelected] = useState<TraceRecord | null>(null);
  const [candidateBody, setCandidateBody] = useState('');
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    void (async () => {
      const list = await loadCachedTraces(localMvpAttestationProvider);
      setTraces(list);
      const first = list[0];
      if (first) {
        setSelected(first);
        setCandidateBody(first.body);
      }
    })();
  }, []);

  const handleSelect = (trace: TraceRecord) => {
    setSelected(trace);
    setCandidateBody(trace.body);
    setResult(null);
  };

  const handleVerify = async () => {
    if (!selected || checking) return;
    setChecking(true);
    try {
      const check = await verifyTraceSeal(
        { ...selected, body: candidateBody },
        localMvpAttestationProvider.getDigestFn(),
      );
      setResult(check);
    } finally {
      setChecking(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <Text style={styles.heading}>مختبر التحقق</Text>
          <Text style={styles.subtitle}>
            اختر أي أثر وغيّر حرفًا واحدًا في النص ثم اضغط «تحقق» لترى كيف يكشف الختم أي تلاعب فورًا.
          </Text>
        </View>

        <Card>
          <Text style={styles.label}>اختر أثرًا لفحص بصمته</Text>
          <View style={styles.chips}>
            {traces.map((t) => {
              const active = selected?.id === t.id;
              return (
                <Button
                  key={t.id}
                  label={t.proof.sealId}
                  variant={active ? 'primary' : 'secondary'}
                  onPress={() => handleSelect(t)}
                  style={styles.chipButton}
                />
              );
            })}
          </View>
        </Card>

        {selected ? (
          <Card>
            <Text style={styles.title}>{selected.title}</Text>
            <Text style={styles.mono}>
              البصمة الأصلية: {formatShortHash(selected.proof.canonicalHash)}
            </Text>

            <View style={styles.field}>
              <Text style={styles.label}>المحتوى محل الفحص (جرّب تعديله)</Text>
              <TextInput
                value={candidateBody}
                onChangeText={setCandidateBody}
                multiline
                numberOfLines={4}
                style={[styles.input, styles.multiline]}
              />
            </View>

            <Button
              label={checking ? 'جارٍ إعادة حساب SHA-256…' : 'تحقق من سلامة الختم'}
              loading={checking}
              onPress={() => void handleVerify()}
            />

            {result ? (
              <View style={styles.resultBox}>
                <SealProofBadge
                  status={result.status === 'verified' ? 'verified' : 'tampered'}
                  label={result.status === 'verified' ? 'أصيل 100% — مطابق' : 'تحذير: تم التلاعب!'}
                />
                <Text style={styles.resultText}>{result.reason}</Text>
                {result.recomputedHash ? (
                  <Text style={styles.mono}>
                    البصمة المحسوبة: {formatShortHash(result.recomputedHash)}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </Card>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: tokens.colors.background,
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
  title: {
    ...tokens.typography.title,
    color: tokens.colors.textPrimary,
    textAlign: 'right',
  },
  mono: {
    ...tokens.typography.mono,
    color: tokens.colors.textMuted,
    textAlign: 'right',
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: tokens.spacing.sm,
  },
  chipButton: {
    minHeight: tokens.touchTargetMin,
  },
  field: {
    gap: tokens.spacing.xs,
  },
  input: {
    borderRadius: tokens.radius.md,
    borderWidth: 1,
    borderColor: tokens.colors.border,
    backgroundColor: tokens.colors.background,
    padding: tokens.spacing.md,
    color: tokens.colors.textPrimary,
    fontSize: 15,
    textAlign: 'right',
  },
  multiline: {
    minHeight: 112,
    textAlignVertical: 'top',
  },
  resultBox: {
    gap: tokens.spacing.sm,
    paddingTop: tokens.spacing.md,
    borderTopWidth: 1,
    borderTopColor: tokens.colors.border,
  },
  resultText: {
    ...tokens.typography.body,
    color: tokens.colors.textPrimary,
    textAlign: 'right',
  },
});
