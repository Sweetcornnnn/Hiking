import { supabase } from '../lib/supabase';

export interface OrganizationReviewApplication {
  id: string;
  organization_id: string;
  applicant_user_id: string;
  applicant_full_name: string | null;
  applicant_email: string | null;
  applicant_contact_number: string | null;
  organization_evidence_url: string;
  registration_reference: string | null;
  reference_name: string | null;
  reference_email: string | null;
  safety_agreement_version: string;
  created_at: string;
}

export interface PendingOrganizationEvent {
  id: string;
  organization_id: string;
  title: string;
  description: string | null;
  event_date: string;
  start_time: string;
  meeting_point: string;
  difficulty: string;
  capacity: number | null;
  safety_notes: string | null;
  required_gear: string | null;
  organization_review_status: string;
  created_at: string;
}

export async function fetchPendingOrganizationReviewApplications(): Promise<OrganizationReviewApplication[]> {
  const { data, error } = await supabase
    .from('organization_review_applications')
    .select(
      'id, organization_id, applicant_user_id, organization_evidence_url, registration_reference, reference_name, reference_email, safety_agreement_version, created_at'
    )
    .eq('status', 'pending')
    .order('created_at', { ascending: true });

  if (error) throw new Error(error.message || 'Unable to load organizer applications.');

  const applications = data ?? [];
  const applicantIds = Array.from(new Set(applications.map((application) => application.applicant_user_id)));
  if (applicantIds.length === 0) return [];

  const { data: profiles, error: profilesError } = await supabase
    .from('profiles')
    .select('id, full_name, email, contact_number')
    .in('id', applicantIds);
  if (profilesError) throw new Error(profilesError.message || 'Unable to load organizer profiles.');

  const profileById = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
  return applications.map((application) => {
    const profile = profileById.get(application.applicant_user_id);
    return {
      ...application,
      applicant_full_name: profile?.full_name ?? null,
      applicant_email: profile?.email ?? null,
      applicant_contact_number: profile?.contact_number ?? null,
    };
  });
}

export async function fetchPendingOrganizationEvents(): Promise<PendingOrganizationEvent[]> {
  const { data, error } = await supabase.rpc('admin_list_hiking_events');

  if (error) throw new Error(error.message || 'Unable to load organization event reviews.');
  return ((data ?? []) as PendingOrganizationEvent[])
    .filter((event) => event.organization_review_status === 'pending')
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
}
