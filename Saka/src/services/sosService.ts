import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import type { LocationData } from '../hooks/useLocationTracking';
import {
  checkInternetConnection,
  PENDING_SOS_ALERT_KEY,
} from './offlineStatusService';

let pendingSosFlush: Promise<PendingSosAlert | null> | null = null;
const sentListeners = new Set<(alert: PendingSosAlert) => void>();

export interface PendingSosAlert extends LocationData {
  id: string;
  user_id: string;
}

function createRequestId(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const randomValue = Math.floor(Math.random() * 16);
    const value = character === 'x' ? randomValue : (randomValue & 0x3) | 0x8;
    return value.toString(16);
  });
}

function isPendingSosAlert(value: unknown): value is PendingSosAlert {
  if (!value || typeof value !== 'object') return false;
  const alert = value as Partial<PendingSosAlert>;
  return (
    typeof alert.id === 'string' &&
    typeof alert.user_id === 'string' &&
    typeof alert.latitude === 'number' &&
    typeof alert.longitude === 'number' &&
    typeof alert.timestamp === 'string'
  );
}

export async function getPendingSosAlert(): Promise<PendingSosAlert | null> {
  const storedAlert = await AsyncStorage.getItem(PENDING_SOS_ALERT_KEY);
  if (!storedAlert) return null;

  const parsed: unknown = JSON.parse(storedAlert);
  if (!isPendingSosAlert(parsed)) {
    throw new Error('The saved SOS retry data is invalid.');
  }
  return parsed;
}

export async function createSosAlert(location: LocationData): Promise<PendingSosAlert> {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) throw error;
  const user = session?.user;
  if (!user) throw new Error('Sign in before sending an SOS alert.');

  return {
    ...location,
    id: createRequestId(),
    user_id: user.id,
  };
}

export async function savePendingSosAlert(alert: PendingSosAlert): Promise<void> {
  const pendingAlert = await getPendingSosAlert();
  if (pendingAlert && pendingAlert.id !== alert.id) {
    throw new Error('Another SOS alert is already waiting to be sent.');
  }
  await AsyncStorage.setItem(PENDING_SOS_ALERT_KEY, JSON.stringify(alert));
}

export function subscribeToSosAlertSent(listener: (alert: PendingSosAlert) => void): () => void {
  sentListeners.add(listener);
  return () => sentListeners.delete(listener);
}

function notifySosAlertSent(alert: PendingSosAlert): void {
  for (const listener of sentListeners) {
    try {
      listener(alert);
    } catch (error) {
      console.warn('[SOS] Sent listener failed:', error);
    }
  }
}

export async function sendSosAlert(alert: PendingSosAlert): Promise<void> {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!user || user.id !== alert.user_id) {
    throw new Error('Sign in with the account that created this SOS alert before retrying.');
  }

  const { error } = await supabase.from('hiker_locations').insert({
    ...alert,
    is_sos: true,
  });

  if (!error) return;

  if (error.code === '23505') {
    const { data, error: lookupError } = await supabase
      .from('hiker_locations')
      .select('id, user_id, is_sos')
      .eq('id', alert.id)
      .eq('user_id', alert.user_id)
      .maybeSingle();

    if (lookupError) throw new Error(lookupError.message);
    if (data?.is_sos) return;
  }

  throw new Error(error.message || 'The SOS alert could not be uploaded.');
}

async function flushPendingSosAlertImpl(): Promise<PendingSosAlert | null> {
  const alert = await getPendingSosAlert();
  if (!alert || !(await checkInternetConnection())) return null;

  await sendSosAlert(alert);
  await clearPendingSosAlert(alert.id);
  notifySosAlertSent(alert);
  return alert;
}

export function flushPendingSosAlert(): Promise<PendingSosAlert | null> {
  if (pendingSosFlush) return pendingSosFlush;
  pendingSosFlush = flushPendingSosAlertImpl().finally(() => {
    pendingSosFlush = null;
  });
  return pendingSosFlush;
}

export async function clearPendingSosAlert(alertId: string): Promise<void> {
  const pendingAlert = await getPendingSosAlert();
  if (pendingAlert?.id === alertId) {
    await AsyncStorage.removeItem(PENDING_SOS_ALERT_KEY);
  }
}
