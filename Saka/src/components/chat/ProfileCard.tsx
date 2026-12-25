// components/chat/ProfileCard.tsx
//
// A small, quiet profile sheet: plain avatar, name, presence, one line of stats,
// a Message button, and the hiker's showcase beside it. No ring around the
// avatar, no stat boxes, no email. Data loading is unchanged.
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  Modal,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Image,
  ScrollView,
  TouchableOpacity,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FULLSCREEN_MODAL_PROPS, ModalScrim } from '../ModalScrim';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';
import { getAvatarColor, getInitials } from '../../utils/colors';
import { supabase } from '../../lib/supabase';
import { mountainService } from '../../services/mountainService';
import type { Mountain } from '../../services/mountainService';
import type { JournalEntry } from '../../types/journal';
import JournalShowcase from '../journal/JournalShowcase';

type Profile = {
  id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  status: string | null;
  is_online: boolean | null;
  last_seen: string | null;
  created_at?: string | null;
  bio?: string | null;
};

const CARD_MAX_WIDTH = 420;
const CARD_H_MARGIN = 48;

const formatLastSeen = (ts: string | null): string => {
  if (!ts) return 'Offline';
  const diff = Date.now() - new Date(ts).getTime();
  if (diff < 60_000) return 'Last seen just now';
  if (diff < 3_600_000) return `Last seen ${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `Last seen ${Math.floor(diff / 3_600_000)}h ago`;
  if (diff < 604_800_000) return `Last seen ${Math.floor(diff / 86_400_000)}d ago`;
  return `Last seen ${new Date(ts).toLocaleDateString()}`;
};

export default function ProfileCard({
  userId,
  visible,
  onClose,
  onMessagePress,
}: {
  userId: string | null;
  visible: boolean;
  onClose: () => void;
  onMessagePress?: (userId: string) => void;
}) {
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [mountains, setMountains] = useState<Mountain[]>([]);
  const [journalLoading, setJournalLoading] = useState(false);
  const [journalError, setJournalError] = useState<string | null>(null);

  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const cardWidth = Math.min(windowWidth - insets.left - insets.right - CARD_H_MARGIN, CARD_MAX_WIDTH);
  // Compact: never taller than 232, and always inside the phone's landscape height.
  const cardHeight = Math.min(Math.max(windowHeight - insets.top - insets.bottom - 40, 200), 232);
  const leftWidth = Math.round(Math.min(Math.max(cardWidth * 0.38, 136), 156));

  useEffect(() => {
    if (!visible || !userId) return;
    let cancelled = false;

    setLoading(true);
    setError(null);
    setAvatarFailed(false);

    (async () => {
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select(
            'id, full_name, username, avatar_url, status, is_online, last_seen, created_at, bio'
          )
          .eq('id', userId)
          .single();
        if (error) throw error;
        if (!cancelled) setProfile(data as Profile);
      } catch (e: any) {
        console.warn('[ProfileCard] profile load failed:', e?.message || e);
        if (!cancelled) setError('Failed to load profile');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [visible, userId]);

  useEffect(() => {
    if (!visible || !userId) return;
    let cancelled = false;

    setJournalLoading(true);
    setJournalError(null);
    setJournalEntries([]);
    setMountains([]);

    const loadShowcase = async () => {
      try {
        let { data, error } = await supabase
          .from('hiking_journals')
          .select('*')
          .eq('user_id', userId)
          .eq('is_public', true)
          .order('created_at', { ascending: false })
          .limit(50);

        if (error && /user_id/i.test(error.message)) {
          const retry = await supabase
            .from('hiking_journals')
            .select('*')
            .eq('author_id', userId)
            .eq('is_public', true)
            .order('created_at', { ascending: false })
            .limit(50);
          data = retry.data;
          error = retry.error;
        }
        if (error) throw new Error(error.message);

        const fetchedMountains = await mountainService.fetchMountains();
        if (!cancelled) {
          setJournalEntries((data ?? []) as JournalEntry[]);
          setMountains(fetchedMountains);
        }
      } catch (loadError) {
        console.warn('[ProfileCard] mountain showcase load failed:', loadError);
        if (!cancelled) setJournalError('Unable to load this mountain showcase.');
      } finally {
        if (!cancelled) setJournalLoading(false);
      }
    };

    void loadShowcase();
    return () => {
      cancelled = true;
    };
  }, [visible, userId]);

  const name = profile?.full_name || profile?.username || 'Anonymous';
  const handle =
    profile?.username && profile.username !== name ? `@${profile.username}` : null;
  const avatarColor = getAvatarColor(userId || '');
  const isOnline = !!profile?.is_online;
  const avatarUri = profile?.avatar_url?.trim();

  const presence = isOnline ? 'Online' : formatLastSeen(profile?.last_seen || null);
  const bio = profile?.bio?.trim() || null;
  const customStatus = profile?.status?.trim() || null;

  // Distinct mountains across the public journal entries. The field name is
  // read defensively; the stat is hidden if the entries carry no mountain id.
  const mountainCount = new Set(
    journalEntries
      .map((e) => (e as any).mountain_id ?? (e as any).mountainId)
      .filter(Boolean)
  ).size;

  const canMessage = !!onMessagePress && !!profile;

  // One quiet line instead of stat boxes: "12 stories · 3 mountains".
  const statsLine =
    !journalLoading && !journalError
      ? [
          `${journalEntries.length} ${journalEntries.length === 1 ? 'story' : 'stories'}`,
          mountainCount > 0 ? `${mountainCount} ${mountainCount === 1 ? 'mountain' : 'mountains'}` : null,
        ]
          .filter(Boolean)
          .join(' · ')
      : null;

  return (
    <Modal
      {...FULLSCREEN_MODAL_PROPS}
      visible={visible}
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable
        style={[
          styles.backdrop,
          { paddingLeft: insets.left + CARD_H_MARGIN / 2, paddingRight: insets.right + CARD_H_MARGIN / 2 },
        ]}
        onPress={onClose}
        accessibilityLabel="Close profile"
      >
        <ModalScrim color="rgba(4,8,13,0.6)" />
        <Pressable
          style={[styles.card, { width: cardWidth, height: cardHeight }]}
          onPress={(e) => e.stopPropagation()}
        >
          {loading ? (
            <View style={styles.center}>
              <ActivityIndicator size="small" color={colors.accent} />
            </View>
          ) : error ? (
            <View style={styles.center}>
              <Ionicons name="alert-circle-outline" size={24} color={colors.danger} />
              <Text style={[styles.stateText, { color: colors.danger }]}>{error}</Text>
              <TouchableOpacity onPress={onClose} style={styles.stateBtn} activeOpacity={0.8}>
                <Text style={styles.stateBtnText}>Close</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.inner}>
              {/* ── Identity ── */}
              <View style={[styles.left, { width: leftWidth }]}>
                <ScrollView
                  style={styles.leftScroll}
                  contentContainerStyle={styles.leftContent}
                  showsVerticalScrollIndicator={false}
                  bounces={false}
                >
                  <View style={[styles.avatar, { backgroundColor: avatarColor }]}>
                    {avatarUri && !avatarFailed ? (
                      <Image
                        source={{ uri: avatarUri }}
                        style={styles.avatarImage}
                        onError={() => setAvatarFailed(true)}
                      />
                    ) : (
                      <Text style={styles.avatarText}>{getInitials(name)}</Text>
                    )}
                  </View>

                  <Text style={styles.name} numberOfLines={2}>
                    {name}
                  </Text>
                  {handle ? (
                    <Text style={styles.handle} numberOfLines={1}>
                      {handle}
                    </Text>
                  ) : null}

                  <View style={styles.presenceRow}>
                    <View
                      style={[
                        styles.presenceDot,
                        { backgroundColor: isOnline ? colors.success : colors.textFaint },
                      ]}
                    />
                    <Text style={styles.presenceText} numberOfLines={1}>
                      {customStatus && isOnline ? customStatus : presence}
                    </Text>
                  </View>

                  {bio ? (
                    <Text style={styles.bio} numberOfLines={2}>
                      {bio}
                    </Text>
                  ) : null}
                  {statsLine ? <Text style={styles.stats}>{statsLine}</Text> : null}
                </ScrollView>

                {canMessage ? (
                  <Pressable
                    onPress={() => onMessagePress!(profile!.id)}
                    style={({ pressed }) => [styles.messageBtn, pressed && { opacity: 0.88 }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Message ${name}`}
                  >
                    <Ionicons name="chatbubble" size={13} color={colors.background} />
                    <Text style={styles.messageBtnText}>Message</Text>
                  </Pressable>
                ) : null}
              </View>

              {/* ── Showcase ── */}
              <View style={styles.right}>
                <View style={styles.rightHeader}>
                  <Text style={styles.rightTitle}>Showcase</Text>
                  <TouchableOpacity
                    onPress={onClose}
                    style={styles.closeBtn}
                    hitSlop={10}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="Close profile"
                  >
                    <Ionicons name="close" size={14} color={colors.textMuted} />
                  </TouchableOpacity>
                </View>

                <View style={styles.showcase}>
                  {journalError ? (
                    <View style={styles.center}>
                      <Text style={styles.stateText}>{journalError}</Text>
                    </View>
                  ) : (
                    <JournalShowcase
                      entries={journalEntries}
                      mountains={mountains}
                      isLoading={journalLoading}
                    />
                  )}
                </View>
              </View>
            </View>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: {
    backgroundColor: colors.background,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  inner: { flex: 1, flexDirection: 'row' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 16 },
  stateText: { fontSize: 12, color: colors.textMuted, textAlign: 'center' },
  stateBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  stateBtnText: { color: colors.text, fontSize: 12, fontWeight: '700' },

  // Identity
  left: {
    paddingHorizontal: 12,
    paddingTop: 14,
    paddingBottom: 12,
    backgroundColor: colors.surface,
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  leftScroll: { flex: 1, minHeight: 0 },
  leftContent: { alignItems: 'center', paddingBottom: 8 },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginBottom: 8,
  },
  avatarImage: { width: '100%', height: '100%' },
  avatarText: { color: '#fff', fontSize: 17, fontWeight: '700' },

  name: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  handle: { color: colors.textMuted, fontSize: 11, marginTop: 1 },
  presenceRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 5 },
  presenceDot: { width: 6, height: 6, borderRadius: 3 },
  presenceText: { color: colors.textMuted, fontSize: 11.5, flexShrink: 1 },
  bio: {
    color: colors.textSecondary,
    fontSize: 11.5,
    lineHeight: 16,
    textAlign: 'center',
    marginTop: 8,
  },
  stats: { color: colors.textMuted, fontSize: 11, marginTop: 8, textAlign: 'center' },

  messageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.accent,
  },
  messageBtnText: { color: colors.background, fontSize: 12.5, fontWeight: '800' },

  // Showcase
  right: { flex: 1, minWidth: 0, paddingHorizontal: 12, paddingBottom: 12 },
  rightHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 40,
  },
  rightTitle: { color: colors.text, fontSize: 12.5, fontWeight: '700' },
  closeBtn: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSubtle,
  },
  showcase: { flex: 1, minHeight: 0 },
  });
}