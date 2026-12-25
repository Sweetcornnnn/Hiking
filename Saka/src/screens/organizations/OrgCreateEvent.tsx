import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import {
  organizationService,
  type Organization,
  type EventStatus,
} from '../../services/organizationService';
import { mountainService, type Mountain } from '../../services/mountainService';
import { fetchMeetingPoints } from '../../services/viewpointService';
import { useRequireOrganization } from '../../hooks/useRoleGuard';
import { isISODate } from '../../utils/dateRange';
import {
  DatePickerModal,
  TimePickerModal,
  formatDisplayDate,
  formatDisplayTime,
  todayISO,
} from '../../components/PickerModals';
import {
  OrgLandscapeShell,
  HeaderButton,
  CenteredState,
  Banner,
  Field,
  FormInput,
  FormRow,
  SelectField,
  Chip,
  PickerModal,
  useOrgUi,
  SP,
  FS,
} from '../../components/organizations/OrgLandscapeShell';
import { CreateEventSkeleton } from '../../components/organizations/OrgSkeletons';
import Toast, { type ToastHandle } from '../../components/Toast';

const DIFFICULTIES = ['Easy', 'Moderate', 'Hard', 'Expert'] as const;

const OTHER_MEETING_POINT = '__other__';

const isDateLike = (v: string) => isISODate(v);
const isTimeLike = (v: string) => /^\d{2}:\d{2}$/.test(v);

export default function OrgCreateEvent() {
  const { PC } = useOrgUi();
  const styles = useMemo(() => createStyles(PC), [PC]);
  const router = useRouter();
  useRequireOrganization();

  const [org, setOrg] = useState<Organization | null>(null);
  const [orgLoading, setOrgLoading] = useState(true);
  const [mountains, setMountains] = useState<Mountain[]>([]);
  const [meetingPointOptions, setMeetingPointOptions] = useState<string[]>([]);

  // Form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [mountainId, setMountainId] = useState<string | null>(null);
  const [mountainPickerOpen, setMountainPickerOpen] = useState(false);
  const [meetingPointPickerOpen, setMeetingPointPickerOpen] = useState(false);
  const [date, setDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [time, setTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [meetingPoint, setMeetingPoint] = useState('');
  const [customMeetingPoint, setCustomMeetingPoint] = useState(false);
  const [activePicker, setActivePicker] = useState<'date' | 'endDate' | 'start' | 'end' | null>(null);
  const [difficulty, setDifficulty] = useState<(typeof DIFFICULTIES)[number]>('Moderate');
  const [capacity, setCapacity] = useState('');
  const [allowWalkins, setAllowWalkins] = useState(false);
  const [safetyNotes, setSafetyNotes] = useState('');
  const [requiredGear, setRequiredGear] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const toastRef = useRef<ToastHandle>(null);

  const selectedMountain = useMemo(
    () => mountains.find((m) => m.id === mountainId) ?? null,
    [mountains, mountainId]
  );

  useEffect(() => {
    let mounted = true;
    if (!mountainId) {
      setMeetingPointOptions([]);
      setMeetingPoint('');
      setCustomMeetingPoint(false);
      return;
    }

    fetchMeetingPoints(mountainId, selectedMountain?.name, selectedMountain?.viewpoints).then((points) => {
      if (mounted) setMeetingPointOptions(points);
    });
    setMeetingPoint('');
    setCustomMeetingPoint(false);
    return () => {
      mounted = false;
    };
  }, [mountainId, selectedMountain]);

  // Load org + mountains
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const organization = await organizationService.getMyOrganization();
        if (!mounted) return;
        if (!organization) {
          router.replace('/organizations/BecomeOrganizer');
          return;
        }
        setOrg(organization);

        const cached = mountainService.getCachedMountains();
        const list = cached.length > 0 ? cached : await mountainService.fetchMountains();
        if (!mounted) return;
        setMountains(list);
      } catch (e: any) {
        if (mounted) {
          console.error('[OrgCreateEvent] Failed to load form data:', e);
          setLoadError('Unable to load event form data. Please try again.');
          toastRef.current?.show({
            type: 'error',
            title: 'Event form failed to load',
            message: e?.message ?? 'Please try again.',
          });
        }
      } finally {
        if (mounted) setOrgLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [router]);

  const isVerified = org?.is_verified === true;

  const validation = (): string | null => {
    if (!title.trim() || title.trim().length < 3) return 'Title must be at least 3 characters';
    if (!mountainId) return 'Please select a mountain';
    if (!isDateLike(date)) return 'Date must be in YYYY-MM-DD format';
    if (date < todayISO()) return 'Date must be today or later';
    if (endDate) {
      if (!isDateLike(endDate)) return 'End date must be in YYYY-MM-DD format';
      if (endDate < date) return 'End date cannot be before start date';
    }
    if (!isTimeLike(time)) return 'Choose a start time';
    if (!isTimeLike(endTime)) return 'Choose an end time';
    if (time === endTime && (!endDate || endDate === date)) {
      return 'End time must be different from start time';
    }
    if (endDate === date && endTime <= time) {
      return 'For an overnight event, choose an end date after the start date';
    }
    if (!meetingPoint.trim()) return 'Meeting point is required';
    if (capacity && (Number.isNaN(Number(capacity)) || Number(capacity) < 1)) {
      return 'Capacity must be at least 1';
    }
    return null;
  };

  const handleSave = async (status: EventStatus) => {
    if (!org) return;
    if (status === 'published' && !isVerified) {
      toastRef.current?.show({
        type: 'warning',
        title: 'Verification required',
        message: 'Your organization must be verified before publishing. Save as draft instead.',
      });
      return;
    }

    if (
      status === 'published' &&
      (org.probation_events_remaining ?? 0) > 0 &&
      (!capacity ||
        !Number.isInteger(Number(capacity)) ||
        Number(capacity) < 1 ||
        Number(capacity) > 10)
    ) {
      toastRef.current?.show({
        type: 'warning',
        title: 'Probation capacity limit',
        message: 'Your first three approved events require admin review and are limited to 10 attendees. Set a capacity between 1 and 10.',
      });
      return;
    }

    const v = validation();
    if (v) {
      toastRef.current?.show({ type: 'warning', title: 'Check event details', message: v });
      return;
    }

    setSubmitting(true);
    try {
      const {
        eventId,
        status: savedStatus,
        reviewStatus,
        error: createErr,
      } = await organizationService.createEvent({
        organization_id: org.id,
        mountain_id: mountainId!,
        title: title.trim(),
        description: description.trim() || undefined,
        event_date: date,
        end_date: endDate || null,
        start_time: time,
        end_time: endTime,
        meeting_point: meetingPoint.trim(),
        difficulty,
        duration_hours: durationFromRange(date, time, endDate || date, endTime),
        capacity: capacity ? Number(capacity) : null,
        allow_walkins: allowWalkins,
        status,
        safety_notes: safetyNotes.trim() || undefined,
        required_gear: requiredGear.trim() || undefined,
      });

      if (createErr || !eventId) {
        toastRef.current?.show({
          type: 'error',
          title: 'Could not create event',
          message: createErr ?? 'Failed to create event',
        });
        return;
      }

      router.replace({
        pathname: '/organizations/EventDetail',
        params: {
          eventId,
          createdStatus: savedStatus ?? status,
          createdReviewStatus: reviewStatus ?? '',
        },
      } as any);
    } catch (error) {
      toastRef.current?.show({
        type: 'error',
        title: 'Could not create event',
        message: error instanceof Error ? error.message : 'Failed to create event',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (orgLoading) {
    return (
      <>
        <CreateEventSkeleton onBack={() => router.back()} />
        <Toast ref={toastRef} />
      </>
    );
  }
  if (!org) {
    return loadError ? (
      <>
        <CenteredState message={loadError} actionLabel="Back" onAction={() => router.back()} />
        <Toast ref={toastRef} />
      </>
    ) : null;
  }

  return (
    <>
      <OrgLandscapeShell
        active="events"
        onBack={() => router.back()}
        backLabel="Back"
        title="New event"
        subtitle="Create a hiking event"
        headerRight={
          <>
            <HeaderButton
              icon="save-outline"
              label="Save draft"
              disabled={submitting}
              onPress={() => handleSave('draft')}
            />
            <HeaderButton
              icon={isVerified ? 'rocket-outline' : 'lock-closed-outline'}
              label={isVerified ? 'Publish' : 'Publish locked'}
              variant="primary"
              loading={submitting}
              disabled={submitting || !isVerified}
              onPress={() => handleSave('published')}
            />
          </>
        }
      >
        {!isVerified && (
          <Banner>
            Not verified yet — you can save drafts, but publishing is locked until an admin
            approves you.
          </Banner>
        )}
        {loadError && <Banner tone="error">{loadError}</Banner>}

        {/* Title + mountain */}
        <FormRow>
          <Field label="EVENT TITLE">
            <FormInput
              value={title}
              onChangeText={setTitle}
              placeholder="Sunrise Ridge Hike"
              editable={!submitting}
            />
          </Field>
          <Field label="MOUNTAIN">
            <SelectField
              icon={selectedMountain ? 'trail-sign-outline' : 'add-circle-outline'}
              text={
                selectedMountain
                  ? `${selectedMountain.name} · ${selectedMountain.difficulty}`
                  : 'Select a mountain'
              }
              selected={!!selectedMountain}
              disabled={submitting}
              onPress={() => setMountainPickerOpen(true)}
            />
          </Field>
        </FormRow>

        <Field label="DESCRIPTION">
          <FormInput
            value={description}
            onChangeText={setDescription}
            placeholder="A moderate 6-hour ridge hike with a sunrise summit."
            multiline
            editable={!submitting}
          />
        </Field>

        {/* Date and times use the shared styled pickers instead of manual text entry. */}
        <FormRow>
          <Field label="DATE">
            <SelectField
              icon="calendar-outline"
              text={date ? formatDisplayDate(date) : 'Event Date'}
              selected={!!date}
              disabled={submitting}
              onPress={() => setActivePicker('date')}
            />
          </Field>
          <Field label="END DATE">
            <SelectField
              icon="calendar-outline"
              text={endDate ? formatDisplayDate(endDate) : 'Same day'}
              selected={!!endDate}
              disabled={submitting}
              onPress={() => setActivePicker('endDate')}
            />
          </Field>
          <Field label="START TIME">
            <SelectField
              icon="time-outline"
              text={time ? formatDisplayTime(time) : 'Starting time'}
              selected={!!time}
              disabled={submitting}
              onPress={() => setActivePicker('start')}
            />
          </Field>
          <Field label="END TIME">
            <SelectField
              icon="time-outline"
              text={endTime ? formatDisplayTime(endTime) : 'Ending time'}
              selected={!!endTime}
              disabled={submitting}
              onPress={() => setActivePicker('end')}
            />
          </Field>
        </FormRow>

        {/* Meeting point + capacity */}
        <FormRow weights={[2, 1]}>
          <Field label="MEETING POINT">
            <SelectField
              icon="location-outline"
              text={customMeetingPoint
                ? 'Other location'
                : meetingPoint || (mountainId ? 'Choose a meeting point' : 'Select a mountain first')}
              selected={!!meetingPoint}
              disabled={submitting}
              onPress={() => {
                if (!mountainId) {
                  setMountainPickerOpen(true);
                  return;
                }
                setMeetingPointPickerOpen(true);
              }}
            />
            {customMeetingPoint && (
              <FormInput
                value={meetingPoint}
                onChangeText={setMeetingPoint}
                placeholder="Enter the meeting location"
                editable={!submitting}
              />
            )}
          </Field>
          <Field label={(org?.probation_events_remaining ?? 0) > 0 ? 'CAPACITY (MAX 10 DURING PROBATION)' : 'CAPACITY'}>
            <FormInput
              value={capacity}
              onChangeText={setCapacity}
              placeholder="20"
              keyboardType="numeric"
              editable={!submitting}
            />
          </Field>
        </FormRow>

        {/* Difficulty */}
        <Field label="DIFFICULTY">
          <View style={styles.chipRow}>
            {DIFFICULTIES.map((d) => (
              <Chip
                key={d}
                label={d}
                active={difficulty === d}
                disabled={submitting}
                onPress={() => setDifficulty(d)}
              />
            ))}
          </View>
        </Field>

        {/* Walk-in option */}
        <FormRow>
          <ToggleRow
            label="Allow walk-ins"
            hint="Hikers can join without pre-RSVP"
            value={allowWalkins}
            onChange={setAllowWalkins}
            disabled={submitting}
          />
        </FormRow>

        {/* Safety + gear, side by side */}
        <FormRow>
          <Field label="SAFETY NOTES">
            <FormInput
              value={safetyNotes}
              onChangeText={setSafetyNotes}
              placeholder="River crossing at KM 4, bring a change of socks."
              multiline
              editable={!submitting}
            />
          </Field>
          <Field label="REQUIRED GEAR">
            <FormInput
              value={requiredGear}
              onChangeText={setRequiredGear}
              placeholder="3L water, headlamp, rain jacket, trekking poles"
              multiline
              editable={!submitting}
            />
          </Field>
        </FormRow>
      </OrgLandscapeShell>

      <Toast ref={toastRef} />

      <PickerModal
        visible={mountainPickerOpen}
        title="Select mountain"
        items={mountains}
        selectedId={mountainId}
        emptyText="No mountains available."
        onSelect={setMountainId}
        onClose={() => setMountainPickerOpen(false)}
      />

      <PickerModal
        visible={meetingPointPickerOpen}
        title="Choose meeting point"
        items={[
          ...meetingPointOptions.map((point) => ({ id: point, name: point })),
          { id: OTHER_MEETING_POINT, name: 'Other location' },
        ]}
        selectedId={customMeetingPoint ? OTHER_MEETING_POINT : meetingPoint}
        emptyText="No saved meeting points. Choose Other location."
        onSelect={(value) => {
          const isOther = value === OTHER_MEETING_POINT;
          setCustomMeetingPoint(isOther);
          setMeetingPoint(isOther ? '' : value);
        }}
        onClose={() => setMeetingPointPickerOpen(false)}
      />

      <DatePickerModal
        visible={activePicker === 'date'}
        title="Event date"
        value={date}
        minDate={todayISO()}
        onSelect={(iso) => {
          setDate(iso);
          if (endDate && endDate < iso) setEndDate('');
        }}
        onClose={() => setActivePicker(null)}
      />
      <DatePickerModal
        visible={activePicker === 'endDate'}
        title="End date"
        value={endDate}
        minDate={date || todayISO()}
        rangeStart={date || undefined}
        clearLabel="Same day"
        onSelect={setEndDate}
        onClear={() => setEndDate('')}
        onClose={() => setActivePicker(null)}
      />
      <TimePickerModal
        visible={activePicker === 'start'}
        title="Start time"
        value={time}
        onSelect={setTime}
        onClose={() => setActivePicker(null)}
      />
      <TimePickerModal
        visible={activePicker === 'end'}
        title="End time"
        value={endTime}
        onSelect={setEndTime}
        onClose={() => setActivePicker(null)}
      />
    </>
  );
}


function durationFromRange(
  startDate: string,
  startTime: string,
  endDate: string,
  endTime: string,
): number {
  const startDay = Date.parse(`${startDate}T00:00:00.000Z`);
  const endDay = Date.parse(`${endDate}T00:00:00.000Z`);
  const [startHour, startMinute] = startTime.split(':').map(Number);
  const [endHour, endMinute] = endTime.split(':').map(Number);
  let minutes =
    (endDay - startDay) / 60_000 +
    endHour * 60 +
    endMinute -
    (startHour * 60 + startMinute);
  if (minutes <= 0) minutes += 24 * 60;
  return minutes / 60;
}

function ToggleRow({
  label,
  hint,
  value,
  onChange,
  disabled,
}: {
  label: string;
  hint: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const { PC } = useOrgUi();
  const styles = useMemo(() => createStyles(PC), [PC]);
  return (
    <TouchableOpacity
      style={[styles.toggleRow, disabled && styles.disabled]}
      onPress={() => onChange(!value)}
      disabled={disabled}
      activeOpacity={0.8}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled: !!disabled }}
    >
      <View style={{ flex: 1 }}>
        <Text style={styles.toggleLabel}>{label}</Text>
        <Text style={styles.toggleHint}>{hint}</Text>
      </View>
      <View style={[styles.toggleTrack, value && styles.toggleTrackOn]}>
        <View style={[styles.toggleThumb, value && styles.toggleThumbOn]} />
      </View>
    </TouchableOpacity>
  );
}

function createStyles(PC: ReturnType<typeof useOrgUi>['PC']) {
  return StyleSheet.create({
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },

  toggleRow: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SP.md,
    backgroundColor: PC.bgSubtle,
    borderRadius: PC.radiusControl,
    borderWidth: 1,
    borderColor: PC.borderCtrl,
    paddingVertical: 6,
    paddingHorizontal: SP.md,
  },
  toggleLabel: { color: PC.textPrimary, fontSize: FS.body, fontWeight: '700' },
  toggleHint: { color: PC.textMuted, fontSize: FS.micro + 0.5, marginTop: 1, lineHeight: 13 },
  toggleTrack: {
    width: 34,
    height: 20,
    borderRadius: 10,
    backgroundColor: PC.surfaceAlt,
    padding: 2,
    justifyContent: 'center',
  },
  toggleTrackOn: { backgroundColor: PC.goldSoft },
  toggleThumb: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: PC.textFaint,
  },
  toggleThumbOn: { backgroundColor: PC.gold, alignSelf: 'flex-end' },
  disabled: { opacity: 0.4 },
  });
}