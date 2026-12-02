// components/chat/ChatPanels.tsx
//
// One toolkit for every chat popup, built on AdminModal so they animate and
// dim exactly like the Manager's modals. Replaces the raw <Modal>s and native
// Alert.alert calls scattered through the chat screens.
//
//  ChatPanel        titled card for lists and menus (members, options, add people)
//  ChatDialog       short message or confirmation (notice, unsend, leave, delete)
//  MenuRow          a tappable action row for use inside a panel
//  PersonRow        avatar + name row (members, reactions)
//  ChatPanelButton  small icon button for a panel's header
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AdminModal from '../../admin/AdminModal';
import {
  ACCENT_GOLD,
  CHAT_BG,
  CHAT_BORDER,
  CHAT_BORDER_STRONG,
  CHAT_DANGER,
  CHAT_PANEL,
  TEXT_MUTED,
  TEXT_PRIMARY,
} from '../../theme/designTokens';
import { getAvatarColor, getInitials } from '../../utils/colors';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const GOLD_SOFT = 'rgba(201,169,110,0.12)';
const GOLD_LINE = 'rgba(201,169,110,0.30)';
const DANGER_SOFT = 'rgba(224,112,112,0.12)';

/** Small square icon button for a panel header. */
export function ChatPanelButton({
  icon,
  label,
  onPress,
  tone = 'default',
  disabled,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  tone?: 'default' | 'gold';
  disabled?: boolean;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      activeOpacity={0.8}
      style={[styles.iconBtn, tone === 'gold' && styles.iconBtnGold]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Ionicons name={icon} size={16} color={tone === 'gold' ? ACCENT_GOLD : TEXT_PRIMARY} />
    </TouchableOpacity>
  );
}

/** Titled card. Put a FlatList, ScrollView or MenuRows inside as children. */
export function ChatPanel({
  visible,
  onClose,
  title,
  subtitle,
  avatar,
  headerRight,
  maxWidth = 420,
  locked,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  /** Optional avatar before the title (e.g. the group picture). */
  avatar?: { uri?: string | null; seed?: string; icon?: IconName; label?: string };
  headerRight?: React.ReactNode;
  maxWidth?: number;
  locked?: boolean;
  children: React.ReactNode;
}) {
  const { height } = useWindowDimensions();
  return (
    <AdminModal visible={visible} onClose={onClose} locked={locked}>
      <View style={[styles.panel, { maxWidth, maxHeight: Math.round(height * 0.8) }]}>
        <View style={styles.panelHeader}>
          {avatar ? (
            <Avatar uri={avatar.uri} seed={avatar.seed ?? title} icon={avatar.icon} label={avatar.label ?? title} size={32} />
          ) : null}
          <View style={styles.panelTitleWrap}>
            <Text style={styles.panelTitle} numberOfLines={1}>
              {title}
            </Text>
            {subtitle ? (
              <Text style={styles.panelSubtitle} numberOfLines={1}>
                {subtitle}
              </Text>
            ) : null}
          </View>
          {headerRight}
          <ChatPanelButton icon="close" label="Close" onPress={onClose} disabled={locked} />
        </View>
        <View style={styles.panelBody}>{children}</View>
      </View>
    </AdminModal>
  );
}

/** Short message or confirmation. Pass cancelLabel to make it a two-button confirm. */
export function ChatDialog({
  visible,
  onClose,
  title,
  message,
  icon = 'information-circle-outline',
  tone = 'primary',
  confirmLabel = 'OK',
  cancelLabel,
  loading,
  onConfirm,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  message: string;
  icon?: IconName;
  tone?: 'primary' | 'danger';
  confirmLabel?: string;
  /** When set, a cancel button is shown beside the confirm button. */
  cancelLabel?: string;
  loading?: boolean;
  onConfirm?: () => void;
}) {
  const danger = tone === 'danger';
  const accent = danger ? CHAT_DANGER : ACCENT_GOLD;
  return (
    <AdminModal visible={visible} onClose={onClose} locked={loading}>
      <View style={styles.dialog} accessibilityLiveRegion="polite">
        <View style={styles.dialogBody}>
          <View
            style={[
              styles.dialogIcon,
              {
                backgroundColor: danger ? DANGER_SOFT : GOLD_SOFT,
                borderColor: danger ? 'rgba(224,112,112,0.32)' : GOLD_LINE,
              },
            ]}
          >
            <Ionicons name={icon} size={18} color={accent} />
          </View>
          <View style={styles.dialogText}>
            <Text style={styles.dialogTitle}>{title}</Text>
            <Text style={styles.dialogMessage}>{message}</Text>
          </View>
        </View>
        <View style={styles.dialogFooter}>
          {cancelLabel ? (
            <TouchableOpacity
              onPress={onClose}
              disabled={loading}
              activeOpacity={0.8}
              style={styles.dialogBtn}
              accessibilityRole="button"
            >
              <Text style={styles.dialogBtnText}>{cancelLabel}</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            onPress={onConfirm ?? onClose}
            disabled={loading}
            activeOpacity={0.85}
            style={[
              styles.dialogBtn,
              { backgroundColor: danger ? CHAT_DANGER : ACCENT_GOLD, borderColor: danger ? CHAT_DANGER : ACCENT_GOLD },
              loading && { opacity: 0.65 },
            ]}
            accessibilityRole="button"
          >
            {loading ? <ActivityIndicator size="small" color={danger ? '#fff' : CHAT_BG} /> : null}
            <Text style={[styles.dialogBtnText, { color: danger ? '#fff' : CHAT_BG, fontWeight: '800' }]}>
              {confirmLabel}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </AdminModal>
  );
}

/** A tappable action row for a panel. */
export function MenuRow({
  icon,
  label,
  hint,
  tone = 'default',
  loading,
  onPress,
}: {
  icon: IconName;
  label: string;
  hint?: string;
  tone?: 'default' | 'gold' | 'danger';
  loading?: boolean;
  onPress: () => void;
}) {
  const color = tone === 'danger' ? CHAT_DANGER : tone === 'gold' ? ACCENT_GOLD : TEXT_PRIMARY;
  const wellBg = tone === 'danger' ? DANGER_SOFT : tone === 'gold' ? GOLD_SOFT : 'rgba(255,255,255,0.06)';
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={loading}
      activeOpacity={0.7}
      style={styles.menuRow}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <View style={[styles.menuWell, { backgroundColor: wellBg }]}>
        {loading ? <ActivityIndicator size="small" color={color} /> : <Ionicons name={icon} size={17} color={color} />}
      </View>
      <View style={styles.menuText}>
        <Text style={[styles.menuLabel, { color }]} numberOfLines={1}>
          {label}
        </Text>
        {hint ? (
          <Text style={styles.menuHint} numberOfLines={1}>
            {hint}
          </Text>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

function Avatar({
  uri,
  seed,
  icon,
  label,
  size,
}: {
  uri?: string | null;
  seed: string;
  icon?: IconName;
  label: string;
  size: number;
}) {
  const [failed, setFailed] = useState(false);
  const clean = uri?.trim();
  useEffect(() => setFailed(false), [clean]);
  return (
    <View
      style={[
        styles.avatar,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: getAvatarColor(seed) },
      ]}
    >
      {clean && !failed ? (
        <Image source={{ uri: clean }} style={styles.avatarImage} onError={() => setFailed(true)} />
      ) : icon ? (
        <Ionicons name={icon} size={Math.round(size * 0.5)} color="#fff" />
      ) : (
        <Text style={[styles.avatarText, { fontSize: Math.round(size * 0.36) }]}>{getInitials(label)}</Text>
      )}
    </View>
  );
}

/** Avatar + name row, for member and reaction lists. */
export function PersonRow({
  id,
  name,
  avatarUri,
  subtitle,
  badge,
  trailing,
  onPress,
}: {
  id: string;
  name: string;
  avatarUri?: string | null;
  subtitle?: string;
  /** Small gold pill after the name (Admin, Moderator). */
  badge?: string;
  /** Anything on the right (an emoji, an icon). */
  trailing?: React.ReactNode;
  onPress?: () => void;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={!onPress}
      activeOpacity={0.7}
      style={styles.personRow}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={onPress ? `View ${name}'s profile` : undefined}
    >
      <Avatar uri={avatarUri} seed={id} label={name} size={38} />
      <View style={styles.personText}>
        <View style={styles.personNameRow}>
          <Text style={styles.personName} numberOfLines={1}>
            {name}
          </Text>
          {badge ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{badge}</Text>
            </View>
          ) : null}
        </View>
        {subtitle ? (
          <Text style={styles.personSub} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  // ── Panel ──
  panel: {
    width: '100%',
    flexShrink: 1,
    backgroundColor: CHAT_PANEL,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: CHAT_BORDER_STRONG,
    overflow: 'hidden',
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 52,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: CHAT_BORDER,
  },
  panelTitleWrap: { flex: 1, minWidth: 0 },
  panelTitle: { color: TEXT_PRIMARY, fontSize: 14, fontWeight: '700', letterSpacing: -0.1 },
  panelSubtitle: { color: TEXT_MUTED, fontSize: 11, marginTop: 1 },
  panelBody: { flexShrink: 1, minHeight: 0 },

  iconBtn: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  iconBtnGold: { backgroundColor: GOLD_SOFT, borderColor: GOLD_LINE },

  // ── Dialog ──
  dialog: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: CHAT_PANEL,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: CHAT_BORDER_STRONG,
    overflow: 'hidden',
  },
  dialogBody: { flexDirection: 'row', gap: 12, padding: 16, paddingBottom: 14 },
  dialogIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  dialogText: { flex: 1, minWidth: 0 },
  dialogTitle: { color: TEXT_PRIMARY, fontSize: 14.5, fontWeight: '700' },
  dialogMessage: { color: 'rgba(255,255,255,0.72)', fontSize: 12.5, lineHeight: 18, marginTop: 4 },
  dialogFooter: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 16 },
  dialogBtn: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  dialogBtnText: { color: TEXT_PRIMARY, fontSize: 13, fontWeight: '600' },

  // ── Menu row ──
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 11,
  },
  menuWell: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  menuText: { flex: 1, minWidth: 0 },
  menuLabel: { fontSize: 13.5, fontWeight: '600' },
  menuHint: { color: TEXT_MUTED, fontSize: 11, marginTop: 1 },

  // ── Avatar / person row ──
  avatar: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarImage: { width: '100%', height: '100%' },
  avatarText: { color: '#fff', fontWeight: '700' },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    minHeight: 54,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 11,
  },
  personText: { flex: 1, minWidth: 0 },
  personNameRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  personName: { flexShrink: 1, color: TEXT_PRIMARY, fontSize: 13.5, fontWeight: '600' },
  personSub: { color: TEXT_MUTED, fontSize: 11.5, marginTop: 1 },
  badge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: GOLD_SOFT,
    borderWidth: 1,
    borderColor: GOLD_LINE,
  },
  badgeText: { color: ACCENT_GOLD, fontSize: 10.5, fontWeight: '700' },
});