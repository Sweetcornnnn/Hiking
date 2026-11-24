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

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Organizer safety review</Text>
      <Text style={styles.subtitle}>
        Verify the organizer and organization evidence before approving access.
      </Text>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {loading ? <Text style={styles.muted}>Loading reviews…</Text> : null}

      {!loading && applications.length === 0 ? (
        <Text style={styles.muted}>No organizer applications are waiting for review.</Text>
      ) : applications.map((application) => {
        const checked = checks[application.id] ?? { identity: false, evidence: false };
        const isBusy = busyId === application.id;
        return (
          <View key={application.id} style={styles.card}>
            <Text style={styles.cardTitle}>{organizationName(application.organization_id)}</Text>
            <Text style={styles.detail}>
              Applicant: {application.applicant_full_name || application.applicant_user_id}
            </Text>
            {application.applicant_email ? (
              <Text style={styles.detail}>
                Email: {application.applicant_email}
                {application.applicant_contact_number ? ` · ${application.applicant_contact_number}` : ''}
              </Text>
            ) : null}
            <Text style={styles.detail}>{application.organization_evidence_url}</Text>
            <Pressable
              onPress={() => void openEvidence(application.organization_evidence_url)}
              accessibilityRole="link"
            >
              <Text style={[styles.detail, styles.link]}>
                Open evidence link
              </Text>
            </Pressable>
            {application.registration_reference ? (
              <Text style={styles.detail}>Registration/affiliation: {application.registration_reference}</Text>
            ) : null}
            {application.reference_name || application.reference_email ? (
              <Text style={styles.detail}>
                Reference: {[application.reference_name, application.reference_email].filter(Boolean).join(' · ')}
              </Text>
            ) : null}
            <Text style={styles.detail}>Safety agreement: {application.safety_agreement_version}</Text>

            <Pressable
              onPress={() => setChecks((current) => ({
                ...current,
                [application.id]: { ...checked, identity: !checked.identity },
              }))}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: checked.identity }}
              style={styles.checkRow}
            >
              <Ionicons
                name={checked.identity ? 'checkbox' : 'square-outline'}
                size={19}
                color={checked.identity ? stylesColor.gold : stylesColor.muted}
              />
              <Text style={styles.checkText}>Applicant identity confirmed directly with them; do not retain ID images</Text>
            </Pressable>
            <Pressable
              onPress={() => setChecks((current) => ({
                ...current,
                [application.id]: { ...checked, evidence: !checked.evidence },
              }))}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: checked.evidence }}
              style={styles.checkRow}
            >
              <Ionicons
                name={checked.evidence ? 'checkbox' : 'square-outline'}
                size={19}
                color={checked.evidence ? stylesColor.gold : stylesColor.muted}
              />
              <Text style={styles.checkText}>Organization evidence verified</Text>
            </Pressable>

            <View style={styles.actions}>
              <Pressable
                disabled={isBusy}
                onPress={() => confirmRejectApplication(application)}
                style={[styles.actionButton, styles.rejectButton, isBusy && styles.disabled]}
              >
                <Text style={styles.rejectText}>{isBusy ? 'Working…' : 'Reject'}</Text>
              </Pressable>
              <Pressable
                disabled={isBusy || !checked.identity || !checked.evidence}
                onPress={() => void decideApplication(application, 'approved')}
                style={[
                  styles.actionButton,
                  styles.approveButton,
                  (isBusy || !checked.identity || !checked.evidence) && styles.disabled,
                ]}
              >
                <Text style={styles.approveText}>{isBusy ? 'Working…' : 'Approve'}</Text>
              </Pressable>
            </View>
          </View>
        );
      })}

      <Text style={styles.sectionTitle}>Probation event reviews</Text>
      {!loading && events.length === 0 ? (
        <Text style={styles.muted}>No probation events are waiting for review.</Text>
      ) : events.map((event) => {
        const isBusy = busyId === event.id;
        return (
          <View key={event.id} style={styles.eventRow}>
            <View style={styles.eventText}>
              <Text style={styles.cardTitle}>{event.title}</Text>
              <Text style={styles.detail}>
                {organizationName(event.organization_id)} · {event.capacity ?? 'No capacity limit'} attendees
              </Text>
              <Text style={styles.detail}>
                {event.event_date} at {event.start_time} · {event.difficulty} · {event.meeting_point}
              </Text>
              {event.description ? <Text style={styles.detail}>{event.description}</Text> : null}
              <Text style={styles.detail}>
                Safety notes: {event.safety_notes || 'Not provided'}
              </Text>
              {event.required_gear ? (
                <Text style={styles.detail}>Required gear: {event.required_gear}</Text>
              ) : null}
            </View>
            <Pressable
              disabled={isBusy}
              onPress={() => void decideEvent(event, false)}
              accessibilityRole="button"
              accessibilityLabel={`Reject ${event.title}`}
              style={[styles.eventAction, styles.rejectButton, isBusy && styles.disabled]}
            >
              <Ionicons name="close" size={16} color={stylesColor.red} />
            </Pressable>
            <Pressable
              disabled={isBusy}
              onPress={() => void decideEvent(event, true)}
              accessibilityRole="button"
              accessibilityLabel={`Approve ${event.title}`}
              style={[styles.eventAction, styles.approveButton, isBusy && styles.disabled]}
            >
              <Ionicons name="checkmark" size={16} color={stylesColor.ink} />
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const stylesColor = {
  gold: '#C9A96E',
  muted: 'rgba(255,255,255,0.55)',
  red: '#E07070',
  ink: '#101923',
};

const styles = StyleSheet.create({
  container: { gap: 10, padding: 14, marginBottom: 14, borderRadius: 12, backgroundColor: '#111927', borderWidth: 1, borderColor: 'rgba(201,169,110,0.24)' },
  title: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  subtitle: { color: 'rgba(255,255,255,0.68)', fontSize: 12, lineHeight: 17 },
  sectionTitle: { color: stylesColor.gold, fontSize: 13, fontWeight: '800', marginTop: 6 },
  muted: { color: stylesColor.muted, fontSize: 12 },
  error: { color: stylesColor.red, fontSize: 12, lineHeight: 17 },
  card: { gap: 8, padding: 12, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.035)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.09)' },
  cardTitle: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  detail: { color: 'rgba(255,255,255,0.68)', fontSize: 11, lineHeight: 16 },
  link: { color: '#C9A96E', textDecorationLine: 'underline' },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 },
  checkText: { flex: 1, color: 'rgba(255,255,255,0.8)', fontSize: 11, lineHeight: 16 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 2 },
  actionButton: { minWidth: 76, minHeight: 34, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, borderRadius: 8 },
  rejectButton: { backgroundColor: 'rgba(224,112,112,0.12)', borderWidth: 1, borderColor: 'rgba(224,112,112,0.3)' },
  rejectText: { color: stylesColor.red, fontSize: 11, fontWeight: '700' },
  approveButton: { backgroundColor: stylesColor.gold },
  approveText: { color: stylesColor.ink, fontSize: 11, fontWeight: '800' },
  disabled: { opacity: 0.45 },
  eventRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.035)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.09)' },
  eventText: { flex: 1, gap: 4 },
  eventAction: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
});
