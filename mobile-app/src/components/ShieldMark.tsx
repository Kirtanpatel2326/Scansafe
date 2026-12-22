import React from 'react';
import { Image, StyleSheet, View } from 'react-native';

export function ShieldMark({ size = 30 }: { size?: number }) {
  return (
    <View
      style={[
        styles.wrap,
        { width: size, height: size, borderRadius: Math.round(size * 0.25) },
      ]}
    >
      <Image
        source={require('../../assets/icon.png')}
        style={{ width: size, height: size }}
        resizeMode="cover"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.45)',
    backgroundColor: '#171918',
  },
});
