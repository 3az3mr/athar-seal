import React, { useEffect } from 'react';
import { I18nManager } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { tokens } from '../theme/tokens.ts';

export default function RootLayout() {
  useEffect(() => {
    if (!I18nManager.isRTL) {
      I18nManager.allowRTL(true);
      I18nManager.forceRTL(true);
    }
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: tokens.colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="trace/[id]"
          options={{
            headerShown: true,
            title: 'تفاصيل الأثر المختوم',
            headerStyle: { backgroundColor: tokens.colors.surface },
            headerTintColor: tokens.colors.textPrimary,
            headerBackTitle: 'رجوع',
          }}
        />
      </Stack>
    </SafeAreaProvider>
  );
}
