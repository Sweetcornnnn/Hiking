import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type KeyboardTypeOptions,
} from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import SharedToast, { type ToastHandle } from '../Toast';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';

// ─── LOGO CONTROLS (edit these) ─────────────────────────────────────────────
// size:         largest the logo is drawn (px)
// trim:         0 to 0.4. Cuts empty space ABOVE and BELOW the logo so the text
//               sits closer. Raise it to pull the words up, lower it to push them down.
// gap:          extra space between the logo and the words (px, can be negative)
export const LOGO = { size: 260, trim: 0.22, gap: -2 };
export const SERIF = Platform.select({ ios: 'Times New Roman', default: 'serif' });

function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => alive && setReduce(v)).catch(() => {});
    return () => { alive = false; };
  }, []);
  return reduce;
}

// ─── Toast ──────────────────────────────────────────────────────────────────
export type ToastType = 'error' | 'denied' | 'success';
export interface ToastConfig {
  type: ToastType;
  title: string;
  message: string;
}

export function Toast({ config, onHide }: { config: ToastConfig | null; onHide: () => void }) {
  const insets = useSafeAreaInsets();
  const toastRef = useRef<ToastHandle>(null);
  const onHideRef = useRef(onHide);

  useEffect(() => {
    onHideRef.current = onHide;
  }, [onHide]);

  useEffect(() => {
    if (!config) {
      toastRef.current?.hide();
      return;
    }

    toastRef.current?.show({
      type: config.type === 'success' ? 'success' : 'error',
      icon: config.type === 'denied' ? 'shield-outline' : undefined,
      title: config.title,
      message: config.message,
      duration: 3200,
    });

    const timer = setTimeout(() => onHideRef.current(), 3440);
    return () => clearTimeout(timer);
  }, [config]);

  return <SharedToast ref={toastRef} position="top" topOffset={insets.top + 10} widthRatio={0.92} />;
}

// ─── Backdrop: faint topographic rings ──────────────────────────────────────
function Backdrop({ cx, cy, color }: { cx: number; cy: number; color: string }) {
  const rings = [
    { w: 230, a: 0.14 },
    { w: 350, a: 0.1 },
    { w: 480, a: 0.07 },
    { w: 630, a: 0.05 },
    { w: 800, a: 0.03 },
  ];
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {rings.map((r, i) => (
        <View
          key={r.w}
          style={{
            position: 'absolute',
            left: cx - r.w / 2,
            top: cy - (r.w * 0.62) / 2,
            width: r.w,
            height: r.w * 0.62,
            borderRadius: r.w / 2,
            borderWidth: 1,
            borderColor: `${color}${Math.round(r.a * 255).toString(16).padStart(2, '0')}`,
            transform: [{ rotate: `${i % 2 === 0 ? -10 : 7}deg` }],
          }}
        />
      ))}
    </View>
  );
}

// ─── Shell: portrait, brand above the form ──────────────────────────────────
interface AuthShellProps {
  eyebrow: string;
  title: string;
  subtitle: string;
  useTopSafeAreaInset?: boolean;
  useHorizontalPadding?: boolean;
  centerWideContent?: boolean;
  /** Small extra line under the subtitle. */
  note?: string;
  /** Called when a cell of the 3 x 3 logo grid is tapped. cell is 0 to 8, left to right, top to bottom. */
  onLogoPress?: (cell: number) => void;
  /**
   * The area of the logo box that counts as "the logo", as fractions 0 to 1
   * (x0/x1 = left/right edge, y0/y1 = top/bottom edge). Only this area is
   * tappable, split into 9 real touch cells, so what you see is what you tap.
   * Set show: true to draw the grid so you can line it up with the artwork.
   */
  logoGrid?: { x0: number; x1: number; y0: number; y1: number; show?: boolean };
  toast: ToastConfig | null;
  onHideToast: () => void;
  children: ReactNode;
  footer?: ReactNode;
}

export function AuthShell({
  eyebrow,
  title,
  subtitle,
  note,
  onLogoPress,
  logoGrid,
  toast: toastConfig,
  onHideToast,
  children,
  footer,
}: AuthShellProps) {
  const { width } = useWindowDimensions();
  const colors = useThemeStore((state) => state.colors);
  const shell = React.useMemo(() => createShellStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();

  const enterBrand = useRef(new Animated.Value(0)).current;
  const enterForm = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduce) {
      enterBrand.setValue(1);
      enterForm.setValue(1);
      glow.setValue(0.5);
      return;
    }
    Animated.stagger(140, [
      Animated.timing(enterBrand, { toValue: 1, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(enterForm, { toValue: 1, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]).start();
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(glow, { toValue: 1, duration: 2400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(glow, { toValue: 0, duration: 2400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduce]);

  const logoSize = Math.round(Math.min(LOGO.size, width * 0.68));
  const logoBoxH = Math.round(logoSize * (1 - 2 * LOGO.trim));
  const glowSize = logoSize * 1.6;

  return (
    <KeyboardAvoidingView
      style={shell.root}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      {/* One scrolling column: logo and words on top, form below */}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          shell.scroll,
          { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 20 },
        ]}
      >
        <Animated.View
          style={[
            shell.brand,
            {
              opacity: enterBrand,
              transform: [{ translateY: enterBrand.interpolate({ inputRange: [0, 1], outputRange: [-12, 0] }) }],
            },
          ]}
        >
          <Backdrop cx={Math.min(width - 48, 420) / 2} cy={logoBoxH / 2} color={colors.accent} />

          <View
            style={[shell.logoWrap, { width: logoSize, height: logoBoxH, marginBottom: LOGO.gap }]}
            accessibilityRole="image"
            accessibilityLabel="Saka"
          >
            <Animated.View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: (logoSize - glowSize) / 2,
                top: (logoBoxH - glowSize) / 2,
                width: glowSize,
                height: glowSize,
                opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }),
                transform: [{ scale: glow.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1.08] }) }],
              }}
            >
              <Svg width={glowSize} height={glowSize}>
                <Defs>
                  <RadialGradient id="authGlow" cx="50%" cy="50%" r="50%">
                    <Stop offset="0%" stopColor={colors.accent} stopOpacity={0.26} />
                    <Stop offset="55%" stopColor={colors.accent} stopOpacity={0.07} />
                    <Stop offset="100%" stopColor={colors.accent} stopOpacity={0} />
                  </RadialGradient>
                </Defs>
                <Circle cx={glowSize / 2} cy={glowSize / 2} r={glowSize / 2} fill="url(#authGlow)" />
              </Svg>
            </Animated.View>
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Image
                source={require('../../../assets/images/SakaLogo.png')}
                style={{ position: 'absolute', left: 0, top: (logoBoxH - logoSize) / 2, width: logoSize, height: logoSize }}
                resizeMode="contain"
              />
            </View>
            {onLogoPress ? (
              <View
                style={{
                  position: 'absolute',
                  left: (logoGrid?.x0 ?? 0) * logoSize,
                  top: (logoGrid?.y0 ?? 0) * logoBoxH,
                  width: ((logoGrid?.x1 ?? 1) - (logoGrid?.x0 ?? 0)) * logoSize,
                  height: ((logoGrid?.y1 ?? 1) - (logoGrid?.y0 ?? 0)) * logoBoxH,
                  borderWidth: logoGrid?.show ? 1 : 0,
                  borderColor: `${colors.accent}99`,
                }}
              >
                {[0, 1, 2].map((row) => (
                  <View key={row} style={{ flex: 1, flexDirection: 'row' }}>
                    {[0, 1, 2].map((col) => {
                      const cell = row * 3 + col;
                      return (
                        <Pressable
                          key={cell}
                          onPress={() => onLogoPress(cell)}
                          style={{
                            flex: 1,
                            alignItems: 'center',
                            justifyContent: 'center',
                            borderWidth: logoGrid?.show ? StyleSheet.hairlineWidth : 0,
                            borderColor: `${colors.accent}80`,
                          }}
                        >
                          {logoGrid?.show ? (
                            <Text style={{ color: `${colors.accent}B3`, fontSize: 10, fontWeight: '700' }}>{cell}</Text>
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </View>
                ))}
              </View>
            ) : null}
          </View>

          <Text style={shell.eyebrow}>{eyebrow}</Text>
          <Text style={shell.title} accessibilityRole="header">{title}</Text>
          <Text style={shell.subtitle}>
            {subtitle}
          </Text>
          {note ? <Text style={shell.note}>{note}</Text> : null}
        </Animated.View>

        <Animated.View
          style={[
            shell.formInner,
            {
              opacity: enterForm,
              transform: [{ translateY: enterForm.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
            },
          ]}
        >
          {children}
          {footer}
        </Animated.View>
      </ScrollView>

      <Toast config={toastConfig} onHide={onHideToast} />
    </KeyboardAvoidingView>
  );
}

function createShellStyles(colors: AppThemeColors) {
  return StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background, overflow: 'hidden' },
  scroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24 },
  brand: { width: '100%', maxWidth: 420, alignItems: 'center', marginBottom: 24 },
  logoWrap: { alignItems: 'center', justifyContent: 'center' },
  eyebrow: {
    color: colors.accent,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.6,
    textAlign: 'center',
  },
  title: {
    marginTop: 6,
    color: colors.text,
    fontFamily: SERIF,
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '700',
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: 4,
    color: colors.textSecondary,
    fontSize: 14.5,
    lineHeight: 21,
    textAlign: 'center',
    paddingHorizontal: 4,
  },
  note: {
    marginTop: 8,
    color: colors.textMuted,
    fontSize: 12.5,
    textAlign: 'center',
  },
  formInner: { width: '100%', maxWidth: 420 },
  });
}

// ─── Field: compact boxed input with a small icon ───────────────────────────
interface FieldProps {
  inputRef?: React.Ref<TextInput>;
  autoComplete?: React.ComponentProps<typeof TextInput>['autoComplete'];
  returnKeyType?: 'next' | 'go' | 'done';
  onSubmitEditing?: () => void;
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  secure?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  editable?: boolean;
  /** Small icon at the left of the input. */
  icon?: keyof typeof Ionicons.glyphMap;
  /** Something on the right of the input, like a show/hide eye. */
  right?: ReactNode;
  /** Small status text on the right of the label. */
  trailing?: { text: string; color: string };
  /** Tints the border. */
  tone?: 'ok' | 'bad';
}

export function Field({
  inputRef,
  autoComplete,
  returnKeyType,
  onSubmitEditing,
  label,
  value,
  onChangeText,
  placeholder,
  secure,
  keyboardType,
  autoCapitalize = 'none',
  editable = true,
  icon,
  right,
  trailing,
  tone,
}: FieldProps) {
  const [focused, setFocused] = useState(false);
  const colors = useThemeStore((state) => state.colors);
  const fieldStyles = React.useMemo(() => createFieldStyles(colors), [colors]);
  const border =
    tone === 'ok'
      ? colors.successBorder
      : tone === 'bad'
      ? colors.dangerBorder
      : focused
      ? colors.accent
      : colors.border;

  return (
    <View style={fieldStyles.wrap}>
      <View style={fieldStyles.labelRow}>
        <Text style={[fieldStyles.label, focused && { color: colors.accent }]}>{label}</Text>
        {trailing ? (
          <Text numberOfLines={1} style={[fieldStyles.trailing, { color: trailing.color }]}>{trailing.text}</Text>
        ) : null}
      </View>
      <View style={[fieldStyles.inputRow, { borderColor: border }]}>
        {icon ? <Ionicons name={icon} size={17} color={colors.textMuted} style={fieldStyles.icon} /> : null}
        <TextInput
          ref={inputRef}
          autoComplete={autoComplete}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          submitBehavior={returnKeyType === 'next' ? 'submit' : 'blurAndSubmit'}
          style={fieldStyles.input}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.textFaint}
          secureTextEntry={secure}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoCorrect={false}
          editable={editable}
          selectionColor={colors.accent}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          accessibilityLabel={label}
        />
        {right}
      </View>
    </View>
  );
}

function createFieldStyles(colors: AppThemeColors) {
  return StyleSheet.create({
  wrap: { marginBottom: 14 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 },
  label: { color: colors.textMuted, fontSize: 11, fontWeight: '700', letterSpacing: 0.9 },
  trailing: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4, flexShrink: 1 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 50,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    backgroundColor: colors.surface,
  },
  icon: { marginRight: 10 },
  input: { flex: 1, minWidth: 0, color: colors.text, fontSize: 15, paddingVertical: 0, paddingHorizontal: 0 },
  });
}

/** The eye button that sits on the right of a password Field. */
export function EyeToggle({ shown, onPress }: { shown: boolean; onPress: () => void }) {
  const colors = useThemeStore((state) => state.colors);
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      style={{ paddingLeft: 6, paddingVertical: 4 }}
      accessibilityRole="button"
      accessibilityLabel={shown ? 'Hide password' : 'Show password'}
    >
      <Ionicons name={shown ? 'eye-off-outline' : 'eye-outline'} size={19} color={colors.textMuted} />
    </Pressable>
  );
}

/** Groups related fields. Stacked in portrait. */
export function FieldRow({ children }: { children: ReactNode }) {
  return <View>{children}</View>;
}

// ─── Button + footer ────────────────────────────────────────────────────────
export function PrimaryButton({
  label,
  loadingLabel,
  loading,
  disabled,
  onPress,
}: {
  label: string;
  loadingLabel: string;
  loading?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const off = disabled || loading;
  const colors = useThemeStore((state) => state.colors);
  const buttonStyles = React.useMemo(() => createButtonStyles(colors), [colors]);
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={loading ? loadingLabel : label}
      style={({ pressed }) => [buttonStyles.base, off && buttonStyles.off, pressed && { opacity: 0.9, transform: [{ scale: 0.985 }] }]}
    >
      <Text style={buttonStyles.text}>{loading ? loadingLabel : label}</Text>
      {loading ? (
        <ActivityIndicator size="small" color={colors.background} style={{ marginLeft: 8 }} />
      ) : (
        <Ionicons name="arrow-forward" size={17} color={colors.background} style={{ marginLeft: 8 }} />
      )}
    </Pressable>
  );
}

function createButtonStyles(colors: AppThemeColors) {
  return StyleSheet.create({
  base: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: colors.accent,
  },
  off: { opacity: 0.42 },
  text: { color: colors.background, fontSize: 15.5, fontWeight: '700', letterSpacing: 0.2 },
  });
}

export function FooterLink({ muted, link, onPress }: { muted: string; link: string; onPress: () => void }) {
  const colors = useThemeStore((state) => state.colors);
  const footerStyles = React.useMemo(() => createFooterStyles(colors), [colors]);
  return (
    <View style={footerStyles.row}>
      <Text style={footerStyles.muted}>{muted}</Text>
      <Pressable onPress={onPress} hitSlop={14} accessibilityRole="link">
        <Text style={footerStyles.link}>{link}</Text>
      </Pressable>
    </View>
  );
}

function createFooterStyles(colors: AppThemeColors) {
  return StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center', gap: 5, marginTop: 18 },
  muted: { color: colors.textMuted, fontSize: 13.5 },
  link: { color: colors.accent, fontSize: 13.5, fontWeight: '700' },
  });
}