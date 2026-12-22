import React from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { useMobileStore } from '../lib/store';

export function GlassCard({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  const { theme } = useMobileStore();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.cardSurface,
          borderColor: theme.borderSubtle,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
  },
});
