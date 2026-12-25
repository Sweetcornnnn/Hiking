// UserLocationModal.tsx
// Modernized: hiker header, a "last known location" hero with accuracy + freshness, a one-tap
// "Open in Maps", and a compact ping history. Also fixes stale data: the previous user's
// location no longer flashes while the next user's pings load, and late responses from a
// closed/changed modal are ignored.
import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, StyleSheet, ScrollView, Linking } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../lib/supabase';
import AdminModal from './AdminModal';

interface UserLocationModalProps {
  visible: boolean;
  user: { id: string; name: string | null; email: string } | null;
  onClose: () => void;
}

interface HikerLocationRow {
  id: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  altitude?: number | null;
  timestamp: string;
  is_sos?: boolean | null;
}

const GOLD = '#C9A96E';
const RED = '#E07070';
const GREEN = '#6FAF8A';
const SUBTLE = 'rgba(255,255,255,0.5)';

const timeAgo = (iso: string) => {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const minutes = Math.floor((Date.now() - then) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
};

// Fresher fixes are more trustworthy; colour the age so stale pings stand out.
const freshnessColor = (iso: string) => {
  const minutes = (Date.now() - new Date(iso).getTime()) / 60000;
  if (minutes <= 15) return GREEN;
  if (minutes <= 120) return GOLD;
  return RED;
};

export default function UserLocationModal({ visible, user, onClose }: UserLocationModalProps) {
  const [history, setHistory] = useState<HikerLocationRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);

  const userId = user?.id;

  useEffect(() => {
    if (!visible || !userId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setMapError(null);
    setHistory([]);

    (async () => {
      try {
        const { data, error: queryError } = await supabase
          .from('hiker_locations')
          .select('*')
          .eq('user_id', userId)
          .order('timestamp', { ascending: false })
          .limit(10);
        if (cancelled) return;
        if (queryError) setError(queryError.message);
        else setHistory((data ?? []) as HikerLocationRow[]);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Unable to load locations.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [visible, userId]);

  const location = history[0] ?? null;
  const displayName = user?.name || user?.email || 'Hiker';
  const initial = displayName.trim().charAt(0).toUpperCase() || '?';

  const openInMaps = async () => {
    if (!location) return;
    setMapError(null);
    try {
      await Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${location.latitude},${location.longitude}`);
    } catch (e) {
      setMapError(e instanceof Error ? e.message : 'Could not open maps.');
    }
  };

  return (
    <AdminModal visible={visible} onClose={onClose}>
      <View style={styles.card}>
        <View style={styles.header}>
          <View style={styles.avatar}><Text style={styles.avatarText}>{initial}</Text></View>
          <View style={styles.headerText}>
            <Text style={styles.title} numberOfLines={1}>{displayName}</Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              {user?.name ? user.email : 'Last known location'}
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} style={styles.closeIcon} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8}>
            <Ionicons name="close" size={16} color="rgba(255,255,255,0.7)" />
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.scroll} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          {loading ? (
            <View style={styles.stateBox}>
              <ActivityIndicator color={GOLD} />
              <Text style={styles.stateText}>Finding last known location…</Text>
            </View>
          ) : error ? (
            <View style={[styles.stateBox, styles.stateError]}>
              <Ionicons name="alert-circle" size={20} color={RED} />
              <Text style={[styles.stateText, { color: RED }]}>{error}</Text>
            </View>
          ) : location ? (
            <>
              <View style={styles.hero}>
                <View style={styles.heroTop}>
                  <Text style={styles.heroLabel}>LAST LOCATION</Text>
                  {location.is_sos ? (
                    <View style={styles.sosPill}><Text style={styles.sosPillText}>SOS</Text></View>
                  ) : null}
                </View>
                <View style={styles.coordRow}>
                  <Ionicons name="location" size={18} color={GOLD} />
                  <Text style={styles.coords}>{location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}</Text>
                </View>
                <View style={styles.chipRow}>
                  <View style={styles.chip}>
                    <View style={[styles.freshDot, { backgroundColor: freshnessColor(location.timestamp) }]} />
                    <Text style={styles.chipText}>{timeAgo(location.timestamp)}</Text>
                  </View>
                  <View style={styles.chip}>
                    <Ionicons name="radio-outline" size={12} color={SUBTLE} />
                    <Text style={styles.chipText}>±{location.accuracy?.toFixed(0) ?? '?'} m</Text>
                  </View>
                  {location.altitude != null ? (
                    <View style={styles.chip}>
                      <Ionicons name="trending-up-outline" size={12} color={SUBTLE} />
                      <Text style={styles.chipText}>{location.altitude.toFixed(0)} m</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.timestamp}>{new Date(location.timestamp).toLocaleString()}</Text>
                <TouchableOpacity onPress={() => { void openInMaps(); }} activeOpacity={0.85} style={styles.mapBtn} accessibilityRole="button" accessibilityLabel="Open location in Maps">
                  <Ionicons name="navigate" size={15} color="#111927" />
                  <Text style={styles.mapBtnText}>Open in Maps</Text>
                </TouchableOpacity>
                {mapError ? <Text style={styles.mapError}>{mapError}</Text> : null}
              </View>

              {history.length > 1 ? (
                <View style={styles.history}>
                  <View style={styles.historyHeader}>
                    <Text style={styles.historyTitle}>RECENT PINGS</Text>
                    <Text style={styles.historyCount}>{history.length}</Text>
                  </View>
                  {history.map((item, index) => (
                    <View key={item.id} style={[styles.historyRow, index === history.length - 1 && styles.historyRowLast]}>
                      <View style={[styles.historyDot, index === 0 && { backgroundColor: GOLD }]} />
                      <Text style={styles.historyText}>{item.latitude.toFixed(4)}, {item.longitude.toFixed(4)}</Text>
                      <Text style={styles.historyTime}>{new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </>
          ) : (
            <View style={styles.stateBox}>
              <Ionicons name="location-outline" size={26} color="rgba(255,255,255,0.3)" />
              <Text style={styles.stateTitle}>No location data</Text>
              <Text style={styles.stateText}>This user has not shared a location yet.</Text>
            </View>
          )}
        </ScrollView>

        <View style={styles.footer}>
          <TouchableOpacity style={styles.closeBtn} onPress={onClose} activeOpacity={0.8} accessibilityRole="button">
            <Text style={styles.closeText}>Close</Text>
          </TouchableOpacity>
        </View>
      </View>
    </AdminModal>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    maxWidth: 400,
    flexShrink: 1,
    backgroundColor: '#111927',
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.07)',
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(201,169,110,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(201,169,110,0.25)',
  },
  avatarText: { color: GOLD, fontSize: 17, fontWeight: '800' },
  headerText: { flex: 1, minWidth: 0 },
  title: { fontSize: 15.5, fontWeight: '700', color: '#FFF' },
  subtitle: { fontSize: 12.5, color: SUBTLE, marginTop: 1 },
  closeIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  scroll: { flexShrink: 1 },
  body: { padding: 16, gap: 14 },
  stateBox: { alignItems: 'center', gap: 8, paddingVertical: 24 },
  stateError: {
    flexDirection: 'row',
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(224,112,112,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(224,112,112,0.25)',
  },
  stateTitle: { color: '#FFF', fontSize: 14.5, fontWeight: '700' },
  stateText: { color: SUBTLE, fontSize: 13, textAlign: 'center', flexShrink: 1 },
  hero: {
    gap: 10,
    padding: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.035)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroLabel: { color: SUBTLE, fontSize: 10.5, fontWeight: '800', letterSpacing: 0.8 },
  sosPill: {
    paddingHorizontal: 8,
    height: 20,
    borderRadius: 10,
    justifyContent: 'center',
    backgroundColor: 'rgba(224,112,112,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(224,112,112,0.4)',
  },
  sosPillText: { color: RED, fontSize: 10.5, fontWeight: '800', letterSpacing: 0.5 },
  coordRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  coords: { color: '#FFF', fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'], flexShrink: 1 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  freshDot: { width: 7, height: 7, borderRadius: 4 },
  chipText: { color: 'rgba(255,255,255,0.8)', fontSize: 12, fontWeight: '600' },
  timestamp: { color: SUBTLE, fontSize: 12 },
  mapBtn: {
    marginTop: 2,
    height: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 11,
    backgroundColor: GOLD,
  },
  mapBtnText: { color: '#111927', fontSize: 14, fontWeight: '800' },
  mapError: { color: RED, fontSize: 12 },
  history: { gap: 2 },
  historyHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  historyTitle: { color: SUBTLE, fontSize: 10.5, fontWeight: '800', letterSpacing: 0.8 },
  historyCount: { color: '#FFF', fontSize: 10.5, fontWeight: '700' },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  historyRowLast: { borderBottomWidth: 0 },
  historyDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.22)' },
  historyText: { flex: 1, color: 'rgba(255,255,255,0.85)', fontSize: 13, fontVariant: ['tabular-nums'] },
  historyTime: { color: SUBTLE, fontSize: 12 },
  footer: {
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.07)',
  },
  closeBtn: {
    height: 42,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  closeText: { color: 'rgba(255,255,255,0.85)', fontWeight: '700', fontSize: 14 },
});