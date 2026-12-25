import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Text, View, StyleSheet, RefreshControl, TouchableOpacity } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  organizationService,
  type Organization,
  type HikingEvent,
} from '../../services/organizationService';
import { mountainService } from '../../services/mountainService';
import { useRequireOrganization } from '../../hooks/useRoleGuard';
import {
  OrgLandscapeShell,
  CenteredState,
  EmptyState,
  Card,
  Pill,
  StatusPill,
  useOrgUi,
  SP,
  FS,
} from '../../components/organizations/OrgLandscapeShell';
import { EventsListSkeleton } from '../../components/organizations/OrgSkeletons';
import Toast, { type ToastHandle } from '../../components/Toast';

type FilterTab = 'all' | 'draft' | 'published' | 'cancelled';

const TABS: { id: FilterTab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'draft', label: 'Drafts' },
  { id: 'published', label: 'Published' },
  { id: 'cancelled', label: 'Cancelled' },
];

export default function OrgEventsList() {
  const { PC } = useOrgUi();
  const styles = useMemo(() => createStyles(PC), [PC]);
  const router = useRouter();
  const { notice } = useLocalSearchParams<{ notice?: string }>();
  useRequireOrganization();

  const [org, setOrg] = useState<Organization | null>(null);
  const [events, setEvents] = useState<HikingEvent[]>([]);
  const [counts, setCounts] = useState<Record<string, { confirmed: number; pending: number; waitlist: number; total: number }>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<FilterTab>('all');
  const toastRef = useRef<ToastHandle>(null);
  const deletionNoticeShown = useRef(false);

  const fetchAll = useCallback(async () => {
    setError(null);
    try {
      const organization = await organizationService.getMyOrganization();
      if (!organization) {
        router.replace('/organizations/BecomeOrganizer');
        return;
      }
      setOrg(organization);

      const list = await organizationService.getMyEvents(organization.id);
      setEvents(list);

      const rsvpCounts = await organizationService.getEventRsvpCounts(list.map((e) => e.id));
      setCounts(rsvpCounts);
    } catch (e: any) {
      console.error('[OrgEventsList] Failed to load events:', e);
      setError('Unable to load your events. Please try again.');
      toastRef.current?.show({
        type: 'error',
        title: 'Events failed to load',
        message: e?.message ?? 'Please try again.',
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [router]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    if (notice !== 'event-deleted' || deletionNoticeShown.current) return;
    deletionNoticeShown.current = true;
    toastRef.current?.show({
      type: 'success',
      title: 'Event deleted',
      message: 'The event was removed.',
    });
  }, [notice]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchAll();
  }, [fetchAll]);

  const matchesTab = useCallback((e: HikingEvent, id: FilterTab) => {
    if (id === 'all') return true;
    if (id === 'published') return e.status === 'published' || e.status === 'full';
    return e.status === id;
  }, []);

  const filtered = useMemo(() => events.filter((e) => matchesTab(e, tab)), [events, tab, matchesTab]);

  const tabCount = useCallback(
    (id: FilterTab) => events.filter((e) => matchesTab(e, id)).length,
    [events, matchesTab]
  );

  const mountainName = (mountainId: string) => {
    const cached = mountainService.getCachedMountainById(mountainId);
    return cached?.name ?? 'Mountain';
  };

  if (loading) {
    return (
      <>
        <EventsListSkeleton />
        <Toast ref={toastRef} />
      </>
    );
  }
  if (error) {
    return (
      <>
        <CenteredState message={error} actionLabel="Retry" onAction={fetchAll} />
        <Toast ref={toastRef} />
      </>
    );
  }
  if (!org) return null;

  return (
    <>
      <OrgLandscapeShell
      active="events"
      title="Events"
      subtitle={`${events.length} event${events.length === 1 ? '' : 's'}`}
      tabs={TABS.map((t) => ({ id: t.id, label: t.label, count: tabCount(t.id) }))}
      activeTab={tab}
      onTabChange={(id) => setTab(id as FilterTab)}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={PC.gold} />
      }
    >
      {filtered.length === 0 ? (
        <EmptyState
          icon="calendar-clear-outline"
          title={tab === 'all' ? 'No events yet' : `No ${tab} events`}
          hint={
            tab === 'all'
              ? 'Create your first hiking event to get started.'
              : 'Try a different filter.'
          }
        />
      ) : (
        <Card padded={false} style={styles.table}>
          <View style={styles.thead}>
            <Text style={[styles.th, styles.cMain]}>Event</Text>
            <Text style={[styles.th, styles.cCount]}>Attending</Text>
            <Text style={[styles.th, styles.cStatus]}>Status</Text>
            <View style={{ width: 12 }} />
          </View>

          {filtered.map((event, i) => {
            const c = counts[event.id] ?? { confirmed: 0, pending: 0, waitlist: 0, total: 0 };
            const capacityLabel = event.capacity ? `${c.confirmed} / ${event.capacity}` : `${c.confirmed}`;
            const dates =
              event.end_date && event.end_date !== event.event_date
                ? `${event.event_date} – ${event.end_date}`
                : event.event_date;

            return (
              <TouchableOpacity
                key={event.id}
                activeOpacity={0.75}
                style={[styles.row, i === filtered.length - 1 && { borderBottomWidth: 0 }]}
                onPress={() =>
                  router.push({
                    pathname: '/organizations/EventDetail',
                    params: { eventId: event.id },
                  } as any)
                }
                accessibilityRole="button"
                accessibilityLabel={event.title}
              >
                <View style={styles.cMain}>
                  <Text style={styles.eventTitle} numberOfLines={1}>
                    {event.title}
                  </Text>
                  <Text style={styles.eventMeta} numberOfLines={1}>
                    {mountainName(event.mountain_id)}  ·  {dates}  ·  {event.start_time}
                  </Text>
                  {c.pending > 0 ? (
                    <View style={styles.pendingNotice}>
                      <Ionicons name="time-outline" size={10} color={PC.gold} />
                      <Text style={styles.pendingNoticeText} numberOfLines={1}>
                        {c.pending} awaiting confirmation
                      </Text>
                    </View>
                  ) : null}
                </View>

                <View style={[styles.cCount, styles.countCell]}>
                  <Ionicons name="people-outline" size={12} color={PC.textMuted} />
                  <Text style={styles.countText}>{capacityLabel}</Text>
                  {c.waitlist > 0 && (
                    <Pill
                      label={`+${c.waitlist}`}
                      bg={PC.goldSoft}
                      color={PC.gold}
                      border={PC.borderGold}
                      uppercase={false}
                    />
                  )}
                </View>

                <View style={styles.cStatus}>
                  <StatusPill status={event.status} />
                </View>

                <Ionicons name="chevron-forward" size={12} color={PC.textFaint} />
              </TouchableOpacity>
            );
          })}
        </Card>
      )}
      </OrgLandscapeShell>
      <Toast ref={toastRef} />
    </>
  );
}

function createStyles(PC: ReturnType<typeof useOrgUi>['PC']) {
  return StyleSheet.create({
  table: { overflow: 'hidden' },
  thead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SP.md,
    height: 26,
    paddingHorizontal: SP.md,
    borderBottomWidth: 1,
    borderBottomColor: PC.border,
  },
  th: { color: PC.textFaint, fontSize: FS.micro, fontWeight: '600', letterSpacing: 0.4 },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SP.md,
    minHeight: 42,
    paddingHorizontal: SP.md,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: PC.borderSubtle,
  },
  cMain: { flex: 1, minWidth: 0 },
  cCount: { width: 96 },
  cStatus: { width: 78 },
  countCell: { flexDirection: 'row', alignItems: 'center', gap: 5 },

  eventTitle: { color: PC.textPrimary, fontSize: FS.base, fontWeight: '700' },
  eventMeta: { color: PC.textMuted, fontSize: FS.small, marginTop: 2 },
  pendingNotice: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  pendingNoticeText: { color: PC.gold, fontSize: FS.small, fontWeight: '700' },
  countText: { color: PC.textBody, fontSize: FS.body, fontWeight: '600' },
  });
}