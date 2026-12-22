import AsyncStorage from '@react-native-async-storage/async-storage';
import type { MobileFamilyMember, MobileProductRecord } from './contracts';

export interface CachedEnvelope<T> {
  updatedAt: string;
  accountScope: string;
  data: T;
}

export interface QueuedSyncMutation {
  id: string;
  accountScope: string;
  type: 'save_product' | 'delete_product' | 'save_family' | 'delete_family' | 'update_prefs';
  payload: Record<string, unknown>;
  createdAt: string;
}

function keyFor(scope: string, name: string): string {
  const safeScope = scope.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `scansafe21_${safeScope}_${name}`;
}

export function formatCacheAgeLabel(isoTimestamp: string): string {
  const diffMs = Date.now() - new Date(isoTimestamp).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 60_000) return 'Cached moments ago';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `Cached ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Cached ${hrs}h ago`;
  return `Cached ${Math.floor(hrs / 24)}d ago`;
}

async function writeEnvelope<T>(scope: string, name: string, data: T): Promise<string> {
  const updatedAt = new Date().toISOString();
  const env: CachedEnvelope<T> = { updatedAt, accountScope: scope, data };
  await AsyncStorage.setItem(keyFor(scope, name), JSON.stringify(env));
  return updatedAt;
}

async function readEnvelope<T>(scope: string, name: string): Promise<CachedEnvelope<T> | null> {
  const raw = await AsyncStorage.getItem(keyFor(scope, name));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as CachedEnvelope<T>;
    if (parsed.accountScope !== scope) return null;
    return parsed;
  } catch {
    return null;
  }
}

const SCOPED_NAMES = [
  'saved_products',
  'scan_history',
  'family_members',
  'shopping_list',
  'guardian_messages',
  'dietary_prefs',
  'profile_meta',
  'sync_queue',
] as const;

export const offlineCache = {
  saveSavedProducts: (scope: string, items: MobileProductRecord[]) =>
    writeEnvelope(scope, 'saved_products', items),
  loadSavedProducts: (scope: string) =>
    readEnvelope<MobileProductRecord[]>(scope, 'saved_products'),

  saveScanHistory: (scope: string, items: MobileProductRecord[]) =>
    writeEnvelope(scope, 'scan_history', items),
  loadScanHistory: (scope: string) =>
    readEnvelope<MobileProductRecord[]>(scope, 'scan_history'),

  saveFamilyMembers: (scope: string, items: MobileFamilyMember[]) =>
    writeEnvelope(scope, 'family_members', items),
  loadFamilyMembers: (scope: string) =>
    readEnvelope<MobileFamilyMember[]>(scope, 'family_members'),

  saveShoppingList: (
    scope: string,
    items: { id: string; name: string; priceInr: number | null; checked: boolean }[]
  ) => writeEnvelope(scope, 'shopping_list', items),
  loadShoppingList: (scope: string) =>
    readEnvelope<{ id: string; name: string; priceInr: number | null; checked: boolean }[]>(
      scope,
      'shopping_list'
    ),

  savePreferences: (
    scope: string,
    prefs: { allergies: string[]; conditions: string[]; language: 'en' | 'hi' | 'gu' }
  ) => writeEnvelope(scope, 'dietary_prefs', prefs),
  loadPreferences: (scope: string) =>
    readEnvelope<{ allergies: string[]; conditions: string[]; language: 'en' | 'hi' | 'gu' }>(
      scope,
      'dietary_prefs'
    ),

  saveProfileMeta: (
    scope: string,
    meta: { email: string | null; fullName: string | null; plan: string; credits: number | null }
  ) => writeEnvelope(scope, 'profile_meta', meta),
  loadProfileMeta: (scope: string) =>
    readEnvelope<{ email: string | null; fullName: string | null; plan: string; credits: number | null }>(
      scope,
      'profile_meta'
    ),

  enqueueMutation: async (scope: string, item: Omit<QueuedSyncMutation, 'id' | 'accountScope' | 'createdAt'>) => {
    const existing = (await readEnvelope<QueuedSyncMutation[]>(scope, 'sync_queue'))?.data ?? [];
    const next: QueuedSyncMutation[] = [
      ...existing,
      {
        ...item,
        id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        accountScope: scope,
        createdAt: new Date().toISOString(),
      },
    ];
    await writeEnvelope(scope, 'sync_queue', next);
    return next;
  },
  loadQueue: (scope: string) => readEnvelope<QueuedSyncMutation[]>(scope, 'sync_queue'),
  replaceQueue: (scope: string, items: QueuedSyncMutation[]) =>
    writeEnvelope(scope, 'sync_queue', items),

  clearAccountScope: async (scope: string): Promise<void> => {
    await Promise.all(SCOPED_NAMES.map((name) => AsyncStorage.removeItem(keyFor(scope, name))));
  },
};
