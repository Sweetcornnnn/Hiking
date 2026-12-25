import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../store/authStore';
import { FULLSCREEN_MODAL_PROPS, ModalScrim } from '../components/ModalScrim';
import { getAuthErrorMessage } from '../utils/authErrorMessage';
import OfflineActionModal from '../components/OfflineActionModal';
import { isConnectionError } from '../services/offlineStatusService';
import {
  AuthShell,
  EyeToggle,
  Field,
  FieldRow,
  FooterLink,
  PrimaryButton,
  type ToastConfig,
  SERIF,
} from '../components/auth/AuthKit';
import { type AppThemeColors, useThemeStore } from '../theme/appTheme';

const REQ_ITEMS = [
  { key: 'isLongEnough', label: '6+ characters' },
  { key: 'hasNumber', label: 'Number' },
  { key: 'hasUpperCase', label: 'Uppercase' },
  { key: 'hasLowerCase', label: 'Lowercase' },
  { key: 'hasSymbol', label: 'Symbol' },
] as const;

export default function SignupScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const colors = useThemeStore((state) => state.colors);
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [emailVerificationRequired, setEmailVerificationRequired] = useState(false);
  const [offlineModalVisible, setOfflineModalVisible] = useState(false);
  const [toast, setToast] = useState<ToastConfig | null>(null);
  const { signUp, isLoading } = useAuthStore();
  const phoneRef = useRef<TextInput>(null);
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);

  const getPasswordStrength = (pwd: string): { label: string; color: string; width: string } => {
    if (pwd.length === 0) return { label: '', color: 'transparent', width: '0%' };
    const met = Object.values(checkReqs(pwd)).filter(Boolean).length;
    if (met < 3) return { label: 'Weak', color: colors.danger, width: '33%' };
    if (met < 5) return { label: 'Fair', color: colors.accent, width: '66%' };
    if (pwd.length < 12) return { label: 'Good', color: colors.success, width: '80%' };
    return { label: 'Strong', color: colors.success, width: '100%' };
  };

  const checkReqs = (pwd: string) => ({
    hasNumber: /\d/.test(pwd),
    hasUpperCase: /[A-Z]/.test(pwd),
    hasLowerCase: /[a-z]/.test(pwd),
    hasSymbol: /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(pwd),
    isLongEnough: pwd.length >= 6,
  });

  const strength = getPasswordStrength(password);
  const reqs = checkReqs(password);
  const allReqsMet = Object.values(reqs).every(Boolean);
  const passwordsMatch = password === confirmPassword && password.length > 0;
  const phoneDigits = phone.replace(/\D/g, '');
  const phoneIsComplete = /^09\d{9}$/.test(phoneDigits) || /^639\d{9}$/.test(phoneDigits);
  // only flag the phone once it can no longer turn into a valid number
  const phoneIsWrong =
    !phoneIsComplete &&
    phoneDigits.length > 0 &&
    ((phoneDigits.startsWith('09') && phoneDigits.length >= 11) ||
      (phoneDigits.startsWith('639') && phoneDigits.length >= 12) ||
      !['09', '639'].some((p) => p.startsWith(phoneDigits) || phoneDigits.startsWith(p)));
  const confirmIsWrong = confirmPassword.length > 0 && !password.startsWith(confirmPassword);

  // 0 = separate chips, 1 = one full-width pill (fades/slides between the two)
  const done = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(done, {
      toValue: allReqsMet ? 1 : 0,
      duration: 380,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [allReqsMet]);

  const handleSignup = async () => {
    if (!email.trim() || !password || !confirmPassword || !name.trim() || !phone.trim()) {
      setToast({ type: 'error', title: 'Missing information', message: 'Please fill in all fields.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setToast({ type: 'error', title: 'Invalid email', message: 'Please enter a valid email address.' });
      return;
    }
    if (!phoneIsComplete) {
      setToast({ type: 'error', title: 'Invalid phone number', message: 'Enter a complete Philippine mobile number starting with 09 or +639.' });
      return;
    }
    if (password !== confirmPassword) {
      setToast({ type: 'error', title: 'Passwords do not match', message: 'Re-enter the same password in both fields.' });
      return;
    }
    if (!allReqsMet) {
      setToast({ type: 'error', title: 'Password requirements not met', message: 'Check the password requirements and try again.' });
      return;
    }
    try {
      const { error, emailVerificationRequired: verificationRequired } = await signUp(
        email.trim(),
        password,
        name.trim(),
        phone.trim()
      );
      if (error) {
        if (isConnectionError(error)) {
          setOfflineModalVisible(true);
        } else {
          setOfflineModalVisible(false);
          setToast({
            type: 'error',
            title: 'Sign up failed',
            message: getAuthErrorMessage(error, 'Could not create your account. Please try again.'),
          });
        }
      } else {
        setOfflineModalVisible(false);
        setEmailVerificationRequired(!!verificationRequired);
        setShowSuccessModal(true);
      }
    } catch (error) {
      if (isConnectionError(error)) {
        setOfflineModalVisible(true);
      } else {
        setOfflineModalVisible(false);
        setToast({
          type: 'error',
          title: 'Sign up failed',
          message: getAuthErrorMessage(error, 'Could not create your account. Please try again.'),
        });
      }
    }
  };

  return (
    <>
      <AuthShell
        eyebrow="TRAIL IS CALLING — MUSYON, SAKA!"
        title="Create account"
        useTopSafeAreaInset={false}
        useHorizontalPadding={false}
        centerWideContent
        subtitle="Start tracking your summits."
        note="Your trail. Your adventure. Your SAKA."
        toast={toast}
        onHideToast={() => setToast(null)}
        footer={
          <FooterLink muted="Already have an account?" link="Sign in" onPress={() => router.push('/Login')} />
        }
      >
        <FieldRow>
          <Field
            label="FULL NAME"
            autoComplete="name"
            returnKeyType="next"
            onSubmitEditing={() => phoneRef.current?.focus()}
            icon="person-outline"
            value={name}
            onChangeText={setName}
            placeholder="Juan dela Cruz"
            autoCapitalize="words"
            editable={!isLoading}
          />
          <Field
            label="PHONE NUMBER"
            inputRef={phoneRef}
            autoComplete="tel"
            returnKeyType="next"
            onSubmitEditing={() => emailRef.current?.focus()}
            icon="call-outline"
            value={phone}
            onChangeText={setPhone}
            placeholder="09xx xxx xxxx"
            keyboardType="phone-pad"
            editable={!isLoading}
            tone={phoneIsComplete ? 'ok' : phoneIsWrong ? 'bad' : undefined}
            trailing={
              phoneIsComplete || phoneIsWrong
                ? { text: phoneIsComplete ? '✓ Valid' : '✗ Check number', color: phoneIsComplete ? colors.success : colors.danger }
                : undefined
            }
          />
        </FieldRow>

        <Field
          label="EMAIL"
          inputRef={emailRef}
          autoComplete="email"
          returnKeyType="next"
          onSubmitEditing={() => passwordRef.current?.focus()}
          icon="mail-outline"
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          keyboardType="email-address"
          editable={!isLoading}
        />

        <FieldRow>
          <Field
            label="PASSWORD"
            inputRef={passwordRef}
            autoComplete="new-password"
            returnKeyType="next"
            onSubmitEditing={() => confirmRef.current?.focus()}
            icon="lock-closed-outline"
            value={password}
            onChangeText={setPassword}
            placeholder="••••••••"
            secure={!showPassword}
            editable={!isLoading}
            right={<EyeToggle shown={showPassword} onPress={() => setShowPassword((v) => !v)} />}
          />
          <Field
            label="CONFIRM PASSWORD"
            inputRef={confirmRef}
            autoComplete="new-password"
            returnKeyType="go"
            onSubmitEditing={() => { if (!isLoading) void handleSignup(); }}
            icon="lock-closed-outline"
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            placeholder="••••••••"
            secure={!showConfirmPassword}
            editable={!isLoading}
            tone={passwordsMatch ? 'ok' : confirmIsWrong ? 'bad' : undefined}
            trailing={
              passwordsMatch || confirmIsWrong
                ? { text: passwordsMatch ? '✓ Match' : '✗ No match', color: passwordsMatch ? colors.success : colors.danger }
                : undefined
            }
            right={<EyeToggle shown={showConfirmPassword} onPress={() => setShowConfirmPassword((v) => !v)} />}
          />
        </FieldRow>

        {/* Password rules: chips light up green; when all are met they melt into one full-width pill */}
        <View accessibilityLabel="Password requirements">
          <Animated.View
            style={[
              styles.chips,
              {
                opacity: done.interpolate({ inputRange: [0, 0.6], outputRange: [1, 0], extrapolate: 'clamp' }),
                transform: [{ scale: done.interpolate({ inputRange: [0, 1], outputRange: [1, 0.92] }) }],
              },
            ]}
          >
            {REQ_ITEMS.map((item) => {
              const met = reqs[item.key];
              return (
                <View key={item.key} style={[styles.chip, met && styles.chipMet]}>
                  <Text style={[styles.chipText, met && styles.chipTextMet]}>{item.label}</Text>
                </View>
              );
            })}
          </Animated.View>

          <Animated.View
            pointerEvents="none"
            style={[
              styles.pillWrap,
              {
                opacity: done.interpolate({ inputRange: [0.4, 1], outputRange: [0, 1], extrapolate: 'clamp' }),
                transform: [{ scaleX: done.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }],
              },
            ]}
          >
            <View style={styles.pill}>
              <Text style={styles.pillText}>All requirements met</Text>
            </View>
          </Animated.View>
        </View>

        {password.length > 0 ? (
          <View style={styles.strengthRow}>
            <View style={styles.strengthTrack}>
              <View
                style={[styles.strengthFill, { width: strength.width as any, backgroundColor: strength.color }]}
              />
            </View>
            <Text style={[styles.strengthLabel, { color: strength.color }]}>{strength.label}</Text>
          </View>
        ) : null}

        <View style={{ height: 16 }} />

        <PrimaryButton
          label="Create Account"
          loadingLabel="Creating account…"
          loading={isLoading}
          onPress={handleSignup}
        />
      </AuthShell>

      <Modal
        {...FULLSCREEN_MODAL_PROPS}
        visible={showSuccessModal}
        animationType="fade"
        onRequestClose={() => {
          setShowSuccessModal(false);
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
              {emailVerificationRequired ? 'Verify your email' : 'Account created'}
            </Text>
            <Text style={styles.successMessage}>
              {emailVerificationRequired
                ? `We sent a verification link to ${email}. Open it to verify your email and continue to Saka.`
                : 'Your account has been created successfully. Please sign in to continue.'}
            </Text>
            <Pressable
              onPress={() => {
                setShowSuccessModal(false);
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
        visible={offlineModalVisible}
        message="Creating an account needs an internet connection. Check your connection and try again."
        retrying={isLoading}
        onRetry={() => void handleSignup()}
        onDismiss={() => setOfflineModalVisible(false)}
      />
    </>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 5, marginTop: -2 },
  pillWrap: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, justifyContent: 'center' },
  pill: {
    alignSelf: 'stretch',
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.successBorder,
    backgroundColor: colors.successSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: { color: colors.success, fontSize: 12.5, fontWeight: '700', letterSpacing: 0.3 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 26,
    paddingHorizontal: 10,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipMet: { borderColor: colors.successBorder, backgroundColor: colors.successSubtle },
  chipText: { color: colors.textMuted, fontSize: 11.5, fontWeight: '600' },
  chipTextMet: { color: colors.success },
  strengthRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  strengthTrack: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
  },
  strengthFill: { height: '100%', borderRadius: 2 },
  strengthLabel: { fontSize: 11.5, fontWeight: '700', minWidth: 44, textAlign: 'right' },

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