// components/chat/ChatPaneHeader.tsx
// One header for every chat pane (World, private conversation, group).
// Same metrics as Manager's panel header: 52px tall, hairline bottom border.
import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';
import { getAvatarColor, getInitials } from '../../utils/colors';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export type ChatHeaderAvatar = {
  /** Profile or group picture. Falls back to the icon or initials if missing or broken. */
  uri?: string | null;
  /** Name used for the initials fallback. */
  label?: string;
  /** Seed for the fallback background color (user or group id). */
  seed?: string;
  /** Icon shown instead of initials. With a seed it sits on the seeded color; without, on a gold tint. */
  icon?: IconName;
};

/** Small square icon button used in the header (close, back, menu). */
export function ChatHeaderButton({
  icon,
  label,
  onPress,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
}) {
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  return (
    <TouchableOpacity
      onPress={onPress}
      style={styles.iconBtn}
      hitSlop={8}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Ionicons name={icon} size={16} color={colors.text} />
    </TouchableOpacity>
  );
}

function HeaderAvatar({ avatar }: { avatar: ChatHeaderAvatar }) {
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const [failed, setFailed] = useState(false);
  const uri = avatar.uri?.trim();

  useEffect(() => {
    setFailed(false);
  }, [uri]);

  const showImage = !!uri && !failed;
  const tinted = !showImage && !!avatar.icon && !avatar.seed;
  const backgroundColor = tinted
    ? colors.accentSubtle
    : getAvatarColor(avatar.seed ?? '');

  return (
    <View style={[styles.avatar, { backgroundColor }, tinted && styles.avatarTinted]}>
      {showImage ? (
        <Image source={{ uri }} style={styles.avatarImage} onError={() => setFailed(true)} />
      ) : avatar.icon ? (
        <Ionicons name={avatar.icon} size={16} color={tinted ? colors.accent : '#fff'} />
      ) : (
        <Text style={styles.avatarText}>{getInitials(avatar.label ?? '?')}</Text>
      )}
    </View>
  );
}

export default function ChatPaneHeader({
  title,
  subtitle,
  statusColor,
  avatar,
  leadingIcon,
  leadingLabel,
  onPressLeading,
  onPressTitle,
  right,
}: {
  title: string;
  subtitle?: string;
  /** Color of the small dot before the subtitle (online / offline). Omit for no dot. */
  statusColor?: string;
  avatar?: ChatHeaderAvatar;
  /** Icon of the leading button, usually "close" in the split view. Omit for no button. */
  leadingIcon?: IconName;
  leadingLabel?: string;
  onPressLeading?: () => void;
  /** Makes the avatar and title tappable (open profile, members). */
  onPressTitle?: () => void;
  right?: React.ReactNode;
}) {
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const identity = (
    <>
      {avatar ? <HeaderAvatar avatar={avatar} /> : null}
      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <View style={styles.subtitleRow}>
            {statusColor ? <View style={[styles.dot, { backgroundColor: statusColor }]} /> : null}
            <Text style={styles.subtitle} numberOfLines={1}>
              {subtitle}
            </Text>
          </View>
        ) : null}
      </View>
    </>
  );

  return (
    <View style={styles.header}>
      {leadingIcon && onPressLeading ? (
        <ChatHeaderButton
          icon={leadingIcon}
          label={leadingLabel ?? 'Back'}
          onPress={onPressLeading}
        />
      ) : null}

      {onPressTitle ? (
        <TouchableOpacity
          style={styles.identity}
          onPress={onPressTitle}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={`View ${title}`}
        >
          {identity}
        </TouchableOpacity>
      ) : (
        <View style={styles.identity}>{identity}</View>
      )}

      {right ?? null}
    </View>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 52,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.background,
  },
  iconBtn: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  identity: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarTinted: { borderWidth: 1, borderColor: colors.accentBorder },
  avatarImage: { width: '100%', height: '100%' },
  avatarText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  text: { flex: 1, minWidth: 0 },
  title: { color: colors.text, fontSize: 13, fontWeight: '700', letterSpacing: -0.1 },
  subtitleRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 1 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  subtitle: { flexShrink: 1, color: colors.textMuted, fontSize: 10.5 },
  });
}