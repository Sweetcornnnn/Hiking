import React, { useEffect, useRef } from 'react';
import {
  Animated,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';

type ChatLoadingSkeletonProps = {
  variant: 'messages' | 'conversations';
  /** In the split view the pane header is drawn by the screen, so the list skeleton skips its own heading. */
  embedded?: boolean;
};

type PercentWidth = `${number}%`;

const MESSAGE_ROWS: {
  own: boolean;
  width: PercentWidth;
  first: PercentWidth;
  second: PercentWidth;
}[] = [
  { own: false, width: '72%', first: '46%', second: '82%' },
  { own: true, width: '58%', first: '78%', second: '52%' },
  { own: false, width: '66%', first: '62%', second: '88%' },
  { own: true, width: '48%', first: '74%', second: '42%' },
  { own: false, width: '76%', first: '54%', second: '90%' },
];

function SkeletonBone({
  opacity,
  style,
}: {
  opacity: Animated.Value;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  return <Animated.View style={[styles.bone, { opacity }, style]} />;
}

export default function ChatLoadingSkeleton({ variant, embedded = false }: ChatLoadingSkeletonProps) {
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const opacity = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.9, duration: 850, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.45, duration: 850, useNativeDriver: true }),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, [opacity]);

  if (variant === 'conversations') {
    return (
      <View style={styles.conversationsContainer} accessibilityLabel="Loading chats">
        {!embedded && (
          <View style={styles.conversationsHeading}>
            <View style={styles.headingText}>
              <SkeletonBone opacity={opacity} style={styles.titleBone} />
              <SkeletonBone opacity={opacity} style={styles.subtitleBone} />
            </View>
            <SkeletonBone opacity={opacity} style={styles.actionBone} />
          </View>
        )}
        <SkeletonBone opacity={opacity} style={styles.searchBone} />
        {Array.from({ length: 6 }, (_, index) => (
          <View key={index} style={styles.conversationRow}>
            <SkeletonBone opacity={opacity} style={styles.conversationAvatar} />
            <View style={styles.conversationText}>
              <SkeletonBone opacity={opacity} style={styles.conversationTitleBone} />
              <SkeletonBone opacity={opacity} style={styles.conversationPreviewBone} />
            </View>
            <SkeletonBone opacity={opacity} style={styles.timeBone} />
          </View>
        ))}
      </View>
    );
  }

  return (
    <View style={styles.messagesContainer} accessibilityLabel="Loading chat messages">
      <View style={styles.messageHeader}>
        <SkeletonBone opacity={opacity} style={styles.headerAvatar} />
        <View style={styles.headingText}>
          <SkeletonBone opacity={opacity} style={styles.messageTitleBone} />
          <SkeletonBone opacity={opacity} style={styles.messageSubtitleBone} />
        </View>
        <SkeletonBone opacity={opacity} style={styles.headerActionBone} />
      </View>
      <View style={styles.messageList}>
        {MESSAGE_ROWS.map((row, index) => (
          <View
            key={index}
            style={[styles.messageRow, row.own && styles.ownMessageRow]}
          >
            {!row.own && <SkeletonBone opacity={opacity} style={styles.messageAvatar} />}
            <View
              style={[
                styles.messageBubble,
                row.own && styles.ownMessageBubble,
                { width: row.width },
              ]}
            >
              <SkeletonBone opacity={opacity} style={{ width: row.first, height: 7 }} />
              <SkeletonBone opacity={opacity} style={{ width: row.second, height: 7 }} />
              <SkeletonBone opacity={opacity} style={styles.messageTimeBone} />
            </View>
          </View>
        ))}
      </View>
      <View style={styles.composer}>
        <SkeletonBone opacity={opacity} style={styles.inputBone} />
        <SkeletonBone opacity={opacity} style={styles.sendBone} />
      </View>
    </View>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
  bone: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: 6,
  },
  conversationsContainer: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: 14,
    paddingTop: 14,
  },
  conversationsHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  headingText: { flex: 1, gap: 8 },
  titleBone: { width: 112, height: 16 },
  subtitleBone: { width: 164, height: 9 },
  actionBone: { width: 76, height: 30, borderRadius: 9 },
  searchBone: {
    height: 38,
    borderRadius: 10,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 8,
  },
  conversationRow: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  conversationAvatar: { width: 42, height: 42, borderRadius: 21 },
  conversationText: { flex: 1, gap: 8 },
  conversationTitleBone: { width: '62%', height: 10 },
  conversationPreviewBone: { width: '88%', height: 8 },
  timeBone: { width: 32, height: 7 },
  messagesContainer: {
    flex: 1,
    backgroundColor: colors.background,
  },
  messageHeader: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerAvatar: { width: 32, height: 32, borderRadius: 16 },
  messageTitleBone: { width: 112, height: 10 },
  messageSubtitleBone: { width: 72, height: 8 },
  headerActionBone: { width: 30, height: 30, borderRadius: 9 },
  messageList: { flex: 1, justifyContent: 'flex-end', gap: 12, paddingHorizontal: 12, paddingVertical: 14 },
  messageRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  ownMessageRow: { justifyContent: 'flex-end' },
  messageAvatar: { width: 27, height: 27, borderRadius: 14 },
  messageBubble: {
    maxWidth: '82%',
    minHeight: 48,
    padding: 10,
    justifyContent: 'center',
    gap: 7,
    borderRadius: 14,
    borderBottomLeftRadius: 4,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  ownMessageBubble: {
    alignItems: 'flex-end',
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 4,
    backgroundColor: colors.accentSubtle,
  },
  messageTimeBone: { width: 26, height: 5, alignSelf: 'flex-end', marginTop: 2 },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  inputBone: { flex: 1, height: 40, borderRadius: 20 },
  sendBone: { width: 38, height: 38, borderRadius: 19 },
  });
}