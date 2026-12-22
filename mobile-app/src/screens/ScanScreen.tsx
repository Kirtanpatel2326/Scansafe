import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import {
  Barcode,
  Camera,
  Flashlight,
  Image as ImageIcon,
  RotateCw,
  XCircle,
} from 'lucide-react-native';
import { useMobileStore } from '../lib/store';
import { GlassCard } from '../components/GlassCard';
import { analyzeLabelWithBackend, fetchBarcodeProduct } from '../lib/api';

export function ScanScreen() {
  const { theme, recordScanResult, userAllergies, userDietPrefs, language } = useMobileStore();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [scanMode, setScanMode] = useState<'label' | 'barcode'>('label');
  const [torchOn, setTorchOn] = useState(false);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [lastOpId, setLastOpId] = useState<string | undefined>(undefined);
  const [capturedFrames, setCapturedFrames] = useState<string[]>([]);

  const handleBarcodeLookup = async (code: string) => {
    const clean = code.trim();
    if (!clean || busy) return;
    setBusy(true);
    setStatusMsg(`Looking up barcode ${clean}...`);
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const res = await fetchBarcodeProduct(clean, controller.signal);
    setBusy(false);
    if (res.found && res.product) {
      setStatusMsg(null);
      recordScanResult(res.product);
    } else {
      setStatusMsg(res.error || 'No verified record found. Capture back label instead.');
    }
  };

  const compressImageUri = async (uri: string): Promise<string | null> => {
    const result = await ImageManipulator.manipulateAsync(
      uri,
      [{ resize: { width: 1280 } }],
      { compress: 0.82, format: ImageManipulator.SaveFormat.JPEG, base64: true }
    );
    return result.base64 ? `data:image/jpeg;base64,${result.base64}` : null;
  };

  const runPhotoAnalysis = async (base64Image: string, retrySameOp = false) => {
    setBusy(true);
    setStatusMsg('Running Vision 2.1 extraction & deterministic verification...');
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const res = await analyzeLabelWithBackend({
      imageBase64: base64Image,
      operationId: retrySameOp ? lastOpId : undefined,
      preferences: [...userAllergies, ...userDietPrefs],
      lang: language,
      signal: controller.signal,
    });
    setLastOpId(res.operationId);
    setBusy(false);
    if (res.success && res.product) {
      setStatusMsg(null);
      recordScanResult(res.product, res.remainingCredits);
    } else {
      setStatusMsg(res.error || 'Analysis failed. Tap retry without double charge.');
    }
  };

  const cancelActiveScan = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setBusy(false);
    setStatusMsg('Scan cancelled by user.');
  };

  const captureFromCamera = async () => {
    if (!cameraRef.current || busy) return;
    try {
      const pic = await cameraRef.current.takePictureAsync({ quality: 0.8 });
      if (!pic?.uri) return;
      const b64 = await compressImageUri(pic.uri);
      if (!b64) return;
      setCapturedFrames((prev) => [b64, ...prev].slice(0, 3));
      await runPhotoAnalysis(b64);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Camera capture failed.');
    }
  };

  const pickFromGallery = async () => {
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: 3,
      quality: 0.85,
    });
    if (picked.canceled || picked.assets.length === 0) return;
    const b64 = await compressImageUri(picked.assets[0].uri);
    if (b64) {
      setCapturedFrames((prev) => [b64, ...prev].slice(0, 3));
      await runPhotoAnalysis(b64);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bgForest }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.title, { color: theme.textPrimary }]}>ScanSafe Vision 2.1</Text>
        <Text style={[styles.sub, { color: theme.textSecondary }]}>
          Scan front & back ingredient panels, nutrition facts, or retail barcodes.
        </Text>

        {/* Mode Toggle */}
        <View style={[styles.toggleBar, { backgroundColor: theme.cardElevated }]}>
          {(['label', 'barcode'] as const).map((mode) => (
            <Pressable
              key={mode}
              onPress={() => setScanMode(mode)}
              style={[
                styles.toggleBtn,
                scanMode === mode && { backgroundColor: theme.emeraldPrimary },
              ]}
            >
              <Text
                style={[
                  styles.toggleText,
                  { color: scanMode === mode ? '#FFFFFF' : theme.textSecondary },
                ]}
              >
                {mode === 'label' ? 'Label Photo' : 'Barcode Scanner'}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Live Native Camera / Permission Prompt */}
        <GlassCard style={{ padding: 10 }}>
          {!permission?.granted ? (
            <View style={styles.permBox}>
              <Camera color={theme.emeraldBright} size={32} />
              <Text style={[styles.permTitle, { color: theme.textPrimary }]}>
                Camera Permission Needed
              </Text>
              <Text style={[styles.permSub, { color: theme.textSecondary }]}>
                Grant camera access to capture product labels and barcodes live.
              </Text>
              <Pressable
                onPress={requestPermission}
                style={[styles.primaryBtn, { backgroundColor: theme.emeraldPrimary }]}
              >
                <Text style={styles.btnText}>Enable Native Camera</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.camContainer}>
              <CameraView
                ref={cameraRef}
                style={styles.cam}
                facing="back"
                enableTorch={torchOn}
                barcodeScannerSettings={{
                  barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128'],
                }}
                onBarcodeScanned={
                  scanMode === 'barcode' && !busy
                    ? ({ data }) => handleBarcodeLookup(data)
                    : undefined
                }
              />
              <Pressable
                onPress={() => setTorchOn((v) => !v)}
                style={[
                  styles.torchBtn,
                  { backgroundColor: torchOn ? theme.emeraldPrimary : 'rgba(4,11,8,0.75)' },
                ]}
              >
                <Flashlight color="#FFFFFF" size={16} />
              </Pressable>
              <View style={styles.camOverlay}>
                <Text style={styles.overlayHint}>
                  {scanMode === 'barcode'
                    ? 'Align EAN/UPC barcode inside frame'
                    : 'Hold steady · Avoid glare on nutrition & ingredient panel'}
                </Text>
              </View>
            </View>
          )}
        </GlassCard>

        {/* Action Controls */}
        <View style={styles.actionRow}>
          <Pressable
            onPress={captureFromCamera}
            disabled={busy || !permission?.granted}
            style={[styles.primaryBtn, { flex: 1, backgroundColor: theme.emeraldPrimary }]}
          >
            <Camera color="#FFFFFF" size={18} />
            <Text style={styles.btnText}>Capture & Analyze</Text>
          </Pressable>
          <Pressable
            onPress={pickFromGallery}
            disabled={busy}
            style={[
              styles.secondaryBtn,
              { borderColor: theme.borderActive, backgroundColor: theme.cardElevated },
            ]}
          >
            <ImageIcon color={theme.softMint} size={18} />
            <Text style={[styles.secText, { color: theme.softMint }]}>Gallery</Text>
          </Pressable>
        </View>

        {/* Manual Barcode Input */}
        <GlassCard>
          <Text style={[styles.cardTitle, { color: theme.softMint }]}>
            Manual Barcode Lookup (0 Credits)
          </Text>
          <View style={styles.barcodeRow}>
            <TextInput
              value={barcodeInput}
              onChangeText={setBarcodeInput}
              placeholder="Enter EAN-13 / UPC code"
              placeholderTextColor={theme.textMuted}
              keyboardType="number-pad"
              style={[
                styles.input,
                { color: theme.textPrimary, borderColor: theme.borderSubtle, backgroundColor: theme.bgForest },
              ]}
            />
            <Pressable
              onPress={() => handleBarcodeLookup(barcodeInput)}
              style={[styles.lookupBtn, { backgroundColor: theme.emeraldPrimary }]}
            >
              <Barcode color="#FFFFFF" size={18} />
            </Pressable>
          </View>
        </GlassCard>

        {busy && (
          <View style={styles.busyRow}>
            <ActivityIndicator size="large" color={theme.emeraldBright} />
            <Pressable onPress={cancelActiveScan} style={styles.cancelScanBtn}>
              <XCircle color={theme.dangerAccent} size={18} />
              <Text style={[styles.secText, { color: theme.dangerAccent }]}>Cancel</Text>
            </Pressable>
          </View>
        )}
        {statusMsg && (
          <GlassCard>
            <Text style={[styles.statusText, { color: theme.softMint }]}>{statusMsg}</Text>
            {capturedFrames.length > 0 && lastOpId && !busy && (
              <Pressable
                onPress={() => runPhotoAnalysis(capturedFrames[0], true)}
                style={[styles.retryBtn, { borderColor: theme.borderActive }]}
              >
                <RotateCw color={theme.emeraldBright} size={16} />
                <Text style={[styles.secText, { color: theme.emeraldBright }]}>
                  Retry Same Operation ID (No Double Charge)
                </Text>
              </Pressable>
            )}
          </GlassCard>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 14, paddingBottom: 30 },
  title: { fontSize: 22, fontWeight: '800' },
  sub: { fontSize: 13 },
  toggleBar: { flexDirection: 'row', borderRadius: 14, padding: 4 },
  toggleBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  toggleText: { fontSize: 13, fontWeight: '700' },
  permBox: { alignItems: 'center', padding: 22, gap: 10 },
  permTitle: { fontSize: 16, fontWeight: '700' },
  permSub: { fontSize: 13, textAlign: 'center' },
  camContainer: { height: 270, borderRadius: 14, overflow: 'hidden', position: 'relative' },
  cam: { flex: 1 },
  torchBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  busyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14 },
  cancelScanBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 6 },
  camOverlay: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    right: 10,
    backgroundColor: 'rgba(4,11,8,0.75)',
    borderRadius: 10,
    padding: 8,
  },
  overlayHint: { color: '#D1FAE5', fontSize: 12, textAlign: 'center', fontWeight: '600' },
  actionRow: { flexDirection: 'row', gap: 10 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 14,
    borderRadius: 14,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1,
  },
  btnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  secText: { fontWeight: '700', fontSize: 13 },
  cardTitle: { fontSize: 13.5, fontWeight: '700', marginBottom: 8 },
  barcodeRow: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  lookupBtn: { width: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  statusText: { fontSize: 13, lineHeight: 19 },
  retryBtn: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    borderTopWidth: 1,
  },
});
