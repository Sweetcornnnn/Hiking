import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Animated,
  Easing,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useWildTrackStore } from '../store/wildtrackStore';
import { getMountainById } from '../data/mountains';
import weatherService, { WeatherCondition } from '../services/weatherService';
import OfflineActionModal from '../components/OfflineActionModal';
import { isConnectionError } from '../services/offlineStatusService';
import { type AppThemeColors, useThemeStore } from '../theme/appTheme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

function useWeatherTheme() {
  const colors = useThemeStore((state) => state.colors);
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}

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

/** Concentric, slightly rotated ellipses, like contour lines on a trail map. */
function Contours() {
  const { colors } = useWeatherTheme();
  const rings = [90, 140, 190, 240, 290, 340];
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {rings.map((w, i) => {
        const h = Math.round(w * 0.74);
        return (
          <View
            key={w}
            style={{
              position: 'absolute',
              right: -w * 0.25,
              top: -h * 0.2,
              width: w,
              height: h,
              borderRadius: h,
              borderWidth: 1,
              borderColor: colors.accent,
              opacity: Math.max(0.15, 0.55 - i * 0.08),
              transform: [{ rotate: '-14deg' }],
            }}
          />
        );
      })}
    </View>
  );
}

/** Pulsing placeholder shown while the first load is in flight. */
function Skeleton({ style }: { style: object }) {
  const { styles } = useWeatherTheme();
  const opacity = useRef(new Animated.Value(0.45)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.9, duration: 800, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.45, duration: 800, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return <Animated.View style={[styles.skeleton, style, { opacity }]} />;
}

function Tile({
  icon,
  label,
  value,
  unit,
  index,
}: {
  icon: IconName;
  label: string;
  value?: string;
  unit?: string;
  index: number;
}) {
  const { colors, styles } = useWeatherTheme();
  const isLeft = index % 2 === 0;
  const isTop = index < 2;
  return (
    <View style={[styles.tile, isLeft ? styles.tileLeft : styles.tileRight, isTop && styles.tileTop]}>
      <View style={styles.tileHead}>
        <Ionicons name={icon} size={11} color={colors.accent} />
        <Text style={styles.tileLabel} numberOfLines={1}>
          {label}
        </Text>
      </View>
      {value === undefined ? (
        <Skeleton style={styles.tileValueSkeleton} />
      ) : (
        <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
          {value}
          {unit ? <Text style={styles.tileUnit}>{unit}</Text> : null}
        </Text>
      )}
    </View>
  );
}

export default function WeatherScreen() {
  const router = useRouter();
  const { height: windowHeight } = useWindowDimensions();
  const { colors, styles } = useWeatherTheme();
  const { selectedMountainId } = useWildTrackStore();
  const selectedMountain =
    getMountainById(selectedMountainId) || getMountainById('219d0ca0-dba5-41cd-b6cd-414c5d7e98e6');
  const [weather, setWeather] = useState<WeatherCondition | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offlineModalVisible, setOfflineModalVisible] = useState(false);
  const [showingStaleWeather, setShowingStaleWeather] = useState(false);

  useEffect(() => {
    loadWeather();
  }, [selectedMountainId]);

  const loadWeather = async () => {
    try {
      setLoading(true);
      setError(null);

      if (!selectedMountain) {
        setOfflineModalVisible(false);
        setError('No mountain selected for weather lookup. Please choose a mountain in WildTrack.');
        setWeather(null);
        return;
      }

      const currentWeather = await weatherService.getCurrentWeather(
        selectedMountain.latitude,
        selectedMountain.longitude
      );
      setWeather(currentWeather);
      setOfflineModalVisible(false);
      setShowingStaleWeather(false);
    } catch (error: any) {
      console.error('Weather screen load failed:', error);
      if (isConnectionError(error)) {
        setOfflineModalVisible(true);
        setError(null);
        setShowingStaleWeather(weather !== null);
      } else {
        setOfflineModalVisible(false);
        setError(error?.message || 'Unable to fetch weather data.');
      }
    } finally {
      setLoading(false);
    }
  };

  const firstLoad = loading && !weather;
  const failed = !weather && !loading && !!error;

  return (
    <View style={styles.page}>
      <View style={[styles.card, { maxHeight: windowHeight - 32 }]}>
        {/* ── Hero ── */}
        <View style={styles.hero}>
          <Contours />

          <View style={styles.placeRow}>
            <Ionicons name="location-outline" size={12} color={colors.textMuted} />
            <Text style={styles.placeText} numberOfLines={1}>
              {selectedMountain?.name ?? 'Select a mountain'}
            </Text>
          </View>

          {firstLoad ? (
            <View style={styles.heroBody}>
              <Skeleton style={styles.heroIconSkeleton} />
              <Skeleton style={styles.heroTempSkeleton} />
              <Skeleton style={styles.heroDescSkeleton} />
            </View>
          ) : weather ? (
            <View style={styles.heroBody}>
              <View style={styles.heroIcon}>
                <Ionicons name={weatherIconFor(weather.description)} size={34} color={colors.accent} />
              </View>
              <Text style={styles.heroTemp} accessibilityLabel={`${Math.round(weather.temperature)} degrees Celsius`}>
                {Math.round(weather.temperature)}
                <Text style={styles.heroTempUnit}>°C</Text>
              </Text>
              <Text style={styles.heroDesc} numberOfLines={2}>
                {sentenceCase(weather.description)}
              </Text>
              {showingStaleWeather ? (
                <View style={styles.staleChip}>
                  <Ionicons name="time-outline" size={12} color={colors.accent} />
                  <Text style={styles.staleText}>Last weather loaded in this session</Text>
                </View>
              ) : null}
            </View>
          ) : failed ? (
            <View style={styles.heroBody}>
              <View style={[styles.heroIcon, styles.heroIconError]}>
                <Ionicons name="cloud-offline-outline" size={30} color={colors.danger} />
              </View>
              <Text style={styles.errorTitle}>Weather unavailable</Text>
              <Text style={styles.errorText}>{error}</Text>
              <TouchableOpacity style={styles.retryBtn} onPress={loadWeather} activeOpacity={0.85} accessibilityRole="button">
                <Text style={styles.retryText}>Try again</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.heroBody} />
          )}
        </View>

        {/* ── Details ── */}
        <View style={styles.details}>
          <View style={styles.header}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.title}>Conditions</Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                Right now on the mountain
              </Text>
            </View>
            <TouchableOpacity
              style={styles.refreshBtn}
              onPress={loadWeather}
              disabled={loading}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Refresh weather"
            >
              {loading ? (
                <ActivityIndicator size="small" color={colors.accent} />
              ) : (
                <Ionicons name="refresh" size={14} color={colors.textSecondary} />
              )}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => router.back()}
              style={styles.closeBtn}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Close weather"
            >
              <Ionicons name="close" size={15} color={colors.text} />
            </TouchableOpacity>
          </View>

          <View style={styles.detailsContent}>
            <View style={styles.grid}>
              <Tile
                icon="thermometer-outline"
                label="Feels like"
                index={0}
                value={weather ? `${Math.round(weather.feelsLike)}` : failed ? '—' : undefined}
                unit={weather ? '°C' : undefined}
              />
              <Tile
                icon="water-outline"
                label="Humidity"
                index={1}
                value={weather ? `${weather.humidity}` : failed ? '—' : undefined}
                unit={weather ? '%' : undefined}
              />
              <Tile
                icon="speedometer-outline"
                label="Wind"
                index={2}
                value={weather ? weather.windSpeed.toFixed(1) : failed ? '—' : undefined}
                unit={weather ? ' m/s' : undefined}
              />
              <Tile
                icon="rainy-outline"
                label="Rain"
                index={3}
                value={weather ? weather.precipitationMm.toFixed(1) : failed ? '—' : undefined}
                unit={weather ? ' mm' : undefined}
              />
            </View>

            <Text style={styles.adviceText} numberOfLines={3}>
              <Text style={styles.adviceLabel}>Trail advice  </Text>
              {weather
                ? weatherService.getWeatherSafetyAdvice(weather)
                : 'Weather advice will appear once data is loaded.'}
            </Text>
          </View>

          <OfflineActionModal
            visible={offlineModalVisible}
            message="We couldn’t load the latest mountain weather. Check your connection and try again."
            retrying={loading}
            onRetry={() => void loadWeather()}
            onDismiss={() => {
              setOfflineModalVisible(false);
              if (!weather) setError('Weather needs an internet connection to load.');
            }}
          />
        </View>
      </View>
    </View>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    page: { flex: 1, backgroundColor: colors.background, padding: 16, justifyContent: 'center', alignItems: 'center' },
    card: { width: '94%', maxWidth: 960, minHeight: 240, flexDirection: 'row', backgroundColor: colors.surface, borderRadius: 20, borderWidth: 1, borderColor: colors.border, borderTopColor: colors.accentBorder, overflow: 'hidden' },
    hero: { flex: 0.9, padding: 16, backgroundColor: colors.surfaceAlt, borderRightWidth: 1, borderRightColor: colors.border, overflow: 'hidden' },
    placeRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    placeText: { flexShrink: 1, color: colors.textMuted, fontSize: 12, fontWeight: '600' },
    heroBody: { flex: 1, justifyContent: 'center', gap: 4, paddingTop: 6 },
    heroIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
    heroIconError: {},
    heroTemp: { color: colors.text, fontSize: 52, lineHeight: 56, fontWeight: '700', letterSpacing: -2 },
    heroTempUnit: { color: colors.accent, fontSize: 24, fontWeight: '700', letterSpacing: 0 },
    heroDesc: { color: colors.textSecondary, fontSize: 14, fontWeight: '500' },
    staleChip: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, paddingVertical: 5, paddingHorizontal: 10, borderRadius: 12, backgroundColor: colors.accentSubtle, borderWidth: 1, borderColor: colors.accentBorder },
    staleText: { color: colors.accent, fontSize: 11, fontWeight: '600' },
    errorTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
    errorText: { color: colors.textSecondary, fontSize: 12.5, lineHeight: 18 },
    retryBtn: { alignSelf: 'flex-start', marginTop: 6, height: 36, paddingHorizontal: 16, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent },
    retryText: { color: colors.background, fontSize: 12.5, fontWeight: '800' },
    details: { flex: 1.1, minWidth: 0, backgroundColor: colors.background },
    header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 8 },
    title: { color: colors.text, fontSize: 14, fontWeight: '700' },
    subtitle: { color: colors.textMuted, fontSize: 11.5, marginTop: 1 },
    refreshBtn: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceSubtle, borderWidth: 1, borderColor: colors.borderSubtle },
    closeBtn: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceSubtle, borderWidth: 1, borderColor: colors.borderSubtle },
    detailsContent: { flex: 1, minHeight: 0, paddingHorizontal: 14, paddingBottom: 14, justifyContent: 'center', gap: 12 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
    tile: { width: '50%', paddingVertical: 10 },
    tileLeft: { paddingRight: 10, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: colors.border },
    tileRight: { paddingLeft: 14 },
    tileTop: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    tileHead: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 3 },
    tileLabel: { flexShrink: 1, color: colors.textMuted, fontSize: 10.5 },
    tileValue: { color: colors.text, fontSize: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
    tileUnit: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
    tileValueSkeleton: { width: 44, height: 20, borderRadius: 6 },
    adviceLabel: { color: colors.accent, fontWeight: '700' },
    adviceText: { color: colors.textSecondary, fontSize: 11.5, lineHeight: 16 },
    skeleton: { backgroundColor: colors.surfaceAlt },
    heroIconSkeleton: { width: 40, height: 40, borderRadius: 20, marginBottom: 6 },
    heroTempSkeleton: { width: 110, height: 44, borderRadius: 10 },
    heroDescSkeleton: { width: 150, height: 16, borderRadius: 6, marginTop: 4 },
  });
}