// components/chat/UserSearch.tsx
import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  TextInput,
  FlatList,
  TouchableOpacity,
  Text,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  CHAT_RADIUS_BTN,
  CHAT_RADIUS_CARD,
} from '../../theme/designTokens';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';
import { supabase } from '../../lib/supabase';
import { getAvatarColor, getInitials } from '../../utils/colors';

export default function UserSearch({
  onSelect,
  buttonLabel = 'Add',
}: {
  onSelect: (u: any) => void;
  buttonLabel?: string;
}) {
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [focused, setFocused] = useState(false);

  const search = useCallback(async (text: string) => {
    setQ(text);
    if (!text.trim()) {
      setResults([]);
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, username, avatar_url')
        .ilike('full_name', `%${text}%`)
        .limit(10);

      if (error) throw error;

      const formattedData = (data || []).map((item) => ({
        ...item,
        name: item.full_name || item.username || 'Unknown User',
      }));

      setResults(formattedData);
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      if (q.trim()) search(q);
    }, 300);
    return () => clearTimeout(timeoutId);
  }, [q, search]);

  const handleSelect = (user: any) => {
    onSelect(user);
    setQ('');
    setResults([]);
  };

  const buttonIcon = buttonLabel.toLowerCase() === 'message' ? 'chatbubble' : 'add';

  return (
    <View style={styles.container}>
      <View style={[styles.searchBar, focused && styles.searchBarFocused]}>
        <Ionicons name="search-outline" size={16} color={colors.textMuted} />
        <TextInput
          placeholder="Search by name…"
          placeholderTextColor={colors.textFaint}
          value={q}
          onChangeText={setQ}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[styles.input, { color: colors.text }]}
          returnKeyType="search"
        />
        {loading ? (
          <ActivityIndicator size="small" color={colors.textMuted} />
        ) : q.length > 0 ? (
          <TouchableOpacity
            onPress={() => {
              setQ('');
              setResults([]);
            }}
            hitSlop={6}
          >
            <Ionicons name="close-circle" size={15} color={colors.textFaint} />
          </TouchableOpacity>
        ) : null}
      </View>

      {results.length > 0 && (
        <View style={styles.resultsCard}>
          <FlatList
            data={results}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            ItemSeparatorComponent={() => <View style={styles.separator} />}
            renderItem={({ item }) => (
              <View style={styles.row}>
                <TouchableOpacity
                  style={styles.rowLeft}
                  onPress={() => handleSelect(item)}
                  activeOpacity={0.7}
                >
                  <View
                    style={[
                      styles.avatar,
                      { backgroundColor: getAvatarColor(item.id) },
                    ]}
                  >
                    <Text style={styles.avatarText}>{getInitials(item.name)}</Text>
                  </View>
                  <View style={styles.userInfo}>
                    <Text style={styles.name} numberOfLines={1}>
                      {item.name}
                    </Text>
                    {item.username ? (
                      <Text style={styles.handle} numberOfLines={1}>
                        @{item.username}
                      </Text>
                    ) : null}
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.addBtn}
                  onPress={() => handleSelect(item)}
                  activeOpacity={0.85}
                >
                  <Ionicons name={buttonIcon} size={13} color={colors.background} />
                  <Text style={styles.addText}>{buttonLabel}</Text>
                </TouchableOpacity>
              </View>
            )}
            style={styles.resultsList}
            nestedScrollEnabled
          />
        </View>
      )}
    </View>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
  container: { paddingVertical: 2 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceSubtle,
    borderRadius: CHAT_RADIUS_BTN,
    paddingHorizontal: 12,
    height: 40,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    gap: 8,
  },
  searchBarFocused: {
    borderColor: colors.accentBorder,
  },
  input: { flex: 1, paddingVertical: 6, fontSize: 13.5 },
  resultsCard: {
    marginTop: 8,
    backgroundColor: colors.surface,
    borderRadius: CHAT_RADIUS_CARD,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    maxHeight: 200,
  },
  resultsList: { maxHeight: 200 },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginLeft: 60,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 10,
    gap: 8,
    minHeight: 52,
  },
  rowLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  userInfo: { flex: 1, minWidth: 0 },
  name: { fontSize: 13.5, fontWeight: '600', color: colors.text },
  handle: { fontSize: 11.5, color: colors.textMuted, marginTop: 1 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.accent,
    paddingHorizontal: 12,
    height: 32,
    borderRadius: CHAT_RADIUS_BTN,
  },
  addText: { color: colors.background, fontSize: 12, fontWeight: '700' },
  });
}