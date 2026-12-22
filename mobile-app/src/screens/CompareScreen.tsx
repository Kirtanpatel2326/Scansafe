import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMobileStore } from '../lib/store';
import { GlassCard } from '../components/GlassCard';
import {
  DEMO_SAMPLE_PRODUCTS,
  formatMobileNutrient,
  type MobileProductRecord,
} from '../lib/contracts';

export function CompareScreen() {
  const { theme, scanHistory, savedProducts, demoMode, setActiveProduct } =
    useMobileStore();

  const pool: MobileProductRecord[] = Array.from(
    new Map(
      [
        ...savedProducts,
        ...scanHistory,
        ...(demoMode ? DEMO_SAMPLE_PRODUCTS : []),
      ].map((item) => [item.id, item])
    ).values()
  );

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selectedProducts = pool.filter((item) => selectedIds.includes(item.id)).slice(0, 3);

  const toggleProduct = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length < 3
        ? [...prev, id]
        : [prev[1], prev[2], id]
    );
  };

  const compatibleBasis =
    selectedProducts.length >= 2 &&
    new Set(selectedProducts.map((p) => p.nutritionBasis)).size === 1;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bgForest }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.title, { color: theme.textPrimary }]}>Compare Products</Text>
        <Text style={[styles.sub, { color: theme.textSecondary }]}>
          Select 2 or 3 scanned or saved products for strict same-basis macro & allergen comparison.
        </Text>

        {pool.length === 0 ? (
          <GlassCard>
            <Text style={[styles.empty, { color: theme.textMuted }]}>
              No products available to compare yet. Scan products or enable Demo Mode on Home.
            </Text>
          </GlassCard>
        ) : (
          <GlassCard>
            <Text style={[styles.sectionHead, { color: theme.softMint }]}>
              Available Products ({pool.length})
            </Text>
            <View style={styles.chipWrap}>
              {pool.map((item) => {
                const active = selectedIds.includes(item.id);
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => toggleProduct(item.id)}
                    style={[
                      styles.chip,
                      {
                        borderColor: active ? theme.emeraldBright : theme.borderSubtle,
                        backgroundColor: active ? theme.emeraldPrimary : theme.bgForest,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? '#FFFFFF' : theme.textSecondary },
                      ]}
                      numberOfLines={1}
                    >
                      {item.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </GlassCard>
        )}

        {selectedProducts.length >= 2 && (
          <GlassCard>
            <Text style={[styles.sectionHead, { color: theme.softMint }]}>
              Side-by-Side Comparison ({selectedProducts.length} Items)
            </Text>
            {!compatibleBasis && (
              <Text style={[styles.basisWarn, { color: theme.cautionAccent, borderColor: theme.cautionAccent }]}>
                Mixed nutrition bases detected across selected products. Macro values are not normalized on a single basis and no winner is declared automatically.
              </Text>
            )}
            {selectedProducts.map((p) => (
              <Pressable
                key={p.id}
                onPress={() => setActiveProduct(p)}
                style={[styles.compareCard, { borderColor: theme.borderSubtle, backgroundColor: theme.bgForest }]}
              >
                <View style={styles.rowBetween}>
                  <Text style={[styles.prodTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                    {p.name}
                  </Text>
                  <Text style={[styles.scoreTag, { color: theme.emeraldBright }]}>
                    {p.score === null ? 'Unable to calculate' : `${p.score}/100`}
                  </Text>
                </View>
                <Text style={[styles.meta, { color: theme.textSecondary }]}>
                  Safety: {p.safetyState.replace(/_/g, ' ')} · Basis: {p.nutritionBasis}
                  {p.priceInr ? ` · ₹${p.priceInr}` : ''}
                </Text>
                <Text style={[styles.meta, { color: theme.textMuted }]}>
                  Energy {formatMobileNutrient(p.legacyNutrition.energyKcal)} | Protein{' '}
                  {formatMobileNutrient(p.legacyNutrition.proteinG)} | Sugar{' '}
                  {formatMobileNutrient(p.legacyNutrition.sugarG)} | Sodium{' '}
                  {formatMobileNutrient(p.legacyNutrition.sodiumMg)}
                </Text>
              </Pressable>
            ))}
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
  sectionHead: { fontSize: 14, fontWeight: '800', marginBottom: 10 },
  empty: { fontSize: 13, lineHeight: 19 },
  chipWrap: { gap: 8 },
  chip: { padding: 11, borderRadius: 12, borderWidth: 1 },
  chipText: { fontSize: 13, fontWeight: '700' },
  compareCard: { borderRadius: 14, borderWidth: 1, padding: 12, marginTop: 8, gap: 4 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  prodTitle: { flex: 1, fontSize: 14, fontWeight: '700', marginRight: 8 },
  scoreTag: { fontSize: 13, fontWeight: '800' },
  meta: { fontSize: 12 },
  basisWarn: {
    fontSize: 12,
    borderWidth: 1,
    borderRadius: 10,
    padding: 9,
    marginBottom: 8,
    lineHeight: 17,
  },
});
