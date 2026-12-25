// components/chat/SelectedMembers.tsx
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';
import { getAvatarColor, getInitials } from '../../utils/colors';

export default function SelectedMembers({
  members,
  onRemove,
}: {
  members: any[];
  onRemove: (id: string) => void;
}) {
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  if (members.length === 0) return null;

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>Selected · {members.length}</Text>
      <View style={styles.chipContainer}>
        {members.map((m) => {
          const color = getAvatarColor(m.id);
          return (
            <View key={m.id} style={[styles.chip, { borderColor: color + '55' }]}>
              <View style={[styles.chipAvatar, { backgroundColor: color }]}>
                <Text style={styles.chipAvatarText}>{getInitials(m.name)}</Text>
              </View>
              <Text style={styles.chipName} numberOfLines={1}>
                {m.name}
              </Text>
              <TouchableOpacity
                onPress={() => onRemove(m.id)}
                style={styles.removeBtn}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${m.name}`}
              >
                <Ionicons name="close" size={13} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
  wrap: { marginTop: 4 },
  label: { fontSize: 12, fontWeight: '700', color: colors.textMuted, marginBottom: 8 },
  chipContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 4,
    paddingRight: 8,
    paddingVertical: 4,
    borderRadius: 999,
    gap: 6,
    borderWidth: 1,
    backgroundColor: colors.surfaceSubtle,
    maxWidth: 180,
  },
  chipAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipAvatarText: { color: '#fff', fontSize: 10, fontWeight: '700' },
  chipName: { fontSize: 12.5, fontWeight: '600', color: colors.text, flexShrink: 1 },
  removeBtn: { padding: 2, marginLeft: 1 },
  });
}