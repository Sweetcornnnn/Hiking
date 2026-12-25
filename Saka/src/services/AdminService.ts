// services/adminService.ts
// Centralized admin queries. Keeps Admin.tsx free of ad-hoc Supabase calls.

import { supabase } from '../lib/supabase';
import { getSOSAlerts } from '../config/locationApi';

/* ───────────────────────── types ───────────────────────── */

export interface GlobalStats {
  totalHikes: number;
  totalUsers: number;
  totalOrgs: number;
  verifiedOrgs: number;
  pendingOrgs: number;
  totalEvents: number;
  publishedEvents: number;
  draftEvents: number;
  cancelledEvents: number;
  upcomingEvents: number;
  totalRsvps: number;
  confirmedRsvps: number;
  waitlistRsvps: number;
  pendingSafetyChecks: number;
  activeAlerts: number;
  sosCount: number;
  activeSosCount: number;
  ongoingHikes: number;
  ongoingEvents: number;
}

export interface AdminUserRow {
  id: string;
  email: string;
  name: string | null;
  username: string | null;
  contact_number: string | null;
  is_admin: boolean;
  role: 'hiker' | 'organization' | 'admin' | 'manager' | null;
  organization_id: string | null;
  is_verified: boolean;
  avatar_url: string | null;
  status: 'online' | 'offline' | 'away' | null;
  last_seen: string | null;
  created_at: string;
}

export interface AdminEventRow {
  id: string;
  title: string;
  organization_id: string;
  organization_name: string | null;
  organization_verified: boolean | null;
  mountain_id: string;
  event_date: string;
  end_date: string | null;
  start_time: string;
  end_time: string | null;
  duration_hours: number | null;
  meeting_point: string;
  difficulty: string;
  capacity: number | null;
  is_public: boolean;
  allow_walkins: boolean;
  status: string;
  description: string | null;
  safety_notes: string | null;
  required_gear: string | null;
  created_by: string;
  created_at: string;
  rsvp_confirmed: number;
  rsvp_waitlist: number;
  rsvp_total: number;
}

export interface AdminOrgRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logo_url: string | null;
  website: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  is_verified: boolean;
  review_status: string | null;
  created_at: string;
  updated_at: string;
  member_count: number;
  event_count: number;
}

export interface AdminJournalRow {
  id: string;
  user_id: string;
  author_name: string | null;
  author_email: string | null;
  mountain_id: string | null;
  viewpoint_id: string | null;
  title: string;
  content: string;
  images: string[];
  rating: number | null;
  is_public: boolean;
  like_count: number;
  created_at: string;
}

export interface AdminJournalFilters {
  visibility: 'all' | 'public' | 'private';
  year: number | null;
  month: number | null;
}

export interface AdminSosRow {
  id: number | string;
  latitude: number;
  longitude: number;
  accuracy: number;
  altitude?: number | null;
  timestamp: string;
  user_id?: string | null;
  user_name?: string | null;
  user_email?: string | null;
  contact_number?: string | null;
  resolved_at?: string | null;
  resolved_by?: string | null;
}

export interface AdminEmergencyContactRow {
  user_id: string;
  user_name: string | null;
  user_email: string | null;
  contacts: {
    id: string;
    name: string;
    relationship: string;
    phone: string;
  }[];
  updated_at: string;
}

/* ───────────────────────── helpers ───────────────────────── */

const countOf = (res: { count: number | null }) => res.count ?? 0;

export type ScheduleStatus = 'upcoming' | 'ongoing' | 'ended';

export function getScheduleStatus(
  schedule: {
    startDate: string | null;
    startTime: string | null;
    endDate?: string | null;
    endTime?: string | null;
    durationHours?: number | null;
  },
  now = new Date(),
): ScheduleStatus | null {
  const toLocalDateTime = (date: string | null, time: string | null): Date | null => {
    if (!date || !time) return null;
    const dateMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
    const timeMatch = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(time);
    if (!dateMatch || !timeMatch) return null;

    const [, year, month, day] = dateMatch;
    const [, hour, minute, second = '0'] = timeMatch;
    const parsed = new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second));
    if (
      Number.isNaN(parsed.getTime()) ||
      parsed.getFullYear() !== Number(year) ||
      parsed.getMonth() !== Number(month) - 1 ||
      parsed.getDate() !== Number(day) ||
      parsed.getHours() !== Number(hour) ||
      parsed.getMinutes() !== Number(minute) ||
      parsed.getSeconds() !== Number(second)
    ) return null;
    return parsed;
  };

  const start = toLocalDateTime(schedule.startDate, schedule.startTime);
  if (!start) return null;

  let end: Date | null;
  if (schedule.endTime) {
    end = toLocalDateTime(schedule.endDate || schedule.startDate, schedule.endTime);
    if (!schedule.endDate && end && end < start) end.setDate(end.getDate() + 1);
  } else if (schedule.durationHours && schedule.durationHours > 0) {
    end = new Date(start.getTime() + schedule.durationHours * 60 * 60 * 1000);
  } else {
    end = toLocalDateTime(schedule.endDate || schedule.startDate, '23:59');
  }

  if (!end || end < start) return null;
  if (now < start) return 'upcoming';
  return now <= end ? 'ongoing' : 'ended';
}

async function strictCount(
  build: () => PromiseLike<{ count: number | null; error: any }>,
): Promise<number> {
  const res = await build();
  if (res.error) {
    throw new Error(res.error.message || JSON.stringify(res.error));
  }
  return countOf(res);
}

/* ───────────────────────── global stats ───────────────────────── */

export async function fetchGlobalStats(): Promise<GlobalStats> {
  const now = new Date();
  const today = new Date().toISOString().slice(0, 10);
  const localToday = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  try {
    const [
      totalHikes, totalUsers, totalOrgs, verifiedOrgs, pendingOrgs,
      confirmedRsvps, waitlistRsvps, pendingHikeChecks, pendingEventChecks,
      eventRowsResult, activeAlertsCount, sosRows, hikeSchedules
    ] = await Promise.all([
      strictCount(() => supabase.from('hikes').select('*', { count: 'exact', head: true })),
      strictCount(() => supabase.from('profiles').select('*', { count: 'exact', head: true })),
      strictCount(() => supabase.from('organizations').select('*', { count: 'exact', head: true })),
      strictCount(() => supabase.from('organizations').select('*', { count: 'exact', head: true }).eq('is_verified', true)),
      strictCount(() => supabase.from('organizations').select('*', { count: 'exact', head: true }).eq('is_verified', false)),
      strictCount(() => supabase.from('event_rsvps').select('*', { count: 'exact', head: true }).eq('status', 'confirmed')),
      strictCount(() => supabase.from('event_rsvps').select('*', { count: 'exact', head: true }).eq('status', 'waitlist')),
      strictCount(() => supabase.from('hike_safety_checks').select('*', { count: 'exact', head: true }).eq('response_status', 'pending')),
      strictCount(() => supabase.from('event_safety_checks').select('*', { count: 'exact', head: true }).eq('response_status', 'pending')),
      (async () => {
        const { data, error } = await supabase.rpc('admin_list_hiking_events');
        if (error) throw error;
        return (data ?? []) as AdminEventRow[];
      })(),
      
      (async () => {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return 0;
        const [alertsRes, seenRes] = await Promise.all([
          supabase.from('admin_alerts').select('id'),
          supabase.from('admin_alert_seen').select('alert_id').eq('admin_user_id', user.id),
        ]);
        if (alertsRes.error) throw alertsRes.error;
        if (seenRes.error) throw seenRes.error;

        const seenSet = new Set((seenRes.data ?? []).map(r => r.alert_id));
        return (alertsRes.data ?? []).filter((alert) => !seenSet.has(alert.id)).length;
      })(),

      getSOSAlerts().catch((err) => {
        console.error('[AdminService] SOS fetch failed:', err);
        return [];
      }),
      (async () => {
        const { data, error } = await supabase
          .from('hikes')
          .select('date, end_date, start_time, end_time')
          .lte('date', localToday)
          .or(`end_date.gte.${localToday},and(end_date.is.null,date.eq.${localToday})`);
        if (error) throw error;
        return data ?? [];
      })(),
    ]);

    const totalEvents = eventRowsResult.length;
    const publishedEvents = eventRowsResult.filter((event) => event.status === 'published').length;
    const draftEvents = eventRowsResult.filter((event) => event.status === 'draft').length;
    const cancelledEvents = eventRowsResult.filter((event) => event.status === 'cancelled').length;
    const upcomingEvents = eventRowsResult.filter((event) => (
      event.status === 'published' && event.event_date >= today
    )).length;
    const eventSchedules = eventRowsResult.filter((event) => (
      event.status === 'published'
      && event.event_date <= localToday
      && (event.end_date ? event.end_date >= localToday : event.event_date === localToday)
    ));

    const ongoingHikes = hikeSchedules.filter((hike) => (
      getScheduleStatus({
        startDate: hike.date,
        startTime: hike.start_time,
        endDate: hike.end_date,
        endTime: hike.end_time,
      }, now) === 'ongoing'
    )).length;
    const ongoingEvents = eventSchedules.filter((event) => (
      getScheduleStatus({
        startDate: event.event_date,
        startTime: event.start_time,
        endDate: event.end_date,
        endTime: event.end_time,
        durationHours: event.duration_hours,
      }, now) === 'ongoing'
    )).length;

    return {
      totalHikes, totalUsers, totalOrgs, verifiedOrgs, pendingOrgs,
      totalEvents, publishedEvents, draftEvents, cancelledEvents, upcomingEvents,
      totalRsvps: confirmedRsvps + waitlistRsvps, confirmedRsvps, waitlistRsvps,
      pendingSafetyChecks: pendingHikeChecks + pendingEventChecks,
      activeAlerts: activeAlertsCount,
      sosCount: sosRows.length,
      activeSosCount: sosRows.filter((row) => !row.resolved_at).length,
      ongoingHikes,
      ongoingEvents,
    };
  } catch (e: any) {
    console.error('[AdminService] fetchGlobalStats failed:', e?.message || e);
    throw e;
  }
}

/* ───────────────────────── users ───────────────────────── */

export async function fetchAdminUsers(): Promise<AdminUserRow[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, full_name, username, contact_number, is_admin, role, organization_id, is_verified, avatar_url, status, last_seen, created_at')
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message || 'Failed to fetch users');

  return (data ?? []).map((row: any) => ({
    id: row.id,
    email: row.email ?? '',
    name: row.full_name,
    username: row.username ?? null,
    contact_number: row.contact_number,
    is_admin: !!row.is_admin,
    role: row.role ?? (row.is_admin ? 'admin' : 'hiker'),
    organization_id: row.organization_id ?? null,
    is_verified: !!row.is_verified,
    avatar_url: row.avatar_url ?? null,
    status: row.status ?? null,
    last_seen: row.last_seen ?? null,
    created_at: row.created_at,
  }));
}

/* ───────────────────────── orgs ───────────────────────── */

export async function fetchAdminOrgs(): Promise<AdminOrgRow[]> {
  const { data: orgs, error } = await supabase
    .from('organizations')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message || 'Failed to fetch orgs');

  const orgIds = (orgs ?? []).map((o: any) => o.id);
  const [memberCounts, eventCounts] = await Promise.all([
    orgIds.length ? supabase.from('organization_members').select('organization_id').in('organization_id', orgIds) : Promise.resolve({ data: [], error: null } as any),
    orgIds.length ? supabase.from('hiking_events').select('organization_id').in('organization_id', orgIds) : Promise.resolve({ data: [], error: null } as any),
  ]);

  const memberMap = new Map<string, number>();
  for (const m of memberCounts.data ?? []) {
    const id = (m as any).organization_id;
    memberMap.set(id, (memberMap.get(id) ?? 0) + 1);
  }
  const eventMap = new Map<string, number>();
  for (const e of eventCounts.data ?? []) {
    const id = (e as any).organization_id;
    eventMap.set(id, (eventMap.get(id) ?? 0) + 1);
  }

  return (orgs ?? []).map((o: any) => ({
    id: o.id, name: o.name, slug: o.slug, description: o.description, logo_url: o.logo_url, website: o.website,
    contact_email: o.contact_email, contact_phone: o.contact_phone, is_verified: !!o.is_verified, review_status: o.review_status ?? null, created_at: o.created_at, updated_at: o.updated_at,
    member_count: memberMap.get(o.id) ?? 0, event_count: eventMap.get(o.id) ?? 0,
  }));
}

/* ───────────────────────── events ───────────────────────── */

export async function fetchAdminEvents(): Promise<AdminEventRow[]> {
  const { data, error } = await supabase.rpc('admin_list_hiking_events');

  if (error) throw new Error(error.message || 'Failed to fetch events');

  const rows = (data ?? []) as any[];
  const eventIds = rows.map((r) => r.id);
  const organizationIds = Array.from(new Set(rows.map((r) => r.organization_id)));

  const [rsvpResult, organizationResult] = await Promise.all([
    eventIds.length
      ? supabase.from('event_rsvps').select('event_id, status, guest_count').in('event_id', eventIds)
      : Promise.resolve({ data: [], error: null }),
    organizationIds.length
      ? supabase.from('organizations').select('id, name, is_verified').in('id', organizationIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (rsvpResult.error) throw new Error(rsvpResult.error.message || 'Failed to fetch RSVPs');
  if (organizationResult.error) {
    throw new Error(organizationResult.error.message || 'Failed to fetch event organizations');
  }
  const rsvps = rsvpResult.data ?? [];
  const organizations = new Map(
    (organizationResult.data ?? []).map((organization) => [organization.id, organization])
  );

  const countMap = new Map<string, { confirmed: number; waitlist: number; total: number }>();
  for (const r of rsvps) {
    const bucket = countMap.get(r.event_id) ?? { confirmed: 0, waitlist: 0, total: 0 };
    const guests = r.guest_count ?? 1;
    if (r.status === 'confirmed') bucket.confirmed += guests;
    else if (r.status === 'waitlist') bucket.waitlist += guests;
    bucket.total += guests;
    countMap.set(r.event_id, bucket);
  }

  return rows.map((r) => {
    const c = countMap.get(r.id) ?? { confirmed: 0, waitlist: 0, total: 0 };
    const org = organizations.get(r.organization_id) ?? null;
    return {
      id: r.id, title: r.title, organization_id: r.organization_id, organization_name: org?.name ?? null, organization_verified: org?.is_verified ?? null,
      mountain_id: r.mountain_id, event_date: r.event_date, end_date: r.end_date ?? null, start_time: r.start_time, end_time: r.end_time ?? null,
      duration_hours: r.duration_hours ?? null, meeting_point: r.meeting_point, difficulty: r.difficulty, capacity: r.capacity,
      is_public: !!r.is_public, allow_walkins: !!r.allow_walkins, status: r.status, description: r.description, safety_notes: r.safety_notes,
      required_gear: r.required_gear, created_by: r.created_by, created_at: r.created_at, rsvp_confirmed: c.confirmed, rsvp_waitlist: c.waitlist, rsvp_total: c.total,
    };
  });
}

/* ───────────────────────── journal (Paginated) ───────────────────────── */

export async function fetchAdminJournal(filters: AdminJournalFilters, page = 0, limit = 100): Promise<AdminJournalRow[]> {
  const from = page * limit;
  const to = from + limit - 1;

  let query = supabase.from('hiking_journals').select('*').order('created_at', { ascending: false }).range(from, to);
  if (filters.visibility !== 'all') query = query.eq('is_public', filters.visibility === 'public');
  if (filters.year !== null) {
    const start = new Date(Date.UTC(filters.year, filters.month === null ? 0 : filters.month - 1, 1));
    const end = filters.month === null
      ? new Date(Date.UTC(filters.year + 1, 0, 1))
      : new Date(Date.UTC(filters.year, filters.month, 1));
    query = query.gte('created_at', start.toISOString()).lt('created_at', end.toISOString());
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message || 'Failed to fetch journals');

  const rows = (data ?? []) as any[];
  const userIds = Array.from(new Set(rows.map((r) => r.user_id).filter(Boolean)));
  const entryIds = rows.map((r) => r.id);

  const [profilesRes, likesRes] = await Promise.all([
    userIds.length ? supabase.from('profiles').select('id, full_name, email').in('id', userIds) : Promise.resolve({ data: [], error: null } as any),
    entryIds.length ? supabase.from('journal_entry_likes').select('journal_entry_id').in('journal_entry_id', entryIds) : Promise.resolve({ data: [], error: null } as any),
  ]);

  const profileMap = new Map<string, any>((profilesRes.data ?? []).map((p: any) => [p.id, p]));
  const likeMap = new Map<string, number>();
  for (const l of likesRes.data ?? []) {
    const id = (l as any).journal_entry_id;
    likeMap.set(id, (likeMap.get(id) ?? 0) + 1);
  }

  return rows.map((r) => {
    const p = profileMap.get(r.user_id);
    return {
      id: r.id, user_id: r.user_id, author_name: p?.full_name ?? null, author_email: p?.email ?? null, mountain_id: r.mountain_id ?? null,
      viewpoint_id: r.viewpoint_id ?? null, title: r.title ?? '', content: r.content ?? '', images: Array.isArray(r.images) ? r.images : [],
      rating: r.rating ?? null, is_public: !!r.is_public, like_count: likeMap.get(r.id) ?? 0, created_at: r.created_at,
    };
  });
}

export async function deleteAdminJournal(id: string): Promise<{ error: string | null }> {
  try {
    const { data: row } = await supabase.from('hiking_journals').select('images').eq('id', id).maybeSingle();
    const images: string[] = Array.isArray(row?.images) ? row!.images : [];
    const paths = images.map((url) => {
      const marker = '/storage/v1/object/public/journal-images/';
      const idx = url.indexOf(marker);
      return idx >= 0 ? decodeURIComponent(url.slice(idx + marker.length)) : null;
    }).filter((p): p is string => Boolean(p));
    if (paths.length > 0) await supabase.storage.from('journal-images').remove(paths);
    const { error } = await supabase.from('hiking_journals').delete().eq('id', id);
    return { error: error?.message ?? null };
  } catch (e: any) {
    return { error: e?.message ?? 'Delete failed' };
  }
}

/* ───────────────────────── SOS ───────────────────────── */

export async function fetchAdminSos(): Promise<AdminSosRow[]> {
  try {
    const rows = await getSOSAlerts();
    if (rows.length === 0) return [];

    const userIds = Array.from(new Set(rows.map((r: any) => r.user_id).filter(Boolean)));
    let profilesMap = new Map();
    
    if (userIds.length > 0) {
      const { data: profiles, error } = await supabase
        .from('profiles')
        .select('id, full_name, email, contact_number')
        .in('id', userIds);
      if (error) throw new Error(error.message || 'Failed to fetch SOS user details');
      if (profiles) profiles.forEach(p => profilesMap.set(p.id, p));
    }

    return rows.map((r: any, i: number) => {
      const profile = r.user_id ? profilesMap.get(r.user_id) : null;
      return {
        id: r.id ?? `sos-${i}`,
        latitude: r.latitude,
        longitude: r.longitude,
        accuracy: r.accuracy,
        altitude: r.altitude ?? null,
        timestamp: r.timestamp,
        user_id: r.user_id ?? null,
        user_name: profile?.full_name ?? null,
        user_email: profile?.email ?? null,
        contact_number: profile?.contact_number ?? null,
        resolved_at: r.resolved_at ?? null,
        resolved_by: r.resolved_by ?? null,
      };
    });
  } catch (e: any) {
    throw new Error(e?.message || 'Failed to fetch SOS alerts');
  }
}

export async function fetchAdminEmergencyContacts(): Promise<AdminEmergencyContactRow[]> {
  const { data, error } = await supabase.from('emergency_contact_lists').select('user_id, contacts, updated_at').order('updated_at', { ascending: false });
  if (error) throw new Error(error.message || 'Failed to fetch emergency contacts');

  const rows = data ?? [];
  const userIds = rows.map((row) => row.user_id);
  const { data: profiles, error: profilesError } = userIds.length ? await supabase.from('profiles').select('id, full_name, email').in('id', userIds) : { data: [], error: null };
  if (profilesError) throw new Error(profilesError.message || 'Failed to fetch owners');

  const profilesById = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
  return rows.map((row) => {
    const owner = profilesById.get(row.user_id);
    return { user_id: row.user_id, user_name: owner?.full_name ?? null, user_email: owner?.email ?? null, contacts: row.contacts ?? [], updated_at: row.updated_at };
  });
}

/* ───────────────────────── Chat Reports ───────────────────────── */

export async function fetchAdminChatReports(): Promise<any[]> {
  const { data, error } = await supabase
    .from('chat_reports')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message || 'Failed to fetch chat reports');

  const rows = data ?? [];
  const reporterIds = Array.from(new Set(rows.map((r) => r.reporter_id).filter(Boolean)));
  const reportedUserIds = Array.from(new Set(rows.map((r) => r.reported_user_id).filter(Boolean)));
  const profileIds = Array.from(new Set([...reporterIds, ...reportedUserIds]));

  let profilesMap = new Map();
  if (profileIds.length > 0) {
    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, full_name, email')
      .in('id', profileIds);

    if (profiles) {
      profiles.forEach((p) => profilesMap.set(p.id, p));
    }
  }

  return rows.map((r) => ({
    ...r,
    reporter: profilesMap.get(r.reporter_id) || null,
    reported_user: profilesMap.get(r.reported_user_id) || null,
  }));
}

export async function fetchAdminOpenChatReportCount(): Promise<number> {
  const { count, error } = await supabase
    .from('chat_reports')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'open');

  if (error) throw new Error(error.message || 'Failed to fetch open chat report count');
  return count ?? 0;
}

export async function fetchUnreadManagerChangeCount(): Promise<number> {
  const { count, error } = await supabase
    .from('manager_change_notifications')
    .select('id', { count: 'exact', head: true })
    .is('read_at', null);

  if (error) throw new Error(error.message || 'Failed to fetch unread manager update count');
  return count ?? 0;
}

/* ───────────────────────── Audit Log ───────────────────────── */

const AUDIT_USER_ID_KEYS = new Set([
  'user_id',
  'affected_user_id',
  'target_user_id',
  'subject_user_id',
  'reported_user_id',
  'target_id',
  'profile_id',
  'affected_profile_id',
  'target_profile_id',
]);

const collectAuditUserIds = (value: unknown, ids = new Set<string>()): Set<string> => {
  if (Array.isArray(value)) {
    value.forEach((item) => collectAuditUserIds(item, ids));
  } else if (value && typeof value === 'object') {
    Object.entries(value).forEach(([key, item]) => {
      const normalizedKey = key.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
      if (AUDIT_USER_ID_KEYS.has(normalizedKey) && typeof item === 'string' && item) ids.add(item);
      if (['affected_user', 'target_user', 'subject_user', 'reported_user', 'profile'].includes(normalizedKey)
        && item && typeof item === 'object' && !Array.isArray(item)) {
        const profileId = 'id' in item ? item.id : null;
        if (typeof profileId === 'string' && profileId) ids.add(profileId);
      }
      collectAuditUserIds(item, ids);
    });
  }
  return ids;
};

export async function fetchAdminAuditLog(): Promise<any[]> {
  const { data, error } = await supabase
    .from('admin_audit_log')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) throw new Error(error.message || 'Failed to fetch audit log');

  const rows = data ?? [];
  const actorIds = Array.from(new Set(rows.map((r) => r.actor_id).filter(Boolean)));
  const targetIds = Array.from(new Set(rows.map((r) => r.target_id).filter(Boolean)));
  const auditUserIds = rows.flatMap((row) => Array.from(collectAuditUserIds(row)));
  const profileIds = Array.from(new Set([...actorIds, ...targetIds, ...auditUserIds]));

  let profilesMap = new Map();
  if (profileIds.length > 0) {
    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, full_name, email')
      .in('id', profileIds);

    if (profiles) {
      profiles.forEach((p) => profilesMap.set(p.id, p));
    }
  }

  return rows.map((r) => {
    const relatedProfileIds = [
      ...Array.from(collectAuditUserIds(r)),
      r.target_id,
    ].filter((id): id is string => typeof id === 'string' && profilesMap.has(id));
    const affectedUserId = relatedProfileIds.find((id) => id !== r.actor_id) ?? relatedProfileIds[0] ?? null;
    return {
      ...r,
      actor: profilesMap.get(r.actor_id) || null,
      target_profile: profilesMap.get(r.target_id) || null,
      affected_user_profile: affectedUserId ? profilesMap.get(affectedUserId) || null : null,
    };
  });
}

/* ───────────────────────── System Health ───────────────────────── */

export async function fetchSystemHealth() {
  const health: Record<string, { status: 'ok' | 'error' | 'checking', message: string }> = {
    database: { status: 'checking', message: 'Pinging...' },
    auth: { status: 'checking', message: 'Pinging...' },
    weatherApi: { status: 'checking', message: 'Pinging...' },
    speciesApi: { status: 'checking', message: 'Pinging...' },
  };

  try {
    const start = Date.now();
    const { error } = await supabase.from('profiles').select('id', { count: 'exact', head: true }).limit(1);
    if (error) throw error;
    health.database = { status: 'ok', message: `Connected (${Date.now() - start}ms)` };
  } catch (e: any) {
    health.database = { status: 'error', message: e.message || 'Database offline' };
  }

  try {
    const start = Date.now();
    const { error } = await supabase.auth.getSession();
    if (error) throw error;
    health.auth = { status: 'ok', message: `Connected (${Date.now() - start}ms)` };
  } catch (e: any) {
    health.auth = { status: 'error', message: e.message || 'Auth offline' };
  }

  try {
    const start = Date.now();
    const res = await fetch('https://api.open-meteo.com/v1/forecast?latitude=14.5&longitude=121.0&current_weather=true');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    health.weatherApi = { status: 'ok', message: `Operational (${Date.now() - start}ms)` };
  } catch (e: any) {
    health.weatherApi = { status: 'error', message: e.message || 'Weather API unreachable' };
  }

  try {
    const start = Date.now();
    const res = await fetch('https://api.gbif.org/v1/species/1');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    health.speciesApi = { status: 'ok', message: `Operational (${Date.now() - start}ms)` };
  } catch (e: any) {
    health.speciesApi = { status: 'error', message: e.message || 'Species API unreachable' };
  }

  return health;
}

export const adminService = {
  fetchGlobalStats, fetchAdminUsers, fetchAdminOrgs, fetchAdminEvents, fetchAdminJournal, deleteAdminJournal,
  fetchAdminSos, fetchAdminEmergencyContacts, fetchAdminChatReports, fetchAdminOpenChatReportCount,
  fetchUnreadManagerChangeCount, fetchAdminAuditLog, fetchSystemHealth,
};

export default adminService;