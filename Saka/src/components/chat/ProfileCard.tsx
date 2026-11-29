// components/chat/ProfileCard.tsx
//
// Redesigned for landscape: a clear identity panel on the left (large avatar,
// name, presence, bio, stats, one big Message button) and the hiker's
// mountain showcase on the right. Text is 11px and up (it was 7.5 to 11px),
// there is a visible close button, and email addresses are no longer shown to
// other users. Data loading is unchanged.
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  Modal,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Image,
  TouchableOpacity,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FULLSCREEN_MODAL_PROPS, ModalScrim } from '../ModalScrim';
import {
  ACCENT_GOLD,
  TEXT_PRIMARY,
  TEXT_MUTED,
  CHAT_BG,
  CHAT_BORDER,
  CHAT_DANGER,
  CHAT_OFFLINE,
  CHAT_ONLINE,
  CHAT_PANEL,
  CHAT_RADIUS_MODAL,
} from '../../theme/designTokens';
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
  email: string | null;
  avatar_url: string | null;
  status: string | null;
  is_online: boolean | null;
  last_seen: string | null;
  created_at?: string | null;
  bio?: string | null;
};

const CARD_MAX_WIDTH = 540;
const CARD_H_MARGIN = 40;

const formatLastSeen = (ts: string | null): string => {
  if (!ts) return 'Offline';
  const diff = Date.now() - new Date(ts).getTime();
  if (diff < 60_000) return 'Last seen just now';
  if (diff < 3_600_000) return `Last seen ${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `Last seen ${Math.floor(diff / 3_600_000)}h ago`;
  if (diff < 604_800_000) return `Last seen ${Math.floor(diff / 86_400_000)}d ago`;
  return `Last seen ${new Date(ts).toLocaleDateString()}`;
};

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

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
  // Fits the phone's landscape height instead of a fixed 260px.
  const cardHeight = Math.min(
    Math.max(windowHeight - insets.top - insets.bottom - 32, 240),
    340
  );
  const leftWidth = Math.max(170, Math.min(210, Math.round(cardWidth * 0.4)));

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
            'id, full_name, username, email, avatar_url, status, is_online, last_seen, created_at, bio'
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
  const memberSince = profile?.created_at
    ? new Date(profile.created_at).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })
    : null;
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
        <ModalScrim color="rgba(4,8,13,0.62)" />
        <Pressable
          style={[styles.card, { width: cardWidth, height: cardHeight }]}
          onPress={(e) => e.stopPropagation()}
        >
          {loading ? (
            <View style={styles.center}>
              <ActivityIndicator size="small" color={ACCENT_GOLD} />
              <Text style={styles.stateText}>Loading profile…</Text>
            </View>
          ) : error ? (
            <View style={styles.center}>
              <Ionicons name="alert-circle-outline" size={28} color={CHAT_DANGER} />
              <Text style={[styles.stateText, { color: CHAT_DANGER }]}>{error}</Text>
              <TouchableOpacity onPress={onClose} style={styles.stateBtn} activeOpacity={0.8}>
                <Text style={styles.stateBtnText}>Close</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.inner}>
              {/* ── Identity ── */}
              <View style={[styles.left, { width: leftWidth }]}>
                <View style={styles.avatarWrap}>
                  <View
                    style={[
                      styles.avatarRing,
                      { borderColor: avatarColor + '66', backgroundColor: avatarColor + '1F' },
                    ]}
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
                  </View>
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
                      { backgroundColor: isOnline ? CHAT_ONLINE : CHAT_OFFLINE },
                    ]}
                  />
                  <Text style={styles.presenceText} numberOfLines={1}>
                    {customStatus && isOnline ? customStatus : presence}
                  </Text>
                </View>

                {bio ? (
                  <Text style={styles.bio} numberOfLines={3}>
                    {bio}
                  </Text>
                ) : memberSince ? (
                  <Text style={styles.bio}>Hiking since {memberSince}</Text>
                ) : null}

                {!journalLoading && !journalError ? (
                  <View style={styles.stats}>
                    <Stat value={journalEntries.length} label={journalEntries.length === 1 ? 'Story' : 'Stories'} />
                    {mountainCount > 0 ? (
                      <Stat value={mountainCount} label={mountainCount === 1 ? 'Mountain' : 'Mountains'} />
                    ) : null}
                  </View>
                ) : null}

                <View style={{ flex: 1 }} />

                {canMessage ? (
                  <Pressable
                    onPress={() => onMessagePress!(profile!.id)}
                    style={({ pressed }) => [styles.messageBtn, pressed && { opacity: 0.88 }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Message ${name}`}
                  >
                    <Ionicons name="chatbubble" size={14} color={CHAT_BG} />
                    <Text style={styles.messageBtnText}>Message</Text>
                  </Pressable>
                ) : null}
              </View>

              {/* ── Showcase ── */}
              <View style={styles.right}>
                <View style={styles.showcaseHeader}>
                  <View style={styles.showcaseTitleRow}>
                    <Ionicons name="trail-sign-outline" size={14} color={ACCENT_GOLD} />
                    <Text style={styles.showcaseTitle}>Mountain showcase</Text>
                  </View>
                  <TouchableOpacity
                    onPress={onClose}
                    style={styles.closeBtn}
                    hitSlop={8}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="Close profile"
                  >
                    <Ionicons name="close" size={16} color={TEXT_PRIMARY} />
                  </TouchableOpacity>
                </View>

                <View style={styles.showcaseContent}>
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

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: {
    backgroundColor: CHAT_BG,
    borderRadius: CHAT_RADIUS_MODAL,
    borderWidth: 1,
    borderColor: CHAT_BORDER,
    borderTopColor: 'rgba(201,169,110,0.35)',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.4,
    shadowRadius: 28,
    elevation: 18,
  },
  inner: { flex: 1, flexDirection: 'row' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 16 },
  stateText: { fontSize: 12, color: TEXT_MUTED, textAlign: 'center' },
  stateBtn: {
    marginTop: 4,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 9,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  stateBtnText: { color: TEXT_PRIMARY, fontSize: 12, fontWeight: '700' },

  // Identity panel
  left: {
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 16,
    paddingBottom: 14,
    backgroundColor: CHAT_PANEL,
    borderRightWidth: 1,
    borderRightColor: CHAT_BORDER,
  },
  avatarWrap: { marginBottom: 10 },
  avatarRing: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  avatar: {
    width: 66,
    height: 66,
    borderRadius: 33,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: { width: '100%', height: '100%' },
  avatarText: { color: '#fff', fontSize: 24, fontWeight: '800' },

  name: {
    color: TEXT_PRIMARY,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
    textAlign: 'center',
  },
  handle: { color: TEXT_MUTED, fontSize: 12, marginTop: 1 },
  presenceRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  presenceDot: { width: 7, height: 7, borderRadius: 4 },
  presenceText: { color: TEXT_MUTED, fontSize: 12, fontWeight: '500', flexShrink: 1 },
  bio: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: 10,
  },

  stats: {
    flexDirection: 'row',
    alignSelf: 'stretch',
    justifyContent: 'center',
    gap: 8,
    marginTop: 12,
  },
  stat: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(201,169,110,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(201,169,110,0.18)',
  },
  statValue: { color: ACCENT_GOLD, fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
  statLabel: { color: TEXT_MUTED, fontSize: 11, marginTop: 1 },

  messageBtn: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 38,
    borderRadius: 10,
    backgroundColor: ACCENT_GOLD,
  },
  messageBtnText: { color: CHAT_BG, fontSize: 13, fontWeight: '800' },

  // Showcase
  right: { flex: 1, minWidth: 0, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12 },
  showcaseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  showcaseTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  showcaseTitle: { color: TEXT_PRIMARY, fontSize: 13, fontWeight: '700' },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  showcaseContent: { flex: 1, minHeight: 0 },
});