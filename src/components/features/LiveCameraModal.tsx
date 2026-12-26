import React, { useRef, useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system';
import { Camera } from 'lucide-react-native';
import { tokens } from '../../theme/tokens.ts';
import { Button } from '../ui/Button.tsx';
import { StateView } from '../ui/StateView.tsx';

export interface LiveCaptureResult {
  uri: string;
  sha256Hex: string;
  capturedAtIso: string;
}

export interface LiveCameraModalProps {
  visible: boolean;
  onClose: () => void;
  onCaptured: (result: LiveCaptureResult) => void;
}

/**
 * Live sensor-only camera capture modal.
 * Deliberately exposes NO gallery/library picker — only direct CameraView shutter
 * followed immediately by SHA-256 hashing of the captured image bytes.
 */
export function LiveCameraModal({ visible, onClose, onCaptured }: LiveCameraModalProps) {
  const cameraRef = useRef<CameraView | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [capturing, setCapturing] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const handleCapture = async () => {
    if (!cameraRef.current || capturing) return;
    setCapturing(true);
    setErrorText(null);
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.75,
        skipProcessing: false,
      });
      if (!photo?.uri) {
        setErrorText('لم يتم التقاط الصورة. حاول مرة أخرى.');
        return;
      }

      const base64 = await FileSystem.readAsStringAsync(photo.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const sha256Hex = await Crypto.digestStringAsync(
        Crypto.CryptoDigestAlgorithm.SHA256,
        base64,
      );

      onCaptured({
        uri: photo.uri,
        sha256Hex,
        capturedAtIso: new Date().toISOString(),
      });
      onClose();
    } catch {
      setErrorText('تعذّر الوصول لمستشعر الكاميرا أو تشفير اللقطة.');
    } finally {
      setCapturing(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe}>
        <View style={styles.topBar}>
          <View style={styles.titleRow}>
            <Camera size={18} color={tokens.colors.accent} />
            <Text style={styles.title}>التقاط حي مباشر (بدون معرض)</Text>
          </View>
          <Button
            label="إغلاق"
            variant="ghost"
            onPress={onClose}
            accessibilityLabel="إغلاق الكاميرا"
            style={styles.closeBtn}
          />
        </View>

        {!permission ? (
          <View style={styles.center}>
            <StateView
              kind="loading"
              title="جارٍ تجهيز الكاميرا"
              message="يتم التحقق من صلاحية الكاميرا لالتقاط لقطة مختومة."
            />
          </View>
        ) : !permission.granted ? (
          <View style={styles.center}>
            <StateView
              kind="permission_denied"
              title="صلاحية الكاميرا مطلوبة"
              message="يسمح تطبيق «أثَر مختوم» بالالتقاط الحي المباشر فقط لمنع التزييف."
              actionLabel="منح صلاحية الكاميرا"
              onAction={() => void requestPermission()}
            />
          </View>
        ) : (
          <View style={styles.cameraWrap}>
            <CameraView ref={cameraRef} style={styles.camera} facing="back" />
            <View style={styles.overlayBottom}>
              {errorText ? (
                <Text style={styles.errorText}>{errorText}</Text>
              ) : (
                <Text style={styles.hintText}>
                  سيتم حساب بصمة SHA-256 للصورة لحظة الضغط ولا يُسمح بالتعديل أو الرفع من الاستوديو.
                </Text>
              )}
              <Button
                label={capturing ? 'جارٍ الالتقاط والتشفير…' : 'التقاط وختم اللقطة الآن'}
                loading={capturing}
                onPress={() => void handleCapture()}
              />
            </View>
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: tokens.colors.background,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: tokens.spacing.lg,
    paddingVertical: tokens.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: tokens.colors.border,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  title: {
    ...tokens.typography.title,
    color: tokens.colors.textPrimary,
  },
  closeBtn: {
    minHeight: tokens.touchTargetMin,
    paddingHorizontal: tokens.spacing.md,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    padding: tokens.spacing.lg,
  },
  cameraWrap: {
    flex: 1,
  },
  camera: {
    flex: 1,
  },
  overlayBottom: {
    padding: tokens.spacing.lg,
    backgroundColor: tokens.colors.surface,
    borderTopWidth: 1,
    borderTopColor: tokens.colors.border,
    gap: tokens.spacing.md,
  },
  hintText: {
    ...tokens.typography.caption,
    color: tokens.colors.textSecondary,
    textAlign: 'center',
  },
  errorText: {
    ...tokens.typography.caption,
    color: tokens.colors.danger,
    textAlign: 'center',
  },
});
