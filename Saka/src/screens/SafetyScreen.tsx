// SafetyScreen.tsx - Hiking Safety Feature UI
// Provides intuitive controls for location tracking and emergency SOS

import React, { useMemo, useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
  StyleSheet,
  Dimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import locationService from '../services/locationService';
import weatherService, { WeatherCondition } from '../services/weatherService';
import {
  createSosAlert,
  flushPendingSosAlert,
  getPendingSosAlert,
  savePendingSosAlert,
  subscribeToSosAlertSent,
} from '../services/sosService';
import { type AppThemeColors, useThemeStore } from '../theme/appTheme';

// Get screen dimensions for responsive design
const screenWidth = Dimensions.get('window').width;
const screenHeight = Dimensions.get('window').height;

interface LocationData {
  latitude: number;
  longitude: number;
  accuracy: number;
  altitude: number;
  heading: number;
  speed: number;
  timestamp: string;
}

interface TrackingStatus {
  foregroundActive: boolean;
  backgroundActive: boolean;
  queuedUploads: number;
  isOnline: boolean;
}

export default function SafetyScreen() {
  const colors = useThemeStore((state) => state.colors);
  const styles = useMemo(() => createStyles(colors), [colors]);
  // State management for tracking and location display
  const [isTracking, setIsTracking] = useState(false);
  const [lastLocation, setLastLocation] = useState<LocationData | null>(null);
  const [trackingStatus, setTrackingStatus] = useState<TrackingStatus>({
    foregroundActive: false,
    backgroundActive: false,
    queuedUploads: 0,
    isOnline: true,
  });
  const [isLoading, setIsLoading] = useState(false);
  const [permissionStatus, setPermissionStatus] = useState({
    foreground: false,
    background: false,
  });
  const [sosLoading, setSosLoading] = useState(false);
  const [weather, setWeather] = useState<WeatherCondition | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [weatherAdvice, setWeatherAdvice] = useState<string>('Weather data unavailable');

  // Initialize on component mount
  useEffect(() => {
    initializeTracking();
  }, []);

  useEffect(() => {
    if (lastLocation) {
      loadWeather(lastLocation);
    }
  }, [lastLocation]);

  useEffect(() => subscribeToSosAlertSent((alert) => {
    if (sosLoading) return;
    Alert.alert(
      'Queued SOS sent',
      `Your saved SOS location (${alert.latitude.toFixed(5)}, ${alert.longitude.toFixed(5)}) was sent to the SAKA system.`
    );
  }), [sosLoading]);

  const loadWeather = async (location: LocationData) => {
    try {
      setWeatherLoading(true);
      setWeatherError(null);

      const currentWeather = await weatherService.getCurrentWeather(
        location.latitude,
        location.longitude
      );

      setWeather(currentWeather);
      setWeatherAdvice(weatherService.getWeatherSafetyAdvice(currentWeather));
    } catch (error: any) {
      console.error('Weather fetch failed:', error);
      setWeather(null);
      setWeatherAdvice('Unable to retrieve weather information.');
      setWeatherError(error?.message || 'Weather service error');
    } finally {
      setWeatherLoading(false);
    }
  };

  /**
   * Initialize location tracking and check permissions
   */
  const initializeTracking = async () => {
    try {
      setIsLoading(true);
      await locationService.initializeTrackingState();
      const permissions = await locationService.checkPermissions();
      setPermissionStatus(permissions);

      // Load last known location
      const lastLoc = await locationService.getLastLocation();
      if (lastLoc) {
        setLastLocation(lastLoc);
      }

      // Get current tracking status
      const status = locationService.getTrackingStatus();
      setTrackingStatus(status);
      setIsTracking(status.foregroundActive || status.backgroundActive);
    } catch (error) {
      console.error('Error initializing tracking:', error);
      Alert.alert('Error', 'Failed to initialize location tracking');
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Handle START TRACKING button
   * Requests permissions and initiates foreground + background tracking
   */
  const handleStartTracking = async () => {
    try {
      setIsLoading(true);

      // Request foreground permission
      const foregroundPermission = await locationService.requestForegroundPermission();
      if (!foregroundPermission) {
        Alert.alert(
          'Permission Required',
          'Location access is required for hiking safety features.'
        );
        return;
      }

      // Start foreground tracking with real-time updates
      const foregroundSuccess = await locationService.startForegroundTracking(
        (location) => {
          setLastLocation(location);
          updateTrackingStatus();
        }
      );

      if (!foregroundSuccess) {
        Alert.alert('Error', 'Failed to start foreground tracking');
        return;
      }

      // Try to start background tracking (may be denied)
      const backgroundSuccess = await locationService.startBackgroundTracking();
      if (backgroundSuccess) {
        Alert.alert('Success', 'Location tracking started (foreground + background)');
      } else {
        Alert.alert('Partial Success', 'Foreground tracking enabled. Background tracking unavailable.');
      }

      setIsTracking(true);
      updateTrackingStatus();
    } catch (error) {
      console.error('Error starting tracking:', error);
      Alert.alert('Error', 'Failed to start tracking');
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Handle STOP TRACKING button
   * Stops both foreground and background tracking
   */
  const handleStopTracking = async () => {
    try {
      setIsLoading(true);

      // Confirm stop tracking
      Alert.alert(
        'Stop Tracking?',
        'Are you sure? You will no longer receive emergency assistance if lost.',
        [
          {
            text: 'Cancel',
            onPress: () => setIsLoading(false),
            style: 'cancel',
          },
          {
            text: 'Stop',
            onPress: async () => {
              await locationService.stopForegroundTracking();
              await locationService.stopBackgroundTracking();
              setIsTracking(false);
              updateTrackingStatus();
              Alert.alert('Tracking Stopped', 'Location tracking has been disabled.');
              setIsLoading(false);
            },
            style: 'destructive',
          },
        ]
      );
    } catch (error) {
      console.error('Error stopping tracking:', error);
      Alert.alert('Error', 'Failed to stop tracking');
      setIsLoading(false);
    }
  };

  /**
   * Handle SOS EMERGENCY BUTTON
   * Immediately gets current location and uploads to Supabase
   */
  const handleSOS = async () => {
    try {
      setSosLoading(true);

      Alert.alert(
        '🚨 SOS Emergency Alert',
        'Your current location will be uploaded to the SAKA system.',
        [
          {
            text: 'Cancel',
            onPress: () => setSosLoading(false),
            style: 'cancel',
          },
          {
            text: 'Send SOS',
            onPress: async () => {
              await executeSOS();
              setSosLoading(false);
            },
            style: 'destructive',
          },
        ]
      );
    } catch (error) {
      console.error('Error in SOS handler:', error);
      setSosLoading(false);
    }
  };

  /**
   * Capture the current location, queue the alert, and attempt delivery.
   */
  const executeSOS = async () => {
    try {
      const pendingAlert = await getPendingSosAlert();
      if (pendingAlert) {
        Alert.alert(
          'SOS already queued',
          'A previous SOS is saved on this device and will be retried automatically when the system is reachable.'
        );
        return;
      }

      // Get the most accurate location possible
      const currentLocation = await locationService.getCurrentLocation();

      if (!currentLocation) {
        Alert.alert('Error', 'Could not get GPS location. Try again.');
        return;
      }

      // Create SOS record with priority flag
      const sosData = {
        latitude: currentLocation.coords.latitude,
        longitude: currentLocation.coords.longitude,
        accuracy: currentLocation.coords.accuracy ?? 0,
        altitude: currentLocation.coords.altitude ?? undefined,
        heading: currentLocation.coords.heading ?? undefined,
        speed: currentLocation.coords.speed ?? undefined,
        timestamp: new Date().toISOString(),
        is_sos: true, // Mark as SOS in database
      };

      // Preserve the location and queue the alert before attempting delivery.
      await locationService.saveLocationLocally(sosData);
      setLastLocation(sosData);

      const alertToSend = await createSosAlert(sosData);
      await savePendingSosAlert(alertToSend);

      let sentAlert;
      try {
        sentAlert = await flushPendingSosAlert();
      } catch (error) {
        console.warn('SOS delivery failed; alert remains queued:', error);
      }

      if (!sentAlert) {
        Alert.alert(
          'SOS queued for delivery',
          'Your location is saved on this device. SAKA will retry automatically when it can connect to the system. If you close the app, it will retry the next time you open it.'
        );
        updateTrackingStatus();
        return;
      }

      // Show success and coordinates
      Alert.alert(
        '✓ SOS Alert Sent',
        `Location: ${sosData.latitude.toFixed(5)}, ${sosData.longitude.toFixed(5)}\n\nYour SOS location was sent to the SAKA system.`
      );

      updateTrackingStatus();
    } catch (error) {
      console.error('Error executing SOS:', error);
      const detail = error instanceof Error ? error.message : String(error);
      Alert.alert(
        'SOS not queued',
        `SAKA could not save or send the emergency alert. Please retry. ${detail}`
      );
    }
  };

  /**
   * Handle VIEW LOCATION button
   * Shows last known location details
   */
  const handleViewLocation = async () => {
    try {
      const location = await locationService.getLastLocation();

      if (!location) {
        Alert.alert('No Location', 'No location data recorded yet.');
        return;
      }

      const accuracy = location.accuracy
        ? `±${location.accuracy.toFixed(1)}m`
        : 'Unknown';
      const altitude = location.altitude
        ? `${location.altitude.toFixed(1)}m`
        : 'Unknown';
      const timestamp = new Date(location.timestamp).toLocaleString();

      Alert.alert(
        '📍 Last Known Location',
        `Latitude: ${location.latitude.toFixed(5)}\nLongitude: ${location.longitude.toFixed(5)}\nAccuracy: ${accuracy}\nAltitude: ${altitude}\nTime: ${timestamp}`,
        [{ text: 'OK' }]
      );
    } catch (error) {
      console.error('Error viewing location:', error);
      Alert.alert('Error', 'Failed to retrieve location');
    }
  };

  /**
   * Retry uploading queued locations
   * Called when reconnecting to network
   */
  const handleRetryUploads = async () => {
    try {
      setIsLoading(true);
      const result = await locationService.retryQueuedUploads();
      updateTrackingStatus();
      if (result.error) {
        Alert.alert(
          'Sync incomplete',
          `${result.uploaded} location${result.uploaded === 1 ? '' : 's'} synced; ${result.remaining} still pending. Check your connection and try again.`,
        );
      } else if (result.uploaded === 0) {
        Alert.alert('Nothing to sync', 'There are no pending locations to upload.');
      } else {
        Alert.alert(
          'Sync complete',
          `${result.uploaded} location${result.uploaded === 1 ? '' : 's'} synced successfully.`,
        );
      }
    } catch (error) {
      console.error('Error retrying uploads:', error);
      Alert.alert('Error', 'Failed to upload queued locations');
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Update tracking status display
   */
  const updateTrackingStatus = () => {
    const status = locationService.getTrackingStatus();
    setTrackingStatus(status);
  };

  // Format location for display
  const formatLocation = (location: LocationData | null) => {
    if (!location) return 'No data';

    return `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`;
  };

  if (isLoading && !lastLocation) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color={colors.danger} />
        <Text style={styles.loadingText}>Initializing Safety Feature...</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Ionicons name="shield-checkmark" size={40} color={colors.danger} />
        <Text style={styles.title}>Hiking Safety</Text>
        <Text style={styles.subtitle}>Emergency Location Tracking</Text>
      </View>

      {/* Status Cards */}
      <View style={styles.statusSection}>
        {/* Tracking Status Card */}
        <View
          style={[
            styles.statusCard,
            { borderLeftColor: isTracking ? colors.success : colors.textFaint },
          ]}
        >
          <View style={styles.statusRow}>
            <Text style={styles.statusLabel}>Tracking Status</Text>
            <View
              style={[
                styles.statusBadge,
                { backgroundColor: isTracking ? colors.success : colors.textFaint },
              ]}
            >
              <Text style={styles.statusBadgeText}>
                {isTracking ? 'ACTIVE' : 'INACTIVE'}
              </Text>
            </View>
          </View>
          {trackingStatus.foregroundActive && (
            <Text style={styles.statusDetail}>
              📱 Foreground tracking active
            </Text>
          )}
          {trackingStatus.backgroundActive && (
            <Text style={styles.statusDetail}>
              🔄 Background tracking active
            </Text>
          )}
          {!isTracking && (
            <Text style={styles.statusDetail}>Not currently tracking</Text>
          )}
        </View>

        {/* Network Status Card */}
        <View
          style={[
            styles.statusCard,
            { borderLeftColor: trackingStatus.isOnline ? colors.success : colors.accent },
          ]}
        >
          <View style={styles.statusRow}>
            <Text style={styles.statusLabel}>Network Status</Text>
            <View
              style={[
                styles.statusBadge,
                {
                  backgroundColor: trackingStatus.isOnline ? colors.success : colors.accent,
                },
              ]}
            >
              <Text style={styles.statusBadgeText}>
                {trackingStatus.isOnline ? 'ONLINE' : 'OFFLINE'}
              </Text>
            </View>
          </View>
          {trackingStatus.queuedUploads > 0 && (
            <Text style={styles.statusDetail}>
              📤 {trackingStatus.queuedUploads} location(s) queued for upload
            </Text>
          )}
          {trackingStatus.isOnline && trackingStatus.queuedUploads === 0 && (
            <Text style={styles.statusDetail}>All locations uploaded</Text>
          )}
        </View>

        {/* Last Location Card */}
        <View style={styles.statusCard}>
          <Text style={styles.statusLabel}>Last Known Location</Text>
          <Text style={styles.locationText}>{formatLocation(lastLocation)}</Text>
          {lastLocation && (
            <Text style={styles.statusDetail}>
              Accuracy: ±{lastLocation.accuracy?.toFixed(1) || '?'}m
            </Text>
          )}
        </View>

        {/* Weather Safety Card */}
        <View style={styles.statusCard}>
          <Text style={styles.statusLabel}>Weather Safety</Text>
          {weatherLoading ? (
            <View style={styles.weatherLoadingRow}>
              <ActivityIndicator size="small" color={colors.accent} />
              <Text style={styles.statusDetail}>Loading weather data...</Text>
            </View>
          ) : weather ? (
            <>
              <Text style={styles.weatherText}>
                {weather.description}, {weather.temperature.toFixed(1)}°C
              </Text>
              <Text style={styles.statusDetail}>
                Feels like {weather.feelsLike.toFixed(1)}°C · Humidity {weather.humidity}% · Wind {weather.windSpeed.toFixed(1)} m/s
              </Text>
              {weather.precipitationMm > 0 && (
                <Text style={styles.statusDetail}>
                  Precipitation {weather.precipitationMm.toFixed(1)} mm
                </Text>
              )}
              <Text style={styles.weatherAdvice}>{weatherAdvice}</Text>
            </>
          ) : (
            <Text style={[styles.statusDetail, styles.weatherErrorText]}>
              {weatherError || 'Weather unavailable. Add a weather API key and restart the app.'}
            </Text>
          )}
        </View>
      </View>

      {/* Action Buttons */}
      <View style={styles.buttonSection}>
        {/* Start/Stop Tracking */}
        <TouchableOpacity
          style={[
            styles.button,
            styles.trackingButton,
            {
              backgroundColor: isTracking ? colors.danger : colors.success,
              opacity: isLoading ? 0.7 : 1,
            },
          ]}
          onPress={isTracking ? handleStopTracking : handleStartTracking}
          disabled={isLoading}
        >
          <Ionicons
            name={isTracking ? 'stop-circle' : 'play-circle'}
            size={24}
            color={colors.background}
          />
          <Text style={styles.buttonText}>
            {isTracking ? 'STOP TRACKING' : 'START TRACKING'}
          </Text>
        </TouchableOpacity>

        {/* View Location */}
        <TouchableOpacity
          style={[styles.button, styles.infoButton, { opacity: isLoading ? 0.7 : 1 }]}
          onPress={handleViewLocation}
          disabled={isLoading}
        >
          <Ionicons name="location" size={24} color={colors.accent} />
          <Text style={styles.buttonTextSecondary}>VIEW LOCATION</Text>
        </TouchableOpacity>

        {/* Retry Uploads (if needed) */}
        {trackingStatus.queuedUploads > 0 && (
          <TouchableOpacity
            style={[
              styles.button,
              styles.warningButton,
              { opacity: isLoading ? 0.7 : 1 },
            ]}
            onPress={handleRetryUploads}
            disabled={isLoading}
          >
            <Ionicons name="cloud-upload" size={24} color={colors.accent} />
            <Text style={styles.buttonTextWarning}>
              RETRY UPLOADS ({trackingStatus.queuedUploads})
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* SOS Emergency Button - Most Prominent */}
      <View style={styles.sosSection}>
        <Text style={styles.sosWarning}>🚨 EMERGENCY SOS BUTTON 🚨</Text>
        <TouchableOpacity
          style={[styles.sosButton, { opacity: sosLoading ? 0.7 : 1 }]}
          onPress={handleSOS}
          disabled={sosLoading}
        >
          {sosLoading ? (
            <ActivityIndicator size="large" color={colors.background} />
          ) : (
            <>
              <Ionicons name="alert-circle" size={64} color={colors.background} />
              <Text style={styles.sosButtonText}>SOS</Text>
              <Text style={styles.sosButtonSubtext}>Press for emergency</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {/* Information Section */}
      <View style={styles.infoSection}>
        <Text style={styles.infoTitle}>How It Works</Text>
        <Text style={styles.infoText}>
          • <Text style={styles.infoBold}>Start Tracking</Text>: Enables continuous location monitoring with background support
        </Text>
        <Text style={styles.infoText}>
          • <Text style={styles.infoBold}>Local Storage</Text>: All locations saved offline automatically
        </Text>
        <Text style={styles.infoText}>
          • <Text style={styles.infoBold}>Auto Upload</Text>: Locations sent to backend when online
        </Text>
        <Text style={styles.infoText}>
          • <Text style={styles.infoBold}>SOS Button</Text>: Immediately sends emergency location with high accuracy
        </Text>
        <Text style={styles.infoText}>
          • <Text style={styles.infoBold}>Retry Offline</Text>: All queued uploads sent when reconnected
        </Text>
      </View>
    </ScrollView>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background },
    loadingText: { marginTop: 10, fontSize: 16, color: colors.textMuted },
    header: { alignItems: 'center', paddingVertical: 24, paddingHorizontal: 16, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
    title: { fontSize: 28, fontWeight: 'bold', color: colors.text, marginTop: 8 },
    subtitle: { fontSize: 14, color: colors.textMuted, marginTop: 4 },
    statusSection: { padding: 16, gap: 12 },
    statusCard: { backgroundColor: colors.surface, borderRadius: 12, padding: 16, borderLeftWidth: 4, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 3, elevation: 2 },
    statusRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
    statusLabel: { fontSize: 14, fontWeight: '600', color: colors.textMuted },
    statusBadge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20 },
    statusBadgeText: { fontSize: 12, fontWeight: 'bold', color: colors.background },
    statusDetail: { fontSize: 12, color: colors.textSecondary, marginTop: 4 },
    weatherLoadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
    weatherText: { fontSize: 16, fontWeight: '700', color: colors.text, marginTop: 8 },
    weatherAdvice: { fontSize: 13, color: colors.textSecondary, marginTop: 8, lineHeight: 18 },
    weatherErrorText: { color: colors.danger },
    locationText: { fontSize: 16, fontWeight: '600', color: colors.text, marginTop: 8 },
    buttonSection: { paddingHorizontal: 16, paddingBottom: 12, gap: 10 },
    button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 16, borderRadius: 12, gap: 10 },
    trackingButton: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 4, elevation: 4 },
    infoButton: { backgroundColor: colors.surfaceSubtle },
    warningButton: { backgroundColor: colors.accentSubtle },
    buttonText: { fontSize: 16, fontWeight: 'bold', color: colors.background },
    buttonTextSecondary: { fontSize: 16, fontWeight: 'bold', color: colors.accent },
    buttonTextWarning: { fontSize: 16, fontWeight: 'bold', color: colors.accent },
    sosSection: { paddingVertical: 24, paddingHorizontal: 16, alignItems: 'center', backgroundColor: colors.surface, marginVertical: 12 },
    sosWarning: { fontSize: 14, fontWeight: 'bold', color: colors.danger, marginBottom: 16, letterSpacing: 1 },
    sosButton: { width: 140, height: 140, borderRadius: 70, backgroundColor: colors.danger, justifyContent: 'center', alignItems: 'center', shadowColor: colors.danger, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.4, shadowRadius: 8, elevation: 8 },
    sosButtonText: { fontSize: 36, fontWeight: 'bold', color: colors.background, marginTop: 4 },
    sosButtonSubtext: { fontSize: 10, color: colors.background, marginTop: 2 },
    infoSection: { paddingHorizontal: 16, paddingVertical: 16, backgroundColor: colors.surface, marginBottom: 24, borderRadius: 12 },
    infoTitle: { fontSize: 16, fontWeight: 'bold', color: colors.text, marginBottom: 12 },
    infoText: { fontSize: 13, color: colors.textSecondary, marginBottom: 8, lineHeight: 18 },
    infoBold: { fontWeight: '600', color: colors.text },
  });
}
