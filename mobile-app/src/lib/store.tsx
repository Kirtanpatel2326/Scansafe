import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useColorScheme } from 'react-native';
import * as Haptics from 'expo-haptics';
import {
  DARK_THEME,
  LIGHT_THEME,
  type ScanSafeTheme,
  type ThemeMode,
} from '../theme/tokens';
import {
  DEMO_SAMPLE_PRODUCTS,
  type MobileFamilyMember,
  type MobileProductRecord,
} from './contracts';
import { offlineCache, formatCacheAgeLabel } from './offline-cache';
import {
  deleteAccountOnServer,
  deleteCloudFamilyMember,
  ensureProfileAndCredits,
  fetchCloudFamilyMembers,
  fetchCloudSavedProducts,
  fetchCloudScanHistory,
  syncSavedProductToServer,
  updateCloudPreferences,
  upsertCloudFamilyMember,
} from './api';
import { mobileSupabase } from './supabase';

export interface GuardianChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  products?: MobileProductRecord[];
  plan?: string[];
  screenedCount?: number;
  safeCount?: number;
  blockedCount?: number;
  reviewCount?: number;
  sourceMode?: string;
  timestamp: string;
}

export interface ShoppingListItem {
  id: string;
  name: string;
  priceInr: number | null;
  checked: boolean;
}

export interface ConsumedMealEntry {
  id: string;
  productName: string;
  brand: string;
  calories: number | null;
  sugarG: number | null;
  proteinG: number | null;
  servings: number;
  loggedAt: string;
}

const DEFAULT_WELCOME_TURN: GuardianChatTurn = {
  id: 'welcome-turn',
  role: 'assistant',
  text: 'Ask Guardian AI for ingredient checks, Swaminarayan/Jain filters, allergen swaps, or product comparisons.',
  timestamp: new Date().toISOString(),
};

interface MobileStoreValue {
  theme: ScanSafeTheme;
  themeMode: ThemeMode;
  toggleTheme: () => void;
  language: 'en' | 'hi' | 'gu';
  setLanguage: (lang: 'en' | 'hi' | 'gu') => void;
  demoMode: boolean;
  setDemoMode: (on: boolean) => void;

  // Identity & Auth Modal Controls
  userId: string | null;
  userEmail: string | null;
  fullName: string | null;
  credits: number | null;
  planName: string;
  isGuest: boolean;
  authModalVisible: boolean;
  openAuthModal: (initialStep?: 'welcome' | 'onboarding') => void;
  closeAuthModal: () => void;
  authInitialStep: 'welcome' | 'onboarding';

  // User Dietary Preferences & Sync State
  userAllergies: string[];
  userDietPrefs: string[];
  updateUserDietaryProfile: (allergies: string[], prefs: string[], fullName?: string) => Promise<void>;
  lastSyncAt: string | null;
  syncing: boolean;
  syncError: string | null;
  syncAllFromCloud: () => Promise<void>;

  // Account-Scoped Personal Data
  savedProducts: MobileProductRecord[];
  scanHistory: MobileProductRecord[];
  familyMembers: MobileFamilyMember[];
  shoppingList: ShoppingListItem[];
  nutritionLogs: ConsumedMealEntry[];
  guardianMessages: GuardianChatTurn[];
  cacheAgeLabel: string | null;
  activeProduct: MobileProductRecord | null;
  setActiveProduct: (p: MobileProductRecord | null) => void;

  // Actions
  saveProduct: (p: MobileProductRecord) => Promise<{ ok: boolean; error?: string }>;
  removeSavedProduct: (id: string) => Promise<{ ok: boolean; error?: string }>;
  recordScanResult: (p: MobileProductRecord, remainingCredits?: number) => void;
  logConsumedFood: (p: MobileProductRecord, servings?: number) => void;
  addFamilyMember: (m: Omit<MobileFamilyMember, 'id'>) => Promise<void>;
  removeFamilyMember: (id: string) => Promise<void>;
  addGuardianTurn: (turn: GuardianChatTurn) => void;
  addShoppingItem: (name: string, priceInr?: number | null) => void;
  toggleShoppingItem: (id: string) => void;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<{ ok: boolean; error?: string }>;
}

const MobileStoreContext = createContext<MobileStoreValue | null>(null);

export function MobileStoreProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [themeMode, setThemeMode] = useState<ThemeMode>(
    systemScheme === 'light' ? 'light' : 'dark'
  );
  const [language, setLanguageState] = useState<'en' | 'hi' | 'gu'>('en');
  const [demoMode, setDemoModeState] = useState(false);

  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [fullName, setFullName] = useState<string | null>(null);
  const [credits, setCredits] = useState<number | null>(null);
  const [planName, setPlanName] = useState('Guest Session');
  const [authModalVisible, setAuthModalVisible] = useState(false);
  const [authInitialStep, setAuthInitialStep] = useState<'welcome' | 'onboarding'>('welcome');

  const [userAllergies, setUserAllergies] = useState<string[]>([]);
  const [userDietPrefs, setUserDietPrefs] = useState<string[]>([]);
  const [savedProducts, setSavedProducts] = useState<MobileProductRecord[]>([]);
  const [scanHistory, setScanHistory] = useState<MobileProductRecord[]>([]);
  const [familyMembers, setFamilyMembers] = useState<MobileFamilyMember[]>([]);
  const [shoppingList, setShoppingList] = useState<ShoppingListItem[]>([]);
  const [nutritionLogs, setNutritionLogs] = useState<ConsumedMealEntry[]>([]);
  const [guardianMessages, setGuardianMessages] = useState<GuardianChatTurn[]>([DEFAULT_WELCOME_TURN]);
  const [cacheAgeLabel, setCacheAgeLabel] = useState<string | null>(null);
  const [activeProduct, setActiveProduct] = useState<MobileProductRecord | null>(null);

  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);

  // Strict session epoch + abort controller prevents stale requests from User A mutating User B
  const sessionEpochRef = useRef(0);
  const activeAbortRef = useRef<AbortController | null>(null);
  const activeScope = userId ? `user_${userId}` : 'guest';

  const resetInMemoryUserState = useCallback(() => {
    setSavedProducts([]);
    setScanHistory([]);
    setFamilyMembers([]);
    setShoppingList([]);
    setNutritionLogs([]);
    setUserAllergies([]);
    setUserDietPrefs([]);
    setGuardianMessages([DEFAULT_WELCOME_TURN]);
    setActiveProduct(null);
    setCacheAgeLabel(null);
    setSyncError(null);
    setDemoModeState(false);
  }, []);

  const loadScopedOfflineData = useCallback(async (scope: string, epoch: number) => {
    const [savedEnv, histEnv, famEnv, shopEnv, prefEnv, metaEnv] = await Promise.all([
      offlineCache.loadSavedProducts(scope),
      offlineCache.loadScanHistory(scope),
      offlineCache.loadFamilyMembers(scope),
      offlineCache.loadShoppingList(scope),
      offlineCache.loadPreferences(scope),
      offlineCache.loadProfileMeta(scope),
    ]);

    if (sessionEpochRef.current !== epoch) return;

    setSavedProducts(savedEnv?.data ?? []);
    setCacheAgeLabel(savedEnv ? formatCacheAgeLabel(savedEnv.updatedAt) : null);
    setScanHistory(histEnv?.data ?? []);
    setFamilyMembers(famEnv?.data ?? []);
    setShoppingList(shopEnv?.data ?? []);
    if (prefEnv?.data) {
      setUserAllergies(prefEnv.data.allergies ?? []);
      setUserDietPrefs(prefEnv.data.conditions ?? []);
      setLanguageState(prefEnv.data.language ?? 'en');
    }
    if (metaEnv?.data && scope !== 'guest') {
      setFullName(metaEnv.data.fullName);
      setPlanName(metaEnv.data.plan);
      setCredits(metaEnv.data.credits);
    }
  }, []);

  const syncAllFromCloud = useCallback(async () => {
    if (!userId) return;
    const epoch = sessionEpochRef.current;
    const scope = `user_${userId}`;

    activeAbortRef.current?.abort();
    const ctrl = new AbortController();
    activeAbortRef.current = ctrl;

    setSyncing(true);
    setSyncError(null);

    try {
      const [profileRes, cloudSaved, cloudHist, cloudFamily] = await Promise.all([
        ensureProfileAndCredits(ctrl.signal),
        fetchCloudSavedProducts(ctrl.signal),
        fetchCloudScanHistory(ctrl.signal),
        fetchCloudFamilyMembers(ctrl.signal),
      ]);

      if (sessionEpochRef.current !== epoch || ctrl.signal.aborted) return;

      if (profileRes.ok && profileRes.profile) {
        const p = profileRes.profile;
        setFullName(p.full_name || p.email?.split('@')[0] || 'Member');
        const resolvedPlan = (p.plan_type || p.plan || 'free').toUpperCase();
        setPlanName(resolvedPlan);
        setCredits(p.scan_credits ?? 0);
        const dp = p.dietary_profile;
        if (dp) {
          setUserAllergies(Array.isArray(dp.allergies) ? dp.allergies : []);
          setUserDietPrefs(Array.isArray(dp.conditions) ? dp.conditions : []);
          if (dp.preferred_language) setLanguageState(dp.preferred_language);
          await offlineCache.savePreferences(scope, {
            allergies: dp.allergies || [],
            conditions: dp.conditions || [],
            language: dp.preferred_language || 'en',
          });
        }
        await offlineCache.saveProfileMeta(scope, {
          email: p.email,
          fullName: p.full_name,
          plan: resolvedPlan,
          credits: p.scan_credits,
        });
      }

      if (cloudSaved !== null) {
        setSavedProducts(cloudSaved);
        await offlineCache.saveSavedProducts(scope, cloudSaved);
      }
      if (cloudHist !== null) {
        setScanHistory(cloudHist);
        await offlineCache.saveScanHistory(scope, cloudHist);
      }
      if (cloudFamily !== null) {
        setFamilyMembers(cloudFamily);
        await offlineCache.saveFamilyMembers(scope, cloudFamily);
      }

      setLastSyncAt(new Date().toISOString());
    } catch (err) {
      if (sessionEpochRef.current === epoch && !ctrl.signal.aborted) {
        setSyncError(err instanceof Error ? err.message : 'Cloud sync interrupted — offline data active.');
      }
    } finally {
      if (sessionEpochRef.current === epoch) setSyncing(false);
    }
  }, [userId]);

  useEffect(() => {
    const epoch = ++sessionEpochRef.current;

    const initSession = async () => {
      if (!mobileSupabase) {
        await loadScopedOfflineData('guest', epoch);
        return;
      }
      const { data } = await mobileSupabase.auth.getSession();
      if (sessionEpochRef.current !== epoch) return;

      const u = data.session?.user;
      if (u) {
        setUserId(u.id);
        setUserEmail(u.email ?? null);
        setFullName(u.user_metadata?.full_name || u.email?.split('@')[0] || 'Member');
        setPlanName('SYNCING...');
        await loadScopedOfflineData(`user_${u.id}`, epoch);
      } else {
        setUserId(null);
        setUserEmail(null);
        setFullName(null);
        setCredits(null);
        setPlanName('Guest Session');
        await loadScopedOfflineData('guest', epoch);
      }
    };

    initSession();

    if (!mobileSupabase) return;
    const { data: sub } = mobileSupabase.auth.onAuthStateChange(async (event, session) => {
      const nextEpoch = ++sessionEpochRef.current;
      activeAbortRef.current?.abort();

      if (session?.user) {
        resetInMemoryUserState();
        setUserId(session.user.id);
        setUserEmail(session.user.email ?? null);
        setFullName(session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || 'Member');
        await loadScopedOfflineData(`user_${session.user.id}`, nextEpoch);
      } else if (event === 'SIGNED_OUT' || !session) {
        resetInMemoryUserState();
        setUserId(null);
        setUserEmail(null);
        setFullName(null);
        setCredits(null);
        setPlanName('Guest Session');
        await loadScopedOfflineData('guest', nextEpoch);
      }
    });

    return () => {
      activeAbortRef.current?.abort();
      sub.subscription.unsubscribe();
    };
  }, [loadScopedOfflineData, resetInMemoryUserState]);

  useEffect(() => {
    if (userId) {
      syncAllFromCloud();
    }
  }, [userId, syncAllFromCloud]);

  const toggleTheme = () => {
    Haptics.selectionAsync().catch(() => {});
    setThemeMode((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const setLanguage = (lang: 'en' | 'hi' | 'gu') => {
    setLanguageState(lang);
    offlineCache.savePreferences(activeScope, {
      allergies: userAllergies,
      conditions: userDietPrefs,
      language: lang,
    }).catch(() => {});
    if (userId) {
      updateCloudPreferences({ preferred_language: lang }).catch(() => {});
    }
  };

  const updateUserDietaryProfile = async (
    allergies: string[],
    prefs: string[],
    nextName?: string
  ) => {
    setUserAllergies(allergies);
    setUserDietPrefs(prefs);
    if (nextName !== undefined) setFullName(nextName);
    await offlineCache.savePreferences(activeScope, {
      allergies,
      conditions: prefs,
      language,
    });
    if (userId) {
      await updateCloudPreferences({
        ...(nextName !== undefined ? { full_name: nextName } : {}),
        allergies,
        conditions: prefs,
      });
    }
  };

  const setDemoMode = (on: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setDemoModeState(on);
    if (on) {
      setScanHistory((prev) => (prev.length === 0 ? DEMO_SAMPLE_PRODUCTS : prev));
    } else {
      setScanHistory((prev) => prev.filter((item) => !item.isDemo));
      setSavedProducts((prev) => prev.filter((item) => !item.isDemo));
    }
  };

  const saveProduct = async (product: MobileProductRecord) => {
    const duplicate = savedProducts.some(
      (item) =>
        item.id === product.id ||
        (product.barcode && item.barcode === product.barcode && item.barcode !== '')
    );
    if (duplicate) return { ok: true };

    if (userId) {
      const sync = await syncSavedProductToServer(product, 'save');
      if (!sync.ok) {
        return sync;
      }
      const persisted = sync.savedRecordId
        ? { ...product, savedRecordId: sync.savedRecordId }
        : product;
      const next = [persisted, ...savedProducts];
      setSavedProducts(next);
      await offlineCache.saveSavedProducts(activeScope, next);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      return { ok: true };
    }

    const next = [product, ...savedProducts];
    setSavedProducts(next);
    await offlineCache.saveSavedProducts(activeScope, next);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    return { ok: true };
  };

  const removeSavedProduct = async (id: string) => {
    const target = savedProducts.find((item) => item.id === id);
    if (!target) return { ok: false, error: 'Product not found in Vault.' };

    const previous = savedProducts;
    const next = savedProducts.filter((item) => item.id !== id);
    setSavedProducts(next);
    await offlineCache.saveSavedProducts(activeScope, next);

    if (userId) {
      const sync = await syncSavedProductToServer(target, 'delete');
      if (!sync.ok) {
        setSavedProducts(previous);
        await offlineCache.saveSavedProducts(activeScope, previous);
        return sync;
      }
    }
    return { ok: true };
  };

  const recordScanResult = (product: MobileProductRecord, remainingCredits?: number) => {
    const next = [
      product,
      ...scanHistory.filter((item) => item.id !== product.id),
    ].slice(0, 50);
    setScanHistory(next);
    setActiveProduct(product);
    if (typeof remainingCredits === 'number') setCredits(remainingCredits);
    offlineCache.saveScanHistory(activeScope, next).catch(() => {});
  };

  const logConsumedFood = (product: MobileProductRecord, servings = 1) => {
    const cals = product.nutrition.perServing.calories;
    const sugar = product.nutrition.perServing.sugar_g;
    const protein = product.nutrition.perServing.protein_g;
    const entry: ConsumedMealEntry = {
      id: `log_${Date.now()}`,
      productName: product.name,
      brand: product.brand,
      calories: cals !== null ? Number((cals * servings).toFixed(1)) : null,
      sugarG: sugar !== null ? Number((sugar * servings).toFixed(1)) : null,
      proteinG: protein !== null ? Number((protein * servings).toFixed(1)) : null,
      servings,
      loggedAt: new Date().toISOString(),
    };
    setNutritionLogs((prev) => [entry, ...prev]);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  };

  const addFamilyMember = async (member: Omit<MobileFamilyMember, 'id'>) => {
    const localMember: MobileFamilyMember = { ...member, id: `fam_${Date.now()}` };
    if (userId) {
      const cloudRes = await upsertCloudFamilyMember(localMember);
      const finalMember = cloudRes.ok && cloudRes.member ? cloudRes.member : localMember;
      const next = [...familyMembers, finalMember];
      setFamilyMembers(next);
      await offlineCache.saveFamilyMembers(activeScope, next);
      return;
    }
    const next = [...familyMembers, localMember];
    setFamilyMembers(next);
    await offlineCache.saveFamilyMembers(activeScope, next);
  };

  const removeFamilyMember = async (id: string) => {
    const previous = familyMembers;
    const next = familyMembers.filter((m) => m.id !== id);
    setFamilyMembers(next);
    await offlineCache.saveFamilyMembers(activeScope, next);
    if (userId) {
      const res = await deleteCloudFamilyMember(id);
      if (!res.ok) {
        setFamilyMembers(previous);
        await offlineCache.saveFamilyMembers(activeScope, previous);
      }
    }
  };

  const addGuardianTurn = (turn: GuardianChatTurn) => {
    setGuardianMessages((prev) => [...prev, turn]);
  };

  const addShoppingItem = (name: string, priceInr: number | null = null) => {
    if (!name.trim()) return;
    const next = [
      { id: `shop_${Date.now()}`, name: name.trim(), priceInr, checked: false },
      ...shoppingList,
    ];
    setShoppingList(next);
    offlineCache.saveShoppingList(activeScope, next).catch(() => {});
  };

  const toggleShoppingItem = (id: string) => {
    const next = shoppingList.map((item) =>
      item.id === id ? { ...item, checked: !item.checked } : item
    );
    setShoppingList(next);
    offlineCache.saveShoppingList(activeScope, next).catch(() => {});
  };

  const signOut = async () => {
    const prevScope = activeScope;
    sessionEpochRef.current += 1;
    activeAbortRef.current?.abort();
    resetInMemoryUserState();
    setUserId(null);
    setUserEmail(null);
    setFullName(null);
    setCredits(null);
    setPlanName('Guest Session');
    await offlineCache.clearAccountScope(prevScope);
    if (mobileSupabase) {
      await mobileSupabase.auth.signOut().catch(() => {});
    }
    await loadScopedOfflineData('guest', sessionEpochRef.current);
  };

  const deleteAccount = async () => {
    const res = await deleteAccountOnServer();
    if (!res.ok) return res;
    await signOut();
    return { ok: true };
  };

  return (
    <MobileStoreContext.Provider
      value={{
        theme: themeMode === 'dark' ? DARK_THEME : LIGHT_THEME,
        themeMode,
        toggleTheme,
        language,
        setLanguage,
        demoMode,
        setDemoMode,
        userId,
        userEmail,
        fullName,
        credits,
        planName,
        isGuest: !userId,
        authModalVisible,
        openAuthModal: (step = 'welcome') => {
          setAuthInitialStep(step);
          setAuthModalVisible(true);
        },
        closeAuthModal: () => setAuthModalVisible(false),
        authInitialStep,
        userAllergies,
        userDietPrefs,
        updateUserDietaryProfile,
        lastSyncAt,
        syncing,
        syncError,
        syncAllFromCloud,
        savedProducts,
        scanHistory,
        familyMembers,
        shoppingList,
        nutritionLogs,
        guardianMessages,
        cacheAgeLabel,
        activeProduct,
        setActiveProduct,
        saveProduct,
        removeSavedProduct,
        recordScanResult,
        logConsumedFood,
        addFamilyMember,
        removeFamilyMember,
        addGuardianTurn,
        addShoppingItem,
        toggleShoppingItem,
        signOut,
        deleteAccount,
      }}
    >
      {children}
    </MobileStoreContext.Provider>
  );
}

export function useMobileStore(): MobileStoreValue {
  const ctx = useContext(MobileStoreContext);
  if (!ctx) throw new Error('useMobileStore must be used inside MobileStoreProvider');
  return ctx;
}
