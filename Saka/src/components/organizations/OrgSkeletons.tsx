import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import { Skeleton } from './Skeleton';
import {
  OrgLandscapeShell,
  Card,
  Grid,
  Block,
  Field,
  FormRow,
  useOrgUi,
  SP,
} from './OrgLandscapeShell';

/* Building blocks. Dimensions mirror the real components in OrgLandscapeShell so nothing shifts on load. */

function StatCardSkeleton() {
  const { PC } = useOrgUi();
  const styles = useMemo(() => createStyles(PC), [PC]);
  return (
    <View style={styles.stat}>
      <Skeleton width="55%" height={8} />
      <Skeleton width="40%" height={16} radius={5} />
    </View>
  );
}

function InfoRowSkeleton() {
  const { PC } = useOrgUi();
  const styles = useMemo(() => createStyles(PC), [PC]);
  return (
    <View style={styles.info}>
      <Skeleton width={22} height={22} radius={7} />
      <View style={styles.flex}>
        <Skeleton width="35%" height={8} />
        <Skeleton width="75%" height={11} style={{ marginTop: 5 }} />
      </View>
    </View>
  );
}

function EventCardSkeleton() {
  const { PC } = useOrgUi();
  const styles = useMemo(() => createStyles(PC), [PC]);
  return (
    <Card style={styles.eventCard}>
      <View style={styles.spaceBetween}>
        <Skeleton width="60%" height={12} />
        <Skeleton width={36} height={18} radius={6} />
      </View>
      <Skeleton width="75%" height={10} />
      <Skeleton width="55%" height={10} />
    </Card>
  );
}

const FieldSkeleton = ({ label, tall }: { label: string; tall?: boolean }) => (
  <Field label={label}>
    <Skeleton height={tall ? 76 : 38} radius={10} />
  </Field>
);

type BackProps = { onBack?: () => void };

/* Screens */

export function DashboardSkeleton() {
  const { PC } = useOrgUi();
  const styles = useMemo(() => createStyles(PC), [PC]);
  return (
    <OrgLandscapeShell active="overview" title="Overview" subtitle="Organizer dashboard">
      <Grid columns={4} gap={SP.sm}>
        {[0, 1, 2, 3].map((i) => (
          <StatCardSkeleton key={i} />
        ))}
      </Grid>
      <View style={styles.spaceBetween}>
        <Skeleton width={80} height={13} />
        <Skeleton width={50} height={10} />
      </View>
      <Grid>
        {[0, 1, 2, 3].map((i) => (
          <EventCardSkeleton key={i} />
        ))}
      </Grid>
    </OrgLandscapeShell>
  );
}

export function EventsListSkeleton({ onBack }: BackProps) {
  const { PC } = useOrgUi();
  const styles = useMemo(() => createStyles(PC), [PC]);
  return (
    <OrgLandscapeShell
      active="events"
      onBack={onBack}
      backLabel="Overview"
      title="Events"
      tabs={[
        { id: 'all', label: 'All' },
        { id: 'draft', label: 'Drafts' },
        { id: 'published', label: 'Published' },
        { id: 'cancelled', label: 'Cancelled' },
      ]}
      activeTab="all"
    >
      <Card padded={false} style={styles.table}>
        {[0, 1, 2, 3, 4, 5, 6].map((i, _, a) => (
          <View key={i} style={[styles.row, i === a.length - 1 && { borderBottomWidth: 0 }]}>
            <View style={styles.flex}>
              <Skeleton width="50%" height={12} />
              <Skeleton width="78%" height={10} style={{ marginTop: 5 }} />
            </View>
            <Skeleton width={96} height={12} />
            <Skeleton width={78} height={18} radius={6} />
            <Skeleton width={12} height={12} radius={6} />
          </View>
        ))}
      </Card>
    </OrgLandscapeShell>
  );
}

/** One skeleton for the event workspace (Details tab). */
export function EventDetailSkeleton({ onBack }: BackProps) {
  return (
    <OrgLandscapeShell
      active="events"
      onBack={onBack}
      backLabel="Events"
      title="Event"
      badge={<Skeleton width={64} height={18} radius={6} />}
      tabs={[
        { id: 'details', label: 'Details' },
        { id: 'attendees', label: 'Attendees' },
      ]}
      activeTab="details"
    >
      <Grid columns={3} gap={SP.sm}>
        {[0, 1, 2].map((i) => (
          <StatCardSkeleton key={i} />
        ))}
      </Grid>
      <Grid>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <InfoRowSkeleton key={i} />
        ))}
      </Grid>
      <Block label="DESCRIPTION">
        <Skeleton height={11} />
        <Skeleton height={11} />
        <Skeleton width="60%" height={11} />
      </Block>
    </OrgLandscapeShell>
  );
}

export function ProfileSkeleton({ onBack }: BackProps) {
  return (
    <OrgLandscapeShell
      active="profile"
      onBack={onBack}
      title="Profile"
      subtitle="Organization"
      badge={<Skeleton width={110} height={18} radius={6} />}
    >
      <FormRow>
        <FieldSkeleton label="NAME" />
        <FieldSkeleton label="SLUG (READ-ONLY)" />
      </FormRow>
      <FieldSkeleton label="DESCRIPTION" tall />
      <FormRow>
        <FieldSkeleton label="CONTACT EMAIL" />
        <FieldSkeleton label="PHONE" />
      </FormRow>
      <FormRow>
        <FieldSkeleton label="WEBSITE" />
        <FieldSkeleton label="LOGO URL" />
      </FormRow>
    </OrgLandscapeShell>
  );
}

/** For OrgCreateEvent's initial org lookup. Generic form. */
export function CreateEventSkeleton({ onBack }: BackProps) {
  return (
    <OrgLandscapeShell
      active="events"
      onBack={onBack}
      backLabel="Back"
      title="New event"
      subtitle="Create a hiking event"
    >
      <FormRow>
        <FieldSkeleton label="EVENT TITLE" />
        <FieldSkeleton label="MOUNTAIN" />
      </FormRow>
      <FieldSkeleton label="DESCRIPTION" tall />
      <FormRow>
        <FieldSkeleton label="DATE" />
        <FieldSkeleton label="START TIME" />
      </FormRow>
    </OrgLandscapeShell>
  );
}

function createStyles(PC: ReturnType<typeof useOrgUi>['PC']) {
  return StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  spaceBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SP.sm },
  stat: {
    backgroundColor: PC.bgPanel,
    borderRadius: PC.radiusControl,
    borderWidth: 1,
    borderColor: PC.borderSoft,
    paddingVertical: 7,
    paddingHorizontal: 9,
    gap: 6,
  },
  info: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: PC.bgPanel,
    borderRadius: PC.radiusControl,
    borderWidth: 1,
    borderColor: PC.borderSoft,
    paddingVertical: 7,
    paddingHorizontal: SP.md,
  },
  eventCard: { gap: 7 },
  table: { overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SP.md,
    minHeight: 42,
    paddingHorizontal: SP.md,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: PC.borderSubtle,
  },
  });
}