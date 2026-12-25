import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  AccessibilityInfo,
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useLocationTracking, LocationData } from '../hooks/useLocationTracking';
import locationService from '../services/locationService';
import {
  clearPendingSosAlert,
  createSosAlert,
  flushPendingSosAlert,
  getPendingSosAlert,
  savePendingSosAlert,
  subscribeToSosAlertSent,
} from '../services/sosService';
import type { PendingSosAlert } from '../services/sosService';
import { useProfileCardStore } from '../store/profileCardStore';
import { type AppThemeColors, useThemeStore } from '../theme/appTheme';

// ─────────────────────────────────────────────────────────────────────────────
// Status dialog for this screen (replaces the native Alert.alert popups).
//  - Signal panel on the left: animated symbol over topographic contour lines.
//  - Confirm: beacon ripple. Success: ripple + check pop. Error: short shake.
//    (Motion is skipped when "reduce motion" is on.)
//  - `primary.hold` makes the main button press-and-hold, so a stray tap can't
//    send an emergency alert. Screen readers get a normal "activate" action.
//  - `facts` show what happened, `note` is fine print, `detail` is error text.
// ─────────────────────────────────────────────────────────────────────────────
type IconName = React.ComponentProps<typeof Ionicons>['name'];
type StatusKind = 'confirm' | 'success' | 'warning' | 'error' | 'info';
type StatusTone = 'gold' | 'green' | 'amber' | 'danger';
type StatusFact = { icon: IconName; label: string; value: string };

type StatusModalOptions = {
  kind: StatusKind;
  tone?: StatusTone;
  icon?: IconName;
  eyebrow?: string;
  title: string;
  message?: string;
  note?: string;
  detail?: string;
  facts?: StatusFact[];
  primary?: { label: string; onPress?: () => void; hold?: boolean };
  secondary?: { label: string; onPress?: () => void };
};

const KIND_DEFAULTS: Record<StatusKind, { tone: StatusTone; icon: IconName; primary: string }> = {
  confirm: { tone: 'gold', icon: 'help', primary: 'Confirm' },
  success: { tone: 'green', icon: 'checkmark', primary: 'Done' },
  warning: { tone: 'amber', icon: 'alert', primary: 'OK' },
  error: { tone: 'danger', icon: 'close', primary: 'OK' },
  info: { tone: 'gold', icon: 'information', primary: 'OK' },
};

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

function useLocationTheme() {
  const colors = useThemeStore((state) => state.colors);
  const styles = useMemo(() => createStyles(colors), [colors]);
  const modalStyles = useMemo(() => createModalStyles(colors), [colors]);
  const tones = useMemo<Record<StatusTone, string>>(() => ({
    gold: colors.accent,
    green: colors.success,
    amber: colors.accent,
    danger: colors.danger,
  }), [colors]);
  return { colors, styles, modalStyles, tones };
}

function withAlpha(hex: string, alpha: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => alive && setReduce(!!v))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return reduce;
}

/** Same behavior as the app's other modals: dim scrim fades, card springs up, tap outside closes. */
function ModalShell({
  visible,
  onClose,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const { height } = useWindowDimensions();
  const { modalStyles } = useLocationTheme();
  const enter = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(visible);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      enter.stopAnimation();
      enter.setValue(0);
      Animated.spring(enter, { toValue: 1, friction: 8, tension: 70, useNativeDriver: true }).start();
    } else {
      enter.stopAnimation();
      Animated.timing(enter, {
        toValue: 0,
        duration: 200,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) setMounted(false);
      });
    }
  }, [visible, enter]);

  return (
    <Modal
      transparent
      visible={mounted}
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      supportedOrientations={['portrait', 'landscape', 'landscape-left', 'landscape-right']}
      onRequestClose={onClose}
    >
      <View style={modalStyles.root}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close">
          <Animated.View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, modalStyles.scrim, { opacity: enter }]}
          />
        </Pressable>
        <Animated.View
          pointerEvents="box-none"
          style={{
            width: '100%',
            alignItems: 'center',
            maxHeight: height * 0.9,
            opacity: enter.interpolate({ inputRange: [0, 0.6], outputRange: [0, 1], extrapolate: 'clamp' }),
            transform: [
              { translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [32, 0] }) },
              { scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) },
            ],
          }}
        >
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

/** Concentric, slightly rotated ellipses, like contour lines on a trail map. */
function Contours({ color }: { color: string }) {
  const rings = [64, 104, 144, 184, 224, 264];
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {rings.map((w, i) => {
        const h = Math.round(w * 0.74);
        return (
          <View
            key={w}
            style={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              width: w,
              height: h,
              marginLeft: -w / 2 + 6,
              marginTop: -h / 2 - 4,
              borderRadius: h,
              borderWidth: 1,
              borderColor: withAlpha(color, Math.max(0.05, 0.2 - i * 0.03)),
              transform: [{ rotate: '-14deg' }],
            }}
          />
        );
      })}
    </View>
  );
}

function Ripple({ color, progress }: { color: string; progress: Animated.Value }) {
  const { modalStyles } = useLocationTheme();
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        modalStyles.ripple,
        {
          borderColor: color,
          opacity: progress.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.55, 0] }),
          transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 2.3] }) }],
        },
      ]}
    />
  );
}

function Signal({ kind, color, icon }: { kind: StatusKind; color: string; icon: IconName }) {
  const { modalStyles } = useLocationTheme();
  const reduce = useReduceMotion();
  const ring1 = useRef(new Animated.Value(0)).current;
  const ring2 = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(kind === 'success' ? 0.3 : 1)).current;
  const shake = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduce) {
      pop.setValue(1);
      return;
    }
    const ripple = (v: Animated.Value, ms: number) =>
      Animated.timing(v, { toValue: 1, duration: ms, easing: Easing.out(Easing.quad), useNativeDriver: true });

    let anim: Animated.CompositeAnimation | null = null;
    if (kind === 'confirm') {
      anim = Animated.loop(Animated.stagger(850, [ripple(ring1, 2000), ripple(ring2, 2000)]));
    } else if (kind === 'success') {
      anim = Animated.parallel([
        ripple(ring1, 1100),
        Animated.spring(pop, { toValue: 1, friction: 5, tension: 120, useNativeDriver: true }),
      ]);
    } else if (kind === 'error') {
      anim = Animated.sequence(
        [-7, 7, -5, 5, -2, 0].map((x) =>
          Animated.timing(shake, { toValue: x, duration: 70, useNativeDriver: true })
        )
      );
    } else if (kind === 'warning') {
      anim = ripple(ring1, 1200);
    }
    anim?.start();
    return () => anim?.stop();
  }, [kind, reduce, ring1, ring2, pop, shake]);

  return (
    <View style={modalStyles.signalWrap}>
      {kind !== 'info' ? <Ripple color={color} progress={ring1} /> : null}
      {kind === 'confirm' ? <Ripple color={color} progress={ring2} /> : null}
      <Animated.View
        style={[
          modalStyles.signalCore,
          {
            backgroundColor: withAlpha(color, 0.16),
            borderColor: withAlpha(color, 0.55),
            transform: [{ scale: pop }, { translateX: shake }],
          },
        ]}
      >
        <Ionicons name={icon} size={30} color={color} />
      </Animated.View>
    </View>
  );
}

/** Press-and-hold button. The fill grows while held; letting go early cancels. */
function HoldButton({
  label,
  color,
  onComplete,
}: {
  label: string;
  color: string;
  onComplete: () => void;
}) {
  const { colors, modalStyles } = useLocationTheme();
  const progress = useRef(new Animated.Value(0)).current;
  const holding = useRef(false);
  const done = useRef(false);

  const finish = () => {
    if (done.current) return;
    done.current = true;
    onComplete();
  };

  const start = () => {
    if (done.current) return;
    holding.current = true;
    Animated.timing(progress, {
      toValue: 1,
      duration: 900,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (finished && holding.current) finish();
    });
  };

  const cancel = () => {
    holding.current = false;
    if (done.current) return;
    progress.stopAnimation();
    Animated.timing(progress, { toValue: 0, duration: 160, useNativeDriver: false }).start();
  };

  return (
    <Pressable
      onPressIn={start}
      onPressOut={cancel}
      style={[
        modalStyles.btn,
        modalStyles.holdBtn,
        { borderColor: color, backgroundColor: withAlpha(color, 0.1) },
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Press and hold to confirm"
      accessibilityActions={[{ name: 'activate', label }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'activate') finish();
      }}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          modalStyles.holdFill,
          {
            backgroundColor: color,
            width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
          },
        ]}
      />
      <Ionicons name="finger-print" size={16} color={colors.text} />
      <Text style={modalStyles.holdText}>
        Hold to {label.charAt(0).toLowerCase()}
        {label.slice(1)}
      </Text>
    </Pressable>
  );
}

function StatusModal({
  visible,
  onClose,
  kind,
  tone,
  icon,
  eyebrow,
  title,
  message,
  note,
  detail,
  facts,
  primary,
  secondary,
}: StatusModalOptions & { visible: boolean; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const { colors, modalStyles, tones } = useLocationTheme();
  const defaults = KIND_DEFAULTS[kind];
  const color = tones[tone ?? defaults.tone];
  const stacked = width < 560;
  const primaryLabel = primary?.label ?? defaults.primary;

  const runPrimary = () => {
    onClose();
    primary?.onPress?.();
  };
  const runSecondary = () => {
    onClose();
    secondary?.onPress?.();
  };

  return (
    <ModalShell visible={visible} onClose={onClose}>
      <View
        style={[
          modalStyles.card,
          { borderTopColor: withAlpha(color, 0.6), maxHeight: Math.round(height * 0.86) },
          stacked && modalStyles.cardStacked,
        ]}
        accessibilityViewIsModal
        accessibilityLiveRegion={kind === 'error' || kind === 'warning' ? 'assertive' : 'polite'}
      >
        <View
          style={[
            modalStyles.panel,
            stacked ? modalStyles.panelStacked : modalStyles.panelSide,
            { backgroundColor: withAlpha(color, 0.07), borderColor: withAlpha(color, 0.18) },
          ]}
        >
          <Contours color={color} />
          <Signal kind={kind} color={color} icon={icon ?? defaults.icon} />
        </View>

        <View style={modalStyles.right}>
          <ScrollView
            style={modalStyles.scroll}
            contentContainerStyle={modalStyles.content}
            showsVerticalScrollIndicator={false}
          >
            {eyebrow ? <Text style={[modalStyles.eyebrow, { color }]}>{eyebrow}</Text> : null}
            <Text style={modalStyles.title} accessibilityRole="header">
              {title}
            </Text>
            {message ? <Text style={modalStyles.message}>{message}</Text> : null}

            {facts && facts.length > 0 ? (
              <View style={modalStyles.facts}>
                {facts.map((f) => (
                  <View key={f.label} style={modalStyles.fact}>
                    <Ionicons name={f.icon} size={14} color={color} />
                    <View style={{ flexShrink: 1 }}>
                      <Text style={modalStyles.factLabel}>{f.label}</Text>
                      <Text style={modalStyles.factValue} numberOfLines={1}>
                        {f.value}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            ) : null}

            {note ? (
              <View
                style={[
                  modalStyles.note,
                  { backgroundColor: withAlpha(color, 0.08), borderColor: withAlpha(color, 0.22) },
                ]}
              >
                <Ionicons name="information-circle-outline" size={15} color={color} />
                <Text style={modalStyles.noteText}>{note}</Text>
              </View>
            ) : null}

            {detail ? (
              <View style={modalStyles.detail}>
                <Text style={modalStyles.detailLabel}>Details</Text>
                <Text style={modalStyles.detailText} numberOfLines={4}>
                  {detail}
                </Text>
              </View>
            ) : null}
          </ScrollView>

          <View style={modalStyles.actions}>
            {secondary ? (
              <TouchableOpacity
                onPress={runSecondary}
                activeOpacity={0.8}
                style={[modalStyles.btn, modalStyles.ghostBtn]}
                accessibilityRole="button"
              >
                <Text style={modalStyles.ghostText}>{secondary.label}</Text>
              </TouchableOpacity>
            ) : null}

            {primary?.hold ? (
              <HoldButton label={primaryLabel} color={color} onComplete={runPrimary} />
            ) : (
              <TouchableOpacity
                onPress={runPrimary}
                activeOpacity={0.85}
                style={[modalStyles.btn, { backgroundColor: color, borderColor: color }]}
                accessibilityRole="button"
              >
                <Text
                  style={[
                    modalStyles.btnText,
                    { color: colors.background },
                  ]}
                >
                  {primaryLabel}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    </ModalShell>
  );
}

/** show(...) from anywhere in the screen; render `element` once. */
function useStatusModal() {
  const [state, setState] = useState<{ open: boolean; options: StatusModalOptions | null }>({
    open: false,
    options: null,
  });
  const show = useCallback((options: StatusModalOptions) => setState({ open: true, options }), []);
  const hide = useCallback(() => setState((s) => ({ ...s, open: false })), []);
  // Keep the last options while the dialog animates out.
  const element = state.options ? (
    <StatusModal {...state.options} visible={state.open} onClose={hide} />
  ) : null;
  return { show, element };
}

function createModalStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    root: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
    },
    scrim: { backgroundColor: 'rgba(4,8,13,0.66)' },
    card: {
      width: '100%',
      maxWidth: 640,
      flexDirection: 'row',
      backgroundColor: colors.surface,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: 'hidden',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 16 },
      shadowOpacity: 0.45,
      shadowRadius: 28,
      elevation: 20,
    },
    cardStacked: { flexDirection: 'column' },
    panel: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    panelSide: { width: 168, borderRightWidth: 1 },
    panelStacked: { height: 120, borderBottomWidth: 1 },
    signalWrap: { width: 72, height: 72, alignItems: 'center', justifyContent: 'center' },
    signalCore: {
      width: 64,
      height: 64,
      borderRadius: 32,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1.5,
    },
    ripple: { position: 'absolute', width: 64, height: 64, borderRadius: 32, borderWidth: 2 },
    right: { flex: 1, minWidth: 0 },
    scroll: { flexShrink: 1 },
    content: { padding: 18, paddingBottom: 10, gap: 8 },
    eyebrow: { fontSize: 11.5, fontWeight: '800', letterSpacing: 0.6 },
    title: { color: colors.text, fontSize: 17, fontWeight: '800', letterSpacing: -0.2 },
    message: { color: colors.textSecondary, fontSize: 13, lineHeight: 19 },
    facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
    fact: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 7,
      paddingHorizontal: 10,
      borderRadius: 10,
      backgroundColor: colors.surfaceSubtle,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      maxWidth: '100%',
    },
    factLabel: { color: colors.textMuted, fontSize: 10.5 },
    factValue: { color: colors.text, fontSize: 12.5, fontWeight: '700', fontVariant: ['tabular-nums'] },
    note: { flexDirection: 'row', gap: 8, padding: 10, borderRadius: 10, borderWidth: 1, marginTop: 2 },
    noteText: { flex: 1, color: colors.textSecondary, fontSize: 12, lineHeight: 17 },
    detail: {
      marginTop: 2,
      padding: 10,
      borderRadius: 10,
      backgroundColor: colors.surfaceSubtle,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    detailLabel: { color: colors.textMuted, fontSize: 10.5, fontWeight: '700', marginBottom: 3 },
    detailText: { color: colors.textSecondary, fontSize: 11, lineHeight: 16, fontFamily: MONO },
    actions: { flexDirection: 'row', gap: 8, paddingHorizontal: 18, paddingBottom: 16, paddingTop: 6 },
    btn: {
      flex: 1,
      height: 42,
      borderRadius: 11,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      borderWidth: 1,
      overflow: 'hidden',
    },
    btnText: { fontSize: 13.5, fontWeight: '800' },
    ghostBtn: { flex: 0.8, backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
    ghostText: { color: colors.text, fontSize: 13.5, fontWeight: '600' },
    holdBtn: { flex: 1.3 },
    holdFill: { position: 'absolute', left: 0, top: 0, bottom: 0 },
    holdText: { color: colors.text, fontSize: 13.5, fontWeight: '800' },
  });
}

export default function LocationScreen() {
  const { colors, styles } = useLocationTheme();
  const router = useRouter();
  const { fromProfile } = useLocalSearchParams<{ fromProfile?: string }>();
  const {
    lastLocation,
    trackingStatus,
    isLoading,
    permissions,
    startTracking,
    stopTracking,
    requestPermissions,
    getSOS,
    getLocationHistory,
    retryUploads,
  } = useLocationTracking();

  const [history, setHistory] = useState<LocationData[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [sosResult, setSosResult] = useState<LocationData | null>(null);
  const [pendingSos, setPendingSos] = useState<PendingSosAlert | null>(null);
  const [sosSending, setSosSending] = useState(false);
  const [pendingSosLoaded, setPendingSosLoaded] = useState(false);
  const [pendingSosPersisted, setPendingSosPersisted] = useState(false);
  const sosSendingRef = useRef(false);
  const { show, element: statusModal } = useStatusModal();

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const data = await getLocationHistory();
      setHistory(data.slice(-8).reverse()); // Show latest 8
    } finally {
      setHistoryLoading(false);
    }
  }, [getLocationHistory]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    getPendingSosAlert()
      .then((alert) => {
        setPendingSos(alert);
        setPendingSosPersisted(Boolean(alert));
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : 'Unable to load the saved SOS retry.';
        show({
          kind: 'warning',
          eyebrow: 'Emergency',
          title: 'Saved SOS unavailable',
          message: 'SAKA could not load the SOS alert saved on this device.',
          detail: message,
        });
      })
      .finally(() => setPendingSosLoaded(true));
  }, []);

  useEffect(() => {
    if (!pendingSos) return;
    const alertToWatch = pendingSos;
    return subscribeToSosAlertSent((sentAlert) => {
      if (sentAlert.id !== alertToWatch.id || sosSendingRef.current) return;
      setPendingSos(null);
      setPendingSosPersisted(false);
      show({
        kind: 'success',
        eyebrow: 'Emergency',
        title: 'SOS alert sent',
        message: 'Your saved location and account were sent to the SAKA admin Emergencies view.',
        note: 'Emergency contacts and public authorities were not automatically contacted.',
      });
    });
  }, [pendingSos, show]);

  useEffect(() => {
    if (lastLocation) void loadHistory();
  }, [lastLocation?.timestamp, loadHistory]);

  const handleToggleTracking = async () => {
    if (trackingStatus.isForegroundActive) {
      await stopTracking();
      await locationService.stopBackgroundTracking();
    } else {
      if (!permissions.foreground) {
        const granted = await requestPermissions();
        if (!granted) return;
      }
      const started = await startTracking();
      if (started) {
        const backgroundStarted = await locationService.startBackgroundTracking();
        if (!backgroundStarted) {
          show({
            kind: 'warning',
            eyebrow: 'Tracking',
            title: 'Background tracking unavailable',
            message: 'Tracking will continue while the app is open.',
            note: 'Allow background location access to keep tracking after you leave the app.',
          });
        }
      }
    }
  };

  const sendSOS = async (retryAlert?: PendingSosAlert) => {
    if (sosSendingRef.current) return;

    sosSendingRef.current = true;
    setSosSending(true);
    let alertToSend = retryAlert;
    let retrySaved = Boolean(retryAlert) && pendingSosPersisted;
    let storageError: string | null = null;

    try {
      if (!alertToSend) {
        const location = await getSOS();
        if (!location) {
          show({
            kind: 'error',
            eyebrow: 'Emergency',
            title: 'SOS not sent',
            message: 'SAKA could not get a GPS location, so the emergency alert was not sent.',
            note: 'Check location permission and GPS, then try again.',
          });
          return;
        }

        setSosResult(location);
        alertToSend = await createSosAlert(location);
        setPendingSos(alertToSend);
      }

      if (!retrySaved) {
        try {
          await savePendingSosAlert(alertToSend);
          retrySaved = true;
          setPendingSosPersisted(true);
        } catch (error) {
          storageError = error instanceof Error ? error.message : String(error);
          console.error('Unable to persist SOS retry:', error);
          setPendingSosPersisted(false);
        }
      }

      try {
        const sentAlert = retrySaved ? await flushPendingSosAlert() : null;
        if (!retrySaved) {
          throw new Error('The SOS retry copy was not saved on this device.');
        }
        if (!sentAlert) {
          show({
            kind: 'warning',
            eyebrow: 'Emergency',
            title: 'SOS queued for delivery',
            message: 'Your location is saved on this device. SAKA will retry automatically when it can connect to the system.',
            note: 'If you close the app, the saved alert will be retried the next time you open it.',
            facts: [
              {
                icon: 'location-outline',
                label: 'Saved location',
                value: `${formatCoord(alertToSend.latitude)}, ${formatCoord(alertToSend.longitude)}`,
              },
            ],
          });
          return;
        }
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        const retryMessage = retrySaved
          ? 'The alert is saved on this device and will be retried automatically when the system is reachable. You can also tap Retry Unsent SOS.'
          : `A retry copy could not be saved (${storageError ?? 'storage unavailable'}). Keep this screen open and retry; the alert may not survive closing the app.`;
        show({
          kind: 'error',
          eyebrow: 'Emergency',
          title: 'SOS delivery not confirmed',
          message: 'SAKA could not confirm that the alert reached the admin system.',
          note: retryMessage,
          detail,
          facts: [
            { icon: 'save-outline', label: 'Saved on this device', value: retrySaved ? 'Yes' : 'No' },
            {
              icon: 'location-outline',
              label: 'Location',
              value: `${formatCoord(alertToSend.latitude)}, ${formatCoord(alertToSend.longitude)}`,
            },
          ],
        });
        return;
      }

      try {
        if (retrySaved) await clearPendingSosAlert(alertToSend.id);
        setPendingSos(null);
        setPendingSosPersisted(false);
        show({
          kind: 'success',
          eyebrow: 'Emergency',
          title: 'SOS alert sent',
          message: 'Your location and account were sent to the SAKA admin Emergencies view.',
          note: 'Emergency contacts and public authorities were not automatically contacted.',
          facts: [
            {
              icon: 'location-outline',
              label: 'Location sent',
              value: `${formatCoord(alertToSend.latitude)}, ${formatCoord(alertToSend.longitude)}`,
            },
            { icon: 'time-outline', label: 'Time', value: formatTime(alertToSend.timestamp) },
          ],
        });
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        show({
          kind: 'success',
          eyebrow: 'Emergency',
          title: 'SOS alert sent',
          message: 'The admin system received your alert.',
          note: 'SAKA could not clear its saved retry copy. Retrying is safe and will not create a duplicate alert.',
          detail,
        });
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      show({
        kind: 'error',
        eyebrow: 'Emergency',
        title: 'SOS not sent',
        message: 'SAKA could not prepare the alert.',
        detail,
      });
    } finally {
      sosSendingRef.current = false;
      setSosSending(false);
    }
  };

  const handleSOS = () => {
    if (!pendingSosLoaded || sosSendingRef.current) return;

    const alertToRetry = pendingSos;

    show({
      kind: 'confirm',
      tone: 'danger',
      icon: 'warning',
      eyebrow: 'Emergency',
      title: alertToRetry ? 'Retry this SOS alert?' : 'Send an SOS alert?',
      message: alertToRetry
        ? 'This sends the same alert again. It will not create a duplicate.'
        : 'This sends your current GPS location to the SAKA admin Emergencies view.',
      note: 'This will not automatically contact your emergency contacts or public authorities.',
      facts: alertToRetry
        ? [
            {
              icon: 'location-outline',
              label: 'Saved location',
              value: `${formatCoord(alertToRetry.latitude)}, ${formatCoord(alertToRetry.longitude)}`,
            },
            { icon: 'time-outline', label: 'Saved at', value: new Date(alertToRetry.timestamp).toLocaleString() },
          ]
        : undefined,
      primary: {
        label: alertToRetry ? 'Retry SOS' : 'Send SOS',
        hold: true,
        onPress: () => {
          void sendSOS(alertToRetry ?? undefined);
        },
      },
      secondary: { label: 'Cancel' },
    });
  };

  const handleRetryUploads = async () => {
    const result = await retryUploads();
    await loadHistory();

    if (result.error) {
      show({
        kind: 'warning',
        eyebrow: 'Sync',
        title: 'Sync incomplete',
        message: 'Check your connection and try again.',
        facts: [
          { icon: 'cloud-done-outline', label: 'Synced', value: String(result.uploaded) },
          { icon: 'time-outline', label: 'Still pending', value: String(result.remaining) },
        ],
      });
    } else if (result.uploaded === 0) {
      show({
        kind: 'info',
        eyebrow: 'Sync',
        title: 'Nothing to sync',
        message: 'There are no pending locations to upload.',
      });
    } else {
      show({
        kind: 'success',
        eyebrow: 'Sync',
        title: 'Sync complete',
        message: `${result.uploaded} location${result.uploaded === 1 ? '' : 's'} synced successfully.`,
      });
    }
  };

  const formatCoord = (val: number, decimals = 5) => val.toFixed(decimals);

  const formatTime = (timestamp: string) => {
    const d = new Date(timestamp);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };

  const formatAccuracy = (acc?: number) =>
    acc != null ? `±${acc.toFixed(0)}m` : '—';

  const trackingIcon = trackingStatus.isForegroundActive
    ? 'radio-button-on'
    : 'radio-button-off';

  const trackingColor = trackingStatus.isForegroundActive ? colors.success : colors.accent;

  const handleBack = () => {
    if (fromProfile === '1') {
      useProfileCardStore.getState().requestReopen();
    }
    router.back();
  };

  return (
    <View style={styles.page}>
      <View style={styles.card}>
        {/* ── Left panel ── */}
        <View style={styles.leftPanel}>
          <Text style={styles.pageTitle}>Location Tracker</Text>
          <Text style={styles.pageSubtitle}>
            Real-time GPS tracking for hiking safety
          </Text>
          <View style={styles.dividerH} />

          {/* Current coordinates */}
          {isLoading && !lastLocation ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={colors.accent} />
              <Text style={styles.loadingText}>Acquiring location…</Text>
            </View>
          ) : lastLocation ? (
            <>
              <Text style={styles.coordLabel}>Latitude</Text>
              <Text style={styles.coordValue}>{formatCoord(lastLocation.latitude)}°</Text>

              <Text style={styles.coordLabel}>Longitude</Text>
              <Text style={styles.coordValue}>{formatCoord(lastLocation.longitude)}°</Text>

              <View style={styles.metaRow}>
                <View style={styles.metaChip}>
                  <Ionicons name="navigate-outline" size={9} color={colors.textMuted} />
                  <Text style={styles.metaChipText}>{formatAccuracy(lastLocation.accuracy)}</Text>
                </View>
                {lastLocation.altitude != null && (
                  <View style={styles.metaChip}>
                    <Ionicons name="trending-up-outline" size={9} color={colors.textMuted} />
                    <Text style={styles.metaChipText}>{lastLocation.altitude.toFixed(0)}m alt</Text>
                  </View>
                )}
                {lastLocation.speed != null && lastLocation.speed > 0 && (
                  <View style={styles.metaChip}>
                    <Ionicons name="speedometer-outline" size={9} color={colors.textMuted} />
                    <Text style={styles.metaChipText}>{lastLocation.speed.toFixed(1)} m/s</Text>
                  </View>
                )}
              </View>

              <Text style={styles.timestampText}>
                Updated {formatTime(lastLocation.timestamp)}
              </Text>
            </>
          ) : (
            <Text style={styles.noDataText}>
              No location data yet. Start tracking to see your coordinates.
            </Text>
          )}

          {/* Upload queue notice */}
          {trackingStatus.queuedUploads > 0 && (
            <TouchableOpacity
              style={styles.queueBadge}
              onPress={handleRetryUploads}
              disabled={isLoading}
              accessibilityRole="button"
              accessibilityLabel={`Sync ${trackingStatus.queuedUploads} pending locations`}
            >
              {isLoading ? (
                <ActivityIndicator size="small" color={colors.accent} />
              ) : (
                <Ionicons name="cloud-upload-outline" size={10} color={colors.accent} />
              )}
              <Text style={styles.queueBadgeText}>
                {isLoading
                  ? 'Syncing locations…'
                  : `${trackingStatus.queuedUploads} pending upload${trackingStatus.queuedUploads > 1 ? 's' : ''} — tap to sync`}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* ── Vertical divider ── */}
        <View style={styles.dividerV} />

        {/* ── Right panel ── */}
        <View style={styles.rightPanel}>
          <View style={styles.listHeader}>
            <Text style={styles.listTitle}>Tracking Controls</Text>
            <TouchableOpacity
              onPress={handleBack}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Go back"
            >
              <Ionicons name="arrow-back" size={14} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          {/* Status pane */}
          <View style={styles.tabPane}>
            {/* Tracking toggle */}
            <View style={styles.statusRow}>
              <View style={[styles.statusDot, { backgroundColor: trackingColor }]} />
              <Text style={styles.statusLabel}>
                {trackingStatus.isForegroundActive
                  ? trackingStatus.isBackgroundActive
                    ? 'Tracking active · background enabled'
                    : 'Tracking active'
                  : trackingStatus.isBackgroundActive
                  ? 'Background only'
                  : 'Not tracking'}
              </Text>
              {!trackingStatus.isOnline && (
                <View style={styles.offlineBadge}>
                  <Text style={styles.offlineBadgeText}>Offline</Text>
                </View>
              )}
            </View>

            {/* Toggle button */}
            <TouchableOpacity
              style={[
                styles.tabPaneBtn,
                trackingStatus.isForegroundActive && styles.tabPaneBtnActive,
              ]}
              onPress={handleToggleTracking}
              disabled={isLoading}
            >
              {isLoading ? (
                <ActivityIndicator size="small" color={colors.accent} />
              ) : (
                <>
                  <Ionicons
                    name={trackingIcon}
                    size={11}
                    color={trackingColor}
                  />
                  <Text
                    style={[
                      styles.tabPaneBtnText,
                      trackingStatus.isForegroundActive && styles.tabPaneBtnTextActive,
                    ]}
                  >
                    {trackingStatus.isForegroundActive ? 'Stop Tracking' : 'Start Tracking'}
                  </Text>
                </>
              )}
            </TouchableOpacity>

            {/* SOS button */}
            <TouchableOpacity
              style={styles.sosBtn}
              onPress={handleSOS}
              disabled={isLoading || sosSending || !pendingSosLoaded}
            >
              {sosSending
                ? <ActivityIndicator size="small" color={colors.danger} />
                : <Ionicons name="alert-circle-outline" size={11} color={colors.danger} />}
              <Text style={styles.sosBtnText}>
                {sosSending
                  ? 'Sending SOS…'
                  : !pendingSosLoaded
                    ? 'Checking SOS status…'
                    : pendingSos
                      ? 'Retry Unsent SOS'
                      : 'Send SOS Alert'}
              </Text>
            </TouchableOpacity>

            {pendingSos && (
              <Text style={styles.sosPendingText}>
                Delivery is not confirmed. Saved location: {formatCoord(pendingSos.latitude)}, {formatCoord(pendingSos.longitude)} · {formatTime(pendingSos.timestamp)}
              </Text>
            )}

            {sosResult && (
              <View style={styles.sosResult}>
                <Text style={styles.sosResultTitle}>SOS Coordinates</Text>
                <Text style={styles.sosResultCoord}>
                  {formatCoord(sosResult.latitude)}, {formatCoord(sosResult.longitude)}
                </Text>
                <Text style={styles.sosResultTime}>{formatTime(sosResult.timestamp)}</Text>
              </View>
            )}

            {/* ── Location history ── */}
            <View style={styles.historyHeader}>
              <Text style={styles.historyTitle}>Recent Waypoints</Text>
              <TouchableOpacity onPress={loadHistory}>
                <Ionicons name="refresh" size={11} color={colors.accent} />
              </TouchableOpacity>
            </View>

            {historyLoading ? (
              <ActivityIndicator size="small" color={colors.accent} style={{ marginTop: 6 }} />
            ) : history.length === 0 ? (
              <Text style={styles.noHistoryText}>No waypoints recorded yet.</Text>
            ) : (
              <ScrollView
                style={styles.historyList}
                showsVerticalScrollIndicator={false}
                nestedScrollEnabled
              >
                {history.map((item, i) => (
                  <View
                    key={item.timestamp + i}
                    style={[styles.historyRow, i === history.length - 1 && styles.historyRowLast]}
                  >
                    <View style={styles.historyDot} />
                    <View style={styles.historyInfo}>
                      <Text style={styles.historyCoord} numberOfLines={1}>
                        {formatCoord(item.latitude, 4)}, {formatCoord(item.longitude, 4)}
                      </Text>
                      <Text style={styles.historyMeta}>
                        {formatTime(item.timestamp)} · {formatAccuracy(item.accuracy)}
                      </Text>
                    </View>
                  </View>
                ))}
              </ScrollView>
            )}
          </View>
        </View>
      </View>
      {statusModal}
    </View>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    page: {
      flex: 1,
      backgroundColor: colors.background,
      padding: 24,
      justifyContent: 'center',
      alignItems: 'center',
    },
    card: {
      width: '92%',
      maxWidth: 960,
      minHeight: 320,
      flexDirection: 'row',
      backgroundColor: colors.surface,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      overflow: 'hidden',
    },
    leftPanel: { flex: 1, padding: 24, backgroundColor: colors.surfaceAlt },
    pageTitle: { color: colors.text, fontSize: 22, fontWeight: '800', marginBottom: 8 },
    pageSubtitle: { color: colors.textSecondary, fontSize: 12, marginBottom: 18, lineHeight: 18 },
    dividerH: { height: 1, backgroundColor: colors.borderSubtle, marginBottom: 18 },
    loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
    loadingText: { color: colors.text, fontSize: 12 },
    coordLabel: {
      color: colors.textMuted,
      fontSize: 10,
      textTransform: 'uppercase',
      letterSpacing: 1,
      marginBottom: 2,
    },
    coordValue: {
      color: colors.accent,
      fontSize: 26,
      fontWeight: '900',
      marginBottom: 10,
      letterSpacing: -0.5,
    },
    metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
    metaChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 6,
      backgroundColor: colors.surfaceSubtle,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    metaChipText: { color: colors.textSecondary, fontSize: 10 },
    timestampText: { color: colors.textFaint, fontSize: 10, marginTop: 4 },
    noDataText: { color: colors.textMuted, fontSize: 12, lineHeight: 18, marginTop: 8 },
    queueBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: 14,
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: 8,
      backgroundColor: colors.accentSubtle,
      borderWidth: 1,
      borderColor: colors.accentBorder,
    },
    queueBadgeText: { color: colors.accent, fontSize: 10 },
    dividerV: { width: 1, backgroundColor: colors.borderSubtle },
    rightPanel: { flex: 1, padding: 24, backgroundColor: colors.background },
    listHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 14,
    },
    listTitle: {
      color: colors.textSecondary,
      fontSize: 10,
      fontWeight: '600',
      textTransform: 'uppercase',
      letterSpacing: 1,
    },
    closeBtn: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: colors.surfaceSubtle,
      justifyContent: 'center',
      alignItems: 'center',
    },
    tabPane: { flex: 1, gap: 10 },
    statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
    statusDot: { width: 7, height: 7, borderRadius: 4 },
    statusLabel: { color: colors.textSecondary, fontSize: 12, flex: 1 },
    offlineBadge: {
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 4,
      backgroundColor: colors.accentSubtle,
      borderWidth: 1,
      borderColor: colors.accentBorder,
    },
    offlineBadgeText: { color: colors.accent, fontSize: 9, fontWeight: '700' },
    tabPaneBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderRadius: 10,
      backgroundColor: colors.accentSubtle,
      borderWidth: 1,
      borderColor: colors.accentBorder,
    },
    tabPaneBtnActive: { backgroundColor: colors.successSubtle, borderColor: colors.successBorder },
    tabPaneBtnText: { color: colors.accent, fontSize: 12, fontWeight: '700' },
    tabPaneBtnTextActive: { color: colors.success },
    sosBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderRadius: 10,
      backgroundColor: colors.dangerSubtle,
      borderWidth: 1,
      borderColor: colors.dangerBorder,
    },
    sosBtnText: { color: colors.danger, fontSize: 12, fontWeight: '700' },
    sosResult: {
      padding: 10,
      borderRadius: 8,
      backgroundColor: colors.dangerSubtle,
      borderWidth: 1,
      borderColor: colors.dangerBorder,
    },
    sosResultTitle: {
      color: colors.danger,
      fontSize: 9,
      fontWeight: '700',
      textTransform: 'uppercase',
      letterSpacing: 1,
      marginBottom: 3,
    },
    sosResultCoord: { color: colors.text, fontSize: 12, fontWeight: '700' },
    sosResultTime: { color: colors.textMuted, fontSize: 10, marginTop: 2 },
    sosPendingText: { color: colors.danger, fontSize: 9, lineHeight: 13, marginTop: 4 },
    historyHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 4,
      marginBottom: 6,
    },
    historyTitle: {
      color: colors.textMuted,
      fontSize: 10,
      fontWeight: '600',
      textTransform: 'uppercase',
      letterSpacing: 1,
    },
    historyList: { maxHeight: 160 },
    historyRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 6,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    historyRowLast: { borderBottomWidth: 0 },
    historyDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.accent },
    historyInfo: { flex: 1 },
    historyCoord: { color: colors.textSecondary, fontSize: 11, fontWeight: '500' },
    historyMeta: { color: colors.textFaint, fontSize: 9, marginTop: 1 },
    noHistoryText: { color: colors.textFaint, fontSize: 11 },
  });
}