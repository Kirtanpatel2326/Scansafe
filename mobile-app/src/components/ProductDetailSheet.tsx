import React, { useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Speech from 'expo-speech';
import {
  AlertTriangle,
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Flag,
  Share2,
  Sparkles,
  Square,
  Utensils,
  Volume2,
  X,
} from 'lucide-react-native';
import { useMobileStore } from '../lib/store';
import {
  evaluateProductForMobileFamily,
  formatMobileNutrient,
  type MobileProductRecord,
} from '../lib/contracts';
import { reportProductCorrection, shareProductPdfReport } from '../lib/api';

export function ProductDetailSheet({
  product,
  onClose,
  onNavigateTab,
}: {
  product: MobileProductRecord | null;
  onClose: () => void;
  onNavigateTab?: (tab: string) => void;
}) {
  const {
    theme,
    language,
    familyMembers,
    saveProduct,
    removeSavedProduct,
    savedProducts,
    logConsumedFood,
  } = useMobileStore();

  const [nutriBasis, setNutriBasis] = useState<'per_serving' | 'per_100'>('per_serving');
  const [servingsMult, setServingsMult] = useState<number>(1);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [selectedIngredient, setSelectedIngredient] = useState<{
    name: string;
    note: string;
    status: string;
  } | null>(null);
  const [showAllEvidence, setShowAllEvidence] = useState(false);
  const [showReportBox, setShowReportBox] = useState(false);
  const [reportText, setReportText] = useState('');

  if (!product) return null;

  const existingSaved = savedProducts.find(
    (p) => p.id === product.id || (product.barcode && p.barcode === product.barcode)
  );
  const familyVerdicts = evaluateProductForMobileFamily(product, familyMembers);
  const isDanger = product.safetyStatus === 'danger' || product.safetyState === 'conflict_detected';
  const isCaution = product.safetyStatus === 'caution' || product.safetyState === 'needs_review';
  const isUnknown = product.safetyStatus === 'insufficient_evidence';

  const statusColor = isDanger
    ? theme.dangerAccent
    : isCaution || isUnknown
    ? theme.cautionAccent
    : theme.emeraldBright;

  const activeBucket = nutriBasis === 'per_serving' ? product.nutrition.perServing : product.nutrition.per100g;
  const mult = nutriBasis === 'per_serving' ? servingsMult : 1;
  const scaleMetric = (v: number | null, unit: string) =>
    v === null ? 'Unavailable' : formatMobileNutrient(Number((v * mult).toFixed(1)), unit);

  const toggleSpeech = () => {
    if (speaking) {
      Speech.stop();
      setSpeaking(false);
      return;
    }
    const speechLocale =
      language === 'hi' ? 'hi-IN' : language === 'gu' ? 'gu-IN' : 'en-IN';
    setSpeaking(true);
    Speech.speak(product.voiceBrief, {
      language: speechLocale,
      rate: 0.96,
      onDone: () => setSpeaking(false),
      onStopped: () => setSpeaking(false),
      onError: () => {
        setSpeaking(false);
        Alert.alert('Voice Unavailable', 'Unable to synthesize speech output on this device.');
      },
    });
  };

  const handleSaveToggle = async () => {
    if (existingSaved) {
      const res = await removeSavedProduct(existingSaved.id);
      setSaveMessage(res.ok ? 'Removed from Vault' : res.error || 'Delete failed');
    } else {
      const res = await saveProduct(product);
      setSaveMessage(res.ok ? 'Saved to Vault' : res.error || 'Save failed');
    }
  };

  const handleShareText = async () => {
    const scoreStr = product.score === null ? 'Unable to calculate' : `${product.score}/100`;
    await Share.share({
      message: `${product.name} (${product.brand})\nScore: ${scoreStr}\nSafety: ${product.safetyTitle}\nVerify via ScanSafe 2.1 (https://scansafe.co.in)`,
    });
  };

  const handleSubmitCorrection = async () => {
    if (!reportText.trim()) return;
    const res = await reportProductCorrection({
      barcode: product.barcode,
      productName: product.name,
      issueDescription: reportText.trim(),
    });
    setShowReportBox(false);
    setReportText('');
    Alert.alert(res.ok ? 'Correction Submitted' : 'Submission Failed', res.ok ? 'Thank you for helping verify package accuracy.' : res.error);
  };

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.root, { backgroundColor: theme.bgForest }]}>
        <View style={[styles.header, { borderBottomColor: theme.borderSubtle }]}>
          {product.imageUrl && (
            <Image source={{ uri: product.imageUrl }} style={styles.thumb} resizeMode="cover" />
          )}
          <View style={{ flex: 1 }}>
            <Text style={[styles.brand, { color: theme.emeraldBright }]}>
              {product.brand} {product.barcode ? `· ${product.barcode}` : ''}
            </Text>
            <Text style={[styles.title, { color: theme.textPrimary }]} numberOfLines={2}>
              {product.name}
            </Text>
            {(product.packageSize || product.servingSize) && (
              <Text style={[styles.metaSmall, { color: theme.textSecondary }]}>
                {product.packageSize || ''} {product.servingSize ? `· Serving: ${product.servingSize}` : ''}
              </Text>
            )}
          </View>
          <Pressable
            accessibilityLabel="Close product report"
            onPress={() => {
              Speech.stop();
              onClose();
            }}
            style={[styles.iconBtn, { backgroundColor: theme.cardElevated }]}
          >
            <X color={theme.textPrimary} size={20} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          {/* 1. NEVER COLLAPSED: Dietary Compatibility & Important Warnings */}
          <View style={[styles.banner, { borderColor: statusColor, backgroundColor: theme.cardSurface }]}>
            <View style={styles.rowBetween}>
              <Text style={[styles.badge, { color: statusColor }]}>
                {product.dietaryConflictStatus.replace(/_/g, ' ').toUpperCase()}
              </Text>
              <Text style={[styles.badge, { color: theme.textMuted }]}>v{product.analysisVersion}</Text>
            </View>
            <Text style={[styles.headline, { color: theme.textPrimary }]}>{product.safetyTitle}</Text>
            {product.confirmedConflicts.map((c, idx) => (
              <View key={idx} style={styles.warnRow}>
                <AlertTriangle color={theme.dangerAccent} size={15} />
                <Text style={[styles.bodyText, { color: theme.dangerAccent, flex: 1 }]}>{c}</Text>
              </View>
            ))}
            {product.precautionaryWarnings.map((pw, idx) => (
              <Text key={`pw_${idx}`} style={[styles.bodyText, { color: theme.cautionAccent }]}>
                • Precaution: {pw}
              </Text>
            ))}
          </View>

          {/* 2. Separate Nutritional Quality & Score Ring */}
          <View style={[styles.section, { backgroundColor: theme.cardSurface, borderColor: theme.borderSubtle }]}>
            <View style={styles.rowBetween}>
              <View>
                <Text style={[styles.sectionTitle, { color: theme.softMint }]}>Nutritional Score</Text>
                <Text style={[styles.metaSmall, { color: theme.textMuted }]}>
                  Separate from allergy compatibility
                </Text>
              </View>
              <Text style={[styles.scoreValue, { color: product.score === null ? theme.cautionAccent : theme.emeraldBright }]}>
                {product.score === null ? 'N/A' : `${product.score}/100`}
              </Text>
            </View>
            <Text style={[styles.bodyText, { color: product.score === null ? theme.cautionAccent : theme.textSecondary }]}>
              {product.scoreUnavailableReason || product.healthScoreReason}
            </Text>
            <View style={styles.tagRow}>
              <View style={[styles.tagChip, { borderColor: theme.borderSubtle }]}>
                <Text style={[styles.tagChipText, { color: theme.softMint }]}>{product.novaLabel}</Text>
              </View>
              {product.glycemicEstimate && (
                <View style={[styles.tagChip, { borderColor: theme.borderSubtle }]}>
                  <Text style={[styles.tagChipText, { color: theme.softMint }]}>
                    GI: {product.glycemicEstimate.toUpperCase()}
                  </Text>
                </View>
              )}
              <View style={[styles.tagChip, { borderColor: theme.borderSubtle }]}>
                <Text style={[styles.tagChipText, { color: theme.softMint }]}>
                  {product.vegetarianStatus.replace('_', ' ')}
                </Text>
              </View>
            </View>
          </View>

          {/* 3. Nutrition Facts with Per-Serving / Per-100g Selector */}
          <View style={[styles.section, { backgroundColor: theme.cardSurface, borderColor: theme.borderSubtle }]}>
            <View style={styles.rowBetween}>
              <Text style={[styles.sectionTitle, { color: theme.softMint }]}>
                Nutrition Facts
              </Text>
              <View style={[styles.toggleGroup, { borderColor: theme.borderSubtle }]}>
                <Pressable
                  onPress={() => setNutriBasis('per_serving')}
                  style={[styles.togglePill, nutriBasis === 'per_serving' && { backgroundColor: theme.emeraldPrimary }]}
                >
                  <Text style={{ fontSize: 11, fontWeight: '700', color: nutriBasis === 'per_serving' ? '#FFFFFF' : theme.textSecondary }}>
                    Serving ({product.servingSize || '?'})
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setNutriBasis('per_100')}
                  style={[styles.togglePill, nutriBasis === 'per_100' && { backgroundColor: theme.emeraldPrimary }]}
                >
                  <Text style={{ fontSize: 11, fontWeight: '700', color: nutriBasis === 'per_100' ? '#FFFFFF' : theme.textSecondary }}>
                    Per {product.nutrition.per100Unit === 'unavailable' ? '100g' : product.nutrition.per100Unit}
                  </Text>
                </Pressable>
              </View>
            </View>

            {nutriBasis === 'per_serving' && (
              <View style={styles.servRow}>
                <Text style={[styles.metaSmall, { color: theme.textSecondary }]}>Servings:</Text>
                {[0.5, 1, 2].map((m) => (
                  <Pressable
                    key={m}
                    onPress={() => setServingsMult(m)}
                    style={[
                      styles.multPill,
                      {
                        borderColor: servingsMult === m ? theme.emeraldBright : theme.borderSubtle,
                        backgroundColor: servingsMult === m ? theme.cardElevated : theme.bgForest,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 11.5, fontWeight: '700', color: theme.softMint }}>{m}x</Text>
                  </Pressable>
                ))}
              </View>
            )}

            <View style={styles.grid}>
              {[
                ['Energy', scaleMetric(activeBucket.calories, 'kcal')],
                ['Protein', scaleMetric(activeBucket.protein_g, 'g')],
                ['Carbs', scaleMetric(activeBucket.carbs_g, 'g')],
                ['Sugar', scaleMetric(activeBucket.sugar_g, 'g')],
                ['Added Sugar', scaleMetric(activeBucket.added_sugar_g, 'g')],
                ['Fibre', scaleMetric(activeBucket.fiber_g, 'g')],
                ['Total Fat', scaleMetric(activeBucket.fat_g, 'g')],
                ['Sat. Fat', scaleMetric(activeBucket.saturated_fat_g, 'g')],
                ['Trans Fat', scaleMetric(activeBucket.trans_fat_g, 'g')],
                ['Sodium', scaleMetric(activeBucket.sodium_mg, 'mg')],
              ].map(([label, val]) => (
                <View key={label} style={[styles.metricBox, { borderColor: theme.borderSubtle }]}>
                  <Text style={[styles.metricLabel, { color: theme.textMuted }]}>{label}</Text>
                  <Text style={[styles.metricVal, { color: theme.textPrimary }]}>{val}</Text>
                </View>
              ))}
            </View>
          </View>

          {/* 4. Family Shield */}
          <View style={[styles.section, { backgroundColor: theme.cardSurface, borderColor: theme.borderSubtle }]}>
            <Text style={[styles.sectionTitle, { color: theme.softMint }]}>
              Family Shield ({familyVerdicts.length})
            </Text>
            {familyVerdicts.length === 0 ? (
              <Text style={[styles.bodyText, { color: theme.textMuted }]}>
                Add household profiles in Vault to screen every scanned label per member.
              </Text>
            ) : (
              familyVerdicts.map((v) => (
                <View key={v.memberId} style={[styles.memberRow, { borderColor: theme.borderSubtle }]}>
                  <Text style={[styles.memberName, { color: v.status === 'conflict_detected' ? theme.dangerAccent : theme.textPrimary }]}>
                    {v.memberName} — {v.status.replace(/_/g, ' ')}
                  </Text>
                  <Text style={[styles.bodyText, { color: theme.textSecondary }]}>{v.summary}</Text>
                </View>
              ))
            )}
          </View>

          {/* 5. Ingredients Breakdown (Tap to Inspect) */}
          <View style={[styles.section, { backgroundColor: theme.cardSurface, borderColor: theme.borderSubtle }]}>
            <Text style={[styles.sectionTitle, { color: theme.softMint }]}>
              Ingredients Detected ({product.ingredients.length})
            </Text>
            {product.ingredients.length === 0 ? (
              <Text style={[styles.bodyText, { color: theme.cautionAccent }]}>
                Ingredient list missing or unreadable — please photograph the full wrapper ingredient box.
              </Text>
            ) : (
              <View style={styles.pillWrap}>
                {product.ingredients.map((ing, i) => (
                  <Pressable
                    key={`${ing.name}_${i}`}
                    onPress={() => setSelectedIngredient(ing)}
                    style={[
                      styles.ingChip,
                      {
                        borderColor:
                          ing.status === 'AVOID'
                            ? theme.dangerAccent
                            : ing.status === 'CAUTION'
                            ? theme.cautionAccent
                            : theme.borderActive,
                        backgroundColor: theme.bgForest,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 12.5, fontWeight: '700', color: theme.textPrimary }}>
                      {ing.name}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
            {selectedIngredient && (
              <View style={[styles.intelCard, { borderColor: theme.emeraldBright, backgroundColor: theme.cardElevated }]}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.memberName, { color: theme.softMint }]}>
                    Ingredient Intelligence: {selectedIngredient.name}
                  </Text>
                  <Pressable onPress={() => setSelectedIngredient(null)}>
                    <X color={theme.textSecondary} size={16} />
                  </Pressable>
                </View>
                <Text style={[styles.bodyText, { color: theme.textSecondary }]}>
                  {selectedIngredient.note}
                </Text>
              </View>
            )}
          </View>

          {/* 6. Additives, Interactions, Marketing Claims & Smart Swaps */}
          {(product.additives.length > 0 ||
            product.chemicalSynergies.length > 0 ||
            product.greenwashingFlags.length > 0 ||
            product.smartSwaps.length > 0) && (
            <View style={[styles.section, { backgroundColor: theme.cardSurface, borderColor: theme.borderSubtle }]}>
              <Text style={[styles.sectionTitle, { color: theme.softMint }]}>
                Additives, Claims &amp; Verified Swaps
              </Text>
              {product.additives.map((a, i) => (
                <Text key={`add_${i}`} style={[styles.bodyText, { color: theme.textSecondary }]}>
                  • [{a.risk}] {a.code} {a.name}: {a.note}
                </Text>
              ))}
              {product.chemicalSynergies.map((s, i) => (
                <Text key={`syn_${i}`} style={[styles.bodyText, { color: theme.dangerAccent }]}>
                  • Interaction: {s.title} — {s.detail}
                </Text>
              ))}
              {product.greenwashingFlags.map((g, i) => (
                <Text key={`gw_${i}`} style={[styles.bodyText, { color: theme.cautionAccent }]}>
                  • Claim Audit ({g.claim}): {g.reality}
                </Text>
              ))}
              {product.smartSwaps.map((sw) => (
                <View key={sw.id} style={[styles.swapRow, { borderColor: theme.borderActive }]}>
                  <Text style={[styles.memberName, { color: theme.emeraldBright }]}>
                    Swap: {sw.name} ({sw.brand})
                  </Text>
                  <Text style={[styles.bodyText, { color: theme.textSecondary }]}>{sw.whyBetter}</Text>
                </View>
              ))}
            </View>
          )}

          {/* 7. Expandable Original Label Evidence & Sources */}
          <View style={[styles.section, { backgroundColor: theme.cardSurface, borderColor: theme.borderSubtle }]}>
            <Pressable onPress={() => setShowAllEvidence((v) => !v)} style={styles.rowBetween}>
              <Text style={[styles.sectionTitle, { color: theme.softMint }]}>Original Label Evidence &amp; Limits</Text>
              {showAllEvidence ? <ChevronUp color={theme.textSecondary} size={18} /> : <ChevronDown color={theme.textSecondary} size={18} />}
            </Pressable>
            {showAllEvidence && (
              <View style={{ gap: 6 }}>
                <Text style={[styles.bodyText, { color: theme.textSecondary }]}>
                  Raw Ingredients: {product.ingredientsRaw || 'Unavailable'}
                </Text>
                <Text style={[styles.bodyText, { color: theme.textSecondary }]}>
                  Allergen Disclosures: {product.allergensDeclared.join(', ') || 'None explicitly stated'}
                </Text>
                <Text style={[styles.metaSmall, { color: theme.textMuted }]}>
                  Source: {product.dataSource} · {product.evidenceLimitations.join(' ')}
                </Text>
              </View>
            )}
          </View>

          {/* 8. Primary Action Grid */}
          <View style={styles.actions}>
            <Pressable onPress={handleSaveToggle} style={[styles.primaryBtn, { backgroundColor: theme.emeraldPrimary }]}>
              <Bookmark color="#FFFFFF" size={17} />
              <Text style={styles.btnText}>{existingSaved ? 'Saved ✓' : 'Save Product'}</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                logConsumedFood(product, servingsMult);
                setSaveMessage('Logged to Consumed Nutrition Dashboard');
              }}
              style={[styles.secondaryBtn, { borderColor: theme.borderActive, backgroundColor: theme.cardElevated }]}
            >
              <Utensils color={theme.softMint} size={17} />
              <Text style={[styles.secBtnText, { color: theme.softMint }]}>Log Consumed</Text>
            </Pressable>
            <Pressable
              onPress={toggleSpeech}
              style={[styles.secondaryBtn, { borderColor: theme.borderActive, backgroundColor: theme.cardElevated }]}
            >
              {speaking ? <Square color={theme.dangerAccent} size={16} /> : <Volume2 color={theme.softMint} size={17} />}
              <Text style={[styles.secBtnText, { color: theme.softMint }]}>{speaking ? 'Stop Voice' : 'Listen'}</Text>
            </Pressable>
            <Pressable
              onPress={() => shareProductPdfReport(product)}
              style={[styles.secondaryBtn, { borderColor: theme.borderActive, backgroundColor: theme.cardElevated }]}
            >
              <Share2 color={theme.softMint} size={17} />
              <Text style={[styles.secBtnText, { color: theme.softMint }]}>PDF</Text>
            </Pressable>
            <Pressable
              onPress={handleShareText}
              style={[styles.secondaryBtn, { borderColor: theme.borderSubtle, backgroundColor: theme.bgSurfaceDark }]}
            >
              <Text style={[styles.secBtnText, { color: theme.textSecondary }]}>Share</Text>
            </Pressable>
            {onNavigateTab && (
              <Pressable
                onPress={() => {
                  onClose();
                  onNavigateTab('Compare');
                }}
                style={[styles.secondaryBtn, { borderColor: theme.borderSubtle, backgroundColor: theme.bgSurfaceDark }]}
              >
                <Text style={[styles.secBtnText, { color: theme.textSecondary }]}>Compare</Text>
              </Pressable>
            )}
            <Pressable
              onPress={() => {
                if (onNavigateTab) {
                  onClose();
                  onNavigateTab('Guardian AI');
                }
              }}
              style={[styles.secondaryBtn, { borderColor: theme.borderSubtle, backgroundColor: theme.bgSurfaceDark }]}
            >
              <Sparkles color={theme.emeraldBright} size={16} />
              <Text style={[styles.secBtnText, { color: theme.softMint }]}>Ask Guardian</Text>
            </Pressable>
            <Pressable
              onPress={() => setShowReportBox((v) => !v)}
              style={[styles.secondaryBtn, { borderColor: theme.borderSubtle, backgroundColor: theme.bgSurfaceDark }]}
            >
              <Flag color={theme.textMuted} size={16} />
              <Text style={[styles.secBtnText, { color: theme.textMuted }]}>Report Issue</Text>
            </Pressable>
          </View>

          {saveMessage && (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              <Check color={theme.emeraldBright} size={15} />
              <Text style={[styles.saveNote, { color: theme.emeraldBright }]}>{saveMessage}</Text>
            </View>
          )}

          {showReportBox && (
            <View style={[styles.section, { backgroundColor: theme.cardSurface, borderColor: theme.borderSubtle }]}>
              <Text style={[styles.sectionTitle, { color: theme.softMint }]}>Report Incorrect Product Info</Text>
              <TextInput
                value={reportText}
                onChangeText={setReportText}
                placeholder="Describe wrong ingredient, allergen, or macro..."
                placeholderTextColor={theme.textMuted}
                multiline
                style={[styles.input, { color: theme.textPrimary, borderColor: theme.borderSubtle, backgroundColor: theme.bgForest }]}
              />
              <Pressable onPress={handleSubmitCorrection} style={[styles.primaryBtn, { backgroundColor: theme.emeraldPrimary }]}>
                <Text style={styles.btnText}>Submit Correction</Text>
              </Pressable>
            </View>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16, borderBottomWidth: 1, gap: 12 },
  thumb: { width: 46, height: 46, borderRadius: 10 },
  brand: { fontSize: 11.5, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.8 },
  title: { fontSize: 18.5, fontWeight: '800', marginTop: 2 },
  metaSmall: { fontSize: 12 },
  iconBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 16, gap: 14, paddingBottom: 44 },
  banner: { borderRadius: 18, borderWidth: 1.5, padding: 16, gap: 6 },
  badge: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  headline: { fontSize: 16.5, fontWeight: '800' },
  warnRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 2 },
  section: { borderRadius: 18, borderWidth: 1, padding: 16, gap: 10 },
  sectionTitle: { fontSize: 14, fontWeight: '800', letterSpacing: 0.3 },
  scoreValue: { fontSize: 24, fontWeight: '900' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tagChip: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 4 },
  tagChipText: { fontSize: 11, fontWeight: '700', textTransform: 'capitalize' },
  toggleGroup: { flexDirection: 'row', borderWidth: 1, borderRadius: 10, overflow: 'hidden' },
  togglePill: { paddingHorizontal: 10, paddingVertical: 5 },
  servRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  multPill: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metricBox: { width: '48%', borderRadius: 12, borderWidth: 1, padding: 10 },
  metricLabel: { fontSize: 11, fontWeight: '600' },
  metricVal: { fontSize: 13.5, fontWeight: '800', marginTop: 2 },
  memberRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8, gap: 2 },
  memberName: { fontSize: 13.5, fontWeight: '700' },
  pillWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  ingChip: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 5 },
  intelCard: { borderRadius: 12, borderWidth: 1, padding: 12, gap: 4, marginTop: 6 },
  swapRow: { borderRadius: 12, borderWidth: 1, padding: 10, gap: 4 },
  bodyText: { fontSize: 13, lineHeight: 19 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  primaryBtn: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 14 },
  secondaryBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 13, paddingVertical: 11, borderRadius: 14, borderWidth: 1 },
  btnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13.5 },
  secBtnText: { fontWeight: '700', fontSize: 13 },
  saveNote: { fontSize: 13, fontWeight: '700' },
  input: { borderWidth: 1, borderRadius: 12, padding: 10, fontSize: 13.5, minHeight: 70 },
});
