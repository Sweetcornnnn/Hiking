import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  fetchPendingOrganizationEvents,
  fetchPendingOrganizationReviewApplications,
  type OrganizationReviewApplication,
  type PendingOrganizationEvent,
} from '../services/organizationReviewAdminService';
import { organizationService } from '../services/organizationService';

type OrganizationSummary = { id: string; name: string };
type VerificationChecks = { identity: boolean; evidence: boolean };

// Modernized presentation. Review logic is unchanged: approval still requires both
// verification checks, rejection still confirms first, and evidence links are still
// restricted to http(s).
export default function OrganizationReviewQueue({
  organizations,
  onChanged,
}: {
  organizations: OrganizationSummary[];
  onChanged: () => void;
}) {
  const [applications, setApplications] = useState<OrganizationReviewApplication[]>([]);
  const [events, setEvents] = useState<PendingOrganizationEvent[]>([]);
  const [checks, setChecks] = useState<Record<string, VerificationChecks>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [nextApplications, nextEvents] = await Promise.all([
        fetchPendingOrganizationReviewApplications(),
        fetchPendingOrganizationEvents(),
      ]);
      setApplications(nextApplications);
      setEvents(nextEvents);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load organizer reviews.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const decideApplication = async (
    application: OrganizationReviewApplication,
    action: 'approved' | 'rejected'
  ) => {
    const checked = checks[application.id] ?? { identity: false, evidence: false };
    if (action === 'approved' && (!checked.identity || !checked.evidence)) return;

    setBusyId(application.id);
    setError(null);
    try {
      const { error: reviewError } = await organizationService.adminReviewOrganization({
        organizationId: application.organization_id,
        action,
        identityVerified: checked.identity,
        organizationEvidenceVerified: checked.evidence,
      });
      if (reviewError) {
        setError(reviewError);
        return;
      }
      await refresh();
      onChanged();
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : 'Could not update the organization review.');
    } finally {
      setBusyId(null);
    }
  };

  const confirmRejectApplication = (application: OrganizationReviewApplication) => {
    Alert.alert(
      'Reject organizer application?',
      'The organization will remain unable to publish events. It may submit a new application later.',
      [
        { text: 'Keep pending', style: 'cancel' },
        { text: 'Reject', style: 'destructive', onPress: () => void decideApplication(application, 'rejected') },
      ]
    );
  };

  const decideEvent = async (event: PendingOrganizationEvent, approve: boolean) => {
    setBusyId(event.id);
    setError(null);
    try {
      const { error: reviewError } = await organizationService.adminReviewOrganizationEvent({
        eventId: event.id,
        approve,
      });
      if (reviewError) {
        setError(reviewError);
        return;
      }
      await refresh();
      onChanged();
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : 'Could not update the event review.');
    } finally {
      setBusyId(null);
    }
  };

  const openEvidence = async (url: string) => {
    if (!/^https?:\/\//i.test(url)) {
      setError('Organization evidence links must use http or https.');
      return;
    }

    try {
      await Linking.openURL(url);
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : 'Could not open the evidence link.');
    }
  };

  const organizationName = (organizationId: string) =>
    organizations.find((organization) => organization.id === organizationId)?.name
      ?? 'Organization';

  const toggleCheck = (id: string, key: keyof VerificationChecks) =>
    setChecks((current) => {
      const existing = current[id] ?? { identity: false, evidence: false };
      return { ...current, [id]: { ...existing, [key]: !existing[key] } };
    });

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerIcon}>
          <Ionicons name="shield-checkmark" size={18} color={colors.gold} />
        </View>
        <View style={styles.headerText}>
          <Text style={styles.title}>Organizer safety review</Text>
          <Text style={styles.subtitle}>
            Verify the organizer and organization evidence before approving access.
          </Text>
        </View>
      </View>

      {error ? (
        <View style={styles.errorBox}>
          <Ionicons name="alert-circle" size={16} color={colors.red} />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      {/* Applications */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>APPLICATIONS</Text>
        {!loading ? <View style={styles.countPill}><Text style={styles.countText}>{applications.length}</Text></View> : null}
      </View>
      {loading ? <Text style={styles.muted}>Loading reviews…</Text> : null}

      {!loading && applications.length === 0 ? (
        <View style={styles.emptyBox}>
          <Ionicons name="checkmark-done" size={18} color={colors.green} />
          <Text style={styles.emptyText}>No organizer applications are waiting for review.</Text>
        </View>
      ) : applications.map((application) => {
        const checked = checks[application.id] ?? { identity: false, evidence: false };
        const isBusy = busyId === application.id;
        const canApprove = checked.identity && checked.evidence && !isBusy;
        const name = organizationName(application.organization_id);
        const applicant = application.applicant_full_name || application.applicant_user_id;
        const referenceText = [application.reference_name, application.reference_email].filter(Boolean).join(' · ');
        return (
          <View key={application.id} style={styles.card}>
            <View style={styles.cardTop}>
              <View style={styles.avatar}><Text style={styles.avatarText}>{(name || '?').charAt(0).toUpperCase()}</Text></View>
              <View style={styles.cardTopText}>
                <Text style={styles.cardTitle} numberOfLines={1}>{name}</Text>
                <Text style={styles.cardSub} numberOfLines={1}>Applicant · {applicant}</Text>
              </View>
              <View style={styles.pendingBadge}><Text style={styles.pendingBadgeText}>Pending</Text></View>
            </View>

            <View style={styles.fields}>
              {application.applicant_email ? (
                <Field icon="mail-outline" label="Contact" value={`${application.applicant_email}${application.applicant_contact_number ? ` · ${application.applicant_contact_number}` : ''}`} />
              ) : null}
              {application.registration_reference ? (
                <Field icon="document-text-outline" label="Registration" value={application.registration_reference} />
              ) : null}
              {referenceText ? <Field icon="person-outline" label="Reference" value={referenceText} /> : null}
              <Field icon="ribbon-outline" label="Safety agreement" value={application.safety_agreement_version} />
            </View>

            <Pressable
              onPress={() => void openEvidence(application.organization_evidence_url)}
              accessibilityRole="link"
              accessibilityLabel="Open organization evidence link"
              style={({ pressed }) => [styles.evidence, pressed && styles.pressed]}
            >
              <View style={styles.evidenceIcon}><Ionicons name="link" size={15} color={colors.gold} /></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.evidenceLabel}>EVIDENCE LINK</Text>
                <Text style={styles.evidenceUrl} numberOfLines={1}>{application.organization_evidence_url}</Text>
              </View>
              <Ionicons name="open-outline" size={16} color={colors.gold} />
            </Pressable>

            <View style={styles.checklist}>
              <Text style={styles.checklistTitle}>VERIFICATION CHECKLIST</Text>
              <CheckRow
                checked={checked.identity}
                onPress={() => toggleCheck(application.id, 'identity')}
                label="Applicant identity confirmed directly with them; do not retain ID images"
              />
              <CheckRow
                checked={checked.evidence}
                onPress={() => toggleCheck(application.id, 'evidence')}
                label="Organization evidence verified"
              />
            </View>

            <View style={styles.actions}>
              <Pressable
                disabled={isBusy}
                onPress={() => confirmRejectApplication(application)}
                accessibilityRole="button"
                style={[styles.actionButton, styles.rejectButton, isBusy && styles.disabled]}
              >
                <Ionicons name="close" size={15} color={colors.red} />
                <Text style={styles.rejectText}>{isBusy ? 'Working…' : 'Reject'}</Text>
              </Pressable>
              <Pressable
                disabled={!canApprove}
                onPress={() => void decideApplication(application, 'approved')}
                accessibilityRole="button"
                accessibilityState={{ disabled: !canApprove }}
                style={[styles.actionButton, styles.approveButton, !canApprove && styles.disabled]}
              >
                <Ionicons name="checkmark" size={15} color={colors.ink} />
                <Text style={styles.approveText}>{isBusy ? 'Working…' : 'Approve'}</Text>
              </Pressable>
            </View>
            {!checked.identity || !checked.evidence ? (
              <Text style={styles.gateHint}>Complete both checks to enable approval.</Text>
            ) : null}
          </View>
        );
      })}

      {/* Probation events */}
      <View style={[styles.sectionHeader, { marginTop: 8 }]}>
        <Text style={styles.sectionTitle}>PROBATION EVENT REVIEWS</Text>
        {!loading ? <View style={styles.countPill}><Text style={styles.countText}>{events.length}</Text></View> : null}
      </View>
      {!loading && events.length === 0 ? (
        <View style={styles.emptyBox}>
          <Ionicons name="checkmark-done" size={18} color={colors.green} />
          <Text style={styles.emptyText}>No probation events are waiting for review.</Text>
        </View>
      ) : events.map((event) => {
        const isBusy = busyId === event.id;
        return (
          <View key={event.id} style={styles.card}>
            <View style={styles.cardTop}>
              <View style={styles.cardTopText}>
                <Text style={styles.cardTitle} numberOfLines={2}>{event.title}</Text>
                <Text style={styles.cardSub} numberOfLines={1}>{organizationName(event.organization_id)}</Text>
              </View>
              <View style={styles.pendingBadge}><Text style={styles.pendingBadgeText}>{event.difficulty}</Text></View>
            </View>

            <View style={styles.metaRow}>
              <Meta icon="calendar-outline" text={`${event.event_date} at ${event.start_time}`} />
              <Meta icon="people-outline" text={event.capacity != null ? `${event.capacity} attendees` : 'No capacity limit'} />
              <Meta icon="location-outline" text={event.meeting_point} />
            </View>

            {event.description ? <Text style={styles.bodyText}>{event.description}</Text> : null}

            <View style={styles.safetyBox}>
              <View style={styles.safetyHeader}>
                <Ionicons name="medkit-outline" size={14} color={colors.gold} />
                <Text style={styles.safetyLabel}>SAFETY NOTES</Text>
              </View>
              <Text style={[styles.bodyText, !event.safety_notes && { color: colors.red }]}>
                {event.safety_notes || 'Not provided'}
              </Text>
              {event.required_gear ? (
                <Text style={styles.gearText}>Required gear: {event.required_gear}</Text>
              ) : null}
            </View>

            <View style={styles.actions}>
              <Pressable
                disabled={isBusy}
                onPress={() => void decideEvent(event, false)}
                accessibilityRole="button"
                accessibilityLabel={`Reject ${event.title}`}
                style={[styles.actionButton, styles.rejectButton, isBusy && styles.disabled]}
              >
                <Ionicons name="close" size={15} color={colors.red} />
                <Text style={styles.rejectText}>Reject</Text>
              </Pressable>
              <Pressable
                disabled={isBusy}
                onPress={() => void decideEvent(event, true)}
                accessibilityRole="button"
                accessibilityLabel={`Approve ${event.title}`}
                style={[styles.actionButton, styles.approveButton, isBusy && styles.disabled]}
              >
                <Ionicons name="checkmark" size={15} color={colors.ink} />
                <Text style={styles.approveText}>{isBusy ? 'Working…' : 'Approve'}</Text>
              </Pressable>
            </View>
          </View>
        );
      })}
    </View>
  );
}

function Field({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  return (
    <View style={styles.field}>
      <Ionicons name={icon} size={14} color={colors.subtle} style={styles.fieldIcon} />
      <Text style={styles.fieldLabel}>{label}</Text>
      <Text style={styles.fieldValue}>{value}</Text>
    </View>
  );
}

function Meta({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  return (
    <View style={styles.meta}>
      <Ionicons name={icon} size={13} color={colors.subtle} />
      <Text style={styles.metaText} numberOfLines={1}>{text}</Text>
    </View>
  );
}

function CheckRow({ checked, onPress, label }: { checked: boolean; onPress: () => void; label: string }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      style={[styles.checkRow, checked && styles.checkRowOn]}
    >
      <Ionicons
        name={checked ? 'checkbox' : 'square-outline'}
        size={22}
        color={checked ? colors.gold : colors.muted}
      />
      <Text style={[styles.checkText, checked && styles.checkTextOn]}>{label}</Text>
    </Pressable>
  );
}

const colors = {
  gold: '#C9A96E',
  green: '#6FAF8A',
  muted: 'rgba(255,255,255,0.55)',
  subtle: 'rgba(255,255,255,0.5)',
  red: '#E07070',
  ink: '#101923',
};

const styles = StyleSheet.create({
  container: {
    gap: 12,
    padding: 14,
    marginBottom: 6,
    borderRadius: 16,
    backgroundColor: '#111927',
    borderWidth: 1,
    borderColor: 'rgba(201,169,110,0.24)',
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(201,169,110,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(201,169,110,0.28)',
  },
  headerText: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: '#FFFFFF', fontSize: 16.5, fontWeight: '800', letterSpacing: -0.2 },
  subtitle: { color: 'rgba(255,255,255,0.62)', fontSize: 12.5, lineHeight: 18 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(224,112,112,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(224,112,112,0.3)',
  },
  errorText: { flex: 1, color: colors.red, fontSize: 12.5, lineHeight: 18 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { color: colors.gold, fontSize: 11, fontWeight: '800', letterSpacing: 0.9 },
  countPill: {
    minWidth: 20,
    height: 18,
    paddingHorizontal: 6,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(201,169,110,0.16)',
  },
  countText: { color: colors.gold, fontSize: 10.5, fontWeight: '800' },
  muted: { color: colors.muted, fontSize: 13 },
  emptyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(111,175,138,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(111,175,138,0.2)',
  },
  emptyText: { flex: 1, color: 'rgba(255,255,255,0.72)', fontSize: 13 },
  card: {
    gap: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.035)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardTopText: { flex: 1, minWidth: 0, gap: 2 },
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
  avatarText: { color: colors.gold, fontSize: 17, fontWeight: '800' },
  cardTitle: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '700' },
  cardSub: { color: 'rgba(255,255,255,0.62)', fontSize: 12.5 },
  pendingBadge: {
    paddingHorizontal: 9,
    height: 22,
    borderRadius: 11,
    justifyContent: 'center',
    backgroundColor: 'rgba(201,169,110,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(201,169,110,0.32)',
  },
  pendingBadgeText: { color: colors.gold, fontSize: 11, fontWeight: '700', textTransform: 'capitalize' },
  fields: { gap: 8 },
  field: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  fieldIcon: { marginTop: 2 },
  fieldLabel: { width: 100, color: colors.subtle, fontSize: 12, lineHeight: 18 },
  fieldValue: { flex: 1, color: 'rgba(255,255,255,0.9)', fontSize: 12.5, lineHeight: 18 },
  evidence: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(201,169,110,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(201,169,110,0.25)',
  },
  evidenceIcon: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(201,169,110,0.14)',
  },
  evidenceLabel: { color: colors.subtle, fontSize: 10, fontWeight: '800', letterSpacing: 0.7 },
  evidenceUrl: { color: colors.gold, fontSize: 12.5, textDecorationLine: 'underline', marginTop: 1 },
  pressed: { opacity: 0.75 },
  checklist: { gap: 6 },
  checklistTitle: { color: colors.subtle, fontSize: 10.5, fontWeight: '800', letterSpacing: 0.8, marginBottom: 2 },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 46,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  checkRowOn: { backgroundColor: 'rgba(201,169,110,0.08)', borderColor: 'rgba(201,169,110,0.35)' },
  checkText: { flex: 1, color: 'rgba(255,255,255,0.75)', fontSize: 12.5, lineHeight: 18 },
  checkTextOn: { color: '#FFFFFF' },
  actions: { flexDirection: 'row', gap: 10 },
  actionButton: {
    flex: 1,
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: 11,
  },
  rejectButton: { backgroundColor: 'rgba(224,112,112,0.1)', borderWidth: 1, borderColor: 'rgba(224,112,112,0.32)' },
  rejectText: { color: colors.red, fontSize: 13.5, fontWeight: '700' },
  approveButton: { backgroundColor: colors.gold },
  approveText: { color: colors.ink, fontSize: 13.5, fontWeight: '800' },
  disabled: { opacity: 0.4 },
  gateHint: { color: colors.subtle, fontSize: 12, textAlign: 'center', marginTop: -4 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 6 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
  metaText: { color: 'rgba(255,255,255,0.7)', fontSize: 12.5, flexShrink: 1 },
  bodyText: { color: 'rgba(255,255,255,0.75)', fontSize: 13, lineHeight: 19 },
  safetyBox: {
    gap: 6,
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(201,169,110,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(201,169,110,0.2)',
  },
  safetyHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  safetyLabel: { color: colors.gold, fontSize: 10.5, fontWeight: '800', letterSpacing: 0.8 },
  gearText: { color: colors.subtle, fontSize: 12.5, lineHeight: 18 },
});