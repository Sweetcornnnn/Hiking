// screens/ChatScreen.tsx
// Portrait chat home: Basecamp or Trailmates, with two bottom tabs.
// Conversations open full screen through the /chat routes.
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';
import CreateGroupModal from '../../components/chat/CreateGroupModal';
import WorldChatScreen from './WorldChatScreen';
import PrivateChatScreen from './PrivateChatScreen';

const TABS = [
  { id: 'world', label: 'Basecamp', icon: 'bonfire-outline', iconActive: 'bonfire' },
  { id: 'private', label: 'Trailmates', icon: 'footsteps-outline', iconActive: 'footsteps' },
] as const;

export default function ChatScreen() {
  const router = useRouter();
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const [active, setActive] = useState<'world' | 'private'>('world');
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const goBack = () => router.back();

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.main}>
        {active === 'world' ? (
          <WorldChatScreen onBack={goBack} />
        ) : (
          <PrivateChatScreen onBack={goBack} onOpenCreateGroup={() => setShowCreateGroup(true)} />
        )}
      </View>

      <View style={styles.tabBar}>
        {TABS.map((tab) => {
          const selected = active === tab.id;
          const color = selected ? colors.background : colors.textMuted;
          return (
            <TouchableOpacity
              key={tab.id}
              style={[styles.tab, selected && styles.tabActive]}
              onPress={() => setActive(tab.id)}
              activeOpacity={0.8}
              accessibilityRole="tab"
              accessibilityLabel={tab.label}
              accessibilityState={{ selected }}
            >
              <Ionicons name={selected ? tab.iconActive : tab.icon} size={22} color={color} />
              {selected ? <Text style={[styles.tabLabel, { color }]}>{tab.label}</Text> : null}
            </TouchableOpacity>
          );
        })}
      </View>

      {showCreateGroup && (
        <CreateGroupModal
          onClose={() => setShowCreateGroup(false)}
          onCreated={(groupId) => {
            setActive('private');
            router.push({ pathname: '/chat/GroupChat', params: { groupId } } as any);
          }}
        />
      )}
    </SafeAreaView>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.surface },
    main: { flex: 1 },
    tabBar: {
      flexDirection: 'row',
      gap: 6,
      marginHorizontal: 14,
      marginVertical: 8,
      padding: 6,
      borderRadius: 22,
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1,
      borderColor: colors.border,
    },
    tab: { flex: 1, height: 46, borderRadius: 16, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
    tabActive: { flex: 2.4, backgroundColor: colors.accent },
    tabLabel: { fontSize: 13, fontWeight: '800' },
  });
}