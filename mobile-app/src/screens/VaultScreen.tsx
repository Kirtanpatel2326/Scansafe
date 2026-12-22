import React, { useState } from 'react';
import {
  Linking,
  Alert,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as LocalAuthentication from 'expo-local-authentication';
import { Download, Lock, Moon, RefreshCw, Sun, Trash2, UserPlus } from 'lucide-react-native';
import { useMobileStore } from '../lib/store';
import { GlassCard } from '../components/GlassCard';
import {
  INDIA_PLANS,
  MOBILE_LANGUAGES,
  SUPPORTED_ALLERGIES,
  SUPPORTED_DIET_PREFS,
} from '../lib/contracts';
import type { Constraint } from '@shared/guardian-agent/orchestrator/types';

export function VaultScreen() {
  const {
    theme,
    themeMode,
    toggleTheme,
    language,
    setLanguage,
    userEmail,
    fullName,
    credits,
    planName,
    savedProducts,
    removeSavedProduct,
    familyMembers,
    addFamilyMember,
    removeFamilyMember,
    shoppingList,
    addShoppingItem,
    toggleShoppingItem,
    nutritionLogs,
    setActiveProduct,
    signOut,
    deleteAccount,
    openAuthModal,
    syncAllFromCloud,
    syncing,
    lastSyncAt,
  } = useMobileStore();

  const [newMemberName, setNewMemberName] = useState('');
  const [selectedAllergies, setSelectedAllergies] = useState<Constraint[]>([]);
  const [selectedDiets, setSelectedDiets] = useState<string[]>([]);
  const [strictRootVeg, setStrictRootVeg] = useState(false);
  const [strictHing, setStrictHing] = useState(false);
  const [shoppingName, setShoppingName] = useState('');
  const [biometricUnlocked, setBiometricUnlocked] = useState(true);

  const toggleAllergy = (id: Constraint) => {
    setSelectedAllergies((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleDiet = (label: string) => {
    setSelectedDiets((prev) =>
      prev.includes(label) ? prev.filter((x) => x !== label) : [...prev, label]
    );
  };

  const handleAddFamily = () => {
    if (!newMemberName.trim()) return;
    addFamilyMember({
      name: newMemberName.trim(),
      relation: 'Household',
      allergies: selectedAllergies,
      dietaryPreferences: selectedDiets,
      customAvoid: [],
      religiousRules: {
        excludeRootVeg: strictRootVeg,
        excludeAsafoetida: strictHing,
      },
    });
    setNewMemberName('');
    setSelectedAllergies([]);
    setSelectedDiets([]);
    setStrictRootVeg(false);
    setStrictHing(false);
  };

  const testBiometricLock = async () => {
    const enrolled = await LocalAuthentication.isEnrolledAsync();
    if (!enrolled) {
      Alert.alert('Biometric unavailable', 'Set up Face ID or Fingerprint in device settings.');
      return;
    }
    const res = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Verify identity to unlock ScanSafe Vault',
    });
    setBiometricUnlocked(res.success);
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete ScanSafe Account?',
      'This removes your profile, family profiles, saved items, and history permanently.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Permanently',
          style: 'destructive',
          onPress: async () => {
            const res = await deleteAccount();
            if (!res.ok) Alert.alert('Deletion Failed', res.error || 'Try again after re-signing in.');
          },
        },
      ]
    );
  };

  const monthlyPlans = Object.values(INDIA_PLANS).filter(
    (p) => p.billingCycle === 'monthly'
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bgForest }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={syncing} onRefresh={syncAllFromCloud} tintColor={theme.emeraldBright} />
        }
      >
        <View style={styles.rowBetween}>
          <Text style={[styles.title, { color: theme.textPrimary }]}>Vault & Profiles</Text>
          <View style={styles.rowGap}>
            {userEmail && (
              <Pressable
                onPress={syncAllFromCloud}
                style={[styles.iconPill, { borderColor: theme.borderActive, backgroundColor: theme.cardElevated }]}
              >
                <RefreshCw color={theme.emeraldBright} size={16} />
              </Pressable>
            )}
            <Pressable
              onPress={testBiometricLock}
              style={[styles.iconPill, { borderColor: theme.borderActive, backgroundColor: theme.cardElevated }]}
            >
              <Lock color={biometricUnlocked ? theme.emeraldBright : theme.cautionAccent} size={16} />
            </Pressable>
            <Pressable
              onPress={toggleTheme}
              style={[styles.iconPill, { borderColor: theme.borderActive, backgroundColor: theme.cardElevated }]}
            >
              {themeMode === 'dark' ? (
                <Sun color={theme.softMint} size={16} />
              ) : (
                <Moon color={theme.emeraldPrimary} size={16} />
              )}
            </Pressable>
          </View>
        </View>

        {/* Account Identity & Auth Entry */}
        <GlassCard>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>
                {userEmail ? fullName || userEmail : 'Guest Session (Local Only)'}
              </Text>
              <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                {userEmail
                  ? `${planName} · ${credits ?? 0} Credits · ${lastSyncAt ? 'Synced' : 'Ready'}`
                  : 'Sign in with your ScanSafe website account to sync Vault & Family Shield'}
              </Text>
            </View>
            <Pressable
              onPress={() => openAuthModal(userEmail ? 'onboarding' : 'welcome')}
              style={[styles.addBtn, { backgroundColor: theme.emeraldPrimary }]}
            >
              <Text style={styles.btnText}>{userEmail ? 'Edit Diet' : 'Sign In'}</Text>
            </Pressable>
          </View>
        </GlassCard>

        {/* Saved Products */}
        <GlassCard>
          <Text style={[styles.sectionHead, { color: theme.softMint }]}>
            Saved Products ({savedProducts.length})
          </Text>
          {savedProducts.length === 0 ? (
            <Text style={[styles.empty, { color: theme.textMuted }]}>
              No saved products yet. Save items from any product inspection sheet.
            </Text>
          ) : (
            savedProducts.map((p) => (
              <View key={p.id} style={[styles.listRow, { borderBottomColor: theme.borderSubtle }]}>
                <Pressable style={{ flex: 1 }} onPress={() => setActiveProduct(p)}>
                  <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>{p.name}</Text>
                  <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                    {p.brand} · {p.score === null ? 'Unable to calculate score' : `${p.score}/100`}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => removeSavedProduct(p.id)}
                  accessibilityLabel={`Delete ${p.name}`}
                >
                  <Trash2 color={theme.dangerAccent} size={18} />
                </Pressable>
              </View>
            ))
          )}
        </GlassCard>

        {/* Consumed Food Log */}
        <GlassCard>
          <Text style={[styles.sectionHead, { color: theme.softMint }]}>
            Nutrition Log ({nutritionLogs.length} Logged Meals)
          </Text>
          {nutritionLogs.length === 0 ? (
            <Text style={[styles.empty, { color: theme.textMuted }]}>
              Tap “Log Meal” inside any product inspection sheet to track consumed intake separately from scans.
            </Text>
          ) : (
            nutritionLogs.slice(0, 6).map((entry) => (
              <View key={entry.id} style={[styles.listRow, { borderBottomColor: theme.borderSubtle }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>{entry.productName}</Text>
                  <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                    {entry.servings} serving(s) · {entry.calories ?? 'N/A'} kcal · {entry.sugarG ?? 'N/A'}g sugar
                  </Text>
                </View>
              </View>
            ))
          )}
        </GlassCard>

        {/* Family Shield Builder (Multi-Restriction) */}
        <GlassCard>
          <Text style={[styles.sectionHead, { color: theme.softMint }]}>
            Family Shield ({familyMembers.length})
          </Text>
          {familyMembers.map((m) => (
            <View key={m.id} style={[styles.listRow, { borderBottomColor: theme.borderSubtle }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>{m.name}</Text>
                <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                  {[...m.allergies, ...m.dietaryPreferences].join(', ') || 'General monitoring'}
                </Text>
              </View>
              <Pressable onPress={() => removeFamilyMember(m.id)}>
                <Trash2 color={theme.dangerAccent} size={16} />
              </Pressable>
            </View>
          ))}

          <TextInput
            value={newMemberName}
            onChangeText={setNewMemberName}
            placeholder="Family member name"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { color: theme.textPrimary, borderColor: theme.borderSubtle, backgroundColor: theme.bgForest }]}
          />
          <View style={styles.pillGrid}>
            {SUPPORTED_ALLERGIES.map((a) => {
              const active = selectedAllergies.includes(a.id);
              return (
                <Pressable
                  key={a.id}
                  onPress={() => toggleAllergy(a.id)}
                  style={[
                    styles.tagBtn,
                    {
                      borderColor: active ? theme.dangerAccent : theme.borderSubtle,
                      backgroundColor: active ? theme.dangerBg : theme.bgForest,
                    },
                  ]}
                >
                  <Text style={[styles.tagText, { color: active ? theme.dangerAccent : theme.textSecondary }]}>
                    {a.label}
                  </Text>
                </Pressable>
              );
            })}
            {SUPPORTED_DIET_PREFS.map((diet) => {
              const active = selectedDiets.includes(diet);
              return (
                <Pressable
                  key={diet}
                  onPress={() => toggleDiet(diet)}
                  style={[
                    styles.tagBtn,
                    {
                      borderColor: active ? theme.emeraldBright : theme.borderSubtle,
                      backgroundColor: active ? theme.cardElevated : theme.bgForest,
                    },
                  ]}
                >
                  <Text style={[styles.tagText, { color: active ? theme.softMint : theme.textSecondary }]}>
                    {diet}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.switchRow}>
            <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
              Exclude root vegetables (onion, garlic, potato)
            </Text>
            <Switch value={strictRootVeg} onValueChange={setStrictRootVeg} />
          </View>
          <View style={styles.switchRow}>
            <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
              Exclude asafoetida (hing)
            </Text>
            <Switch value={strictHing} onValueChange={setStrictHing} />
          </View>
          <Pressable
            onPress={handleAddFamily}
            style={[styles.primaryBtn, { backgroundColor: theme.emeraldPrimary }]}
          >
            <UserPlus color="#FFFFFF" size={16} />
            <Text style={styles.btnText}>Add Family Profile</Text>
          </Pressable>
        </GlassCard>

        {/* Shopping List */}
        <GlassCard>
          <Text style={[styles.sectionHead, { color: theme.softMint }]}>
            Shopping Assistant ({shoppingList.length})
          </Text>
          <View style={styles.rowGap}>
            <TextInput
              value={shoppingName}
              onChangeText={setShoppingName}
              placeholder="Add item to shopping list..."
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { flex: 1, marginBottom: 0, color: theme.textPrimary, borderColor: theme.borderSubtle, backgroundColor: theme.bgForest }]}
            />
            <Pressable
              onPress={() => {
                addShoppingItem(shoppingName);
                setShoppingName('');
              }}
              style={[styles.addBtn, { backgroundColor: theme.emeraldPrimary }]}
            >
              <Text style={styles.btnText}>Add</Text>
            </Pressable>
          </View>
          {shoppingList.map((s) => (
            <Pressable
              key={s.id}
              onPress={() => toggleShoppingItem(s.id)}
              style={[styles.listRow, { borderBottomColor: theme.borderSubtle }]}
            >
              <Text
                style={[
                  styles.itemTitle,
                  {
                    color: s.checked ? theme.textMuted : theme.textPrimary,
                    textDecorationLine: s.checked ? 'line-through' : 'none',
                  },
                ]}
              >
                {s.checked ? '✓ ' : '○ '}
                {s.name}
              </Text>
            </Pressable>
          ))}
        </GlassCard>

        {/* Language & Plans (from lib/plans.ts) */}
        <GlassCard>
          <Text style={[styles.sectionHead, { color: theme.softMint }]}>Language & Voice</Text>
          <View style={styles.pillGrid}>
            {MOBILE_LANGUAGES.map((lang) => (
              <Pressable
                key={lang.code}
                onPress={() => setLanguage(lang.code)}
                style={[
                  styles.tagBtn,
                  {
                    borderColor: language === lang.code ? theme.emeraldBright : theme.borderSubtle,
                    backgroundColor: language === lang.code ? theme.emeraldPrimary : theme.bgForest,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.tagText,
                    { color: language === lang.code ? '#FFFFFF' : theme.textSecondary },
                  ]}
                >
                  {lang.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </GlassCard>

        <GlassCard>
          <Text style={[styles.sectionHead, { color: theme.softMint }]}>
            Plans (Shared Server Catalog)
          </Text>
          {monthlyPlans.map((plan) => (
            <View key={plan.id} style={[styles.listRow, { borderBottomColor: theme.borderSubtle }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>{plan.name}</Text>
                <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                  {plan.description}
                </Text>
              </View>
              <Text style={[styles.priceTag, { color: theme.emeraldBright }]}>
                ₹{plan.priceInr}/mo
              </Text>
            </View>
          ))}
          <Text style={[styles.storeNote, { color: theme.textMuted }]}>
            {Platform.OS === 'ios'
              ? 'Digital subscriptions on iOS require App Store In-App Purchase configuration before public release.'
              : 'Digital subscriptions on Android require Google Play Billing / website Razorpay policy compliance.'}
          </Text>
        </GlassCard>

        {/* Privacy, Terms, Data Export & Deletion */}
        <GlassCard>
          <Text style={[styles.sectionHead, { color: theme.softMint }]}>Privacy & Legal</Text>
          <View style={styles.pillGrid}>
            <Pressable
              onPress={() => Linking.openURL('https://scansafe.co.in/privacy')}
              style={[styles.tagBtn, { borderColor: theme.borderActive, backgroundColor: theme.bgForest }]}
            >
              <Text style={[styles.tagText, { color: theme.softMint }]}>Privacy Policy</Text>
            </Pressable>
            <Pressable
              onPress={() => Linking.openURL('https://scansafe.co.in/terms')}
              style={[styles.tagBtn, { borderColor: theme.borderActive, backgroundColor: theme.bgForest }]}
            >
              <Text style={[styles.tagText, { color: theme.softMint }]}>Terms of Service</Text>
            </Pressable>
            <Pressable
              onPress={() => Linking.openURL('https://scansafe.co.in/api/account/export')}
              style={[styles.tagBtn, { borderColor: theme.borderActive, backgroundColor: theme.bgForest }]}
            >
              <Download color={theme.softMint} size={12} />
            </Pressable>
          </View>
          {userEmail && (
            <View style={{ gap: 10, marginTop: 8 }}>
              <Pressable
                onPress={signOut}
                style={[styles.signOutBtn, { borderColor: theme.cautionAccent }]}
              >
                <Text style={[styles.tagText, { color: theme.cautionAccent }]}>
                  Sign Out ({userEmail})
                </Text>
              </Pressable>
              <Pressable
                onPress={handleDeleteAccount}
                style={[styles.signOutBtn, { borderColor: theme.dangerAccent }]}
              >
                <Text style={[styles.tagText, { color: theme.dangerAccent }]}>
                  Delete Account Permanently
                </Text>
              </Pressable>
            </View>
          )}
        </GlassCard>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 14, paddingBottom: 30 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 22, fontWeight: '800' },
  iconPill: { width: 38, height: 38, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  sectionHead: { fontSize: 14, fontWeight: '800', marginBottom: 8 },
  empty: { fontSize: 13 },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  itemTitle: { fontSize: 14, fontWeight: '700' },
  itemSub: { fontSize: 12, marginTop: 2 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    marginTop: 8,
    marginBottom: 10,
  },
  pillGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  tagBtn: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 11, paddingVertical: 6 },
  tagText: { fontSize: 12, fontWeight: '700' },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
  },
  addBtn: { paddingHorizontal: 16, paddingVertical: 11, borderRadius: 12 },
  btnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13.5 },
  priceTag: { fontSize: 14, fontWeight: '800' },
  storeNote: { fontSize: 11.5, marginTop: 10, lineHeight: 16 },
  signOutBtn: { borderWidth: 1, borderRadius: 14, padding: 13, alignItems: 'center' },
});
