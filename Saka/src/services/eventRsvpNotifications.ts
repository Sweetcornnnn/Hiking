import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { supabase } from '../lib/supabase';

type NotificationsModule = typeof import('expo-notifications');

export interface EventRsvpNotification {
  type: 'event_rsvp_update';
  updateKey: string;
  mode: 'approved' | 'cancelled';
  eventId: string;
  eventTitle: string;
  mountain: string | null;
  eventDate: string;
  endDate: string | null;
  startTime: string;
  endTime: string | null;
  guestCount: number;
}

export interface PendingEventRsvpNotification {
  notificationId: string;
  notification: EventRsvpNotification;
}

const TOKEN_STORAGE_PREFIX = 'saka.eventRsvpPushToken.';
let notificationsModule: NotificationsModule | null | undefined;

function getNotifications(): NotificationsModule | null {
  if (Platform.OS === 'web') return null;
  if (Platform.OS === 'android' && Constants.executionEnvironment === 'storeClient') {
    return null;
  }

  if (notificationsModule === undefined) {
    notificationsModule = require('expo-notifications') as NotificationsModule;
  }
  return notificationsModule;
}

export async function registerEventRsvpPushToken(userId: string): Promise<void> {
  const notifications = getNotifications();
  if (!notifications) {
    console.warn('[EventRSVPNotifications] Push notifications require a development or store build.');
    return;
  }

  if (Platform.OS === 'android') {
    await notifications.setNotificationChannelAsync('event-updates', {
      name: 'Event RSVP updates',
      importance: notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lockscreenVisibility: notifications.AndroidNotificationVisibility.PUBLIC,
    });
  }

  const currentPermission = await notifications.getPermissionsAsync();
  const permission = currentPermission.status === 'granted'
    ? currentPermission
    : await notifications.requestPermissionsAsync();
  if (permission.status !== 'granted') {
    console.warn('[EventRSVPNotifications] Notification permission was not granted.');
    return;
  }

  const projectId = Constants.easConfig?.projectId
    ?? Constants.expoConfig?.extra?.eas?.projectId;
  if (!projectId) throw new Error('Expo project ID is missing; cannot register push notifications.');

  const { data: expoPushToken } = await notifications.getExpoPushTokenAsync({ projectId });
  const { error } = await supabase.rpc('register_event_rsvp_push_token', {
    p_expo_push_token: expoPushToken,
    p_platform: Platform.OS,
  });
  if (error) throw new Error(error.message || 'Unable to register this device for event notifications.');

  await AsyncStorage.setItem(`${TOKEN_STORAGE_PREFIX}${userId}`, expoPushToken);
}

export async function unregisterEventRsvpPushToken(userId: string): Promise<void> {
  const tokenKey = `${TOKEN_STORAGE_PREFIX}${userId}`;
  const token = await AsyncStorage.getItem(tokenKey);
  if (!token) return;

  const { error } = await supabase.rpc('unregister_event_rsvp_push_token', {
    p_expo_push_token: token,
  });
  if (error) throw new Error(error.message || 'Unable to unregister this device for event notifications.');
  await AsyncStorage.removeItem(tokenKey);
}

function parseEventRsvpNotification(data: unknown): EventRsvpNotification | null {
  if (!data || typeof data !== 'object') return null;
  const candidate = data as Partial<EventRsvpNotification>;
  if (
    candidate.type !== 'event_rsvp_update'
    || !candidate.updateKey
    || (candidate.mode !== 'approved' && candidate.mode !== 'cancelled')
    || !candidate.eventId
    || !candidate.eventTitle
    || !candidate.eventDate
    || !candidate.startTime
  ) return null;

  return {
    type: 'event_rsvp_update',
    updateKey: candidate.updateKey,
    mode: candidate.mode,
    eventId: candidate.eventId,
    eventTitle: candidate.eventTitle,
    mountain: candidate.mountain ?? null,
    eventDate: candidate.eventDate,
    endDate: candidate.endDate ?? null,
    startTime: candidate.startTime,
    endTime: candidate.endTime ?? null,
    guestCount: typeof candidate.guestCount === 'number' ? candidate.guestCount : 1,
  };
}

export async function getPendingEventRsvpNotifications(): Promise<PendingEventRsvpNotification[]> {
  const { data, error } = await supabase.rpc('get_pending_event_rsvp_notifications');
  if (error) {
    throw new Error(error.message || 'Unable to load pending event notifications.');
  }

  return (data ?? []).map((row) => {
    const notification = parseEventRsvpNotification(row.payload);
    if (!row.notification_id || !notification) {
      throw new Error('A pending event notification has an invalid payload.');
    }
    return { notificationId: row.notification_id, notification };
  });
}

export async function acknowledgeEventRsvpNotifications(notificationIds: string[]): Promise<void> {
  if (notificationIds.length === 0) return;

  const { error } = await supabase.rpc('acknowledge_event_rsvp_notifications', {
    p_notification_ids: notificationIds,
  });
  if (error) {
    throw new Error(error.message || 'Unable to acknowledge event notifications.');
  }
}

export async function getLastEventRsvpNotification(): Promise<EventRsvpNotification | null> {
  const notifications = getNotifications();
  if (!notifications) return null;
  const response = await notifications.getLastNotificationResponseAsync();
  return parseEventRsvpNotification(response?.notification.request.content.data);
}

export async function clearLastEventRsvpNotification(): Promise<void> {
  await getNotifications()?.clearLastNotificationResponseAsync();
}

export function attachEventRsvpNotificationListeners(
  onNotification: (notification: EventRsvpNotification) => void,
  onResponse: (notification: EventRsvpNotification) => void = onNotification
): () => void {
  const notifications = getNotifications();
  if (!notifications) return () => {};

  const received = notifications.addNotificationReceivedListener((notification) => {
    const data = parseEventRsvpNotification(notification.request.content.data);
    if (data) onNotification(data);
  });
  const response = notifications.addNotificationResponseReceivedListener((notificationResponse) => {
    const data = parseEventRsvpNotification(notificationResponse.notification.request.content.data);
    if (data) onResponse(data);
  });

  return () => {
    received.remove();
    response.remove();
  };
}

export function attachEventRsvpNotificationResponseListener(
  onNotification: (notification: EventRsvpNotification) => void
): () => void {
  const notifications = getNotifications();
  if (!notifications) return () => {};

  const response = notifications.addNotificationResponseReceivedListener((notificationResponse) => {
    const data = parseEventRsvpNotification(notificationResponse.notification.request.content.data);
    if (data) onNotification(data);
  });
  return () => response.remove();
}

export function isEventRsvpNotification(data: unknown): boolean {
  return parseEventRsvpNotification(data) !== null;
}
