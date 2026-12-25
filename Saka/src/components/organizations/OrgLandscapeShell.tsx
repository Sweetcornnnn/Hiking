/**
 * Shared landscape layout + small UI kit for the organizer screens.
 * Same shell as Manager / Admin:
 *   - SIDEBAR (196px): identity, "New event", Overview / Events / Profile, Browse app + Logout.
 *   - HEADER BAR (52px): back chevron, title + subtitle, badge, action pills (<HeaderButton />).
 *   - Optional underline tabs, then the scrolling main panel.
 * Put this file at src/components/organizations/OrgLandscapeShell.tsx.
 */

import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  LayoutChangeEvent,
  Modal,
  Platform,
  RefreshControlProps,
  ScrollView,
  StatusBar,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FULLSCREEN_MODAL_PROPS, ModalScrim } from '../ModalScrim';
import AdminModal from '../../admin/AdminModal';
import Toast, { type ToastHandle } from '../Toast';
import { useAuthStore } from '../../store/authStore';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';

// ── Design tokens ───────────────────────────────────────────────────────────
function createOrgPalette(colors: AppThemeColors) {
  return {
  bgScreen:      colors.background,
  bgRail:        colors.surface,
  bgPanel:       colors.surface,
  bgSubtle:      colors.surfaceSubtle,
  border:        colors.border,
  borderSoft:    colors.borderSubtle,
  borderSubtle:  colors.borderSubtle,
  borderCtrl:    colors.border,
  borderGold:    colors.accentBorder,
  gold:          colors.accent,
  goldSoft:      colors.accentSubtle,
  green:         colors.success,
  greenSoft:     colors.successSubtle,
  borderGreen:   colors.successBorder,
  danger:        colors.danger,
  dangerSoft:    colors.dangerSubtle,
  borderDanger:  colors.dangerBorder,
  orange:        '#D9822B',
  textPrimary:   colors.text,
  textSecondary: colors.textSecondary,
  textMuted:     colors.textMuted,
  textBody:      colors.textSecondary,
  textMeta:      colors.textMuted,
  textFaint:     colors.textFaint,
  onAccent:      colors.background,
  surfaceAlt:    colors.surfaceAlt,
  radius:        12,
  radiusBtn:     10,
  radiusControl: 9,
  };
}

export type OrgPalette = ReturnType<typeof createOrgPalette>;

export function useOrgUi() {
  const colors = useThemeStore((state) => state.colors);
  const mode = useThemeStore((state) => state.mode);
  const PC = useMemo(() => createOrgPalette(colors), [colors]);
  const s = useMemo(() => createStyles(PC), [PC]);
  return { PC, s, mode };
}

export const SP = { xs: 4, sm: 6, md: 10, lg: 14, xl: 20 } as const;
export const FS = { micro: 9, small: 10, body: 11, base: 12, title: 14 } as const;
export const HIT = { top: 6, bottom: 6, left: 6, right: 6 };

/** Status colors shared by event + RSVP pills. */
export const getStatusMeta = (status: string, PC: OrgPalette) => {
  const meta: Record<string, { bg: string; text: string; label: string }> = {
    draft:     { bg: PC.goldSoft, text: PC.gold, label: 'Draft' },
    published: { bg: PC.greenSoft, text: PC.green, label: 'Published' },
    full:      { bg: 'rgba(217,130,43,0.16)', text: PC.orange, label: 'Full' },
    cancelled: { bg: PC.dangerSoft, text: PC.danger, label: 'Cancelled' },
    completed: { bg: PC.surfaceAlt, text: PC.textMuted, label: 'Completed' },
    confirmed: { bg: PC.greenSoft, text: PC.green, label: 'Confirmed' },
    pending:   { bg: PC.goldSoft, text: PC.gold, label: 'Pending' },
    waitlist:  { bg: PC.goldSoft, text: PC.gold, label: 'Waitlist' },
  };
  return meta[status] ?? { bg: PC.bgSubtle, text: PC.textMuted, label: status };
};

/*
 * Palette values are resolved from the active app theme so every organizer
 * screen and shared control updates together when the appearance changes.
 */

// ── Shell ───────────────────────────────────────────────────────────────────
export type OrgNavKey = 'overview' | 'events' | 'profile';

const SIDEBAR_W = 196;

const NAV: { key: OrgNavKey; label: string; icon: keyof typeof Ionicons.glyphMap; route: string }[] = [
  { key: 'overview', label: 'Overview', icon: 'grid-outline', route: '/organizations/Dashboard' },
  { key: 'events', label: 'Events', icon: 'calendar-outline', route: '/organizations/Events' },
  { key: 'profile', label: 'Profile', icon: 'business-outline', route: '/organizations/Profile' },
];

export interface ShellTab {
  id: string;
  label: string;
  /** Small count shown next to the label. */
  count?: number;
}

interface ShellProps {
  /** Which sidebar item is highlighted. Event screens use 'events'. */
  active?: OrgNavKey | null;
  /** Hide the sidebar (onboarding, before an organization exists). */
  bare?: boolean;
  onBack?: () => void;
  backLabel?: string;
  title: string;
  subtitle?: string;
  /** Pill shown next to the title (status, verified…). */
  badge?: React.ReactNode;
  /** Actions on the right of the header bar. Use <HeaderButton />. */
  headerRight?: React.ReactNode;
  /** Underline tabs under the header bar. */
  tabs?: ShellTab[];
  activeTab?: string;
  onTabChange?: (id: string) => void;
  refreshControl?: React.ReactElement<RefreshControlProps>;
  children: React.ReactNode;
}

export function OrgLandscapeShell({
  active = null,
  bare = false,
  onBack,
  backLabel = 'Back',
  title,
  subtitle,
  badge,
  headerRight,
  tabs,
  activeTab,
  onTabChange,
  refreshControl,
  children,
}: ShellProps) {
  const { PC, s, mode } = useOrgUi();
  const router = useRouter();
  const { signOut, clearError } = useAuthStore();
  const [logoutOpen, setLogoutOpen] = useState(false);
  const toastRef = useRef<ToastHandle>(null);

  const goTo = (item: (typeof NAV)[number]) => {
    if (item.key === active) return;
    router.replace(item.route as any);
  };

  const confirmLogout = async () => {
    setLogoutOpen(false);
    try {
      clearError();
      await signOut();
      const logoutError = useAuthStore.getState().error;
      if (logoutError) {
        toastRef.current?.show({ type: 'error', title: 'Sign out failed', message: logoutError });
        return;
      }
      router.replace('/Login');
    } catch (e: unknown) {
      toastRef.current?.show({
        type: 'error',
        title: 'Sign out failed',
        message: e instanceof Error ? e.message : 'Unable to sign out. Please try again.',
      });
    }
  };

  return (
    <SafeAreaView style={s.screen} edges={['top', 'bottom']}>
      <StatusBar barStyle={mode === 'light' ? 'dark-content' : 'light-content'} translucent backgroundColor="transparent" />

      <View style={s.shell}>
        {/* ── SIDEBAR: navigation only ─────────────────────────────────── */}
        {!bare ? (
          <View style={s.sidebar}>
            <View style={s.sbHeader}>
              <View style={s.brandIcon}>
                <Ionicons name="business-outline" size={15} color={PC.gold} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.sbTitle} numberOfLines={1}>Organizer</Text>
                <View style={s.statusRow}>
                  <View style={s.statusDot} />
                  <Text style={s.statusText}>Signed in</Text>
                </View>
              </View>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={s.navContent}
              bounces={false}
            >
              <TouchableOpacity
                style={s.sbNewBtn}
                onPress={() => router.push('/organizations/CreateEvent' as any)}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Create event"
              >
                <Ionicons name="add" size={15} color={PC.onAccent} />
                <Text style={s.sbNewText}>New event</Text>
              </TouchableOpacity>

              {NAV.map((item) => {
                const on = item.key === active;
                return (
                  <TouchableOpacity
                    key={item.key}
                    style={[s.navItem, on && s.navItemActive]}
                    onPress={() => goTo(item)}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                  >
                    <Ionicons name={item.icon} size={15} color={on ? PC.gold : PC.textMuted} />
                    <Text style={[s.navLabel, on && s.navLabelActive]} numberOfLines={1}>{item.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={s.sbFooter}>
              <TouchableOpacity onPress={() => router.replace('/Home')} activeOpacity={0.85} style={s.footerBtn}>
                <Ionicons name="compass-outline" size={13} color={PC.textMuted} />
                <Text style={s.footerBtnText}>Browse app</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setLogoutOpen(true)}
                activeOpacity={0.85}
                style={[s.footerBtn, s.footerBtnDanger]}
              >
                <Ionicons name="log-out-outline" size={13} color={PC.danger} />
                <Text style={[s.footerBtnText, { color: PC.danger }]}>Logout</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {/* ── MAIN PANEL ───────────────────────────────────────────────── */}
        <View style={s.main}>
          <View style={s.header}>
            {onBack ? (
              <TouchableOpacity
                onPress={onBack}
                style={s.headerBack}
                activeOpacity={0.8}
                hitSlop={HIT}
                accessibilityRole="button"
                accessibilityLabel={`Back to ${backLabel}`}
              >
                <Ionicons name="chevron-back" size={15} color={PC.textPrimary} />
              </TouchableOpacity>
            ) : null}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.headerTitle} numberOfLines={1}>{title}</Text>
              {subtitle ? <Text style={s.headerSubtitle} numberOfLines={1}>{subtitle}</Text> : null}
            </View>
            {badge ? <View style={{ flexShrink: 0 }}>{badge}</View> : null}
            {headerRight ? <View style={s.headerRight}>{headerRight}</View> : null}
          </View>

          {tabs && tabs.length > 0 ? (
            <View style={s.tabBar}>
              <View style={s.tabRow}>
                {tabs.map((t) => {
                  const on = t.id === activeTab;
                  return (
                    <TouchableOpacity
                      key={t.id}
                      style={s.tab}
                      onPress={() => onTabChange?.(t.id)}
                      activeOpacity={0.8}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: on }}
                    >
                      <View style={s.tabLabelRow}>
                        <Text style={[s.tabText, on && s.tabTextActive]}>{t.label}</Text>
                        {t.count !== undefined ? (
                          <View style={[s.tabCount, on && s.tabCountActive]}>
                            <Text style={[s.tabCountText, on && { color: PC.gold }]}>{t.count}</Text>
                          </View>
                        ) : null}
                      </View>
                      <View style={[s.tabIndicator, on && s.tabIndicatorActive]} />
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          ) : null}

          <KeyboardAvoidingView
            style={s.panel}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <ScrollView
              style={s.panel}
              contentContainerStyle={[
                s.panelContent,
                { paddingLeft: SP.lg, paddingRight: SP.lg, paddingTop: SP.lg, paddingBottom: 28 },
              ]}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets
              refreshControl={refreshControl}
            >
              {children}
            </ScrollView>
          </KeyboardAvoidingView>
        </View>
      </View>

      <ConfirmModal
        visible={logoutOpen}
        onClose={() => setLogoutOpen(false)}
        title="Sign out?"
        icon="log-out-outline"
        message="You’ll be logged out of the organizer panel."
        confirmLabel="Sign out"
        onConfirm={() => { void confirmLogout(); }}
      />
      <Toast ref={toastRef} />
    </SafeAreaView>
  );
}

// ── Header + popup building blocks ──────────────────────────────────────────
type HeaderVariant = 'primary' | 'ghost' | 'danger';

/** Compact pill button for the header bar (the Manager "Save" pill). */
export function HeaderButton({
  label,
  icon,
  variant = 'ghost',
  onPress,
  disabled,
  loading,
}: {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  variant?: HeaderVariant;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
}) {
  const { PC, s } = useOrgUi();
  const fg = variant === 'primary' ? PC.onAccent : variant === 'danger' ? PC.danger : PC.textSecondary;
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.85}
      style={[
        s.hBtn,
        variant === 'primary' && s.hBtnPrimary,
        variant === 'danger' && s.hBtnDanger,
        (disabled || loading) && { opacity: loading ? 0.8 : 0.45 },
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
    >
      {loading ? (
        <ActivityIndicator size="small" color={fg} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={12} color={fg} /> : null}
          <Text style={[s.hBtnText, { color: fg }, variant === 'primary' && { fontWeight: '800' }]} numberOfLines={1}>
            {label}
          </Text>
        </>
      )}
    </TouchableOpacity>
  );
}

/** Same popup card as Manager/Admin (AdminModal). Used for every confirmation. */
export function ConfirmModal({
  visible,
  onClose,
  title,
  icon = 'alert-circle-outline',
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'danger',
  loading,
  onConfirm,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  icon?: keyof typeof Ionicons.glyphMap;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  loading?: boolean;
  onConfirm: () => void;
}) {
  const { PC, s } = useOrgUi();
  return (
    <AdminModal visible={visible} onClose={onClose} locked={loading}>
      <View style={s.cm}>
        <View style={s.cmHeader}>
          <View style={s.cmTitleRow}>
            <View style={s.cmIconWrap}>
              <Ionicons name={icon} size={13} color={PC.gold} />
            </View>
            <Text style={s.cmTitle} numberOfLines={1}>{title}</Text>
          </View>
          <TouchableOpacity onPress={onClose} disabled={loading} style={s.cmClose} accessibilityLabel="Close">
            <Ionicons name="close" size={13} color={PC.textMuted} />
          </TouchableOpacity>
        </View>
        <View style={s.cmBody}>
          <Text style={s.cmText}>{message}</Text>
        </View>
        <View style={s.cmFooter}>
          <TouchableOpacity onPress={onClose} disabled={loading} activeOpacity={0.8} style={s.cmBtn}>
            <Text style={s.cmBtnText}>{cancelLabel}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={onConfirm}
            disabled={loading}
            activeOpacity={0.8}
            style={[s.cmBtn, tone === 'danger' ? s.cmBtnDanger : s.cmBtnPrimary, loading && { opacity: 0.6 }]}
          >
            {loading ? <ActivityIndicator size="small" color={tone === 'danger' ? '#fff' : PC.onAccent} /> : null}
            <Text style={[s.cmBtnText, { color: tone === 'danger' ? '#fff' : PC.onAccent, fontWeight: '800' }]}>
              {confirmLabel}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </AdminModal>
  );
}

// ── Buttons ─────────────────────────────────────────────────────────────────
type Variant = 'primary' | 'secondary' | 'gold' | 'danger';

const createVariants = (PC: OrgPalette): Record<Variant, { bg: string; border: string; fg: string }> => ({
  primary:   { bg: PC.gold, border: PC.gold, fg: PC.onAccent },
  secondary: { bg: PC.bgSubtle, border: PC.borderCtrl, fg: PC.textPrimary },
  gold:      { bg: PC.goldSoft, border: PC.borderGold, fg: PC.gold },
  danger:    { bg: PC.dangerSoft, border: PC.borderDanger, fg: PC.danger },
});

export function RailButton({
  icon,
  label,
  onPress,
  variant = 'secondary',
  disabled,
  loading,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  variant?: Variant;
  disabled?: boolean;
  loading?: boolean;
}) {
  const { PC, s } = useOrgUi();
  const v = createVariants(PC)[variant];
  return (
    <TouchableOpacity
      style={[
        s.btn,
        { backgroundColor: v.bg, borderColor: v.border },
        disabled && !loading && s.btnDisabled,
      ]}
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
    >
      {loading ? (
        <ActivityIndicator size="small" color={v.fg} />
      ) : (
        <>
          <Ionicons name={icon} size={14} color={v.fg} />
          <Text style={[s.btnText, { color: v.fg }]} numberOfLines={1}>{label}</Text>
        </>
      )}
    </TouchableOpacity>
  );
}

export function RailIconButton({
  icon,
  color,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  label: string;
  onPress: () => void;
}) {
  const { s } = useOrgUi();
  return (
    <TouchableOpacity
      onPress={onPress}
      style={s.iconButton}
      activeOpacity={0.7}
      hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Ionicons name={icon} size={15} color={color} />
    </TouchableOpacity>
  );
}

export function Chip({
  label,
  active,
  onPress,
  disabled,
}: {
  label: string;
  active?: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { s } = useOrgUi();
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      style={[s.chip, active && s.chipActive, disabled && s.btnDisabled]}
      activeOpacity={0.8}
      hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active, disabled: !!disabled }}
    >
      <Text style={[s.chipText, active && s.chipTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

/** Full-width selectable row (filter lists in the rail). */
export function OptionRow({
  label,
  count,
  active,
  onPress,
}: {
  label: string;
  count?: number;
  active?: boolean;
  onPress: () => void;
}) {
  const { s } = useOrgUi();
  return (
    <TouchableOpacity
      style={[s.optionRow, active && s.optionRowActive]}
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
    >
      <Text style={[s.optionText, active && s.optionTextActive]}>{label}</Text>
      {count !== undefined ? (
        <Text style={[s.optionCount, active && s.optionTextActive]}>{count}</Text>
      ) : null}
    </TouchableOpacity>
  );
}

// ── Feedback & state ────────────────────────────────────────────────────────
export function CenteredState({
  message,
  loading,
  actionLabel,
  onAction,
}: {
  message: string;
  loading?: boolean;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { PC, s } = useOrgUi();
  return (
    <View style={s.centered}>
      {loading ? (
        <ActivityIndicator color={PC.gold} />
      ) : (
        <Ionicons name="alert-circle-outline" size={24} color={PC.danger} />
      )}
      <Text style={s.centeredText}>{message}</Text>
      {!loading && actionLabel && onAction ? (
        <TouchableOpacity
          style={s.retryBtn}
          onPress={onAction}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          <Text style={s.retryText}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

type BannerTone = 'info' | 'error' | 'success';
const createBanners = (PC: OrgPalette): Record<BannerTone, { bg: string; border: string; fg: string; accent: string; icon: keyof typeof Ionicons.glyphMap }> => ({
  info:    { bg: PC.goldSoft, border: PC.borderGold, fg: PC.gold, accent: PC.gold, icon: 'information-circle-outline' },
  error:   { bg: PC.dangerSoft, border: PC.borderDanger, fg: PC.danger, accent: PC.danger, icon: 'alert-circle-outline' },
  success: { bg: PC.greenSoft, border: PC.borderGreen, fg: PC.green, accent: PC.green, icon: 'checkmark-circle' },
});

export function Banner({
  tone = 'info',
  icon,
  children,
  style,
}: {
  tone?: BannerTone;
  icon?: keyof typeof Ionicons.glyphMap;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { PC, s } = useOrgUi();
  const t = createBanners(PC)[tone];
  return (
    <View
      style={[s.banner, { backgroundColor: t.bg, borderColor: t.border }, style]}
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
    >
      <Ionicons name={icon ?? t.icon} size={14} color={t.accent} style={s.bannerIcon} />
      <Text style={[s.bannerText, { color: t.fg }]}>{children}</Text>
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  hint,
  children,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  hint?: string;
  children?: React.ReactNode;
}) {
  const { PC, s } = useOrgUi();
  return (
    <View style={s.empty}>
      <Ionicons name={icon} size={22} color={PC.textFaint} />
      <Text style={s.emptyTitle}>{title}</Text>
      {hint ? <Text style={s.emptyHint}>{hint}</Text> : null}
      {children}
    </View>
  );
}

// ── Surfaces ────────────────────────────────────────────────────────────────
export function Card({
  children,
  onPress,
  style,
  padded = true,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
}) {
  const { s } = useOrgUi();
  const st = [s.card, padded && s.cardPad, style];
  if (onPress) {
    return (
      <TouchableOpacity style={st} onPress={onPress} activeOpacity={0.85} accessibilityRole="button">
        {children}
      </TouchableOpacity>
    );
  }
  return <View style={st}>{children}</View>;
}

export function Pill({
  label,
  bg,
  color,
  border,
  icon,
  uppercase = true,
}: {
  label: string;
  bg: string;
  color: string;
  border?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  uppercase?: boolean;
}) {
  const { s } = useOrgUi();
  return (
    <View style={[s.pill, { backgroundColor: bg }, border ? { borderWidth: 1, borderColor: border } : null]}>
      {icon ? <Ionicons name={icon} size={9} color={color} /> : null}
      <Text
        style={[
          s.pillText,
          { color },
          uppercase && { textTransform: 'uppercase', letterSpacing: 0.4, fontWeight: '800' },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </View>
  );
}

export function StatusPill({ status }: { status: string }) {
  const { PC } = useOrgUi();
  const m = getStatusMeta(status, PC);
  return <Pill label={m.label} bg={m.bg} color={m.text} />;
}

/** Icon + one line of meta text (mountain, date, organizer…). */
export function MetaRow({
  icon,
  text,
  iconColor,
  textColor,
  children,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  text?: string;
  iconColor?: string;
  textColor?: string;
  children?: React.ReactNode;
}) {
  const { PC, s } = useOrgUi();
  return (
    <View style={s.metaRow}>
      <Ionicons name={icon} size={12} color={iconColor ?? PC.textMeta} />
      {text !== undefined ? (
        <Text style={[s.metaText, { color: textColor ?? PC.textMeta }]} numberOfLines={1}>{text}</Text>
      ) : (
        children
      )}
    </View>
  );
}

export function StatCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string | number;
  sub?: string;
  accent?: string;
}) {
  const { s } = useOrgUi();
  return (
    <View style={s.stat}>
      <Text style={s.statLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
        {label}
      </Text>
      <Text style={[s.statValue, accent ? { color: accent } : null]} numberOfLines={1}>
        {value}
        {sub ? <Text style={s.statSub}>{sub}</Text> : null}
      </Text>
    </View>
  );
}

export function InfoRow({
  icon,
  label,
  value,
  lines = 2,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  lines?: number;
}) {
  const { PC, s } = useOrgUi();
  return (
    <View style={s.infoRow}>
      <View style={s.infoIcon}>
        <Ionicons name={icon} size={12} color={PC.gold} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.infoLabel}>{label}</Text>
        <Text style={s.infoValue} numberOfLines={lines}>{value}</Text>
      </View>
    </View>
  );
}

export function Block({
  label,
  children,
  accent,
}: {
  label: string;
  children: React.ReactNode;
  accent?: string;
}) {
  const { s } = useOrgUi();
  return (
    <View style={[s.block, accent ? { borderColor: accent } : null]}>
      <Text style={s.blockLabel}>{label}</Text>
      {children}
    </View>
  );
}

// ── Layout helpers ──────────────────────────────────────────────────────────
/**
 * Equal-width columns with an exact gap (no percentage rounding). The last row
 * stays left-aligned when the item count is odd.
 */
export function Grid({
  children,
  columns = 2,
  gap = SP.sm,
}: {
  children: React.ReactNode;
  columns?: number;
  gap?: number;
}) {
  const [w, setW] = useState(0);
  const items = React.Children.toArray(children);
  const itemW = w > 0 ? Math.floor((w - gap * (columns - 1)) / columns) : undefined;

  return (
    <View
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}
      onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}
    >
      {items.map((c, i) => (
        <View
          key={React.isValidElement(c) && c.key != null ? String(c.key) : i}
          style={{ width: itemW ?? (`${Math.floor(100 / columns) - 2}%` as any) }}
        >
          {c}
        </View>
      ))}
    </View>
  );
}

/** Side-by-side form fields. `weights` sets relative widths (default: equal). */
export function FormRow({
  children,
  weights,
}: {
  children: React.ReactNode;
  weights?: number[];
}) {
  const { s } = useOrgUi();
  const items = React.Children.toArray(children);
  return (
    <View style={s.formRow}>
      {items.map((c, i) => (
        <View key={i} style={{ flex: weights?.[i] ?? 1, minWidth: 0 }}>
          {c}
        </View>
      ))}
    </View>
  );
}

// ── Form controls ───────────────────────────────────────────────────────────
export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  const { s } = useOrgUi();
  return (
    <View style={s.field}>
      <Text style={s.fieldLabel} numberOfLines={1}>{label}</Text>
      {children}
      {hint ? <Text style={s.fieldHint} numberOfLines={1}>{hint}</Text> : null}
    </View>
  );
}

export function FormInput({ style, onFocus, onBlur, multiline, editable = true, ...rest }: TextInputProps) {
  const { PC, s } = useOrgUi();
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      placeholderTextColor={PC.textFaint}
      {...rest}
      multiline={multiline}
      editable={editable}
      onFocus={(e) => {
        setFocused(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        onBlur?.(e);
      }}
      style={[
        s.input,
        multiline && s.textarea,
        focused && s.inputFocused,
        !editable && s.inputDisabled,
        style,
      ]}
    />
  );
}

export function SelectField({
  icon,
  text,
  selected,
  onPress,
  onClear,
  disabled,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  text: string;
  selected?: boolean;
  onPress: () => void;
  onClear?: () => void;
  disabled?: boolean;
}) {
  const { PC, s } = useOrgUi();
  return (
    <TouchableOpacity
      style={[s.select, disabled && s.btnDisabled]}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={text}
    >
      <Ionicons name={icon} size={13} color={selected ? PC.gold : PC.textMuted} />
      <Text style={[s.selectText, selected && s.selectTextOn]} numberOfLines={1}>{text}</Text>
      {selected && onClear ? (
        <TouchableOpacity onPress={onClear} hitSlop={HIT} accessibilityLabel="Clear selection">
          <Ionicons name="close-circle" size={14} color={PC.textMuted} />
        </TouchableOpacity>
      ) : (
        <Ionicons name="chevron-down" size={12} color={PC.textFaint} />
      )}
    </TouchableOpacity>
  );
}

// ── Picker modal (mountains etc.) ───────────────────────────────────────────
export interface PickerItem {
  id: string;
  name: string;
  difficulty?: string;
  elevationDisplay?: string;
}

export function PickerModal({
  visible,
  title,
  items,
  selectedId,
  onSelect,
  onClose,
  emptyText = 'Nothing to show.',
}: {
  visible: boolean;
  title: string;
  items: PickerItem[];
  selectedId?: string | null;
  onSelect: (id: string) => void;
  onClose: () => void;
  emptyText?: string;
}) {
  const { PC, s } = useOrgUi();
  return (
    <Modal
      {...FULLSCREEN_MODAL_PROPS}
      visible={visible}
      animationType="fade"
      onRequestClose={onClose}
      supportedOrientations={[
        'portrait',
        'portrait-upside-down',
        'landscape',
        'landscape-left',
        'landscape-right',
      ]}
    >
      <View style={s.modalOverlay}>
        <ModalScrim color="rgba(0,0,0,0.6)" />
        <View style={s.modalCard}>
          <View style={s.modalHeader}>
            <Text style={s.modalTitle}>{title}</Text>
            <TouchableOpacity
              onPress={onClose}
              style={s.modalClose}
              hitSlop={HIT}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <Ionicons name="close" size={14} color={PC.textSecondary} />
            </TouchableOpacity>
          </View>
          <FlatList
            data={items}
            keyExtractor={(m) => m.id}
            contentContainerStyle={{ padding: SP.sm }}
            renderItem={({ item }) => {
              const active = item.id === selectedId;
              const sub = [item.difficulty, item.elevationDisplay].filter(Boolean).join(' · ');
              return (
                <TouchableOpacity
                  style={[s.modalRow, active && s.modalRowActive]}
                  onPress={() => {
                    onSelect(item.id);
                    onClose();
                  }}
                  activeOpacity={0.75}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={s.modalRowTitle}>{item.name}</Text>
                    {sub ? <Text style={s.modalRowSub}>{sub}</Text> : null}
                  </View>
                  <Ionicons
                    name={active ? 'checkmark-circle' : 'chevron-forward'}
                    size={active ? 15 : 12}
                    color={active ? PC.gold : PC.textFaint}
                  />
                </TouchableOpacity>
              );
            }}
            ListEmptyComponent={<Text style={s.modalEmpty}>{emptyText}</Text>}
          />
        </View>
      </View>
    </Modal>
  );
}

// ── Styles ──────────────────────────────────────────────────────────────────
function createStyles(PC: OrgPalette) {
  return StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 36, backgroundColor: PC.bgScreen },
  shell: { flex: 1, flexDirection: 'row', backgroundColor: PC.bgScreen },

  // Sidebar (navigation only, same rail as Manager)
  sidebar: { width: SIDEBAR_W, borderRightWidth: 1, borderRightColor: PC.border, backgroundColor: PC.bgRail },
  sbHeader: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 10, paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: PC.border,
  },
  brandIcon: {
    width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center',
    backgroundColor: PC.goldSoft, borderWidth: 1, borderColor: PC.borderGold,
  },
  sbTitle: { color: PC.textPrimary, fontSize: 13, fontWeight: '700', letterSpacing: -0.1 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 1 },
  statusDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: PC.green },
  statusText: { fontSize: 9.5, color: PC.textMuted, fontWeight: '500', letterSpacing: 0.2 },
  navContent: { padding: 8, gap: 2 },
  sbNewBtn: {
    height: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    borderRadius: 9, backgroundColor: PC.gold, marginBottom: 8,
  },
  sbNewText: { color: PC.onAccent, fontSize: 12, fontWeight: '800' },
  navItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, height: 34, borderRadius: 9 },
  navItemActive: { backgroundColor: PC.goldSoft },
  navLabel: { flex: 1, color: PC.textMuted, fontSize: 12, fontWeight: '600' },
  navLabelActive: { color: PC.textPrimary },
  sbFooter: { padding: 8, gap: 6, borderTopWidth: 1, borderTopColor: PC.border },
  footerBtn: {
    height: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    borderRadius: 8, backgroundColor: PC.bgSubtle, borderWidth: 1, borderColor: PC.borderSoft,
  },
  footerBtnDanger: { backgroundColor: PC.dangerSoft, borderColor: PC.borderDanger },
  footerBtnText: { color: PC.textMuted, fontSize: 11, fontWeight: '600' },

  // Main panel header
  main: { flex: 1, minWidth: 0, backgroundColor: PC.bgScreen },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    height: 52, paddingHorizontal: 16,
    borderBottomWidth: 1, borderBottomColor: PC.border,
  },
  headerBack: {
    width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center',
    backgroundColor: PC.bgSubtle, borderWidth: 1, borderColor: PC.borderCtrl,
  },
  headerTitle: { color: PC.textPrimary, fontSize: 14, fontWeight: '700', letterSpacing: -0.1 },
  headerSubtitle: { color: PC.textMuted, fontSize: 10.5, marginTop: 1 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 },
  hBtn: {
    height: 26, paddingHorizontal: 12, borderRadius: 13, flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: PC.bgSubtle, borderWidth: 1, borderColor: PC.borderCtrl,
  },
  hBtnPrimary: { backgroundColor: PC.gold, borderColor: PC.gold },
  hBtnDanger: { backgroundColor: PC.dangerSoft, borderColor: PC.borderDanger },
  hBtnText: { fontSize: 11, fontWeight: '700' },

  // Underline tabs
  tabBar: { borderBottomWidth: 1, borderBottomColor: PC.border },
  tabRow: { flexDirection: 'row', paddingHorizontal: 16, gap: 20 },
  tab: { minHeight: 38, justifyContent: 'space-between', paddingTop: 10 },
  tabLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tabText: { color: PC.textMuted, fontSize: 11, fontWeight: '600' },
  tabTextActive: { color: PC.gold, fontWeight: '700' },
  tabCount: {
    minWidth: 16, height: 14, paddingHorizontal: 4, borderRadius: 7,
    alignItems: 'center', justifyContent: 'center', backgroundColor: PC.bgSubtle,
  },
  tabCountActive: { backgroundColor: PC.goldSoft },
  tabCountText: { color: PC.textMuted, fontSize: 9, fontWeight: '700' },
  tabIndicator: { width: '100%', height: 2, borderRadius: 2, backgroundColor: 'transparent', marginTop: 8 },
  tabIndicatorActive: { backgroundColor: PC.gold },

  iconButton: {
    width: 28, height: 28, borderRadius: 9, backgroundColor: PC.bgSubtle,
    alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: PC.borderCtrl,
  },

  // Confirm popup (AdminModal card)
  cm: {
    width: '100%', maxWidth: 360, backgroundColor: PC.bgPanel, borderRadius: 16,
    borderWidth: 1, borderColor: PC.borderCtrl, overflow: 'hidden',
  },
  cmHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 14, height: 44, borderBottomWidth: 1, borderBottomColor: PC.border,
  },
  cmTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  cmIconWrap: {
    width: 24, height: 24, borderRadius: 8, alignItems: 'center', justifyContent: 'center',
    backgroundColor: PC.goldSoft, borderWidth: 1, borderColor: PC.borderGold,
  },
  cmTitle: { color: PC.textPrimary, fontSize: 13, fontWeight: '700', flex: 1 },
  cmClose: { width: 24, height: 24, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: PC.bgSubtle },
  cmBody: { paddingHorizontal: 14, paddingVertical: 14 },
  cmText: { color: PC.textSecondary, fontSize: 12, lineHeight: 18 },
  cmFooter: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingBottom: 14 },
  cmBtn: {
    flex: 1, height: 36, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: PC.bgSubtle, borderWidth: 1, borderColor: PC.borderCtrl,
  },
  cmBtnPrimary: { backgroundColor: PC.gold, borderColor: PC.gold },
  cmBtnDanger: { backgroundColor: PC.danger, borderColor: PC.danger },
  cmBtnText: { color: PC.textMuted, fontSize: 12, fontWeight: '600' },

  // Buttons
  btn: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: SP.md,
    paddingVertical: 6,
    borderRadius: PC.radiusBtn,
    borderWidth: 1,
  },
  btnText: { fontSize: FS.base, fontWeight: '700' },
  btnDisabled: { opacity: 0.4 },

  chip: {
    minHeight: 24,
    justifyContent: 'center',
    paddingHorizontal: 9,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: PC.borderCtrl,
    backgroundColor: PC.bgSubtle,
  },
  chipActive: { backgroundColor: PC.goldSoft, borderColor: PC.borderGold },
  chipText: { color: PC.textMuted, fontSize: FS.body - 0.5, fontWeight: '600' },
  chipTextActive: { color: PC.gold },

  optionRow: {
    minHeight: 30,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SP.md,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  optionRowActive: { backgroundColor: PC.goldSoft, borderColor: PC.borderGold },
  optionText: { color: PC.textMuted, fontSize: FS.base - 0.5, fontWeight: '600' },
  optionTextActive: { color: PC.gold },
  optionCount: { color: PC.textFaint, fontSize: FS.small, fontWeight: '700' },

  // States
  centered: {
    flex: 1,
    backgroundColor: PC.bgScreen,
    justifyContent: 'center',
    alignItems: 'center',
    gap: SP.md,
    paddingHorizontal: SP.xl,
  },
  centeredText: { color: PC.textMuted, fontSize: FS.base, textAlign: 'center' },
  retryBtn: {
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: 16,
    backgroundColor: PC.gold,
    borderRadius: PC.radiusBtn,
  },
  retryText: { color: PC.onAccent, fontWeight: '700', fontSize: FS.body },

  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SP.sm,
    paddingVertical: 8,
    paddingHorizontal: SP.md,
    borderRadius: PC.radiusControl,
    borderWidth: 1,
  },
  bannerIcon: { marginTop: 1 },
  bannerText: { flex: 1, fontSize: FS.body, lineHeight: 15, fontWeight: '500' },

  empty: {
    backgroundColor: PC.bgPanel,
    borderRadius: PC.radius,
    borderWidth: 1,
    borderColor: PC.borderSoft,
    paddingVertical: SP.xl,
    paddingHorizontal: SP.lg,
    alignItems: 'center',
    gap: 3,
  },
  emptyTitle: { color: PC.textSecondary, fontSize: FS.base, fontWeight: '700', marginTop: 3, textAlign: 'center' },
  emptyHint: { color: PC.textMuted, fontSize: FS.body, textAlign: 'center', lineHeight: 15 },

  // Surfaces
  card: {
    backgroundColor: PC.bgPanel,
    borderRadius: PC.radius,
    borderWidth: 1,
    borderColor: PC.borderSoft,
  },
  cardPad: { padding: SP.md },

  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    height: 18,
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  pillText: { fontSize: FS.micro + 0.5, fontWeight: '700' },

  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaText: { fontSize: FS.body, flexShrink: 1 },

  stat: {
    backgroundColor: PC.bgPanel,
    borderRadius: PC.radiusControl,
    borderWidth: 1,
    borderColor: PC.borderSoft,
    paddingVertical: 7,
    paddingHorizontal: 9,
    gap: 2,
  },
  statLabel: { color: PC.textFaint, fontSize: FS.micro + 0.5, fontWeight: '600' },
  statValue: { color: PC.textPrimary, fontSize: 16, fontWeight: '800' },
  statSub: { color: PC.textMuted, fontSize: FS.body, fontWeight: '600' },

  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: PC.bgPanel,
    borderRadius: PC.radiusControl,
    borderWidth: 1,
    borderColor: PC.borderSoft,
    paddingVertical: 7,
    paddingHorizontal: SP.md,
  },
  infoIcon: {
    width: 22,
    height: 22,
    borderRadius: 7,
    backgroundColor: PC.goldSoft,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: PC.borderGold,
  },
  infoLabel: { color: PC.textFaint, fontSize: FS.micro + 0.5, fontWeight: '600' },
  infoValue: { color: PC.textPrimary, fontSize: FS.base - 0.5, fontWeight: '600', marginTop: 1 },

  block: {
    backgroundColor: PC.bgPanel,
    borderRadius: PC.radius,
    borderWidth: 1,
    borderColor: PC.borderSoft,
    padding: SP.md,
    gap: 5,
  },
  blockLabel: { color: PC.textFaint, fontSize: FS.micro, fontWeight: '700', letterSpacing: 0.6 },

  // Forms
  formRow: { flexDirection: 'row', gap: SP.sm },
  field: { gap: 4 },
  fieldLabel: { color: PC.textFaint, fontSize: FS.micro + 0.5, fontWeight: '600', letterSpacing: 0.3 },
  fieldHint: { color: PC.textFaint, fontSize: FS.micro },
  input: {
    minHeight: 38,
    backgroundColor: PC.bgSubtle,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: PC.borderCtrl,
    paddingHorizontal: SP.md,
    paddingVertical: 7,
    color: PC.textPrimary,
    fontSize: FS.base,
  },
  inputFocused: { borderColor: PC.gold },
  inputDisabled: { opacity: 0.6 },
  textarea: { minHeight: 76, textAlignVertical: 'top', paddingTop: 8 },

  select: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: PC.bgSubtle,
    borderRadius: PC.radiusControl,
    borderWidth: 1,
    borderColor: PC.borderCtrl,
    paddingHorizontal: SP.md,
    paddingVertical: 5,
  },
  selectText: { flex: 1, color: PC.textMuted, fontSize: FS.body },
  selectTextOn: { color: PC.textPrimary, fontWeight: '600' },

  // Picker modal
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: SP.md,
    paddingHorizontal: SP.xl,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    maxHeight: '100%',
    backgroundColor: PC.bgPanel,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: PC.borderCtrl,
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SP.lg,
    height: 40,
    borderBottomWidth: 1,
    borderBottomColor: PC.border,
  },
  modalTitle: { color: PC.textPrimary, fontSize: FS.base, fontWeight: '700' },
  modalClose: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: PC.bgSubtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalRow: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SP.md,
    paddingHorizontal: SP.md,
    paddingVertical: 6,
    borderRadius: 8,
  },
  modalRowActive: { backgroundColor: PC.goldSoft },
  modalRowTitle: { color: PC.textPrimary, fontSize: FS.base, fontWeight: '600' },
  modalRowSub: { color: PC.textFaint, fontSize: FS.small, marginTop: 1 },
  modalEmpty: { color: PC.textFaint, fontSize: FS.body, textAlign: 'center', padding: SP.xl },

  // Panel
  panel: { flex: 1 },
  panelContent: { paddingLeft: SP.md, gap: SP.sm },
  });
}