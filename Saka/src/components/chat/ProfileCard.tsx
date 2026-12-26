// components/chat/ProfileCard.tsx
// Profile screen (or centered modal): top bar, ridge banner, identity, stats, then photos.
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Image,
  Modal,
  TouchableOpacity,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AdminModal from '../../admin/AdminModal';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';
import { getAvatarColor, getInitials } from '../../utils/colors';
import { supabase } from '../../lib/supabase';
import { mountainService } from '../../services/mountainService';
import type { Mountain } from '../../services/mountainService';
import type { JournalEntry } from '../../types/journal';
import JournalShowcase from '../journal/JournalShowcase';
import ZoomableView from '../ZoomableView';
import { FULLSCREEN_MODAL_PROPS } from '../ModalScrim';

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
  fullScreen = false,
}: {
  userId: string | null;
  visible: boolean;
  onClose: () => void;
  onMessagePress?: (userId: string) => void;
  fullScreen?: boolean;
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
  const [avatarViewerVisible, setAvatarViewerVisible] = useState(false);

  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!visible || !userId) return;
    let cancelled = false;

    setLoading(true);
    setError(null);
    setAvatarFailed(false);
    setAvatarViewerVisible(false);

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
        if (!cancelled) setError('Couldn’t load this profile.');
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
        if (!cancelled) setJournalError('Couldn’t load photos.');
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
  const handle = profile?.username && profile.username !== name ? `@${profile.username}` : null;
  const isOnline = !!profile?.is_online;
  const avatarUri = profile?.avatar_url?.trim();
  const presence = isOnline
    ? profile?.status?.trim() || 'Online'
    : formatLastSeen(profile?.last_seen || null);
  const bio = profile?.bio?.trim() || null;

  const stats = [
    ['Photos', journalEntries.reduce((n, e) => n + (e.images?.filter(Boolean).length ?? 0), 0)],
    ['Mountains', new Set(journalEntries.map((e) => e.mountain_id).filter(Boolean)).size],
    ['Stories', journalEntries.length],
  ] as const;
  const joined = profile?.created_at
    ? new Date(profile.created_at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
    : null;

  const header = (
    <View>
      <View style={styles.banner}>
        {PEAKS.map(([left, half, height, far], i) => (
          <View
            key={i}
            style={[
              styles.peak,
              { left, borderLeftWidth: half, borderRightWidth: half, borderBottomWidth: height },
              far ? styles.peakFar : null,
            ]}
          />
        ))}
      </View>

      <View style={styles.topRow}>
        <Pressable
          style={[styles.avatar, { backgroundColor: getAvatarColor(userId || '') }]}
          onPress={() => setAvatarViewerVisible(true)}
          disabled={!avatarUri || avatarFailed}
          accessibilityRole="button"
          accessibilityLabel={`View ${name}'s profile photo`}
        >
          {avatarUri && !avatarFailed ? (
            <Image source={{ uri: avatarUri }} style={styles.avatarImage} onError={() => setAvatarFailed(true)} />
          ) : (
            <Text style={styles.avatarText}>{getInitials(name)}</Text>
          )}
          {isOnline ? <View style={styles.onlineDot} /> : null}
        </Pressable>
        {onMessagePress && profile ? (
          <Pressable
            onPress={() => onMessagePress(profile.id)}
            style={({ pressed }) => [styles.messageBtn, pressed && { opacity: 0.85 }]}
            accessibilityRole="button"
            accessibilityLabel={`Message ${name}`}
          >
            <Ionicons name="chatbubble-outline" size={16} color={colors.background} />
            <Text style={styles.messageBtnText}>Message</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.about}>
        <View style={styles.profileStatus}>
          <View style={[styles.statusDot, { backgroundColor: isOnline ? colors.success : colors.textMuted }]} />
          <Text style={styles.statusText}>{presence}</Text>
        </View>
        <Text style={styles.name} numberOfLines={2}>{name}</Text>
        {handle ? <Text style={styles.profileHandle} numberOfLines={1}>{handle}</Text> : null}
        <View style={styles.aboutDivider} />
        <Text style={styles.aboutLabel}>About</Text>
        <Text style={bio ? styles.bio : styles.emptyBio}>{bio || 'No bio added yet.'}</Text>
        {joined ? (
          <View style={styles.joined}>
            <Ionicons name="calendar-outline" size={14} color={colors.textMuted} />
            <Text style={styles.muted}>Joined {joined}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.stats}>
        {stats.map(([label, value], i) => (
          <View key={label} style={[styles.stat, i > 0 && styles.statDivider]}>
            <Text style={styles.muted}>{label}</Text>
            <Text style={[styles.statValue, i === 1 && { color: colors.accent }]}>
              {journalLoading || journalError ? '–' : value}
            </Text>
          </View>
        ))}
      </View>

      <View style={styles.showcaseHeading}>
        <View style={styles.showcaseIcon}>
          <Ionicons name="images-outline" size={18} color={colors.accent} />
        </View>
        <View style={styles.showcaseHeadingText}>
          <Text style={styles.section}>Showcase</Text>
          <Text style={styles.showcaseSubtitle}>Moments from the trail</Text>
        </View>
        <View style={styles.showcaseRule} />
      </View>
    </View>
  );

  const card = (
    <View
      style={
        fullScreen
          ? [styles.fullScreenSheet, { paddingTop: insets.top, paddingBottom: insets.bottom }]
          : [styles.sheet, { height: Math.round(windowHeight * 0.82) }]
      }
    >
      <View style={styles.bar}>
        <TouchableOpacity
          onPress={onClose}
          style={styles.barBtn}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={fullScreen ? 'Back' : 'Close profile'}
        >
          <Ionicons name={fullScreen ? 'chevron-back' : 'close'} size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.barTitle} numberOfLines={1}>{handle ?? (profile ? name : 'Profile')}</Text>
        <View style={styles.barBtnSpace} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.error}>{error}</Text>
        </View>
      ) : journalError ? (
        <View style={styles.flex}>
          {header}
          <Text style={styles.error}>{journalError}</Text>
        </View>
      ) : (
        <JournalShowcase
          entries={journalEntries}
          mountains={mountains}
          isLoading={journalLoading}
          header={header}
        />
      )}
      <Modal
        {...FULLSCREEN_MODAL_PROPS}
        visible={avatarViewerVisible && !!avatarUri && !avatarFailed}
        animationType="fade"
        onRequestClose={() => setAvatarViewerVisible(false)}
      >
        <View style={[styles.avatarViewer, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
          <View style={styles.avatarViewerHeader}>
            <Text style={styles.avatarViewerTitle}>Profile photo</Text>
            <TouchableOpacity
              style={styles.avatarViewerClose}
              onPress={() => setAvatarViewerVisible(false)}
              accessibilityRole="button"
              accessibilityLabel="Close profile photo"
            >
              <Ionicons name="close" size={22} color={colors.text} />
            </TouchableOpacity>
          </View>
          {avatarUri ? (
            <ZoomableView style={styles.avatarViewerImageArea}>
              <Image source={{ uri: avatarUri }} style={styles.avatarViewerImage} resizeMode="contain" />
            </ZoomableView>
          ) : null}
        </View>
      </Modal>
    </View>
  );

  if (fullScreen) {
    return card;
  }

  return (
    <AdminModal visible={visible} onClose={onClose}>
      {card}
    </AdminModal>
  );
}

// [left, half-width, height, is it the distant range] for the banner ridge.
const PEAKS = [
  ['-5%', 80, 84, true], ['42%', 120, 104, true], ['78%', 70, 70, true],
  ['-12%', 90, 44, false], ['24%', 95, 58, false], ['66%', 110, 50, false],
] as const;

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    flex: { flex: 1 },
    fullScreenSheet: { flex: 1, width: '100%', backgroundColor: colors.background },
    sheet: {
      width: '100%',
      maxWidth: 420,
      backgroundColor: colors.background,
      borderRadius: 24,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: 'hidden',
    },
    bar: {
      flexDirection: 'row',
      alignItems: 'center',
      height: 44,
      paddingHorizontal: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    barBtn: {
      width: 32,
      height: 32,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceSubtle,
    },
    barBtnSpace: { width: 32 },
    barTitle: { flex: 1, textAlign: 'center', color: colors.text, fontSize: 14, fontWeight: '700' },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
    banner: { height: 96, backgroundColor: colors.surface, overflow: 'hidden' },
    peak: {
      position: 'absolute',
      bottom: 0,
      width: 0,
      height: 0,
      borderLeftColor: 'transparent',
      borderRightColor: 'transparent',
      borderBottomColor: colors.surfaceAlt,
    },
    peakFar: { borderBottomColor: colors.accentSubtle },
    topRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
    },
    avatar: {
      width: 96,
      height: 96,
      marginTop: -48,
      borderRadius: 28,
      borderWidth: 4,
      borderColor: colors.background,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarImage: { width: '100%', height: '100%', borderRadius: 24 },
    avatarText: { color: '#fff', fontSize: 30, fontWeight: '800' },
    avatarViewer: { flex: 1, backgroundColor: '#000' },
    avatarViewerHeader: {
      height: 54,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
    },
    avatarViewerTitle: { color: '#fff', fontSize: 14, fontWeight: '700' },
    avatarViewerClose: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.35)',
    },
    avatarViewerImageArea: { flex: 1, width: '100%' },
    avatarViewerImage: { width: '100%', height: '100%' },
    onlineDot: {
      position: 'absolute',
      right: -5,
      bottom: -5,
      width: 18,
      height: 18,
      borderRadius: 9,
      borderWidth: 3,
      borderColor: colors.background,
      backgroundColor: colors.success,
    },
    messageBtn: {
      marginTop: 12,
      height: 40,
      paddingHorizontal: 22,
      borderRadius: 20,
      flexDirection: 'row',
      gap: 8,
      alignItems: 'center',
      backgroundColor: colors.accent,
    },
    messageBtnText: { color: colors.background, fontSize: 13, fontWeight: '800' },
    about: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12 },
    name: { color: colors.text, fontSize: 26, fontWeight: '800', letterSpacing: -0.6 },
    profileStatus: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginBottom: 8,
      paddingHorizontal: 9,
      height: 24,
      borderRadius: 12,
      backgroundColor: colors.surfaceAlt,
    },
    statusDot: { width: 7, height: 7, borderRadius: 4 },
    statusText: { color: colors.textSecondary, fontSize: 11, fontWeight: '700' },
    profileHandle: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
    aboutDivider: { height: 1, backgroundColor: colors.border, marginTop: 12, marginBottom: 10 },
    aboutLabel: { color: colors.text, fontSize: 13, fontWeight: '800', marginBottom: 4 },
    emptyBio: { color: colors.textMuted, fontSize: 13, lineHeight: 19, fontStyle: 'italic' },
    muted: { color: colors.textMuted, fontSize: 12 },
    bio: { marginTop: 10, color: colors.textSecondary, fontSize: 13, lineHeight: 19 },
    joined: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
    stats: {
      flexDirection: 'row',
      paddingVertical: 14,
      backgroundColor: colors.surface,
      borderTopWidth: 1,
      borderBottomWidth: 1,
      borderColor: colors.border,
    },
    stat: { flex: 1, alignItems: 'center', gap: 2 },
    statDivider: { borderLeftWidth: 1, borderLeftColor: colors.border },
    statValue: { color: colors.text, fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
    showcaseHeading: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginHorizontal: 16,
      marginTop: 4,
      marginBottom: 8,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    showcaseIcon: {
      width: 36,
      height: 36,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.accentSubtle,
    },
    showcaseHeadingText: { gap: 2 },
    section: { color: colors.text, fontSize: 16, fontWeight: '800' },
    showcaseSubtitle: { color: colors.textMuted, fontSize: 11 },
    showcaseRule: { flex: 1, height: 1, marginLeft: 4, backgroundColor: colors.accentBorder },
    error: { padding: 16, color: colors.danger, fontSize: 13, textAlign: 'center' },
  });
}