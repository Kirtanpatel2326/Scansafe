import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Speech from 'expo-speech';
import { Send, Volume2 } from 'lucide-react-native';
import { useMobileStore } from '../lib/store';
import { GlassCard } from '../components/GlassCard';
import { runGuardianQuery } from '../lib/api';
import { parseMoneyBudgetQuery } from '@scansafe/shared/money/currency';
import { APP_VERSION } from '@scansafe/shared/contracts/version';
import { optimizeSmartBasket, type BasketMemberProfile } from '@shared/guardian-agent/basket-optimizer';
import type { ProductEvidence } from '@shared/guardian-agent/orchestrator/types';

const MOBILE_SYNTHETIC_BASKET: ProductEvidence[] = [
  { id: 'b_makhana', name: 'Roasted Fox Nuts (Makhana)', ingredients: 'Popped lotus seeds, olive oil, rock salt', allergenStatement: 'No declared major allergens.', labelComplete: true, evidenceSource: 'SYNTHETIC_FIXTURE', sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE', verificationStatus: 'SYNTHETIC_FIXTURE', evidenceLimitations: [], price: 22, currency: 'AED', sugarsPer100g: 1.4, categoriesDeclared: ['roasted-seeds'] },
  { id: 'b_oats', name: 'Whole Grain Rolled Oats Pack', ingredients: 'Rolled oats (100%)', allergenStatement: 'Contains: Oats.', labelComplete: true, evidenceSource: 'SYNTHETIC_FIXTURE', sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE', verificationStatus: 'SYNTHETIC_FIXTURE', evidenceLimitations: [], price: 28, currency: 'AED', sugarsPer100g: 1.0, categoriesDeclared: ['breakfast'] },
  { id: 'b_dark_choc', name: '75% Dark Chocolate', ingredients: 'Cocoa solids, cocoa butter, cane sugar', allergenStatement: 'No declared major allergens.', labelComplete: true, evidenceSource: 'SYNTHETIC_FIXTURE', sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE', verificationStatus: 'SYNTHETIC_FIXTURE', evidenceLimitations: [], price: 24, currency: 'AED', sugarsPer100g: 22.0, categoriesDeclared: ['chocolate'] },
  { id: 'b_chickpeas', name: 'Sea Salt Roasted Chickpeas', ingredients: 'Chickpeas, olive oil, sea salt', allergenStatement: 'No declared major allergens.', labelComplete: true, evidenceSource: 'SYNTHETIC_FIXTURE', sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE', verificationStatus: 'SYNTHETIC_FIXTURE', evidenceLimitations: [], price: 18, currency: 'AED', sugarsPer100g: 3.2, categoriesDeclared: ['legume-snack'] },
  { id: 'b_peanut_cookie', name: 'Peanut Butter Oat Cookies', ingredients: 'Oat flour, peanuts, butter, egg', allergenStatement: 'Contains: Peanut, Milk, Egg.', labelComplete: true, evidenceSource: 'SYNTHETIC_FIXTURE', sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE', verificationStatus: 'SYNTHETIC_FIXTURE', evidenceLimitations: [], price: 19, currency: 'AED', sugarsPer100g: 31.0, categoriesDeclared: ['cookies'] },
  { id: 'b_rice_cakes', name: 'Brown Rice Cakes', ingredients: 'Whole grain brown rice, sea salt', allergenStatement: 'No declared major allergens.', labelComplete: true, evidenceSource: 'SYNTHETIC_FIXTURE', sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE', verificationStatus: 'SYNTHETIC_FIXTURE', evidenceLimitations: [], price: 16, currency: 'AED', sugarsPer100g: 0.8, categoriesDeclared: ['crackers'] },
];

const MOBILE_DEFAULT_MEMBERS: BasketMemberProfile[] = [
  { id: 'mom', name: 'Mother', constraints: ['halal'], preferLowSugar: true },
  { id: 'bro', name: 'Brother', constraints: ['peanut'] },
  { id: 'dad', name: 'Father', constraints: ['milk'], preferLowSodium: true },
  { id: 'me', name: 'You', constraints: ['egg'] },
];

const QUICK_PROMPTS = [
  'Find eggless white chocolate similar to Toblerone',
  'Find Swaminarayan-friendly snacks under ₹200',
  'Find vegetarian protein products without milk',
];

const AGENT_RULES = [
  { id: 'peanut', label: 'Peanut' },
  { id: 'tree_nut', label: 'Tree Nut' },
  { id: 'milk', label: 'Milk' },
  { id: 'egg', label: 'Eggless' },
  { id: 'gluten', label: 'Gluten' },
  { id: 'jain', label: 'Jain' },
  { id: 'swaminarayan', label: 'Swaminarayan' },
  { id: 'halal', label: 'Halal' },
];

export function GuardianScreen() {
  const {
    theme,
    language,
    familyMembers,
    guardianMessages,
    addGuardianTurn,
    setActiveProduct,
  } = useMobileStore();
  const [prompt, setPrompt] = useState('');
  const [selectedRules, setSelectedRules] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeMode, setActiveMode] = useState<'agent' | 'basket'>('agent');
  const [basketBudget, setBasketBudget] = useState<number>(150);

  const basketResult = useMemo(
    () =>
      optimizeSmartBasket({
        products: MOBILE_SYNTHETIC_BASKET,
        members: MOBILE_DEFAULT_MEMBERS,
        totalBudget: basketBudget,
        currency: 'AED',
        targetItemCount: 5,
        preferLowSugar: true,
      }),
    [basketBudget]
  );

  const familyConstraints = familyMembers.flatMap((m) => [
    ...m.allergies,
    ...m.dietaryPreferences.map((d) => d.toLowerCase()),
  ]);
  const combinedConstraints = Array.from(new Set([...selectedRules, ...familyConstraints]));

  const toggleRule = (id: string) => {
    setSelectedRules((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const sendQuery = async (textOverride?: string) => {
    const query = (textOverride ?? prompt).trim();
    if (!query || loading) return;
    setPrompt('');

    addGuardianTurn({
      id: `user-${Date.now()}`,
      role: 'user',
      text: query,
      timestamp: new Date().toISOString(),
    });

    setLoading(true);
    const parsed = parseMoneyBudgetQuery(query);
    if (parsed.found && parsed.ambiguousCurrency) {
      setLoading(false);
      addGuardianTurn({
        id: `bot-${Date.now()}`,
        role: 'assistant',
        text: `Please clarify the currency for your budget (${parsed.amount}): AED, USD, GBP, or INR. Guardian never guesses or silently converts currencies.`,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    if (parsed.found && parsed.scope === 'total_basket') {
      setLoading(false);
      addGuardianTurn({
        id: `bot-${Date.now()}`,
        role: 'assistant',
        text: `Detected a total-basket budget of ${parsed.currency} ${parsed.amount}. Mobile Guardian currently checks per-product limits; please specify a per-product cap (e.g., "up to ${parsed.currency} 30 per item") or use the web Smart Basket demo at /championship.`,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    const res = await runGuardianQuery({
      goal: query,
      constraints: combinedConstraints,
      budget: parsed.found && parsed.amount && Number.isFinite(parsed.amount) ? parsed.amount : null,
      currency: parsed.currency ?? undefined,
      budgetOperator: parsed.operator,
    });
    setLoading(false);

    addGuardianTurn({
      id: `bot-${Date.now()}`,
      role: 'assistant',
      text: res.summary,
      products: res.products,
      plan: res.plan,
      screenedCount: res.screenedCount,
      safeCount: res.safeCount,
      blockedCount: res.blockedCount,
      reviewCount: res.reviewCount,
      sourceMode: res.sourceMode,
      timestamp: new Date().toISOString(),
    });
  };

  const speakTurn = (text: string) => {
    Speech.stop();
    const locale = language === 'hi' ? 'hi-IN' : language === 'gu' ? 'gu-IN' : 'en-IN';
    Speech.speak(text, { language: locale });
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bgForest }]} edges={['top']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[styles.header, { borderBottomColor: theme.borderSubtle }]}>
          <Text style={[styles.title, { color: theme.textPrimary }]}>Guardian AI v{APP_VERSION}</Text>
          <Text style={[styles.sub, { color: theme.emeraldBright }]}>
            Autonomous Catalog Verification &amp; Smart Basket
          </Text>
          <View style={styles.modeRow}>
            {(['agent', 'basket'] as const).map((m) => (
              <Pressable
                key={m}
                onPress={() => setActiveMode(m)}
                style={[
                  styles.modePill,
                  {
                    borderColor: activeMode === m ? theme.emeraldBright : theme.borderSubtle,
                    backgroundColor: activeMode === m ? theme.emeraldPrimary : theme.cardElevated,
                  },
                ]}
              >
                <Text style={{ color: activeMode === m ? '#FFFFFF' : theme.textSecondary, fontSize: 12, fontWeight: '700' }}>
                  {m === 'agent' ? 'Agent' : 'Smart Basket'}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        {activeMode === 'basket' ? (
          <ScrollView contentContainerStyle={styles.chatList}>
            <GlassCard style={{ borderColor: theme.borderActive }}>
              <Text style={[styles.roleLabel, { color: theme.emeraldBright }]}>
                SMART BASKET · {basketResult.optimizationMethod === 'EXACT_BOUNDED_SEARCH' ? 'EXACT SEARCH' : 'GREEDY'} · SYNTHETIC DEMO
              </Text>
              <Text style={[styles.turnText, { color: theme.textPrimary, marginTop: 6 }]}>
                {basketResult.explanation}
              </Text>
              <View style={[styles.ruleRow, { marginTop: 10 }]}>
                {[60, 100, 150].map((b) => (
                  <Pressable
                    key={b}
                    onPress={() => setBasketBudget(b)}
                    style={[
                      styles.rulePill,
                      {
                        borderColor: basketBudget === b ? theme.emeraldBright : theme.borderSubtle,
                        backgroundColor: basketBudget === b ? theme.emeraldPrimary : theme.cardElevated,
                      },
                    ]}
                  >
                    <Text style={[styles.ruleText, { color: basketBudget === b ? '#FFFFFF' : theme.textSecondary }]}>
                      Up to AED {b}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <View style={styles.results}>
                {basketResult.selected.map((s) => (
                  <View key={s.productId} style={[styles.resultCard, { borderColor: theme.borderActive, backgroundColor: theme.bgForest }]}>
                    <Text style={[styles.prodName, { color: theme.textPrimary }]}>{s.name}</Text>
                    <Text style={[styles.prodSub, { color: theme.emeraldBright }]}>AED {s.lineTotal.toFixed(2)} · Qty {s.quantity}</Text>
                  </View>
                ))}
              </View>
            </GlassCard>
          </ScrollView>
        ) : (
        <ScrollView contentContainerStyle={styles.chatList}>
          {/* Rule selector pills */}
          <View style={styles.ruleRow}>
            {AGENT_RULES.map((rule) => {
              const active = selectedRules.includes(rule.id);
              return (
                <Pressable
                  key={rule.id}
                  onPress={() => toggleRule(rule.id)}
                  style={[
                    styles.rulePill,
                    {
                      borderColor: active ? theme.emeraldBright : theme.borderSubtle,
                      backgroundColor: active ? theme.emeraldPrimary : theme.cardElevated,
                    },
                  ]}
                >
                  <Text style={[styles.ruleText, { color: active ? '#FFFFFF' : theme.textSecondary }]}>
                    {active ? '✓ ' : '+ '}{rule.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.chips}>
            {QUICK_PROMPTS.map((q) => (
              <Pressable
                key={q}
                onPress={() => sendQuery(q)}
                style={[styles.chip, { borderColor: theme.borderSubtle, backgroundColor: theme.cardElevated }]}
              >
                <Text style={[styles.chipText, { color: theme.softMint }]}>{q}</Text>
              </Pressable>
            ))}
          </View>

          {guardianMessages.map((turn) => (
            <GlassCard
              key={turn.id}
              style={{
                borderColor: turn.role === 'user' ? theme.emeraldPrimary : theme.borderSubtle,
              }}
            >
              <View style={styles.turnTop}>
                <Text style={[styles.roleLabel, { color: theme.emeraldBright }]}>
                  {turn.role === 'user' ? 'YOU' : `GUARDIAN AGENT${turn.sourceMode ? ` · ${turn.sourceMode}` : ''}`}
                </Text>
                {turn.role === 'assistant' && (
                  <Pressable onPress={() => speakTurn(turn.text)}>
                    <Volume2 color={theme.textSecondary} size={16} />
                  </Pressable>
                )}
              </View>
              <Text style={[styles.turnText, { color: theme.textPrimary }]}>{turn.text}</Text>

              {typeof turn.screenedCount === 'number' && (
                <View style={styles.kpiGrid}>
                  <View style={[styles.kpiBox, { borderColor: theme.borderSubtle }]}>
                    <Text style={[styles.kpiLabel, { color: theme.textMuted }]}>Screened</Text>
                    <Text style={[styles.kpiVal, { color: theme.textPrimary }]}>{turn.screenedCount}</Text>
                  </View>
                  <View style={[styles.kpiBox, { borderColor: theme.borderActive }]}>
                    <Text style={[styles.kpiLabel, { color: theme.emeraldBright }]}>Safe</Text>
                    <Text style={[styles.kpiVal, { color: theme.emeraldBright }]}>{turn.safeCount ?? 0}</Text>
                  </View>
                  <View style={[styles.kpiBox, { borderColor: theme.dangerAccent }]}>
                    <Text style={[styles.kpiLabel, { color: theme.dangerAccent }]}>Blocked</Text>
                    <Text style={[styles.kpiVal, { color: theme.dangerAccent }]}>{turn.blockedCount ?? 0}</Text>
                  </View>
                  <View style={[styles.kpiBox, { borderColor: theme.cautionAccent }]}>
                    <Text style={[styles.kpiLabel, { color: theme.cautionAccent }]}>Review</Text>
                    <Text style={[styles.kpiVal, { color: theme.cautionAccent }]}>{turn.reviewCount ?? 0}</Text>
                  </View>
                </View>
              )}

              {turn.plan && turn.plan.length > 0 && (
                <View style={styles.planBox}>
                  {turn.plan.map((step, i) => (
                    <Text key={i} style={[styles.planLine, { color: theme.textSecondary }]}>
                      ✓ {step}
                    </Text>
                  ))}
                </View>
              )}

              {turn.products && turn.products.length > 0 && (
                <View style={styles.results}>
                  {turn.products.map((prod) => (
                    <Pressable
                      key={prod.id}
                      onPress={() => setActiveProduct(prod)}
                      style={[styles.resultCard, { borderColor: theme.borderActive, backgroundColor: theme.bgForest }]}
                    >
                      <Text style={[styles.prodName, { color: theme.textPrimary }]}>{prod.name}</Text>
                      <Text style={[styles.prodSub, { color: theme.textSecondary }]}>
                        {prod.brand} · {prod.safetyState.replace(/_/g, ' ')}
                      </Text>
                      {prod.safetyReasons[0] && (
                        <Text style={[styles.reasonLine, { color: theme.textMuted }]} numberOfLines={2}>
                          {prod.safetyReasons[0]}
                        </Text>
                      )}
                      {prod.safetyState === 'no_conflict_detected' && (
                        <View style={styles.buyLinks}>
                          {[
                            ['Blinkit', `https://blinkit.com/s/?q=${encodeURIComponent(prod.name)}`],
                            ['Zepto', `https://www.zeptonow.com/search?q=${encodeURIComponent(prod.name)}`],
                            ['Amazon', `https://www.amazon.in/s?k=${encodeURIComponent(prod.name)}`],
                          ].map(([store, url]) => (
                            <Pressable
                              key={store}
                              onPress={() => Linking.openURL(url)}
                              style={[styles.storePill, { borderColor: theme.borderActive }]}
                            >
                              <Text style={[styles.storeText, { color: theme.softMint }]}>{store}</Text>
                            </Pressable>
                          ))}
                        </View>
                      )}
                    </Pressable>
                  ))}
                </View>
              )}
            </GlassCard>
          ))}
          {loading && <ActivityIndicator size="small" color={theme.emeraldBright} />}
        </ScrollView>
        )}

        {activeMode === 'agent' && (
        <View style={[styles.composer, { borderTopColor: theme.borderSubtle, backgroundColor: theme.bgSurfaceDark }]}>
          <TextInput
            value={prompt}
            onChangeText={setPrompt}
            placeholder="Run Guardian Agent goal (e.g. Swaminarayan snacks under ₹200)..."
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { color: theme.textPrimary, backgroundColor: theme.bgForest }]}
          />
          <Pressable
            onPress={() => sendQuery()}
            style={[styles.sendBtn, { backgroundColor: theme.emeraldPrimary }]}
          >
            <Send color="#FFFFFF" size={18} />
          </Pressable>
        </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { padding: 16, borderBottomWidth: 1 },
  modeRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  modePill: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 6 },
  title: { fontSize: 21, fontWeight: '800' },
  sub: { fontSize: 12, fontWeight: '700', marginTop: 2 },
  chatList: { padding: 16, gap: 12 },
  ruleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  rulePill: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 5 },
  ruleText: { fontSize: 11.5, fontWeight: '700' },
  chips: { gap: 8, marginBottom: 4 },
  chip: { padding: 10, borderRadius: 12, borderWidth: 1 },
  chipText: { fontSize: 12.5, fontWeight: '600' },
  turnTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  roleLabel: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.6 },
  turnText: { fontSize: 13.5, lineHeight: 19 },
  kpiGrid: { flexDirection: 'row', gap: 6, marginTop: 10 },
  kpiBox: { flex: 1, borderWidth: 1, borderRadius: 10, padding: 7, alignItems: 'center' },
  kpiLabel: { fontSize: 10, fontWeight: '700' },
  kpiVal: { fontSize: 16, fontWeight: '800', marginTop: 1 },
  planBox: { marginTop: 10, gap: 4 },
  planLine: { fontSize: 11.5 },
  results: { marginTop: 10, gap: 8 },
  resultCard: { borderRadius: 12, borderWidth: 1, padding: 10, gap: 4 },
  prodName: { fontSize: 13.5, fontWeight: '700' },
  prodSub: { fontSize: 12 },
  reasonLine: { fontSize: 11.5 },
  buyLinks: { flexDirection: 'row', gap: 6, marginTop: 4 },
  storePill: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  storeText: { fontSize: 11, fontWeight: '700' },
  composer: { flexDirection: 'row', padding: 12, gap: 8, borderTopWidth: 1, alignItems: 'center' },
  input: { flex: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 11, fontSize: 14 },
  sendBtn: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
