import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  Modal,
  Pressable,
  TouchableOpacity,
  StyleSheet,
  Image,
  ScrollView,
  useWindowDimensions,
  ActivityIndicator,
  Animated,
  Easing,
  AccessibilityInfo,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useAuthStore } from '../store/authStore';
import { useFocusEffect, useRouter } from 'expo-router';
import { useWildTrackStore } from '../store/wildtrackStore';
import { useProfileCardStore } from '../store/profileCardStore';
import { mountainService, Mountain } from '../services/mountainService';
import weatherService, { WeatherCondition } from '../services/weatherService';
import { useLocationTracking } from '../hooks/useLocationTracking';
import EmergencyContactsPreview from './emergency/EmergencyContactsPreview';
import { useJournalStore } from '../store/journalStore';
import { FULLSCREEN_MODAL_PROPS, ModalScrim } from './ModalScrim';
import Toast, { type ToastHandle } from './Toast';
import JournalShowcase from './journal/JournalShowcase';
import { useTutorial, TutorialHelpButton } from './TutorialModal';

interface ProfileCardProps {
  visible: boolean;
  onClose: () => void;
  onRequestLogout: () => void;
  profileImage?: string | null;
  onAvatarPress?: () => void;
  onProfileImageSelect?: (uri: string) => void | Promise<void>;
}

// Font-scale caps. Tight UI (buttons, labels, header) stops growing sooner than
// body copy so the card keeps its shape when the system font size is large.
const TIGHT_FONT_CAP = 1.2;
const BODY_FONT_CAP = 1.5;

const TITLES: Record<string, string> = {
  home: 'Quick Access',
  showcase: 'Showcase',
  journal: 'Journal',
  calendar: 'Schedule',
  wildtrack: 'WildTrack',
  weather: 'Weather',
  location: 'Location',
  emergency: 'Emergency Contacts',
};

type ViewId =
  | 'home'
  | 'showcase'
  | 'journal'
  | 'calendar'
  | 'wildtrack'
  | 'weather'
  | 'location'
  | 'emergency';

// ─────────────────────────────────────────────────────────────────────────────
// In-card Weather and Location panes. The right panel is only ~340×225, so each
// pane is a compact dashboard: a hero line, a row of stat tiles, and one action.
// ─────────────────────────────────────────────────────────────────────────────
type LastLocation = ReturnType<typeof useLocationTracking>['lastLocation'];
type IconName = React.ComponentProps<typeof Ionicons>['name'];

const PANE_GOLD = '#C9A96E';
const PANE_GREEN = '#6FAF8A';

function weatherIconFor(description: string): IconName {
  const d = description.toLowerCase();
  if (/thunder|storm/.test(d)) return 'thunderstorm-outline';
  if (/snow|sleet|ice/.test(d)) return 'snow-outline';
  if (/rain|drizzle|shower/.test(d)) return 'rainy-outline';
  if (/fog|mist|haze|smoke/.test(d)) return 'cloud-outline';
  if (/few|scatter|partly|broken/.test(d)) return 'partly-sunny-outline';
  if (/overcast|cloud/.test(d)) return 'cloudy-outline';
  if (/clear|sun/.test(d)) return 'sunny-outline';
  return 'partly-sunny-outline';
}

const sentenceCase = (text: string) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : text);

function Stat({ label, value, unit, first }: { label: string; value: string; unit?: string; first?: boolean }) {
  return (
    <View style={[paneStyles.stat, !first && paneStyles.statDivider]}>
      <Text style={paneStyles.statValue} maxFontSizeMultiplier={TIGHT_FONT_CAP} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
        {value}
        {unit ? <Text style={paneStyles.statUnit}>{unit}</Text> : null}
      </Text>
      <Text style={paneStyles.statLabel} maxFontSizeMultiplier={TIGHT_FONT_CAP} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

function PaneState({
  icon,
  title,
  body,
  loading,
  actionLabel,
  onAction,
}: {
  icon: IconName;
  title?: string;
  body: string;
  loading?: boolean;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={paneStyles.state}>
      {loading ? (
        <ActivityIndicator size="small" color={PANE_GOLD} />
      ) : (
        <View style={paneStyles.stateIcon}>
          <Ionicons name={icon} size={20} color={PANE_GOLD} />
        </View>
      )}
      {title ? (
        <Text style={paneStyles.stateTitle} maxFontSizeMultiplier={BODY_FONT_CAP}>
          {title}
        </Text>
      ) : null}
      <Text style={paneStyles.stateBody} maxFontSizeMultiplier={BODY_FONT_CAP}>
        {body}
      </Text>
      {actionLabel && onAction ? (
        <TouchableOpacity style={paneStyles.primaryBtn} onPress={onAction} activeOpacity={0.85} accessibilityRole="button">
          <Text style={paneStyles.primaryBtnText} maxFontSizeMultiplier={TIGHT_FONT_CAP}>
            {actionLabel}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

function WeatherPane({
  weather,
  loading,
  error,
  mountainName,
  onRefresh,
  onOpenFull,
}: {
  weather: WeatherCondition | null;
  loading: boolean;
  error: string | null;
  mountainName: string | null;
  onRefresh: () => void;
  onOpenFull: () => void;
}) {
  return (
    <View style={paneStyles.content}>
      <View style={paneStyles.body}>
        {loading && !weather ? (
          <PaneState icon="cloud-outline" loading body="Loading weather…" />
        ) : weather ? (
          <>
            <View style={paneStyles.topRow}>
              <View style={paneStyles.topMain}>
                <Text style={paneStyles.bigValue} maxFontSizeMultiplier={TIGHT_FONT_CAP} numberOfLines={1}>
                  {Math.round(weather.temperature)}
                  <Text style={paneStyles.bigUnit}>°C</Text>
                </Text>
                <Text style={paneStyles.subtle} maxFontSizeMultiplier={TIGHT_FONT_CAP} numberOfLines={1}>
                  {sentenceCase(weather.description)}
                  {mountainName ? `  ·  ${mountainName}` : ''}
                </Text>
              </View>
              <Ionicons name={weatherIconFor(weather.description)} size={38} color={PANE_GOLD} />
            </View>

            <View style={paneStyles.statsRow}>
              <Stat first label="Feels like" value={`${Math.round(weather.feelsLike)}`} unit="°" />
              <Stat label="Humidity" value={`${weather.humidity}`} unit="%" />
              <Stat label="Wind" value={weather.windSpeed.toFixed(1)} unit=" m/s" />
              <Stat label="Rain" value={weather.precipitationMm.toFixed(1)} unit=" mm" />
            </View>

            <Text style={paneStyles.note} maxFontSizeMultiplier={TIGHT_FONT_CAP} numberOfLines={2}>
              <Text style={paneStyles.noteStrong}>Trail advice  </Text>
              {weatherService.getWeatherSafetyAdvice(weather)}
            </Text>
          </>
        ) : (
          <PaneState
            icon="cloud-offline-outline"
            title="Weather unavailable"
            body={error || 'Weather data is not available right now.'}
            actionLabel="Try again"
            onAction={onRefresh}
          />
        )}
      </View>

      <View style={paneStyles.footer}>
        <TouchableOpacity
          style={paneStyles.iconBtn}
          onPress={onRefresh}
          disabled={loading}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Refresh weather"
        >
          {loading ? (
            <ActivityIndicator size="small" color={PANE_GOLD} />
          ) : (
            <Ionicons name="refresh" size={14} color="rgba(255,255,255,0.7)" />
          )}
        </TouchableOpacity>
        <TouchableOpacity style={paneStyles.mainBtn} onPress={onOpenFull} activeOpacity={0.8} accessibilityRole="button">
          <Text style={paneStyles.mainBtnText} maxFontSizeMultiplier={TIGHT_FONT_CAP}>
            Full weather
          </Text>
          <Ionicons name="arrow-forward" size={12} color={PANE_GOLD} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

function LocationPane({
  location,
  loading,
  trackingActive,
  permissionGranted,
  onRequestPermission,
  onOpen,
}: {
  location: LastLocation;
  loading: boolean;
  trackingActive: boolean;
  permissionGranted: boolean;
  onRequestPermission: () => void;
  onOpen: () => void;
}) {
  // A soft ring pulses around the status dot while tracking is on (skipped for reduce-motion).
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!trackingActive) {
      pulse.setValue(0);
      return;
    }
    let loop: Animated.CompositeAnimation | null = null;
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduce) => {
        if (!alive || reduce) return;
        loop = Animated.loop(
          Animated.timing(pulse, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: true })
        );
        loop.start();
      })
      .catch(() => {});
    return () => {
      alive = false;
      loop?.stop();
    };
  }, [trackingActive, pulse]);

  const stats: { label: string; value: string; unit?: string }[] = [];
  if (location?.accuracy != null) stats.push({ label: 'Accuracy', value: `±${location.accuracy.toFixed(0)}`, unit: ' m' });
  if (location?.altitude != null) stats.push({ label: 'Altitude', value: location.altitude.toFixed(0), unit: ' m' });
  if (location?.speed != null) stats.push({ label: 'Speed', value: location.speed.toFixed(1), unit: ' m/s' });

  return (
    <View style={paneStyles.content}>
      <View style={paneStyles.body}>
        {!permissionGranted && !location ? (
          <PaneState
            icon="location-outline"
            title="Location access is off"
            body="Allow location to see your coordinates and track your hike."
            actionLabel="Allow access"
            onAction={onRequestPermission}
          />
        ) : loading && !location ? (
          <PaneState icon="location-outline" loading body="Acquiring GPS…" />
        ) : location ? (
          <>
            <View style={paneStyles.topRow}>
              <View style={paneStyles.topMain}>
                <Text style={paneStyles.subtle} maxFontSizeMultiplier={TIGHT_FONT_CAP}>
                  Current position
                </Text>
                <Text style={paneStyles.coords} maxFontSizeMultiplier={BODY_FONT_CAP} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                  {location.latitude.toFixed(4)}°, {location.longitude.toFixed(4)}°
                </Text>
              </View>
              <View style={paneStyles.status}>
                <View style={paneStyles.dotWrap}>
                  {trackingActive ? (
                    <Animated.View
                      pointerEvents="none"
                      style={[
                        paneStyles.dotRing,
                        {
                          opacity: pulse.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 0.6, 0] }),
                          transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 2.4] }) }],
                        },
                      ]}
                    />
                  ) : null}
                  <View style={[paneStyles.dot, { backgroundColor: trackingActive ? PANE_GREEN : 'rgba(255,255,255,0.3)' }]} />
                </View>
                <Text style={[paneStyles.statusText, trackingActive && { color: PANE_GREEN }]} maxFontSizeMultiplier={TIGHT_FONT_CAP} numberOfLines={1}>
                  {trackingActive ? 'Tracking on' : 'Tracking off'}
                </Text>
              </View>
            </View>

            {stats.length > 0 ? (
              <View style={paneStyles.statsRow}>
                {stats.map((s, i) => (
                  <Stat key={s.label} first={i === 0} {...s} />
                ))}
              </View>
            ) : null}

            <Text style={paneStyles.note} maxFontSizeMultiplier={TIGHT_FONT_CAP} numberOfLines={2}>
              {trackingActive
                ? 'Tracking is on. Remember to turn it off when your hike ends.'
                : 'Tracking is not on. Start it when you begin your hike and turn it off when you finish.'}
            </Text>
          </>
        ) : (
          <PaneState
            icon="navigate-outline"
            title="No position yet"
            body="Open the tracker and start tracking to see your GPS coordinates."
          />
        )}
      </View>

      <View style={paneStyles.footer}>
        <TouchableOpacity style={paneStyles.mainBtn} onPress={onOpen} activeOpacity={0.8} accessibilityRole="button">
          <Text style={paneStyles.mainBtnText} maxFontSizeMultiplier={TIGHT_FONT_CAP}>
            Open tracker
          </Text>
          <Ionicons name="arrow-forward" size={12} color={PANE_GOLD} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default function ProfileCard({
  visible,
  onClose,
  onRequestLogout,
  profileImage,
  onAvatarPress,
  onProfileImageSelect
}: ProfileCardProps) {
  const router = useRouter();
  const toastRef = useRef<ToastHandle>(null);
  const { height: windowHeight, fontScale } = useWindowDimensions();
  const { user, profile, retryProfileSync } = useAuthStore();
  const { selectedMountainId } = useWildTrackStore();

  const [selectedMountain, setSelectedMountain] = useState<Mountain | null>(null);
  const [mountains, setMountains] = useState<Mountain[]>([]);
  const [location, setLocation] = useState<string>('Loading...');
  const [view, setView] = useState<ViewId>('home');
  const [weather, setWeather] = useState<WeatherCondition | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [forceVisible, setForceVisible] = useState(false);
  // First-time walkthrough of this card. Opens once, then from the "?" in the header.
  const tutorial = useTutorial('profile', { ready: visible || forceVisible });
  const {
    entries: journalEntries,
    isLoading: journalLoading,
    error: journalError,
    fetchEntries,
  } = useJournalStore();

  const {
    lastLocation,
    trackingStatus,
    isLoading: locationLoading,
    startTracking,
    stopTracking,
    permissions: locationPerms,
    requestPermissions,
  } = useLocationTracking();

  const closeCard = useCallback(() => {
    setForceVisible(false);
    onClose();
  }, [onClose]);

  useFocusEffect(
    useCallback(() => {
      if (useProfileCardStore.getState().consumeReopen()) {
        setForceVisible(true);
      }
    }, [])
  );

  // Responsive sizing driven by the device's font scale.
  const clampedScale = Math.min(Math.max(fontScale, 1), BODY_FONT_CAP);
  const cardHeight = Math.min(Math.round(280 * clampedScale), windowHeight - 24);
  const leftPanelWidth = Math.round(160 * Math.min(clampedScale, 1.25));

  // Only show the "Become an organizer" CTA to users who aren't already orgs.
  const canBecomeOrganizer =
    profile?.role !== 'organization' && !profile?.organization_id;

  async function loadWeather(mountain: Mountain) {
    try {
      setWeatherLoading(true);
      setWeatherError(null);
      const currentWeather = await weatherService.getCurrentWeather(
        mountain.latitude,
        mountain.longitude
      );
      setWeather(currentWeather);
    } catch (error: any) {
      console.error('Weather load failed:', error);
      setWeather(null);
      setWeatherError(error?.message || 'Unable to load weather.');
    } finally {
      setWeatherLoading(false);
    }
  }

  // Load mountains when visible and align the current mountain to the active selection
  useEffect(() => {
    if (visible) {
      setView('home');
      fetchEntries();
      const loadData = async () => {
        try {
          const data = await mountainService.fetchMountains();
          setMountains(data);

          const currentMountain =
            data.find((mountain) => mountain.id === selectedMountainId) || data[0] || null;

          setSelectedMountain(currentMountain);
          if (currentMountain) {
            setLocation(currentMountain.name);
            loadWeather(currentMountain);
          }
        } catch (error) {
          console.error('Failed to load mountains for ProfileCard', error);
        }
      };
      loadData();
    }
  }, [visible]);

  const handleLogoutPress = () => {
    closeCard();
    onRequestLogout();
  };

  const handleSettings = () => {
    closeCard();
    router.push('/Settings');
  };

  const openLocationScreen = () => {
    setView('location');
    useProfileCardStore.getState().requestReopen();
    closeCard();
    router.push({ pathname: '/Location', params: { fromProfile: '1' } });
  };

  const openScreen = (screen: 'calendar' | 'wildtrack' | 'journal' | 'weather' | 'location') => {
    if (screen === 'location') {
      openLocationScreen();
      return;
    }

    closeCard();
    if (screen === 'calendar') {
      router.push({
        pathname: '/Calendar',
        params: { mountainId: selectedMountain?.id ?? selectedMountainId ?? undefined },
      });
    } else if (screen === 'wildtrack') {
      router.push('/wildtrack/WildTrack');
    } else if (screen === 'journal') {
      router.push({ pathname: '/journal', params: { fromProfile: '1' } });
    } else if (screen === 'weather') {
      router.push('/Weather');
    }
  };

  const quickActions: {
    id: 'calendar' | 'wildtrack';
    icon: string;
    label: string;
    caption: string;
  }[] = [
    { id: 'calendar', icon: 'calendar-outline', label: 'Schedule', caption: 'Plan your climbs' },
    { id: 'wildtrack', icon: 'leaf-outline', label: 'WildTrack', caption: 'Trail field guide' },
  ];

  const simplePanes = {
    journal: {
      icon: 'book-outline',
      title: 'Your experiences',
      body: journalEntries.length
        ? `${journalEntries.length} saved ${journalEntries.length === 1 ? 'entry' : 'entries'}. Add another memory from the trail.`
        : 'Write about a hike, add photos, and make the memory part of your profile.',
      button: 'Open Journal',
    },
    calendar: {
      icon: 'calendar-outline',
      title: 'Your Schedule',
      body: 'Plan your next summit. View upcoming hikes and set reminders for your climbs.',
      button: 'Open Calendar',
    },
    wildtrack: {
      icon: 'leaf-outline',
      title: 'WildTrack',
      body: 'A field guide to the trails. Flora, fauna, safety tips, and local knowledge — everything you need before the climb.',
      button: 'Open WildTrack',
    },
  } as const;
  const simplePane =
    view === 'journal' || view === 'calendar' || view === 'wildtrack' ? simplePanes[view] : null;

  const journalCaption = journalEntries.length
    ? `${journalEntries.length} ${journalEntries.length === 1 ? 'entry' : 'entries'}`
    : 'Write a memory';
  const weatherStatus = weatherLoading
    ? 'Loading…'
    : weather
    ? `${weather.temperature.toFixed(0)}°C`
    : 'Unavailable';
  const locationStatus =
    locationLoading && !lastLocation
      ? 'Locating…'
      : trackingStatus.isForegroundActive
      ? 'Tracking'
      : 'Paused';

  const handleBecomeOrganizer = () => {
    closeCard();
    router.push('/organizations/BecomeOrganizer');
  };

  const pickProfileImage = async () => {
    try {
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (permissionResult.status !== 'granted') {
        toastRef.current?.show({
          type: 'error',
          title: 'Permission required',
          message: 'Allow photo access to choose a profile image.',
        });
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (!result.canceled && result.assets?.[0]?.uri && onProfileImageSelect) {
        await onProfileImageSelect(result.assets[0].uri);
        toastRef.current?.show({
          type: 'success',
          title: 'Profile photo updated',
          message: 'Your profile photo was saved.',
        });
      }
    } catch (error) {
      toastRef.current?.show({
        type: 'error',
        title: 'Profile photo not saved',
        message: error instanceof Error ? error.message : 'Unable to save your profile photo.',
      });
    }
  };

  const handleAvatarPress = onAvatarPress ?? pickProfileImage;

  const initials =
    user?.name
      ?.split(' ')
      .map((p) => p[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'H';

  return (
    <Modal
      {...FULLSCREEN_MODAL_PROPS}
      visible={visible || forceVisible}
      animationType="fade"
      onRequestClose={closeCard}
    >
      <View style={styles.centerContainer}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={closeCard}
          accessibilityRole="button"
          accessibilityLabel="Close profile card"
        >
          <ModalScrim color="rgba(4,8,13,0.5)" />
        </Pressable>
        <View style={[styles.card, { height: cardHeight }]}>

          {/* Left panel */}
          <View style={[styles.leftPanel, { width: leftPanelWidth }]}>
            {/* Identity block scrolls if the name/notes outgrow the card; buttons stay pinned below. */}
            <ScrollView
              style={styles.identityScroll}
              contentContainerStyle={styles.identityContent}
              showsVerticalScrollIndicator={false}
              bounces={false}
            >
            <TouchableOpacity style={styles.avatar} onPress={handleAvatarPress} activeOpacity={0.8}>
              {profileImage ? (
                <Image source={{ uri: profileImage }} style={styles.avatarImage} resizeMode="cover" />
              ) : (
                <Text style={styles.avatarInitials} maxFontSizeMultiplier={TIGHT_FONT_CAP}>{initials}</Text>
              )}
            </TouchableOpacity>

            <Text style={styles.name} maxFontSizeMultiplier={TIGHT_FONT_CAP} numberOfLines={2}>{user?.name || 'Hiker'}</Text>
            <Text
              style={styles.email}
              maxFontSizeMultiplier={TIGHT_FONT_CAP}
              numberOfLines={1}
              ellipsizeMode="middle"
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {user?.email || 'email@example.com'}
            </Text>
            {profile?.sync_conflict && (
              <Text style={{ color: '#F2D99A', fontSize: 9, textAlign: 'center', marginTop: 3, alignSelf: 'stretch' }}>
                Profile changed elsewhere; your offline changes were kept.
              </Text>
            )}
            {profile?.sync_status && (
              <TouchableOpacity
                onPress={() => void retryProfileSync()}
                accessibilityRole="button"
                accessibilityLabel="Retry profile synchronization"
                style={{ alignItems: 'center', marginTop: 4, alignSelf: 'stretch' }}
              >
                <Text style={{ color: profile.sync_status === 'failed' ? '#F2A5A5' : '#D8C28B', fontSize: 10, textAlign: 'center' }}>
                  {profile.sync_status === 'failed' ? 'Profile changes failed to sync · Retry' : 'Profile changes waiting to sync'}
                </Text>
              </TouchableOpacity>
            )}

            <View style={styles.locationRow}>
              <Ionicons name="location-outline" size={11} color="#8A9BB0" />
              <Text style={styles.locationText} maxFontSizeMultiplier={TIGHT_FONT_CAP} numberOfLines={1}>{location}</Text>
            </View>
            </ScrollView>

            {canBecomeOrganizer && (
              <TouchableOpacity
                style={styles.organizerBtn}
                onPress={handleBecomeOrganizer}
                activeOpacity={0.8}
              >
                <Ionicons name="business-outline" size={12} color="#C9A96E" />
                <Text style={styles.organizerBtnText} maxFontSizeMultiplier={TIGHT_FONT_CAP}>Become Organizer</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity style={styles.settingsBtn} onPress={handleSettings}>
              <Ionicons name="settings-outline" size={13} color="rgba(255,255,255,0.7)" />
              <Text style={styles.settingsBtnText} maxFontSizeMultiplier={TIGHT_FONT_CAP}>Settings</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.logoutBtn} onPress={handleLogoutPress}>
              <Ionicons name="log-out-outline" size={13} color="#E07070" />
              <Text style={styles.logoutBtnText} maxFontSizeMultiplier={TIGHT_FONT_CAP}>Logout</Text>
            </TouchableOpacity>
          </View>

          {/* Vertical divider */}
          <View style={styles.dividerV} />

          {/* Right panel */}
          <View style={styles.rightPanel}>

            {/* Header row */}
            <View style={styles.listHeader}>
              <View style={styles.listHeaderLeft}>
                {view !== 'home' && (
                  <TouchableOpacity
                    onPress={() => setView('home')}
                    style={styles.backBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Back to quick access"
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="chevron-back" size={14} color="#C9A96E" />
                  </TouchableOpacity>
                )}
                <Text style={styles.listTitle} maxFontSizeMultiplier={TIGHT_FONT_CAP} numberOfLines={1}>
                  {TITLES[view]}
                </Text>
              </View>
              {view === 'home' ? (
                <View style={styles.headerActions}>
                  <TutorialHelpButton onPress={tutorial.open} />
                </View>
              ) : null}
            </View>

            {view === 'home' && (
              <View style={styles.homeContent}>
                {/* Primary: Schedule + WildTrack */}
                <View style={styles.primaryRow}>
                  {quickActions.map((action) => (
                    <TouchableOpacity
                      key={action.id}
                      style={styles.quickBtn}
                      onPress={() => openScreen(action.id)}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityLabel={`Open ${action.label}`}
                    >
                      <View style={styles.quickIconWrap}>
                        <Ionicons name={action.icon as any} size={22} color="#C9A96E" />
                      </View>
                      <View style={styles.quickTextStack}>
                        <Text
                          style={styles.quickLabelLg}
                          maxFontSizeMultiplier={TIGHT_FONT_CAP}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.8}
                        >
                          {action.label}
                        </Text>
                        <Text style={styles.quickCaptionLg} maxFontSizeMultiplier={TIGHT_FONT_CAP} numberOfLines={2}>
                          {action.caption}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>

                {/* Journal + Showcase: two buttons in one container */}
                <View style={styles.journalCard}>
                  <TouchableOpacity
                    style={styles.journalBtn}
                    onPress={() => openScreen('journal')}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="Open Journal"
                  >
                    <Ionicons name="book-outline" size={20} color="#C9A96E" />
                    <View style={styles.quickTextWrap}>
                      <Text style={styles.journalLabel} maxFontSizeMultiplier={TIGHT_FONT_CAP} numberOfLines={1}>
                        Journal
                      </Text>
                      <Text style={styles.journalCaption} maxFontSizeMultiplier={TIGHT_FONT_CAP} numberOfLines={2}>
                        {journalCaption}
                      </Text>
                    </View>
                  </TouchableOpacity>

                  <View style={styles.journalDivider} />

                  <TouchableOpacity
                    style={styles.journalBtn}
                    onPress={() => setView('showcase')}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="Open Showcase"
                  >
                    <Ionicons name="images-outline" size={20} color="#C9A96E" />
                    <View style={styles.quickTextWrap}>
                      <Text style={styles.journalLabel} maxFontSizeMultiplier={TIGHT_FONT_CAP} numberOfLines={1}>
                        Showcase
                      </Text>
                      <Text style={styles.journalCaption} maxFontSizeMultiplier={TIGHT_FONT_CAP} numberOfLines={2}>
                        Your best memories
                      </Text>
                    </View>
                  </TouchableOpacity>
                </View>

                {/* Secondary: Weather, Location, Emergency (smaller) */}
                <View style={styles.secondaryRow}>
                  <TouchableOpacity
                    style={styles.miniBtn}
                    onPress={() => setView('weather')}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="Open Weather"
                  >
                    <Ionicons name="cloud-outline" size={16} color="rgba(201,169,110,0.8)" />
                    <View style={styles.quickTextWrap}>
                      <Text style={styles.miniLabel} maxFontSizeMultiplier={TIGHT_FONT_CAP} numberOfLines={1}>Weather</Text>
                      <Text style={styles.miniStatus} maxFontSizeMultiplier={TIGHT_FONT_CAP} numberOfLines={1}>{weatherStatus}</Text>
                    </View>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.miniBtn}
                    onPress={() => setView('location')}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="Open Location"
                  >
                    <Ionicons name="location-outline" size={16} color="rgba(201,169,110,0.8)" />
                    <View style={styles.quickTextWrap}>
                      <Text style={styles.miniLabel} maxFontSizeMultiplier={TIGHT_FONT_CAP} numberOfLines={1}>Location</Text>
                      <Text style={styles.miniStatus} maxFontSizeMultiplier={TIGHT_FONT_CAP} numberOfLines={1}>{locationStatus}</Text>
                    </View>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.miniBtn}
                    onPress={() => setView('emergency')}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="Open Emergency Contacts"
                  >
                    <Ionicons name="alert-circle-outline" size={16} color="#E07070" />
                    <View style={styles.quickTextWrap}>
                      <Text style={styles.miniLabel} maxFontSizeMultiplier={TIGHT_FONT_CAP} numberOfLines={1}>Emergency</Text>
                      <Text style={styles.miniStatus} maxFontSizeMultiplier={TIGHT_FONT_CAP} numberOfLines={1}>Contacts</Text>
                    </View>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {view === 'showcase' && (
              <View style={styles.showcasePane}>
                {journalError ? (
                  <Text style={styles.tabPaneBody} maxFontSizeMultiplier={BODY_FONT_CAP}>{journalError}</Text>
                ) : (
                  <JournalShowcase entries={journalEntries} mountains={mountains} isLoading={journalLoading} />
                )}
              </View>
            )}

            {simplePane && (
              <ScrollView
                style={styles.paneScroll}
                contentContainerStyle={styles.tabPaneContent}
                showsVerticalScrollIndicator={false}
              >
                <Ionicons name={simplePane.icon as any} size={28} color="rgba(201,169,110,0.5)" />
                <Text style={styles.tabPaneTitle} maxFontSizeMultiplier={BODY_FONT_CAP}>{simplePane.title}</Text>
                <Text style={styles.tabPaneBody} maxFontSizeMultiplier={BODY_FONT_CAP}>{simplePane.body}</Text>
                <TouchableOpacity
                  style={styles.tabPaneBtn}
                  onPress={() => openScreen(view as 'journal' | 'calendar' | 'wildtrack')}
                >
                  <Text style={styles.tabPaneBtnText} maxFontSizeMultiplier={TIGHT_FONT_CAP}>{simplePane.button}</Text>
                  <Ionicons name="arrow-forward" size={11} color="#C9A96E" />
                </TouchableOpacity>
              </ScrollView>
            )}

{view === 'weather' && (
              <WeatherPane
                weather={weather}
                loading={weatherLoading}
                error={weatherError}
                mountainName={selectedMountain?.name ?? null}
                onRefresh={() => {
                  if (selectedMountain) void loadWeather(selectedMountain);
                }}
                onOpenFull={() => openScreen('weather')}
              />
            )}

            {view === 'location' && (
              <LocationPane
                location={lastLocation}
                loading={locationLoading}
                trackingActive={trackingStatus.isForegroundActive}
                permissionGranted={locationPerms.foreground}
                onRequestPermission={() => void requestPermissions()}
                onOpen={openLocationScreen}
              />
            )}

            <View style={view === 'emergency' ? styles.emergencyTabContainer : styles.hiddenTab}>
              <EmergencyContactsPreview
                key={user?.id ?? 'signed-out'}
                visible={view === 'emergency'}
                onManage={() => {
                  closeCard();
                  router.push('/EmergencyContacts');
                }}
              />
            </View>

          </View>
        </View>

        {/* Inside this Modal on purpose, so the tutorial stacks above the card */}
        {tutorial.element}
        <Toast ref={toastRef} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'transparent',
  },
  card: {
    flexDirection: 'row',
    width: '78%',
    maxWidth: 500,
    height: 280, // overridden at runtime by font scale
    backgroundColor: '#0E1520',
    borderRadius: 16,
    overflow: 'visible',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    position: 'relative',
  },
  leftPanel: {
    width: 160,
    paddingHorizontal: 12,
    paddingTop: 14,
    paddingBottom: 12,
    alignItems: 'stretch',
    backgroundColor: '#111927',
    borderTopLeftRadius: 16,
    borderBottomLeftRadius: 16,
    overflow: 'hidden',
    position: 'relative',
  },
  identityScroll: {
    flex: 1,
    minHeight: 0,
  },
  identityContent: {
    flexGrow: 1,
    alignItems: 'center',
    paddingBottom: 6,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#1E2D42',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'rgba(201,169,110,0.4)',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarInitials: {
    color: '#C9A96E',
    fontSize: 16,
    fontWeight: '700',
  },
  name: {
    alignSelf: 'stretch',
    textAlign: 'center',
    color: '#FFFFFF',
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '700',
    marginBottom: 2,
  },
  email: {
    alignSelf: 'stretch',
    textAlign: 'center',
    color: 'rgba(255,255,255,0.38)',
    fontSize: 10,
    marginBottom: 6,
  },
  locationRow: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    marginBottom: 4,
  },
  locationText: {
    color: '#8A9BB0',
    fontSize: 10,
    flexShrink: 1,
  },
  organizerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'stretch',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: 'rgba(201,169,110,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(201,169,110,0.28)',
    marginBottom: 5,
    justifyContent: 'center',
  },
  organizerBtnText: {
    color: '#C9A96E',
    fontSize: 11,
    fontWeight: '700',
  },
  settingsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'stretch',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    marginBottom: 5,
    justifyContent: 'center',
  },
  settingsBtnText: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 11,
    fontWeight: '600',
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'stretch',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: 'rgba(224,112,112,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(224,112,112,0.2)',
    justifyContent: 'center',
  },
  logoutBtnText: {
    color: '#E07070',
    fontSize: 11,
    fontWeight: '600',
  },
  dividerV: {
    width: 1,
    backgroundColor: 'rgba(255,255,255,0.07)',
  },
  rightPanel: {
    flex: 1,
    paddingTop: 14,
    paddingBottom: 14,
    borderTopRightRadius: 16,
    borderBottomRightRadius: 16,
    overflow: 'visible',
    backgroundColor: '#0E1520',
  },
  emergencyTabContainer: {
    flex: 1,
    minHeight: 0,
  },
  hiddenTab: {
    display: 'none',
  },
  listHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    marginBottom: 8,
  },
  listTitle: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  listHeaderLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  backBtn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(201,169,110,0.1)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  paneScroll: {
    flex: 1,
  },
  homeContent: {
    flex: 1,
    minHeight: 0,
    paddingHorizontal: 14,
    paddingBottom: 2,
    gap: 8,
  },
  // Quick access fills the panel: Schedule/WildTrack get the most height,
  // Journal/Showcase a medium share, Weather/Location/Emergency the least.
  primaryRow: {
    flexGrow: 3,
    flexBasis: 0,
    minHeight: 0,
    flexDirection: 'row',
    gap: 8,
  },
  quickBtn: {
    flex: 1,
    flexDirection: 'column',
    alignItems: 'flex-start',
    justifyContent: 'center',
    overflow: 'hidden',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(201,169,110,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(201,169,110,0.25)',
  },
  quickIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(201,169,110,0.12)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  quickTextWrap: {
    flex: 1,
  },
  quickLabel: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  quickCaption: {
    color: 'rgba(255,255,255,0.4)',
    fontSize: 9,
  },
  quickTextStack: {
    alignSelf: 'stretch',
  },
  quickLabelLg: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  quickCaptionLg: {
    color: 'rgba(255,255,255,0.45)',
    fontSize: 10,
    marginTop: 1,
  },
  journalLabel: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  journalCaption: {
    color: 'rgba(255,255,255,0.4)',
    fontSize: 9.5,
  },
  journalCard: {
    flexGrow: 2,
    flexBasis: 0,
    minHeight: 0,
    flexDirection: 'row',
    alignItems: 'stretch',
    borderRadius: 12,
    backgroundColor: 'rgba(201,169,110,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(201,169,110,0.25)',
    overflow: 'hidden',
  },
  journalBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  journalDivider: {
    width: 1,
    backgroundColor: 'rgba(201,169,110,0.25)',
  },
  showcasePane: {
    flex: 1,
    paddingHorizontal: 14,
    paddingBottom: 12,
  },
  tabPaneContent: {
    flexGrow: 1,
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 12,
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 1,
  },
  tabPaneTitle: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  tabPaneBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: 'rgba(201,169,110,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(201,169,110,0.25)',
    alignSelf: 'stretch',
    justifyContent: 'center',
    marginTop: 4,
  },
  tabPaneBtnText: {
    color: '#C9A96E',
    fontSize: 10,
    fontWeight: '600',
  },
  secondaryRow: {
    flexGrow: 1.3,
    flexBasis: 0,
    minHeight: 0,
    flexDirection: 'row',
    gap: 6,
  },
  miniBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  miniLabel: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 10,
    fontWeight: '600',
  },
  miniStatus: {
    color: 'rgba(255,255,255,0.4)',
    fontSize: 9,
  },
  tabPaneBody: {
    color: 'rgba(255,255,255,0.38)',
    fontSize: 10,
    lineHeight: 14,
    flexShrink: 1,
  },
});

const paneStyles = StyleSheet.create({
  content: { flex: 1, minHeight: 0, paddingHorizontal: 14, paddingBottom: 12 },
  body: { flex: 1, minHeight: 0, justifyContent: 'center', gap: 12 },

  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  topMain: { flex: 1, minWidth: 0 },
  bigValue: { color: '#FFFFFF', fontSize: 34, lineHeight: 38, fontWeight: '700', letterSpacing: -1 },
  bigUnit: { color: PANE_GOLD, fontSize: 16, fontWeight: '600', letterSpacing: 0 },
  subtle: { color: '#8A9BB0', fontSize: 11.5 },
  coords: { color: '#FFFFFF', fontSize: 17, fontWeight: '700', marginTop: 2, fontVariant: ['tabular-nums'] },

  statsRow: {
    flexDirection: 'row',
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  stat: { flex: 1, minWidth: 0, alignItems: 'center', paddingHorizontal: 4 },
  statDivider: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: 'rgba(255,255,255,0.12)' },
  statValue: { color: '#FFFFFF', fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  statUnit: { color: 'rgba(255,255,255,0.45)', fontSize: 10.5, fontWeight: '600' },
  statLabel: { color: '#8A9BB0', fontSize: 10, marginTop: 2 },

  note: { color: 'rgba(255,255,255,0.6)', fontSize: 11, lineHeight: 15 },
  noteStrong: { color: PANE_GOLD, fontWeight: '700' },

  status: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dotWrap: { width: 8, height: 8, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dotRing: { position: 'absolute', width: 8, height: 8, borderRadius: 4, backgroundColor: PANE_GREEN },
  statusText: { color: 'rgba(255,255,255,0.6)', fontSize: 11.5, fontWeight: '600' },

  state: { alignItems: 'center', justifyContent: 'center', gap: 4 },
  stateIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(201,169,110,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(201,169,110,0.28)',
  },
  stateTitle: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  stateBody: { color: 'rgba(255,255,255,0.55)', fontSize: 11, lineHeight: 15, textAlign: 'center', maxWidth: 250 },

  footer: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 10 },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  mainBtn: {
    flex: 1,
    height: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(201,169,110,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(201,169,110,0.3)',
  },
  mainBtnText: { color: PANE_GOLD, fontSize: 12, fontWeight: '700' },
  primaryBtn: {
    marginTop: 4,
    height: 32,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PANE_GOLD,
  },
  primaryBtnText: { color: '#0E1520', fontSize: 12, fontWeight: '800' },
});