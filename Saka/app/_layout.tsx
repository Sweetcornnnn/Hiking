import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  SafeAreaProvider,
  initialWindowMetrics,
} from 'react-native-safe-area-context';
import { AppState, Appearance, Platform } from 'react-native';
import { useEffect } from 'react';
import { useHikeSafetyStore } from '../src/store/hikeSafetyStore';
import HomeCheckPrompt from '../src/components/safety/HomeCheckPrompt';
import EventRsvpPermitHost from '../src/components/EventRsvpPermitHost';
import { locationService } from '../src/services/locationService';
import { flushJournalWriteQueue } from '../src/services/journalService';
import { flushSakagramLikeQueue } from '../src/services/sakagramService';
import { flushTextMessageQueue } from '../src/services/offlineMessageQueue';
import { flushProfileUpdateQueue } from '../src/services/offlineProfileService';
import { flushPendingSosAlert } from '../src/services/sosService';
import { useAuthStore } from '../src/store/authStore';
import { useThemeStore } from '../src/theme/appTheme';
import {
  attachEventRsvpNotificationResponseListener,
  getLastEventRsvpNotification,
} from '../src/services/eventRsvpNotifications';

function syncQueuedProfiles(): void {
  void flushProfileUpdateQueue()
    .then(() => useAuthStore.getState().refreshProfileSyncStatus())
    .catch((error) => {
      console.warn('[OfflineSync] Profile queue flush failed:', error);
    });
}

const stackScreenOptions = {
  headerShown: false,
};

const screenOptionsNoHeader = {
  headerShown: false,
};

export default function RootLayout() {
  const router = useRouter();
  const bootstrap = useHikeSafetyStore((s) => s.bootstrap);
  const themeMode = useThemeStore((s) => s.mode);
  const themeColors = useThemeStore((s) => s.colors);
  const hydrateTheme = useThemeStore((s) => s.hydrate);
  const introFlowScreenOptions = {
    ...screenOptionsNoHeader,
    animation: 'none' as const,
    contentStyle: { backgroundColor: themeColors.background },
  };
  useEffect(() => { bootstrap(); }, [bootstrap]);
  useEffect(() => { void hydrateTheme(); }, [hydrateTheme]);
  useEffect(() => {
    if (Platform.OS !== 'web') Appearance.setColorScheme(themeMode);
  }, [themeMode]);
  useEffect(() => {
    let active = true;
    const unsubscribe = attachEventRsvpNotificationResponseListener(() => {
      router.replace('/Home');
    });
    void getLastEventRsvpNotification()
      .then((notification) => {
        if (active && notification) router.replace('/Home');
      })
      .catch((error) => {
        console.warn('[EventRSVPNotifications] Could not inspect the last notification:', error);
      });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [router]);
  useEffect(() => {
    void locationService.initializeTrackingState();
    void locationService.retryQueuedUploads();
    void flushJournalWriteQueue().catch((error) => {
      console.warn('[OfflineSync] Journal queue flush failed:', error);
    });
    void flushSakagramLikeQueue().catch((error) => {
      console.warn('[OfflineSync] Sakagram queue flush failed:', error);
    });
    void flushTextMessageQueue().catch((error) => {
      console.warn('[OfflineSync] Message queue flush failed:', error);
    });
    void flushPendingSosAlert().catch((error) => {
      console.warn('[OfflineSync] SOS queue flush failed:', error);
    });
    syncQueuedProfiles();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void locationService.retryQueuedUploads();
        void flushJournalWriteQueue().catch((error) => {
          console.warn('[OfflineSync] Journal queue flush failed:', error);
        });
        void flushSakagramLikeQueue().catch((error) => {
          console.warn('[OfflineSync] Sakagram queue flush failed:', error);
        });
        void flushTextMessageQueue().catch((error) => {
          console.warn('[OfflineSync] Message queue flush failed:', error);
        });
        void flushPendingSosAlert().catch((error) => {
          console.warn('[OfflineSync] SOS queue flush failed:', error);
        });
        syncQueuedProfiles();
      }
    });
    const retryTimer = setInterval(() => {
      void flushJournalWriteQueue().catch((error) => {
        console.warn('[OfflineSync] Journal queue flush failed:', error);
      });
      void flushSakagramLikeQueue().catch((error) => {
        console.warn('[OfflineSync] Sakagram queue flush failed:', error);
      });
      void flushTextMessageQueue().catch((error) => {
        console.warn('[OfflineSync] Message queue flush failed:', error);
      });
      void flushPendingSosAlert().catch((error) => {
        console.warn('[OfflineSync] SOS queue flush failed:', error);
      });
      syncQueuedProfiles();
      if (locationService.getTrackingStatus().queuedUploads > 0) {
        void locationService.retryQueuedUploads();
      }
    }, 30_000);

    return () => {
      subscription.remove();
      clearInterval(retryTimer);
    };
  }, []);

  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <StatusBar hidden={true} />
      <Stack
        screenOptions={{
          ...stackScreenOptions,
          contentStyle: { backgroundColor: themeColors.background },
        }}
      >
        {/* ...unchanged screens... */}
        <Stack.Screen name="index" options={introFlowScreenOptions} />
        <Stack.Screen name="Auth" options={screenOptionsNoHeader} />
        <Stack.Screen name="Intro" options={introFlowScreenOptions} />
        <Stack.Screen name="Login" options={introFlowScreenOptions} />
        <Stack.Screen name="Signup" options={screenOptionsNoHeader} />
        <Stack.Screen name="Forgot" options={screenOptionsNoHeader} />
        <Stack.Screen name="Home" options={screenOptionsNoHeader} />
        <Stack.Screen name="Calendar" options={screenOptionsNoHeader} />
        <Stack.Screen name="EmergencyContacts" options={screenOptionsNoHeader} />
        <Stack.Screen name="admin/Admin" options={screenOptionsNoHeader} />
        <Stack.Screen name="manager/Manager" options={screenOptionsNoHeader} />
        <Stack.Screen name="wildtrack/WildTrack" options={screenOptionsNoHeader} />
        <Stack.Screen name="MountainTop" options={screenOptionsNoHeader} />
        <Stack.Screen
          name="Viewpoint"
          options={{ ...screenOptionsNoHeader, orientation: 'portrait_up' }}
        />
        <Stack.Screen name="Weather" options={screenOptionsNoHeader} />
        <Stack.Screen name="Settings" options={screenOptionsNoHeader} />
        <Stack.Screen
          name="mountainInfo/TipsAndTricks"
          options={{
            headerShown: false,
            contentStyle: { backgroundColor: '#F5E6D3' },
          }}
        />
        <Stack.Screen name="organizations/Dashboard" options={screenOptionsNoHeader} />
        <Stack.Screen name="organizations/BecomeOrganizer" options={screenOptionsNoHeader} />
        <Stack.Screen name="organizations/Events" options={screenOptionsNoHeader} />
        <Stack.Screen name="organizations/EventDetail" options={screenOptionsNoHeader} />
        <Stack.Screen name="organizations/CreateEvent" options={screenOptionsNoHeader} />
        <Stack.Screen name="organizations/Profile" options={screenOptionsNoHeader} />
        <Stack.Screen name="events/Events" options={screenOptionsNoHeader} />
        <Stack.Screen name="events/EventDetail" options={screenOptionsNoHeader} />
        <Stack.Screen name="journal" options={screenOptionsNoHeader} />
      </Stack>
      <HomeCheckPrompt />
      <EventRsvpPermitHost />
    </SafeAreaProvider>
  );
}