import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FULLSCREEN_MODAL_PROPS, ModalScrim } from '../ModalScrim';
import {
  CHAT_FS_LABEL,
  CHAT_FS_META,
  CHAT_FS_TITLE,
  CHAT_RADIUS_BTN,
  CHAT_RADIUS_CARD,
} from '../../theme/designTokens';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';

const REPORT_REASONS = [
  'Spam',
  'Harassment or bullying',
  'Hate speech',
  'Scam or fraud',
  'Other',
] as const;

type ChatReportModalProps = {
  visible: boolean;
  messagePreview?: string;
  onClose: () => void;
  onSubmit: (reason: string) => Promise<void>;
};

export default function ChatReportModal({
  visible,
  messagePreview,
  onClose,
  onSubmit,
}: ChatReportModalProps) {
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const [selectedReason, setSelectedReason] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { height } = useWindowDimensions();

  useEffect(() => {
    if (visible) {
      setSelectedReason(null);
      setSubmitting(false);
      setSubmitted(false);
      setError(null);
    }
  }, [visible]);

  const submit = async () => {
    if (!selectedReason || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(selectedReason);
      setSubmitted(true);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Unable to send this report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      {...FULLSCREEN_MODAL_PROPS}
      visible={visible}
      animationType="fade"
      onRequestClose={onClose}
    >
      <ModalScrim />
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      <View style={styles.centered} pointerEvents="box-none">
        <View style={[styles.card, { maxHeight: Math.min(height - 40, 440) }]}>
          <View style={styles.leftPanel}>
            <View style={styles.headerIcon}>
              <Ionicons
                name={submitted ? 'checkmark-circle-outline' : 'flag-outline'}
                size={22}
                color={submitted ? colors.success : colors.accent}
              />
            </View>
            <Text style={styles.kicker}>SAKA COMMUNITY</Text>
            <Text style={styles.title}>
              {submitted ? 'Report received' : 'Report this message'}
            </Text>
            <Text style={styles.description}>
              {submitted
                ? 'An administrator will review this message.'
                : 'Choose the reason that best describes the issue.'}
            </Text>
            {messagePreview && !submitted ? (
              <View style={styles.preview}>
                <Text style={styles.previewLabel}>MESSAGE</Text>
                <Text style={styles.previewText} numberOfLines={3}>{messagePreview}</Text>
              </View>
            ) : null}
          </View>

          <View style={styles.rightPanel}>
            {submitted ? (
              <View style={styles.successPanel}>
                <Text style={styles.successTitle}>Thank you for letting us know.</Text>
              </View>
            ) : (
              <View style={styles.reasonPanel}>
                <Text style={styles.reasonLabel}>REASON FOR REPORT</Text>
                <View style={styles.reasonList}>
                  {REPORT_REASONS.map((reason, index) => {
                    const selected = selectedReason === reason;
                    return (
                      <TouchableOpacity
                        key={reason}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        onPress={() => setSelectedReason(reason)}
                        activeOpacity={0.75}
                        style={[styles.reasonRow, selected && styles.reasonRowSelected]}
                      >
                        <View style={[styles.reasonNumber, selected && styles.reasonNumberSelected]}>
                          <Text style={[styles.reasonNumberText, selected && styles.reasonNumberTextSelected]}>
                            {index + 1}
                          </Text>
                        </View>
                        <Text style={[styles.reasonText, selected && styles.reasonTextSelected]}>
                          {reason}
                        </Text>
                        <Ionicons
                          name={selected ? 'radio-button-on' : 'radio-button-off'}
                          size={16}
                          color={selected ? colors.accent : colors.textMuted}
                        />
                      </TouchableOpacity>
                    );
                  })}
                </View>
                {error ? (
                  <View style={styles.errorPanel}>
                    <Ionicons name="alert-circle-outline" size={16} color={colors.danger} />
                    <Text style={styles.errorText}>{error}</Text>
                  </View>
                ) : null}
              </View>
            )}

            <View style={styles.actionPanel}>
              {submitted ? (
                <TouchableOpacity
                  style={[styles.submitButton, styles.doneButton]}
                  onPress={onClose}
                  activeOpacity={0.8}
                >
                  <Text style={styles.submitButtonText}>Done</Text>
                </TouchableOpacity>
              ) : (
                <View style={styles.actions}>
                  <TouchableOpacity
                    style={styles.cancelButton}
                    onPress={onClose}
                    disabled={submitting}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.cancelText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.submitButton, (!selectedReason || submitting) && styles.submitDisabled]}
                    onPress={() => void submit()}
                    disabled={!selectedReason || submitting}
                    activeOpacity={0.8}
                  >
                    {submitting ? (
                      <ActivityIndicator size="small" color={colors.background} />
                    ) : (
                      <>
                        <Ionicons name="paper-plane-outline" size={14} color={colors.background} />
                        <Text style={styles.submitButtonText}>Send report</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  card: {
    width: '94%',
    maxWidth: 560,
    flexDirection: 'row',
    borderRadius: CHAT_RADIUS_CARD,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderTopColor: colors.accentBorder,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.4,
    shadowRadius: 28,
    elevation: 18,
    overflow: 'hidden',
  },
  leftPanel: {
    flex: 0.9,
    minWidth: 0,
    padding: 12,
    backgroundColor: colors.surface,
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  rightPanel: {
    flex: 1.2,
    minWidth: 0,
    padding: 10,
    justifyContent: 'space-between',
  },
  headerIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentSubtle,
    borderWidth: 1,
    borderColor: colors.accentBorder,
    marginBottom: 10,
  },
  kicker: {
    color: colors.accent,
    fontSize: CHAT_FS_LABEL,
    letterSpacing: 1.1,
    fontWeight: '800',
    marginBottom: 5,
  },
  title: { color: colors.text, fontSize: CHAT_FS_TITLE, lineHeight: 19, fontWeight: '800', marginBottom: 7 },
  description: {
    color: colors.textMuted,
    fontSize: CHAT_FS_META + 2,
    lineHeight: 15,
    marginBottom: 10,
  },
  preview: {
    padding: 8,
    marginTop: 2,
    borderRadius: 7,
    backgroundColor: colors.background,
    borderLeftWidth: 2,
    borderLeftColor: colors.accent,
  },
  previewLabel: {
    color: colors.accent,
    fontSize: CHAT_FS_META,
    letterSpacing: 1.2,
    fontWeight: '800',
    marginBottom: 2,
  },
  previewText: { color: colors.text, fontSize: CHAT_FS_META + 2, lineHeight: 14 },
  reasonLabel: {
    color: colors.textMuted,
    fontSize: CHAT_FS_LABEL,
    letterSpacing: 1.3,
    fontWeight: '800',
    marginBottom: 7,
  },
  reasonList: { gap: 3 },
  reasonRow: {
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 6,
    borderRadius: 7,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  reasonRowSelected: {
    borderColor: colors.accentBorder,
    backgroundColor: colors.accentSubtle,
  },
  reasonNumber: {
    width: 18,
    height: 18,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSubtle,
  },
  reasonNumberSelected: { backgroundColor: colors.accentSubtle },
  reasonNumberText: { color: colors.textMuted, fontSize: CHAT_FS_META - 1, fontWeight: '800' },
  reasonNumberTextSelected: { color: colors.accent },
  reasonText: { flex: 1, color: colors.text, fontSize: CHAT_FS_META + 2, fontWeight: '600' },
  reasonTextSelected: { color: colors.accent },
  reasonPanel: { flexShrink: 1 },
  errorPanel: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    padding: 7,
    marginTop: 7,
    borderRadius: CHAT_RADIUS_BTN,
    backgroundColor: colors.dangerSubtle,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
  },
  errorText: { flex: 1, color: colors.danger, fontSize: CHAT_FS_META + 1, lineHeight: 14 },
  actionPanel: {
    marginTop: 9,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  actions: { gap: 6 },
  doneButton: { flex: 0, width: '100%' },
  cancelButton: {
    minHeight: 30,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 7,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  cancelText: { color: colors.textMuted, fontSize: CHAT_FS_META + 2, fontWeight: '700' },
  submitButton: {
    minHeight: 34,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 7,
    backgroundColor: colors.accent,
  },
  submitDisabled: { opacity: 0.45 },
  submitButtonText: { color: colors.background, fontSize: CHAT_FS_META + 2, fontWeight: '800' },
  successPanel: { paddingVertical: 8 },
  successTitle: { color: colors.text, fontSize: CHAT_FS_TITLE, lineHeight: 19, fontWeight: '800' },
  });
}
