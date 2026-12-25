// Admin.tsx — modernized tab content (overview dashboard, card lists, status badges, readable type scale).
// Shell/sidebar and the data layer are unchanged.
import { useEffect, useState, useRef, useMemo, useCallback } from 'react';
import {
  FlatList,
  Image,
  Linking,
  Pressable,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Modal,
  ScrollView,
  TextInput,
  Alert,
  Switch,
  LayoutAnimation,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../store/authStore';
import { useHikesStore } from '../store/hikesStore';
import { useHikeSafetyStore } from '../store/hikeSafetyStore';
import { supabase } from '../lib/supabase';
import { organizationService } from '../services/organizationService';
import { mountainService, type Mountain } from '../services/mountainService';
import type { AdminSafetyRow } from '../services/hikeSafetyService';
import { hikeSafetyService } from '../services/hikeSafetyService';
import {
  adminService,
  getScheduleStatus,
  type AdminUserRow,
  type AdminOrgRow,
  type AdminEventRow,
  type AdminJournalRow,
  type AdminJournalFilters,
  type AdminSosRow,
  type AdminEmergencyContactRow,
  type GlobalStats,
  type ScheduleStatus,
} from '../services/AdminService';
import { formatRangeShort } from '../utils/dateRange';
import UserLocationModal from './UserLocationModal';
import OrganizationReviewQueue from './OrganizationReviewQueue';
import AdminModal from './AdminModal';
import { ConfirmModal } from '../components/organizations/OrgLandscapeShell';
import { AdminListSkeleton, AdminStatsSkeleton } from '../components/admin/AdminsSkeletons';
import Toast, { type ToastHandle } from '../components/Toast';
import {
  CHAT_BG,
  CHAT_ONLINE,
  CHAT_BORDER,
  TEXT_PRIMARY,
  TEXT_MUTED,
  ACCENT_GOLD,
} from '../theme/designTokens';

// Local aliases so the JSX reads like ChatScreen
const SIDEBAR_W = 196;
const PANEL_W = 264;

type Tab =
  | 'overview'
  | 'hikes'
  | 'users'
  | 'orgs'
  | 'events'
  | 'safety'
  | 'emergencies'
  | 'moderation'
  | 'managerChanges'
  | 'auditLog'
  | 'systemHealth';

type HikePeriod = 'day' | 'week' | 'month' | 'year';
const HIKE_PERIOD_OPTIONS: { id: HikePeriod; label: string }[] = [
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'year', label: 'Year' },
];
type UserRoleFilter = 'all' | 'hiker' | 'organization' | 'admin' | 'manager';
const USER_ROLE_OPTIONS: { id: UserRoleFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'hiker', label: 'Hikers' },
  { id: 'organization', label: 'Organizers' },
  { id: 'manager', label: 'Managers' },
  { id: 'admin', label: 'Admins' },
];
type EventStatusFilter = 'all' | 'published' | 'draft' | 'cancelled' | 'completed';
const EVENT_STATUS_OPTIONS: { id: EventStatusFilter; label: string }[] = [
  { id: 'published', label: 'Published' },
  { id: 'draft', label: 'Drafts' },
  { id: 'cancelled', label: 'Cancelled' },
  { id: 'completed', label: 'Completed' },
  { id: 'all', label: 'All' },
];
type SafetyFilter = 'all' | 'active' | 'needs_duration' | 'responded' | 'not_home_yet';
const SAFETY_FILTER_OPTIONS: { id: SafetyFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active alerts' },
  { id: 'needs_duration', label: 'Needs duration' },
  { id: 'responded', label: 'Responded' },
  { id: 'not_home_yet', label: 'Not home yet' },
];
type SosFilter = 'all' | 'active' | 'resolved';
const SOS_FILTER_OPTIONS: { id: SosFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'resolved', label: 'Resolved' },
];

type ManagerChange = {
  id: string;
  manager_id: string | null;
  mountain_id: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  summary: string;
  details: Record<string, { before: unknown; after: unknown }> | null;
  created_at: string;
  read_at: string | null;
  manager_name: string | null;
  mountain_name: string | null;
  entity_name: string | null;
};

const MANAGER_CHANGE_ENTITY_LABELS: Record<string, string> = {
  mountains: 'Mountain details',
  viewpoints: 'Viewpoint',
  mountain_manager_content: 'Trail guide',
  hiking_journals: 'Journal post',
  chat_messages: 'Chat message',
};

const getManagerChangeTitle = (change: ManagerChange) => {
  const action = ({ create: 'added', update: 'updated', delete: 'removed' } as Record<string, string>)[change.action] ?? 'changed';
  const target = change.entity === 'mountains'
    ? change.mountain_name ?? 'a mountain'
    : change.entity === 'mountain_manager_content'
      ? `guide information for ${change.mountain_name ?? 'a mountain'}`
      : change.entity_name ?? MANAGER_CHANGE_ENTITY_LABELS[change.entity] ?? 'mountain information';
  return `${change.manager_name ?? 'Mountain manager'} ${action} ${target}`;
};

const getManagerChangeSubtitle = (change: ManagerChange) => {
  const entityLabel = MANAGER_CHANGE_ENTITY_LABELS[change.entity] ?? 'Mountain update';
  if (change.entity === 'mountains') return entityLabel;
  return [entityLabel, change.mountain_name].filter(Boolean).join(' · ');
};

const isChangeRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isInternalChangeField = (field: string) => {
  const normalized = field.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
  return ['id', 'created_at', 'updated_at', 'updated_by'].includes(normalized)
    || normalized.endsWith('_id');
};

const formatChangeField = (field: string) => field
  .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
  .replace(/[_-]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .replace(/\b\w/g, (letter) => letter.toUpperCase());

const formatChangeValue = (value: unknown): string => {
  if (value === null || value === undefined || value === '') return 'Not set';
  if (Array.isArray(value)) {
    return value.map((item) => formatChangeValue(item)).filter(Boolean).join('\n');
  }
  if (isChangeRecord(value)) {
    return Object.entries(value)
      .filter(([field]) => !isInternalChangeField(field))
      .map(([field, item]) => `${formatChangeField(field)}: ${formatChangeValue(item)}`)
      .join('\n');
  }
  return String(value);
};

const formatAuditDetails = (value: unknown): string => {
  if (value === null || value === undefined || value === '') return '';
  if (Array.isArray(value)) return value.map(formatAuditDetails).filter(Boolean).join('\n');
  if (isChangeRecord(value)) {
    return Object.entries(value)
      .filter(([field]) => !isInternalChangeField(field) && !/(password|token|secret|credential)/i.test(field))
      .map(([field, item]) => `${formatChangeField(field)}: ${formatAuditDetails(item)}`)
      .filter((line) => !line.endsWith(': '))
      .join('\n');
  }
  return String(value).replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, 'record');
};

const getManagerChangeDiffs = (details: ManagerChange['details']) => {
  const flatten = (field: string, before: unknown, after: unknown): { field: string; before: unknown; after: unknown }[] => {
    if (isInternalChangeField(field)) return [];
    if (isChangeRecord(before) || isChangeRecord(after)) {
      const beforeRecord = isChangeRecord(before) ? before : {};
      const afterRecord = isChangeRecord(after) ? after : {};
      return Array.from(new Set([...Object.keys(beforeRecord), ...Object.keys(afterRecord)]))
        .flatMap((key) => flatten(
          field === 'tips_data' ? key : `${field}.${key}`,
          beforeRecord[key],
          afterRecord[key],
        ));
    }
    if (Array.isArray(before) || Array.isArray(after)) {
      if (JSON.stringify(before ?? null) === JSON.stringify(after ?? null)) return [];
      return [{ field, before, after }];
    }
    if (Object.is(before, after)) return [];
    return [{ field, before, after }];
  };

  return Object.entries(details ?? {}).flatMap(([field, change]) =>
    isChangeRecord(change)
      ? flatten(field, change.before, change.after)
      : [],
  );
};

const TABS: { id: Tab; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'overview', label: 'Overview', icon: 'grid-outline' },
  { id: 'hikes', label: 'Hikes', icon: 'trail-sign-outline' },
  { id: 'users', label: 'Users', icon: 'people-outline' },
  { id: 'orgs', label: 'Organizations', icon: 'business-outline' },
  { id: 'events', label: 'Events', icon: 'calendar-outline' },
  { id: 'safety', label: 'Safety', icon: 'shield-checkmark-outline' },
  { id: 'emergencies', label: 'Emergencies', icon: 'alert-circle-outline' },
  { id: 'moderation', label: 'Moderation', icon: 'eye-outline' },
  { id: 'managerChanges', label: 'Manager updates', icon: 'notifications-outline' },
  { id: 'auditLog', label: 'Audit Trail', icon: 'list-outline' },
  { id: 'systemHealth', label: 'System Health', icon: 'server-outline' },
];

const SEEN_DWELL_MS = 3000;

export default function AdminRoute() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  const { user, profile, signOut, clearError } = useAuthStore();
  const { allHikes, fetchAllHikes, isLoading: hikesLoading } = useHikesStore();
  const {
    adminHikes,
    adminEvents,
    adminLoading,
    adminError,
    loadAdminSafety,
    markAdminAlertSeen,
  } = useHikeSafetyStore();

  const [activeTab, setActiveTab] = useState<Tab>('overview');

  // Data
  const [stats, setStats] = useState<GlobalStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);

  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<UserRoleFilter>('all');
  const [expandedUserIds, setExpandedUserIds] = useState<Set<string>>(() => new Set());
  const [managerModalVisible, setManagerModalVisible] = useState(false);
  const [managerTarget, setManagerTarget] = useState<AdminUserRow | null>(null);
  const [managerEnabled, setManagerEnabled] = useState(false);
  const [managerMountains, setManagerMountains] = useState<Mountain[]>([]);
  const [managerMountainIds, setManagerMountainIds] = useState<Set<string>>(new Set());
  const [managerSaving, setManagerSaving] = useState(false);

  const [orgs, setOrgs] = useState<AdminOrgRow[]>([]);
  const [orgsLoading, setOrgsLoading] = useState(false);
  const [orgsError, setOrgsError] = useState<string | null>(null);
  const [orgFilter, setOrgFilter] = useState<'pending' | 'verified' | 'all'>('pending');
  const [busyOrgId, setBusyOrgId] = useState<string | null>(null);

  const [modEvents, setModEvents] = useState<AdminEventRow[]>([]);
  const [modEventsLoading, setModEventsLoading] = useState(false);
  const [modEventsError, setModEventsError] = useState<string | null>(null);
  const [busyEventId, setBusyEventId] = useState<string | null>(null);
  const [cancelEventModalVisible, setCancelEventModalVisible] = useState(false);
  const [cancelEventTarget, setCancelEventTarget] = useState<AdminEventRow | null>(null);
  const [eventFilter, setEventFilter] = useState<EventStatusFilter>('published');
  const [expandedEventIds, setExpandedEventIds] = useState<Set<string>>(() => new Set());

  const [safetyFilter, setSafetyFilter] = useState<SafetyFilter>('all');
  const [expandedSafetyIds, setExpandedSafetyIds] = useState<Set<string>>(() => new Set());

  const [sosRows, setSosRows] = useState<AdminSosRow[]>([]);
  const [sosFilter, setSosFilter] = useState<SosFilter>('all');
  const [sosLoading, setSosLoading] = useState(false);
  const [sosError, setSosError] = useState<string | null>(null);
  const [resolvingSosId, setResolvingSosId] = useState<string | null>(null);
  const [selectedSos, setSelectedSos] = useState<AdminSosRow | null>(null);
  const [emergencyContacts, setEmergencyContacts] = useState<AdminEmergencyContactRow[]>([]);
  const [emergencyContactsLoading, setEmergencyContactsLoading] = useState(false);
  const [emergencyContactsError, setEmergencyContactsError] = useState<string | null>(null);

  // Pagination
  const [journal, setJournal] = useState<AdminJournalRow[]>([]);
  const [journalLoading, setJournalLoading] = useState(false);
  const [journalError, setJournalError] = useState<string | null>(null);
  const [journalVisibility, setJournalVisibility] = useState<AdminJournalFilters['visibility']>('public');
  const [journalYear, setJournalYear] = useState<number | null>(null);
  const [journalMonth, setJournalMonth] = useState<number | null>(null);
  const [journalFilterModalVisible, setJournalFilterModalVisible] = useState(false);
  const [journalPage, setJournalPage] = useState(0);
  const [journalHasMore, setJournalHasMore] = useState(true);

  const [managerChanges, setManagerChanges] = useState<ManagerChange[]>([]);
  const [unreadManagerCount, setUnreadManagerCount] = useState(0);
  const [selectedManagerChange, setSelectedManagerChange] = useState<ManagerChange | null>(null);
  const managerChangesLoaded = useRef(false);
  const managerChangesVisibleSince = useRef<number | null>(null);
  const managerChangesRef = useRef(managerChanges);
  managerChangesRef.current = managerChanges;
  const safetyRowsRef = useRef<AdminSafetyRow[]>([]);
  safetyRowsRef.current = [...adminHikes, ...adminEvents];
  const safetyVisibleSince = useRef<number | null>(null);

  // Moderation & Audit
  const [moderationTab, setModerationTab] = useState<'journal' | 'reports'>('journal');
  const [chatReports, setChatReports] = useState<any[]>([]);
  const [openChatReportCount, setOpenChatReportCount] = useState(0);
  const [chatReportsLoading, setChatReportsLoading] = useState(false);
  const [chatReportFilter, setChatReportFilter] = useState<'all' | 'open' | 'dismissed'>('all');
  const [expandedModerationIds, setExpandedModerationIds] = useState<Set<string>>(() => new Set());
  const [chatReportToRemove, setChatReportToRemove] = useState<any | null>(null);
  const [removingChatReport, setRemovingChatReport] = useState(false);
  const [chatReportRemovalError, setChatReportRemovalError] = useState<string | null>(null);
  const [auditLog, setAuditLog] = useState<any[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);

  // System Health
  const [systemHealth, setSystemHealth] = useState<Record<string, { status: string, message: string }> | null>(null);
  const [healthIssueCount, setHealthIssueCount] = useState(0);
  const [healthLoading, setHealthLoading] = useState(false);

  const [hikeSearch, setHikeSearch] = useState('');
  const [hikePeriod, setHikePeriod] = useState<HikePeriod>('day');
  const [expandedHikeIds, setExpandedHikeIds] = useState<Set<string>>(() => new Set());

  // Modals
  const [locationModalVisible, setLocationModalVisible] = useState(false);
  const [locationModalUser, setLocationModalUser] = useState<AdminUserRow | null>(null);
  const [makeAdminModalVisible, setMakeAdminModalVisible] = useState(false);
  const [makeAdminTarget, setMakeAdminTarget] = useState<AdminUserRow | null>(null);
  const [deleteUserModalVisible, setDeleteUserModalVisible] = useState(false);
  const [deleteUserTarget, setDeleteUserTarget] = useState<AdminUserRow | null>(null);
  const [deleteJournalModalVisible, setDeleteJournalModalVisible] = useState(false);
  const [deleteJournalTarget, setDeleteJournalTarget] = useState<AdminJournalRow | null>(null);
  const [attendeesModalVisible, setAttendeesModalVisible] = useState(false);
  const [attendeesModalEvent, setAttendeesModalEvent] = useState<AdminEventRow | null>(null);
  const [attendeesList, setAttendeesList] = useState<any[]>([]);
  const [attendeesLoading, setAttendeesLoading] = useState(false);
  const [attendeesError, setAttendeesError] = useState<string | null>(null);
  const [durationModalVisible, setDurationModalVisible] = useState(false);
  const [durationTarget, setDurationTarget] = useState<AdminSafetyRow | null>(null);
  const [durationValue, setDurationValue] = useState('');

  const toastRef = useRef<ToastHandle>(null);
  const toastDisplayTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((type: 'success' | 'error' | 'warning', title: string, msg: string) => {
    if (toastDisplayTimer.current) clearTimeout(toastDisplayTimer.current);
    // Let AdminModal's native modal finish its 200 ms exit before presenting the toast modal.
    toastDisplayTimer.current = setTimeout(() => {
      toastRef.current?.show({ type, title, message: msg });
      toastDisplayTimer.current = null;
    }, 250);
  }, []);
  const callEmergencyContact = useCallback(async (phone: string) => {
    try {
      await Linking.openURL(`tel:${phone.trim()}`);
    } catch {
      showToast('error', 'Unable to call', 'This device could not open the phone dialer.');
    }
  }, [showToast]);
  useEffect(() => () => {
    if (toastDisplayTimer.current) clearTimeout(toastDisplayTimer.current);
  }, []);

  // Logout confirm
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const openLogoutConfirm = () => setShowLogoutConfirm(true);
  const dismissLogoutConfirm = () => setShowLogoutConfirm(false);
  const confirmLogout = async () => {
    setShowLogoutConfirm(false);
    try {
      clearError();
      await signOut();
      const error = useAuthStore.getState().error;
      if (error) {
        showToast('error', 'Sign Out Failed', error);
        return;
      }
      router.replace('/Login');
    } catch (error) {
      showToast('error', 'Sign Out Failed', error instanceof Error ? error.message : 'Unable to sign out.');
    }
  };

  // Fetchers
  const fetchStats = async () => { 
    setStatsLoading(true); setStatsError(null);
    try { setStats(await adminService.fetchGlobalStats()); } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Failed to fetch stats';
      setStatsError(message);
      showToast('error', 'Stats Failed', message);
    } finally { setStatsLoading(false); } 
  };
  
  const fetchUsers = async () => { 
    setUsersLoading(true); setUsersError(null);
    try { setUsers(await adminService.fetchAdminUsers()); } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Failed to fetch users';
      setUsersError(message);
      showToast('error', 'Users Failed to Load', message);
    } finally { setUsersLoading(false); } 
  };
  
  const fetchOrgs = async () => { 
    setOrgsLoading(true); setOrgsError(null);
    try { setOrgs(await adminService.fetchAdminOrgs()); } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Failed to fetch organizations';
      setOrgsError(message);
      showToast('error', 'Organizations Failed to Load', message);
    } finally { setOrgsLoading(false); } 
  };
  
  const fetchModEvents = async () => { 
    setModEventsLoading(true); setModEventsError(null);
    try { setModEvents(await adminService.fetchAdminEvents()); } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Failed to fetch events';
      setModEventsError(message);
      showToast('error', 'Events Failed to Load', message);
    } finally { setModEventsLoading(false); } 
  };
  
  const fetchSos = async () => { 
    setSosLoading(true); setSosError(null);
    try { setSosRows(await adminService.fetchAdminSos()); } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Failed to fetch SOS alerts';
      setSosError(message);
      showToast('error', 'SOS Alerts Failed to Load', message);
    } finally { setSosLoading(false); } 
  };

  const resolveSos = async (sosId: string) => {
    setResolvingSosId(sosId);
    try {
      const { error: resolveError } = await supabase.rpc('admin_resolve_sos', { p_sos_id: sosId });
      if (resolveError) throw new Error(resolveError.message);

      const { data: resolvedAlert, error: verifyError } = await supabase
        .from('hiker_locations')
        .select('resolved_at, resolved_by')
        .eq('id', sosId)
        .eq('is_sos', true)
        .maybeSingle();
      if (verifyError) throw new Error(verifyError.message);
      if (!resolvedAlert?.resolved_at) {
        throw new Error('The SOS alert was not marked as resolved in the database.');
      }

      setSosRows((current) => current.map((row) => (
        String(row.id) === sosId
          ? { ...row, resolved_at: resolvedAlert.resolved_at, resolved_by: resolvedAlert.resolved_by }
          : row
      )));
      void fetchStats();
      showToast('success', 'SOS Resolved', 'The alert has been marked as resolved.');
    } catch (error) {
      showToast('error', 'Resolve Failed', error instanceof Error ? error.message : 'Unable to resolve the SOS alert.');
    } finally {
      setResolvingSosId(null);
    }
  };

  const markSafetyAlertSeen = useCallback(async (alertId: string, silent = false) => {
    try {
      const error = await markAdminAlertSeen(alertId);
      if (error) {
        showToast('error', 'Unable to Mark Alert Seen', error);
        return;
      }
      if (!silent) showToast('success', 'Alert Marked Seen', 'The safety alert has been marked as seen.');
    } catch (error) {
      showToast('error', 'Unable to Mark Alert Seen', error instanceof Error ? error.message : 'Unable to update the safety alert.');
    }
  }, [markAdminAlertSeen, showToast]);
  
  const fetchEmergencyContacts = async () => {
    setEmergencyContactsLoading(true); setEmergencyContactsError(null);
    try { setEmergencyContacts(await adminService.fetchAdminEmergencyContacts()); } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unable to load emergency contacts.';
      setEmergencyContactsError(message);
      showToast('error', 'Contacts Failed to Load', message);
    } finally { setEmergencyContactsLoading(false); }
  };
  
  const fetchJournal = async (page = 0) => {
    setJournalLoading(true); setJournalError(null);
    try {
      const filters: AdminJournalFilters = { visibility: journalVisibility, year: journalYear, month: journalMonth };
      const data = await adminService.fetchAdminJournal(filters, page);
      if (page === 0) setJournal(data); else setJournal(prev => [...prev, ...data]);
      setJournalPage(page);
      setJournalHasMore(data.length >= 100);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Failed to fetch journals';
      setJournalError(message);
      showToast('error', 'Journal Failed to Load', message);
    } finally { setJournalLoading(false); }
  };
  
  const fetchManagerChanges = async () => {
    try {
      const { data, error } = await supabase.from('manager_change_notifications').select('id, manager_id, mountain_id, action, entity, entity_id, summary, details, created_at, read_at').order('created_at', { ascending: false }).limit(100);
      if (error) { showToast('error', 'Notification Load Failed', error.message); return; }
      const changes = data ?? [];
      const managerIds = Array.from(new Set(changes.map((change) => change.manager_id).filter((id): id is string => !!id)));
      const mountainIds = Array.from(new Set(changes.map((change) => change.mountain_id).filter((id): id is string => !!id)));
      const viewpointIds = Array.from(new Set(changes.filter((change) => change.entity === 'viewpoints').map((change) => change.entity_id).filter((id): id is string => !!id)));
      const journalIds = Array.from(new Set(changes.filter((change) => change.entity === 'hiking_journals').map((change) => change.entity_id).filter((id): id is string => !!id)));

      const [profilesResult, mountainsResult, viewpointsResult, journalsResult] = await Promise.all([
        managerIds.length ? supabase.from('profiles').select('id, full_name, email').in('id', managerIds) : Promise.resolve({ data: [], error: null }),
        mountainIds.length ? supabase.from('mountains').select('id, name').in('id', mountainIds) : Promise.resolve({ data: [], error: null }),
        viewpointIds.length ? supabase.from('viewpoints').select('id, name').in('id', viewpointIds) : Promise.resolve({ data: [], error: null }),
        journalIds.length ? supabase.from('hiking_journals').select('id, title').in('id', journalIds) : Promise.resolve({ data: [], error: null }),
      ]);
      const lookupErrors = [profilesResult.error, mountainsResult.error, viewpointsResult.error, journalsResult.error].filter(Boolean);
      if (lookupErrors.length) {
        showToast('error', 'Some manager update names are unavailable', lookupErrors.map((lookupError) => lookupError?.message).filter(Boolean).join('; '));
      }

      const profileNames = new Map((profilesResult.data ?? []).map((profile) => [profile.id, profile.full_name || profile.email]));
      const mountainNames = new Map((mountainsResult.data ?? []).map((mountain) => [mountain.id, mountain.name]));
      const viewpointNames = new Map((viewpointsResult.data ?? []).map((viewpoint) => [viewpoint.id, viewpoint.name]));
      const journalNames = new Map((journalsResult.data ?? []).map((journal) => [journal.id, journal.title]));

      setManagerChanges(changes.map((change) => ({
        ...change,
        manager_name: change.manager_id ? profileNames.get(change.manager_id) ?? null : null,
        mountain_name: change.mountain_id ? mountainNames.get(change.mountain_id) ?? null : null,
        entity_name: change.entity === 'viewpoints'
          ? viewpointNames.get(change.entity_id ?? '') ?? null
          : change.entity === 'hiking_journals'
            ? journalNames.get(change.entity_id ?? '') ?? null
            : null,
      })));
      void fetchUnreadManagerChangeCount();
      managerChangesLoaded.current = true;
      if (activeTab === 'managerChanges' && managerChangesVisibleSince.current === null) {
        managerChangesVisibleSince.current = Date.now();
      }
    } catch (error) {
      showToast('error', 'Notification Load Failed', error instanceof Error ? error.message : 'Unable to load manager notifications.');
    }
  };

  const markManagerChangesRead = useCallback(async (ids: string[]) => {
    if (ids.length === 0) return;
    const readAt = new Date().toISOString();
    try {
      const { error } = await supabase
        .from('manager_change_notifications')
        .update({ read_at: readAt })
        .in('id', ids)
        .is('read_at', null);
      if (error) {
        showToast('error', 'Unable to mark manager updates read', error.message);
        return;
      }
      setManagerChanges((rows) => rows.map((row) => ids.includes(row.id) ? { ...row, read_at: readAt } : row));
      void adminService.fetchUnreadManagerChangeCount()
        .then(setUnreadManagerCount)
        .catch((error: unknown) => showToast('error', 'Unable to refresh manager updates', error instanceof Error ? error.message : 'Unable to update the unread count.'));
    } catch (error) {
      showToast('error', 'Unable to mark manager updates read', error instanceof Error ? error.message : 'Unable to update manager notifications.');
    }
  }, [showToast]);
  
  const fetchChatReports = async () => {
    setChatReportsLoading(true);
    try {
      const reports = await adminService.fetchAdminChatReports();
      setChatReports(reports);
      setOpenChatReportCount(reports.filter((report) => report.status === 'open').length);
    } catch (e: unknown) {
      showToast('error', 'Reports Failed', e instanceof Error ? e.message : 'Unable to load reports.');
    } finally { setChatReportsLoading(false); }
  };

  const fetchOpenChatReportCount = async () => {
    try {
      setOpenChatReportCount(await adminService.fetchAdminOpenChatReportCount());
    } catch (error) {
      showToast('error', 'Moderation Count Failed', error instanceof Error ? error.message : 'Unable to load open chat reports.');
    }
  };

  const fetchUnreadManagerChangeCount = async () => {
    try {
      setUnreadManagerCount(await adminService.fetchUnreadManagerChangeCount());
    } catch (error) {
      showToast('error', 'Manager Update Count Failed', error instanceof Error ? error.message : 'Unable to load unread manager updates.');
    }
  };
  
  const fetchAuditLog = async () => {
    setAuditLoading(true);
    try { setAuditLog(await adminService.fetchAdminAuditLog()); } catch (e: unknown) { showToast('error', 'Audit Log Failed', e instanceof Error ? e.message : 'Unable to load the audit log.'); } finally { setAuditLoading(false); }
  };

  const fetchHealth = async () => {
    setHealthLoading(true);
    try {
      const health = await adminService.fetchSystemHealth();
      setSystemHealth(health);
      setHealthIssueCount(Object.values(health).filter((check) => check.status === 'error').length);
    } catch (e: unknown) {
      showToast('error', 'Health Check Failed', e instanceof Error ? e.message : 'Unable to check system health.');
    } finally { setHealthLoading(false); }
  };

  const loadAllHikes = async () => {
    const error = await fetchAllHikes();
    if (error) showToast('error', 'Hikes Failed to Load', error);
  };

  useEffect(() => {
    if (adminError) showToast('error', 'Safety Data Failed to Load', adminError);
  }, [adminError, showToast]);

  const resolveChatReport = async (reportId: string, status: 'resolved' | 'dismissed') => {
    try {
      const { error } = await supabase.rpc('admin_resolve_chat_report', {
        p_report_id: reportId,
        p_status: status,
      });
      if (error) {
        showToast('error', 'Report Update Failed', error.message);
        return;
      }
      showToast('success', status === 'resolved' ? 'Report Resolved' : 'Report Dismissed', 'The report status has been updated.');
      void fetchChatReports();
    } catch (error) {
      showToast('error', 'Report Update Failed', error instanceof Error ? error.message : 'Unable to update the report.');
    }
  };

  const removeReportedChatMessage = async () => {
    if (!chatReportToRemove || removingChatReport) return;
    setRemovingChatReport(true);
    setChatReportRemovalError(null);
    try {
      const { data, error } = await supabase.rpc('admin_remove_reported_chat_message', {
        p_report_id: String(chatReportToRemove.id),
      });
      if (error) {
        setChatReportRemovalError(error.message);
        return;
      }
      setChatReportToRemove(null);
      showToast(
        'success',
        'Message Removed',
        data ? 'The reported message was removed and the report resolved.' : 'The message was already removed; the report was resolved.',
      );
      void fetchChatReports();
    } catch (error) {
      setChatReportRemovalError(error instanceof Error ? error.message : 'Unable to remove the reported message.');
    } finally {
      setRemovingChatReport(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    if (!profile?.is_admin) { router.replace('/Home'); return; }
    fetchStats();
    void loadAllHikes();
    void loadAdminSafety();
    void fetchOpenChatReportCount();
    void fetchUnreadManagerChangeCount();
    void fetchHealth();
  }, [user, profile?.is_admin, router]);

  // Realtime subscriptions
  useEffect(() => {
    if (!profile?.is_admin || !user?.id) return;
    
    const managerChannel = supabase.channel(`manager-updates-${user.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'manager_change_notifications' }, () => {
        void fetchManagerChanges();
      }).subscribe();

    const moderationChannel = supabase.channel(`admin-moderation-${user.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'chat_reports' }, () => {
        void fetchOpenChatReportCount();
        if (activeTab === 'moderation' && moderationTab === 'reports') void fetchChatReports();
      }).subscribe();

    const alertsChannel = supabase.channel(`admin-alerts-${user.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'admin_alerts' }, () => {
        fetchStats();
        if (activeTab === 'emergencies') fetchSos();
        if (activeTab === 'safety') loadAdminSafety();
      }).subscribe();

    const sosChannel = supabase.channel(`admin-sos-${user.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'hiker_locations', filter: 'is_sos=eq.true' }, () => {
        void fetchStats();
        if (activeTab === 'emergencies') void fetchSos();
      }).subscribe();

    return () => {
      void supabase.removeChannel(managerChannel);
      void supabase.removeChannel(moderationChannel);
      void supabase.removeChannel(alertsChannel);
      void supabase.removeChannel(sosChannel);
    };
  }, [profile?.is_admin, user?.id, activeTab, moderationTab]);

  useEffect(() => {
    if (activeTab === 'overview') fetchStats();
    else if (activeTab === 'users') { fetchUsers(); fetchEmergencyContacts(); }
    else if (activeTab === 'orgs') fetchOrgs();
    else if (activeTab === 'events') fetchModEvents();
    else if (activeTab === 'safety') { loadAdminSafety(); fetchUsers(); fetchEmergencyContacts(); }
    else if (activeTab === 'emergencies') { fetchSos(); fetchEmergencyContacts(); }
    else if (activeTab === 'managerChanges') fetchManagerChanges();
    else if (activeTab === 'auditLog') fetchAuditLog();
    else if (activeTab === 'systemHealth') fetchHealth();
    else if (activeTab === 'moderation') { 
      if (moderationTab === 'journal') fetchJournal(0); 
      else if (moderationTab === 'reports') fetchChatReports();
    }
  }, [activeTab, moderationTab, journalVisibility, journalYear, journalMonth]);

  useEffect(() => {
    if (activeTab !== 'safety') {
      safetyVisibleSince.current = null;
      return;
    }
    if (adminLoading || adminError) {
      safetyVisibleSince.current = null;
      return;
    }
    if (safetyVisibleSince.current === null) safetyVisibleSince.current = Date.now();
  }, [activeTab, adminLoading, adminError]);

  useEffect(() => {
    if (activeTab === 'managerChanges') {
      managerChangesVisibleSince.current = managerChangesLoaded.current ? Date.now() : null;
      return () => {
        const visibleSince = managerChangesVisibleSince.current;
        managerChangesVisibleSince.current = null;
        if (visibleSince === null || Date.now() - visibleSince < SEEN_DWELL_MS) return;
        const unreadIds = managerChangesRef.current.filter((change) => !change.read_at).map((change) => change.id);
        void markManagerChangesRead(unreadIds);
      };
    }
    if (activeTab === 'safety') {
      safetyVisibleSince.current = null;
      return () => {
        const visibleSince = safetyVisibleSince.current;
        safetyVisibleSince.current = null;
        if (visibleSince === null || Date.now() - visibleSince < SEEN_DWELL_MS) return;
        const alertIds = safetyRowsRef.current
          .filter((row) => row.response_status === 'got_home' && row.active_alert_id && !row.seen)
          .map((row) => row.active_alert_id!);
        void Promise.all(alertIds.map((id) => markSafetyAlertSeen(id, true)));
      };
    }
  }, [activeTab, markManagerChangesRead, markSafetyAlertSeen]);

  const refreshCurrentTab = () => {
    if (activeTab === 'overview') fetchStats();
    else if (activeTab === 'hikes') void loadAllHikes();
    else if (activeTab === 'users') { fetchUsers(); fetchEmergencyContacts(); }
    else if (activeTab === 'orgs') fetchOrgs();
    else if (activeTab === 'events') fetchModEvents();
    else if (activeTab === 'safety') { loadAdminSafety(); fetchUsers(); fetchEmergencyContacts(); }
    else if (activeTab === 'emergencies') { fetchSos(); fetchEmergencyContacts(); }
    else if (activeTab === 'managerChanges') fetchManagerChanges();
    else if (activeTab === 'auditLog') fetchAuditLog();
    else if (activeTab === 'systemHealth') fetchHealth();
    else if (activeTab === 'moderation') { 
      if (moderationTab === 'journal') fetchJournal(0); 
      else if (moderationTab === 'reports') fetchChatReports();
    }
  };

  // Actions
  const updateUserAdmin = async (userId: string, isAdmin: boolean) => {
    try {
      const { error } = await supabase.rpc('admin_set_admin_status', { p_user_id: userId, p_is_admin: isAdmin });
      if (error) { showToast('error', 'Update Failed', error.message); return; }
      showToast('success', 'Admin Updated', `Privileges have been ${isAdmin ? 'granted' : 'removed'}.`);
      void fetchUsers();
    } catch (error) {
      showToast('error', 'Update Failed', error instanceof Error ? error.message : 'Unable to update admin privileges.');
    }
  };

  const openManagerAssignments = async (target: AdminUserRow) => {
    if (target.id === user?.id) { showToast('warning', 'Not Allowed', 'You cannot change your own manager role.'); return; }
    try {
      const [mountains, assignments] = await Promise.all([
        mountainService.fetchMountains(true),
        supabase.from('mountain_manager_assignments').select('mountain_id').eq('manager_id', target.id),
      ]);
      if (assignments.error) throw new Error(assignments.error.message);
      setManagerTarget(target); setManagerEnabled(target.role === 'manager'); setManagerMountains(mountains);
      setManagerMountainIds(new Set((assignments.data ?? []).map((row) => row.mountain_id))); setManagerModalVisible(true);
    } catch (error) { showToast('error', 'Unable to load mountains', error instanceof Error ? error.message : 'Try again.'); }
  };
  
  const saveManagerAssignments = async () => {
    if (!managerTarget) return;
    setManagerSaving(true);
    try {
      const { error } = await supabase.rpc('set_mountain_manager', { p_manager_id: managerTarget.id, p_mountain_ids: Array.from(managerMountainIds), p_make_manager: managerEnabled });
      if (error) { showToast('error', 'Manager Update Failed', error.message); return; }
      setManagerModalVisible(false); setManagerTarget(null);
      showToast('success', managerEnabled ? 'Manager Updated' : 'Manager Removed', managerEnabled ? 'Mountain access assignments have been saved.' : 'Manager role and mountain assignments were removed.');
      void fetchUsers();
    } catch (error) {
      showToast('error', 'Manager Update Failed', error instanceof Error ? error.message : 'Unable to update manager assignments.');
    } finally {
      setManagerSaving(false);
    }
  };
  
  const deleteUser = async (userId: string) => {
    try {
      const { error } = await supabase.rpc('admin_delete_user', { p_user_id: userId });
      if (error) { showToast('error', 'Delete Failed', error.message); return; }
      showToast('success', 'User Deleted', 'The user account and all data have been permanently removed.');
      void fetchUsers();
    } catch (error) {
      showToast('error', 'Delete Failed', error instanceof Error ? error.message : 'Unable to delete the user.');
    }
  };
  
  const handleSuspendOrg = async (org: AdminOrgRow) => {
    setBusyOrgId(org.id);
    try {
      const { error } = await organizationService.adminReviewOrganization({
        organizationId: org.id,
        action: 'suspended',
        notes: 'Suspended by an administrator from the organization list.',
      });
      if (error) { showToast('error', 'Update Failed', error); return; }
      showToast('success', 'Organization Suspended', `${org.name} can no longer publish events.`);
      void fetchOrgs(); void fetchStats();
    } catch (error) {
      showToast('error', 'Update Failed', error instanceof Error ? error.message : 'Unable to suspend organization.');
    } finally {
      setBusyOrgId(null);
    }
  };

  const handleUnsuspendOrg = async (org: AdminOrgRow) => {
    setBusyOrgId(org.id);
    try {
      const { error } = await organizationService.adminUnsuspendOrganization(org.id);
      if (error) { showToast('error', 'Update Failed', error); return; }
      showToast('success', 'Organization Unsuspended', `${org.name} can publish new events again. Existing events remain drafts.`);
      void fetchOrgs(); void fetchStats();
    } catch (error) {
      showToast('error', 'Update Failed', error instanceof Error ? error.message : 'Unable to unsuspend organization.');
    } finally {
      setBusyOrgId(null);
    }
  };
  
  const handleAdminCancelEvent = (eventId: string) => {
    const ev = modEvents.find((e) => e.id === eventId);
    if (!ev) return;
    setCancelEventTarget(ev);
    setCancelEventModalVisible(true);
  };

  const closeCancelEventModal = () => {
    if (busyEventId === cancelEventTarget?.id) return;
    setCancelEventModalVisible(false);
    setCancelEventTarget(null);
  };

  const submitAdminCancelEvent = async () => {
    const event = cancelEventTarget;
    if (!event || busyEventId === event.id) return;
    setBusyEventId(event.id);
    try {
      const { error } = await organizationService.adminCancelEvent(event.id);
      if (error) { showToast('error', 'Update Failed', error); return; }
      setCancelEventModalVisible(false);
      setCancelEventTarget(null);
      showToast('success', 'Event Cancelled', 'The organizer has been notified by the status change.');
      void fetchModEvents(); void fetchStats();
    } catch (error) {
      showToast('error', 'Update Failed', error instanceof Error ? error.message : 'Unable to cancel the event.');
    } finally {
      setBusyEventId(null);
    }
  };
  
  const handleAdminReinstateEvent = async (eventId: string) => {
    setBusyEventId(eventId);
    try {
      const { error } = await organizationService.adminReinstateEvent(eventId);
      if (error) { showToast('error', 'Reinstate Failed', error); return; }
      showToast('success', 'Event Reinstated', 'The event is visible again.');
      void fetchModEvents(); void fetchStats();
    } catch (error) {
      showToast('error', 'Reinstate Failed', error instanceof Error ? error.message : 'Unable to reinstate the event.');
    } finally {
      setBusyEventId(null);
    }
  };
  
  const openAttendees = async (event: AdminEventRow) => {
    setAttendeesModalEvent(event); setAttendeesModalVisible(true); setAttendeesLoading(true); setAttendeesError(null);
    try { setAttendeesList(await organizationService.getEventAttendees(event.id)); } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to load attendees';
      setAttendeesError(message);
      showToast('error', 'Attendees Failed to Load', message);
    } finally { setAttendeesLoading(false); }
  };
  
  const openDurationModal = (row: AdminSafetyRow) => {
    setDurationTarget(row); setDurationValue(row.event_duration_hours ? String(row.event_duration_hours) : ''); setDurationModalVisible(true);
  };
  
  const submitDuration = async () => {
    if (!durationTarget?.event_id) return;
    const hrs = Number(durationValue);
    if (!Number.isFinite(hrs) || hrs <= 0) { showToast('warning', 'Invalid duration', 'Enter a positive number of hours.'); return; }
    try {
      const { error } = await hikeSafetyService.setEventDuration({ eventId: durationTarget.event_id, durationHours: hrs });
      if (error) { showToast('error', 'Update Failed', error); return; }
      setDurationModalVisible(false); setDurationTarget(null);
      showToast('success', 'Duration set', 'The safety check has been re-planned.');
      void loadAdminSafety();
    } catch (error) {
      showToast('error', 'Update Failed', error instanceof Error ? error.message : 'Unable to update the event duration.');
    }
  };
  
  const confirmDeleteJournal = (entry: AdminJournalRow) => { setDeleteJournalTarget(entry); setDeleteJournalModalVisible(true); };
  
  const submitDeleteJournal = async () => {
    if (!deleteJournalTarget) return;
    try {
      const { error } = await adminService.deleteAdminJournal(deleteJournalTarget.id);
      setDeleteJournalModalVisible(false); setDeleteJournalTarget(null);
      if (error) { showToast('error', 'Delete Failed', error); return; }
      showToast('success', 'Journal Deleted', 'The entry and its photos were removed.');
      void fetchJournal(0);
    } catch (error) {
      showToast('error', 'Delete Failed', error instanceof Error ? error.message : 'Unable to delete the journal entry.');
    }
  };

  // Derived
  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userRoleFilter !== 'all') { const role = u.role ?? (u.is_admin ? 'admin' : 'hiker'); if (role !== userRoleFilter) return false; }
      if (!q) return true;
      return u.email.toLowerCase().includes(q) || (u.name ?? '').toLowerCase().includes(q) || (u.username ?? '').toLowerCase().includes(q);
    });
  }, [users, userSearch, userRoleFilter]);
  
  const filteredOrgs = useMemo(() => orgs.filter((o) => orgFilter === 'all' ? true : orgFilter === 'verified' ? o.is_verified : !o.is_verified), [orgs, orgFilter]);
  const filteredModEvents = useMemo(() => modEvents.filter((e) => eventFilter === 'all' ? true : e.status === eventFilter), [modEvents, eventFilter]);
  
  const filteredHikes = useMemo(() => {
    const q = hikeSearch.trim().toLowerCase();
    if (!q) return allHikes;
    return allHikes.filter((h) => (h.user?.name ?? '').toLowerCase().includes(q) || (h.user?.email ?? '').toLowerCase().includes(q) || (h.mountain_name ?? '').toLowerCase().includes(q));
  }, [allHikes, hikeSearch]);

  const periodHikes = useMemo(() => {
    const { start, end } = getHikePeriodBounds(hikePeriod);
    return filteredHikes.filter((hike) => {
      const hikeStart = parseDay(hike.date);
      if (!hikeStart) return false;
      const parsedEnd = parseDay(hike.end_date);
      const hikeEnd = parsedEnd && parsedEnd >= hikeStart ? parsedEnd : hikeStart;
      return hikeStart <= end && hikeEnd >= start;
    });
  }, [filteredHikes, hikePeriod]);

  const toggleHikeCard = (hikeId: string) => {
    configureExpandableCardAnimation();
    setExpandedHikeIds((current) => {
      const next = new Set(current);
      if (next.has(hikeId)) next.delete(hikeId);
      else next.add(hikeId);
      return next;
    });
  };

  const toggleUserCard = (userId: string) => {
    configureExpandableCardAnimation();
    setExpandedUserIds((current) => {
      const next = new Set(current);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const toggleEventCard = (eventId: string) => {
    configureExpandableCardAnimation();
    setExpandedEventIds((current) => {
      const next = new Set(current);
      if (next.has(eventId)) next.delete(eventId);
      else next.add(eventId);
      return next;
    });
  };

  const toggleModerationCard = (cardId: string) => {
    configureExpandableCardAnimation();
    setExpandedModerationIds((current) => {
      const next = new Set(current);
      if (next.has(cardId)) next.delete(cardId);
      else next.add(cardId);
      return next;
    });
  };

  const toggleSafetyCard = (safetyId: string) => {
    configureExpandableCardAnimation();
    setExpandedSafetyIds((current) => {
      const next = new Set(current);
      if (next.has(safetyId)) next.delete(safetyId);
      else next.add(safetyId);
      return next;
    });
  };
  
  const matchesSafetyFilter = (row: AdminSafetyRow) => {
    const active = !!row.active_alert_id && !row.seen;
    if (safetyFilter === 'active') return active;
    if (safetyFilter === 'needs_duration') return !!row.needs_duration;
    if (safetyFilter === 'responded') return row.response_status !== 'pending';
    if (safetyFilter === 'not_home_yet') return row.response_status === 'not_home_yet';
    return true;
  };
  
  const activeAlertCount = [...adminHikes, ...adminEvents].filter((r) => !!r.active_alert_id && !r.seen).length;
  const pendingOrgCount = stats?.pendingOrgs ?? orgs.filter((o) => !o.is_verified).length;
  const contactNumbersByUserId = useMemo(
    () => new Map(users.map((adminUser) => [adminUser.id, adminUser.contact_number])),
    [users]
  );
  const emergencyContactsByUserId = useMemo(
    () => new Map(emergencyContacts.map((row) => [row.user_id, row.contacts])),
    [emergencyContacts]
  );
  const renderSafetyRow = (row: AdminSafetyRow) => {
    const safetyId = `${row.kind}:${row.check_id}`;
    return (
    <SafetyRow
      key={safetyId}
      row={row}
      expanded={expandedSafetyIds.has(safetyId)}
      onToggle={() => toggleSafetyCard(safetyId)}
      onMarkSeen={markSafetyAlertSeen}
      onSetDuration={openDurationModal}
      contactNumber={contactNumbersByUserId.get(row.subject_user_id) ?? null}
      contactNumberLoading={usersLoading}
      contactNumberError={usersError}
      emergencyContacts={emergencyContactsByUserId.get(row.subject_user_id) ?? []}
      emergencyContactsLoading={emergencyContactsLoading}
      emergencyContactsError={emergencyContactsError}
    />
    );
  };

  // ── Layout + derived display data ──
  const GRID_GAP = 10;
  const contentW = Math.max(260, width - SIDEBAR_W - 32 - 1 - 28);
  const tileCols = contentW >= 480 ? 4 : 2;
  const tileW = Math.floor((contentW - GRID_GAP * (tileCols - 1)) / tileCols);
  const panelCols = contentW >= 500 ? 2 : 1;
  const panelW = Math.floor((contentW - GRID_GAP * (panelCols - 1)) / panelCols);

  const orgCounts = useMemo(() => ({
    all: orgs.length,
    verified: orgs.filter((o) => o.is_verified).length,
    pending: orgs.filter((o) => !o.is_verified).length,
  }), [orgs]);

  const attention: { id: string; tab: Tab; label: string; count: number; tone: Tone }[] = [
    { id: 'orgs', tab: 'orgs' as Tab, label: 'Organizations to review', count: pendingOrgCount, tone: 'warning' as Tone },
    { id: 'safety', tab: 'safety' as Tab, label: 'Active safety alerts', count: activeAlertCount, tone: 'danger' as Tone },
    { id: 'sos', tab: 'emergencies' as Tab, label: 'SOS alerts', count: stats?.activeSosCount ?? 0, tone: 'danger' as Tone },
    { id: 'mgr', tab: 'managerChanges' as Tab, label: 'Unread manager updates', count: unreadManagerCount, tone: 'info' as Tone },
  ].filter((item) => item.count > 0);

  const safetyAll = [...adminHikes, ...adminEvents];
  const safetyHikesShown = adminHikes.filter(matchesSafetyFilter);
  const safetyEventsShown = adminEvents.filter(matchesSafetyFilter);
  const activeSosCount = sosRows.filter((row) => !row.resolved_at).length;
  const sosRowsShown = sosRows.filter((row) => (
    sosFilter === 'all' || (sosFilter === 'active' ? !row.resolved_at : !!row.resolved_at)
  ));
  const journalFilterActive = journalVisibility !== 'public' || journalYear !== null || journalMonth !== null;

  // ── Small building blocks ──
  const renderTabIcon = (t: typeof TABS[number]) => {
    const isActive = activeTab === t.id;
    let badge = 0;
    if (t.id === 'orgs') badge = pendingOrgCount;
    if (t.id === 'safety') badge = activeAlertCount;
    if (t.id === 'emergencies') badge = activeTab === 'emergencies' ? activeSosCount : stats?.activeSosCount ?? 0;
    if (t.id === 'moderation') badge = openChatReportCount;
    if (t.id === 'managerChanges') badge = unreadManagerCount;
    if (t.id === 'systemHealth') badge = healthIssueCount;
    return (
      <TouchableOpacity
        key={t.id}
        onPress={() => {
          if (t.id === 'safety' && activeAlertCount > 0) setSafetyFilter('active');
          setActiveTab(t.id);
        }}
        activeOpacity={0.75}
        style={[ss.railItem, isActive && ss.railItemActive]}
      >
        <Ionicons name={t.icon} size={16} color={isActive ? ACCENT_GOLD : TEXT_MUTED} />
        <Text style={[ss.railLabel, isActive && ss.railLabelActive]} numberOfLines={1}>{t.label}</Text>
        {badge > 0 && <View style={ss.railBadge}><Text style={ss.railBadgeText}>{badge > 99 ? '99+' : badge}</Text></View>}
      </TouchableOpacity>
    );
  };

  const renderEmpty = (icon: keyof typeof Ionicons.glyphMap, title: string, subtitle: string) => (
    <View style={ss.emptyState}>
      <View style={ss.emptyIconWrap}><Ionicons name={icon} size={28} color={ACCENT_GOLD} /></View>
      <Text style={ss.emptyTitle}>{title}</Text>
      <Text style={ss.emptySubtitle}>{subtitle}</Text>
    </View>
  );

  const renderHeader = (title: string, subtitle?: string, right?: React.ReactNode) => (
    <View style={ss.panelHeader}><View style={{ flex: 1, minWidth: 0 }}><Text style={ss.panelTitle} numberOfLines={1}>{title}</Text>{subtitle ? <Text style={ss.panelSubtitle} numberOfLines={1}>{subtitle}</Text> : null}</View>{right ?? null}</View>
  );

  const renderSearch = (value: string, onChangeText: (v: string) => void, placeholder: string, resultText?: string) => (
    <View style={ss.toolbar}>
      <View style={ss.searchBox}>
        <Ionicons name="search" size={16} color={C.subtle} />
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor="rgba(255,255,255,0.35)"
          style={ss.searchInput}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
        />
        {value ? (
          <TouchableOpacity onPress={() => onChangeText('')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={17} color="rgba(255,255,255,0.4)" />
          </TouchableOpacity>
        ) : null}
      </View>
      {resultText ? <Text style={ss.resultText}>{resultText}</Text> : null}
    </View>
  );

  const renderFilterChips = <T extends string>(
    items: ReadonlyArray<{ id: T; label: string }>,
    current: T,
    onChange: (id: T) => void,
    _centered = false,
    counts?: Record<string, number>,
  ) => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={ss.chipBar} contentContainerStyle={ss.chipRow}>
      {items.map((f) => {
        const active = current === f.id;
        const count = counts?.[f.id];
        return (
          <TouchableOpacity key={f.id} onPress={() => onChange(f.id)} activeOpacity={0.75} accessibilityRole="button" accessibilityState={{ selected: active }} style={[ss.chip, active && ss.chipActive]}>
            <Text style={[ss.chipText, active && ss.chipTextActive]}>{f.label}</Text>
            {count != null ? <Text style={[ss.chipCount, active && ss.chipCountActive]}>{count}</Text> : null}
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );

  const renderLoadMore = (hasMore: boolean, loading: boolean, onPress: () => void) => {
    if (!hasMore) return null;
    return (
      <TouchableOpacity onPress={onPress} disabled={loading} style={ss.loadMoreBtn} accessibilityRole="button">
        <Text style={ss.loadMoreText}>{loading ? 'Loading…' : 'Load more'}</Text>
      </TouchableOpacity>
    );
  };

  // ── Modals ──
  const renderModalShell = (visible: boolean, onClose: () => void, title: string, icon: keyof typeof Ionicons.glyphMap, children: React.ReactNode, footer?: React.ReactNode, showCloseButton = true) => (
    <AdminModal visible={visible} onClose={onClose}>
      <View style={ss.modalCard}>
        <View style={ss.modalHeader}>
          <View style={ss.modalTitleRow}><View style={ss.modalIconWrap}><Ionicons name={icon} size={13} color={ACCENT_GOLD} /></View><Text style={ss.modalTitle} numberOfLines={1}>{title}</Text></View>
          {showCloseButton && (
            <TouchableOpacity onPress={onClose} style={ss.modalClose}>
              <Ionicons name="close" size={13} color={TEXT_MUTED} />
            </TouchableOpacity>
          )}
        </View>
        <ScrollView style={ss.modalBodyScroll} contentContainerStyle={ss.modalBody} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{children}</ScrollView>
        {footer ? <View style={ss.modalFooter}>{footer}</View> : null}
      </View>
    </AdminModal>
  );

  const renderModalAction = (label: string, onPress: () => void, variant: 'ghost' | 'primary' | 'danger' = 'ghost', icon?: keyof typeof Ionicons.glyphMap) => (
    <TouchableOpacity onPress={onPress} activeOpacity={0.8} style={[ss.modalActionBtn, variant === 'primary' && ss.modalActionPrimary, variant === 'danger' && ss.modalActionDanger]}>
      {icon ? <Ionicons name={icon} size={12} color={variant === 'primary' ? CHAT_BG : variant === 'danger' ? '#fff' : TEXT_MUTED} /> : null}
      <Text style={[ss.modalActionText, variant === 'primary' && { color: CHAT_BG, fontWeight: '800' }, variant === 'danger' && { color: '#fff' }]}>{label}</Text>
    </TouchableOpacity>
  );

  const headerSubtitle = activeTab === 'managerChanges'
    ? 'Changes and removals made to managed mountain content'
    : activeTab === 'auditLog'
      ? 'Immutable history of admin actions'
      : activeTab === 'systemHealth'
        ? 'Live status of external services and APIs'
        : statsLoading && !stats ? 'Loading overview…' : undefined;
  const selectedManagerChangeDiffs = selectedManagerChange
    ? getManagerChangeDiffs(selectedManagerChange.details)
    : [];
  const selectedSosContacts = selectedSos?.user_id
    ? emergencyContacts.find((row) => row.user_id === selectedSos.user_id)?.contacts ?? []
    : [];
  const filteredChatReports = chatReports.filter((report) => chatReportFilter === 'all' || report.status === chatReportFilter);

  return (
    <>
      <UserLocationModal visible={locationModalVisible} user={locationModalUser ? { id: locationModalUser.id, name: locationModalUser.name, email: locationModalUser.email } : null} onClose={() => setLocationModalVisible(false)} />
      {selectedSos && renderModalShell(
        true,
        () => setSelectedSos(null),
        'SOS Hiker Details',
        'person-circle-outline',
        <View style={ss.sosModalContent}>
          <View style={ss.sosModalSection}>
            <View style={ss.sosProfileHeader}>
              <View style={ss.sosAvatar}>
                <Ionicons name="person" size={18} color={ACCENT_GOLD} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={ss.sosPersonName} numberOfLines={2}>{selectedSos.user_name || 'Name unavailable'}</Text>
                <Text style={ss.sosPhoneNumber} numberOfLines={1}>
                  Phone · {selectedSos.contact_number || 'Not provided'}
                </Text>
              </View>
            </View>
            {selectedSos.user_email && (
              <View style={ss.sosContactRow}>
                <Ionicons name="mail-outline" size={14} color={TEXT_MUTED} />
                <Text style={ss.sosContactValue}>{selectedSos.user_email}</Text>
              </View>
            )}
          </View>

          <View style={ss.sosModalSection}>
            <View style={ss.sosSectionHeader}>
              <View style={{ flex: 1 }}>
                <Text style={ss.sosSectionTitle}>SOS LOCATION</Text>
                <Text style={ss.sosReportedAt}>{new Date(selectedSos.timestamp).toLocaleString()}</Text>
              </View>
              <Badge label={selectedSos.resolved_at ? 'Resolved' : 'Active'} tone={selectedSos.resolved_at ? 'success' : 'danger'} />
            </View>
            <View style={ss.sosCoordinateBox}>
              <Ionicons name="location" size={15} color="#E07070" />
              <Text style={ss.sosCoordinateValue}>
                {selectedSos.latitude.toFixed(5)}, {selectedSos.longitude.toFixed(5)}
              </Text>
            </View>
            <View style={ss.sosMetrics}>
              <View style={ss.sosMetricCard}>
                <Text style={ss.sosMetricLabel}>ACCURACY</Text>
                <Text style={ss.sosMetricValue}>±{selectedSos.accuracy?.toFixed(0) ?? '?'} m</Text>
              </View>
              {selectedSos.altitude != null && (
                <View style={ss.sosMetricCard}>
                  <Text style={ss.sosMetricLabel}>ALTITUDE</Text>
                  <Text style={ss.sosMetricValue}>{selectedSos.altitude.toFixed(0)} m</Text>
                </View>
              )}
            </View>
          </View>

          <View style={ss.sosModalSection}>
            <Text style={ss.sosSectionTitle}>SAVED EMERGENCY CONTACTS</Text>
            {emergencyContactsLoading ? (
              <Text style={ss.sosEmptyText}>Loading saved contacts…</Text>
            ) : emergencyContactsError ? (
              <Text style={[ss.sosEmptyText, { color: '#E07070' }]}>{emergencyContactsError}</Text>
            ) : selectedSosContacts.length === 0 ? (
              <Text style={ss.sosEmptyText}>No saved emergency contacts for this hiker.</Text>
            ) : (
              selectedSosContacts.map((contact) => (
                <View key={contact.id} style={ss.sosContactItem}>
                  <View style={ss.sosContactAvatar}>
                    <Ionicons name="person-outline" size={13} color={TEXT_MUTED} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={ss.sosContactName}>{contact.name}</Text>
                    <Text style={ss.sosContactSub}>
                      {[contact.relationship, contact.phone].filter(Boolean).join(' · ') || 'No contact details'}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => void callEmergencyContact(contact.phone)}
                    disabled={!contact.phone.trim()}
                    style={[ss.sosCallButton, !contact.phone.trim() && ss.sosCallButtonDisabled]}
                    accessibilityRole="button"
                    accessibilityLabel={`Call ${contact.name}`}
                  >
                    <Ionicons name="call-outline" size={13} color="#101923" />
                    <Text style={ss.sosCallButtonText}>Call</Text>
                  </TouchableOpacity>
                </View>
              ))
            )}
          </View>
        </View>,
        undefined,
        false,
      )}
      {chatReportToRemove && renderModalShell(
        true,
        () => {
          if (removingChatReport) return;
          setChatReportToRemove(null);
          setChatReportRemovalError(null);
        },
        'Remove reported message?',
        'trash-outline',
        <View style={{ gap: 10 }}>
          <Text style={ss.rowSub}>
            This permanently removes the message from its {chatReportToRemove.message_type} chat and resolves the report.
          </Text>
          <View style={ss.card}>
            <Text style={ss.rowMeta}>REPORTED MESSAGE</Text>
            <Text style={[ss.rowMeta, { color: '#fff' }]}>{chatReportToRemove.message_content || 'Message content unavailable.'}</Text>
          </View>
          <Text style={ss.rowMeta}>
            Reported user: {chatReportToRemove.reported_user?.full_name || chatReportToRemove.reported_user?.email || 'Unavailable'}
          </Text>
          {chatReportRemovalError ? (
            <Text style={[ss.rowMeta, { color: '#E07070' }]}>{chatReportRemovalError}</Text>
          ) : null}
        </View>,
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
          <TouchableOpacity
            onPress={() => {
              if (removingChatReport) return;
              setChatReportToRemove(null);
              setChatReportRemovalError(null);
            }}
            disabled={removingChatReport}
            style={ss.modalActionBtn}
          >
            <Text style={ss.modalActionText}>Cancel</Text>
          </TouchableOpacity>
          {renderModalAction(
            removingChatReport ? 'Removing…' : 'Remove message',
            () => { void removeReportedChatMessage(); },
            'danger',
            'trash-outline',
          )}
        </View>,
      )}
      {selectedManagerChange && renderModalShell(
        true,
        () => setSelectedManagerChange(null),
        'Manager update details',
        'notifications-outline',
        <>
          <Text style={ss.rowTitle}>{getManagerChangeTitle(selectedManagerChange)}</Text>
          <Text style={ss.rowSub}>{getManagerChangeSubtitle(selectedManagerChange)}</Text>
          <Text style={ss.rowMeta}>Manager: {selectedManagerChange.manager_name || 'Unknown'}</Text>
          <Text style={ss.rowMeta}>Mountain: {selectedManagerChange.mountain_name || 'Unknown'}</Text>
          <Text style={ss.rowMeta}>Date: {new Date(selectedManagerChange.created_at).toLocaleString()}</Text>
          <Text style={ss.sectionLabel}>WHAT CHANGED</Text>
          {selectedManagerChangeDiffs.length > 0 ? (
            selectedManagerChangeDiffs.map((change, index) => (
              <View key={`${change.field}-${index}`} style={ss.card}>
                <Text style={ss.rowTitle}>{formatChangeField(change.field.replace(/\./g, ' · '))}</Text>
                <Text style={ss.rowSub}>Before: {formatChangeValue(change.before)}</Text>
                <Text style={ss.rowSub}>After: {formatChangeValue(change.after)}</Text>
              </View>
            ))
          ) : (
            <Text style={ss.rowMeta}>
              No field-by-field details were stored for this update. Earlier updates cannot be reconstructed; apply the manager change details migration to capture future edits.
            </Text>
          )}
        </>,
      )}

      <AdminModal visible={journalFilterModalVisible} onClose={() => setJournalFilterModalVisible(false)}>
        <View style={[ss.modalCard, ss.journalFilterModalCard]}>
          <View style={[ss.modalHeader, ss.journalFilterModalHeader]}>
            <View style={ss.modalTitleRow}>
              <View style={ss.modalIconWrap}><Ionicons name="filter-outline" size={13} color={ACCENT_GOLD} /></View>
              <Text style={ss.modalTitle}>Filter journal posts</Text>
            </View>
          </View>
          <ScrollView style={ss.modalBodyScroll} contentContainerStyle={ss.journalFilterModalBody} showsVerticalScrollIndicator={false}>
            <Text style={ss.journalFilterLabel}>VISIBILITY</Text>
            <View style={ss.journalFilterChoiceRow}>
              {([{ id: 'all', label: 'All posts' }, { id: 'public', label: 'Public' }, { id: 'private', label: 'Private' }] as const).map((filter) => (
                <TouchableOpacity key={filter.id} onPress={() => setJournalVisibility(filter.id)} activeOpacity={0.75} style={[ss.chip, ss.journalFilterChip, journalVisibility === filter.id && ss.chipActive]}>
                  <Text style={[ss.chipText, journalVisibility === filter.id && ss.chipTextActive]}>{filter.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={ss.journalFilterSectionHeader}>
              <Text style={ss.journalFilterLabel}>YEAR</Text>
              <TouchableOpacity onPress={() => { setJournalYear(null); setJournalMonth(null); }} activeOpacity={0.75} style={[ss.chip, ss.journalFilterChip, journalYear === null && ss.chipActive]}>
                <Text style={[ss.chipText, journalYear === null && ss.chipTextActive]}>All years</Text>
              </TouchableOpacity>
            </View>
            <View style={ss.journalFilterYearRow}>
              <TouchableOpacity
                onPress={() => setJournalYear((year) => year === null ? new Date().getFullYear() : year - 1)}
                activeOpacity={0.75}
                style={ss.journalFilterYearButton}
                accessibilityRole="button"
                accessibilityLabel="Previous year"
              >
                <Ionicons name="chevron-back" size={14} color={ACCENT_GOLD} />
              </TouchableOpacity>
              <Text style={ss.journalFilterYearText}>{journalYear ?? 'Choose a year'}</Text>
              <TouchableOpacity
                onPress={() => setJournalYear((year) => year === null ? new Date().getFullYear() : Math.min(year + 1, new Date().getFullYear()))}
                activeOpacity={0.75}
                style={ss.journalFilterYearButton}
                accessibilityRole="button"
                accessibilityLabel="Next year"
                accessibilityState={{ disabled: journalYear === null || journalYear >= new Date().getFullYear() }}
                disabled={journalYear === null || journalYear >= new Date().getFullYear()}
              >
                <Ionicons name="chevron-forward" size={14} color={journalYear === null || journalYear >= new Date().getFullYear() ? TEXT_MUTED : ACCENT_GOLD} />
              </TouchableOpacity>
            </View>

            <Text style={ss.journalFilterLabel}>MONTH{journalYear === null ? ' · SELECT A YEAR FIRST' : ''}</Text>
            <View style={ss.journalFilterChoiceRow}>
              {[{ id: null, label: 'Any' }, ...['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((label, index) => ({ id: index + 1, label }))].map((month) => {
                const disabled = journalYear === null && month.id !== null;
                const selected = journalMonth === month.id;
                return (
                  <TouchableOpacity
                    key={month.label}
                    onPress={() => setJournalMonth(month.id)}
                    activeOpacity={0.75}
                    disabled={disabled}
                    accessibilityRole="button"
                    accessibilityState={{ selected, disabled }}
                    style={[ss.chip, ss.journalFilterChip, selected && ss.chipActive, disabled && ss.journalFilterDisabled]}
                  >
                    <Text style={[ss.chipText, selected && ss.chipTextActive]}>{month.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>
        </View>
      </AdminModal>

      {renderModalShell(managerModalVisible, () => { if (!managerSaving) setManagerModalVisible(false); }, managerTarget?.role === 'manager' ? 'Edit mountain manager' : 'Assign mountain manager', 'trail-sign-outline',
        <>
          <View style={ss.userPill}><View style={ss.userPillAvatar}><Text style={ss.userPillAvatarText}>{(managerTarget?.name || managerTarget?.email || '?')[0].toUpperCase()}</Text></View><View style={{ flex: 1 }}><Text style={ss.userPillName} numberOfLines={1}>{managerTarget?.name || 'No name'}</Text><Text style={ss.userPillEmail} numberOfLines={1}>{managerTarget?.email}</Text></View></View>
          <TouchableOpacity activeOpacity={0.85} onPress={() => setManagerEnabled((enabled) => !enabled)} style={[ss.mgrRoleRow, managerEnabled && ss.mgrRoleRowOn]} accessibilityRole="switch" accessibilityLabel="Mountain manager role" accessibilityState={{ checked: managerEnabled }}>
            <View style={{ flex: 1 }}><Text style={ss.mgrRoleTitle}>Mountain manager</Text><Text style={ss.mgrRoleSub} numberOfLines={2}>{managerEnabled ? 'Can maintain the mountains selected below' : 'Turn on to give manager access'}</Text></View>
            <Switch value={managerEnabled} onValueChange={setManagerEnabled} style={{ transform: [{ scale: 0.78 }] }} trackColor={{ false: 'rgba(255,255,255,0.12)', true: 'rgba(111,175,138,0.55)' }} thumbColor={managerEnabled ? '#6FAF8A' : '#B8BEC8'} ios_backgroundColor="rgba(255,255,255,0.12)" />
          </TouchableOpacity>
          <View style={[{ gap: 6 }, !managerEnabled && { opacity: 0.4 }]} pointerEvents={managerEnabled ? 'auto' : 'none'}>
            <View style={ss.mgrSectionRow}><Text style={ss.mgrSectionLabel}>MOUNTAINS · {managerMountainIds.size}/{managerMountains.length}</Text><View style={{ flexDirection: 'row', gap: 12 }}><TouchableOpacity hitSlop={8} onPress={() => setManagerMountainIds(new Set(managerMountains.map((m) => m.id)))}><Text style={ss.mgrLink}>All</Text></TouchableOpacity><TouchableOpacity hitSlop={8} onPress={() => setManagerMountainIds(new Set())}><Text style={ss.mgrLink}>None</Text></TouchableOpacity></View></View>
            <ScrollView style={ss.mgrList} nestedScrollEnabled showsVerticalScrollIndicator={false}>
              {managerMountains.length === 0 ? <Text style={[ss.mgrRoleSub, { padding: 10, textAlign: 'center' }]}>No mountains found</Text> : managerMountains.map((mountain, index) => {
                const checked = managerMountainIds.has(mountain.id);
                return (
                  <TouchableOpacity key={mountain.id} activeOpacity={0.7} onPress={() => setManagerMountainIds((current) => { const next = new Set(current); if (next.has(mountain.id)) next.delete(mountain.id); else next.add(mountain.id); return next; })} style={[ss.mgrOption, index === managerMountains.length - 1 && { borderBottomWidth: 0 }, checked && ss.mgrOptionOn]} accessibilityRole="checkbox" accessibilityState={{ checked }}>
                    <View style={[ss.mgrCheck, checked && ss.mgrCheckOn]}>{checked && <Ionicons name="checkmark" size={11} color={CHAT_BG} />}</View><Text style={[ss.mgrOptionText, checked && { color: TEXT_PRIMARY, fontWeight: '700' }]} numberOfLines={1}>{mountain.name}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
          {!managerEnabled && managerTarget?.role === 'manager' && <View style={ss.mgrWarn}><Ionicons name="alert-circle-outline" size={13} color="#E07070" /><Text style={ss.mgrWarnText}>Saving removes their manager role and all mountain assignments.</Text></View>}
        </>,
        <>{renderModalAction('Cancel', () => { if (!managerSaving) setManagerModalVisible(false); })}{renderModalAction(managerSaving ? 'Saving…' : !managerEnabled && managerTarget?.role === 'manager' ? 'Remove manager' : 'Save', () => { if (!managerSaving) saveManagerAssignments(); }, !managerEnabled && managerTarget?.role === 'manager' ? 'danger' : 'primary', !managerEnabled && managerTarget?.role === 'manager' ? 'person-remove-outline' : 'checkmark')}</>
      )}

      {renderModalShell(makeAdminModalVisible, () => setMakeAdminModalVisible(false), makeAdminTarget?.is_admin ? 'Remove admin rights' : 'Grant admin rights', makeAdminTarget?.is_admin ? 'shield-outline' : 'shield-checkmark',
        <>
          <View style={ss.userPill}><View style={ss.userPillAvatar}><Text style={ss.userPillAvatarText}>{(makeAdminTarget?.name || makeAdminTarget?.email || '?')[0].toUpperCase()}</Text></View><View style={{ flex: 1 }}><Text style={ss.userPillName} numberOfLines={1}>{makeAdminTarget?.name || 'No name'}</Text><Text style={ss.userPillEmail} numberOfLines={1}>{makeAdminTarget?.email}</Text></View></View>
          <Text style={ss.modalDesc}>{makeAdminTarget?.is_admin ? 'This user will lose all admin privileges and access to the admin panel.' : 'This user will gain full admin privileges and access to the admin panel.'}</Text>
        </>,
        <>{renderModalAction('Cancel', () => setMakeAdminModalVisible(false))}{renderModalAction(makeAdminTarget?.is_admin ? 'Remove Admin' : 'Make Admin', () => { if (makeAdminTarget) updateUserAdmin(makeAdminTarget.id, !makeAdminTarget.is_admin); setMakeAdminModalVisible(false); setMakeAdminTarget(null); }, 'primary', 'shield-checkmark')}</>
      )}

      {renderModalShell(deleteUserModalVisible, () => setDeleteUserModalVisible(false), 'Delete user', 'trash',
        <>
          <View style={ss.userPill}><View style={[ss.userPillAvatar, { backgroundColor: 'rgba(224,112,112,0.12)', borderColor: 'rgba(224,112,112,0.2)' }]}><Text style={[ss.userPillAvatarText, { color: '#E07070' }]}>{(deleteUserTarget?.name || deleteUserTarget?.email || '?')[0].toUpperCase()}</Text></View><View style={{ flex: 1 }}><Text style={ss.userPillName} numberOfLines={1}>{deleteUserTarget?.name || 'No name'}</Text><Text style={ss.userPillEmail} numberOfLines={1}>{deleteUserTarget?.email}</Text></View></View>
          <Text style={ss.modalDesc}>This will permanently delete the user and all their hikes, requests, and data. This action cannot be undone.</Text>
        </>,
        <>{renderModalAction('Cancel', () => setDeleteUserModalVisible(false))}{renderModalAction('Delete User', () => { if (deleteUserTarget) deleteUser(deleteUserTarget.id); setDeleteUserModalVisible(false); setDeleteUserTarget(null); }, 'danger', 'trash-outline')}</>
      )}

      {renderModalShell(deleteJournalModalVisible, () => setDeleteJournalModalVisible(false), 'Delete journal entry', 'trash',
        <Text style={ss.modalDesc} numberOfLines={3}>“{deleteJournalTarget?.title || 'Untitled'}” by {deleteJournalTarget?.author_name || deleteJournalTarget?.author_email || 'unknown'} will be removed with its photos.</Text>,
        <>{renderModalAction('Cancel', () => setDeleteJournalModalVisible(false))}{renderModalAction('Delete', submitDeleteJournal, 'danger', 'trash-outline')}</>
      )}

      {renderModalShell(cancelEventModalVisible, closeCancelEventModal, 'Force-cancel event', 'close-circle-outline',
        <Text style={ss.modalDesc} numberOfLines={3}>
          “{cancelEventTarget?.title || 'This event'}” will be marked cancelled and hidden from public discovery. This action cannot be undone.
        </Text>,
        <>
          {renderModalAction('Keep event', closeCancelEventModal)}
          {renderModalAction(
            busyEventId === cancelEventTarget?.id ? 'Cancelling…' : 'Force-cancel',
            () => { if (busyEventId !== cancelEventTarget?.id) void submitAdminCancelEvent(); },
            'danger',
            'close-circle-outline'
          )}
        </>
      )}

      {renderModalShell(durationModalVisible, () => setDurationModalVisible(false), 'Set event duration', 'timer-outline',
        <>
          <Text style={ss.modalDesc} numberOfLines={2}>“{durationTarget?.title}” has no usable end time. Enter its duration in hours to re-plan the safety check.</Text>
          <View style={ss.inputWrapper}><Ionicons name="time-outline" size={14} color="rgba(255,255,255,0.35)" /><TextInput style={ss.inputField} value={durationValue} onChangeText={setDurationValue} keyboardType="numeric" placeholder="e.g. 6" placeholderTextColor="rgba(255,255,255,0.28)" /></View>
        </>,
        <>{renderModalAction('Cancel', () => setDurationModalVisible(false))}{renderModalAction('Save', submitDuration, 'primary', 'checkmark')}</>
      )}

      <AdminModal visible={attendeesModalVisible} onClose={() => setAttendeesModalVisible(false)}>
          <View style={[ss.modalCard, { maxHeight: 460 }]}>
            <View style={ss.modalHeader}><View style={ss.modalTitleRow}><View style={ss.modalIconWrap}><Ionicons name="people-outline" size={13} color={ACCENT_GOLD} /></View><Text style={ss.modalTitle} numberOfLines={1}>Attendees · {attendeesModalEvent?.title ?? ''}</Text></View><TouchableOpacity onPress={() => setAttendeesModalVisible(false)} style={ss.modalClose}><Ionicons name="close" size={13} color={TEXT_MUTED} /></TouchableOpacity></View>
            <ScrollView contentContainerStyle={{ padding: 12, gap: 6 }}>
              {attendeesLoading ? <AdminListSkeleton rows={6} />
                : attendeesError ? <Text style={[ss.emptyStateText, { color: '#E07070' }]}>{attendeesError}</Text>
                : attendeesList.length === 0 ? <Text style={ss.emptyStateText}>No RSVPs yet.</Text>
                : attendeesList.map((a) => (
                  <View key={a.rsvp_id} style={ss.attendeeRow}>
                    <View style={{ flex: 1 }}><Text style={ss.rowTitle} numberOfLines={1}>{a.full_name || a.email || 'Unknown'}</Text><Text style={ss.rowSub} numberOfLines={1}>{a.email ?? '—'} · {a.contact_number ?? 'no phone'}</Text></View>
                    <View style={[ss.miniBadge, { borderColor: a.status === 'confirmed' ? 'rgba(111,175,138,0.35)' : 'rgba(201,169,110,0.35)' }]}><Text style={[ss.miniBadgeText, { color: a.status === 'confirmed' ? '#6FAF8A' : ACCENT_GOLD }]}>{a.status}</Text></View>
                    <Text style={ss.attendeeGuests}>{a.guest_count}×</Text>
                  </View>
                ))}
            </ScrollView>
          </View>
      </AdminModal>

      <SafeAreaView style={ss.screen} edges={['top']}>
        <View
          style={[
            ss.shell,
            {
              paddingLeft: 16,
              paddingRight: 16,
            },
          ]}
        >
          <View style={ss.sidebar}>
            <View style={ss.sidebarHeader}>
              <TouchableOpacity onPress={() => router.replace('/Home')} style={ss.backBtn} hitSlop={8} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel="Browse as hiker"><Ionicons name="compass-outline" size={16} color={ACCENT_GOLD} /></TouchableOpacity>
              <View style={{ flex: 1, minWidth: 0 }}><Text style={ss.sidebarTitle} numberOfLines={1}>Admin</Text><View style={ss.statusRow}><View style={ss.statusDot} /><Text style={ss.headerStatusText}>Signed in</Text></View></View>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={ss.railContent}>{TABS.map(renderTabIcon)}</ScrollView>
            <View style={ss.sidebarFooter}>
              <TouchableOpacity onPress={() => { refreshCurrentTab(); fetchStats(); }} activeOpacity={0.85} style={ss.footerBtn}><Ionicons name="refresh" size={13} color={TEXT_MUTED} /><Text style={ss.footerBtnText}>Refresh</Text></TouchableOpacity>
              <TouchableOpacity onPress={openLogoutConfirm} activeOpacity={0.85} style={[ss.footerBtn, ss.footerBtnDanger]}><Ionicons name="log-out-outline" size={13} color="#E07070" /><Text style={[ss.footerBtnText, { color: '#E07070' }]}>Logout</Text></TouchableOpacity>
            </View>
          </View>

          <View style={ss.main}>
            {renderHeader(TABS.find((t) => t.id === activeTab)?.label ?? 'Admin', headerSubtitle,
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={ss.headerPill}><Text style={ss.headerPillText}>{stats?.totalUsers ?? 0} users</Text></View>
                <View style={[ss.headerPill, { borderColor: 'rgba(224,112,112,0.35)' }]}><Text style={[ss.headerPillText, { color: '#E07070' }]}>{activeAlertCount} alerts</Text></View>
              </View>
            )}

            {activeTab === 'overview' && (statsLoading && !stats ? <AdminStatsSkeleton /> : statsError ? (
              <ErrorState message={statsError} onRetry={() => { void fetchStats(); }} />
            ) : (
              <ScrollView contentContainerStyle={[ss.mainContent, ss.overviewContent]} showsVerticalScrollIndicator={false}>
                {attention.length === 0 ? (
                  <View style={[ss.banner, { backgroundColor: TONE.success.bg, borderColor: TONE.success.border }]}>
                    <View style={ss.bannerIcon}><Ionicons name="checkmark-done" size={20} color={C.success} /></View>
                    <View style={{ flex: 1 }}>
                      <Text style={ss.bannerTitle}>All clear</Text>
                      <Text style={ss.bannerSub}>No pending reviews, safety alerts, or SOS pings right now.</Text>
                    </View>
                  </View>
                ) : (
                  <View style={{ gap: 8 }}>
                    <SectionHeader title="NEEDS ATTENTION" count={attention.length} />
                    <View style={ss.attentionGrid}>
                      {attention.map((item) => {
                        const t = TONE[item.tone];
                        return (
                          <TouchableOpacity
                            key={item.id}
                            activeOpacity={0.8}
                            onPress={() => {
                              if (item.tab === 'safety') setSafetyFilter('active');
                              setActiveTab(item.tab);
                            }}
                            accessibilityRole="button"
                            accessibilityLabel={`${item.count} ${item.label}`}
                            style={[ss.attentionItem, { borderColor: t.border, backgroundColor: t.bg }]}
                          >
                            <Text style={[ss.attentionCount, { color: t.fg }]}>{item.count}</Text>
                            <Text style={ss.attentionLabel} numberOfLines={2}>{item.label}</Text>
                            <Ionicons name="chevron-forward" size={15} color={t.fg} />
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                )}

                <View style={ss.tileGrid}>
                  <StatTile width={tileW} icon="people" label="Users" value={stats?.totalUsers ?? 0} tone="info" onPress={() => setActiveTab('users')} />
                  <StatTile width={tileW} icon="trail-sign" label="Hikes" value={stats?.totalHikes ?? 0} tone="success" onPress={() => setActiveTab('hikes')} />
                  <StatTile width={tileW} icon="business" label="Organizations" value={stats?.totalOrgs ?? 0} tone="warning" onPress={() => setActiveTab('orgs')} />
                  <StatTile width={tileW} icon="calendar" label="Events" value={stats?.totalEvents ?? 0} tone="info" onPress={() => setActiveTab('events')} />
                </View>

                <View style={ss.panelGrid}>
                  <Panel width={panelW} icon="business-outline" title="Organizations" onViewAll={() => setActiveTab('orgs')}>
                    <SplitBar segments={[{ value: stats?.verifiedOrgs ?? 0, color: C.success }, { value: stats?.pendingOrgs ?? 0, color: C.warning }]} />
                    <StatLine label="Verified" value={stats?.verifiedOrgs ?? 0} color={C.success} />
                    <StatLine label="Pending review" value={stats?.pendingOrgs ?? 0} color={C.warning} />
                    <StatLine label="Total" value={stats?.totalOrgs ?? 0} />
                  </Panel>
                  <Panel width={panelW} icon="trail-sign-outline" title="Hikes" onViewAll={() => setActiveTab('hikes')}>
                    <StatLine label="Ongoing" value={stats?.ongoingHikes ?? 0} color={C.success} />
                    <StatLine label="Total" value={stats?.totalHikes ?? 0} />
                  </Panel>
                  <Panel width={panelW} icon="calendar-outline" title="Events" onViewAll={() => setActiveTab('events')}>
                    <SplitBar segments={[{ value: stats?.publishedEvents ?? 0, color: C.success }, { value: stats?.draftEvents ?? 0, color: C.warning }, { value: stats?.cancelledEvents ?? 0, color: C.danger }]} />
                    <StatLine label="Published" value={stats?.publishedEvents ?? 0} color={C.success} />
                    <StatLine label="Drafts" value={stats?.draftEvents ?? 0} color={C.warning} />
                    <StatLine label="Cancelled" value={stats?.cancelledEvents ?? 0} color={C.danger} />
                    <StatLine label="Ongoing" value={stats?.ongoingEvents ?? 0} color={C.success} />
                    <StatLine label="Upcoming" value={stats?.upcomingEvents ?? 0} color={C.info} />
                  </Panel>
                  <Panel width={panelW} icon="people-circle-outline" title="Attendance" onViewAll={() => setActiveTab('events')}>
                    <SplitBar segments={[{ value: stats?.confirmedRsvps ?? 0, color: C.success }, { value: stats?.waitlistRsvps ?? 0, color: C.warning }]} />
                    <StatLine label="Confirmed RSVPs" value={stats?.confirmedRsvps ?? 0} color={C.success} />
                    <StatLine label="Waitlisted" value={stats?.waitlistRsvps ?? 0} color={C.warning} />
                  </Panel>
                  <Panel width={panelW} icon="shield-checkmark-outline" title="Safety" onViewAll={() => setActiveTab('safety')}>
                    <StatLine label="Pending checks" value={stats?.pendingSafetyChecks ?? 0} />
                    <StatLine label="Active alerts" value={activeAlertCount} color={activeAlertCount > 0 ? C.danger : undefined} />
                    <StatLine label="SOS (recent)" value={stats?.sosCount ?? 0} color={(stats?.sosCount ?? 0) > 0 ? C.danger : undefined} />
                  </Panel>
                </View>
              </ScrollView>
            ))}

            {activeTab === 'hikes' && (
              <>
                {renderSearch(hikeSearch, setHikeSearch, 'Search hiker or mountain')}
                <View style={ss.hikePeriodTabs}>
                  {HIKE_PERIOD_OPTIONS.map((period) => {
                    const selected = hikePeriod === period.id;
                    return (
                      <Pressable
                        key={period.id}
                        onPress={() => setHikePeriod(period.id)}
                        style={ss.hikePeriodTab}
                        accessibilityRole="tab"
                        accessibilityState={{ selected }}
                      >
                        <Text style={[ss.hikePeriodLabel, selected && ss.hikePeriodLabelActive]}>{period.label}</Text>
                        <View style={[ss.hikePeriodUnderline, !selected && ss.hikePeriodUnderlineInactive]} />
                      </Pressable>
                    );
                  })}
                </View>
                {hikesLoading ? <AdminListSkeleton rows={6} /> : periodHikes.length === 0 ? renderEmpty(
                  'trail-sign-outline',
                  'No hikes found',
                  hikeSearch
                    ? 'Try a different hiker or mountain name.'
                    : `No hikes scheduled ${hikePeriod === 'day' ? 'today' : `this ${hikePeriod}`}.`,
                ) : (
                  <FlatList data={periodHikes} keyExtractor={(h) => h.id} contentContainerStyle={ss.mainContent} showsVerticalScrollIndicator={false}
                    renderItem={({ item: hike }) => {
                      const range = hike.end_date && hike.end_date !== hike.date ? formatRangeShort(hike.date, hike.end_date) : null;
                      const expanded = expandedHikeIds.has(hike.id);
                      const scheduleStatus = getScheduleStatus({
                        startDate: hike.date,
                        startTime: hike.start_time,
                        endDate: hike.end_date,
                        endTime: hike.end_time,
                      });
                      return (
                        <Pressable
                          style={[ss.card, ss.hikeCard]}
                          onPress={() => toggleHikeCard(hike.id)}
                          accessibilityRole="button"
                          accessibilityState={{ expanded }}
                          accessibilityLabel={`${hike.mountain_name || 'Mountain unavailable'} hike for ${hike.user?.name || hike.user?.email || 'Unknown hiker'}. ${expanded ? 'Collapse details' : 'Expand details'}`}
                        >
                          <View style={ss.cardTop}>
                            <DateBlock date={hike.date} compact />
                            <View style={ss.cardBody}>
                              <View style={ss.hikeTitleRow}>
                                <Text style={[ss.rowTitle, { flex: 1 }]} numberOfLines={1}>{hike.mountain_name || 'Mountain unavailable'}</Text>
                                {scheduleStatus ? <Badge label={SCHEDULE_STATUS_LABEL[scheduleStatus]} tone={SCHEDULE_STATUS_TONE[scheduleStatus]} /> : null}
                                {expanded ? <MetaItem icon="time-outline" text={`${hike.start_time} → ${hike.end_time}`} /> : null}
                              </View>
                              <View style={ss.hikeUserRow}>
                                <Text style={[ss.rowSub, { flex: 1 }]} numberOfLines={1}>{hike.user?.name || hike.user?.email || 'Unknown hiker'}</Text>
                                <View style={ss.hikeUserTrailing} pointerEvents="none">
                                  {expanded ? (
                                    <MetaItem icon="people-outline" text={`${hike.tagalongs} along`} />
                                  ) : (
                                    <Ionicons name="chevron-down" size={15} color={C.subtle} />
                                  )}
                                </View>
                              </View>
                              {expanded && range ? (
                                <View style={[ss.metaRow, ss.hikeMetaRow]}>
                                  <MetaItem icon="calendar-outline" text={range} />
                                </View>
                              ) : null}
                            </View>
                          </View>
                          {expanded ? (
                            <View style={ss.hikeContactStrip}>
                              <View style={ss.hikeContactDetails}>
                                <MetaItem icon="call-outline" text={hike.contact_number || 'No contact number'} />
                                <MetaItem icon="medkit-outline" text={hike.emergency_contact || 'No emergency contact'} />
                              </View>
                              <View style={ss.hikeCardToggle} pointerEvents="none">
                                <Ionicons name="chevron-up" size={15} color={C.subtle} />
                              </View>
                            </View>
                          ) : null}
                        </Pressable>
                      );
                    }} />
                )}
              </>
            )}

            {activeTab === 'users' && (
              <>
                {renderSearch(userSearch, setUserSearch, 'Search name, email, username')}
                <View style={ss.hikePeriodTabs}>
                  {USER_ROLE_OPTIONS.map((roleOption) => {
                    const selected = userRoleFilter === roleOption.id;
                    return (
                      <Pressable
                        key={roleOption.id}
                        onPress={() => setUserRoleFilter(roleOption.id)}
                        style={ss.hikePeriodTab}
                        accessibilityRole="tab"
                        accessibilityState={{ selected }}
                      >
                        <Text style={[ss.hikePeriodLabel, selected && ss.hikePeriodLabelActive]}>{roleOption.label}</Text>
                        <View style={[ss.hikePeriodUnderline, !selected && ss.hikePeriodUnderlineInactive]} />
                      </Pressable>
                    );
                  })}
                </View>
                {usersLoading ? <AdminListSkeleton rows={6} marginTop={0} /> : usersError ? <ErrorState message={usersError} onRetry={() => { void fetchUsers(); }} /> : filteredUsers.length === 0 ? renderEmpty(
                  'people-outline',
                  'No users match',
                  userSearch || userRoleFilter !== 'all'
                    ? 'Try a different search or user type.'
                    : 'User accounts will appear here.',
                ) : (
                  <FlatList data={filteredUsers} keyExtractor={(u) => u.id} contentContainerStyle={[ss.mainContent, ss.filteredListContent]} showsVerticalScrollIndicator={false}
                    renderItem={({ item: u }) => {
                      const role = u.role ?? (u.is_admin ? 'admin' : 'hiker');
                      const meta = ROLE_META[role] ?? { label: role, tone: 'neutral' as Tone };
                      const online = u.status === 'online';
                      const expanded = expandedUserIds.has(u.id);
                      const savedContacts = emergencyContactsByUserId.get(u.id) ?? [];
                      const contactsText = emergencyContactsLoading
                        ? 'Loading emergency contacts…'
                        : emergencyContactsError
                          ? 'Unable to load emergency contacts'
                          : savedContacts.length === 0
                            ? 'No emergency contacts saved'
                            : savedContacts.map((contact) => [contact.name, contact.relationship, contact.phone].filter(Boolean).join(' · ')).join('  |  ');
                      return (
                        <View style={[ss.card, ss.hikeCard]}>
                          <Pressable
                            style={ss.userCardPressable}
                            onPress={() => toggleUserCard(u.id)}
                            accessibilityRole="button"
                            accessibilityState={{ expanded }}
                            accessibilityLabel={`${u.name || u.email || 'User account'}. ${expanded ? 'Collapse details' : 'Expand details'}`}
                          >
                            <View style={ss.cardTop}>
                              <View>
                                <Avatar name={u.name || u.email} tone={meta.tone} />
                                {expanded ? (
                                  <View style={[ss.presenceDot, { backgroundColor: online ? CHAT_ONLINE : 'rgba(255,255,255,0.25)' }]} />
                                ) : null}
                              </View>
                              <View style={ss.cardBody}>
                                <View style={ss.userTitleRow}>
                                  <Text style={[ss.rowTitle, ss.userTitleName]} numberOfLines={1}>{u.name || 'No name'}</Text>
                                  {u.is_verified ? <Ionicons name="checkmark-circle" size={14} color={C.success} /> : null}
                                  <View style={ss.userBadgesInline}>
                                    <Badge label={meta.label} tone={meta.tone} />
                                    {u.organization_id && role !== 'organization' ? <Badge label="Org member" tone="success" /> : null}
                                    <Badge label={online ? 'Online' : 'Offline'} tone={online ? 'success' : 'neutral'} />
                                  </View>
                                </View>
                                <View style={ss.userEmailRow}>
                                  <Text style={[ss.rowSub, { flex: 1 }]} numberOfLines={1}>{u.email}</Text>
                                  {!expanded ? (
                                    <View pointerEvents="none">
                                      <Ionicons name="chevron-down" size={15} color={C.subtle} />
                                    </View>
                                  ) : null}
                                </View>
                                {expanded ? (
                                  <>
                                    <View style={ss.metaRow}>
                                      <MetaItem icon="call-outline" text={u.contact_number || 'No phone'} />
                                      <MetaItem icon="calendar-outline" text={`Joined ${new Date(u.created_at).toLocaleDateString()}`} />
                                      {u.last_seen ? <MetaItem icon="eye-outline" text={`Seen ${timeAgo(u.last_seen)}`} /> : null}
                                    </View>
                                  </>
                                ) : null}
                              </View>
                            </View>
                            {expanded ? (
                              <View style={ss.userContactStrip}>
                                <Ionicons name="medkit-outline" size={13} color={emergencyContactsError ? C.danger : C.subtle} />
                                <Text style={[ss.contactStripText, { flex: 1 }, emergencyContactsError ? { color: C.danger } : null]} numberOfLines={2}>{contactsText}</Text>
                              </View>
                            ) : null}
                          </Pressable>
                          {expanded ? (
                            <View style={ss.userCardFooter}>
                              <View style={ss.userActionChoices}>
                                <ActionBtn icon="location-outline" label="Location" tone="warning" onPress={() => { setLocationModalUser(u); setLocationModalVisible(true); }} />
                                <ActionBtn icon={u.is_admin ? 'shield-checkmark' : 'shield-outline'} label={u.is_admin ? 'Revoke admin' : 'Make admin'} tone={u.is_admin ? 'warning' : 'neutral'} onPress={() => { if (u.id === user?.id) { showToast('warning', 'Not Allowed', 'You cannot change your own admin status.'); return; } setMakeAdminTarget(u); setMakeAdminModalVisible(true); }} />
                                {!u.is_admin ? <ActionBtn icon="trail-sign-outline" label={u.role === 'manager' ? 'Edit manager' : 'Manager'} tone={u.role === 'manager' ? 'info' : 'neutral'} onPress={() => { void openManagerAssignments(u); }} /> : null}
                                <ActionBtn icon="trash-outline" label="Delete" tone="danger" onPress={() => { if (u.id === user?.id) { showToast('warning', 'Not Allowed', 'You cannot delete your own account from here.'); return; } setDeleteUserTarget(u); setDeleteUserModalVisible(true); }} />
                              </View>
                              <TouchableOpacity
                                onPress={() => toggleUserCard(u.id)}
                                style={ss.hikeCardToggle}
                                accessibilityRole="button"
                                accessibilityLabel="Collapse user details"
                              >
                                <Ionicons name="chevron-up" size={15} color={C.subtle} />
                              </TouchableOpacity>
                            </View>
                          ) : null}
                        </View>
                      );
                    }} />
                )}
              </>
            )}

            {activeTab === 'orgs' && (
              <ScrollView
                style={{ flex: 1 }}
                contentContainerStyle={ss.mainContent}
                showsVerticalScrollIndicator={false}
              >
                <OrganizationReviewQueue
                  organizations={orgs}
                  onChanged={() => { void fetchOrgs(); void fetchStats(); }}
                />
                <SectionHeader title="ALL ORGANIZATIONS" count={filteredOrgs.length} />
                {renderFilterChips([{ id: 'pending', label: 'Pending' }, { id: 'verified', label: 'Verified' }, { id: 'all', label: 'All' }] as const, orgFilter, setOrgFilter, false, orgCounts)}
                {orgsLoading ? <AdminListSkeleton rows={6} marginTop={0} /> : orgsError ? <ErrorState message={orgsError} onRetry={() => { void fetchOrgs(); }} /> : filteredOrgs.length === 0 ? renderEmpty('business-outline', orgFilter === 'pending' ? 'No pending organizations' : `No ${orgFilter} organizations`, 'New organizations will show up here for verification.') : (
                  filteredOrgs.map((o) => {
                    const status = o.review_status ?? (o.is_verified ? 'approved' : 'pending');
                    const statusTone: Tone = o.is_verified || status === 'approved' ? 'success' : status === 'rejected' || status === 'suspended' ? 'danger' : 'warning';
                    return (
                      <View key={o.id} style={ss.card}>
                        <View style={ss.cardTop}>
                          <Avatar name={o.name} tone={statusTone} />
                          <View style={ss.cardBody}>
                            <View style={ss.titleRow}>
                              <Text style={[ss.rowTitle, { flex: 1 }]} numberOfLines={1}>{o.name}</Text>
                              <Badge label={status} tone={statusTone} />
                            </View>
                            <Text style={ss.rowSub} numberOfLines={1}>{o.contact_email || o.slug}{o.website ? ` · ${o.website}` : ''}</Text>
                          </View>
                        </View>
                        {o.description ? <Text style={ss.bodyText} numberOfLines={2}>{o.description}</Text> : null}
                        <View style={ss.metaRow}>
                          <MetaItem icon="people-outline" text={`${o.member_count} member${o.member_count === 1 ? '' : 's'}`} tone="warning" />
                          <MetaItem icon="calendar-outline" text={`${o.event_count} event${o.event_count === 1 ? '' : 's'}`} tone="warning" />
                          <MetaItem icon="time-outline" text={`Registered ${new Date(o.created_at).toLocaleDateString()}`} />
                          {o.contact_phone ? <MetaItem icon="call-outline" text={o.contact_phone} /> : null}
                        </View>
                        <View style={ss.cardFooter}>
                          {status === 'suspended'
                            ? <ActionBtn icon="shield-checkmark-outline" label={busyOrgId === o.id ? 'Unsuspending…' : 'Unsuspend'} tone="success" onPress={() => { void handleUnsuspendOrg(o); }} disabled={busyOrgId === o.id} />
                            : o.is_verified
                            ? <ActionBtn icon="shield-outline" label={busyOrgId === o.id ? 'Suspending…' : 'Suspend'} tone="danger" onPress={() => { void handleSuspendOrg(o); }} disabled={busyOrgId === o.id} />
                            : <Text style={ss.hintText}>Use the review checklist above to approve.</Text>}
                        </View>
                      </View>
                    );
                  })
                )}
              </ScrollView>
            )}

            {activeTab === 'events' && (
              <>
                <View style={ss.hikePeriodTabs}>
                  {EVENT_STATUS_OPTIONS.map((status) => {
                    const selected = eventFilter === status.id;
                    return (
                      <Pressable
                        key={status.id}
                        onPress={() => setEventFilter(status.id)}
                        style={ss.hikePeriodTab}
                        accessibilityRole="tab"
                        accessibilityState={{ selected }}
                      >
                        <Text style={[ss.hikePeriodLabel, selected && ss.hikePeriodLabelActive]}>{status.label}</Text>
                        <View style={[ss.hikePeriodUnderline, !selected && ss.hikePeriodUnderlineInactive]} />
                      </Pressable>
                    );
                  })}
                </View>
                {modEventsLoading ? <AdminListSkeleton rows={6} marginTop={0} /> : modEventsError ? <ErrorState message={modEventsError} onRetry={() => { void fetchModEvents(); }} /> : filteredModEvents.length === 0 ? renderEmpty('calendar-outline', `No ${eventFilter === 'all' ? '' : eventFilter + ' '}events`, 'Events will show up here once organizers post them.') : (
                  <FlatList data={filteredModEvents} keyExtractor={(e) => e.id} contentContainerStyle={[ss.mainContent, ss.filteredListContent]} showsVerticalScrollIndicator={false}
                    renderItem={({ item: e }) => {
                      const hasCap = e.capacity !== null && e.capacity !== undefined;
                      const pct = hasCap && (e.capacity as number) > 0 ? Math.min(100, (e.rsvp_confirmed / (e.capacity as number)) * 100) : 0;
                      const statusTone: Tone = e.status === 'published' ? 'success' : e.status === 'cancelled' ? 'danger' : e.status === 'completed' ? 'info' : 'warning';
                      const scheduleStatus = getScheduleStatus({
                        startDate: e.event_date,
                        startTime: e.start_time,
                        endDate: e.end_date,
                        endTime: e.end_time,
                        durationHours: e.duration_hours,
                      });
                      const multiDay = e.end_date && e.end_date !== e.event_date;
                      const expanded = expandedEventIds.has(e.id);
                      return (
                        <View style={[ss.card, ss.hikeCard]}>
                          <Pressable
                            style={ss.userCardPressable}
                            onPress={() => toggleEventCard(e.id)}
                            accessibilityRole="button"
                            accessibilityState={{ expanded }}
                            accessibilityLabel={`${e.title}. ${expanded ? 'Collapse details' : 'Expand details'}`}
                          >
                            <View style={ss.cardTop}>
                              <DateBlock date={e.event_date} compact />
                              <View style={ss.cardBody}>
                                <View style={ss.titleRow}>
                                  <Text style={[ss.rowTitle, { flex: 1 }]} numberOfLines={1}>{e.title}</Text>
                                  <Badge label={e.status} tone={statusTone} />
                                  {scheduleStatus ? <Badge label={SCHEDULE_STATUS_LABEL[scheduleStatus]} tone={SCHEDULE_STATUS_TONE[scheduleStatus]} /> : null}
                                </View>
                                <View style={ss.eventOrganizationRow}>
                                  <Text style={[ss.rowSub, { flex: 1 }]} numberOfLines={1}>{e.organization_name ?? 'Unknown org'}{e.organization_verified ? ' · Verified' : ''}</Text>
                                  {expanded ? null : (
                                    <View style={ss.eventCollapsedToggle} pointerEvents="none">
                                      <Ionicons name="chevron-down" size={15} color={C.subtle} />
                                    </View>
                                  )}
                                </View>
                                {expanded ? (
                                  <>
                                    <View style={ss.metaRow}>
                                      <MetaItem icon="time-outline" text={`${e.start_time}${e.end_time ? ` – ${e.end_time}` : e.duration_hours ? ` · ${e.duration_hours}h` : ''}`} />
                                      <MetaItem icon="speedometer-outline" text={String(e.difficulty)} />
                                      <MetaItem icon="location-outline" text={e.meeting_point} />
                                    </View>
                                    <View style={ss.metaRow}>
                                      <MetaItem icon={e.is_public ? 'earth-outline' : 'lock-closed-outline'} text={e.is_public ? 'Public' : 'Private'} />
                                      <MetaItem icon="walk-outline" text={e.allow_walkins ? 'Walk-ins allowed' : 'No walk-ins'} />
                                      {multiDay ? <MetaItem icon="calendar-outline" text={`${e.event_date} – ${e.end_date}`} /> : null}
                                    </View>
                                    <View style={ss.attendBlock}>
                                      <View style={ss.attendRow}>
                                        <Text style={ss.attendLabel}>ATTENDING</Text>
                                        <Text style={ss.attendValue}>{e.rsvp_confirmed}{hasCap ? <Text style={ss.attendSub}>{` / ${e.capacity}`}</Text> : <Text style={ss.attendSub}>{' · no cap'}</Text>}</Text>
                                      </View>
                                      {hasCap ? <View style={ss.meter}><View style={[ss.meterFill, { width: `${pct}%`, backgroundColor: pct >= 100 ? '#E67E22' : C.success }]} /></View> : null}
                                      {e.rsvp_waitlist > 0 ? <Text style={ss.waitlistText}>{e.rsvp_waitlist} on the waitlist</Text> : null}
                                    </View>
                                  </>
                                ) : null}
                              </View>
                            </View>
                          </Pressable>
                          {expanded ? (
                            <View style={ss.userCardFooter}>
                              <View style={ss.userActionChoices}>
                                <ActionBtn icon="people-outline" label="Attendees" tone="warning" onPress={() => { void openAttendees(e); }} />
                                {(e.status === 'published' || e.status === 'draft') ? <ActionBtn icon="close-circle-outline" label={busyEventId === e.id ? 'Cancelling…' : 'Force-cancel'} tone="danger" onPress={() => handleAdminCancelEvent(e.id)} disabled={busyEventId === e.id} /> : null}
                                {e.status === 'cancelled' ? <ActionBtn icon="refresh" label={busyEventId === e.id ? 'Reinstating…' : 'Reinstate'} tone="success" onPress={() => { void handleAdminReinstateEvent(e.id); }} disabled={busyEventId === e.id} /> : null}
                              </View>
                              <TouchableOpacity
                                onPress={() => toggleEventCard(e.id)}
                                style={ss.hikeCardToggle}
                                accessibilityRole="button"
                                accessibilityLabel="Collapse event details"
                              >
                                <Ionicons name="chevron-up" size={15} color={C.subtle} />
                              </TouchableOpacity>
                            </View>
                          ) : null}
                        </View>
                      );
                    }} />
                )}
              </>
            )}

            {activeTab === 'safety' && (
              <>
                <View style={ss.toolbar}>
                  <MiniStats items={[
                    { label: 'Active alerts', value: safetyAll.filter((r) => !!r.active_alert_id && !r.seen).length, tone: 'danger' },
                    { label: 'Not home yet', value: safetyAll.filter((r) => r.response_status === 'not_home_yet').length, tone: 'warning' },
                    { label: 'Needs duration', value: safetyAll.filter((r) => !!r.needs_duration).length, tone: 'info' },
                    { label: 'Total checks', value: safetyAll.length },
                  ]} />
                </View>
                <View style={ss.hikePeriodTabs}>
                  {SAFETY_FILTER_OPTIONS.map((filter) => {
                    const selected = safetyFilter === filter.id;
                    return (
                      <Pressable
                        key={filter.id}
                        onPress={() => setSafetyFilter(filter.id)}
                        style={ss.hikePeriodTab}
                        accessibilityRole="tab"
                        accessibilityState={{ selected }}
                      >
                        <Text style={[ss.hikePeriodLabel, selected && ss.hikePeriodLabelActive]}>{filter.label}</Text>
                        <View style={[ss.hikePeriodUnderline, !selected && ss.hikePeriodUnderlineInactive]} />
                      </Pressable>
                    );
                  })}
                </View>
                <ScrollView contentContainerStyle={[ss.mainContent, ss.filteredListContent]} showsVerticalScrollIndicator={false}>
                  <SectionHeader title="PERSONAL HIKES" count={adminLoading ? undefined : safetyHikesShown.length} />
                  {adminLoading ? <AdminListSkeleton rows={4} marginTop={0} /> : adminError ? <ErrorState message={adminError} onRetry={() => { void loadAdminSafety(); }} /> : safetyHikesShown.length === 0 ? <Text style={ss.hintText}>No hike safety checks match this filter.</Text> : safetyHikesShown.map(renderSafetyRow)}
                  <SectionHeader title="ORGANIZATION EVENTS" count={adminLoading ? undefined : safetyEventsShown.length} />
                  {adminLoading ? null : safetyEventsShown.length === 0 ? <Text style={ss.hintText}>No event safety checks match this filter.</Text> : safetyEventsShown.map(renderSafetyRow)}
                </ScrollView>
              </>
            )}

            {activeTab === 'emergencies' && (
              <ScrollView contentContainerStyle={ss.mainContent} showsVerticalScrollIndicator={false}>
                <View style={[ss.banner, activeSosCount > 0 ? { backgroundColor: TONE.danger.bg, borderColor: TONE.danger.border } : { backgroundColor: TONE.success.bg, borderColor: TONE.success.border }]}>
                  <View style={ss.bannerIcon}><Ionicons name={activeSosCount > 0 ? 'alert-circle' : 'checkmark-circle'} size={22} color={activeSosCount > 0 ? C.danger : C.success} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={ss.bannerTitle}>{activeSosCount > 0 ? `${activeSosCount} active SOS alert${activeSosCount === 1 ? '' : 's'}` : 'No active SOS alerts'}</Text>
                    <Text style={ss.bannerSub}>{sosRows.length} recent total · updates live</Text>
                  </View>
                </View>

                <View style={ss.hikePeriodTabs}>
                  {SOS_FILTER_OPTIONS.map((filter) => {
                    const selected = sosFilter === filter.id;
                    return (
                      <Pressable
                        key={filter.id}
                        onPress={() => setSosFilter(filter.id)}
                        style={ss.hikePeriodTab}
                        accessibilityRole="tab"
                        accessibilityState={{ selected }}
                      >
                        <Text style={[ss.hikePeriodLabel, selected && ss.hikePeriodLabelActive]}>{filter.label}</Text>
                        <View style={[ss.hikePeriodUnderline, !selected && ss.hikePeriodUnderlineInactive]} />
                      </Pressable>
                    );
                  })}
                </View>

                <SectionHeader title="SOS ALERTS" count={sosLoading ? undefined : sosRowsShown.length} />
                {sosLoading ? <AdminListSkeleton rows={4} marginTop={0} /> : sosError ? <ErrorState message={sosError} onRetry={() => { void fetchSos(); }} /> : sosRowsShown.length === 0 ? renderEmpty(
                  'shield-checkmark-outline',
                  sosFilter === 'all' ? 'No SOS pings' : `No ${sosFilter} SOS alerts`,
                  sosFilter === 'all' ? 'Recent SOS locations will appear here.' : 'Try another filter to see other SOS alerts.',
                ) : (
                  sosRowsShown.map((row) => {
                    const resolved = !!row.resolved_at;
                    const who = row.user_name || row.user_email || row.contact_number || (row.user_id ? `User ${String(row.user_id).slice(0, 8)}…` : 'Unknown hiker');
                    return (
                      <View key={String(row.id)} style={[ss.card, ss.cardAccent, { borderLeftColor: resolved ? C.success : C.danger }, !resolved && { backgroundColor: 'rgba(224,112,112,0.05)' }]}>
                        <TouchableOpacity
                          activeOpacity={0.75}
                          onPress={() => setSelectedSos(row)}
                          accessibilityRole="button"
                          accessibilityLabel={`View hiker details for ${who}`}
                          style={{ gap: 8 }}
                        >
                          <View style={ss.cardTop}>
                            <Avatar name={who} tone={resolved ? 'success' : 'danger'} icon="person" />
                            <View style={ss.cardBody}>
                              <View style={ss.titleRow}>
                                <Text style={[ss.rowTitle, { flex: 1 }]} numberOfLines={1}>{who}</Text>
                                <Badge label={resolved ? 'Resolved' : 'Active SOS'} tone={resolved ? 'success' : 'danger'} />
                              </View>
                              <Text style={ss.rowSub} numberOfLines={1}>{new Date(row.timestamp).toLocaleString()} · {timeAgo(row.timestamp)}</Text>
                            </View>
                            <Ionicons name="chevron-forward" size={16} color={C.subtle} />
                          </View>
                          <View style={ss.coordBox}>
                            <Ionicons name="location" size={15} color={C.danger} />
                            <Text style={ss.coordText}>{row.latitude.toFixed(5)}, {row.longitude.toFixed(5)}</Text>
                          </View>
                          <View style={ss.metaRow}>
                            <MetaItem icon="radio-outline" text={`±${row.accuracy?.toFixed(0) ?? '?'} m`} />
                            {row.altitude != null ? <MetaItem icon="trending-up-outline" text={`${row.altitude.toFixed(0)} m alt`} /> : null}
                            {row.contact_number ? <MetaItem icon="call-outline" text={row.contact_number} /> : null}
                            {row.user_email && row.user_name ? <MetaItem icon="mail-outline" text={row.user_email} /> : null}
                          </View>
                        </TouchableOpacity>
                        <View style={ss.cardFooter}>
                          {resolved
                            ? <Text style={ss.hintText}>Resolved {new Date(row.resolved_at as string).toLocaleString()}</Text>
                            : <ActionBtn icon="checkmark-circle-outline" label={resolvingSosId === String(row.id) ? 'Resolving…' : 'Mark resolved'} tone="success" onPress={() => { void resolveSos(String(row.id)); }} disabled={resolvingSosId !== null} />}
                        </View>
                      </View>
                    );
                  })
                )}

                <SectionHeader title="SAVED EMERGENCY CONTACTS" count={emergencyContactsLoading ? undefined : emergencyContacts.length} />
                <Text style={ss.hintText}>User-provided contact details for emergency response. Use only when needed.</Text>
                {emergencyContactsLoading ? <AdminListSkeleton rows={4} marginTop={0} /> : emergencyContactsError ? <ErrorState message={emergencyContactsError} onRetry={() => { void fetchEmergencyContacts(); }} /> : emergencyContacts.length === 0 ? renderEmpty('people-outline', 'No saved contacts', 'Users have not added emergency contacts.') : (
                  emergencyContacts.map((row) => (
                    <View key={row.user_id} style={ss.card}>
                      <View style={ss.cardTop}>
                        <Avatar name={row.user_name || row.user_email} tone="neutral" />
                        <View style={ss.cardBody}>
                          <Text style={ss.rowTitle} numberOfLines={1}>{row.user_name || row.user_email || row.user_id}</Text>
                          <Text style={ss.rowSub} numberOfLines={1}>{row.user_email ?? '—'} · updated {new Date(row.updated_at).toLocaleDateString()}</Text>
                        </View>
                      </View>
                      <View style={ss.contactList}>
                        {row.contacts.map((contact) => (
                          <View key={contact.id} style={ss.contactItem}>
                            <Ionicons name="call-outline" size={14} color={ACCENT_GOLD} />
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <Text style={ss.contactName} numberOfLines={1}>{contact.name}</Text>
                              <Text style={ss.rowSub} numberOfLines={1}>{[contact.relationship, contact.phone].filter(Boolean).join(' · ') || 'No contact details'}</Text>
                            </View>
                          </View>
                        ))}
                      </View>
                    </View>
                  ))
                )}
              </ScrollView>
            )}

            {activeTab === 'managerChanges' && (
              <>
                {managerChanges.length === 0 ? renderEmpty('notifications-outline', 'No manager updates', 'Updates made by mountain managers will be listed here.') : (
                  <FlatList data={managerChanges} keyExtractor={(change) => change.id} contentContainerStyle={ss.mainContent} showsVerticalScrollIndicator={false}
                    renderItem={({ item: change }) => (
                      <TouchableOpacity
                        style={[
                          ss.card,
                          ss.hikeCard,
                          ss.cardAccent,
                          { borderLeftColor: change.read_at ? C.hairline : C.info },
                          !change.read_at && ss.managerChangeUnread,
                        ]}
                        onPress={() => setSelectedManagerChange(change)}
                        activeOpacity={0.75}
                        accessibilityRole="button"
                        accessibilityLabel={`View details: ${getManagerChangeTitle(change)}`}
                      >
                        <View style={ss.cardTop}>
                          <DateBlock date={change.created_at} compact />
                          <View style={ss.cardBody}>
                            <View style={ss.titleRow}>
                              <Text style={[ss.rowTitle, { flex: 1 }]} numberOfLines={1}>{getManagerChangeTitle(change)}</Text>
                              {!change.read_at ? <Badge label="New" tone="info" /> : null}
                              <Ionicons name="chevron-forward" size={16} color={C.subtle} />
                            </View>
                            <Text style={ss.rowSub} numberOfLines={1}>{getManagerChangeSubtitle(change)}</Text>
                            <View style={ss.metaRow}>
                              <MetaItem icon="time-outline" text={timeAgo(change.created_at)} />
                            </View>
                          </View>
                        </View>
                      </TouchableOpacity>
                    )} />
                )}
              </>
            )}

            {activeTab === 'auditLog' && (
              <>
                {auditLoading ? <AdminListSkeleton rows={6} /> : auditLog.length === 0 ? renderEmpty('list-outline', 'No actions logged', 'Admin actions will appear here.') : (
                  <FlatList data={auditLog} keyExtractor={(item) => String(item.id)} contentContainerStyle={ss.mainContent} showsVerticalScrollIndicator={false}
                    renderItem={({ item }) => {
                      const target = isChangeRecord(item.target) ? item.target : {};
                      const targetName = [
                        item.target_name,
                        item.target_title,
                        item.target_label,
                        item.target_email,
                        item.target_profile?.full_name,
                        item.target_profile?.email,
                        target.full_name,
                        target.name,
                        target.title,
                        target.email,
                      ].find((value): value is string => typeof value === 'string' && value.trim().length > 0);
                      const affectedUserRecord = isChangeRecord(item.affected_user) ? item.affected_user : {};
                      const affectedUserName = [
                        item.affected_user_profile?.full_name,
                        item.affected_user_profile?.email,
                        affectedUserRecord.full_name,
                        affectedUserRecord.name,
                        affectedUserRecord.email,
                        item.affected_user_name,
                        item.affected_user_email,
                        item.target_user_name,
                      ].find((value): value is string => typeof value === 'string' && value.trim().length > 0);
                      const targetType = String(item.target_type || '');
                      const affectedUserLabel = affectedUserName
                        || (/user|profile/i.test(targetType) ? targetName : null)
                        || 'Not recorded';
                      const actorName = item.actor?.full_name || item.actor?.email || 'Unknown actor';
                      const actorEmail = item.actor?.full_name && item.actor?.email ? ` · ${item.actor.email}` : '';
                      const details = [
                        item.description,
                        item.summary,
                        item.reason,
                        item.details,
                        item.metadata,
                        item.changes,
                        item.status,
                        item.before !== undefined || item.after !== undefined
                          ? { before: item.before, after: item.after }
                          : null,
                      ].map(formatAuditDetails).find(Boolean);
                      return (
                        <View style={ss.card}>
                          <View style={ss.cardTop}>
                            <View style={ss.cardBody}>
                              <Text style={ss.rowTitle}>{formatChangeField(String(item.action || 'Unknown action'))}</Text>
                              <Text style={ss.rowSub}>Performed by: {actorName}{actorEmail}</Text>
                              <Text style={ss.rowSub}>
                                Target: {targetName || (targetType ? formatChangeField(targetType) : 'Not recorded')}
                              </Text>
                              <Text style={ss.rowSub}>Affected user: {affectedUserLabel}</Text>
                              {details ? <Text style={[ss.rowSub, { marginTop: 4 }]} numberOfLines={6}>{details}</Text> : null}
                            </View>
                            <View style={{ alignItems: 'flex-end' }}>
                              <Text style={ss.timeText}>{timeAgo(item.created_at)}</Text>
                              <Text style={ss.timeSubText}>{new Date(item.created_at).toLocaleString()}</Text>
                            </View>
                          </View>
                        </View>
                      );
                    }} />
                )}
              </>
            )}

            {activeTab === 'systemHealth' && (
              <>
                {healthLoading ? <AdminListSkeleton rows={6} avatar={false} /> : systemHealth ? (
                  <ScrollView contentContainerStyle={ss.mainContent} showsVerticalScrollIndicator={false}>
                    <HealthPanel data={systemHealth} />
                  </ScrollView>
                ) : renderEmpty('server-outline', 'No health data', 'Pull to refresh or tap Refresh in the sidebar.')}
              </>
            )}

            {activeTab === 'moderation' && (
              <>
                <View style={ss.segmentRow}>
                  <View style={ss.segment}>
                    {([{ id: 'journal', label: 'Journal', icon: 'book-outline' }, { id: 'reports', label: 'Chat reports', icon: 'flag-outline' }] as const).map((seg) => {
                      const active = moderationTab === seg.id;
                      return (
                        <TouchableOpacity key={seg.id} onPress={() => setModerationTab(seg.id)} activeOpacity={0.8} accessibilityRole="button" accessibilityState={{ selected: active }} style={[ss.segmentItem, active && ss.segmentItemActive]}>
                          <Ionicons name={seg.icon} size={14} color={active ? ACCENT_GOLD : C.subtle} />
                          <Text style={[ss.segmentText, active && ss.segmentTextActive]} numberOfLines={1}>{seg.label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  {moderationTab === 'journal' ? (
                    <TouchableOpacity
                      onPress={() => setJournalFilterModalVisible(true)}
                      activeOpacity={0.75}
                      accessibilityRole="button"
                      accessibilityLabel="Filter journal posts"
                      style={[ss.filterBtn, journalFilterActive && ss.filterBtnActive]}
                    >
                      <Ionicons name="filter-outline" size={16} color={journalFilterActive ? ACCENT_GOLD : C.subtle} />
                      {journalFilterActive ? <View style={ss.filterDot} /> : null}
                    </TouchableOpacity>
                  ) : null}
                </View>

                {moderationTab === 'journal' && (
                  <>{journalLoading && journal.length === 0 ? <AdminListSkeleton rows={6} marginTop={0} /> : journalError ? <ErrorState message={journalError} onRetry={() => { void fetchJournal(0); }} /> : journal.length === 0 ? renderEmpty('book-outline', 'No journal entries', 'Journal entries will appear here for moderation.') : (
                      <FlatList data={journal} keyExtractor={(j) => j.id} contentContainerStyle={[ss.mainContent, ss.moderationListContent]} showsVerticalScrollIndicator={false}
                        renderItem={({ item: j }) => {
                          const cardId = `journal:${j.id}`;
                          const expanded = expandedModerationIds.has(cardId);
                          return (
                            <View style={[ss.card, ss.moderationCard]}>
                              <Pressable
                                style={ss.userCardPressable}
                                onPress={() => toggleModerationCard(cardId)}
                                accessibilityRole="button"
                                accessibilityState={{ expanded }}
                                accessibilityLabel={`${j.title || 'Journal entry'}. ${expanded ? 'Collapse details' : 'Expand details'}`}
                              >
                                <View style={ss.cardTop}>
                                  <View style={[ss.cardBody, ss.moderationCardBody]}>
                                    <View style={ss.titleRow}>
                                      <Text style={[ss.rowTitle, { flex: 1 }]} numberOfLines={1}>{j.title || 'Untitled'}</Text>
                                      <Badge label={j.is_public ? 'Public' : 'Private'} tone={j.is_public ? 'success' : 'warning'} />
                                    </View>
                                    <View style={ss.hikeUserRow}>
                                      <Text style={[ss.rowSub, { flex: 1 }]} numberOfLines={1}>{j.author_name || j.author_email || 'Unknown'}</Text>
                                      <View style={ss.moderationExpandIcon}>
                                        {!expanded ? <Ionicons name="chevron-down" size={15} color={TEXT_MUTED} /> : null}
                                      </View>
                                    </View>
                                  </View>
                                </View>
                              </Pressable>
                              {expanded ? (
                                <>
                                  {j.content ? <Text style={ss.bodyText} numberOfLines={3}>{j.content}</Text> : null}
                                  {j.images.some((uri) => typeof uri === 'string' && uri.trim().length > 0) ? (
                                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={ss.journalPhotoStrip}>
                                      {j.images.filter((uri): uri is string => typeof uri === 'string' && uri.trim().length > 0).map((uri, index) => (
                                        <Image
                                          key={`${j.id}-${index}`}
                                          source={{ uri }}
                                          style={ss.journalPhoto}
                                          resizeMode="cover"
                                        />
                                      ))}
                                    </ScrollView>
                                  ) : null}
                                </>
                              ) : null}
                              {expanded ? (
                                <View style={ss.cardFooter}>
                                  <ActionBtn icon="trash-outline" label="Delete entry" tone="danger" onPress={() => confirmDeleteJournal(j)} />
                                </View>
                              ) : null}
                            </View>
                          );
                        }}
                        ListFooterComponent={renderLoadMore(journalHasMore, journalLoading, () => fetchJournal(journalPage + 1))} />
                    )}
                  </>
                )}
                {moderationTab === 'reports' && (
                  <>
                    <View style={ss.hikePeriodTabs}>
                      {([{ id: 'all', label: 'All' }, { id: 'open', label: 'Open' }, { id: 'dismissed', label: 'Dismissed' }] as const).map((filter) => {
                        const selected = chatReportFilter === filter.id;
                        return (
                          <Pressable
                            key={filter.id}
                            onPress={() => setChatReportFilter(filter.id)}
                            style={ss.hikePeriodTab}
                            accessibilityRole="tab"
                            accessibilityState={{ selected }}
                          >
                            <Text style={[ss.hikePeriodLabel, selected && ss.hikePeriodLabelActive]}>{filter.label}</Text>
                            <View style={[ss.hikePeriodUnderline, !selected && ss.hikePeriodUnderlineInactive]} />
                          </Pressable>
                        );
                      })}
                    </View>
                    {chatReportsLoading ? <AdminListSkeleton rows={6} marginTop={0} /> : filteredChatReports.length === 0 ? renderEmpty('flag-outline', chatReportFilter === 'all' ? 'No reports' : `No ${chatReportFilter} reports`, 'User-submitted chat reports will appear here.') : (
                      <FlatList data={filteredChatReports} keyExtractor={(r) => String(r.id)} contentContainerStyle={[ss.mainContent, ss.moderationListContent]} showsVerticalScrollIndicator={false}
                        renderItem={({ item: r }) => {
                          const cardId = `report:${r.id}`;
                          const expanded = expandedModerationIds.has(cardId);
                          return (
                            <View style={[ss.card, ss.moderationCard]}>
                              <Pressable
                                style={ss.userCardPressable}
                                onPress={() => toggleModerationCard(cardId)}
                                accessibilityRole="button"
                                accessibilityState={{ expanded }}
                                accessibilityLabel={`Reported ${r.message_type || 'chat'} message. ${expanded ? 'Collapse details' : 'Expand details'}`}
                              >
                                <View style={ss.cardTop}>
                                  <View style={[ss.cardBody, ss.moderationCardBody]}>
                                    <View style={ss.titleRow}>
                                      <Text style={[ss.rowTitle, { flex: 1 }]} numberOfLines={1}>Reported {r.message_type || 'chat'} message</Text>
                                      <Badge label={r.status} tone={r.status === 'open' ? 'danger' : 'success'} />
                                    </View>
                                    <View style={ss.hikeUserRow}>
                                      <Text style={[ss.rowSub, { flex: 1 }]} numberOfLines={1}>Reason: {r.reason}</Text>
                                      <View style={ss.moderationExpandIcon}>
                                        {!expanded ? <Ionicons name="chevron-down" size={15} color={TEXT_MUTED} /> : null}
                                      </View>
                                    </View>
                                  </View>
                                </View>
                              </Pressable>
                              {expanded ? (
                                <View style={ss.quoteBox}>
                                  <Text style={ss.quoteText} numberOfLines={4}>“{r.message_content || r.chat_messages?.content}”</Text>
                                </View>
                              ) : null}
                              {expanded && r.status === 'open' ? (
                                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                                  <ActionBtn icon="trash-outline" label="Remove message" tone="danger" onPress={() => { setChatReportRemovalError(null); setChatReportToRemove(r); }} />
                                  <ActionBtn icon="close-circle-outline" label="Dismiss" tone="neutral" onPress={() => { void resolveChatReport(String(r.id), 'dismissed'); }} />
                                </View>
                              ) : null}
                            </View>
                          );
                        }} />
                    )}
                  </>
                )}
              </>
            )}
          </View>
        </View>
      </SafeAreaView>

      <ConfirmModal
        visible={showLogoutConfirm}
        onClose={dismissLogoutConfirm}
        title="Sign out?"
        icon="log-out-outline"
        message="Your administrator session will end and you’ll return to the sign-in screen."
        confirmLabel="Sign out"
        onConfirm={() => { void confirmLogout(); }}
      />

      <Toast ref={toastRef} topOffset={insets.top + 10} widthRatio={0.78} />
    </>
  );
}

/* ─────────── Shared UI building blocks ─────────── */
type IconName = keyof typeof Ionicons.glyphMap;
type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';
const SCHEDULE_STATUS_LABEL: Record<ScheduleStatus, string> = {
  upcoming: 'Upcoming',
  ongoing: 'Ongoing',
  ended: 'Ended',
};
const SCHEDULE_STATUS_TONE: Record<ScheduleStatus, Tone> = {
  upcoming: 'info',
  ongoing: 'success',
  ended: 'neutral',
};

const C = {
  success: '#6FAF8A',
  warning: ACCENT_GOLD,
  danger: '#E07070',
  info: '#74B7FF',
  subtle: 'rgba(255,255,255,0.5)',
  surface: 'rgba(255,255,255,0.035)',
  hairline: 'rgba(255,255,255,0.07)',
};

const TONE: Record<Tone, { fg: string; bg: string; border: string }> = {
  success: { fg: '#6FAF8A', bg: 'rgba(111,175,138,0.12)', border: 'rgba(111,175,138,0.32)' },
  warning: { fg: ACCENT_GOLD, bg: 'rgba(201,169,110,0.12)', border: 'rgba(201,169,110,0.32)' },
  danger: { fg: '#E07070', bg: 'rgba(224,112,112,0.12)', border: 'rgba(224,112,112,0.32)' },
  info: { fg: '#74B7FF', bg: 'rgba(116,183,255,0.12)', border: 'rgba(116,183,255,0.3)' },
  neutral: { fg: 'rgba(255,255,255,0.7)', bg: 'rgba(255,255,255,0.05)', border: 'rgba(255,255,255,0.1)' },
};

const ROLE_META: Record<string, { label: string; tone: Tone }> = {
  hiker: { label: 'Hiker', tone: 'neutral' },
  organization: { label: 'Organizer', tone: 'success' },
  admin: { label: 'Admin', tone: 'warning' },
  manager: { label: 'Manager', tone: 'info' },
};

const timeAgo = (iso?: string | null) => {
  if (!iso) return '';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const minutes = Math.floor((Date.now() - then) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
};

const parseDay = (value?: string | null) => {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  const date = match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const getHikePeriodBounds = (period: HikePeriod, now = new Date()) => {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let end = new Date(start);

  if (period === 'week') {
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    end = new Date(start);
    end.setDate(end.getDate() + 6);
  } else if (period === 'month') {
    start.setDate(1);
    end = new Date(start.getFullYear(), start.getMonth() + 1, 0);
  } else if (period === 'year') {
    start.setMonth(0, 1);
    end = new Date(start.getFullYear(), 11, 31);
  }

  return { start, end };
};

const configureExpandableCardAnimation = () => {
  LayoutAnimation.configureNext({
    duration: 320,
    create: {
      type: LayoutAnimation.Types.easeInEaseOut,
      property: LayoutAnimation.Properties.opacity,
    },
    update: { type: LayoutAnimation.Types.easeInEaseOut },
    delete: {
      type: LayoutAnimation.Types.easeInEaseOut,
      property: LayoutAnimation.Properties.opacity,
    },
  });
};

function Badge({ label, tone = 'neutral', icon }: { label: string; tone?: Tone; icon?: IconName }) {
  const t = TONE[tone];
  return (
    <View style={[ss.badge, { backgroundColor: t.bg, borderColor: t.border }]}>
      {icon ? <Ionicons name={icon} size={11} color={t.fg} /> : null}
      <Text style={[ss.badgeText, { color: t.fg }]} numberOfLines={1}>{label}</Text>
    </View>
  );
}

function Avatar({ name, tone = 'warning', size = 40, icon }: { name?: string | null; tone?: Tone; size?: number; icon?: IconName }) {
  const t = TONE[tone];
  const initial = (name ?? '').trim().charAt(0).toUpperCase() || '?';
  return (
    <View style={[ss.avatar, { width: size, height: size, borderRadius: size * 0.3, backgroundColor: t.bg, borderColor: t.border }]}>
      {icon
        ? <Ionicons name={icon} size={size * 0.46} color={t.fg} />
        : <Text style={[ss.avatarText, { color: t.fg, fontSize: size * 0.42 }]}>{initial}</Text>}
    </View>
  );
}

function MetaItem({ icon, text, tone }: { icon: IconName; text: string; tone?: Tone }) {
  const color = tone ? TONE[tone].fg : C.subtle;
  return (
    <View style={ss.metaItem}>
      <Ionicons name={icon} size={13} color={color} />
      <Text style={[ss.metaText, tone ? { color } : null]} numberOfLines={1}>{text}</Text>
    </View>
  );
}

function DateBlock({ date, compact = false }: { date?: string | null; compact?: boolean }) {
  const d = parseDay(date);
  return (
    <View style={[ss.dateBlock, compact && ss.dateBlockCompact]}>
      <Text style={[ss.dateMonth, compact && ss.dateMonthCompact]}>{d ? d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase() : '—'}</Text>
      <Text style={[ss.dateDay, compact && ss.dateDayCompact]}>{d ? d.getDate() : ''}</Text>
    </View>
  );
}

function ActionBtn({ icon, label, tone = 'neutral', onPress, disabled }: {
  icon?: IconName; label: string; tone?: Tone; onPress: () => void; disabled?: boolean;
}) {
  const t = TONE[tone];
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[ss.actionBtn, { backgroundColor: t.bg, borderColor: t.border }, disabled && ss.disabled]}
    >
      {icon ? <Ionicons name={icon} size={14} color={t.fg} /> : null}
      <Text style={[ss.actionBtnText, { color: t.fg }]}>{label}</Text>
    </TouchableOpacity>
  );
}

function SectionHeader({ title, count }: { title: string; count?: number }) {
  return (
    <View style={ss.sectionHeader}>
      <Text style={ss.sectionTitle}>{title}</Text>
      {count != null ? <View style={ss.countPill}><Text style={ss.countPillText}>{count}</Text></View> : null}
    </View>
  );
}

function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={ss.errorBox}>
      <Ionicons name="alert-circle" size={18} color={C.danger} />
      <Text style={ss.errorText}>{message}</Text>
      {onRetry ? (
        <TouchableOpacity onPress={onRetry} style={ss.retryBtn} accessibilityRole="button" accessibilityLabel="Retry">
          <Text style={ss.retryText}>Retry</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

function KV({ label, value, tone }: { label: string; value: string; tone?: Tone }) {
  return (
    <View style={ss.kvRow}>
      <Text style={ss.kvLabel}>{label}</Text>
      <Text style={[ss.kvValue, tone ? { color: TONE[tone].fg } : null]}>{value}</Text>
    </View>
  );
}

function StatTile({ icon, label, value, tone, width, onPress }: {
  icon: IconName; label: string; value: number | string; tone: Tone; width: number; onPress?: () => void;
}) {
  const t = TONE[tone];
  return (
    <TouchableOpacity activeOpacity={0.8} onPress={onPress} disabled={!onPress} style={[ss.tile, { width }]} accessibilityRole="button" accessibilityLabel={`${label}: ${value}`}>
      <View style={[ss.tileIcon, { backgroundColor: t.bg, borderColor: t.border }]}>
        <Ionicons name={icon} size={16} color={t.fg} />
      </View>
      <Text style={ss.tileValue} numberOfLines={1}>{value}</Text>
      <Text style={ss.tileLabel} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
}

function SplitBar({ segments }: { segments: { value: number; color: string }[] }) {
  const visible = segments.filter((segment) => segment.value > 0);
  return (
    <View style={ss.splitBar}>
      {visible.map(({ value, color }, index) => <View key={index} style={{ flex: value, backgroundColor: color }} />)}
    </View>
  );
}

function StatLine({ label, value, color }: { label: string; value: number | string; color?: string }) {
  return (
    <View style={ss.statLine}>
      <View style={[ss.statLineDot, { backgroundColor: color ?? 'rgba(255,255,255,0.25)' }]} />
      <Text style={ss.statLineLabel} numberOfLines={1}>{label}</Text>
      <Text style={[ss.statLineValue, color ? { color } : null]}>{value}</Text>
    </View>
  );
}

function Panel({ icon, title, width, onViewAll, children }: {
  icon: IconName; title: string; width: number; onViewAll?: () => void; children: React.ReactNode;
}) {
  return (
    <View style={[ss.panel, { width }]}>
      <View style={ss.panelCardHeader}>
        <Ionicons name={icon} size={15} color={ACCENT_GOLD} />
        <Text style={ss.panelCardTitle} numberOfLines={1}>{title}</Text>
        {onViewAll ? (
          <TouchableOpacity onPress={onViewAll} hitSlop={8} style={ss.panelViewAll} accessibilityRole="button" accessibilityLabel={`Open ${title}`}>
            <Text style={ss.panelViewAllText}>View</Text>
            <Ionicons name="chevron-forward" size={12} color={ACCENT_GOLD} />
          </TouchableOpacity>
        ) : null}
      </View>
      {children}
    </View>
  );
}

function MiniStats({ items }: { items: { label: string; value: number | string; tone?: Tone }[] }) {
  return (
    <View style={ss.miniStats}>
      {items.map((item, index) => (
        <View key={item.label} style={[ss.miniStat, index > 0 && ss.miniStatDivider]}>
          <Text style={[ss.miniStatValue, item.tone ? { color: TONE[item.tone].fg } : null]}>{item.value}</Text>
          <Text style={ss.miniStatLabel} numberOfLines={1}>{item.label}</Text>
        </View>
      ))}
    </View>
  );
}

function HealthPanel({ data }: { data: Record<string, { status: string; message: string }> }) {
  const entries = Object.entries(data);
  const issues = entries.filter(([, item]) => item.status !== 'ok').length;
  const failing = entries.some(([, item]) => item.status === 'error');
  const tone: Tone = failing ? 'danger' : issues > 0 ? 'warning' : 'success';
  return (
    <>
      <View style={[ss.banner, { backgroundColor: TONE[tone].bg, borderColor: TONE[tone].border }]}>
        <View style={[ss.bannerIcon, { backgroundColor: TONE[tone].bg }]}>
          <Ionicons name={failing ? 'alert-circle' : issues > 0 ? 'warning' : 'checkmark-circle'} size={20} color={TONE[tone].fg} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={ss.bannerTitle}>{issues === 0 ? 'All systems operational' : `${issues} of ${entries.length} services need attention`}</Text>
          <Text style={ss.bannerSub}>{entries.length} service{entries.length === 1 ? '' : 's'} checked</Text>
        </View>
      </View>
      {entries.map(([key, item]) => {
        const itemTone: Tone = item.status === 'ok' ? 'success' : item.status === 'error' ? 'danger' : 'warning';
        return (
          <View key={key} style={[ss.card, ss.cardAccent, { borderLeftColor: TONE[itemTone].fg }]}>
            <View style={ss.titleRow}>
              <Text style={[ss.rowTitle, { flex: 1, textTransform: 'capitalize' }]}>{key.replace(/([A-Z])/g, ' $1')}</Text>
              <Badge label={item.status} tone={itemTone} />
            </View>
            <Text style={ss.rowSub}>{item.message}</Text>
          </View>
        );
      })}
    </>
  );
}

/* ─────────── SafetyRow ─────────── */
function SafetyRow({
  row,
  expanded,
  onToggle,
  onMarkSeen,
  onSetDuration,
  contactNumber,
  contactNumberLoading,
  contactNumberError,
  emergencyContacts,
  emergencyContactsLoading,
  emergencyContactsError,
}: {
  row: AdminSafetyRow;
  expanded: boolean;
  onToggle: () => void;
  onMarkSeen: (id: string) => Promise<void>;
  onSetDuration: (row: AdminSafetyRow) => void;
  contactNumber: string | null;
  contactNumberLoading: boolean;
  contactNumberError: string | null;
  emergencyContacts: AdminEmergencyContactRow['contacts'];
  emergencyContactsLoading: boolean;
  emergencyContactsError: string | null;
}) {
  const isActive = !!row.active_alert_id && !row.seen;
  const statusTone: Tone = row.response_status === 'got_home' ? 'success' : row.response_status === 'not_home_yet' ? 'danger' : 'neutral';
  const accent = isActive ? C.danger : statusTone === 'neutral' ? 'rgba(255,255,255,0.18)' : TONE[statusTone].fg;
  const subject = row.subject_name ?? row.subject_email ?? row.subject_user_id;
  const emergencyText = emergencyContactsLoading
    ? 'Loading…'
    : emergencyContactsError
      ? 'Unable to load'
      : emergencyContacts.length
        ? emergencyContacts.map((contact) => [contact.name, contact.relationship, contact.phone].filter(Boolean).join(' · ')).join('; ')
        : 'None saved';
  return (
    <View style={[ss.card, ss.hikeCard, ss.cardAccent, { borderLeftColor: accent }, isActive && ss.cardAlert]}>
      <Pressable
        style={ss.userCardPressable}
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`Safety check for ${subject}. ${expanded ? 'Collapse details' : 'Expand details'}`}
      >
        <View style={ss.cardTop}>
          <Avatar name={subject} tone={statusTone === 'neutral' ? 'warning' : statusTone} />
          <View style={ss.cardBody}>
            <View style={ss.titleRow}>
              <Text style={[ss.rowTitle, { flex: 1 }]} numberOfLines={1}>{subject}</Text>
              <Badge label={isActive ? 'Active alert' : row.response_status.replace(/_/g, ' ')} tone={isActive ? 'danger' : statusTone} />
            </View>
            <View style={ss.safetySubtitleRow}>
              <Text style={[ss.rowSub, { flex: 1 }]} numberOfLines={1}>{row.title}{row.event_id ? ` · event ${row.event_id.slice(0, 8)}…` : ''}</Text>
              {expanded ? null : <Ionicons name="chevron-down" size={15} color={C.subtle} />}
            </View>
          </View>
        </View>
        {expanded ? (
          <>
            <View style={ss.kvBlock}>
              <KV label="Planned finish" value={new Date(row.planned_finish_at).toLocaleString()} />
              {row.responded_at ? <KV label="Responded" value={new Date(row.responded_at).toLocaleString()} tone="success" /> : null}
              <KV label="Contact" value={contactNumberLoading ? 'Loading…' : contactNumberError ? 'Unable to load' : contactNumber || 'Not provided'} />
              <KV label="Emergency" value={emergencyText} />
              {row.event_duration_hours ? <KV label="Duration" value={`${row.event_duration_hours} h`} /> : null}
            </View>
            {row.needs_duration ? <Badge label="Needs duration" tone="warning" icon="timer-outline" /> : null}
            {row.active_alert_id ? (
              <Text style={[ss.alertLine, { color: isActive ? C.danger : C.subtle }]}>
                {row.active_alert_type === 'not_home_yet' ? 'Not home yet' : 'No response (1h)'}{row.active_alert_triggered_at ? ` · ${new Date(row.active_alert_triggered_at).toLocaleTimeString()}` : ''}
              </Text>
            ) : null}
          </>
        ) : null}
      </Pressable>
      {expanded ? (
        <View style={ss.userCardFooter}>
          <View style={ss.userActionChoices}>
            {isActive && row.response_status !== 'got_home' ? <ActionBtn icon="checkmark" label="Mark seen" tone="success" onPress={() => { void onMarkSeen(row.active_alert_id!); }} /> : null}
            {row.needs_duration && row.event_id ? <ActionBtn icon="timer-outline" label="Set duration" tone="warning" onPress={() => onSetDuration(row)} /> : null}
          </View>
          <TouchableOpacity onPress={onToggle} style={ss.hikeCardToggle} accessibilityRole="button" accessibilityLabel="Collapse safety check details">
            <Ionicons name="chevron-up" size={15} color={C.subtle} />
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
}

/* ─────────── Styles ─────────── */
const ss = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CHAT_BG }, shell: { flex: 1, flexDirection: 'row', backgroundColor: CHAT_BG },

  // Sidebar (unchanged)
  sidebar: { width: SIDEBAR_W, borderRightWidth: 1, borderRightColor: CHAT_BORDER, backgroundColor: CHAT_BG },
  sidebarHeader: { height: 56, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: CHAT_BORDER },
  backBtn: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  sidebarTitle: { color: TEXT_PRIMARY, fontSize: 13, fontWeight: '700', letterSpacing: -0.1 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 1 },
  statusDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: CHAT_ONLINE },
  headerStatusText: { fontSize: 9.5, color: TEXT_MUTED, fontWeight: '500', letterSpacing: 0.2 },
  railContent: { padding: 8, gap: 2 },
  railItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, height: 34, borderRadius: 9 },
  railItemActive: { backgroundColor: 'rgba(201,169,110,0.12)' },
  railLabel: { flex: 1, color: TEXT_MUTED, fontSize: 12, fontWeight: '600' },
  railLabelActive: { color: TEXT_PRIMARY },
  railBadge: { minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 4, backgroundColor: '#E07070', alignItems: 'center', justifyContent: 'center' },
  railBadgeText: { color: '#fff', fontSize: 9, fontWeight: '800' },
  sidebarFooter: { padding: 8, gap: 6, borderTopWidth: 1, borderTopColor: CHAT_BORDER },
  footerBtn: { height: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.04)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)' },
  footerBtnDanger: { backgroundColor: 'rgba(224,112,112,0.06)', borderColor: 'rgba(224,112,112,0.2)' },
  footerBtnText: { color: TEXT_MUTED, fontSize: 11, fontWeight: '600' },

  // Main header
  main: { flex: 1, minWidth: 0, backgroundColor: CHAT_BG },
  panelHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 56, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: CHAT_BORDER },
  panelTitle: { color: TEXT_PRIMARY, fontSize: 19, fontWeight: '700', letterSpacing: -0.2 },
  panelSubtitle: { color: C.subtle, fontSize: 12, marginTop: 1 },
  headerPill: { height: 26, paddingHorizontal: 10, borderRadius: 13, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', backgroundColor: 'rgba(255,255,255,0.04)', alignItems: 'center', justifyContent: 'center' },
  headerPillText: { color: TEXT_MUTED, fontSize: 11.5, fontWeight: '600' },

  // Layout
  mainContent: { padding: 14, gap: 10, paddingBottom: 28 },
  moderationListContent: { paddingHorizontal: 24 },
  overviewContent: { paddingTop: 2 },
  filteredListContent: { paddingTop: 4 },
  toolbar: { paddingHorizontal: 14, paddingTop: 12, gap: 8 },
  searchBox: { height: 40, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.09)' },
  searchInput: { flex: 1, color: TEXT_PRIMARY, fontSize: 14, paddingVertical: 0 },
  resultText: { color: C.subtle, fontSize: 12 },
  chipBar: { flexGrow: 0, flexShrink: 0 },
  chipRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10 },
  chip: { height: 32, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.04)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.09)' },
  chipActive: { backgroundColor: 'rgba(201,169,110,0.14)', borderColor: 'rgba(201,169,110,0.4)' },
  chipText: { color: TEXT_MUTED, fontSize: 12.5, fontWeight: '600' },
  chipTextActive: { color: ACCENT_GOLD },
  chipCount: { color: 'rgba(255,255,255,0.4)', fontSize: 11.5, fontWeight: '700', fontVariant: ['tabular-nums'] },
  chipCountActive: { color: ACCENT_GOLD },
  sectionLabel: { color: 'rgba(255,255,255,0.45)', fontSize: 10.5, fontWeight: '700', letterSpacing: 0.8, marginTop: 6, marginBottom: 4 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  sectionTitle: { color: 'rgba(255,255,255,0.55)', fontSize: 11, fontWeight: '800', letterSpacing: 0.9 },
  countPill: { minWidth: 20, height: 18, paddingHorizontal: 6, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)' },
  countPillText: { color: TEXT_PRIMARY, fontSize: 10.5, fontWeight: '700' },

  // Overview
  attentionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  attentionItem: { flexGrow: 1, flexBasis: 200, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1 },
  attentionCount: { fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
  attentionLabel: { flex: 1, color: TEXT_PRIMARY, fontSize: 13, fontWeight: '600', lineHeight: 17 },
  tileGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10 },
  tile: { flexGrow: 1, padding: 12, gap: 2, borderRadius: 14, backgroundColor: C.surface, borderWidth: 1, borderColor: C.hairline },
  tileIcon: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center', borderWidth: 1, marginBottom: 6 },
  tileValue: { color: TEXT_PRIMARY, fontSize: 26, fontWeight: '800', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  tileLabel: { color: C.subtle, fontSize: 12, fontWeight: '600' },
  panelGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10 },
  panel: { flexGrow: 1, padding: 14, gap: 10, borderRadius: 14, backgroundColor: C.surface, borderWidth: 1, borderColor: C.hairline },
  panelCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  panelCardTitle: { flex: 1, color: TEXT_PRIMARY, fontSize: 14, fontWeight: '700' },
  panelViewAll: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  panelViewAllText: { color: ACCENT_GOLD, fontSize: 12, fontWeight: '700' },
  splitBar: { height: 8, flexDirection: 'row', borderRadius: 4, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.07)', gap: 2 },
  statLine: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 22 },
  statLineDot: { width: 8, height: 8, borderRadius: 4 },
  statLineLabel: { flex: 1, color: TEXT_MUTED, fontSize: 13 },
  statLineValue: { color: TEXT_PRIMARY, fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 14, borderWidth: 1 },
  bannerIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.06)' },
  bannerTitle: { color: TEXT_PRIMARY, fontSize: 15, fontWeight: '700' },
  bannerSub: { color: TEXT_MUTED, fontSize: 12.5, marginTop: 2, lineHeight: 17 },
  miniStats: { flexDirection: 'row', borderRadius: 12, backgroundColor: C.surface, borderWidth: 1, borderColor: C.hairline },
  miniStat: { flex: 1, paddingVertical: 10, paddingHorizontal: 6, alignItems: 'center', gap: 2 },
  miniStatDivider: { borderLeftWidth: 1, borderLeftColor: C.hairline },
  miniStatValue: { color: TEXT_PRIMARY, fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },
  miniStatLabel: { color: C.subtle, fontSize: 11, fontWeight: '600' },

  // Cards + rows
  card: { backgroundColor: C.surface, borderRadius: 14, borderWidth: 1, borderColor: C.hairline, padding: 12, gap: 10 },
  moderationCard: { paddingHorizontal: 8, paddingVertical: 5, gap: 4 },
  moderationCardBody: { gap: 0 },
  moderationExpandIcon: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  cardAccent: { borderLeftWidth: 3 },
  cardAlert: { borderColor: 'rgba(224,112,112,0.4)', backgroundColor: 'rgba(224,112,112,0.05)' },
  managerChangeUnread: { backgroundColor: TONE.info.bg },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  cardBody: { flex: 1, minWidth: 0, gap: 3 },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  cardFooter: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: C.hairline },
  cardActions: { flexDirection: 'row', gap: 6, marginTop: 6, flexWrap: 'wrap' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 4, marginTop: 4 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
  metaText: { color: C.subtle, fontSize: 12, flexShrink: 1 },
  contactStrip: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 14, rowGap: 4, paddingTop: 10, borderTopWidth: 1, borderTopColor: C.hairline },
  contactStripText: { flex: 1, color: C.subtle, fontSize: 12, lineHeight: 17 },
  presenceDot: { position: 'absolute', right: -3, bottom: -3, width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: CHAT_BG },
  rowTitle: { color: TEXT_PRIMARY, fontSize: 14.5, fontWeight: '700' },
  rowSub: { color: TEXT_MUTED, fontSize: 12.5 },
  rowMeta: { color: C.subtle, fontSize: 12, marginTop: 2 },
  bodyText: { color: 'rgba(255,255,255,0.72)', fontSize: 13, lineHeight: 19 },
  hintText: { color: C.subtle, fontSize: 12.5, lineHeight: 18 },
  timeText: { color: ACCENT_GOLD, fontSize: 12, fontWeight: '700' },
  timeSubText: { color: C.subtle, fontSize: 11, marginTop: 2 },
  alertLine: { fontSize: 12.5, fontWeight: '700' },
  kvBlock: { gap: 6, paddingVertical: 2 },
  kvRow: { flexDirection: 'row', gap: 10 },
  kvLabel: { width: 96, color: C.subtle, fontSize: 12 },
  kvValue: { flex: 1, color: TEXT_PRIMARY, fontSize: 12.5, lineHeight: 17 },
  coordBox: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, backgroundColor: 'rgba(224,112,112,0.07)', borderWidth: 1, borderColor: 'rgba(224,112,112,0.18)' },
  coordText: { color: TEXT_PRIMARY, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  contactList: { gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: C.hairline },
  contactItem: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  contactName: { color: TEXT_PRIMARY, fontSize: 13, fontWeight: '600' },
  timelineIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.09)' },
  dateBlock: { width: 46, paddingVertical: 6, borderRadius: 11, alignItems: 'center', backgroundColor: 'rgba(201,169,110,0.1)', borderWidth: 1, borderColor: 'rgba(201,169,110,0.25)' },
  dateBlockCompact: { width: 40, paddingVertical: 4, borderRadius: 9 },
  dateMonth: { color: ACCENT_GOLD, fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  dateMonthCompact: { fontSize: 9 },
  dateDay: { color: TEXT_PRIMARY, fontSize: 20, fontWeight: '800', lineHeight: 24 },
  dateDayCompact: { fontSize: 17, lineHeight: 20 },
  hikeCard: { padding: 8, gap: 6 },
  hikePeriodTabs: { flexDirection: 'row', gap: 8, marginHorizontal: 14, borderBottomWidth: 1, borderBottomColor: C.hairline },
  hikePeriodTab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, paddingTop: 6 },
  hikePeriodLabel: { color: C.subtle, fontSize: 12, fontWeight: '600' },
  hikePeriodLabelActive: { color: TEXT_PRIMARY },
  hikePeriodUnderline: { height: 2, width: '100%', borderRadius: 1, backgroundColor: ACCENT_GOLD },
  hikePeriodUnderlineInactive: { backgroundColor: 'transparent' },
  hikeUserRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hikeTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hikeUserTrailing: { width: 80, alignItems: 'flex-end', justifyContent: 'center' },
  userCardPressable: { gap: 6 },
  userTitleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 6, rowGap: 4 },
  userTitleName: { flexShrink: 1 },
  userBadgesInline: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', flexShrink: 1, gap: 4 },
  hikeMetaRow: { marginTop: 2 },
  hikeContactStrip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 6, borderTopWidth: 1, borderTopColor: C.hairline },
  userContactStrip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 6, borderTopWidth: 1, borderTopColor: C.hairline },
  userEmailRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  eventOrganizationRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  safetySubtitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  eventCollapsedToggle: { width: 20, alignItems: 'center', justifyContent: 'center' },
  userCardFooter: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: C.hairline },
  userActionChoices: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  hikeContactDetails: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 14, rowGap: 4 },
  hikeCardToggle: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  avatar: { alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  avatarText: { fontWeight: '800' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, height: 22, borderRadius: 11, borderWidth: 1, alignSelf: 'flex-start' },
  badgeText: { fontSize: 11, fontWeight: '700', textTransform: 'capitalize' },
  actionBtn: { minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1 },
  actionBtnText: { fontSize: 12.5, fontWeight: '700' },
  disabled: { opacity: 0.45 },
  errorBox: { margin: 14, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, backgroundColor: 'rgba(224,112,112,0.08)', borderWidth: 1, borderColor: 'rgba(224,112,112,0.3)' },
  errorText: { flex: 1, color: '#E07070', fontSize: 13, lineHeight: 18 },
  retryBtn: { paddingHorizontal: 12, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(224,112,112,0.15)' },
  retryText: { color: '#E07070', fontSize: 12.5, fontWeight: '700' },
  quoteBox: { padding: 10, borderRadius: 10, borderLeftWidth: 3, borderLeftColor: 'rgba(255,255,255,0.25)', backgroundColor: 'rgba(255,255,255,0.04)' },
  quoteText: { color: TEXT_PRIMARY, fontSize: 13, lineHeight: 19 },
  journalPhotoStrip: { gap: 8, paddingRight: 4 },
  journalPhoto: { width: 64, height: 64, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.06)' },
  attendBlock: { gap: 6, paddingTop: 10, borderTopWidth: 1, borderTopColor: C.hairline },
  attendRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  attendLabel: { color: C.subtle, fontSize: 10.5, fontWeight: '700', letterSpacing: 0.7 },
  attendValue: { color: TEXT_PRIMARY, fontSize: 16, fontWeight: '800' },
  attendSub: { color: TEXT_MUTED, fontSize: 12.5, fontWeight: '600' },
  meter: { height: 6, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 3, overflow: 'hidden' },
  meterFill: { height: '100%', borderRadius: 3 },
  waitlistText: { color: ACCENT_GOLD, fontSize: 12, fontWeight: '600' },
  loadMoreBtn: { marginTop: 4, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(201,169,110,0.1)', borderWidth: 1, borderColor: 'rgba(201,169,110,0.25)' },
  loadMoreText: { color: ACCENT_GOLD, fontSize: 13, fontWeight: '700' },

  // Moderation segmented control
  segmentRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 10 },
  segment: { flex: 1, flexDirection: 'row', padding: 3, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  segmentItem: { flex: 1, height: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 9 },
  segmentItemActive: { backgroundColor: 'rgba(201,169,110,0.16)' },
  segmentText: { color: C.subtle, fontSize: 12.5, fontWeight: '600' },
  segmentTextActive: { color: ACCENT_GOLD },
  filterBtn: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  filterBtnActive: { backgroundColor: 'rgba(201,169,110,0.12)', borderColor: 'rgba(201,169,110,0.35)' },
  filterDot: { position: 'absolute', top: 8, right: 8, width: 7, height: 7, borderRadius: 4, backgroundColor: ACCENT_GOLD },

  // Journal filter modal
  journalFilterModalCard: { maxWidth: 360, maxHeight: '80%' },
  journalFilterModalHeader: { paddingHorizontal: 16, paddingVertical: 12 },
  journalFilterModalBody: { padding: 16, gap: 10 },
  journalFilterLabel: { color: C.subtle, fontSize: 10.5, fontWeight: '700', letterSpacing: 0.7 },
  journalFilterChoiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  journalFilterChip: { height: 30, paddingHorizontal: 11 },
  journalFilterSectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  journalFilterYearRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  journalFilterYearButton: { width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.09)' },
  journalFilterYearText: { minWidth: 100, color: TEXT_PRIMARY, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  journalFilterDisabled: { opacity: 0.35 },

  // Empty
  emptyState: { flex: 1, minHeight: 180, alignItems: 'center', justifyContent: 'center', padding: 32, backgroundColor: CHAT_BG },
  emptyIconWrap: { width: 60, height: 60, borderRadius: 30, backgroundColor: 'rgba(201,169,110,0.08)', alignItems: 'center', justifyContent: 'center', marginBottom: 14, borderWidth: 1, borderColor: 'rgba(201,169,110,0.2)' },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: TEXT_PRIMARY, marginBottom: 6, letterSpacing: -0.2 },
  emptySubtitle: { fontSize: 13, color: TEXT_MUTED, textAlign: 'center', lineHeight: 19, maxWidth: 300 },
  emptyStateText: { fontSize: 13, color: TEXT_MUTED, textAlign: 'center' },

  // Modals (shared)
  modalCard: { width: '100%', maxWidth: 460, flexShrink: 1, backgroundColor: CHAT_BG, borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,255,255,0.09)' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: CHAT_BORDER },
  modalTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  modalIconWrap: { width: 30, height: 30, borderRadius: 9, backgroundColor: 'rgba(201,169,110,0.1)', borderWidth: 1, borderColor: 'rgba(201,169,110,0.22)', justifyContent: 'center', alignItems: 'center' },
  modalTitle: { fontSize: 15.5, fontWeight: '700', color: TEXT_PRIMARY, flexShrink: 1 },
  modalClose: { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.06)', justifyContent: 'center', alignItems: 'center' },
  modalBodyScroll: { flexShrink: 1 }, modalBody: { paddingHorizontal: 16, paddingVertical: 14, gap: 12 },
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.07)' },
  modalDesc: { fontSize: 13.5, color: TEXT_MUTED, lineHeight: 20 },
  sosModalContent: { gap: 10 },
  sosModalSection: { padding: 12, gap: 10, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', backgroundColor: C.surface },
  sosProfileHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sosAvatar: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(201,169,110,0.1)', borderWidth: 1, borderColor: 'rgba(201,169,110,0.2)' },
  sosPersonName: { color: TEXT_PRIMARY, fontSize: 15, fontWeight: '700' },
  sosPhoneNumber: { color: TEXT_MUTED, fontSize: 12.5, marginTop: 2 },
  sosContactRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sosContactValue: { flex: 1, color: TEXT_MUTED, fontSize: 12.5 },
  sosSectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sosSectionTitle: { color: C.subtle, fontSize: 10.5, fontWeight: '800', letterSpacing: 0.7 },
  sosReportedAt: { color: TEXT_PRIMARY, fontSize: 12.5, marginTop: 3 },
  sosCoordinateBox: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 11, borderRadius: 10, backgroundColor: 'rgba(224,112,112,0.07)', borderWidth: 1, borderColor: 'rgba(224,112,112,0.18)' },
  sosCoordinateValue: { color: TEXT_PRIMARY, fontSize: 14.5, fontWeight: '700', fontVariant: ['tabular-nums'] },
  sosMetrics: { flexDirection: 'row', gap: 8 },
  sosMetricCard: { flex: 1, padding: 10, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.04)' },
  sosMetricLabel: { color: C.subtle, fontSize: 10, fontWeight: '700', letterSpacing: 0.6 },
  sosMetricValue: { color: TEXT_PRIMARY, fontSize: 13.5, fontWeight: '700', marginTop: 3 },
  sosEmptyText: { color: TEXT_MUTED, fontSize: 12.5, lineHeight: 18 },
  sosContactItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 9, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.06)' },
  sosContactAvatar: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.05)' },
  sosContactName: { color: TEXT_PRIMARY, fontSize: 13, fontWeight: '600' },
  sosContactSub: { color: TEXT_MUTED, fontSize: 12, marginTop: 1 },
  sosCallButton: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, backgroundColor: ACCENT_GOLD },
  sosCallButtonDisabled: { opacity: 0.45 },
  sosCallButtonText: { color: '#101923', fontSize: 11, fontWeight: '700' },
  mgrRoleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingLeft: 12, paddingRight: 4, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.09)', backgroundColor: C.surface },
  mgrRoleRowOn: { borderColor: 'rgba(111,175,138,0.4)', backgroundColor: 'rgba(111,175,138,0.08)' },
  mgrRoleTitle: { color: TEXT_PRIMARY, fontSize: 13.5, fontWeight: '700' }, mgrRoleSub: { color: TEXT_MUTED, fontSize: 12, lineHeight: 16, marginTop: 1 },
  mgrSectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  mgrSectionLabel: { color: C.subtle, fontSize: 11, fontWeight: '800', letterSpacing: 0.7 }, mgrLink: { color: ACCENT_GOLD, fontSize: 12.5, fontWeight: '700' },
  mgrList: { maxHeight: 200, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.09)', backgroundColor: 'rgba(255,255,255,0.02)' },
  mgrOption: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.09)' },
  mgrOptionOn: { backgroundColor: 'rgba(201,169,110,0.07)' }, mgrOptionText: { flex: 1, color: TEXT_MUTED, fontSize: 13.5, fontWeight: '500' },
  mgrCheck: { width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.28)', justifyContent: 'center', alignItems: 'center' },
  mgrCheckOn: { backgroundColor: ACCENT_GOLD, borderColor: ACCENT_GOLD },
  mgrWarn: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 10, backgroundColor: 'rgba(224,112,112,0.08)', borderWidth: 1, borderColor: 'rgba(224,112,112,0.25)' },
  mgrWarnText: { flex: 1, color: '#E07070', fontSize: 12.5, lineHeight: 17, fontWeight: '600' },
  modalActionBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingVertical: 8, paddingHorizontal: 16, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', backgroundColor: 'rgba(255,255,255,0.05)' },
  modalActionPrimary: { backgroundColor: ACCENT_GOLD, borderColor: ACCENT_GOLD },
  modalActionDanger: { backgroundColor: '#E07070', borderColor: '#E07070' },
  modalActionText: { color: TEXT_MUTED, fontSize: 13.5, fontWeight: '600' },
  inputWrapper: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, height: 46, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.09)' },
  inputField: { flex: 1, color: TEXT_PRIMARY, fontSize: 15, paddingVertical: 0 },
  userPill: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', padding: 12 },
  userPillAvatar: { width: 38, height: 38, borderRadius: 12, backgroundColor: 'rgba(201,169,110,0.12)', borderWidth: 1, borderColor: 'rgba(201,169,110,0.2)', justifyContent: 'center', alignItems: 'center' },
  userPillAvatarText: { color: ACCENT_GOLD, fontSize: 15, fontWeight: '700' },
  userPillName: { color: TEXT_PRIMARY, fontSize: 14, fontWeight: '600' },
  userPillEmail: { color: TEXT_MUTED, fontSize: 12, marginTop: 1 },
  attendeeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.06)' },
  miniBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1 },
  miniBadgeText: { fontSize: 11, fontWeight: '700', textTransform: 'capitalize' },
  attendeeGuests: { color: ACCENT_GOLD, fontSize: 13, fontWeight: '700' },
});