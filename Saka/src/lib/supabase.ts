import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import 'react-native-url-polyfill/auto';

// Get credentials from environment variables
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

// Validate that environment variables exist
if (!supabaseUrl || !supabaseAnonKey) {
  console.warn(
    '⚠️ Missing Supabase environment variables. Please check your .env file.'
  );
  // Fallback to your existing credentials (but these should only be used if .env is missing)
  // Remove these fallbacks once .env is properly configured
  const fallbackUrl = 'https://yyfrpusqnnoubzyudgya.supabase.co';
  const fallbackKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inl5ZnJwdXNxbm5vdWJ6eXVkZ3lhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc5Njg1NzcsImV4cCI6MjEwMzU0NDU3N30.NVsdo5bYGrkg4wxR-YSov-7P-VQFrCvcFcQ77BcEpqk';
  
  if (supabaseUrl === 'https://yyfrpusqnnoubzyudgya.supabase.co' || supabaseAnonKey === 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inl5ZnJwdXNxbm5vdWJ6eXVkZ3lhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc5Njg1NzcsImV4cCI6MjEwMzU0NDU3N30.NVsdo5bYGrkg4wxR-YSov-7P-VQFrCvcFcQ77BcEpqk') {
    throw new Error(
      'Please add your EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY to .env file'
    );
  }
}

// Create and export the Supabase client
export const supabase = createClient(
  supabaseUrl || 'https://yyfrpusqnnoubzyudgya.supabase.co',
  supabaseAnonKey || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inl5ZnJwdXNxbm5vdWJ6eXVkZ3lhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc5Njg1NzcsImV4cCI6MjEwMzU0NDU3N30.NVsdo5bYGrkg4wxR-YSov-7P-VQFrCvcFcQ77BcEpqk',
  {
    auth: {
      storage: AsyncStorage,        // Persist session in AsyncStorage
      autoRefreshToken: true,       // Auto-refresh expired tokens
      persistSession: true,         // Keep session across app restarts
      detectSessionInUrl: false,    // Disable for React Native (no URL redirects)
    },
  }
);

export type SafetyResponseStatus = 'pending' | 'got_home' | 'not_home_yet';
export type SafetyCheckKind = 'hike' | 'event';
export type AdminAlertType = 'not_home_yet' | 'timeout';

export interface HikeSafetyCheckRow {
  id: string;
  hike_id: string;
  user_id: string;
  planned_finish_at: string;
  response_status: SafetyResponseStatus;
  responded_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface EventSafetyCheckRow {
  id: string;
  event_id: string;
  rsvp_id: string;
  user_id: string;
  planned_finish_at: string;
  response_status: SafetyResponseStatus;
  responded_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminAlertRow {
  id: string;
  check_kind: SafetyCheckKind;
  hike_safety_check_id: string | null;
  event_safety_check_id: string | null;
  alert_type: AdminAlertType;
  subject_user_id: string;
  triggered_at: string;
  created_at: string;
  dedupe_key: string;
}

export interface AdminAlertSeenRow {
  alert_id: string;
  admin_user_id: string;
  seen_at: string;
}

export type Enums = {
  safety_response_status: SafetyResponseStatus;
  safety_check_kind: SafetyCheckKind;
  admin_alert_type: AdminAlertType;
};

export type Functions = {
  respond_to_hike_check: {
    Args: { p_check_id: string; p_status: SafetyResponseStatus };
    Returns: HikeSafetyCheckRow;
  };
  request_event_rsvp: {
    Args: { p_event_id: string; p_guest_count?: number };
    Returns: { status: string };
  };
  update_event_rsvp_status: {
    Args: { p_rsvp_id: string; p_status: string };
    Returns: string;
  };
  respond_to_event_check: {
    Args: { p_check_id: string; p_status: SafetyResponseStatus };
    Returns: EventSafetyCheckRow;
  };
  process_safety_timeouts: { Args: Record<string, never>; Returns: number };
  is_admin: { Args: Record<string, never>; Returns: boolean };
};

// Type definitions for your database tables
export type Tables = {
  profiles: {
    id: string;
    email?: string | null;
    name?: string | null;
    full_name?: string | null;
    is_admin?: boolean | null;
    role?: 'hiker' | 'organization' | 'admin' | 'manager' | null;
    organization_id?: string | null;
    is_verified?: boolean | null;
    avatar_url?: string | null;
    bio?: string | null;
    experience_level?: 'beginner' | 'intermediate' | 'advanced' | 'expert' | null;
    created_at: string;
    updated_at?: string | null;
  };
    hikes: {
    id: string;
    user_id: string;
    date: string;
    end_date?: string | null;
    start_time: string;
    end_time: string;
    tagalongs: number;
    contact_number: string;
    emergency_contact: string;
    mountain_id?: string | null;
    mountain_name?: string | null;
    created_at: string;
    updated_at?: string | null;
  };
  // Add more tables as needed
  mountains: {
    id: string;
    name: string;
    location: string;
    description: string;
    difficulty: string;
    elevation: number;
    trail_length_km: number;
    estimated_duration: string;
    entrance_fee: number;
    permit_required: boolean;
    operating_hours: string;
    latitude: number;
    longitude: number;
    created_at: string;
  };
  species: {
    id: string;
    name: string;
    scientific_name: string;
    type: string;
    description: string;
    habitat: string;
    conservation_status: string;
    image_url: string;
    created_at: string;
  };
  mountain_species: {
    id: string;
    mountain_id: string;
    species_id: string;
    created_at: string;
  };
  hiking_journals: {
    id: string;
    user_id: string;
    mountain_id: string;
    hike_id: string;
    title: string;
    content: string;
    images: string[];
    rating: number;
    is_public: boolean;
    created_at: string;
    updated_at: string;
  };
  journal_entry_likes: {
    journal_entry_id: string;
    user_id: string;
    created_at: string;
  };
  chat_messages: {
    id: string;
    user_id: string;
    mountain_id: string;
    content: string;
    created_at: string;
  };
  organizations: {
    id: string;
    name: string;
    slug?: string | null;
    description?: string | null;
    logo_url?: string | null;
    website?: string | null;
    contact_email?: string | null;
    contact_phone?: string | null;
    is_verified?: boolean | null;
    is_accredited?: boolean | null;
    created_at: string;
    updated_at: string;
  };
  organization_members: {
    id: string;
    organization_id: string;
    user_id: string;
    role: string;
    status: string;
    joined_at: string;
  };
    hiking_events: {
    id: string;
    organization_id: string;
    mountain_id: string;
    title: string;
    description?: string | null;
    event_date: string;
    end_date?: string | null;
    start_time: string;
    end_time?: string | null;
    meeting_point: string;
    difficulty: string;
    duration_hours?: number | null;
    capacity?: number | null;
    is_public: boolean;
    allow_walkins: boolean;
    status: 'draft' | 'published' | 'full' | 'cancelled' | 'completed';
    safety_notes?: string | null;
    required_gear?: string | null;
    created_by: string;
    created_at: string;
    updated_at: string;
  };
  event_rsvps: {
    id: string;
    event_id: string;
    user_id: string;
    status: string;
    guest_count?: number | null;
    checked_in?: boolean | null;
    created_at: string;
    confirmed_by?: string | null;
    confirmed_at?: string | null;
  };
  emergency_contact_lists: {
    user_id: string;
    contacts: {
      id: string;
      name: string;
      relationship: string;
      phone: string;
    }[];
    updated_at: string;
  };
  hike_safety_checks: HikeSafetyCheckRow;
  event_safety_checks: EventSafetyCheckRow;
  admin_alerts: AdminAlertRow;
  admin_alert_seen: AdminAlertSeenRow;
  user_tutorial_completions: {
    user_id: string;
    tutorial_id: 'home' | 'calendar' | 'hikes' | 'viewpoint' | 'profile' | 'wildtrack';
    completed_at: string;
  };
};

type SupabaseTable<Row> = {
  Row: Row;
  Insert: Partial<Row>;
  Update: Partial<Row>;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      [TableName in keyof Tables]: SupabaseTable<Tables[TableName]>;
    };
    Views: Record<string, never>;
    Enums: Enums;
    Functions: Functions;
    CompositeTypes: Record<string, never>;
  };
};