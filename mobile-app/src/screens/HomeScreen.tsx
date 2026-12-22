import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Camera, Sparkles, ShieldAlert, TrendingUp } from 'lucide-react-native';
import { useMobileStore } from '../lib/store';
import { ShieldMark } from '../components/ShieldMark';
import { GlassCard } from '../components/GlassCard';
import { DEMO_SAMPLE_PRODUCTS } from '../lib/contracts';

export function HomeScreen({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const {
    theme,
    userEmail,
    fullName,
    credits,
    planName,
    demoMode,
    setDemoMode,
    scanHistory,
    familyMembers,
    savedProducts,
    nutritionLogs,
    cacheAgeLabel,
    setActiveProduct,
    openAuthModal,
  } = useMobileStore();

  const flaggedScans = scanHistory.filter((p) => p.safetyState === 'conflict_detected');
  const todayStr = new Date().toISOString().slice(0, 10);
  const consumedToday = nutritionLogs.filter((l) => l.loggedAt.startsWith(todayStr));
  const consumedCaloriesToday = consumedToday.reduce(
    (sum, item) => sum + (item.calories ?? 0),
    0
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bgForest }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Top Greeting & Account Pill */}
        <View style={styles.topRow}>
          <View style={styles.brandRow}>
            <ShieldMark size={30} />
            <View>
              <Text style={[styles.brandName, { color: theme.textPrimary }]}>
                SCAN<Text style={{ color: theme.emeraldBright }}>SAFE</Text> 2.1
              </Text>
              <Text style={[styles.brandSub, { color: theme.emeraldBright }]}>
                {fullName ? `Hi, ${fullName}` : userEmail ? userEmail : 'Guardian Intelligence'}
              </Text>
            </View>
          </View>
          <Pressable
            onPress={() => (userEmail ? onNavigate('Vault') : openAuthModal('welcome'))}
            style={[styles.planPill, { backgroundColor: theme.cardElevated, borderColor: theme.borderActive }]}
          >
            <Text style={[styles.planText, { color: theme.softMint }]}>
              {credits !== null ? `${credits} Credits · ${planName}` : userEmail ? planName : 'Sign In'}
            </Text>
          </Pressable>
        </View>

        {/* Primary Emerald Scan Action Card */}
        <Pressable
          onPress={() => onNavigate('Scan')}
          style={[styles.heroCard, { backgroundColor: theme.emeraldPrimary }]}
        >
          <View style={styles.heroIconWrap}>
            <Camera color="#FFFFFF" size={26} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroTitle}>Scan Product Label or Barcode</Text>
            <Text style={styles.heroSub}>
              OCR extraction, deterministic allergen audit & normalized macros
            </Text>
          </View>
        </Pressable>

        {/* Explicit Demo Mode Switch (no hidden sample defaults) */}
        <GlassCard>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                Interactive Demo Mode
              </Text>
              <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
                Preview labeled sample products without spending credits
              </Text>
            </View>
            <Switch
              value={demoMode}
              onValueChange={setDemoMode}
              trackColor={{ false: theme.cardElevated, true: theme.emeraldPrimary }}
              thumbColor="#FFFFFF"
            />
          </View>
          {demoMode && (
            <View style={styles.demoChips}>
              {DEMO_SAMPLE_PRODUCTS.map((sample) => (
                <Pressable
                  key={sample.id}
                  onPress={() => setActiveProduct(sample)}
                  style={[styles.demoBtn, { borderColor: theme.borderActive, backgroundColor: theme.cardElevated }]}
                >
                  <Text style={[styles.demoBtnText, { color: theme.softMint }]} numberOfLines={1}>
                    Inspect: {sample.name}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
        </GlassCard>

        {/* Family, Vault & Consumed Today Summary */}
        <View style={styles.statGrid}>
          <Pressable style={{ flex: 1 }} onPress={() => onNavigate('Vault')}>
            <GlassCard style={styles.statCard}>
              <ShieldAlert color={flaggedScans.length > 0 ? theme.dangerAccent : theme.emeraldBright} size={20} />
              <Text style={[styles.statNum, { color: theme.textPrimary }]}>{familyMembers.length}</Text>
              <Text style={[styles.statLabel, { color: theme.textSecondary }]}>Family Profiles</Text>
            </GlassCard>
          </Pressable>
          <Pressable style={{ flex: 1 }} onPress={() => onNavigate('Vault')}>
            <GlassCard style={styles.statCard}>
              <TrendingUp color={theme.emeraldBright} size={20} />
              <Text style={[styles.statNum, { color: theme.textPrimary }]}>
                {consumedToday.length > 0 ? `${Math.round(consumedCaloriesToday)} kcal` : savedProducts.length}
              </Text>
              <Text style={[styles.statLabel, { color: theme.textSecondary }]}>
                {consumedToday.length > 0 ? `Consumed (${consumedToday.length})` : 'Saved Products'}
              </Text>
            </GlassCard>
          </Pressable>
        </View>

        {/* Guardian Suggestion Shortcut */}
        <Pressable onPress={() => onNavigate('Guardian AI')}>
          <GlassCard>
            <View style={styles.guardianRow}>
              <Sparkles color={theme.emeraldBright} size={22} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                  Ask Guardian AI Assistant
                </Text>
                <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
                  “Find Swaminarayan-friendly snacks under ₹200” or compare products
                </Text>
              </View>
            </View>
          </GlassCard>
        </Pressable>

        {/* Recent Scans (Strict empty state when new account) */}
        <GlassCard>
          <Text style={[styles.sectionHead, { color: theme.softMint }]}>Recent Scans</Text>
          {cacheAgeLabel && (
            <Text style={[styles.cacheNote, { color: theme.textMuted }]}>
              Offline cache active · {cacheAgeLabel}
            </Text>
          )}
          {scanHistory.length === 0 ? (
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              No scanned products yet. Tap “Scan Product Label or Barcode” above or enable Demo Mode to explore.
            </Text>
          ) : (
            scanHistory.slice(0, 6).map((item) => (
              <Pressable
                key={item.id}
                onPress={() => setActiveProduct(item)}
                style={[styles.recentItem, { borderBottomColor: theme.borderSubtle }]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.recentName, { color: theme.textPrimary }]} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={[styles.recentSub, { color: theme.textSecondary }]}>
                    {item.brand} · {item.safetyState.replace(/_/g, ' ')}
                  </Text>
                </View>
                <Text style={[styles.scoreTag, { color: theme.emeraldBright }]}>
                  {item.score === null ? 'N/A' : `${item.score}/100`}
                </Text>
              </Pressable>
            ))
          )}
        </GlassCard>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 14, paddingBottom: 30 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandName: { fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
  brandSub: { fontSize: 11.5, fontWeight: '700' },
  planPill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  planText: { fontSize: 12, fontWeight: '700' },
  heroCard: {
    borderRadius: 22,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  heroIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  heroSub: { color: '#D1FAE5', fontSize: 12.5, marginTop: 3 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  cardSub: { fontSize: 12.5, marginTop: 2, lineHeight: 17 },
  demoChips: { marginTop: 12, gap: 8 },
  demoBtn: { padding: 10, borderRadius: 12, borderWidth: 1 },
  demoBtnText: { fontSize: 13, fontWeight: '600' },
  statGrid: { flexDirection: 'row', gap: 12 },
  statCard: { flex: 1, gap: 6 },
  statNum: { fontSize: 24, fontWeight: '800' },
  statLabel: { fontSize: 12, fontWeight: '600' },
  guardianRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sectionHead: { fontSize: 14, fontWeight: '800', marginBottom: 4 },
  cacheNote: { fontSize: 11.5, marginBottom: 8 },
  emptyText: { fontSize: 13, lineHeight: 19, paddingVertical: 8 },
  recentItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  recentName: { fontSize: 14, fontWeight: '700' },
  recentSub: { fontSize: 12, marginTop: 2 },
  scoreTag: { fontSize: 14, fontWeight: '800', marginLeft: 10 },
});
