// components/chat/MessageBubble.tsx
//
// Built for a phone in landscape, where height is the scarce thing:
//  - Messages from the same person within a few minutes form a "run". Only the
//    first bubble of a run shows the sender name, only the last shows the avatar,
//    and the gap inside a run is tight.
//  - The time sits inside the bubble (bottom right) instead of on its own line,
//    so a one-line message is one short row, not two.
//  - Width is a share of the pane (not the window), so bubbles never overflow
//    the split view.
//  - Your messages are a soft gold tint, other people's a neutral tint. Text is
//    always white for contrast.
import React, { memo, useEffect, useState } from 'react';
import { View, Text, Image, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CHAT_FS_BODY } from '../../theme/designTokens';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';
import { getAvatarColor, getInitials } from '../../utils/colors';
import ReactionChip from './ReactionChip';
import type { ReactionSummary } from '../../utils/reactions';
import { REACTION_EMOJI } from '../../utils/reactionTypes';
import type { ReactionType } from '../../utils/reactionTypes';

export type MessageBubbleProps = {
  content: string;
  time: string;
  isMe: boolean;

  /** Position inside a run of messages from the same sender. Both default to true (a lone message). */
  isFirstInGroup?: boolean;
  isLastInGroup?: boolean;

  isRead?: boolean;
  showReadReceipt?: boolean;
  edited?: boolean;
  deliveryStatus?: 'pending' | 'failed';

  hasReply?: boolean;
  replyCaption?: string;
  replyPreview?: string;

  reaction?: ReactionType | null;
  reactionSummaries?: ReactionSummary[];
  onPressReactions?: () => void;

  avatarUri?: string | null;
  avatarLabel?: string;
  avatarColorSeed?: string;
  /** Draw the avatar next to this bubble (other people only). */
  showAvatar?: boolean;
  /** Keep the avatar's space empty when it is not drawn, so a run stays aligned. */
  reserveAvatarSpace?: boolean;
  /** Kept so existing call sites compile; no longer used. */
  avatarOffsetY?: number;
  disableAvatarLift?: boolean;

  senderName?: string;
  senderColorSeed?: string;
  /** Show the sender's name above this bubble (other people only). */
  showSenderHeader?: boolean;
  senderAvatarUrl?: string | null;

  onPressSender?: () => void;
  onPressBubble?: () => void;
  onLongPressBubble?: () => void;
};

const AVATAR = 28;
const R = 16; // outer corner radius
const R_TIGHT = 5; // corner next to a neighbouring bubble in the same run

function BubbleAvatar({
  uri,
  label,
  seed,
}: {
  uri?: string | null;
  label: string;
  seed: string;
}) {
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const [failed, setFailed] = useState(false);
  const clean = uri?.trim();
  useEffect(() => setFailed(false), [clean]);

  return (
    <View style={[styles.avatar, { backgroundColor: getAvatarColor(seed) }]}>
      {clean && !failed ? (
        <Image source={{ uri: clean }} style={styles.avatarImage} onError={() => setFailed(true)} />
      ) : (
        <Text style={styles.avatarText}>{getInitials(label)}</Text>
      )}
    </View>
  );
}

function MessageBubbleBase({
  content,
  time,
  isMe,
  isFirstInGroup = true,
  isLastInGroup = true,
  isRead = false,
  showReadReceipt = true,
  edited = false,
  deliveryStatus,
  hasReply = false,
  replyCaption = '',
  replyPreview = '',
  reaction = null,
  reactionSummaries,
  onPressReactions,
  avatarUri,
  avatarLabel = '?',
  avatarColorSeed = '',
  showAvatar = true,
  reserveAvatarSpace = false,
  senderName = '',
  senderColorSeed = '',
  showSenderHeader = false,
  onPressSender,
  onPressBubble,
  onLongPressBubble,
}: MessageBubbleProps) {
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const hasChip = !!reactionSummaries && reactionSummaries.length > 0;
  const hasLegacyReaction = !hasChip && !!reaction;
  const anyReaction = hasChip || hasLegacyReaction;

  // Corners on the side facing the avatar / edge tighten inside a run.
  const innerTop = isFirstInGroup ? R : R_TIGHT;
  const innerBottom = isLastInGroup ? R : R_TIGHT;
  const cornerStyle = isMe
    ? { borderTopRightRadius: innerTop, borderBottomRightRadius: innerBottom }
    : { borderTopLeftRadius: innerTop, borderBottomLeftRadius: innerBottom };

  const nameColor = getAvatarColor(senderColorSeed || avatarColorSeed || senderName);
  const showName = showSenderHeader && !isMe && !!senderName && isFirstInGroup;
  const drawAvatar = !isMe && showAvatar;
  const reserveSpace = !isMe && !showAvatar && reserveAvatarSpace;

  // Reserve room for the time at the end of the last line of text. The time
  // itself is absolutely positioned, so this invisible run keeps text from
  // sliding underneath it.
  const metaChars =
    time.length +
    (edited ? 7 : 0) +
    (isMe && showReadReceipt ? 3 : 0) +
    (deliveryStatus ? 3 : 0) +
    2;
  const spacer = '\u00A0'.repeat(Math.ceil(metaChars * 1.6));

  return (
    <View
      style={[
        styles.row,
        isMe ? styles.rowMe : styles.rowOther,
        { marginTop: isFirstInGroup ? 6 : 0 },
      ]}
    >
      {drawAvatar ? (
        <TouchableOpacity
          disabled={!onPressSender}
          onPress={onPressSender}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={`${avatarLabel}'s profile`}
        >
          <BubbleAvatar uri={avatarUri} label={avatarLabel} seed={avatarColorSeed || senderColorSeed} />
        </TouchableOpacity>
      ) : reserveSpace ? (
        <View style={styles.avatarSpacer} />
      ) : null}

      <View
        style={[
          styles.stack,
          isMe ? styles.stackMe : styles.stackOther,
          anyReaction && styles.stackWithReaction,
        ]}
      >
        {showName ? (
          <TouchableOpacity
            onPress={onPressSender}
            disabled={!onPressSender}
            activeOpacity={0.7}
            style={styles.nameRow}
          >
            <Text style={[styles.senderName, { color: nameColor }]} numberOfLines={1}>
              {senderName}
            </Text>
          </TouchableOpacity>
        ) : null}

        <View style={styles.bubbleWrap}>
          <TouchableOpacity
            activeOpacity={onPressBubble || onLongPressBubble ? 0.9 : 1}
            onPress={onPressBubble}
            onLongPress={onLongPressBubble}
            delayLongPress={350}
            disabled={!onPressBubble && !onLongPressBubble}
          >
            <View
              style={[
                styles.bubble,
                isMe ? styles.bubbleMe : styles.bubbleOther,
                cornerStyle,
              ]}
            >
              {hasReply ? (
                <View style={styles.quote}>
                  <View style={styles.quoteBar} />
                  <View style={styles.quoteText}>
                    {replyCaption ? (
                      <Text style={styles.quoteCaption} numberOfLines={1}>
                        {replyCaption}
                      </Text>
                    ) : null}
                    <Text style={styles.quotePreview} numberOfLines={2}>
                      {replyPreview}
                    </Text>
                  </View>
                </View>
              ) : null}

              <Text style={styles.text}>
                {content}
                <Text style={styles.spacer}>{spacer}</Text>
              </Text>

              <View style={styles.meta} pointerEvents="none">
                {edited ? <Text style={styles.metaText}>edited</Text> : null}
                <Text style={styles.metaText}>{time}</Text>
                {deliveryStatus === 'pending' ? (
                  <Ionicons name="time-outline" size={11} color={colors.accent} />
                ) : deliveryStatus === 'failed' ? (
                  <Ionicons name="alert-circle" size={12} color={colors.danger} />
                ) : isMe && showReadReceipt ? (
                  <Ionicons
                    name={isRead ? 'checkmark-done' : 'checkmark'}
                    size={12}
                    color={isRead ? colors.success : colors.textFaint}
                  />
                ) : null}
              </View>
            </View>
          </TouchableOpacity>

          {hasChip ? (
            <ReactionChip
              summaries={reactionSummaries!}
              onPress={onPressReactions ?? (() => {})}
              isMe={isMe}
            />
          ) : hasLegacyReaction ? (
            <View style={styles.reactionBadge} pointerEvents="none">
              <Text style={styles.reactionEmoji}>{REACTION_EMOJI[reaction!]}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

export const MessageBubble = memo(MessageBubbleBase);

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    alignSelf: 'stretch',
  },
  rowMe: { justifyContent: 'flex-end' },
  rowOther: { justifyContent: 'flex-start' },

  avatar: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: AVATAR / 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: { width: '100%', height: '100%' },
  avatarText: { color: '#fff', fontSize: 10.5, fontWeight: '700' },
  avatarSpacer: { width: AVATAR },

  // Share of the row, not of the window, so it holds in the split view.
  stack: { flexShrink: 1, minWidth: 0, maxWidth: '86%' },
  stackMe: { alignItems: 'flex-end' },
  stackOther: { alignItems: 'flex-start' },
  stackWithReaction: { marginBottom: 12 },

  nameRow: { marginBottom: 3, marginLeft: 4 },
  senderName: { fontSize: 11, fontWeight: '700', letterSpacing: 0.1, maxWidth: 220 },

  bubbleWrap: { position: 'relative' },
  bubble: {
    paddingTop: 7,
    paddingBottom: 7,
    paddingHorizontal: 11,
    marginVertical: 1,
    borderRadius: R,
    borderWidth: 1,
  },
  bubbleMe: {
    backgroundColor: colors.accentSubtle,
    borderColor: colors.accentBorder,
  },
  bubbleOther: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.borderSubtle,
  },

  text: {
    color: colors.text,
    fontSize: Math.max(CHAT_FS_BODY, 13),
    lineHeight: 18,
    flexShrink: 1,
  },
  spacer: { color: 'transparent' },

  meta: {
    position: 'absolute',
    right: 9,
    bottom: 5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  metaText: {
    fontSize: 10,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },

  quote: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 7,
    marginBottom: 6,
    paddingVertical: 4,
    paddingRight: 8,
    paddingLeft: 7,
    borderRadius: 8,
    backgroundColor: colors.surfaceSubtle,
  },
  quoteBar: { width: 2, borderRadius: 1, backgroundColor: colors.accent },
  quoteText: { flexShrink: 1, minWidth: 0 },
  quoteCaption: { fontSize: 10.5, fontWeight: '700', color: colors.accent },
  quotePreview: { fontSize: 11.5, lineHeight: 15, color: colors.textMuted, marginTop: 1 },

  reactionBadge: {
    position: 'absolute',
    bottom: -8,
    left: 6,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 3,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  reactionEmoji: { fontSize: 11, lineHeight: 13 },
  });
}