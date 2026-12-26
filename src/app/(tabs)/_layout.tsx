import React from 'react';
import { Tabs } from 'expo-router';
import { Radar, ShieldCheck, Stamp } from 'lucide-react-native';
import { tokens } from '../../theme/tokens.ts';

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: tokens.colors.accent,
        tabBarInactiveTintColor: tokens.colors.textMuted,
        tabBarStyle: {
          backgroundColor: tokens.colors.surface,
          borderTopColor: tokens.colors.border,
          height: 64,
          paddingBottom: 8,
          paddingTop: 8,
        },
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: '600',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'الرادار',
          tabBarIcon: ({ color, size }) => <Radar size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="seal"
        options={{
          title: 'ختم حي',
          tabBarIcon: ({ color, size }) => <Stamp size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="verify"
        options={{
          title: 'التحقق',
          tabBarIcon: ({ color, size }) => <ShieldCheck size={size} color={color} />,
        }}
      />
    </Tabs>
  );
}
