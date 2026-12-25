// components/chat/ReactionsList.tsx
// "Who reacted" panel. Tabs filter by reaction (All, then one per emoji).
import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';
import { REACTION_EMOJI } from '../../utils/reactionTypes';
import type { ReactionType } from '../../utils/reactionTypes';
import type { ReactionSummary } from '../../utils/reactions';
import { ChatPanel, PersonRow } from './ChatPanels';

type Row = {
  key: string;
  userId: string;
  name: string;
  avatarUri: string | null;
  reaction: ReactionType;
};

type Filter = 'all' | ReactionType;

export default function ReactionsList({
  visible,
  onClose,
  summaries,
  currentUserId,
}: {
  visible: boolean;
  onClose: () => void;
  summaries: ReactionSummary[];
  currentUserId: string | null | undefined;
}) {
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const [filter, setFilter] = useState<Filter>('all');

  useEffect(() => {
    if (visible) setFilter('all');
  }, [visible]);

  // One row per person per reaction.
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    for (const s of summaries) {
      for (const r of s.users) {
        out.push({
          key: `${s.emoji}:${r.user_id}`,
          userId: r.user_id,
          name: r.profiles?.full_name || r.profiles?.username || 'Anonymous',
          avatarUri: r.profiles?.avatar_url ?? null,
          reaction: s.emoji,
        });
      }
    }
    return out;
  }, [summaries]);

  const shown = filter === 'all' ? rows : rows.filter((r) => r.reaction === filter);
  const tabs: { id: Filter; label: string }[] = [
    { id: 'all', label: `All ${rows.length}` },
    ...summaries.map((s) => ({ id: s.emoji as Filter, label: `${REACTION_EMOJI[s.emoji]} ${s.count}` })),
  ];

  return (
    <ChatPanel
      visible={visible}
      onClose={onClose}
      title="Reactions"
      subtitle={rows.length === 1 ? '1 person' : `${rows.length} people`}
      maxWidth={380}
    >
      {summaries.length > 1 ? (
        <View style={styles.tabs}>
          {tabs.map((t) => {
            const selected = filter === t.id;
            return (
              <TouchableOpacity
                key={t.id}
                onPress={() => setFilter(t.id)}
                activeOpacity={0.8}
                style={[styles.tab, selected && styles.tabActive]}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
              >
                <Text style={[styles.tabText, selected && styles.tabTextActive]}>{t.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}

      <FlatList
        data={shown}
        keyExtractor={(r) => r.key}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No reactions yet</Text>
          </View>
        }
        renderItem={({ item }) => (
          <PersonRow
            id={item.userId}
            name={item.userId === currentUserId ? 'You' : item.name}
            avatarUri={item.avatarUri}
            trailing={<Text style={styles.emoji}>{REACTION_EMOJI[item.reaction]}</Text>}
          />
        )}
      />
    </ChatPanel>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
  tabs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  tab: {
    height: 28,
    paddingHorizontal: 11,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tabActive: { backgroundColor: colors.accentSubtle, borderColor: colors.accentBorder },
  tabText: { color: colors.textMuted, fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
  tabTextActive: { color: colors.accent, fontWeight: '700' },

  list: { padding: 6 },
  empty: { paddingVertical: 24, alignItems: 'center' },
  emptyText: { color: colors.textMuted, fontSize: 12.5 },
  emoji: { color: colors.text, fontSize: 20 },
  });
}