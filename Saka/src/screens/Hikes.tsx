import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Pressable,
  Animated,
  Easing,
  FlatList,
  StyleSheet,
  useWindowDimensions,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useHikesStore } from '../store/hikesStore';
import { useAuthStore } from '../store/authStore';
import { mountainService } from '../services/mountainService'; // ⚠️ adjust path if different in your project
import { getWeatherForecast } from '../services/weatherService';
import { Hike } from '../types';
import HikeFormModal from '../components/HikeFormModal';
import Toast, { ToastHandle } from '../components/Toast';
import { dateInRange, effectiveEnd, formatRangeShort } from '../utils/dateRange';
import { useHikePermit, buildPermitDetails } from '../components/HikePermitModal';
import { useTutorial, TutorialHelpButton } from '../components/TutorialModal';
import { HikeCardFace, getCardShell, getHikeAge, CARD_VARIANT } from '../components/HikeCardFace';
import { Skeleton } from '../components/organizations/Skeleton';
import { EventStub } from '../components/events/EventStub';
import { eventService, type PublicEvent } from '../services/eventService';
import { type AppThemeColors, useThemeStore } from '../theme/appTheme';

const SAKA_LOGO = require('../../assets/images/SakaLogo.png');

const COLUMNS = 2;
// Space between cards, both side to side and row to row. Set to 0 for flush cards.
const CARD_GAP = 8;
const OUTER_PADDING = 16;

// A tap and a hold start the exact same way (finger goes down), so the
// wipe animation doesn't begin the instant you touch the card — it waits
// this long first. A quick tap-to-edit releases well before this fires and
// never sees any delete visual at all; only a genuine hold crosses it.
const HOLD_ENGAGE_DELAY_MS = 180;

// Slow, resistant hold: Easing.out(cubic) means the wipe races ahead early
// then visibly fights back the closer it gets to the edge, like it's
// resisting being deleted.
const HOLD_TO_DELETE_MS = 3700;
const HOLD_EASING = Easing.out(Easing.cubic);
const MAX_SHAKE_PX = 3;

// The wipe doesn't stay one flat red — it travels through a little arc of
// its own, from a warning amber, through hot reds, and down into a
// smoldering near-black by the time it commits. The leading edge is always
// a shade or two brighter/hotter than the fill behind it, like the wipe is
// still "burning" forward.
const WIPE_STOPS = [0, 0.22, 0.45, 0.7, 1];
const WIPE_FILL_COLORS = ['#F2994A', '#EB5757', '#D64545', '#A5222B', '#4A0E0E'];
const WIPE_EDGE_COLORS = ['#FFD08A', '#FF8A65', '#FF5252', '#FF3B30', '#FF6B4A'];
const WIPE_BORDER_COLORS = ['rgba(255,255,255,0.07)', '#F2994A', '#EB5757', '#D64545', '#FF3B30'];

const SKELETON_HIKES = [0, 1, 2, 3, 4, 5];

function useHikesTheme() {
  const colors = useThemeStore((state) => state.colors);
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}

type HikeGridItem =
  | { type: 'hike'; key: string; hike: Hike }
  | { type: 'event'; key: string; event: PublicEvent };

function HikeCardSkeleton() {
  const { styles } = useHikesTheme();
  return (
    <View style={styles.skeletonCard}>
      <View style={styles.skeletonTop}>
        <Skeleton width={46} height={7} style={styles.skeletonInk} />
        <Skeleton width={12} height={12} radius={6} style={styles.skeletonInk} />
      </View>
      <View style={styles.skeletonBody}>
        <View style={{ flex: 1, gap: 5 }}>
          <Skeleton width="78%" height={21} radius={3} style={styles.skeletonInk} />
          <Skeleton width="48%" height={8} radius={3} style={styles.skeletonInk} />
        </View>
        <Skeleton width={34} height={19} radius={3} style={styles.skeletonInk} />
      </View>
      <View style={styles.skeletonPerforation}>
        <View style={styles.skeletonPerfLine} />
      </View>
      <View style={styles.skeletonFooter}>
        <Skeleton width="66%" height={11} radius={3} style={styles.skeletonInk} />
      </View>
    </View>
  );
}

// ⚠️ Minimal local shape — swap for your real Mountain type if it already
// includes latitude/longitude/name.
interface Mountain {
  id: string;
  name?: string;
  latitude: number;
  longitude: number;
  [key: string]: any;
}

interface DayWeather {
  icon: string;
  description: string;
  tempMin: number;
  tempMax: number;
}

const formatTimeShort = (time: string) => {
  const [hours, minutes] = time.split(':');
  const hour = parseInt(hours, 10);
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour % 12 || 12;
  return `${displayHour}:${minutes} ${ampm}`;
};

const localTodayISO = () => {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
};

// Same mapping Calendar.tsx uses, so the icon shown here always matches
// the one on the calendar day.
const getWeatherIconName = (iconCode?: string) => {
  if (!iconCode) return 'cloud-outline';
  if (iconCode.startsWith('01')) return iconCode.endsWith('n') ? 'moon-outline' : 'sunny-outline';
  if (iconCode.startsWith('02')) return iconCode.endsWith('n') ? 'cloudy-night-outline' : 'partly-sunny-outline';
  if (iconCode.startsWith('03')) return 'cloud-outline';
  if (iconCode.startsWith('04')) return 'cloudy-outline';
  if (iconCode.startsWith('09') || iconCode.startsWith('10')) return 'rainy-outline';
  if (iconCode.startsWith('11')) return 'thunderstorm-outline';
  if (iconCode.startsWith('13')) return 'snow-outline';
  if (iconCode.startsWith('50')) return 'cloud-outline';
  return 'cloud-outline';
};

const getWeatherIconColor = (iconCode: string | undefined, accentColor: string) => {
  if (!iconCode) return accentColor;
  if (iconCode.startsWith('01')) return '#F2C94C';
  if (iconCode.startsWith('02')) return '#F4D48F';
  if (iconCode.startsWith('03') || iconCode.startsWith('04')) return '#A1B0C4';
  if (iconCode.startsWith('09') || iconCode.startsWith('10')) return '#70B7FF';
  if (iconCode.startsWith('11')) return '#A86DFF';
  if (iconCode.startsWith('13')) return '#D8F0FF';
  if (iconCode.startsWith('50')) return '#B0B8C2';
  return accentColor;
};

interface HikeCardProps {
  hike: Hike;
  displayDate: string;
  weather: DayWeather | null;
  canEdit: boolean;
  cardWidth: number;
  onCardHeight: (height: number) => void;
  onEdit: (hike: Hike) => void;
  // Return false (or a promise of false) when the delete failed so the card resets.
  onDelete: (hike: Hike) => Promise<boolean> | boolean | void;
}

// Tap = edit. Hold = a wipe crawls left→right across the card, cycling
// through hotter and hotter colors as it goes (amber → red → smoldering
// near-black), slowing down (resistance) as it nears the right edge, while
// the card shakes harder and its border catches the same colors. Let go
// early and it snaps back — the wipe reaching the far edge IS the
// confirmation, no alert needed.
//
// A plain tap and the start of a hold both begin as "finger touches card",
// so the wipe doesn't fire on press-in. It waits HOLD_ENGAGE_DELAY_MS first;
// if you've released before that (a normal tap), nothing ever shows and the
// edit modal opens. Only once the delay is crossed does the gesture "engage"
// — at which point releasing snaps the wipe back and, since you clearly
// meant to hold rather than tap, does NOT also open the edit modal.
const HikeCard = React.memo(function HikeCard({
  hike,
  displayDate,
  weather,
  canEdit,
  cardWidth,
  onCardHeight,
  onEdit,
  onDelete,
}: HikeCardProps) {
  const { colors, styles } = useHikesTheme();
  const fillAnim = useRef(new Animated.Value(0)).current;
  const shakeAnim = useRef(new Animated.Value(0)).current;
  const fillAnimation = useRef<Animated.CompositeAnimation | null>(null);
  const shakeLoop = useRef<Animated.CompositeAnimation | null>(null);
  const engageTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdEngaged = useRef(false);
  const deletedRef = useRef(false);

  const beginWipe = () => {
    if (deletedRef.current) return;
    holdEngaged.current = true;

    fillAnim.setValue(0);
    fillAnimation.current = Animated.timing(fillAnim, {
      toValue: 1,
      duration: HOLD_TO_DELETE_MS,
      easing: HOLD_EASING,
      useNativeDriver: false,
    });
    fillAnimation.current.start(({ finished }) => {
      if (finished && !deletedRef.current) {
        deletedRef.current = true;
        shakeLoop.current?.stop();
        shakeAnim.setValue(0);
        Promise.resolve(onDelete(hike)).then((ok) => {
          // Delete failed: put the card back to normal so it can be used again
          if (ok === false) {
            deletedRef.current = false;
            holdEngaged.current = false;
            Animated.timing(fillAnim, { toValue: 0, duration: 260, useNativeDriver: false }).start();
          }
        });
      }
    });

    shakeAnim.setValue(0);
    shakeLoop.current = Animated.loop(
      Animated.sequence([
        Animated.timing(shakeAnim, { toValue: 1, duration: 55, useNativeDriver: false }),
        Animated.timing(shakeAnim, { toValue: -1, duration: 55, useNativeDriver: false }),
      ])
    );
    shakeLoop.current.start();
  };

  const startHold = () => {
    if (deletedRef.current) return;
    holdEngaged.current = false;
    engageTimeout.current = setTimeout(beginWipe, HOLD_ENGAGE_DELAY_MS);
  };

  const cancelHold = () => {
    if (engageTimeout.current) {
      clearTimeout(engageTimeout.current);
      engageTimeout.current = null;
    }
    if (deletedRef.current) return;
    fillAnimation.current?.stop();
    shakeLoop.current?.stop();
    Animated.parallel([
      Animated.timing(fillAnim, { toValue: 0, duration: 260, useNativeDriver: false }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 150, useNativeDriver: false }),
    ]).start();
  };

  const handlePress = () => {
    // The gesture engaged (crossed the delay) — this release is the end of
    // a hold, not a tap, so don't also pop the edit modal open.
    if (holdEngaged.current) {
      holdEngaged.current = false;
      return;
    }
    if (canEdit) onEdit(hike);
  };

  const shell = getCardShell(CARD_VARIANT, canEdit, getHikeAge(hike.date, hike.end_date));
  const wipeWidth = fillAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, cardWidth],
  });
  // The fill behind the wipe front, cycling amber → red → near-black.
  const wipeFillColor = fillAnim.interpolate({
    inputRange: WIPE_STOPS,
    outputRange: WIPE_FILL_COLORS,
  });
  // A brighter, hotter leading edge riding just ahead of the fill.
  const wipeEdgeColor = fillAnim.interpolate({
    inputRange: WIPE_STOPS,
    outputRange: WIPE_EDGE_COLORS,
  });
  // Card border catches the same heat as it commits.
  const cardBorderColor = fillAnim.interpolate({
    inputRange: WIPE_STOPS,
    outputRange: [(shell.borderColor as string) ?? WIPE_BORDER_COLORS[0], ...WIPE_BORDER_COLORS.slice(1)],
  });
  // Trash icon fades in on the right as a "you're about to lose this" cue.
  const trashOpacity = fillAnim.interpolate({
    inputRange: [0, 0.35, 1],
    outputRange: [0, 0, 1],
    extrapolate: 'clamp',
  });
  // Shake amplitude grows with how far the wipe has crawled.
  const shakeAmplitude = fillAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, MAX_SHAKE_PX],
  });
  // Tiny inward squeeze as it nears commit, for tension.
  const cardScale = fillAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 0.985],
  });
  const translateX = Animated.multiply(shakeAnim, shakeAmplitude);
  const isMultiDay = !!(hike.end_date && hike.end_date !== hike.date);
  const isFirstDay = hike.date === displayDate;
  const isLastDay = effectiveEnd(hike.date, hike.end_date) === displayDate;
  // Big part + small part, so each card design can give the time real weight.
  const showEndOnly = isMultiDay && isLastDay && !isFirstDay;
  const timePrimary = showEndOnly ? formatTimeShort(hike.end_time) : formatTimeShort(hike.start_time);
  const timeSecondary = showEndOnly
    ? 'ends'
    : isMultiDay && isFirstDay && !isLastDay
      ? 'starts'
      : `until ${formatTimeShort(hike.end_time)}`;
  const isCompleted = effectiveEnd(hike.date, hike.end_date) < localTodayISO();

  return (
    <Pressable
      onPress={handlePress}
      onPressIn={() => canEdit && startHold()}
      onPressOut={() => canEdit && cancelHold()}
      style={styles.cardTouchable}
    >
      <Animated.View
        style={[
          styles.card,
          shell,
          canEdit ? { borderColor: cardBorderColor } : null,
          { transform: [{ translateX }, { scale: cardScale }] },
        ]}
        onLayout={(event) => onCardHeight(Math.round(event.nativeEvent.layout.height))}
      >
        <HikeCardFace
          variant={CARD_VARIANT}
          canEdit={canEdit}
          hikeId={hike.id}
          timePrimary={timePrimary}
          timeSecondary={timeSecondary}
          dateText={formatRangeShort(hike.date, hike.end_date)}
          hikeDate={hike.date}
          endDate={hike.end_date}
          group={hike.tagalongs}
          weather={
            weather && !isCompleted
              ? { name: getWeatherIconName(weather.icon), code: weather.icon, color: getWeatherIconColor(weather.icon, colors.accent) }
              : null
          }
        />

        {isCompleted ? (
          <View pointerEvents="none" style={styles.completedHikeBadge}>
            <Ionicons name="checkmark-circle" size={11} color={colors.success} />
            <Text style={styles.completedHikeBadgeText}>DONE</Text>
          </View>
        ) : null}

        {canEdit ? (
          <>
            <Animated.View pointerEvents="none" style={[styles.deleteWipe, { width: wipeWidth, backgroundColor: wipeFillColor }]} />
            <Animated.View
              pointerEvents="none"
              style={[styles.deleteWipeEdge, { left: wipeWidth, backgroundColor: wipeEdgeColor, opacity: trashOpacity }]}
            />
            <Animated.View pointerEvents="none" style={[styles.deleteTrashWrap, { opacity: trashOpacity }]}>
              <Ionicons name="trash-outline" size={13} color="#FFF" />
            </Animated.View>
          </>
        ) : null}
      </Animated.View>
    </Pressable>
  );
});

export default function HikesScreen() {
  const { colors, styles } = useHikesTheme();
  const router = useRouter();
  const { date, mountainId } = useLocalSearchParams<{ date: string; mountainId?: string }>();
  const { mountainHikes, deleteHike } = useHikesStore();
  const { user } = useAuthStore();
  const [normalHikeCardHeight, setNormalHikeCardHeight] = useState(120);
  const [loadingHikes, setLoadingHikes] = useState(Boolean(mountainId));
  const [eventHikes, setEventHikes] = useState<PublicEvent[]>([]);
  const [loadingEventHikes, setLoadingEventHikes] = useState(true);
  const [editingHike, setEditingHike] = useState<Hike | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [resolvedMountain, setResolvedMountain] = useState<Mountain | null>(null);
  const [dayWeather, setDayWeather] = useState<DayWeather | null>(null);
  const toastRef = useRef<ToastHandle>(null);
  // Grid sizing: roomy side margins that scale with the screen, and cards that
  // are exactly (width - margins - gaps) / columns wide, so they never drift.
  // Sized from the screen's real measured width (not the window size), so it
  // stays centered even when the device has system bars or a cutout.
  const { width: windowWidth } = useWindowDimensions();
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const screenWidth = measuredWidth || windowWidth;
  const sidePadding = Math.max(28, Math.round(screenWidth * 0.06));
  const cardWidth = Math.floor(
    (screenWidth - sidePadding * 2 - CARD_GAP * (COLUMNS - 1)) / COLUMNS
  );
  // Hikes deleted this session: hidden immediately, even if the store hasn't caught up yet
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const permit = useHikePermit(SAKA_LOGO);

  const hikesOnDate = useMemo(
    () =>
      mountainHikes.filter(
        (h) => !deletedIds.includes(h.id) && dateInRange(date, h.date, h.end_date)
      ),
    [mountainHikes, deletedIds, date]
  );
  const eventHikesOnDate = useMemo(
    () => eventHikes.filter((event) => dateInRange(date, event.event_date, event.end_date)),
    [eventHikes, date]
  );
  const scheduledItems = useMemo<HikeGridItem[]>(
    () => [
      ...hikesOnDate.map((hike) => ({ type: 'hike' as const, key: `hike:${hike.id}`, hike })),
      ...eventHikesOnDate.map((event) => ({ type: 'event' as const, key: `event:${event.id}`, event })),
    ],
    [hikesOnDate, eventHikesOnDate]
  );
  const mountainName = resolvedMountain?.name ?? hikesOnDate[0]?.mountain_name;
  // Only auto-open once there's a card to try it on; the "i" button always works
  const tutorial = useTutorial('hikes', { ready: hikesOnDate.length > 0 });

  // Resolve the mountain (for its name and lat/long) — cache first, same as
  // Calendar.tsx, then a network fetch as fallback.
  useEffect(() => {
    if (!mountainId) {
      setLoadingHikes(false);
      return;
    }

    let cancelled = false;
    setLoadingHikes(true);
    void useHikesStore.getState().fetchMountainHikes(mountainId).finally(() => {
      if (!cancelled) setLoadingHikes(false);
    });

    return () => {
      cancelled = true;
    };
  }, [mountainId]);

  useEffect(() => {
    let cancelled = false;
    setEventHikes([]);
    setLoadingEventHikes(true);

    eventService.getPublicEvents({ mountainId: mountainId ?? undefined })
      .then((events) => {
        if (!cancelled) setEventHikes(events);
      })
      .catch((error) => {
        console.warn('[Hikes] Failed to load event hikes', error);
        if (!cancelled) {
          setEventHikes([]);
          toastRef.current?.show({
            type: 'error',
            title: 'Could not load event hikes',
            message: error instanceof Error ? error.message : 'Please try again later.',
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingEventHikes(false);
      });

    return () => {
      cancelled = true;
    };
  }, [mountainId]);

  useEffect(() => {
    let cancelled = false;

    const resolveMountain = async () => {
      if (!mountainId) {
        setResolvedMountain(null);
        return;
      }
      const cached = mountainService.getCachedMountainById(mountainId);
      if (cached) {
        setResolvedMountain(cached);
        return;
      }
      try {
        const fetched = await mountainService.fetchMountainById(mountainId);
        if (!cancelled) {
          setResolvedMountain(fetched ?? null);
        }
      } catch (error) {
        console.warn('[Hikes] Failed to resolve mountain', error);
        if (!cancelled) {
          setResolvedMountain(null);
        }
      }
    };

    resolveMountain();
    return () => {
      cancelled = true;
    };
  }, [mountainId]);

  // Same weather source as the calendar grid, just narrowed to this one date.
  useEffect(() => {
    let cancelled = false;

    const loadWeather = async () => {
      if (!resolvedMountain || !date) {
        setDayWeather(null);
        return;
      }
      try {
        const forecast = await getWeatherForecast(resolvedMountain.latitude, resolvedMountain.longitude);
        const match = forecast.find((d) => d.date === date);
        if (!cancelled) {
          setDayWeather(match ? { icon: match.icon, description: match.description, tempMin: match.tempMin, tempMax: match.tempMax } : null);
        }
      } catch (error) {
        console.warn('[Hikes] Failed to load weather forecast', error);
        if (!cancelled) {
          setDayWeather(null);
        }
      }
    };

    loadWeather();
    return () => {
      cancelled = true;
    };
  }, [resolvedMountain?.id, resolvedMountain?.latitude, resolvedMountain?.longitude, date]);

  const handleBackPress = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace({ pathname: '/Calendar', params: { mountainId } });
    }
  };

  const formatDate = (dateString: string) => {
    const d = new Date(dateString + 'T00:00:00');
    return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  };

  const handleEdit = useCallback((hike: Hike) => {
    setEditingHike(hike);
    setModalVisible(true);
  }, []);

  const handleDelete = useCallback(async (hike: Hike): Promise<boolean> => {
    const { error } = await deleteHike(hike.id);
    if (error) {
      toastRef.current?.show({ type: 'error', title: 'Could not delete hike', message: error });
      return false;
    }
    // Remove the card right away, then re-sync the list from the server
    setDeletedIds((ids) => [...ids, hike.id]);
    if (mountainId) {
      useHikesStore.getState().fetchMountainHikes(mountainId);
    }
    // The permit gets ripped in half instead of the old "Hike deleted" toast
    permit.show('cancelled', buildPermitDetails(hike, mountainName));
    return true;
  }, [deleteHike, mountainId, mountainName, permit.show]);

  const renderHike = useCallback(
    ({ item }: { item: HikeGridItem }) => {
      if (item.type === 'event') {
        const event = item.event;
        const eventMountainName =
          event.mountain_id === resolvedMountain?.id
            ? resolvedMountain.name ?? 'Mountain'
            : mountainService.getCachedMountainById(event.mountain_id)?.name ?? 'Mountain';
        const organizer = event.organizations?.name ?? 'Hiking organization';
        const time = event.time_window;
        const isCompleted =
          event.status === 'completed' ||
          effectiveEnd(event.event_date, event.end_date) < localTodayISO();

        return (
          <View style={{ width: cardWidth }}>
            <EventStub
              eventId={event.id}
              title={event.title}
              where={`${eventMountainName}, ${time}`}
              dateText={formatRangeShort(event.event_date, event.end_date)}
              organizer={organizer}
              verified={event.organizations?.is_verified}
              difficulty={event.difficulty}
              status={isCompleted ? 'Completed' : 'Event hike'}
              statusStrong={isCompleted}
              completed={isCompleted}
              notchColor={colors.background}
              hikeDate={event.event_date}
              endDate={event.end_date}
              cardHeight={normalHikeCardHeight}
              label={`${event.title} at ${eventMountainName}, ${formatDate(event.event_date)}, ${time}${isCompleted ? ', completed' : ''}`}
              onPress={() => router.push({ pathname: '/events/EventDetail', params: { eventId: event.id } } as any)}
              style={{ width: '100%' }}
            />
          </View>
        );
      }

      const hike = item.hike;
      return (
        <View style={{ width: cardWidth }}>
          <HikeCard
            hike={hike}
            displayDate={date}
            weather={dayWeather}
            canEdit={hike.user_id === user?.id}
            cardWidth={cardWidth}
            onCardHeight={setNormalHikeCardHeight}
            onEdit={handleEdit}
            onDelete={handleDelete}
          />
        </View>
      );
    },
    [date, dayWeather, user?.id, cardWidth, normalHikeCardHeight, handleEdit, handleDelete, resolvedMountain, router, colors.background]
  );

  return (
    <View
      style={styles.container}
      onLayout={(e) => {
        const w = Math.round(e.nativeEvent.layout.width);
        setMeasuredWidth((prev) => (prev === w ? prev : w));
      }}
    >
      <View style={[styles.header, { paddingHorizontal: sidePadding }]}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={handleBackPress}
          accessibilityLabel="Go back"
          accessibilityRole="button"
        >
          <Ionicons name="arrow-back-outline" size={16} color={colors.accent} />
        </TouchableOpacity>

        <View style={{ flex: 1 }}>
          <Text style={styles.headerMountain} numberOfLines={1}>{mountainName ?? 'Hikes'}</Text>

          <View style={styles.headerMetaRow}>
            <View style={styles.headerPill}>
              <Ionicons name="calendar-outline" size={10} color={colors.textMuted} />
              <Text style={styles.headerPillText}>{date ? formatDate(date) : ''}</Text>
            </View>
            <View style={styles.headerPill}>
              <Ionicons name="trail-sign-outline" size={10} color={colors.accent} />
              <Text style={styles.headerPillText}>
                {hikesOnDate.length} hike{hikesOnDate.length === 1 ? '' : 's'}
              </Text>
            </View>
            {eventHikesOnDate.length > 0 ? (
              <View style={styles.headerPill}>
                <Ionicons name="calendar-outline" size={10} color={colors.success} />
                <Text style={styles.headerPillText}>
                  {eventHikesOnDate.length} event{eventHikesOnDate.length === 1 ? '' : 's'}
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        <TutorialHelpButton onPress={tutorial.open} />
      </View>

      {loadingHikes || loadingEventHikes ? (
        <FlatList
          key="hikes-grid-skeleton"
          data={SKELETON_HIKES}
          keyExtractor={(item) => String(item)}
          numColumns={COLUMNS}
          renderItem={() => (
            <View style={{ width: cardWidth }}>
              <HikeCardSkeleton />
            </View>
          )}
          columnWrapperStyle={styles.row}
          contentContainerStyle={[styles.list, { paddingHorizontal: sidePadding }]}
        />
      ) : scheduledItems.length === 0 ? (
        <View style={styles.emptyState}>
          <View style={styles.emptyIconWrap}>
            <Ionicons name="map-outline" size={26} color={colors.accent} />
          </View>
          <Text style={styles.emptyText}>No hikes scheduled on this day</Text>
        </View>
      ) : (
        <FlatList
          key={`hikes-grid-${COLUMNS}`}
          data={scheduledItems}
          keyExtractor={(item) => item.key}
          numColumns={COLUMNS}
          renderItem={renderHike}
          columnWrapperStyle={styles.row}
          contentContainerStyle={[styles.list, { paddingHorizontal: sidePadding }]}
        />
      )}

      <HikeFormModal
        visible={modalVisible}
        onClose={() => setModalVisible(false)}
        editingHike={editingHike}
        defaultDate={date ?? new Date().toISOString().split('T')[0]}
        mountainId={mountainId}
        onSaved={() => {
          toastRef.current?.show({ type: 'success', title: 'Hike updated', message: 'Changes saved.' });
        }}
      />
      <Toast ref={toastRef} />
      {permit.element}
      {tutorial.element}
    </View>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: OUTER_PADDING,
      paddingTop: 14,
      paddingBottom: 16,
    },
    backBtn: {
      width: 34,
      height: 34,
      borderRadius: 11,
      backgroundColor: colors.surfaceSubtle,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerMountain: { color: colors.text, fontSize: 18, fontWeight: '800', letterSpacing: 0.2 },
    headerMetaRow: { flexDirection: 'row', gap: 6, marginTop: 6 },
    headerPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 8,
      backgroundColor: colors.surfaceSubtle,
    },
    headerPillText: { color: colors.textSecondary, fontSize: 10, fontWeight: '600' },
    list: { paddingTop: 4, paddingBottom: 12 },
    row: { flexDirection: 'row', justifyContent: 'flex-start', gap: CARD_GAP, marginBottom: CARD_GAP },
    cardTouchable: { flex: 1 },
    card: {
      flexDirection: 'column',
      alignItems: 'stretch',
      minHeight: 92,
      borderWidth: 1,
      overflow: 'hidden',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.25,
      shadowRadius: 8,
      elevation: 3,
    },
    completedHikeBadge: {
      position: 'absolute',
      top: 5,
      right: 5,
      height: 15,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      paddingHorizontal: 4,
      borderWidth: 1,
      borderColor: colors.success,
      borderRadius: 3,
      backgroundColor: 'rgba(242,232,208,0.92)',
    },
    completedHikeBadgeText: { color: colors.success, fontSize: 8, fontWeight: '900', letterSpacing: 0.6 },
    skeletonCard: {
      minHeight: 112,
      overflow: 'hidden',
      borderWidth: 1,
      borderRadius: 4,
      borderColor: '#CDB88A',
      backgroundColor: '#F2E8D0',
    },
    skeletonTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 11, marginTop: 9 },
    skeletonBody: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 6,
      marginHorizontal: 11,
      marginTop: 6,
      marginBottom: 9,
    },
    skeletonInk: { backgroundColor: 'rgba(90,70,35,0.22)' },
    skeletonPerforation: { height: 14, justifyContent: 'center' },
    skeletonPerfLine: {
      marginHorizontal: 9,
      borderTopWidth: 1.5,
      borderStyle: 'dotted',
      borderColor: 'rgba(110,80,35,0.45)',
    },
    skeletonFooter: { paddingHorizontal: 11, paddingTop: 6, paddingBottom: 9 },
    deleteWipe: { position: 'absolute', top: 0, bottom: 0, left: 0 },
    deleteWipeEdge: { position: 'absolute', top: 0, bottom: 0, width: 3, marginLeft: -1.5 },
    deleteTrashWrap: { position: 'absolute', right: 8, bottom: 8 },
    emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 30 },
    emptyIconWrap: {
      width: 56,
      height: 56,
      borderRadius: 18,
      backgroundColor: colors.accentSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyText: { color: colors.textMuted, fontSize: 12, textAlign: 'center' },
  });
}