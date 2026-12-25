import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../store/authStore';
import { supabase } from '../lib/supabase';
import { getAuthErrorMessage } from '../utils/authErrorMessage';
import OfflineActionModal from '../components/OfflineActionModal';
import { FULLSCREEN_MODAL_PROPS, ModalScrim } from '../components/ModalScrim';
import { isConnectionError } from '../services/offlineStatusService';
import {
  AuthShell,
  EyeToggle,
  Field,
  FieldRow,
  FooterLink,
  PrimaryButton,
  SERIF,
  type ToastConfig,
} from '../components/auth/AuthKit';
import { type AppThemeColors, useThemeStore } from '../theme/appTheme';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const colors = useThemeStore((state) => state.colors);
  const styles = useMemo(() => createStyles(colors), [colors]);
  const params = useLocalSearchParams<{ reset?: string }>();
  const { resetPassword } = useAuthStore();
  const [mode, setMode] = useState<'request' | 'reset'>(
    params.reset === '1' ? 'reset' : 'request',
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [offlineAction, setOfflineAction] = useState<'request' | 'update' | null>(null);
  const [toast, setToast] = useState<ToastConfig | null>(null);
  const [isUpdated, setIsUpdated] = useState(false);
  const [showResetLinkModal, setShowResetLinkModal] = useState(false);
  const confirmRef = useRef<TextInput>(null);
  const redirectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((type: ToastConfig['type'], title: string, message: string) => {
    setToast({ type, title, message });
  }, []);

  useEffect(() => {
    return () => {
      if (redirectTimer.current) clearTimeout(redirectTimer.current);
    };
  }, []);

  // Shows the green toast, then heads back to Login.
  const showSuccessToast = (title: string, message: string) => {
    setToast({ type: 'success', title, message });
    if (redirectTimer.current) clearTimeout(redirectTimer.current);
    redirectTimer.current = setTimeout(() => {
      router.replace('/Login');
    }, 2600);
  };

  useEffect(() => {
    if (mode !== 'reset') return;
    let cancelled = false;

    supabase.auth.getSession().then(({ data: { session }, error }) => {
      if (cancelled) return;
      if (error) {
        showToast(
          'error',
          'Connection problem',
          getAuthErrorMessage(error, 'Could not verify the reset link. Please try again.'),
        );
        return;
      }
      if (!session) {
        setMode('request');
        showToast(
          'error',
          'Link expired',
          'Your reset link is invalid or has expired. Please request a new one.',
        );
      }
    }).catch((error: unknown) => {
      if (cancelled) return;
      showToast(
        'error',
        'Could not verify reset link',
        getAuthErrorMessage(error, 'Please try again.'),
      );
    });

    return () => {
      cancelled = true;
    };
  }, [mode, showToast]);

  const handleRequestReset = async () => {
    if (!email.trim()) {
      showToast('error', 'Email required', 'Please enter your email address.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      showToast('error', 'Invalid email', 'Please enter a valid email address.');
      return;
    }

    setIsLoading(true);
    try {
      const result = await resetPassword(email.trim().toLowerCase());
      if (!result.success) {
        throw new Error(result.error || 'Unable to send reset link');
      }

      setIsLoading(false);
      setOfflineAction(null);
      setShowResetLinkModal(true);
    } catch (error: any) {
      setIsLoading(false);
      if (isConnectionError(error)) {
        setOfflineAction('request');
      } else {
        setOfflineAction(null);
        showToast(
          'error',
          'Reset link not sent',
          getAuthErrorMessage(error, 'Could not send the reset link. Please try again.'),
        );
      }
    }
  };

  const handleUpdatePassword = async () => {
    if (password.length < 6) {
      showToast('error', 'Weak password', 'Use at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      showToast('error', 'Passwords do not match', 'Re-enter the same password in both fields.');
      return;
    }

    setIsLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        if (isConnectionError(error)) {
          setOfflineAction('update');
        } else {
          setOfflineAction(null);
          showToast(
            'error',
            'Update failed',
            getAuthErrorMessage(error, 'Could not update your password. Please try again.'),
          );
        }
        return;
      }

      await supabase.auth.signOut();
      setOfflineAction(null);
      setIsUpdated(true);
      showSuccessToast(
        'Password updated',
        'You can now sign in with your new password.',
      );
    } catch (error) {
      if (isConnectionError(error)) {
        setOfflineAction('update');
      } else {
        setOfflineAction(null);
        showToast(
          'error',
          'Update failed',
          getAuthErrorMessage(error, 'Could not update your password. Please try again.'),
        );
      }
    } finally {
      setIsLoading(false);
    }
  };

  const passwordsMatch = password === confirmPassword && password.length > 0;
  const confirmIsWrong = confirmPassword.length > 0 && !password.startsWith(confirmPassword);
  const isReset = mode === 'reset';

  return (
    <>
      <AuthShell
        eyebrow="ACCOUNT RECOVERY"
        title={isReset ? 'New password' : 'Forgot password'}
        useTopSafeAreaInset={false}
        useHorizontalPadding={false}
        centerWideContent
        subtitle={
          isReset
            ? 'Choose a strong password to secure your account.'
            : 'We’ll send a secure recovery link to your email.'
        }
        note={
          isReset
            ? 'Pick at least 6 characters. Avoid reusing old passwords.'
            : 'Use the link in your inbox to continue the reset.'
        }
        toast={toast}
        onHideToast={() => setToast(null)}
        footer={<FooterLink muted="Remembered it?" link="Back to Login" onPress={() => router.replace('/Login')} />}
      >
        {!isReset ? (
          <>
            <Field
              label="EMAIL"
              autoComplete="email"
              returnKeyType="go"
              onSubmitEditing={() => { if (!isLoading) void handleRequestReset(); }}
              icon="mail-outline"
              value={email}
              onChangeText={setEmail}
              placeholder="Enter your email"
              keyboardType="email-address"
              autoCapitalize="none"
              editable={!isLoading}
            />

            <PrimaryButton
              label="Send Reset Link"
              loadingLabel="Sending link…"
              loading={isLoading}
              disabled={!email.trim()}
              onPress={handleRequestReset}
            />
          </>
        ) : (
          <>
            <FieldRow>
              <Field
                label="NEW PASSWORD"
                autoComplete="new-password"
                returnKeyType="next"
                onSubmitEditing={() => confirmRef.current?.focus()}
                icon="lock-closed-outline"
                value={password}
                onChangeText={setPassword}
                placeholder="At least 6 characters"
                secure={!showPassword}
                editable={!isLoading}
                right={<EyeToggle shown={showPassword} onPress={() => setShowPassword((v) => !v)} />}
              />
              <Field
                label="CONFIRM PASSWORD"
                inputRef={confirmRef}
                autoComplete="new-password"
                returnKeyType="go"
                onSubmitEditing={() => { if (!isLoading && !isUpdated) void handleUpdatePassword(); }}
                icon="lock-closed-outline"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                placeholder="Re-enter password"
                secure={!showPassword}
                editable={!isLoading}
                tone={passwordsMatch ? 'ok' : confirmIsWrong ? 'bad' : undefined}
                trailing={
                  passwordsMatch || confirmIsWrong
                    ? { text: passwordsMatch ? '✓ Match' : '✗ No match', color: passwordsMatch ? colors.success : colors.danger }
                    : undefined
                }
              />
            </FieldRow>

            <PrimaryButton
              label="Update Password"
              loadingLabel="Updating…"
              loading={isLoading}
              disabled={isUpdated || !password || !confirmPassword}
              onPress={handleUpdatePassword}
            />
          </>
        )}
      </AuthShell>

      <Modal
        {...FULLSCREEN_MODAL_PROPS}
        visible={showResetLinkModal}
        animationType="fade"
        onRequestClose={() => {
          setShowResetLinkModal(false);
          router.replace('/Login');
        }}
      >
        <View style={styles.overlay}>
          <ModalScrim color="rgba(4,8,13,0.72)" />
          <View style={[styles.successCard, { width: Math.min(width - 48, 340) }]}>
            <View style={styles.successRing}>
              <View style={styles.successCircle}>
                <Ionicons name="checkmark" size={26} color={colors.success} />
              </View>
            </View>
            <Text style={styles.successTitle} accessibilityRole="header">
              Reset link sent
            </Text>
            <Text style={styles.successMessage}>
              We sent a secure password-reset link to {email.trim()}. Open it and follow the instructions to reset your password.
            </Text>
            <Pressable
              onPress={() => {
                setShowResetLinkModal(false);
                router.replace('/Login');
              }}
              style={({ pressed }) => [styles.successButton, pressed && { opacity: 0.88, transform: [{ scale: 0.98 }] }]}
              accessibilityRole="button"
            >
              <Text style={styles.successButtonText}>Go to sign in</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <OfflineActionModal
        visible={offlineAction !== null}
        message={offlineAction === 'update'
          ? 'Updating your password needs an internet connection. Connect and try again.'
          : 'Sending a password reset link needs an internet connection. Connect and try again.'}
        retrying={isLoading}
        onRetry={() => {
          if (offlineAction === 'update') {
            void handleUpdatePassword();
          } else {
            void handleRequestReset();
          }
        }}
        onDismiss={() => setOfflineAction(null)}
      />
    </>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  successCard: {
    alignItems: 'center',
    paddingTop: 28,
    paddingBottom: 22,
    paddingHorizontal: 22,
    borderRadius: 24,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.5,
    shadowRadius: 28,
    elevation: 24,
  },
  successRing: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.successSubtle,
    borderWidth: 1,
    borderColor: colors.successBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  successCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: colors.successSubtle,
    borderWidth: 1.5,
    borderColor: colors.successBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  successTitle: {
    marginTop: 16,
    color: colors.text,
    fontFamily: SERIF,
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '700',
    textAlign: 'center',
  },
  successMessage: {
    marginTop: 6,
    color: colors.textSecondary,
    fontSize: 14.5,
    lineHeight: 21,
    textAlign: 'center',
  },
  successButton: {
    alignSelf: 'stretch',
    height: 50,
    marginTop: 20,
    borderRadius: 25,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  successButtonText: { color: colors.background, fontSize: 15.5, fontWeight: '800' },
  });
}