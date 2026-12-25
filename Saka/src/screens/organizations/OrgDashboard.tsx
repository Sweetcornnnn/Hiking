import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, RefreshControl, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import {
  organizationService,
  type Organization,
  type HikingEvent,
  type DashboardStats,
} from '../../services/organizationService';
import { useRequireOrganization } from '../../hooks/useRoleGuard';
import {
  OrgLandscapeShell,
  HeaderButton,
  CenteredState,
  Banner,
  Card,
  Pill,
  Grid,
  StatCard,
  EmptyState,
  MetaRow,
  useOrgUi,
  SP,
  FS,
} from '../../components/organizations/OrgLandscapeShell';
import { DashboardSkeleton } from '../../components/organizations/OrgSkeletons';
import Toast, { type ToastHandle } from '../../components/Toast';

// Local date (toISOString is UTC and is off by a day for early-morning UTC+8 users).
const todayISO = () => {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
};

export default function OrgDashboard() {
  const { PC } = useOrgUi();
  const styles = useMemo(() => createStyles(PC), [PC]);
  const router = useRouter();
  useRequireOrganization();

  const [org, setOrg] = useState<Organization | null>(null);
  const [events, setEvents] = useState<HikingEvent[]>([]);
  const [eventRsvpCounts, setEventRsvpCounts] = useState<
    Record<string, { confirmed: number; pending: number; waitlist: number; total: number }>
  >({});
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toastRef = useRef<ToastHandle>(null);

  const fetchAll = useCallback(async () => {
    setError(null);
    try {
      const organization = await organizationService.getMyOrganization();

      if (!organization) {
        // Role says organization, but no org row exists yet — push to creation.
        router.replace('/organizations/BecomeOrganizer');
        return;
      }

      setOrg(organization);

      const [evts, dashStats] = await Promise.all([
        organizationService.getMyEvents(organization.id),
        organizationService.getDashboardStats(organization.id),
      ]);

      setEvents(evts);
      setStats(dashStats);
      setEventRsvpCounts(await organizationService.getEventRsvpCounts(evts.map((event) => event.id)));
    } catch (e: any) {
      console.error('[OrgDashboard] Failed to load dashboard:', e);
      setError('Unable to load the organization dashboard. Please try again.');
      toastRef.current?.show({
        type: 'error',
        title: 'Dashboard failed to load',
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

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchAll();
  }, [fetchAll]);

  if (loading) {
    return (
      <>
        <DashboardSkeleton />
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

  const today = todayISO();
  const upcoming = events.filter(
    (e) => e.status === 'published' && (e.end_date ?? e.event_date) >= today,
  );
  const canEditApplication = !org.is_verified && org.review_status === 'pending';

  return (
    <>
      <OrgLandscapeShell
        active="overview"
        title={org.name}
        subtitle="Organizer dashboard"
        badge={
          org.is_verified ? (
            <Pill label="Verified" icon="shield-checkmark" bg={PC.greenSoft} color={PC.green} border={PC.borderGreen} uppercase={false} />
          ) : (
            <Pill
              label={
                org.review_status === 'suspended'
                  ? 'Suspended'
                  : org.review_status === 'reverification'
                    ? 'Reverification required'
                    : org.review_status === 'rejected'
                      ? 'Application rejected'
                      : 'Pending review'
              }
              icon="time-outline"
              bg={PC.goldSoft}
              color={PC.gold}
              border={PC.borderGold}
              uppercase={false}
            />
          )
        }
        headerRight={
          canEditApplication ? (
            <HeaderButton
              icon="create-outline"
              label="Edit application"
              onPress={() => router.push('/organizations/BecomeOrganizer')}
            />
          ) : null
        }
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={PC.gold} />
        }
      >
        {!org.is_verified && (
          <Banner>
            {org.review_status === 'rejected'
              ? 'Your organizer application was not approved. Contact Saka support before applying again.'
              : org.review_status === 'suspended'
                ? 'Your organization is suspended and cannot publish events. Contact Saka support to request a review.'
                : org.review_status === 'reverification'
                  ? 'Your organization needs reverification before it can publish events. Contact Saka support with updated evidence.'
                  : 'Your organization application is awaiting manual review. You can save event drafts, but they will not be public until approved.'}
          </Banner>
        )}
        {org.is_verified && (org.probation_events_remaining ?? 0) > 0 && (
          <Banner>
            Your first three event submissions are reviewed by an admin and limited to 10 attendees each. This organization has {org.probation_events_remaining} probation event{org.probation_events_remaining === 1 ? '' : 's'} remaining.
          </Banner>
        )}

        <Grid columns={4} gap={SP.sm}>
          <StatCard label="Upcoming" value={stats?.upcomingCount ?? 0} />
          <StatCard label="Confirmed" value={stats?.totalAttendees ?? 0} />
          <StatCard label="Pending RSVPs" value={stats?.pendingCount ?? 0} accent={(stats?.pendingCount ?? 0) > 0 ? PC.gold : undefined} />
          <StatCard label="Drafts" value={stats?.draftCount ?? 0} />
        </Grid>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Upcoming</Text>
          <TouchableOpacity
            onPress={() => router.replace('/organizations/Events')}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel="View all events"
          >
            <Text style={styles.sectionLink}>
              {upcoming.length} event{upcoming.length === 1 ? '' : 's'} · View all
            </Text>
          </TouchableOpacity>
        </View>

        {upcoming.length === 0 ? (
          <EmptyState
            icon="calendar-clear-outline"
            title="No published events yet"
            hint="Create your first event and publish it once verified."
          />
        ) : (
          <Grid>
            {upcoming.slice(0, 6).map((event) => (
              <Card
                key={event.id}
                style={styles.eventCard}
                onPress={() =>
                  router.push({
                    pathname: '/organizations/EventDetail',
                    params: { eventId: event.id },
                  } as any)
                }
              >
                <View style={styles.eventHeader}>
                  <Text style={styles.eventTitle} numberOfLines={1}>
                    {event.title}
                  </Text>
                  <View style={styles.eventBadges}>
                    {(eventRsvpCounts[event.id]?.pending ?? 0) > 0 ? (
                      <Pill
                        label={`${eventRsvpCounts[event.id]?.pending ?? 0} pending`}
                        icon="time-outline"
                        bg={PC.goldSoft}
                        color={PC.gold}
                        border={PC.borderGold}
                        uppercase={false}
                      />
                    ) : null}
                    <Pill label="Open" bg={PC.greenSoft} color={PC.green} />
                  </View>
                </View>
                <MetaRow
                  icon="calendar-outline"
                  text={
                    event.end_date && event.end_date !== event.event_date
                      ? `${event.event_date} – ${event.end_date} · ${event.start_time}`
                      : `${event.event_date} · ${event.start_time}`
                  }
                />
                <MetaRow
                  icon="speedometer-outline"
                  text={`${event.difficulty} · capacity ${event.capacity ?? '∞'}`}
                />
              </Card>
            ))}
          </Grid>
        )}
      </OrgLandscapeShell>
      <Toast ref={toastRef} />
    </>
  );
}

function createStyles(PC: ReturnType<typeof useOrgUi>['PC']) {
  return StyleSheet.create({
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: SP.xs },
  sectionTitle: { color: PC.textPrimary, fontSize: FS.title - 1, fontWeight: '700' },
  sectionLink: { color: PC.gold, fontWeight: '700', fontSize: FS.small },

  eventCard: { gap: 5 },
  eventHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SP.sm },
  eventBadges: { flexDirection: 'row', alignItems: 'center', gap: SP.xs },
  eventTitle: { color: PC.textPrimary, fontSize: FS.base, fontWeight: '700', flex: 1 },
  });
}