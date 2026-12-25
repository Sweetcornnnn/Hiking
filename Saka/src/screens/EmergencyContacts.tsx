import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import EmergencyContactFeature from '../components/emergency/EmergencyContactFeature';
import { type AppThemeColors, useThemeStore } from '../theme/appTheme';

export default function EmergencyContactsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useThemeStore((state) => state.colors);
  const styles = useMemo(() => createStyles(colors), [colors]);
  const horizontalInset = Math.max(insets.left, insets.right);

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={[styles.content, { paddingHorizontal: 18 + horizontalInset }]}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.backButton}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons name="arrow-back" size={18} color={colors.text} />
          </TouchableOpacity>
          <View style={styles.heading}>
            <Text style={styles.title}>Emergency contacts</Text>
            <Text style={styles.subtitle}>Choose who you would contact for help.</Text>
          </View>
        </View>

        <View style={styles.notice}>
          <Ionicons name="information-circle-outline" size={15} color={colors.accent} />
          <Text style={styles.noticeText}>
            Contacts are saved to your account. Admins can view them to assist in an emergency.
          </Text>
        </View>

        <View style={styles.form}>
          <EmergencyContactFeature visible />
        </View>
      </View>
    </SafeAreaView>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    content: { flex: 1, width: '100%', maxWidth: 760, alignSelf: 'center', paddingHorizontal: 18, paddingTop: 8, paddingBottom: 12 },
    header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 14 },
    backButton: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: colors.surfaceSubtle },
    heading: { flex: 1 },
    title: { color: colors.text, fontSize: 17, fontWeight: '700' },
    subtitle: { color: colors.textMuted, fontSize: 11, marginTop: 3 },
    notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 10, paddingHorizontal: 11, marginBottom: 12, borderRadius: 9, backgroundColor: colors.accentSubtle },
    noticeText: { flex: 1, color: colors.textSecondary, fontSize: 10, lineHeight: 15 },
    form: { flex: 1, minHeight: 0, paddingTop: 4, borderTopWidth: 1, borderTopColor: colors.borderSubtle },
  });
}
