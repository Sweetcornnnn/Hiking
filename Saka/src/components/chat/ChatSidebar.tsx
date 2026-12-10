// components/chat/ChatSidebar.tsx
// Compact icon rail. A 196px text sidebar costs a quarter of a landscape
// phone's width; three destinations don't need it. Icon over label keeps
// every item readable and easy to hit.
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  ACCENT_GOLD,
  CHAT_BG,
  CHAT_BORDER,
  TEXT_MUTED,
  TEXT_PRIMARY,
} from '../../theme/designTokens';

export type ChatSidebarTab = 'world' | 'private';

export const CHAT_SIDEBAR_WIDTH = 68;

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const TABS: {
  id: ChatSidebarTab;
  label: string;
  icon: IconName;
  iconActive: IconName;
}[] = [
  { id: 'world', label: 'World', icon: 'earth-outline', iconActive: 'earth' },
  { id: 'private', label: 'Messages', icon: 'chatbubbles-outline', iconActive: 'chatbubbles' },
];

function RailItem({
  icon,
  label,
  active = false,
  badge,
  onPress,
}: {
  icon: IconName;
  label: string;
  active?: boolean;
  badge?: number;
  onPress: () => void;
}) {
  const color = active ? ACCENT_GOLD : TEXT_MUTED;
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.75}
      style={[styles.item, active && styles.itemActive]}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
    >
      {active ? <View style={styles.activeBar} /> : null}
      <View>
        <Ionicons name={icon} size={20} color={color} />
        {badge ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badge > 99 ? '99+' : badge}</Text>
          </View>
        ) : null}
      </View>
      <Text
        style={[styles.label, active && { color: TEXT_PRIMARY }]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

export default function ChatSidebar({
  active,
  onChange,
  onCreateGroup,
  onBack,
  unreadCount,
}: {
  active: ChatSidebarTab;
  onChange: (tab: ChatSidebarTab) => void;
  onCreateGroup: () => void;
  onBack: () => void;
  /** Total unread messages, shown as a badge on Messages. Optional. */
  unreadCount?: number;
}) {
  return (
    <View style={styles.rail}>
      <TouchableOpacity
        onPress={onBack}
        style={styles.backBtn}
        hitSlop={8}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel="Back to home"
      >
        <Ionicons name="arrow-back" size={17} color={TEXT_PRIMARY} />
      </TouchableOpacity>

      <View style={styles.items}>
        {TABS.map((t) => (
          <RailItem
            key={t.id}
            icon={active === t.id ? t.iconActive : t.icon}
            label={t.label}
            active={active === t.id}
            badge={t.id === 'private' ? unreadCount : undefined}
            onPress={() => onChange(t.id)}
          />
        ))}
      </View>

      <View style={styles.footer}>
        <TouchableOpacity
          onPress={onCreateGroup}
          activeOpacity={0.75}
          style={styles.createGroupButton}
          accessibilityRole="button"
          accessibilityLabel="New group"
        >
          <View style={styles.createGroupIcon}>
            <Ionicons name="add" size={19} color={CHAT_BG} />
          </View>
          <Text style={styles.createGroupLabel} numberOfLines={1}>New group</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  rail: {
    width: CHAT_SIDEBAR_WIDTH,
    alignItems: 'center',
    borderRightWidth: 1,
    borderRightColor: CHAT_BORDER,
    backgroundColor: CHAT_BG,
    paddingVertical: 10,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    marginBottom: 12,
  },
  items: { flex: 1, width: '100%', alignItems: 'center', gap: 4 },
  footer: { width: '100%', alignItems: 'center', paddingTop: 8, borderTopWidth: 1, borderTopColor: CHAT_BORDER },
  createGroupButton: { width: 60, minHeight: 60, alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 12 },
  createGroupIcon: { width: 30, height: 30, borderRadius: 15, backgroundColor: ACCENT_GOLD, alignItems: 'center', justifyContent: 'center' },
  createGroupLabel: { color: ACCENT_GOLD, fontSize: 9, fontWeight: '600', letterSpacing: 0.1 },

  item: {
    width: 56,
    height: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  itemActive: { backgroundColor: 'rgba(201,169,110,0.12)' },
  // Small gold marker on the rail's inner edge, as in Manager's active tab.
  activeBar: {
    position: 'absolute',
    left: -6,
    top: 14,
    width: 3,
    height: 24,
    borderRadius: 2,
    backgroundColor: ACCENT_GOLD,
  },
  label: { fontSize: 10, fontWeight: '600', color: TEXT_MUTED, letterSpacing: 0.1 },

  badge: {
    position: 'absolute',
    top: -5,
    right: -10,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ACCENT_GOLD,
    borderWidth: 2,
    borderColor: CHAT_BG,
  },
  badgeText: { color: CHAT_BG, fontSize: 9, fontWeight: '800', fontVariant: ['tabular-nums'] },
});