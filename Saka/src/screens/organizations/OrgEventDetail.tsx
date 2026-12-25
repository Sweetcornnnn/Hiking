import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  organizationService,
  type Organization,
  type HikingEvent,
  type EventAttendee,
  type EventStatus,
} from '../../services/organizationService';
import { mountainService, type Mountain } from '../../services/mountainService';
import { useRequireOrganization } from '../../hooks/useRoleGuard';
import {
  OrgLandscapeShell,
  HeaderButton,
  ConfirmModal,
  CenteredState,
  Banner,
  Card,
  Chip,
  EmptyState,
  StatusPill,
  StatCard,
  InfoRow,
  Block,
  Grid,
  useOrgUi,
  SP,
  FS,
} from '../../components/organizations/OrgLandscapeShell';
import { EventDetailSkeleton } from '../../components/organizations/OrgSkeletons';
import Toast, { type ToastHandle } from '../../components/Toast';

type WorkspaceTab = 'details' | 'attendees';
type StatusFilter = 'all' | 'pending' | 'confirmed' | 'waitlist' | 'cancelled';

const FILTERS: { id: StatusFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'waitlist', label: 'Waitlist' },
  { id: 'cancelled', label: 'Cancelled' },
];

/**
 * Event workspace: Details + Attendees in one screen (replaces the separate Attendees route).
 * Deep link to the attendee list with ?tab=attendees.
 */
export default function OrgEventDetail() {
  const { PC } = useOrgUi();
  const styles = useMemo(() => createStyles(PC), [PC]);
  useRequireOrganization();
  const router = useRouter();
  const { eventId, tab: tabParam, createdStatus, createdReviewStatus } = useLocalSearchParams<{
    eventId?: string;
    tab?: string;
    createdStatus?: string;
    createdReviewStatus?: string;
  }>();

  const [tab, setTab] = useState<WorkspaceTab>(tabParam === 'attendees' ? 'attendees' : 'details');
  const [org, setOrg] = useState<Organization | null>(null);
  const [event, setEvent] = useState<HikingEvent | null>(null);
  const [mountain, setMountain] = useState<Mountain | null>(null);
  const [counts, setCounts] = useState({ confirmed: 0, pending: 0, waitlist: 0, total: 0 });
  const [attendees, setAttendees] = useState<EventAttendee[]>([]);
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [busyRsvpId, setBusyRsvpId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [working, setWorking] = useState(false);
  const [deleteConfirmVisible, setDeleteConfirmVisible] = useState(false);
  const [cancelConfirmVisible, setCancelConfirmVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toastRef = useRef<ToastHandle>(null);
  const creationNoticeShown = useRef(false);

  const goEvents = useCallback(() => router.replace('/organizations/Events'), [router]);

  const fetchAll = useCallback(async () => {
    if (!eventId) {
      setError('Missing event id');
      setLoading(false);
      return;
    }

    setError(null);
    try {
      const [organization, evt, list] = await Promise.all([
        organizationService.getMyOrganization(),
        organizationService.getEventById(eventId),
        organizationService.getEventAttendees(eventId),
      ]);

      if (!organization) {
        router.replace('/organizations/BecomeOrganizer');
        return;
      }
      if (!evt) {
        setError('Event not found');
        return;
      }
      setOrg(organization);
      setEvent(evt);
      setAttendees(list);

      const cached = mountainService.getCachedMountainById(evt.mountain_id);
      if (cached) {
        setMountain(cached);
      } else {
        const fresh = await mountainService.fetchMountainById(evt.mountain_id);
        setMountain(fresh);
      }

      const map = await organizationService.getEventRsvpCounts([evt.id]);
      setCounts(map[evt.id] ?? { confirmed: 0, pending: 0, waitlist: 0, total: 0 });
    } catch (e: any) {
      console.error('[OrgEventDetail] Failed to load event:', e);
      setError('Unable to load this event. Please try again.');
      toastRef.current?.show({
        type: 'error',
        title: 'Event failed to load',
        message: e?.message ?? 'Please try again.',
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [eventId, router]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    if (creationNoticeShown.current || !createdStatus) return;
    creationNoticeShown.current = true;
    toastRef.current?.show({
      type: 'success',
      title: createdReviewStatus === 'pending'
        ? 'Submitted for admin review'
        : createdStatus === 'draft'
          ? 'Draft saved'
          : 'Event created',
      message: createdReviewStatus === 'pending'
        ? 'The event will be published only after admin approval.'
        : createdStatus === 'draft'
          ? 'Your event is saved as a draft.'
          : 'Your event has been published.',
    });
  }, [createdReviewStatus, createdStatus]);

  const isVerified = org?.is_verified === true;
  const isAwaitingEventReview = event?.organization_review_status === 'pending';

  // ── Attendee data (guest-count based, as before) ──
  const filtered = useMemo(
    () => (filter === 'all' ? attendees : attendees.filter((a) => a.status === filter)),
    [attendees, filter],
  );

  const attendeeCounts = useMemo(() => {
    const c = { pending: 0, confirmed: 0, waitlist: 0, cancelled: 0, checkedIn: 0 };
    for (const a of attendees) {
      if (a.status === 'confirmed') c.confirmed += a.guest_count;
      else if (a.status === 'pending') c.pending += a.guest_count;
      else if (a.status === 'waitlist') c.waitlist += a.guest_count;
      else if (a.status === 'cancelled') c.cancelled += a.guest_count;
      if (a.checked_in) c.checkedIn += a.guest_count;
    }
    return c;
  }, [attendees]);

  const handleToggleArrival = async (a: EventAttendee) => {
    setBusyRsvpId(a.rsvp_id);
    try {
      const { error: e } = await organizationService.toggleRsvpCheckIn(a.rsvp_id, !a.checked_in);
      if (e) {
        toastRef.current?.show({ type: 'error', title: 'Attendance update failed', message: e });
        return;
      }
      setAttendees((prev) =>
        prev.map((r) => (r.rsvp_id === a.rsvp_id ? { ...r, checked_in: !r.checked_in } : r)),
      );
      toastRef.current?.show({
        type: 'success',
        title: a.checked_in ? 'Arrival mark removed' : 'Attendee marked as arrived',
        message: a.checked_in
          ? 'The attendee is no longer marked as arrived.'
          : 'The attendee is marked as arrived.',
      });
    } catch (err) {
      toastRef.current?.show({
        type: 'error',
        title: 'Attendance update failed',
        message: err instanceof Error ? err.message : 'Unable to update attendance.',
      });
    } finally {
      setBusyRsvpId(null);
    }
  };

  const handleSetRsvpStatus = async (a: EventAttendee, status: string) => {
    setBusyRsvpId(a.rsvp_id);
    try {
      const { error: e } = await organizationService.updateRsvpStatus(a.rsvp_id, status);
      if (e) {
        toastRef.current?.show({ type: 'error', title: 'Attendee update failed', message: e });
        return;
      }
      setAttendees((prev) => prev.map((r) => (r.rsvp_id === a.rsvp_id ? { ...r, status } : r)));
      const statusLabel = status === 'confirmed'
        ? 'confirmed'
        : status === 'waitlist'
          ? 'moved to the waitlist'
          : status === 'cancelled'
            ? 'cancelled'
            : 'updated';
      toastRef.current?.show({
        type: 'success',
        title: 'Attendee updated',
        message: `The attendee was ${statusLabel}.`,
      });
    } catch (err) {
      toastRef.current?.show({
        type: 'error',
        title: 'Attendee update failed',
        message: err instanceof Error ? err.message : 'Unable to update the attendee.',
      });
    } finally {
      setBusyRsvpId(null);
    }
  };

  // ── Event status actions ──
  const handleSetStatus = async (status: EventStatus) => {
    if (!event) return;
    if (status === 'published' && isAwaitingEventReview) {
      toastRef.current?.show({
        type: 'warning',
        title: 'Review pending',
        message: 'This event is waiting for admin review before it can be published.',
      });
      return;
    }
    if (status === 'published' && !isVerified) {
      toastRef.current?.show({
        type: 'warning',
        title: 'Verification required',
        message: 'Your organization must be verified before publishing events.',
      });
      return;
    }
    setWorking(true);
    try {
      const { error: e, status: savedStatus, reviewStatus } =
        await organizationService.updateEventStatus(event.id, status);
      if (e) {
        toastRef.current?.show({ type: 'error', title: 'Update failed', message: e });
        return;
      }
      toastRef.current?.show({
        type: 'success',
        title: reviewStatus === 'pending'
          ? 'Submitted for admin review'
          : savedStatus === 'published'
            ? 'Event published'
            : savedStatus === 'draft'
              ? 'Event moved to drafts'
              : 'Event cancelled',
        message: reviewStatus === 'pending'
          ? 'The event will be published only after admin approval.'
          : savedStatus === 'published'
            ? 'Your event is now visible to hikers.'
            : savedStatus === 'draft'
              ? 'Your event is no longer published.'
              : 'Hikers can no longer join this event.',
      });
      await fetchAll();
    } catch (err) {
      toastRef.current?.show({
        type: 'error',
        title: 'Update failed',
        message: err instanceof Error ? err.message : 'Unable to update the event.',
      });
    } finally {
      setWorking(false);
    }
  };

  const confirmCancel = () => {
    if (working) return;
    setCancelConfirmVisible(false);
    void handleSetStatus('cancelled');
  };

  const confirmDelete = async () => {
    if (!event || working) return;
    setWorking(true);
    try {
      const { error: e } = await organizationService.deleteEvent(event.id);
      if (e) {
        setDeleteConfirmVisible(false);
        toastRef.current?.show({ type: 'error', title: 'Delete failed', message: e });
        return;
      }
      setDeleteConfirmVisible(false);
      router.replace({
        pathname: '/organizations/Events',
        params: { notice: 'event-deleted' },
      } as any);
    } catch (err) {
      setDeleteConfirmVisible(false);
      toastRef.current?.show({
        type: 'error',
        title: 'Delete failed',
        message: err instanceof Error ? err.message : 'Unable to delete the event.',
      });
    } finally {
      setWorking(false);
    }
  };

  if (loading) {
    return (
      <>
        <EventDetailSkeleton onBack={goEvents} />
        <Toast ref={toastRef} />
      </>
    );
  }
  if (error || !event) {
    return (
      <>
        <CenteredState
          message={error ?? 'Event not found'}
          actionLabel="Back to events"
          onAction={goEvents}
        />
        <Toast ref={toastRef} />
      </>
    );
  }

  const attendeeTotal = counts.confirmed + counts.pending + counts.waitlist;

  // Header actions depend on the event's status. Destructive ones confirm in a popup.
  const headerActions =
    event.status === 'draft' ? (
      <>
        <HeaderButton
          icon="trash-outline"
          label="Delete"
          variant="danger"
          disabled={working}
          onPress={() => setDeleteConfirmVisible(true)}
        />
        <HeaderButton
          icon={isAwaitingEventReview ? 'time-outline' : isVerified ? 'rocket-outline' : 'lock-closed-outline'}
          label={isAwaitingEventReview ? 'Review pending' : isVerified ? 'Publish' : 'Publish locked'}
          variant="primary"
          loading={working}
          disabled={!isVerified || isAwaitingEventReview || working}
          onPress={() => handleSetStatus('published')}
        />
      </>
    ) : event.status === 'published' ? (
      <>
        <HeaderButton
          icon="close-circle-outline"
          label="Cancel event"
          variant="danger"
          disabled={working}
          onPress={() => setCancelConfirmVisible(true)}
        />
        <HeaderButton
          icon="arrow-undo-outline"
          label="Back to draft"
          disabled={working}
          onPress={() => handleSetStatus('draft')}
        />
      </>
    ) : event.status === 'cancelled' || event.status === 'completed' ? (
      <HeaderButton
        icon="trash-outline"
        label="Delete"
        variant="danger"
        disabled={working}
        onPress={() => setDeleteConfirmVisible(true)}
      />
    ) : null;

  return (
    <>
      <OrgLandscapeShell
        active="events"
        onBack={goEvents}
        backLabel="Events"
        title={event.title}
        subtitle={mountain?.name}
        badge={<StatusPill status={event.status} />}
        headerRight={headerActions}
        tabs={[
          { id: 'details', label: 'Details' },
          { id: 'attendees', label: 'Attendees', count: attendeeTotal },
        ]}
        activeTab={tab}
        onTabChange={(id) => setTab(id as WorkspaceTab)}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={PC.gold} />
        }
      >
        {tab === 'details' ? (
          <>
            {isAwaitingEventReview && event.status === 'draft' ? (
              <Banner>This event is waiting for admin review before publication.</Banner>
            ) : !isVerified && event.status === 'draft' ? (
              <Banner>Awaiting admin verification — publishing is locked for now.</Banner>
            ) : null}

            <Grid columns={3} gap={SP.sm}>
              <StatCard label="Attending" value={counts.confirmed} sub={` / ${event.capacity ?? '∞'}`} />
              <StatCard label="Pending confirmation" value={counts.pending} accent={counts.pending > 0 ? PC.gold : undefined} />
              <StatCard label="Waitlist" value={counts.waitlist} />
            </Grid>

            <Grid>
              <InfoRow icon="trail-sign-outline" label="Mountain" value={mountain?.name ?? '—'} />
              <InfoRow
                icon="calendar-outline"
                label="When"
                value={`${event.end_date && event.end_date !== event.event_date
                  ? `${event.event_date} – ${event.end_date}`
                  : event.event_date} · ${event.start_time}${event.end_time ? `–${event.end_time}` : event.duration_hours ? ` · ${event.duration_hours}h` : ''}`}
              />
              <InfoRow icon="location-outline" label="Meeting point" value={event.meeting_point} />
              <InfoRow icon="speedometer-outline" label="Difficulty" value={event.difficulty} />
              <InfoRow icon="eye-outline" label="Visibility" value="Public — shown to all hikers" />
              <InfoRow
                icon="walk-outline"
                label="Walk-ins"
                value={event.allow_walkins ? 'Allowed' : 'Not allowed'}
              />
            </Grid>

            {event.description ? (
              <Block label="DESCRIPTION">
                <Text style={styles.blockText}>{event.description}</Text>
              </Block>
            ) : null}
            {event.safety_notes ? (
              <Block label="SAFETY NOTES">
                <Text style={styles.blockText}>{event.safety_notes}</Text>
              </Block>
            ) : null}
            {event.required_gear ? (
              <Block label="REQUIRED GEAR">
                <Text style={styles.blockText}>{event.required_gear}</Text>
              </Block>
            ) : null}
          </>
        ) : (
          <>
            <Grid columns={5} gap={SP.sm}>
              <StatCard label="Pending" value={attendeeCounts.pending} accent={PC.gold} />
              <StatCard label="Confirmed" value={attendeeCounts.confirmed} accent={PC.green} />
              <StatCard label="Waitlist" value={attendeeCounts.waitlist} accent={PC.gold} />
              <StatCard label="Arrived" value={attendeeCounts.checkedIn} accent={PC.gold} />
              <StatCard label="Cancelled" value={attendeeCounts.cancelled} accent={PC.danger} />
            </Grid>

            <View style={styles.filtersWrap}>
              {FILTERS.map((f) => (
                <Chip
                  key={f.id}
                  label={f.id === 'pending' && attendeeCounts.pending > 0
                    ? `Pending (${attendeeCounts.pending})`
                    : f.label}
                  active={filter === f.id}
                  onPress={() => setFilter(f.id)}
                />
              ))}
            </View>

            {filtered.length === 0 ? (
              <EmptyState
                icon="people-outline"
                title={`No attendees${filter !== 'all' ? ` (${filter})` : ''}`}
                hint={
                  filter === 'all'
                    ? 'When hikers RSVP, they’ll show up here.'
                    : 'Try a different filter.'
                }
              />
            ) : (
              <Card padded={false} style={styles.table}>
                {filtered.map((a, i) => {
                  const name = a.full_name || a.email || 'Unknown hiker';
                  const initials = name
                    .split(' ')
                    .map((p) => p[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase();
                  const busy = busyRsvpId === a.rsvp_id;

                  return (
                    <View
                      key={a.rsvp_id}
                      style={[styles.row, i === filtered.length - 1 && { borderBottomWidth: 0 }]}
                    >
                      <View style={styles.avatar}>
                        <Text style={styles.avatarText}>{initials}</Text>
                      </View>

                      <View style={styles.who}>
                        <Text style={styles.attendeeName} numberOfLines={1}>{name}</Text>
                        <Text style={styles.attendeeMeta} numberOfLines={1}>
                          {a.email ?? 'No email'}
                          {a.contact_number ? ` · ${a.contact_number}` : ''}
                        </Text>
                      </View>

                      <View style={styles.guestPill}>
                        <Ionicons name="people-outline" size={11} color={PC.textSecondary} />
                        <Text style={styles.guestPillText}>{a.guest_count}</Text>
                      </View>

                      <StatusPill status={a.status} />

                      <View style={styles.actions}>
                        {(a.status === 'pending' || a.status === 'waitlist') && (
                          <ActionButton icon="checkmark" label="Confirm" color={PC.green} disabled={busy}
                            onPress={() => handleSetRsvpStatus(a, 'confirmed')} />
                        )}
                        {(a.status === 'confirmed' || a.status === 'pending') && (
                          <ActionButton icon="hourglass-outline" label="Waitlist" color={PC.gold} disabled={busy}
                            onPress={() => handleSetRsvpStatus(a, 'waitlist')} />
                        )}
                        {a.status !== 'cancelled' && (
                          <ActionButton icon="close" label="Cancel" color={PC.danger} disabled={busy}
                            onPress={() => handleSetRsvpStatus(a, 'cancelled')} />
                        )}
                        {a.status === 'cancelled' && (
                          <ActionButton icon="refresh" label="Restore" color={PC.green} disabled={busy}
                            onPress={() => handleSetRsvpStatus(a, 'confirmed')} />
                        )}
                        {a.status === 'confirmed' && (
                          <ActionButton
                            icon={a.checked_in ? 'checkmark-circle' : 'ellipse-outline'}
                            label={a.checked_in ? 'Arrived' : 'Mark arrived'}
                            color={a.checked_in ? PC.onAccent : PC.textSecondary}
                            filled={a.checked_in}
                            loading={busy}
                            disabled={busy}
                            onPress={() => handleToggleArrival(a)}
                          />
                        )}
                      </View>
                    </View>
                  );
                })}
              </Card>
            )}
          </>
        )}
      </OrgLandscapeShell>

      <ConfirmModal
        visible={cancelConfirmVisible}
        onClose={() => setCancelConfirmVisible(false)}
        title="Cancel this event?"
        icon="close-circle-outline"
        message={`“${event.title}” will be marked as cancelled and hikers will no longer be able to join. The event and its attendee records will remain available.`}
        cancelLabel="Keep event"
        confirmLabel={working ? 'Cancelling…' : 'Cancel event'}
        loading={working}
        onConfirm={confirmCancel}
      />
      <ConfirmModal
        visible={deleteConfirmVisible}
        onClose={() => setDeleteConfirmVisible(false)}
        title={`Delete ${event.status === 'draft' ? 'draft' : 'event'}?`}
        icon="trash-outline"
        message={`“${event.title}” will be permanently removed. This action cannot be undone.`}
        cancelLabel="Keep event"
        confirmLabel={working ? 'Deleting…' : 'Delete'}
        loading={working}
        onConfirm={() => void confirmDelete()}
      />
      <Toast ref={toastRef} />
    </>
  );
}

/** Compact pill action for attendee rows. */
function ActionButton({
  icon,
  label,
  color,
  onPress,
  disabled,
  loading,
  filled,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  color: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  filled?: boolean;
}) {
  const { PC } = useOrgUi();
  const styles = useMemo(() => createStyles(PC), [PC]);
  return (
    <TouchableOpacity
      style={[styles.actionBtn, filled && styles.actionBtnFilled, disabled && !loading && styles.actionBtnDisabled]}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.8}
      hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
    >
      {loading ? (
        <ActivityIndicator size="small" color={filled ? PC.onAccent : PC.gold} />
      ) : (
        <>
          <Ionicons name={icon} size={12} color={color} />
          <Text style={[styles.actionText, { color }]}>{label}</Text>
        </>
      )}
    </TouchableOpacity>
  );
}

function createStyles(PC: ReturnType<typeof useOrgUi>['PC']) {
  return StyleSheet.create({
  blockText: { color: PC.textBody, fontSize: FS.base, lineHeight: 19 },
  filtersWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },

  table: { overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SP.md,
    rowGap: SP.sm,
    paddingHorizontal: SP.md,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: PC.borderSubtle,
  },
  avatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: PC.goldSoft,
    borderWidth: 1,
    borderColor: PC.borderGold,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: { color: PC.gold, fontWeight: '800', fontSize: FS.small },
  who: { flex: 1, minWidth: 120 },
  attendeeName: { color: PC.textPrimary, fontSize: FS.base, fontWeight: '700' },
  attendeeMeta: { color: PC.textMuted, fontSize: FS.small, marginTop: 1 },

  guestPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PC.bgSubtle,
    paddingHorizontal: 7,
    height: 18,
    borderRadius: 6,
  },
  guestPillText: { color: PC.textSecondary, fontSize: FS.small, fontWeight: '700' },

  actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5 },
  actionBtn: {
    minHeight: 26,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: PC.borderCtrl,
    backgroundColor: PC.bgSubtle,
  },
  actionBtnFilled: { backgroundColor: PC.green, borderColor: PC.green },
  actionBtnDisabled: { opacity: 0.4 },
  actionText: { fontSize: FS.small, fontWeight: '700' },
  });
}