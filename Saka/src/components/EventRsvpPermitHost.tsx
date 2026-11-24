import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { buildPermitDetails, useHikePermit } from './HikePermitModal';
import { useAuthStore } from '../store/authStore';
import {
  acknowledgeEventRsvpNotifications,
  attachEventRsvpNotificationListeners,
  clearLastEventRsvpNotification,
  getLastEventRsvpNotification,
  getPendingEventRsvpNotifications,
  registerEventRsvpPushToken,
} from '../services/eventRsvpNotifications';

const SAKA_LOGO = require('../../assets/images/SakaLogo.png');

export default function EventRsvpPermitHost() {
  const userId = useAuthStore((state) => state.user?.id);
  const permit = useHikePermit(SAKA_LOGO);
  const handledUpdates = useRef(new Set<string>());
  const processingQueue = useRef(false);
  const retryAfter = useRef(0);

  const showPermit = useCallback((notification: {
    updateKey: string;
    mode: 'approved' | 'cancelled';
    mountain: string | null;
    eventDate: string;
    endDate: string | null;
    startTime: string;
    endTime: string | null;
    guestCount: number;
  }) => {
    if (!userId || handledUpdates.current.has(notification.updateKey)) return;
    handledUpdates.current.add(notification.updateKey);
    permit.show(
      notification.mode,
      buildPermitDetails(
        {
          date: notification.eventDate,
          end_date: notification.endDate,
          start_time: notification.startTime,
          end_time: notification.endTime ?? notification.startTime,
          tagalongs: notification.guestCount,
        },
        notification.mountain,
      ),
    );
  }, [permit.show, userId]);

  const processPendingNotifications = useCallback(async () => {
    if (
      !userId
      || AppState.currentState !== 'active'
      || processingQueue.current
      || Date.now() < retryAfter.current
    ) return;

    processingQueue.current = true;
    try {
      const pending = await getPendingEventRsvpNotifications();
      if (AppState.currentState !== 'active' || pending.length === 0) return;
      pending.forEach(({ notification }) => showPermit(notification));
      await acknowledgeEventRsvpNotifications(pending.map(({ notificationId }) => notificationId));
      retryAfter.current = 0;
    } catch (error) {
      retryAfter.current = Date.now() + 30_000;
      console.warn('[EventRSVPNotifications] Could not process pending notifications:', error);
    } finally {
      processingQueue.current = false;
    }
  }, [showPermit, userId]);

  useEffect(() => {
    if (!userId) {
      handledUpdates.current.clear();
      return;
    }

    let active = true;
    const unsubscribe = attachEventRsvpNotificationListeners(
      (notification) => {
        if (active && AppState.currentState === 'active') showPermit(notification);
      },
      (notification) => {
        if (!active) return;
        showPermit(notification);
        void processPendingNotifications();
        void clearLastEventRsvpNotification().catch((error) => {
          console.warn('[EventRSVPNotifications] Could not clear notification response:', error);
        });
      },
    );

    void registerEventRsvpPushToken(userId).catch((error) => {
      console.warn('[EventRSVPNotifications] Device registration failed:', error);
    });

    void getLastEventRsvpNotification()
      .then(async (notification) => {
        if (active && notification) {
          showPermit(notification);
          await clearLastEventRsvpNotification();
        }
      })
      .catch((error) => {
        console.warn('[EventRSVPNotifications] Could not process the last notification:', error);
      });

    void processPendingNotifications();
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void processPendingNotifications();
    });
    const pollInterval = setInterval(() => {
      void processPendingNotifications();
    }, 5000);

    return () => {
      active = false;
      unsubscribe();
      appStateSubscription.remove();
      clearInterval(pollInterval);
    };
  }, [processPendingNotifications, showPermit, userId]);

  return permit.element;
}
