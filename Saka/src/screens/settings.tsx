// Settings.tsx — responsive settings navigation and content panel.
// Native Alert.alert popups are replaced by in-app toasts and AdminModal dialogs.
// Behaviour and data layer are unchanged.
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuthStore } from '../store/authStore';
import { useLocationTracking } from '../hooks/useLocationTracking';
import {
  getNotificationPermissionStatus,
  requestPermissions as requestNotificationPermissions,
} from '../services/hikeSafetyNotifications';
import {
  getOfflineStatusSnapshot,
  type OfflineStatusSnapshot,
} from '../services/offlineStatusService';
import { retryJournalWriteQueue } from '../services/journalService';
import { flushSakagramLikeQueue } from '../services/sakagramService';
import { retryTextMessageQueue } from '../services/offlineMessageQueue';
import { retryProfileUpdateQueue } from '../services/offlineProfileService';
import locationService from '../services/locationService';
import { CREDITS_SECTIONS, PROJECT_OWNERS } from '../data/credits';
import AdminModal from '../admin/AdminModal';
import Toast, { type ToastHandle } from '../components/Toast';
import { type AppThemeColors, useThemeStore } from '../theme/appTheme';

const EMPTY_OFFLINE_STATUS: OfflineStatusSnapshot = { queues: [], savedData: [] };
const SIDEBAR_W = 220;
const CONTENT_MAX_W = 760;
type Section = 'appearance' | 'safety' | 'notifications' | 'offline' | 'privacy' | 'account' | 'about' | 'credits';
type ToastType = 'success' | 'error' | 'warning';

const SECTIONS: { id: Section; label: string; subtitle: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'appearance', label: 'Appearance', subtitle: 'Choose light or dark mode', icon: 'color-palette-outline' },
  { id: 'safety', label: 'Hiking safety', subtitle: 'Emergency contacts and location tracking', icon: 'shield-checkmark-outline' },
  { id: 'notifications', label: 'Notifications', subtitle: 'Safety reminders on this device', icon: 'notifications-outline' },
  { id: 'offline', label: 'Offline & sync', subtitle: 'Items saved on this device waiting for a connection', icon: 'cloud-offline-outline' },
  { id: 'privacy', label: 'Privacy', subtitle: 'How your data is used', icon: 'lock-closed-outline' },
  { id: 'account', label: 'Account', subtitle: 'Password and sign out', icon: 'person-outline' },
  { id: 'about', label: 'About', subtitle: 'Version and app information', icon: 'information-circle-outline' },
  { id: 'credits', label: 'Credits', subtitle: 'The people behind Saka', icon: 'ribbon-outline' },
];

/* ─────────── Row: icon, text, trailing action (desktop list row) ─────────── */
function SettingRow({
  styles,
  colors,
  icon,
  label,
  description,
  onPress,
  trailing,
  danger = false,
  last = false,
  disabled = false,
}: {
  styles: SettingsStyles;
  colors: AppThemeColors;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  description: string;
  onPress: () => void;
  trailing?: React.ReactNode;
  danger?: boolean;
  last?: boolean;
  disabled?: boolean;
}) {
  return (
    <TouchableOpacity
      style={[styles.row, last && styles.rowLast, disabled && { opacity: 0.5 }]}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${description}`}
    >
      <View style={[styles.rowIcon, danger && styles.rowIconDanger]}>
        <Ionicons name={icon} size={15} color={danger ? colors.danger : colors.accent} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.rowLabel, danger && { color: colors.danger }]}>{label}</Text>
        <Text style={styles.rowDesc}>{description}</Text>
      </View>
      {trailing ?? <Ionicons name="chevron-forward" size={15} color={colors.textFaint} />}
    </TouchableOpacity>
  );
}

function ActionPill({
  styles,
  colors,
  label,
  tone = 'gold',
}: {
  styles: SettingsStyles;
  colors: AppThemeColors;
  label: string;
  tone?: 'gold' | 'danger' | 'ghost';
}) {
  return (
    <View style={[styles.pill, tone === 'gold' && styles.pillGold, tone === 'danger' && styles.pillDanger]}>
      <Text style={[styles.pillText, tone === 'gold' && { color: colors.accent }, tone === 'danger' && { color: colors.danger }]}>{label}</Text>
    </View>
  );
}

export default function SettingsScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isPortraitLayout = width < 700;
  const { user, profile, resetPassword, signOut } = useAuthStore();
  const themeMode = useThemeStore((state) => state.mode);
  const themeColors = useThemeStore((state) => state.colors);
  const setThemeMode = useThemeStore((state) => state.setMode);
  const { trackingStatus, permissions } = useLocationTracking();
  const ss = useMemo(() => createSettingsStyles(themeColors, isPortraitLayout), [themeColors, isPortraitLayout]);
  const [activeSection, setActiveSection] = useState<Section>('safety');
  const [mobileSectionOpen, setMobileSectionOpen] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState<boolean | null>(null);
  const [offlineStatus, setOfflineStatus] = useState(EMPTY_OFFLINE_STATUS);
  const [loadingOfflineStatus, setLoadingOfflineStatus] = useState(false);
  const [retryingSync, setRetryingSync] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  // Dialogs (AdminModal)
  const [signOutVisible, setSignOutVisible] = useState(false);
  const [notifDeniedVisible, setNotifDeniedVisible] = useState(false);

  const toastRef = useRef<ToastHandle>(null);
  const showToast = useCallback((type: ToastType, title: string, msg: string) => {
    toastRef.current?.show({ type, title, message: msg, duration: 3200 });
  }, []);

  const handleThemeToggle = async () => {
    try {
      await setThemeMode(themeMode === 'dark' ? 'light' : 'dark');
    } catch (error) {
      console.error('[Settings] Failed to save appearance preference:', error);
      showToast('error', 'Appearance not saved', 'Could not save your theme preference. Please try again.');
    }
  };

  const refreshSettingsStatus = useCallback(async (): Promise<OfflineStatusSnapshot | null> => {
    setLoadingOfflineStatus(true);
    const [notificationResult, offlineResult] = await Promise.allSettled([
      getNotificationPermissionStatus(),
      getOfflineStatusSnapshot(),
    ]);

    if (notificationResult.status === 'fulfilled') {
      setNotificationPermission(notificationResult.value);
    } else {
      console.warn('[Settings] Failed to read notification permission:', notificationResult.reason);
    }

    if (offlineResult.status === 'fulfilled') {
      setOfflineStatus(offlineResult.value);
    } else {
      console.warn('[Settings] Failed to read offline sync status:', offlineResult.reason);
      showToast('error', 'Status unavailable', 'Unable to read offline sync status from this device.');
    }
    setLoadingOfflineStatus(false);
    return offlineResult.status === 'fulfilled' ? offlineResult.value : null;
  }, [showToast]);

  useFocusEffect(
    useCallback(() => {
      void refreshSettingsStatus();
    }, [refreshSettingsStatus]),
  );

  const openDeviceSettings = async () => {
    try {
      await Linking.openSettings();
    } catch (error) {
      console.error('[Settings] Unable to open device settings:', error);
      showToast('error', 'Unable to open settings', 'Please manage Saka permissions in your device settings.');
    }
  };

  const openCreditLink = async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch (error) {
      console.error('[Settings] Unable to open credit link:', error);
      showToast('error', 'Unable to open link', 'The credit source could not be opened.');
    }
  };

  const handleNotificationPermission = async () => {
    try {
      if (notificationPermission === null) {
        showToast('warning', 'Notifications unavailable', 'Safety reminder notifications are not available in this app runtime.');
        return;
      }

      if (notificationPermission === true) {
        await openDeviceSettings();
        return;
      }

      const granted = await requestNotificationPermissions();
      setNotificationPermission(granted);
      if (!granted) setNotifDeniedVisible(true);
    } catch (error) {
      console.error('[Settings] Unable to update notification permissions:', error);
      showToast('error', 'Unable to open settings', 'Please manage Saka notifications in your device settings.');
    }
  };

  const handlePasswordReset = async () => {
    const email = user?.email?.trim();
    if (!email) {
      showToast('warning', 'Email unavailable', 'Add an email address to your account before requesting a password reset.');
      return;
    }

    setSendingReset(true);
    try {
      const result = await resetPassword(email);
      if (!result.success) throw new Error(result.error || 'Unable to send password reset email.');
      showToast('success', 'Check your email', `We sent a password reset link to ${email}.`);
    } catch (error) {
      console.error('[Settings] Password reset request failed:', error);
      showToast('error', 'Could not send reset link', error instanceof Error ? error.message : 'Please try again later.');
    } finally {
      setSendingReset(false);
    }
  };

  const confirmSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
      if (useAuthStore.getState().isAuthenticated) {
        setSignOutVisible(false);
        showToast('error', 'Sign out failed', 'You are still signed in. Please try again.');
        return;
      }
      setSignOutVisible(false);
      router.replace('/Login');
    } finally {
      setSigningOut(false);
    }
  };

  const handleRetrySync = async () => {
    setRetryingSync(true);
    const results = await Promise.allSettled([
      retryJournalWriteQueue(),
      flushSakagramLikeQueue(),
      retryTextMessageQueue(),
      retryProfileUpdateQueue(),
      locationService.retryQueuedUploads(),
    ]);
    const failures = results.filter((result) => result.status === 'rejected');
    const latestStatus = await refreshSettingsStatus();
    setRetryingSync(false);

    const stillPending = latestStatus?.queues.some((queue) => queue.count > 0) ?? true;

    if (failures.length > 0 || stillPending) {
      console.warn('[Settings] Some offline items could not be synced:', failures);
      showToast('warning', 'Some items are still pending', 'Check your connection and try again. Your saved items remain on this device.');
    } else {
      showToast('success', 'Sync complete', 'Pending offline items have been retried.');
    }
  };

  const pendingCount = offlineStatus.queues.reduce((total, queue) => total + queue.count, 0);
  const trackingActive = trackingStatus.isForegroundActive || trackingStatus.isBackgroundActive;
  const version = Constants.expoConfig?.version ?? 'Unavailable';
  const displayName = profile?.full_name || user?.email || 'Your account';
  const displayEmail = profile?.email || user?.email || '';
  const section = SECTIONS.find((s) => s.id === activeSection) ?? SECTIONS[0];

  // ── Modal shell (same card as Admin popups) ──
  const renderModalShell = (
    visible: boolean,
    onClose: () => void,
    title: string,
    icon: keyof typeof Ionicons.glyphMap,
    children: React.ReactNode,
    footer: React.ReactNode,
    locked = false,
    danger = false,
  ) => (
    <AdminModal visible={visible} onClose={onClose} locked={locked}>
      <View style={ss.modalCard}>
        <View style={ss.modalHeader}>
          <View style={ss.modalTitleRow}>
            <View style={[ss.modalIconWrap, danger && ss.modalIconWrapDanger]}>
              <Ionicons name={icon} size={13} color={danger ? themeColors.danger : themeColors.accent} />
            </View>
            <Text style={ss.modalTitle} numberOfLines={1}>{title}</Text>
          </View>
          <TouchableOpacity onPress={() => { if (!locked) onClose(); }} style={ss.modalClose}>
            <Ionicons name="close" size={13} color={themeColors.textMuted} />
          </TouchableOpacity>
        </View>
        <View style={ss.modalBody}>{children}</View>
        <View style={ss.modalFooter}>{footer}</View>
      </View>
    </AdminModal>
  );

  const renderModalAction = (
    label: string,
    onPress: () => void,
    variant: 'ghost' | 'primary' | 'danger' = 'ghost',
    icon?: keyof typeof Ionicons.glyphMap,
    disabled = false,
  ) => (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.8}
      style={[
        ss.modalActionBtn,
        variant === 'primary' && ss.modalActionPrimary,
        variant === 'danger' && ss.modalActionDanger,
        disabled && { opacity: 0.6 },
      ]}
    >
      {icon ? <Ionicons name={icon} size={12} color={variant === 'primary' ? themeColors.background : variant === 'danger' ? '#fff' : themeColors.textMuted} /> : null}
      <Text style={[
        ss.modalActionText,
        variant === 'primary' && { color: themeColors.background, fontWeight: '800' },
        variant === 'danger' && { color: '#fff' },
      ]}>{label}</Text>
    </TouchableOpacity>
  );

  // ── Sections ──
  const renderSection = () => {
    switch (activeSection) {
      case 'appearance':
        return (
          <View style={ss.card}>
            <SettingRow
              styles={ss}
              colors={themeColors}
              icon={themeMode === 'light' ? 'sunny-outline' : 'moon-outline'}
              label="Light mode"
              description={themeMode === 'light'
                ? 'Warm light appearance is enabled'
                : 'Use a warm light appearance across Saka'}
              onPress={() => { void handleThemeToggle(); }}
              last
              trailing={(
                <ActionPill
                  styles={ss}
                  colors={themeColors}
                  label={themeMode === 'light' ? 'On' : 'Off'}
                  tone="gold"
                />
              )}
            />
          </View>
        );

      case 'safety':
        return (
          <>
            <View style={ss.card}>
              <SettingRow
                styles={ss}
                colors={themeColors}
                icon="people-outline"
                label="Emergency contacts"
                description="Manage the people you would contact for help"
                onPress={() => router.push('/EmergencyContacts')}
                trailing={<ActionPill styles={ss} colors={themeColors} label="Manage" tone="ghost" />}
              />
              <SettingRow
                styles={ss}
                colors={themeColors}
                icon="navigate-outline"
                label="Location tracker"
                description={trackingActive
                  ? 'Tracking is active. Open controls or stop tracking.'
                  : permissions.foreground
                    ? 'Tracking is paused. Start it when you need it.'
                    : 'Location permission is needed to record a hike.'}
                onPress={() => router.push('/Location')}
                last
                trailing={(
                  <View style={ss.statusTrailing}>
                    <View style={[ss.statusDot, { backgroundColor: trackingActive ? themeColors.success : themeColors.border }]} />
                    <Text style={[ss.statusText, trackingActive && { color: themeColors.success }]}>{trackingActive ? 'Active' : 'Paused'}</Text>
                    <Ionicons name="chevron-forward" size={15} color={themeColors.textFaint} />
                  </View>
                )}
              />
            </View>
            <Text style={ss.note}>
              Tracking is controlled from the Location screen. Safety check reminders are scheduled for hikes and events.
            </Text>
          </>
        );

      case 'notifications':
        return (
          <View style={ss.card}>
            <SettingRow
              styles={ss}
              colors={themeColors}
              icon="notifications-outline"
              label={notificationPermission === true ? 'Notifications allowed' : 'Notification permission'}
              description={notificationPermission === null
                ? 'Safety reminder notifications are unavailable in this app runtime'
                : notificationPermission
                  ? 'Safety reminders can appear on this device'
                  : 'Enable notifications for hike and event safety reminders'}
              onPress={() => { void handleNotificationPermission(); }}
              last
              trailing={<ActionPill styles={ss} colors={themeColors} label={notificationPermission === true ? 'Manage' : 'Enable'} tone="gold" />}
            />
          </View>
        );

      case 'offline':
        return (
          <>
            <View style={ss.card}>
              {loadingOfflineStatus ? (
                <View style={ss.cardPad}>
                  <ActivityIndicator color={themeColors.accent} />
                </View>
              ) : pendingCount === 0 ? (
                <View style={[ss.cardPad, ss.inlineRow]}>
                  <Ionicons name="checkmark-circle-outline" size={16} color={themeColors.success} />
                  <Text style={ss.rowLabel}>No items are waiting to sync.</Text>
                </View>
              ) : (
                <>
                  <View style={[ss.cardPad, ss.cardPadBorder]}>
                    <Text style={ss.rowLabel}>
                      {pendingCount} item{pendingCount === 1 ? '' : 's'} waiting to sync
                    </Text>
                  </View>
                  {offlineStatus.queues.map((queue, index) => (
                    <View
                      key={queue.label}
                      style={[ss.queueRow, index === offlineStatus.queues.length - 1 && ss.rowLast]}
                    >
                      <Text style={ss.rowDesc}>{queue.label}</Text>
                      <View style={ss.inlineRow}>
                        {queue.failed > 0 && (
                          <View style={[ss.miniBadge, { borderColor: themeColors.dangerBorder }]}>
                            <Text style={[ss.miniBadgeText, { color: themeColors.danger }]}>{queue.failed} failed</Text>
                          </View>
                        )}
                        <Text style={ss.queueCount}>{queue.count}</Text>
                      </View>
                    </View>
                  ))}
                  <View style={ss.cardFooter}>
                    <TouchableOpacity
                      style={[ss.primaryBtn, retryingSync && { opacity: 0.6 }]}
                      onPress={() => { void handleRetrySync(); }}
                      disabled={retryingSync}
                      activeOpacity={0.85}
                      accessibilityRole="button"
                    >
                      {retryingSync ? (
                        <ActivityIndicator size="small" color={themeColors.background} />
                      ) : (
                        <>
                          <Ionicons name="sync-outline" size={13} color={themeColors.background} />
                          <Text style={ss.primaryBtnText}>Retry sync</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  </View>
                </>
              )}
            </View>
            <Text style={ss.note}>
              GPS tracks, journal entries and photos, messages, likes, and profile changes may wait here until a connection is available.
            </Text>
          </>
        );

      case 'privacy':
        return (
          <View style={[ss.card, ss.cardPad, ss.inlineRow, { alignItems: 'flex-start', gap: 12 }]}>
            <View style={ss.rowIcon}>
              <Ionicons name="shield-checkmark-outline" size={15} color={themeColors.accent} />
            </View>
            <Text style={[ss.rowDesc, { flex: 1, lineHeight: 18 }]}>
              Location is used for hike tracking and safety. Emergency contacts are saved to your account. Journal entries have their own visibility setting.
            </Text>
          </View>
        );

      case 'account':
        return (
          <>
            <View style={[ss.card, ss.cardPad, ss.inlineRow, { gap: 12 }]}>
              <View style={ss.avatar}>
                <Text style={ss.avatarText}>{(displayName[0] ?? '?').toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={ss.accountName} numberOfLines={1}>{displayName}</Text>
                <Text style={ss.rowDesc} numberOfLines={1}>{displayEmail}</Text>
              </View>
            </View>
            <View style={ss.card}>
              <SettingRow
                styles={ss}
                colors={themeColors}
                icon="key-outline"
                label="Reset password"
                description="Send a secure password reset link to your account email"
                onPress={() => { void handlePasswordReset(); }}
                disabled={sendingReset}
                trailing={sendingReset
                  ? <ActivityIndicator size="small" color={themeColors.accent} />
                  : <ActionPill styles={ss} colors={themeColors} label="Send link" tone="gold" />}
              />
              <SettingRow
                styles={ss}
                colors={themeColors}
                icon="log-out-outline"
                label="Sign out"
                description="Sign out of this Saka account"
                onPress={() => setSignOutVisible(true)}
                danger
                last
                trailing={<ActionPill styles={ss} colors={themeColors} label="Sign out" tone="danger" />}
              />
            </View>
          </>
        );

      case 'about':
        return (
          <View style={ss.card}>
            <View style={[ss.cardPad, ss.cardPadBorder, ss.inlineRow, { justifyContent: 'space-between' }]}>
              <View style={{ flex: 1 }}>
                <Text style={ss.rowLabel}>Saka version</Text>
                <Text style={ss.rowDesc}>Version {version}</Text>
              </View>
              <View style={ss.headerPill}>
                <Text style={ss.headerPillText}>v{version}</Text>
              </View>
            </View>
            <View style={ss.cardPad}>
              <Text style={ss.aboutTitle}>Your companion for the outdoors</Text>
              <Text style={[ss.rowDesc, { lineHeight: 18, marginTop: 4 }]}>
                Saka helps you explore mountains, discover wildlife, plan hikes, and stay safer on the trail with location tracking, emergency contacts, and hike check-ins.
              </Text>
            </View>
          </View>
        );

      case 'credits':
        return (
          <>
            <View style={ss.card}>
              <View style={[ss.cardPad, ss.cardPadBorder]}>
                <Text style={ss.aboutTitle}>Saka</Text>
                <Text style={[ss.rowDesc, { marginTop: 2 }]}>Peaks Around Aklan: First Steps</Text>
              </View>
              <View style={[ss.cardPad, ss.cardPadBorder]}>
                <Text style={ss.rowLabel}>Project Owners</Text>
              </View>
              {PROJECT_OWNERS.map((owner, index) => (
                <View key={owner} style={[ss.row, index === PROJECT_OWNERS.length - 1 && ss.rowLast]}>
                  <View style={ss.avatar}>
                    <Text style={ss.avatarText}>{owner[0]}</Text>
                  </View>
                  <Text style={ss.rowLabel}>{owner}</Text>
                </View>
              ))}
            </View>
            {CREDITS_SECTIONS.map((creditSection) => (
              <View key={creditSection.title} style={ss.card}>
                <View style={[ss.cardPad, ss.cardPadBorder]}>
                  <Text style={ss.aboutTitle}>{creditSection.title}</Text>
                </View>
                {creditSection.items.map((item, index) => (
                  <View
                    key={item.name}
                    style={[ss.creditEntry, index === creditSection.items.length - 1 && ss.rowLast]}
                  >
                    <Text style={ss.rowLabel}>{item.name}</Text>
                    {item.org ? <Text style={ss.creditOrg}>{item.org}</Text> : null}
                    <Text style={ss.rowDesc}>{item.work}</Text>
                    {item.links.length > 0 ? (
                      <View style={ss.creditLinks}>
                        {item.links.map((link) => (
                          <TouchableOpacity
                            key={link.url}
                            onPress={() => { void openCreditLink(link.url); }}
                            style={ss.creditLink}
                            activeOpacity={0.75}
                            accessibilityRole="link"
                            accessibilityLabel={`Open ${link.label}`}
                          >
                            <Text style={ss.creditLinkText}>{link.label}</Text>
                            <Ionicons name="open-outline" size={11} color={themeColors.accent} />
                          </TouchableOpacity>
                        ))}
                      </View>
                    ) : null}
                  </View>
                ))}
              </View>
            ))}
            <Text style={ss.note}>Content remains the property of its respective owners.</Text>
          </>
        );
    }
  };

  return (
    <>
      {/* Sign out confirm */}
      {renderModalShell(
        signOutVisible,
        () => setSignOutVisible(false),
        'Sign out of Saka?',
        'log-out-outline',
        <>
          <View style={ss.userPill}>
            <View style={ss.avatar}>
              <Text style={ss.avatarText}>{(displayName[0] ?? '?').toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={ss.userPillName} numberOfLines={1}>{displayName}</Text>
              <Text style={ss.userPillEmail} numberOfLines={1}>{displayEmail}</Text>
            </View>
          </View>
          <Text style={ss.modalDesc}>You will need to sign in again to access your account.</Text>
        </>,
        <>
          {renderModalAction('Cancel', () => setSignOutVisible(false), 'ghost', undefined, signingOut)}
          {renderModalAction(signingOut ? 'Signing out…' : 'Sign out', () => { void confirmSignOut(); }, 'danger', 'log-out-outline', signingOut)}
        </>,
        signingOut,
        true,
      )}

      {/* Notifications not enabled */}
      {renderModalShell(
        notifDeniedVisible,
        () => setNotifDeniedVisible(false),
        'Notifications not enabled',
        'notifications-off-outline',
        <Text style={ss.modalDesc}>
          Allow notifications in your device settings to receive hike and event safety reminders.
        </Text>,
        <>
          {renderModalAction('Not now', () => setNotifDeniedVisible(false))}
          {renderModalAction('Open settings', () => { setNotifDeniedVisible(false); void openDeviceSettings(); }, 'primary', 'settings-outline')}
        </>,
      )}

      <SafeAreaView style={ss.screen} edges={['top']}>
        {isPortraitLayout ? (
          mobileSectionOpen ? (
            <View style={ss.mobileScreen}>
              <View style={ss.mobileHeader}>
                <TouchableOpacity
                  onPress={() => setMobileSectionOpen(false)}
                  style={ss.backBtn}
                  hitSlop={8}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Back to settings"
                >
                  <Ionicons name="chevron-back" size={16} color={themeColors.accent} />
                </TouchableOpacity>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={ss.panelTitle} numberOfLines={1}>{section.label}</Text>
                  <Text style={ss.panelSubtitle} numberOfLines={1}>{section.subtitle}</Text>
                </View>
                <View style={ss.headerPill}>
                  <Text style={ss.headerPillText}>Saka {version}</Text>
                </View>
              </View>
              <ScrollView contentContainerStyle={ss.mainScrollPortrait} showsVerticalScrollIndicator={false}>
                <View style={ss.mainContentPortrait}>{renderSection()}</View>
              </ScrollView>
            </View>
          ) : (
            <ScrollView
              style={ss.mobileScreen}
              contentContainerStyle={ss.mobileMenuContent}
              showsVerticalScrollIndicator={false}
            >
              <View style={ss.mobileHeader}>
                <TouchableOpacity
                  onPress={() => router.back()}
                  style={ss.backBtn}
                  hitSlop={8}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Go back"
                >
                  <Ionicons name="chevron-back" size={16} color={themeColors.accent} />
                </TouchableOpacity>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={ss.panelTitle}>Settings</Text>
                  <Text style={ss.panelSubtitle} numberOfLines={1}>{displayEmail || 'Signed in'}</Text>
                </View>
                <View style={ss.headerPill}>
                  <Text style={ss.headerPillText}>Saka {version}</Text>
                </View>
              </View>
              <View style={ss.mobileMenuCard}>
                {SECTIONS.map((item, index) => {
                  const needsAttention =
                    (item.id === 'offline' && pendingCount > 0) ||
                    (item.id === 'notifications' && notificationPermission === false);
                  return (
                    <TouchableOpacity
                      key={item.id}
                      onPress={() => {
                        setActiveSection(item.id);
                        setMobileSectionOpen(true);
                      }}
                      style={[ss.mobileMenuItem, index === SECTIONS.length - 1 && ss.rowLast]}
                      activeOpacity={0.75}
                      accessibilityRole="button"
                      accessibilityLabel={`${item.label}. ${item.subtitle}`}
                    >
                      <View style={ss.mobileMenuIcon}>
                        <Ionicons name={item.icon} size={15} color={themeColors.accent} />
                      </View>
                      <View style={ss.mobileMenuCopy}>
                        <Text style={ss.rowLabel}>{item.label}</Text>
                        <Text style={ss.rowDesc}>{item.subtitle}</Text>
                      </View>
                      {needsAttention && <View style={ss.mobileAttentionDot} />}
                      <Ionicons name="chevron-forward" size={15} color={themeColors.textFaint} />
                    </TouchableOpacity>
                  );
                })}
              </View>
              <TouchableOpacity
                onPress={() => { void refreshSettingsStatus(); }}
                activeOpacity={0.85}
                style={ss.mobileRefresh}
              >
                <Ionicons name="refresh" size={13} color={themeColors.textMuted} />
                <Text style={ss.footerBtnText}>Refresh status</Text>
              </TouchableOpacity>
            </ScrollView>
          )
        ) : (
        <View style={ss.shell}>
          {/* ── SIDEBAR ── */}
          <View style={ss.sidebar}>
            <View style={ss.sidebarHeader}>
              <TouchableOpacity
                onPress={() => router.back()}
                style={ss.backBtn}
                hitSlop={8}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Go back"
              >
                <Ionicons name="chevron-back" size={16} color={themeColors.accent} />
              </TouchableOpacity>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={ss.sidebarTitle} numberOfLines={1}>Settings</Text>
                <View style={ss.statusRow}>
                  <View style={[ss.statusDot, { backgroundColor: themeColors.success }]} />
                  <Text style={ss.headerStatusText} numberOfLines={1}>{displayEmail || 'Signed in'}</Text>
                </View>
              </View>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={ss.railContent}>
              {SECTIONS.map((s) => {
                const isActive = activeSection === s.id;
                const needsAttention =
                  (s.id === 'offline' && pendingCount > 0) ||
                  (s.id === 'notifications' && notificationPermission === false);
                return (
                  <TouchableOpacity
                    key={s.id}
                    onPress={() => setActiveSection(s.id)}
                    activeOpacity={0.75}
                    style={[ss.railItem, isActive && ss.railItemActive]}
                  >
                    <Ionicons name={s.icon} size={16} color={isActive ? themeColors.accent : themeColors.textMuted} />
                    <Text style={[ss.railLabel, isActive && ss.railLabelActive]} numberOfLines={1}>{s.label}</Text>
                    {needsAttention && (
                      <View style={ss.railBadge}>
                        <Text style={ss.railBadgeText}>
                          {s.id === 'offline' ? (pendingCount > 99 ? '99+' : pendingCount) : '!'}
                        </Text>
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={ss.sidebarFooter}>
              <TouchableOpacity onPress={() => { void refreshSettingsStatus(); }} activeOpacity={0.85} style={ss.footerBtn}>
                <Ionicons name="refresh" size={13} color={themeColors.textMuted} />
                <Text style={ss.footerBtnText}>Refresh status</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* ── MAIN PANEL ── */}
          <View style={ss.main}>
            <View style={ss.panelHeader}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={ss.panelTitle} numberOfLines={1}>{section.label}</Text>
                <Text style={ss.panelSubtitle} numberOfLines={1}>{section.subtitle}</Text>
              </View>
              <View style={ss.headerPill}>
                <Text style={ss.headerPillText}>Saka {version}</Text>
              </View>
            </View>

            <ScrollView contentContainerStyle={ss.mainScroll} showsVerticalScrollIndicator={false}>
              <View style={ss.mainContent}>{renderSection()}</View>
            </ScrollView>
          </View>
        </View>
        )}
      </SafeAreaView>

      <Toast ref={toastRef} widthRatio={0.78} />
    </>
  );
}

/* ─────────── Styles (shared look with Admin / Manager) ─────────── */
function createSettingsStyles(colors: AppThemeColors, isPortraitLayout: boolean) {
  return StyleSheet.create({
  // Shell
  screen: { flex: 1, backgroundColor: colors.background },
  shell: { flex: 1, flexDirection: 'row', marginHorizontal: 16, backgroundColor: colors.background },
  mobileScreen: { flex: 1, backgroundColor: colors.background },
  mobileMenuContent: { paddingHorizontal: 16, paddingBottom: 28 },
  mobileHeader: {
    minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  mobileMenuCard: {
    marginTop: 16,
  },
  mobileMenuItem: {
    minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: colors.borderSubtle,
  },
  mobileMenuIcon: { width: 30, alignItems: 'center', justifyContent: 'center' },
  mobileMenuCopy: { flex: 1, minWidth: 0 },
  mobileAttentionDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.accent },
  mobileRefresh: {
    minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    marginTop: 12, borderWidth: 1, borderColor: colors.borderSubtle,
    borderRadius: 9, backgroundColor: colors.surfaceSubtle,
  },

  // Sidebar
  sidebar: { width: SIDEBAR_W, borderRightWidth: 1, borderRightColor: colors.border, backgroundColor: colors.surface },
  sidebarHeader: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 10, paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  backBtn: {
    width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.borderSubtle,
  },
  sidebarTitle: { color: colors.text, fontSize: 13, fontWeight: '700', letterSpacing: -0.1 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 1 },
  statusDot: { width: 5, height: 5, borderRadius: 3 },
  headerStatusText: { flexShrink: 1, fontSize: 9.5, color: colors.textMuted, fontWeight: '500', letterSpacing: 0.2 },

  railContent: { padding: 8, gap: 2 },
  railItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, height: 34, borderRadius: 9 },
  railItemActive: { backgroundColor: colors.accentSubtle },
  railLabel: { flex: 1, color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  railLabelActive: { color: colors.text },
  railBadge: {
    minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 4,
    backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center',
  },
  railBadgeText: { color: colors.background, fontSize: 9, fontWeight: '800' },

  sidebarFooter: { padding: 8, gap: 6, borderTopWidth: 1, borderTopColor: colors.border },
  footerBtn: {
    height: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    borderRadius: 8, backgroundColor: colors.surfaceSubtle, borderWidth: 1, borderColor: colors.borderSubtle,
  },
  footerBtnText: { color: colors.textMuted, fontSize: 11, fontWeight: '600' },

  // Main
  main: { flex: 1, minWidth: 0, backgroundColor: colors.background },
  panelHeader: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    height: 52, paddingHorizontal: 20,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  panelTitle: { color: colors.text, fontSize: 14, fontWeight: '700', letterSpacing: -0.1 },
  panelSubtitle: { color: colors.textMuted, fontSize: 10.5, marginTop: 1 },
  headerPill: {
    height: 22, paddingHorizontal: 8, borderRadius: 11,
    borderWidth: 1, borderColor: colors.borderSubtle, backgroundColor: colors.surfaceSubtle,
    alignItems: 'center', justifyContent: 'center',
  },
  headerPillText: { color: colors.textMuted, fontSize: 10, fontWeight: '600' },
  mainScroll: { padding: 20, paddingBottom: 32 },
  mainScrollPortrait: { padding: 16, paddingBottom: 32 },
  mainContent: { width: '100%', maxWidth: CONTENT_MAX_W, alignSelf: 'flex-start', gap: 10 },
  mainContentPortrait: { width: '100%', alignSelf: 'stretch', gap: 16 },

  // Cards + rows
  card: {
    backgroundColor: isPortraitLayout ? 'transparent' : colors.surface,
    borderRadius: isPortraitLayout ? 0 : 12,
    borderWidth: isPortraitLayout ? 0 : 1,
    borderColor: colors.borderSubtle,
    overflow: isPortraitLayout ? 'visible' : 'hidden',
  },
  cardPad: { paddingVertical: 14, paddingHorizontal: isPortraitLayout ? 0 : 14 },
  cardPadBorder: { borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
  cardFooter: {
    flexDirection: 'row', justifyContent: 'flex-end', padding: 12,
    borderTopWidth: 1, borderTopColor: colors.borderSubtle,
  },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: isPortraitLayout ? 0 : 14, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: colors.borderSubtle,
  },
  rowLast: { borderBottomWidth: 0 },
  rowIcon: {
    width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.accentSubtle, borderWidth: 1, borderColor: colors.accentBorder,
  },
  rowIconDanger: { backgroundColor: colors.dangerSubtle, borderColor: colors.dangerBorder },
  rowLabel: { color: colors.text, fontSize: 12.5, fontWeight: '700' },
  rowDesc: { color: colors.textMuted, fontSize: 11, marginTop: 2, lineHeight: 15 },
  note: { color: colors.textFaint, fontSize: 10.5, lineHeight: 15, paddingHorizontal: 2 },
  creditEntry: {
    paddingHorizontal: isPortraitLayout ? 0 : 14, paddingVertical: 12, gap: 3,
    borderBottomWidth: 1, borderBottomColor: colors.borderSubtle,
  },
  creditOrg: { color: colors.textMuted, fontSize: 10.5 },
  creditLinks: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 5 },
  creditLink: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 8, paddingVertical: 5, borderRadius: 7,
    borderWidth: 1, borderColor: colors.accentBorder, backgroundColor: colors.accentSubtle,
  },
  creditLinkText: { color: colors.accent, fontSize: 10, fontWeight: '600' },

  pill: {
    paddingHorizontal: 10, height: 24, borderRadius: 8, justifyContent: 'center',
    borderWidth: 1, borderColor: colors.borderSubtle, backgroundColor: colors.surfaceSubtle,
  },
  pillGold: { backgroundColor: colors.accentSubtle, borderColor: colors.accentBorder },
  pillDanger: { backgroundColor: colors.dangerSubtle, borderColor: colors.dangerBorder },
  pillText: { color: colors.textMuted, fontSize: 10.5, fontWeight: '700' },

  statusTrailing: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statusText: { color: colors.textMuted, fontSize: 11, fontWeight: '700' },

  queueRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: isPortraitLayout ? 0 : 14, paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: colors.borderSubtle,
  },
  queueCount: { color: colors.text, fontSize: 13, fontWeight: '800' },
  miniBadge: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 999, borderWidth: 1 },
  miniBadgeText: { fontSize: 9, fontWeight: '700' },

  primaryBtn: {
    height: 30, paddingHorizontal: 14, borderRadius: 8, flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: colors.accent,
  },
  primaryBtnText: { color: colors.background, fontSize: 11.5, fontWeight: '800' },

  avatar: {
    width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.accentSubtle, borderWidth: 1, borderColor: colors.accentBorder,
  },
  avatarText: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  accountName: { color: colors.text, fontSize: 13, fontWeight: '700' },
  aboutTitle: { color: colors.text, fontSize: 13, fontWeight: '700' },

  // Modals (identical to Admin)
  modalCard: {
    width: '100%', maxWidth: 460, flexShrink: 1,
    backgroundColor: colors.surface, borderRadius: 16, overflow: 'hidden',
    borderWidth: 1, borderColor: colors.border,
  },
  modalHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  modalTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  modalIconWrap: {
    width: 26, height: 26, borderRadius: 8,
    backgroundColor: colors.accentSubtle, borderWidth: 1, borderColor: colors.accentBorder,
    justifyContent: 'center', alignItems: 'center',
  },
  modalIconWrapDanger: { backgroundColor: colors.dangerSubtle, borderColor: colors.dangerBorder },
  modalTitle: { fontSize: 14, fontWeight: '700', color: colors.text, flexShrink: 1 },
  modalClose: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.surfaceAlt, justifyContent: 'center', alignItems: 'center' },
  modalBody: { paddingHorizontal: 16, paddingVertical: 14, gap: 10 },
  modalFooter: {
    flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 8,
    paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.borderSubtle,
  },
  modalDesc: { fontSize: 12, color: colors.textMuted, lineHeight: 18 },
  modalActionBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingVertical: 8, paddingHorizontal: 14, borderRadius: 8,
    borderWidth: 1, borderColor: colors.borderSubtle, backgroundColor: colors.surfaceSubtle,
  },
  modalActionPrimary: { backgroundColor: colors.accent, borderColor: colors.accent },
  modalActionDanger: { backgroundColor: colors.danger, borderColor: colors.danger },
  modalActionText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  userPill: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: colors.surfaceSubtle, borderRadius: 10,
    borderWidth: 1, borderColor: colors.border, padding: 10,
  },
  userPillName: { color: colors.text, fontSize: 12, fontWeight: '600' },
  userPillEmail: { color: colors.textMuted, fontSize: 10, marginTop: 1 },
  });
}

type SettingsStyles = ReturnType<typeof createSettingsStyles>;