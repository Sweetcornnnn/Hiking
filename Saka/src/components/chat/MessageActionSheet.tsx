// components/chat/MessageActionSheet.tsx
//
// Long-press menu for a message. The old sheet stacked six reactions and up to
// five 46px rows (about 330px) which doesn't fit a landscape phone. This one is
// a reaction pill with a row of action tiles under it, around 140px tall, and
// stays centered on screen. Tap outside, or the back button, to dismiss.
import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Modal,
  Pressable,
  Animated,
  Easing,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  CHAT_BORDER,
  CHAT_BORDER_STRONG,
  CHAT_DANGER,
  CHAT_PANEL,
  TEXT_PRIMARY,
} from '../../theme/designTokens';
import { REACTION_EMOJI } from '../../utils/reactionTypes';
import type { ReactionType } from '../../utils/reactionTypes';
import { FULLSCREEN_MODAL_PROPS, ModalScrim } from '../ModalScrim';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

// Order matches Meta's picker: heart, like, haha, wow, sad, angry.
const REACTIONS: ReactionType[] = ['heart', 'like', 'haha', 'wow', 'sad', 'angry'];

export type MessageActionSheetProps = {
  visible: boolean;
  isMe: boolean;
  currentReaction?: ReactionType | null;
  onClose: () => void;
  onReact: (r: ReactionType) => void;
  onReply?: () => void;
  onEdit?: () => void;
  onUnsend?: () => void;
  onCopy?: () => void;
  onReport?: () => void;
};

type Action = { key: string; icon: IconName; label: string; onPress: () => void; danger?: boolean };

export default function MessageActionSheet({
  visible,
  isMe,
  currentReaction = null,
  onClose,
  onReact,
  onReply,
  onEdit,
  onUnsend,
  onCopy,
  onReport,
}: MessageActionSheetProps) {
  const enter = useRef(new Animated.Value(0)).current;
  const emojiAnims = useRef(REACTIONS.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    if (visible) {
      enter.setValue(0);
      emojiAnims.forEach((v) => v.setValue(0));
      Animated.timing(enter, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
      Animated.stagger(
        30,
        emojiAnims.map((v) =>
          Animated.spring(v, { toValue: 1, speed: 18, bounciness: 9, useNativeDriver: true })
        )
      ).start();
    } else {
      Animated.timing(enter, { toValue: 0, duration: 120, useNativeDriver: true }).start();
    }
  }, [visible, enter, emojiAnims]);

  const actions: Action[] = [];
  if (onReply) actions.push({ key: 'reply', icon: 'arrow-undo-outline', label: 'Reply', onPress: onReply });
  if (onCopy) actions.push({ key: 'copy', icon: 'copy-outline', label: 'Copy', onPress: onCopy });
  if (isMe && onEdit) actions.push({ key: 'edit', icon: 'create-outline', label: 'Edit', onPress: onEdit });
  if (isMe && onUnsend)
    actions.push({ key: 'unsend', icon: 'trash-outline', label: 'Unsend', onPress: onUnsend, danger: true });
  if (!isMe && onReport)
    actions.push({ key: 'report', icon: 'flag-outline', label: 'Report', onPress: onReport, danger: true });

  const translateY = enter.interpolate({ inputRange: [0, 1], outputRange: [14, 0] });

  return (
    <Modal {...FULLSCREEN_MODAL_PROPS} visible={visible} animationType="none" onRequestClose={onClose}>
      <ModalScrim color="rgba(4,8,13,0.6)" />
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close message options" />

      <View style={styles.layout} pointerEvents="box-none">
        <Animated.View style={{ opacity: enter, transform: [{ translateY }], alignItems: 'center', gap: 8 }}>
          {/* Reactions */}
          <View style={styles.reactionPill}>
            {REACTIONS.map((r, i) => {
              const active = currentReaction === r;
              return (
                <Animated.View
                  key={r}
                  style={{
                    opacity: emojiAnims[i],
                    transform: [
                      { scale: emojiAnims[i].interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) },
                    ],
                  }}
                >
                  <TouchableOpacity
                    onPress={() => onReact(r)}
                    style={[styles.reactionBtn, active && styles.reactionBtnActive]}
                    activeOpacity={0.75}
                    hitSlop={3}
                    accessibilityRole="button"
                    accessibilityLabel={`React with ${r}`}
                    accessibilityState={{ selected: active }}
                  >
                    <Text style={styles.reactionEmoji}>{REACTION_EMOJI[r]}</Text>
                  </TouchableOpacity>
                </Animated.View>
              );
            })}
          </View>

          {/* Actions */}
          {actions.length > 0 ? (
            <View style={styles.actionCard}>
              {actions.map((a) => (
                <TouchableOpacity
                  key={a.key}
                  onPress={a.onPress}
                  style={styles.tile}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={a.label}
                >
                  <View style={[styles.tileIcon, a.danger && styles.tileIconDanger]}>
                    <Ionicons name={a.icon} size={19} color={a.danger ? CHAT_DANGER : TEXT_PRIMARY} />
                  </View>
                  <Text style={[styles.tileLabel, a.danger && { color: CHAT_DANGER }]}>{a.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  layout: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },

  reactionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 6,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: CHAT_PANEL,
    borderWidth: 1,
    borderColor: CHAT_BORDER_STRONG,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 18,
    elevation: 14,
  },
  reactionBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reactionBtnActive: {
    backgroundColor: 'rgba(201,169,110,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(201,169,110,0.45)',
  },
  reactionEmoji: { fontSize: 24, lineHeight: 28 },

  actionCard: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 4,
    padding: 6,
    borderRadius: 16,
    backgroundColor: CHAT_PANEL,
    borderWidth: 1,
    borderColor: CHAT_BORDER,
    borderTopColor: CHAT_BORDER_STRONG,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 12,
  },
  tile: {
    width: 78,
    alignItems: 'center',
    gap: 5,
    paddingVertical: 8,
    borderRadius: 12,
  },
  tileIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  tileIconDanger: { backgroundColor: 'rgba(224,112,112,0.12)' },
  tileLabel: { color: TEXT_PRIMARY, fontSize: 12, fontWeight: '600' },
});