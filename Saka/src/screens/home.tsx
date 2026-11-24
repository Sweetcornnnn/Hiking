// screens/Home.tsx
import React, { useState, useRef, useEffect, useCallback, useMemo, memo } from 'react';
import {
  View,
  Text,
  Animated,
  Easing,
  StyleSheet,
  Image,
  TouchableOpacity,
  Pressable,
  Modal,
  Platform,
  BackHandler,
  Alert,
  AppState,
  AccessibilityInfo,
  ActivityIndicator,
  ToastAndroid,
  useWindowDimensions,
  type AppStateStatus,
  type ImageSourcePropType,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useAuthStore } from '../store/authStore';
import { useWildTrackStore } from '../store/wildtrackStore';
import ProfileCard from '../components/ProfileCard';
import OfflineStatusIndicator from '../components/OfflineStatusIndicator';
import GlobalChatNotifier from '../components/chat/GlobalChatNotifier';
import {
  AnimatedMessageIcon,
  type AnimatedMessageIconHandle,
  type ChatNotificationPayload,
} from '../components/chat/AnimatedMessageIcon';
import {
  ChatNotificationProvider,
  useChatNotifications,
} from '../components/chat/ChatNotificationContext';
import { mountainService, Mountain } from '../services/mountainService';
import { eventService } from '../services/eventService';
import { persistProfileAvatarLocally } from '../services/profileAvatarService';
import { MOUNTAIN_VIDEOS } from '../services/homeVideoAssets';
import { getUnreadMountainAlertCounts } from '../services/mountainAlertReadService';
import { managerService } from '../services/managerService';
import { buildPermitDetails, useHikePermit } from '../components/HikePermitModal';
import {
  acknowledgeEventRsvpNotifications,
  attachEventRsvpNotificationListeners,
  clearLastEventRsvpNotification,
  getLastEventRsvpNotification,
  getPendingEventRsvpNotifications,
  registerEventRsvpPushToken,
} from '../services/eventRsvpNotifications';
import type { MountainTips } from '../data/mountainTips';
import {
  ACCENT_GOLD,
  BG_CARD,
  BG_SUBTLE,
  BORDER_SUBTLE,
  SPACING,
  TEXT_DANGER,
} from '../theme/designTokens';
import { useTutorial, TutorialHelpButton } from '../components/TutorialModal';
import { todayISO } from '../components/events/TrailKit';

const DIFFICULTY_COLORS: Record<string, string> = {
  Easy: '#4CAF81',
  Moderate: '#F0A500',
  Hard: '#E05C3A',
  Expert: '#C0392B',
};

// Keep a player only for the selected slide; adjacent slides show fallback images.
const VIDEO_WINDOW = 1;
const SAKA_LOGO = require('../../assets/images/SakaLogo.png');

const MOUNTAIN_FALLBACK_IMAGES: Record<string, ImageSourcePropType> = {
  '2cd5666c-1deb-4499-812e-eb95a992ef68': require('../../assets/HomeScreenFallbackImages/Mt. Balinsayaw.png'),
  'd39ff04a-069b-4d90-b448-f66e6ae05772': require('../../assets/HomeScreenFallbackImages/Mount. M.png'),
  '219d0ca0-dba5-41cd-b6cd-414c5d7e98e6': require('../../assets/HomeScreenFallbackImages/Mt. Madja-as.png'),
  'f2173971-80bf-40dd-96e9-c6b015be194b': require('../../assets/HomeScreenFallbackImages/Pandan Hills.png'),
  'e8dbcdf2-2120-4ed4-a677-69f9a2c7dc65': require('../../assets/HomeScreenFallbackImages/Mt. Nangtud.png'),
};

// Optional haptics: works if expo-haptics is installed, silently does nothing if not.
let Haptics: { selectionAsync?: () => Promise<void> } | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  Haptics = require('expo-haptics');
} catch {
  Haptics = null;
}
const hapticTick = () => {
  try { void Haptics?.selectionAsync?.(); } catch {}
};

async function fetchUpcomingEventCounts(): Promise<Record<string, number>> {
  const events = await eventService.getPublicEvents({ dateFrom: todayISO() });
  return events.reduce<Record<string, number>>((counts, event) => {
    counts[event.mountain_id] = (counts[event.mountain_id] ?? 0) + 1;
    return counts;
  }, {});
}

function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => { if (mounted) setReduce(value); })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

function MountainFallback({ image }: { image?: ImageSourcePropType }) {
  if (image) {
    return (
      <ExpoImage
        source={image}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
      />
    );
  }
  return (
    <View style={styles.fullScreenVideoPlaceholder}>
      <Ionicons name="videocam-outline" size={80} color="#8B7355" />
    </View>
  );
}

function MountainVideo({
  source,
  fallbackImage,
  isActive,
}: {
  source: number;
  fallbackImage?: ImageSourcePropType;
  isActive: boolean;
}) {
  const player = useVideoPlayer(source, (videoPlayer) => {
    videoPlayer.loop = true;
    videoPlayer.muted = true;
    videoPlayer.bufferOptions = {
      maxBufferBytes: 4_000_000,
      preferredForwardBufferDuration: 3,
      minBufferForPlayback: 1,
      prioritizeTimeOverSizeThreshold: false,
    };
  });
  const fallbackOpacity = useRef(new Animated.Value(1)).current;
  const [videoErrored, setVideoErrored] = useState(false);
  const hasRetriedRef = useRef(false);

  useEffect(() => {
    if (videoErrored) return;
    if (isActive) {
      try { player.play(); } catch {}
    } else {
      try { player.pause(); } catch {}
    }
  }, [isActive, player, videoErrored]);

  useEffect(() => {
    const sub = player.addListener('statusChange', ({ status, error }) => {
      if (status === 'error') {
        if (!hasRetriedRef.current) {
          hasRetriedRef.current = true;
          fallbackOpacity.setValue(1);
          void player.replaceAsync(source).catch(() => setVideoErrored(true));
          return;
        }
        setVideoErrored(true);
        fallbackOpacity.setValue(1);
        return;
      }
      if (status === 'readyToPlay') {
        setVideoErrored(false);
        hasRetriedRef.current = false;
      }
      try {
        player.loop = true;
        player.muted = true;
      } catch {}
      if (status === 'readyToPlay' && isActive) {
        try { player.play(); } catch {}
      }
    });
    return () => sub.remove();
  }, [isActive, player, source]);

  useEffect(() => {
    const onChange = (state: AppStateStatus) => {
      if (state === 'active' && isActive && !videoErrored) {
        try { player.loop = true; player.muted = true; } catch {}
        try { player.play(); } catch {}
      } else if (state === 'background' || state === 'inactive') {
        try { player.pause(); } catch {}
      }
    };
    const sub = AppState.addEventListener('change', onChange);
    return () => sub.remove();
  }, [isActive, player, videoErrored]);

  if (videoErrored) return <MountainFallback image={fallbackImage} />;

  return (
    <View style={StyleSheet.absoluteFill}>
      <MountainFallback image={fallbackImage} />
      <View style={styles.videoOverlay} pointerEvents="none">
        <VideoView
          style={StyleSheet.absoluteFill}
          player={player}
          nativeControls={false}
          contentFit="cover"
          surfaceType="textureView"
          onFirstFrameRender={() =>
            Animated.timing(fallbackOpacity, {
              toValue: 0,
              duration: 260,
              easing: Easing.out(Easing.quad),
              useNativeDriver: true,
            }).start()
          }
        />
      </View>
      <Animated.View
        style={[StyleSheet.absoluteFill, { opacity: fallbackOpacity }]}
        pointerEvents="none"
      >
        <MountainFallback image={fallbackImage} />
      </Animated.View>
    </View>
  );
}

// ── Buttons that announce things ───────────────────────────
// No badges. When a mountain has an alert or an upcoming event, the button
// itself stretches open to show an event note or alert title, holds for a few
// seconds, folds back, and peeks open again every so often while its slide is
// the active one. With reduce-motion on, nothing animates.
const EVENT_NOTES = ['Hike on!', 'Boots up!', 'Snack time!', 'Trail pals!'];

// Same mountain always gets the same event note, so it doesn't change on every render.
const pickNote = (notes: string[], seed: string) => {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return notes[Math.abs(h) % notes.length];
};

function getAlertTitle(tips?: MountainTips): string {
  const title = tips?.alerts.find((alert) => alert.title.trim())?.title.trim();
  if (!title) return 'Alert!';
  return /[.!?]$/.test(title) ? title : `${title}!`;
}

// 0 = folded, 1 = fully open. Loops: open, hold, fold, rest.
function useNoticePeek({
  enabled,
  active,
  reduceMotion,
  delay,
  textWidth,
}: {
  enabled: boolean;
  active: boolean;
  reduceMotion: boolean;
  delay: number;
  textWidth: number;
}) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    progress.setValue(0);
    if (!enabled || !active || reduceMotion || textWidth === 0) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(progress, {
          toValue: 1,
          duration: 520,
          easing: Easing.out(Easing.back(1.3)),
          useNativeDriver: false, // width can't run on the native driver
        }),
        Animated.delay(3600),
        Animated.timing(progress, {
          toValue: 0,
          duration: 380,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: false,
        }),
        Animated.delay(7000),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [enabled, active, reduceMotion, textWidth, delay, progress]);

  return progress;
}

// Invisible copy of the line, only here to measure how far the button has to stretch.
function NoticeMeasure({ text, style, onWidth }: { text: string; style: any; onWidth: (w: number) => void }) {
  return (
    <View pointerEvents="none" style={styles.noticeMeasure}>
      <Text style={style} onLayout={(e) => onWidth(Math.ceil(e.nativeEvent.layout.width))}>
        {text}
      </Text>
    </View>
  );
}

const CLAMP = { extrapolate: 'clamp' as const };

function GuideButton({
  label,
  alertCount,
  note,
  active,
  reduceMotion,
  onPress,
}: {
  label: string;
  alertCount: number;
  note: string;
  active: boolean;
  reduceMotion: boolean;
  onPress: () => void;
}) {
  const [textWidth, setTextWidth] = useState(0);
  const progress = useNoticePeek({ enabled: alertCount > 0, active, reduceMotion, delay: 1800, textWidth });
  const alertPulse = useRef(new Animated.Value(0)).current;
  const marqueeOffset = useRef(new Animated.Value(0)).current;
  const expandedWidth = Math.max(40, (50 + textWidth) / 2);
  const noteViewportWidth = Math.max(0, expandedWidth - 45);

  useEffect(() => {
    marqueeOffset.stopAnimation();
    marqueeOffset.setValue(0);
    if (
      alertCount === 0
      || !active
      || reduceMotion
      || textWidth <= noteViewportWidth
      || noteViewportWidth === 0
    ) return;

    let loop: Animated.CompositeAnimation | undefined;
    const listenerId = progress.addListener(({ value }) => {
      if (value >= 0.999 && !loop) {
        loop = Animated.loop(
          Animated.sequence([
            Animated.delay(500),
            Animated.timing(marqueeOffset, {
              toValue: -textWidth,
              duration: Math.max(1800, (textWidth + noteViewportWidth) * 32),
              easing: Easing.linear,
              useNativeDriver: true,
            }),
            Animated.delay(450),
            Animated.timing(marqueeOffset, { toValue: 0, duration: 0, useNativeDriver: true }),
          ])
        );
        loop.start();
      } else if (value <= 0.001 && loop) {
        loop.stop();
        loop = undefined;
        marqueeOffset.setValue(0);
      }
    });
    return () => {
      progress.removeListener(listenerId);
      loop?.stop();
    };
  }, [alertCount, active, reduceMotion, textWidth, noteViewportWidth, progress, marqueeOffset]);

  useEffect(() => {
    alertPulse.setValue(0);
    if (alertCount === 0 || !active || reduceMotion) return;

    // JS-driven on purpose: the ring follows the button's animated width, and
    // width can't run on the native driver.
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(alertPulse, {
          toValue: 1,
          duration: 1100,
          easing: Easing.out(Easing.quad),
          useNativeDriver: false,
        }),
        Animated.delay(450),
        Animated.timing(alertPulse, { toValue: 0, duration: 0, useNativeDriver: false }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [alertCount, active, reduceMotion, alertPulse]);

  const width = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [40, expandedWidth],
  });
  // The ring always has the same shape as the button: a circle while it is folded,
  // the whole stretched-open pill once the note is showing. It grows 11px on every
  // side and fades out, so the entire button pulses, not just the circle.
  const pulseOpacity = alertPulse.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] });
  const ringOffset = alertPulse.interpolate({ inputRange: [0, 1], outputRange: [0, -11] });
  const ringWidth = Animated.add(width, alertPulse.interpolate({ inputRange: [0, 1], outputRange: [0, 22] }));
  const ringHeight = alertPulse.interpolate({ inputRange: [0, 1], outputRange: [40, 62] });
  const ringRadius = alertPulse.interpolate({ inputRange: [0, 1], outputRange: [20, 31] });
  const backgroundColor = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ['rgba(0,0,0,0.35)', 'rgba(0,0,0,0.62)'],
    ...CLAMP,
  });
  const borderColor = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ['rgba(255,255,255,0.28)', TEXT_DANGER],
    ...CLAMP,
  });
  const textOpacity = progress.interpolate({ inputRange: [0.25, 0.8], outputRange: [0, 1], ...CLAMP });

  // The slot always takes up exactly 40x40 in the row, so the mountain name never
  // moves. The button grows out of it to the right, floating over the empty space.
  return (
    <View style={styles.guideSlot}>
      <TouchableOpacity
        style={styles.guideTouch}
        onPress={onPress}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel={label}
      >
        {alertCount > 0 && active && !reduceMotion ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.guideAlertPulse,
              {
                top: ringOffset,
                left: ringOffset,
                width: ringWidth,
                height: ringHeight,
                borderRadius: ringRadius,
                opacity: pulseOpacity,
              },
            ]}
          />
        ) : null}
        {alertCount > 0 ? <NoticeMeasure text={note} style={styles.guideNoteText} onWidth={setTextWidth} /> : null}
        <Animated.View style={[styles.guideButton, styles.guideButtonRow, { width, backgroundColor, borderColor }]}>
          <View style={styles.guideIconSlot}>
            <Ionicons name="information-circle-outline" size={22} color={ACCENT_GOLD} />
          </View>
          <Animated.View style={[styles.noticeDivider, styles.guideNoticeDivider, { opacity: textOpacity }]} />
          <Animated.View
            style={[styles.guideNoteViewport, { width: noteViewportWidth, opacity: textOpacity }]}
          >
            <Animated.View style={{ transform: [{ translateX: marqueeOffset }] }}>
              <Text
                numberOfLines={1}
                ellipsizeMode="clip"
                style={[styles.guideNoteText, { width: textWidth }]}
              >
                {note}
              </Text>
            </Animated.View>
          </Animated.View>
        </Animated.View>
      </TouchableOpacity>
    </View>
  );
}

// ── Events pill: wiggle + a trail of fine dust ─────────────
// The wiggle is a damped sine, sampled finely so the native interpolation reads
// as one continuous motion instead of a series of jolts.
const WIGGLE = Array.from({ length: 29 }, (_, k) => {
  const t = k / 28;
  const damp = Math.exp(-3.2 * t);
  const s = Math.sin(t * Math.PI * 2 * 3.5);
  return { t, rot: 7 * damp * s, x: 2.6 * damp * s, y: -1.4 * damp * Math.abs(s) };
});
const WIGGLE_T = WIGGLE.map((w) => w.t);
const WIGGLE_ROT = WIGGLE.map((w) => `${w.rot.toFixed(2)}deg`);
const WIGGLE_X = WIGGLE.map((w) => w.x);
const WIGGLE_Y = WIGGLE.map((w) => w.y);

// Fixed pseudo-random numbers, so the dust looks natural but never changes between renders.
const seeded = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const DUST_COLORS = ['#FFF6D6', '#FFD166', '#E8C98F', '#FFFFFF', '#F5B942'];
const ARC_U = [0, 0.2, 0.4, 0.6, 0.8, 1];
const DUST_LIFE = 0.6; // fraction of the dust timeline one grain lives for

// Fine grains. `f` is where along the pill's bottom edge a grain starts; `t0`
// staggers them left to right so they trail the wiggle. Each grain pops up,
// splashes outward from the pill's centre, falls, and fades, along a sampled arc.
const DUST = Array.from({ length: 26 }, (_, i) => {
  const f = 0.05 + (i / 25) * 0.9;
  const side = f < 0.5 ? -1 : 1;
  const t0 = f * 0.36 + seeded(i + 1) * 0.04;
  const size = 1.6 + seeded(i + 7) * 2.2;
  const dx = side * (4 + seeded(i + 13) * 18);
  const rise = 7 + seeded(i + 19) * 14;
  const fall = 4 + seeded(i + 29) * 12;
  return {
    f,
    t0,
    size,
    color: DUST_COLORS[i % DUST_COLORS.length],
    arcIn: ARC_U.map((u) => t0 + u * DUST_LIFE),
    arcX: ARC_U.map((u) => dx * (1 - (1 - u) * (1 - u))),
    arcY: ARC_U.map((u) => -4 * rise * u * (1 - u) + fall * u * u),
  };
});

// Three soft puffs that bloom and fade under the grains, so it reads as a dust cloud.
const PUFFS = [0.2, 0.5, 0.8].map((f) => ({ f, t0: f * 0.36 }));

function EventsPill({
  label,
  eventCount,
  note,
  active,
  reduceMotion,
  onPress,
}: {
  label: string;
  eventCount: number;
  note: string;
  active: boolean;
  reduceMotion: boolean;
  onPress: () => void;
}) {
  const [textWidth, setTextWidth] = useState(0);
  const progress = useNoticePeek({ enabled: eventCount > 0, active, reduceMotion, delay: 500, textWidth });
  const wiggle = useRef(new Animated.Value(0)).current; // 0..1 timeline of one wiggle
  const dust = useRef(new Animated.Value(0)).current; // 0..1 timeline of one dust burst

  useEffect(() => {
    wiggle.setValue(0);
    dust.setValue(0);
    if (eventCount === 0 || !active || reduceMotion) return;

    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(1000),
        Animated.parallel([
          Animated.timing(wiggle, {
            toValue: 1,
            duration: 950,
            easing: Easing.linear, // the curve is already in the sampled values
            useNativeDriver: true,
          }),
          Animated.timing(dust, {
            toValue: 1,
            duration: 1400,
            easing: Easing.linear,
            useNativeDriver: true,
          }),
        ]),
        Animated.parallel([
          Animated.timing(wiggle, { toValue: 0, duration: 0, useNativeDriver: true }),
          Animated.timing(dust, { toValue: 0, duration: 0, useNativeDriver: true }),
        ]),
        Animated.delay(1400),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [eventCount, active, reduceMotion, wiggle, dust]);

  const visibleNoteWidth = Math.min(textWidth + 2, 52);
  const noteWidth = progress.interpolate({ inputRange: [0, 1], outputRange: [0, visibleNoteWidth + 13] });
  // The pill has a 5px gap between children; cancel it while the note is folded away.
  const noteMargin = progress.interpolate({ inputRange: [0, 1], outputRange: [-5, 0], ...CLAMP });
  const backgroundColor = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ['rgba(201,169,110,0.18)', 'rgba(201,169,110,0.34)'],
    ...CLAMP,
  });
  const borderColor = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ['rgba(201,169,110,0.55)', 'rgba(201,169,110,1)'],
    ...CLAMP,
  });
  const textOpacity = progress.interpolate({ inputRange: [0.25, 0.8], outputRange: [0, 1], ...CLAMP });

  const wiggleStyle = {
    transform: [
      { translateX: wiggle.interpolate({ inputRange: WIGGLE_T, outputRange: WIGGLE_X }) },
      { translateY: wiggle.interpolate({ inputRange: WIGGLE_T, outputRange: WIGGLE_Y }) },
      { rotate: wiggle.interpolate({ inputRange: WIGGLE_T, outputRange: WIGGLE_ROT }) },
    ],
  };
  const showDust = eventCount > 0 && active && !reduceMotion;

  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={label}>
      {eventCount > 0 ? <NoticeMeasure text={note} style={styles.eventsNoteText} onWidth={setTextWidth} /> : null}
      <View style={styles.eventsWrap}>
        {/* native-driven wiggle on the outside, width/colour animation on the inside */}
        <Animated.View style={wiggleStyle}>
          <Animated.View style={[styles.eventsPill, { backgroundColor, borderColor }]}>
            <Ionicons name="calendar-outline" size={11} color="#C9A96E" />
            <Text style={styles.eventsPillText}>Events</Text>
            <Animated.View
              style={[
                styles.eventsNoteContent,
                { width: noteWidth, marginLeft: noteMargin, overflow: 'hidden' },
              ]}
            >
              <Animated.View style={[styles.noticeDivider, { opacity: textOpacity }]} />
              <Animated.Text
                numberOfLines={1}
                ellipsizeMode="tail"
                style={[styles.eventsNoteText, { width: visibleNoteWidth, opacity: textOpacity }]}
              >
                {note}
              </Animated.Text>
            </Animated.View>
          </Animated.View>
        </Animated.View>

        {/* dust stays in place (it is not part of the wiggle), so it reads as a trail */}
        {showDust ? (
          <View pointerEvents="none" style={styles.eventsDustLayer}>
            {PUFFS.map((p, i) => (
              <Animated.View
                key={`puff-${i}`}
                style={[
                  styles.eventsPuff,
                  {
                    left: `${p.f * 100}%`,
                    opacity: dust.interpolate({
                      inputRange: [p.t0, p.t0 + 0.12, p.t0 + 0.6],
                      outputRange: [0, 0.55, 0],
                      extrapolate: 'clamp',
                    }),
                    transform: [
                      {
                        translateY: dust.interpolate({
                          inputRange: [p.t0, p.t0 + 0.6],
                          outputRange: [0, -7],
                          extrapolate: 'clamp',
                        }),
                      },
                      {
                        scale: dust.interpolate({
                          inputRange: [p.t0, p.t0 + 0.6],
                          outputRange: [0.4, 2.6],
                          extrapolate: 'clamp',
                        }),
                      },
                    ],
                  },
                ]}
              />
            ))}
            {DUST.map((p, i) => (
              <Animated.View
                key={`dust-${i}`}
                style={[
                  styles.eventsDust,
                  {
                    left: `${p.f * 100}%`,
                    width: p.size,
                    height: p.size,
                    borderRadius: p.size / 2,
                    backgroundColor: p.color,
                    shadowColor: p.color,
                    opacity: dust.interpolate({
                      inputRange: [p.t0, p.t0 + 0.05, p.t0 + 0.24, p.t0 + DUST_LIFE],
                      outputRange: [0, 1, 0.75, 0],
                      extrapolate: 'clamp',
                    }),
                    transform: [
                      { translateX: dust.interpolate({ inputRange: p.arcIn, outputRange: p.arcX, extrapolate: 'clamp' }) },
                      { translateY: dust.interpolate({ inputRange: p.arcIn, outputRange: p.arcY, extrapolate: 'clamp' }) },
                      {
                        // twinkle: flares up, then shrinks away
                        scale: dust.interpolate({
                          inputRange: [p.t0, p.t0 + 0.15, p.t0 + DUST_LIFE],
                          outputRange: [0.3, 1.3, 0.25],
                          extrapolate: 'clamp',
                        }),
                      },
                    ],
                  },
                ]}
              />
            ))}
          </View>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

const MountainSlide = memo(function MountainSlide({
  mountain,
  shouldMountVideo,
  isActive,
  fallbackImage,
  alertCount,
  alertTitle,
  width,
  height,
  isPortrait,
  index,
  scrollX,
  reduceMotion,
  eventCount,
  onOpenTips,
  onEventsPress,
}: {
  mountain: Mountain;
  shouldMountVideo: boolean;
  isActive: boolean;
  fallbackImage?: ImageSourcePropType;
  alertCount: number;
  alertTitle: string;
  width: number;
  height: number;
  isPortrait: boolean;
  index: number;
  scrollX: Animated.Value;
  reduceMotion: boolean;
  eventCount: number;
  onOpenTips: (mountain: Mountain) => void;
  onEventsPress: (mountainId: string) => void;
}) {
  const diffColor = DIFFICULTY_COLORS[mountain.difficulty] ?? '#FFF';
  const localVideo = MOUNTAIN_VIDEOS[mountain.id];

  // Parallax: the video drifts a little slower than the page, the text a little faster
  // (and fades), so each swipe has depth. Skipped when the user prefers reduced motion.
  const w = width;
  const videoParallax = reduceMotion
    ? undefined
    : {
        transform: [
          {
            translateX: scrollX.interpolate({
              inputRange: [(index - 1) * w, index * w, (index + 1) * w],
              outputRange: [-0.05 * w, 0, 0.05 * w],
              extrapolate: 'clamp',
            }),
          },
          { scale: 1.1 },
        ],
      };
  const infoParallax = reduceMotion
    ? undefined
    : {
        opacity: scrollX.interpolate({
          inputRange: [(index - 0.7) * w, index * w, (index + 0.7) * w],
          outputRange: [0, 1, 0],
          extrapolate: 'clamp',
        }),
        transform: [
          {
            translateX: scrollX.interpolate({
              inputRange: [(index - 1) * w, index * w, (index + 1) * w],
              outputRange: [0.25 * w, 0, -0.25 * w],
              extrapolate: 'clamp',
            }),
          },
        ],
      };

  return (
    <View style={[styles.fullScreenContainer, { width, height }]}>
      <Animated.View style={[styles.videoWrapper, videoParallax]}>
        {localVideo ? (
          shouldMountVideo ? (
            <MountainVideo
              source={localVideo}
              fallbackImage={fallbackImage}
              isActive={isActive}
            />
          ) : (
            <MountainFallback image={fallbackImage} />
          )
        ) : (
          <MountainFallback image={fallbackImage} />
        )}
      </Animated.View>
      <Animated.View style={[styles.floatingInfoContainer, isPortrait && styles.floatingInfoContainerPortrait, infoParallax]}>
        {mountain.funny_warning && (
          <Text style={styles.funnyWarningText}>{mountain.funny_warning}</Text>
        )}
        <View style={styles.infoMetaRow}>
          <View style={[styles.difficultyBadge, { borderColor: diffColor }]}>
            <View style={[styles.difficultyDot, { backgroundColor: diffColor }]} />
            <Text style={[styles.difficultyText, { color: diffColor }]}>{mountain.difficulty}</Text>
          </View>
          <View style={styles.elevationPill}>
            <Ionicons name="trending-up-outline" size={11} color="rgba(255,255,255,0.7)" />
            <Text style={styles.elevationText}>{mountain.elevationDisplay}</Text>
          </View>
          <EventsPill
            label={
              eventCount > 0
                ? `Events for ${mountain.name}, ${eventCount} upcoming`
                : `Events for ${mountain.name}`
            }
            eventCount={eventCount}
            note={pickNote(EVENT_NOTES, mountain.id)}
            active={isActive}
            reduceMotion={reduceMotion}
            onPress={() => onEventsPress(mountain.id)}
          />
        </View>
        <View style={styles.mountainNameRow}>
          <Text
            style={[styles.floatingMountainName, isPortrait && styles.floatingMountainNamePortrait]}
            numberOfLines={1}
          >
            {mountain.name}
          </Text>
          <GuideButton
            label={
              alertCount > 0
                ? `Open ${mountain.name} tips and guide, ${alertCount} alerts`
                : `Open ${mountain.name} tips and guide`
            }
            alertCount={alertCount}
            note={alertTitle}
            active={isActive}
            reduceMotion={reduceMotion}
            onPress={() => onOpenTips(mountain)}
          />
        </View>
        <Text style={styles.mountainDescription} numberOfLines={2}>
          {mountain.description}
        </Text>
      </Animated.View>
    </View>
  );
});

/**
 * Everything that needs the chat-notification context lives here.
 * Rendered as a child of <ChatNotificationProvider> so useChatNotifications()
 * resolves correctly — no changes needed to _layout.tsx.
 */
function HomeContent() {
  const router = useRouter();
  const { returnToProfile } = useLocalSearchParams<{ returnToProfile?: string }>();
  const { user, profile, signOut, updateProfile } = useAuthStore();
  const { setSelectedMountainId } = useWildTrackStore();
  const [activeIndex, setActiveIndex] = useState(0);
  const dimensions = useWindowDimensions();
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const slideWidth = viewportSize.width || dimensions.width;
  const slideHeight = viewportSize.height || dimensions.height;
  const reduceMotion = useReduceMotion();
  const [eventCounts, setEventCounts] = useState<Record<string, number>>({});
  const [alertCounts, setAlertCounts] = useState<Record<string, number>>({});
  const [mountainTips, setMountainTips] = useState<MountainTips[]>([]);
  const [profileCardVisible, setProfileCardVisible] = useState(returnToProfile === 'true');
  const profileImage = profile?.avatar_url ?? null;
  const [mountains, setMountains] = useState<Mountain[]>(() => mountainService.getCachedMountains());

  // ── CHAT NOTIFICATIONS → HEADER ICON ──
  const messageIconRef = useRef<AnimatedMessageIconHandle>(null);
  const { subscribe, unreadCount, clearUnread } = useChatNotifications();
  const eventRsvpPermit = useHikePermit(SAKA_LOGO);
  const handledEventRsvpUpdates = useRef(new Set<string>());
  const homeFocusedRef = useRef(false);
  const processingEventRsvpQueueRef = useRef(false);
  const eventRsvpQueueRetryAfterRef = useRef(0);

  const showEventRsvpPermit = useCallback((notification: {
    updateKey: string;
    mode: 'approved' | 'cancelled';
    mountain: string | null;
    eventDate: string;
    endDate: string | null;
    startTime: string;
    endTime: string | null;
    guestCount: number;
  }) => {
    if (!user?.id || handledEventRsvpUpdates.current.has(notification.updateKey)) return;
    handledEventRsvpUpdates.current.add(notification.updateKey);
    const details = buildPermitDetails(
      {
        date: notification.eventDate,
        end_date: notification.endDate,
        start_time: notification.startTime,
        end_time: notification.endTime ?? notification.startTime,
        tagalongs: notification.guestCount,
      },
      notification.mountain
    );
    eventRsvpPermit.show(notification.mode, details);
  }, [eventRsvpPermit.show, user?.id]);

  const processPendingEventRsvpNotifications = useCallback(async () => {
    if (
      !user?.id
      || !homeFocusedRef.current
      || AppState.currentState !== 'active'
      || processingEventRsvpQueueRef.current
      || Date.now() < eventRsvpQueueRetryAfterRef.current
    ) return;
    processingEventRsvpQueueRef.current = true;
    try {
      const pending = await getPendingEventRsvpNotifications();
      if (!homeFocusedRef.current || AppState.currentState !== 'active' || pending.length === 0) return;
      pending.forEach(({ notification }) => showEventRsvpPermit(notification));
      await acknowledgeEventRsvpNotifications(pending.map(({ notificationId }) => notificationId));
      eventRsvpQueueRetryAfterRef.current = 0;
    } catch (error) {
      eventRsvpQueueRetryAfterRef.current = Date.now() + 30_000;
      console.warn('[EventRSVPNotifications] Could not process pending notifications:', error);
    } finally {
      processingEventRsvpQueueRef.current = false;
    }
  }, [showEventRsvpPermit, user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    const unsubscribe = attachEventRsvpNotificationListeners(
      (notification) => {
        if (active && homeFocusedRef.current) showEventRsvpPermit(notification);
      },
      (notification) => {
        if (!active || !user?.id || !homeFocusedRef.current) return;
        showEventRsvpPermit(notification);
        void processPendingEventRsvpNotifications();
        void clearLastEventRsvpNotification().catch((error) => {
          console.warn('[EventRSVPNotifications] Could not clear notification response:', error);
        });
      }
    );
    void registerEventRsvpPushToken(user.id).catch((error) => {
      console.warn('[EventRSVPNotifications] Device registration failed:', error);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [processPendingEventRsvpNotifications, showEventRsvpPermit, user?.id]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && homeFocusedRef.current) {
        void processPendingEventRsvpNotifications();
      }
    });
    return () => subscription.remove();
  }, [processPendingEventRsvpNotifications]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      homeFocusedRef.current = true;
      void processPendingEventRsvpNotifications();
      const pollInterval = setInterval(() => {
        void processPendingEventRsvpNotifications();
      }, 5000);
      void getLastEventRsvpNotification()
        .then(async (notification) => {
          if (notification && active && user?.id) {
            showEventRsvpPermit(notification);
            await clearLastEventRsvpNotification();
          }
        })
        .catch((error) => {
          console.warn('[EventRSVPNotifications] Could not process the last notification:', error);
        });
      return () => {
        active = false;
        homeFocusedRef.current = false;
        clearInterval(pollInterval);
      };
    }, [processPendingEventRsvpNotifications, showEventRsvpPermit, user?.id])
  );

  useEffect(() => {
    return subscribe((payload) => {
      messageIconRef.current?.notify(payload);
    });
  }, [subscribe]);

  const handleOpenNotification = useCallback(
    (payload: ChatNotificationPayload) => {
      clearUnread();
      router.push({
        pathname: payload.type === 'private' ? '/chat/Conversation' : '/chat/GroupChat',
        params: payload.type === 'private' ? { userId: payload.id } : { groupId: payload.id },
      } as any);
    },
    [router, clearUnread]
  );

  const handleOpenInbox = useCallback(() => {
    clearUnread();
    router.push('/chat/Chat' as any);
  }, [router, clearUnread]);

  const handleProfileImageSelect = async (uri: string) => {
    if (!user) {
      throw new Error('Sign in to save a profile photo.');
    }
    try {
      const localUri = await persistProfileAvatarLocally(user.id, uri);
      const result = await updateProfile({ avatar_url: localUri });
      if (!result.success) throw new Error(result.error || 'Unable to save your profile photo.');
    } catch (error) {
      console.error('[Profile] Avatar update failed:', error);
      throw error;
    }
  };

  const [loading, setLoading] = useState(() => mountains.length === 0);
  const [fetchFailed, setFetchFailed] = useState(false);
  const tutorial = useTutorial('home', { ready: mountains.length > 0 && returnToProfile !== 'true' });
  const scrollViewRef = useRef<any>(null);

  const isPortrait = slideHeight > slideWidth;

  const loadMountains = useCallback(async () => {
    setLoading(true);
    setFetchFailed(false);
    try {
      await mountainService.fetchMountains();
    } catch (fetchError) {
      console.warn('[Home] Mountain feed could not be loaded:', fetchError);
      setFetchFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = mountainService.subscribeToCache((updatedMountains) => {
      setMountains(updatedMountains);
    });
    if (mountains.length === 0) void loadMountains();
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (mountains.length > 0) {
      setFetchFailed(false);
      setLoading(false);
    }
  }, [mountains]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      fetchUpcomingEventCounts()
        .then((counts) => { if (active) setEventCounts(counts); })
        .catch((error) => {
          console.warn('[Home] Failed to load upcoming events:', error);
        });
      return () => { active = false; };
    }, [])
  );

  // Pause every video while another screen (Tips, Events, MountainTop…) is on top.
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      let active = true;
      if (user) {
        setMountainTips([]);
        setAlertCounts({});
        void managerService.fetchAllTips()
          .then((tips) => {
            if (active) setMountainTips(tips);
            return getUnreadMountainAlertCounts(user.id, tips);
          })
          .then((counts) => { if (active) setAlertCounts(counts); })
          .catch((error) => {
            console.warn('[Home] Failed to load unread mountain alerts:', error);
          });
      } else {
        setAlertCounts({});
        setMountainTips([]);
      }
      return () => {
        active = false;
        setFocused(false);
      };
    }, [user])
  );

  // ── Paging: one scroll value drives the parallax; the active slide switches at the halfway point ──
  const scrollX = useRef(new Animated.Value(0)).current;
  const activeIndexRef = useRef(0);
  const mountainsRef = useRef(mountains);
  mountainsRef.current = mountains;
  const widthRef = useRef(slideWidth);
  widthRef.current = slideWidth;
  const lastWidthRef = useRef(slideWidth);
  const ignoreScrollUntil = useRef(0);
  if (lastWidthRef.current !== slideWidth) {
    // rotating: don't mistake the layout change for a swipe
    lastWidthRef.current = slideWidth;
    ignoreScrollUntil.current = Date.now() + 400;
  }

  const syncActive = useCallback((offsetX: number) => {
    if (Date.now() < ignoreScrollUntil.current) return;
    const list = mountainsRef.current;
    if (list.length === 0 || widthRef.current <= 0) return;
    const next = Math.max(0, Math.min(list.length - 1, Math.round(offsetX / widthRef.current)));
    if (next === activeIndexRef.current) return;
    activeIndexRef.current = next;
    setActiveIndex(next);
    setSelectedMountainId(list[next].id);
    hapticTick();
  }, [setSelectedMountainId]);

  const onScroll = useMemo(
    () => Animated.event(
      [{ nativeEvent: { contentOffset: { x: scrollX } } }],
      {
        useNativeDriver: true,
        listener: (event: any) => syncActive(event.nativeEvent.contentOffset.x),
      },
    ),
    [scrollX, syncActive],
  );

  // Only re-align on rotation / when the list size changes (NOT on every swipe, which would fight the finger).
  useEffect(() => {
    if (scrollViewRef.current && mountains.length > 0) {
      scrollViewRef.current.scrollTo({
        x: activeIndexRef.current * slideWidth,
        animated: false,
      });
    }
  }, [slideWidth, mountains.length]);

  // Gentle breathing glow behind the Saka logo button (the main action),
  // plus a soft ripple that radiates outward as a "tap me" cue.
  const glow = useRef(new Animated.Value(0)).current;
  const ripple = useRef(new Animated.Value(0)).current;
  const ctaPress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduceMotion) {
      glow.setValue(0);
      ripple.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(glow, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(glow, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );
    const rippleLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(ripple, { toValue: 1, duration: 2200, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.delay(900),
        Animated.timing(ripple, { toValue: 0, duration: 0, useNativeDriver: true }),
      ])
    );
    loop.start();
    rippleLoop.start();
    return () => { loop.stop(); rippleLoop.stop(); };
  }, [reduceMotion, glow, ripple]);

  // Press feedback: the button sinks in on touch and springs back.
  const animateCta = useCallback((to: number) => {
    Animated.spring(ctaPress, {
      toValue: to,
      speed: 40,
      bounciness: to ? 0 : 8,
      useNativeDriver: true,
    }).start();
  }, [ctaPress]);

  const openProfileCard = () => setProfileCardVisible(true);
  const closeProfileCard = () => setProfileCardVisible(false);

  const handleOpenTips = useCallback(
    (mountain: Mountain) => {
      router.push({
        pathname: '/mountainInfo/TipsAndTricks',
        params: { mountainId: mountain.id, mountainName: mountain.name },
      } as any);
    },
    [router]
  );

  const handleEventsPress = useCallback(
    (mountainId: string) => {
      router.push({
        pathname: '/events/Events',
        params: { mountainId },
      } as any);
    },
    [router]
  );

  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const logoutEnter = useRef(new Animated.Value(0)).current;

  const openLogoutConfirm = useCallback(() => {
    setShowLogoutConfirm(true);
    logoutEnter.setValue(0);
    if (reduceMotion) {
      Animated.timing(logoutEnter, { toValue: 1, duration: 160, useNativeDriver: true }).start();
    } else {
      Animated.spring(logoutEnter, { toValue: 1, friction: 8, tension: 80, useNativeDriver: true }).start();
    }
  }, [logoutEnter, reduceMotion]);

  const dismissLogoutConfirm = useCallback(() => {
    Animated.timing(logoutEnter, {
      toValue: 0,
      duration: 170,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(() => setShowLogoutConfirm(false));
  }, [logoutEnter]);

  const confirmLogout = useCallback(async () => {
    setShowLogoutConfirm(false);
    await signOut();
    router.replace('/Login');
  }, [signOut, router]);

  const lastBackPress = useRef(0);
  useEffect(() => {
    const onBack = () => {
      if (profileCardVisible) { closeProfileCard(); return true; }
      if (showLogoutConfirm) { dismissLogoutConfirm(); return true; }
      const now = Date.now();
      if (now - lastBackPress.current < 2000) {
        BackHandler.exitApp();
        return true;
      }
      lastBackPress.current = now;
      ToastAndroid.show('Press back again to exit', ToastAndroid.SHORT);
      return true;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', onBack);
    return () => sub.remove();
  }, [profileCardVisible, showLogoutConfirm, dismissLogoutConfirm]);

  if (mountains.length === 0) {
    if (loading || !fetchFailed) {
      return (
        <View style={[styles.immersiveContainer, styles.statusWrap]}>
          <ActivityIndicator color={ACCENT_GOLD} />
          <Text style={styles.statusText}>Preparing your mountain feed...</Text>
        </View>
      );
    }
    return (
      <View style={[styles.immersiveContainer, styles.statusWrap]}>
        <Ionicons name="cloud-offline-outline" size={30} color="rgba(255,255,255,0.5)" />
        <Text style={styles.statusText}>
          Mountain feed is unavailable. Connect to the internet to load it.
        </Text>
        <TouchableOpacity
          onPress={() => void loadMountains()}
          style={styles.retryButton}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Retry loading the mountain feed"
        >
          <Ionicons name="refresh" size={14} color="#0E1520" />
          <Text style={styles.retryText}>Try again</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const handleCTAPress = (mountainId: string) => {
    router.push({ pathname: '/MountainTop', params: { mountainId } });
  };

  return (
    <View style={styles.immersiveContainer}>
      {/* Global Listener — feeds AnimatedMessageIcon via shared context */}
      <GlobalChatNotifier />

      <Animated.ScrollView
        ref={scrollViewRef}
        style={styles.mountainPager}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onLayout={(event) => {
          const { width, height } = event.nativeEvent.layout;
          setViewportSize((current) => (
            current.width === width && current.height === height
              ? current
              : { width, height }
          ));
        }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onMomentumScrollEnd={(event) => syncActive(event.nativeEvent.contentOffset.x)}
        decelerationRate="fast"
      >
        {mountains.map((mountain, index) => {
          const distance = Math.abs(index - activeIndex);
          const shouldMountVideo = focused && distance < VIDEO_WINDOW;
          const isActive = focused && index === activeIndex;
          const normalizedMountainName = mountain.name.toLowerCase().replace(/[^a-z0-9]/g, '');
          const tips = mountainTips.find((item) =>
            item.id === mountain.id
            || item.mountainName.toLowerCase().replace(/[^a-z0-9]/g, '') === normalizedMountainName
          );
          return (
            <MountainSlide
              key={mountain.id}
              mountain={mountain}
              shouldMountVideo={shouldMountVideo}
              isActive={isActive}
              fallbackImage={MOUNTAIN_FALLBACK_IMAGES[mountain.id]}
              alertCount={tips ? alertCounts[tips.id] ?? tips.alerts.length : 0}
              alertTitle={getAlertTitle(tips)}
              width={slideWidth}
              height={slideHeight}
              isPortrait={isPortrait}
              index={index}
              scrollX={scrollX}
              reduceMotion={reduceMotion}
              eventCount={eventCounts[mountain.id] ?? 0}
              onOpenTips={handleOpenTips}
              onEventsPress={handleEventsPress}
            />
          );
        })}
      </Animated.ScrollView>

      <View style={[styles.transparentHeader, !isPortrait && styles.transparentHeaderLandscape]}>
        <TouchableOpacity
          onPress={openProfileCard}
          style={styles.profileButton}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Open your profile"
        >
          <View style={styles.profileAvatarOuter}>
            <View style={styles.profileAvatar}>
              {profileImage ? (
                <Image source={{ uri: profileImage }} style={styles.profileAvatarImage} />
              ) : (
                <Text style={styles.profileInitials}>
                  {user?.name?.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase() || 'H'}
                </Text>
              )}
            </View>
            <View style={styles.profilePresenceDot} />
          </View>
          <View style={styles.profileDetailsPill}>
            <View style={styles.profileDivider} />
            <View style={styles.profileTextContainer}>
              <Text style={styles.profileName} numberOfLines={1}>
                {user?.name?.split(' ')[0] || 'Hiker'}
              </Text>
              <Text style={styles.profileGreeting}>Ready for the trail?</Text>
            </View>
            <View style={styles.profileChevronWrap}>
              <Ionicons name="ellipsis-horizontal" size={14} color="#C9A96E" />
            </View>
          </View>
        </TouchableOpacity>

        <View style={styles.headerRightButtons}>
          <OfflineStatusIndicator />

          {profile?.is_admin && (
            <TouchableOpacity
              onPress={() => router.push('/admin/Admin')}
              style={styles.chatButton}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Back to admin dashboard"
            >
              <Ionicons name="grid-outline" size={20} color="#C9A96E" />
            </TouchableOpacity>
          )}

          {profile?.role === 'manager' && (
            <TouchableOpacity
              onPress={() => router.push('/manager/Manager')}
              style={styles.chatButton}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Open mountain manager dashboard"
            >
              <Ionicons name="trail-sign-outline" size={20} color="#C9A96E" />
            </TouchableOpacity>
          )}

          {(profile?.role === 'organization' || !!profile?.organization_id) && (
            <TouchableOpacity
              onPress={() => router.push('/organizations/Dashboard')}
              style={styles.chatButton}
              activeOpacity={0.8}
              accessibilityLabel="Back to organizer dashboard"
            >
              <Ionicons name="business-outline" size={20} color="#C9A96E" />
            </TouchableOpacity>
          )}

          {/* Animated chat icon: expands left with preview, then collapses */}
          <View style={styles.chatIconWrap}>
            <AnimatedMessageIcon
              ref={messageIconRef}
              unreadCount={unreadCount}
              onPress={handleOpenInbox}
              onPressNotification={handleOpenNotification}
            />
          </View>
        </View>
      </View>

      {tutorial.element}
      {eventRsvpPermit.element}

      <ProfileCard
        visible={profileCardVisible}
        onClose={closeProfileCard}
        onRequestLogout={() => { closeProfileCard(); openLogoutConfirm(); }}
        profileImage={profileImage}
        onProfileImageSelect={handleProfileImageSelect}
      />

      {mountains[activeIndex] && (
        <Pressable
          style={[styles.ctaAbsolute, isPortrait && styles.ctaAbsolutePortrait]}
          onPress={() => handleCTAPress(mountains[activeIndex].id)}
          onPressIn={() => animateCta(1)}
          onPressOut={() => animateCta(0)}
          accessibilityRole="button"
          accessibilityLabel={`Explore ${mountains[activeIndex].name}`}
        >
          <Animated.View
            style={{
              alignItems: 'center',
              transform: [{ scale: ctaPress.interpolate({ inputRange: [0, 1], outputRange: [1, 0.94] }) }],
            }}
          >
            <View style={styles.ctaLogoWrap}>
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.ctaRippleRing,
                  {
                    opacity: ripple.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }),
                    transform: [{ scale: ripple.interpolate({ inputRange: [0, 1], outputRange: [1, 1.7] }) }],
                  },
                ]}
              />
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.ctaGlowRing,
                  {
                    opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }),
                    transform: [{ scale: glow.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.14] }) }],
                  },
                ]}
              />
              <Image
                source={require('../../assets/images/SakaLogo.png')}
                style={styles.logoImage}
                resizeMode="contain"
              />
            </View>
          </Animated.View>
        </Pressable>
      )}

      <View
        style={styles.paginationFixed}
        accessible
        accessibilityLabel={`Mountain ${activeIndex + 1} of ${mountains.length}: ${mountains[activeIndex]?.name ?? ''}`}
      >
        <View style={styles.paginationStack}>
          {mountains.map((_, index) => (
            <View
              key={index}
              style={[
                styles.paginationDot,
                index === activeIndex ? styles.paginationDotActive : styles.paginationDotInactive,
              ]}
            />
          ))}
        </View>
      </View>

      {showLogoutConfirm && (
        // A real Modal so it always sits above the video; tapping outside cancels.
        <Modal
          transparent
          visible
          animationType="none"
          statusBarTranslucent
          navigationBarTranslucent
          supportedOrientations={['portrait', 'landscape', 'landscape-left', 'landscape-right']}
          onRequestClose={dismissLogoutConfirm}
        >
          <View style={styles.logoutRoot}>
            <Animated.View style={[StyleSheet.absoluteFill, styles.logoutScrim, { opacity: logoutEnter }]}>
              <Pressable
                style={StyleSheet.absoluteFill}
                onPress={dismissLogoutConfirm}
                accessibilityRole="button"
                accessibilityLabel="Cancel sign out"
              />
            </Animated.View>

            <Animated.View
              accessibilityViewIsModal
              style={[
                styles.logoutCard,
                {
                  width: Math.min(dimensions.width - 48, 330),
                  opacity: logoutEnter.interpolate({ inputRange: [0, 0.6], outputRange: [0, 1], extrapolate: 'clamp' }),
                  transform: [
                    { translateY: logoutEnter.interpolate({ inputRange: [0, 1], outputRange: [reduceMotion ? 0 : 24, 0] }) },
                    { scale: logoutEnter.interpolate({ inputRange: [0, 1], outputRange: [reduceMotion ? 1 : 0.94, 1] }) },
                  ],
                },
              ]}
            >
              {/* faint topographic rings behind the icon, like the tutorial stage */}
              <View pointerEvents="none" style={styles.logoutContourAnchor}>
                {[96, 150, 210, 280].map((w, i) => (
                  <View
                    key={w}
                    style={{
                      position: 'absolute',
                      left: -w / 2,
                      top: -(w * 0.62) / 2,
                      width: w,
                      height: w * 0.62,
                      borderRadius: w / 2,
                      borderWidth: 1,
                      borderColor: `rgba(224,112,112,${0.14 - i * 0.03})`,
                      transform: [{ rotate: `${i % 2 === 0 ? -8 : 6}deg` }],
                    }}
                  />
                ))}
              </View>

              <View style={styles.logoutIconRing}>
                <View style={styles.logoutIconCircle}>
                  <Ionicons name="log-out-outline" size={26} color="#E07070" />
                </View>
              </View>

              <Text style={styles.logoutTitle} accessibilityRole="header">Sign out of Saka?</Text>
              <Text style={styles.logoutMsg}>You’ll be taken back to the login screen.</Text>

              <View style={styles.logoutPerf} />

              <View style={styles.logoutActions}>
                <Pressable
                  onPress={dismissLogoutConfirm}
                  accessibilityRole="button"
                  accessibilityLabel="Stay signed in"
                  style={({ pressed }) => [styles.logoutStay, pressed && { opacity: 0.7 }]}
                >
                  <Text style={styles.logoutStayText}>Stay</Text>
                </Pressable>
                <Pressable
                  onPress={confirmLogout}
                  accessibilityRole="button"
                  accessibilityLabel="Sign out"
                  style={({ pressed }) => [
                    styles.logoutConfirm,
                    pressed && { opacity: 0.88, transform: [{ scale: 0.98 }] },
                  ]}
                >
                  <Text style={styles.logoutConfirmText}>Sign out</Text>
                </Pressable>
              </View>
            </Animated.View>
          </View>
        </Modal>
      )}
    </View>
  );
}

/** Public screen: mounts the provider around the content. */
export default function HomeScreen() {
  return (
    <ChatNotificationProvider>
      <HomeContent />
    </ChatNotificationProvider>
  );
}

const styles = StyleSheet.create({
  immersiveContainer: { flex: 1, backgroundColor: '#000' },
  mountainPager: { flex: 1, width: '100%' },
  fullScreenContainer: {
    position: 'relative',
    overflow: 'hidden',
    borderRightWidth: 2,
    borderRightColor: 'rgba(201,169,110,0.3)',
  },
  videoWrapper: {
    position: 'absolute',
    top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: '#1a1a1a',
    justifyContent: 'center',
    alignItems: 'center',
  },
  videoOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  fullScreenVideoPlaceholder: {
    position: 'absolute',
    top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: '#1a1a1a',
    justifyContent: 'center',
    alignItems: 'center',
  },
  funnyWarningText: {
    color: 'rgba(255,255,220,0.7)',
    fontSize: 10,
    fontStyle: 'italic',
    marginBottom: 10,
    maxWidth: '65%',
    lineHeight: 14,
    paddingLeft: 12,
  },
  floatingInfoContainer: {
    position: 'absolute',
    bottom: 0, left: 0, right: 0,
    zIndex: 30,
    paddingHorizontal: 24,
    paddingRight: 40,
    paddingBottom: 22,
    paddingTop: 40,
  },
  floatingInfoContainerPortrait: { paddingBottom: 36 },
  ctaAbsolute: {
    position: 'absolute',
    bottom: 22, right: 40,
    zIndex: 250,
    elevation: 0,
    alignItems: 'center',
    gap: 0,
  },
  ctaAbsolutePortrait: { bottom: 36 },
  ctaLogoWrap: { position: 'relative', justifyContent: 'center', alignItems: 'center' },
  ctaGlowRing: {
    position: 'absolute',
    width: 118, height: 118, borderRadius: 59,
    backgroundColor: 'rgba(201,169,110,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(201,169,110,0.35)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 16,
    elevation: 8,
  },
  ctaRippleRing: {
    position: 'absolute',
    width: 118, height: 118, borderRadius: 59,
    borderWidth: 1,
    borderColor: 'rgba(201,169,110,0.7)',
  },
  logoImage: { width: 168, height: 168 },
  infoMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
    flexWrap: 'wrap',
    paddingLeft: 12,
  },
  difficultyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    borderWidth: 1,
    backgroundColor: 'rgba(0,0,0,0.3)',
  },
  difficultyDot: { width: 6, height: 6, borderRadius: 3 },
  difficultyText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.3 },
  guideButton: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  guideSlot: { width: 40, height: 40, zIndex: 5 },
  guideTouch: { position: 'absolute', top: 0, left: 0 },
  guideAlertPulse: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: TEXT_DANGER,
  },
  guideButtonRow: { flexDirection: 'row', justifyContent: 'flex-start', overflow: 'hidden' },
  guideIconSlot: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  noticeDivider: {
    width: 1,
    height: 12,
    marginHorizontal: 6,
    backgroundColor: 'rgba(201,169,110,0.7)',
  },
  guideNoticeDivider: { marginLeft: 0 },
  guideNoteViewport: { height: 38, justifyContent: 'center', overflow: 'hidden' },
  eventsNoteContent: { flexDirection: 'row', alignItems: 'center' },
  guideNoteText: { color: TEXT_DANGER, fontSize: 11, fontWeight: '700', letterSpacing: 0.3, flexShrink: 0 },
  elevationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.3)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  elevationText: { color: 'rgba(255,255,255,0.8)', fontSize: 11, fontWeight: '600' },
  eventsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    backgroundColor: 'rgba(201,169,110,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(201,169,110,0.55)',
  },
  eventsWrap: { position: 'relative' },
  // zero-height strip along the pill's bottom edge; the dust puffs hang off it
  eventsDustLayer: { position: 'absolute', left: 8, right: 8, bottom: 0, height: 0 },
  eventsDust: {
    position: 'absolute',
    bottom: -1,
    shadowOpacity: 0.9, // soft glow on iOS
    shadowRadius: 2.5,
    shadowOffset: { width: 0, height: 0 },
  },
  eventsPuff: {
    position: 'absolute',
    bottom: -4,
    width: 10,
    height: 10,
    marginLeft: -5,
    borderRadius: 5,
    backgroundColor: 'rgba(232,201,143,0.4)',
  },
  eventsPillText: { color: '#C9A96E', fontSize: 11, fontWeight: '700', letterSpacing: 0.3 },
  eventsNoteText: { color: '#E8C98F', fontSize: 11, fontWeight: '700', letterSpacing: 0.3, flexShrink: 0 },
  noticeMeasure: { position: 'absolute', top: 0, left: 0, width: 400, opacity: 0 },
  statusWrap: { alignItems: 'center', justifyContent: 'center', gap: 14, paddingHorizontal: 32 },
  statusText: { color: 'rgba(255,255,255,0.75)', fontSize: 13, textAlign: 'center', lineHeight: 19 },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: ACCENT_GOLD,
  },
  retryText: { color: '#0E1520', fontSize: 12, fontWeight: '800' },
  mountainDescription: { color: 'rgba(255,255,255,0.65)', fontSize: 12, lineHeight: 17, maxWidth: '65%', paddingLeft: 12 },
  floatingMountainName: {
    flexShrink: 1,
    fontSize: 42,
    fontWeight: '900',
    color: '#FFF',
    lineHeight: 46,
    letterSpacing: -0.5,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 6,
    marginBottom: 6,
    paddingLeft: 12,
  },
  mountainNameRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.gap, maxWidth: '68%', marginBottom: 6 },
  floatingMountainNamePortrait: { fontSize: 52, lineHeight: 56 },
  transparentHeader: {
    position: 'absolute',
    top: 0, left: 0, right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingHorizontal: 24,
    paddingLeft: 18,
    paddingRight: 40,
    paddingTop: 24,
    paddingBottom: 20,
    zIndex: 100,
  },
  transparentHeaderLandscape: { paddingTop: 18 },
  profileButton: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  profileDetailsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: -18,
    paddingLeft: 30,
    paddingRight: 10,
    paddingVertical: 5,
    backgroundColor: 'rgba(10,16,26,0.55)',
    borderRadius: 30,
    borderWidth: 1,
    borderColor: 'rgba(201,169,110,0.28)',
    shadowColor: '#C9A96E',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 6,
  },
  profileAvatarOuter: {
    position: 'relative',
    zIndex: 1,
    elevation: 7,
    transform: [{ translateX: 18 }],
    alignItems: 'center',
    justifyContent: 'center',
  },
  profilePresenceDot: {
    position: 'absolute',
    bottom: 0, right: 0,
    width: 9, height: 9, borderRadius: 4.5,
    backgroundColor: '#6FAF8A',
    borderWidth: 1.5,
    borderColor: '#0A101A',
  },
  profileAvatar: {
    width: 38, height: 38, borderRadius: 19,
    borderWidth: 1.5,
    borderColor: BORDER_SUBTLE,
    backgroundColor: 'rgba(201,169,110,0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  profileAvatarImage: { width: '100%', height: '100%' },
  profileInitials: { color: '#C9A96E', fontSize: 14, fontWeight: '800', letterSpacing: 0.5 },
  profileDivider: { width: 1, height: 22, backgroundColor: 'rgba(201,169,110,0.2)', marginHorizontal: 14 },
  profileTextContainer: { justifyContent: 'center', marginRight: 8 },
  profileGreeting: { color: 'rgba(255,255,255,0.38)', fontSize: 9, lineHeight: 11, fontWeight: '500', letterSpacing: 0.3 },
  profileName: { color: '#FFFFFF', fontSize: 13, fontWeight: '700', lineHeight: 16, letterSpacing: 0.1 },
  profileChevronWrap: {
    width: 20, height: 20, borderRadius: 10,
    backgroundColor: 'rgba(201,169,110,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(201,169,110,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  paginationFixed: {
    position: 'absolute',
    bottom: 8, left: 0, right: 0,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 100,
  },
  paginationStack: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  paginationDot: { width: 6, height: 6, borderRadius: 3 },
  paginationDotActive: { backgroundColor: '#C9A96E', width: 26, height: 6, borderRadius: 3 },
  paginationDotInactive: { backgroundColor: 'rgba(255,255,255,0.3)' },
  logoutRoot: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  logoutScrim: { backgroundColor: 'rgba(4,8,13,0.7)' },
  logoutCard: {
    alignItems: 'center',
    paddingTop: 30,
    borderRadius: 24,
    backgroundColor: '#0E1520',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.5,
    shadowRadius: 28,
    elevation: 24,
  },
  logoutContourAnchor: { position: 'absolute', left: '50%', top: 58, width: 0, height: 0 },
  logoutIconRing: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: 'rgba(224,112,112,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(224,112,112,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoutIconCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: 'rgba(224,112,112,0.14)',
    borderWidth: 1.5,
    borderColor: 'rgba(224,112,112,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoutTitle: {
    marginTop: 18,
    color: '#FFFFFF',
    fontFamily: Platform.select({ ios: 'Times New Roman', default: 'serif' }),
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    letterSpacing: -0.2,
    textAlign: 'center',
    paddingHorizontal: 24,
  },
  logoutMsg: {
    marginTop: 6,
    color: 'rgba(255,255,255,0.62)',
    fontSize: 14.5,
    lineHeight: 21,
    textAlign: 'center',
    paddingHorizontal: 28,
  },
  logoutPerf: {
    alignSelf: 'stretch',
    marginHorizontal: 16,
    marginTop: 22,
    borderTopWidth: 1.5,
    borderStyle: 'dotted',
    borderColor: 'rgba(201,169,110,0.28)',
  },
  logoutActions: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 22,
    paddingTop: 16,
    paddingBottom: 22,
  },
  logoutStay: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: 'rgba(255,255,255,0.04)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoutStayText: { color: 'rgba(255,255,255,0.85)', fontSize: 15, fontWeight: '700' },
  logoutConfirm: {
    flex: 1.15,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#E07070',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoutConfirmText: { color: '#0E1520', fontSize: 15, fontWeight: '800' },
  headerRightButtons: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  helpButton: {
    marginRight: 4,
    backgroundColor: 'rgba(10,16,26,0.6)',
  },
  chatButton: {
    padding: 8,
    marginLeft: 8,
    backgroundColor: 'rgba(10,16,26,0.6)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(201,169,110,0.18)',
  },
  chatIconWrap: {
    marginLeft: 8,
    marginTop: -6,
  },
});