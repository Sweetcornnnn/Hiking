// components/chat/MessageInput.tsx
// The one composer for every chat. It owns its container (padding, top border,
// background), so screens render it directly with no wrapper.
//
// Two ways to use it:
//  - Simple (World chat): pass `onSend`. It keeps the text itself and clears it after sending.
//  - Controlled (private and group chat): pass `value`, `onChangeText` and `onSubmit`,
//    plus optional `reply` / `edit` to show the context bar above the input.
import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  CHAT_FS_BODY,
  CHAT_RADIUS_BTN,
} from '../../theme/designTokens';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';

type ContextBarProps = {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  preview: string;
  onCancel: () => void;
  cancelLabel: string;
};

function ContextBar({ icon, label, preview, onCancel, cancelLabel }: ContextBarProps) {
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.contextBar}>
      <Ionicons name={icon} size={13} color={colors.accent} />
      <View style={styles.contextText}>
        <Text style={styles.contextLabel} numberOfLines={1}>
          {label}
        </Text>
        <Text style={styles.contextPreview} numberOfLines={1}>
          {preview}
        </Text>
      </View>
      <TouchableOpacity
        onPress={onCancel}
        hitSlop={8}
        style={styles.contextClose}
        accessibilityRole="button"
        accessibilityLabel={cancelLabel}
      >
        <Ionicons name="close" size={15} color={colors.textMuted} />
      </TouchableOpacity>
    </View>
  );
}

export type MessageInputProps = {
  /** Simple mode: called with the trimmed text. The input clears itself. */
  onSend?: (text: string) => void;
  /** false shows "Sign in to chat" and disables the input. */
  allowSend?: boolean;

  /** Controlled mode: supply value + onChangeText + onSubmit. */
  value?: string;
  onChangeText?: (text: string) => void;
  onSubmit?: () => void;

  sending?: boolean;
  /** 'edit' swaps the send icon for a checkmark. */
  mode?: 'send' | 'edit';
  placeholder?: string;
  inputRef?: React.Ref<TextInput>;

  /** Who is being replied to ("Sarah", "yourself") and a preview of the message. */
  reply?: { label: string; preview: string; onCancel: () => void } | null;
  edit?: { preview: string; onCancel: () => void } | null;
};

export default function MessageInput({
  onSend,
  allowSend = true,
  value,
  onChangeText,
  onSubmit,
  sending = false,
  mode = 'send',
  placeholder,
  inputRef,
  reply = null,
  edit = null,
}: MessageInputProps) {
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const [internalText, setInternalText] = useState('');
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const controlled = value !== undefined;
  const text = controlled ? value : internalText;
  const setText = (next: string) => {
    if (controlled) onChangeText?.(next);
    else setInternalText(next);
  };

  const canSend = allowSend && !sending && text.trim().length > 0;

  const send = () => {
    if (!canSend) return;
    Animated.sequence([
      Animated.spring(scaleAnim, { toValue: 0.9, useNativeDriver: true, speed: 40 }),
      Animated.spring(scaleAnim, { toValue: 1, useNativeDriver: true, speed: 40 }),
    ]).start();

    if (controlled) {
      onSubmit?.();
    } else {
      onSend?.(text.trim());
      setInternalText('');
    }
  };

  const resolvedPlaceholder =
    placeholder ?? (allowSend ? 'Type a message…' : 'Sign in to chat');

  return (
    <View>
      {reply ? (
        <ContextBar
          icon="arrow-undo-outline"
          label={`Replying to ${reply.label}`}
          preview={reply.preview}
          onCancel={reply.onCancel}
          cancelLabel="Cancel reply"
        />
      ) : null}
      {edit ? (
        <ContextBar
          icon="create-outline"
          label="Editing message"
          preview={edit.preview}
          onCancel={edit.onCancel}
          cancelLabel="Cancel edit"
        />
      ) : null}

      <View style={styles.wrap}>
        <View style={styles.inputContainer}>
          <TextInput
            ref={inputRef}
            value={text}
            onChangeText={setText}
            placeholder={resolvedPlaceholder}
            placeholderTextColor={colors.textFaint}
            editable={allowSend && !sending}
            style={[styles.input, { color: colors.text }]}
            multiline
            maxLength={1000}
          />
          {text.length > 0 && allowSend ? (
            <TouchableOpacity
              onPress={() => setText('')}
              style={styles.clearBtn}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Clear message"
            >
              <Ionicons name="close-circle" size={15} color={colors.textFaint} />
            </TouchableOpacity>
          ) : null}
        </View>

        <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>
          <TouchableOpacity
            onPress={send}
            style={[
              styles.sendBtn,
              { backgroundColor: canSend ? colors.accent : colors.surfaceSubtle },
            ]}
            disabled={!canSend}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={mode === 'edit' ? 'Save changes' : 'Send message'}
          >
            {sending ? (
              <ActivityIndicator size="small" color={colors.background} />
            ) : (
              <Ionicons
                name={mode === 'edit' ? 'checkmark' : 'send'}
                size={14}
                color={canSend ? colors.background : colors.textFaint}
              />
            )}
          </TouchableOpacity>
        </Animated.View>
      </View>
    </View>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
  contextBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.accentSubtle,
  },
  contextText: { flex: 1, minWidth: 0 },
  contextLabel: { fontSize: 10.5, fontWeight: '700', color: colors.accent },
  contextPreview: { fontSize: 11, color: colors.textMuted, marginTop: 1 },
  contextClose: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },

  wrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: Platform.OS === 'ios' ? 8 : 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
  inputContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceSubtle,
    borderRadius: CHAT_RADIUS_BTN,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    paddingLeft: 4,
    paddingRight: 6,
    minHeight: 36,
  },
  input: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: CHAT_FS_BODY,
    lineHeight: 16,
    maxHeight: 96,
    minHeight: 34,
  },
  clearBtn: { padding: 4 },
  sendBtn: {
    width: 34,
    height: 34,
    borderRadius: CHAT_RADIUS_BTN,
    justifyContent: 'center',
    alignItems: 'center',
  },
  });
}