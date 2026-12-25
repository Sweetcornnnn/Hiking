import React, { useMemo } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FULLSCREEN_MODAL_PROPS, ModalScrim } from './ModalScrim';
import { type AppThemeColors, useThemeStore } from '../theme/appTheme';

interface OfflineActionModalProps {
  visible: boolean;
  message: string;
  retrying?: boolean;
  onRetry: () => void;
  onDismiss: () => void;
}

export default function OfflineActionModal({
  visible,
  message,
  retrying = false,
  onRetry,
  onDismiss,
}: OfflineActionModalProps) {
  const colors = useThemeStore((state) => state.colors);
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <Modal
      {...FULLSCREEN_MODAL_PROPS}
      visible={visible}
      animationType="fade"
      onRequestClose={onDismiss}
    >
      <View style={styles.root}>
        <ModalScrim />
        <Pressable style={StyleSheet.absoluteFill} onPress={onDismiss} />
        <View style={styles.card}>
          <View style={styles.icon}>
            <Ionicons name="cloud-offline-outline" size={24} color={colors.accent} />
          </View>
          <Text style={styles.title} accessibilityRole="header">You’re offline</Text>
          <Text style={styles.message}>{message}</Text>
          <Pressable
            onPress={onRetry}
            disabled={retrying}
            style={[styles.retryButton, retrying && styles.disabledButton]}
            accessibilityRole="button"
          >
            {retrying ? (
              <ActivityIndicator size="small" color={colors.background} />
            ) : (
              <Text style={styles.retryText}>Try again</Text>
            )}
          </Pressable>
          <Pressable
            onPress={onDismiss}
            disabled={retrying}
            style={styles.dismissButton}
            accessibilityRole="button"
          >
            <Text style={styles.dismissText}>Not now</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    root: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
    card: {
      width: '100%',
      maxWidth: 380,
      alignItems: 'center',
      padding: 24,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 14 },
      shadowOpacity: 0.5,
      shadowRadius: 28,
      elevation: 24,
    },
    icon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', marginBottom: 14, backgroundColor: colors.accentSubtle },
    title: { color: colors.text, fontSize: 19, fontWeight: '800', textAlign: 'center' },
    message: { color: colors.textSecondary, fontSize: 13, lineHeight: 20, textAlign: 'center', marginTop: 9, marginBottom: 20 },
    retryButton: { minHeight: 46, width: '100%', alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.accent },
    disabledButton: { opacity: 0.7 },
    retryText: { color: colors.background, fontSize: 14, fontWeight: '800' },
    dismissButton: { paddingHorizontal: 18, paddingVertical: 12, marginTop: 4 },
    dismissText: { color: colors.textSecondary, fontSize: 13, fontWeight: '600' },
  });
}
