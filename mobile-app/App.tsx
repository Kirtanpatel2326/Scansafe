import React, { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Camera,
  GitCompareArrows,
  Home,
  ShieldCheck,
  Sparkles,
} from 'lucide-react-native';
import { MobileStoreProvider, useMobileStore } from './src/lib/store';
import { HomeScreen } from './src/screens/HomeScreen';
import { ScanScreen } from './src/screens/ScanScreen';
import { GuardianScreen } from './src/screens/GuardianScreen';
import { CompareScreen } from './src/screens/CompareScreen';
import { VaultScreen } from './src/screens/VaultScreen';
import { ProductDetailSheet } from './src/components/ProductDetailSheet';
import { AuthModal } from './src/components/AuthModal';

type PrimaryTab = 'Home' | 'Scan' | 'Guardian AI' | 'Compare' | 'Vault';

const TAB_ITEMS: { key: PrimaryTab; label: string; Icon: typeof Home }[] = [
  { key: 'Home', label: 'Home', Icon: Home },
  { key: 'Scan', label: 'Scan', Icon: Camera },
  { key: 'Guardian AI', label: 'Guardian', Icon: Sparkles },
  { key: 'Compare', label: 'Compare', Icon: GitCompareArrows },
  { key: 'Vault', label: 'Vault', Icon: ShieldCheck },
];

function ScanSafeShell() {
  const { theme, themeMode, activeProduct, setActiveProduct } = useMobileStore();
  const [activeTab, setActiveTab] = useState<PrimaryTab>('Home');

  const navigate = (tab: string) => {
    if (
      tab === 'Home' ||
      tab === 'Scan' ||
      tab === 'Guardian AI' ||
      tab === 'Compare' ||
      tab === 'Vault'
    ) {
      setActiveTab(tab);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.bgForest }]}>
      <StatusBar style={themeMode === 'dark' ? 'light' : 'dark'} />
      <View style={styles.screenArea}>
        {activeTab === 'Home' && <HomeScreen onNavigate={navigate} />}
        {activeTab === 'Scan' && <ScanScreen />}
        {activeTab === 'Guardian AI' && <GuardianScreen />}
        {activeTab === 'Compare' && <CompareScreen />}
        {activeTab === 'Vault' && <VaultScreen />}
      </View>

      {/* Bottom Navigation Bar with 5 Primary Destinations */}
      <View
        style={[
          styles.tabBar,
          {
            backgroundColor: theme.bgSurfaceDark,
            borderTopColor: theme.borderSubtle,
          },
        ]}
      >
        {TAB_ITEMS.map(({ key, label, Icon }) => {
          const active = activeTab === key;
          return (
            <Pressable
              key={key}
              onPress={() => setActiveTab(key)}
              style={styles.tabBtn}
            >
              <Icon
                color={active ? theme.emeraldBright : theme.textMuted}
                size={21}
              />
              <Text
                style={[
                  styles.tabLabel,
                  { color: active ? theme.emeraldBright : theme.textMuted },
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <ProductDetailSheet
        product={activeProduct}
        onClose={() => setActiveProduct(null)}
        onNavigateTab={navigate}
      />
      <AuthModal />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <MobileStoreProvider>
        <ScanSafeShell />
      </MobileStoreProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  screenArea: { flex: 1 },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: 8,
    paddingBottom: 22,
    paddingHorizontal: 6,
  },
  tabBtn: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 },
  tabLabel: { fontSize: 11, fontWeight: '700' },
});
