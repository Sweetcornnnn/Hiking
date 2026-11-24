// src/store/authStore.ts
import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import { supabase } from '../lib/supabase';
import { Session, User } from '@supabase/supabase-js';
import {
  cacheProfileLocally,
  getCachedProfile,
  getProfileUpdateStatus,
  queueProfileUpdate,
  retryProfileUpdateQueue,
} from '../services/offlineProfileService';
import { uploadProfileAvatar } from '../services/profileAvatarService';
import { unregisterEventRsvpPushToken } from '../services/eventRsvpNotifications';

interface Profile {
  id: string;
  email: string;
  full_name: string;
  contact_number: string | null;
  is_admin: boolean;
  role: 'hiker' | 'organization' | 'admin' | 'manager' | null;
  organization_id: string | null;
  is_verified: boolean;
  avatar_url: string | null;
  bio?: string | null;
  created_at: string;
  updated_at: string;
  sync_status?: 'pending' | 'failed';
  sync_conflict?: boolean;
}

type AppUser = User & { name?: string | null };

interface AuthState {
  user: AppUser | null;
  session: Session | null;
  profile: Profile | null;
  authToken: string | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  error: string | null;

  // Actions
  signIn: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  signUp: (email: string, password: string, fullName: string, contactNumber?: string) => Promise<{ success: boolean; error?: string; emailVerificationRequired?: boolean }>;
  signOut: () => Promise<void>;
  loadSession: () => Promise<void>;
  loadProfile: () => Promise<void>;
  updateProfile: (data: Partial<Profile>) => Promise<{ success: boolean; error?: string; pendingSync?: boolean }>;
  retryProfileSync: () => Promise<void>;
  refreshProfileSyncStatus: () => Promise<void>;
  resetPassword: (email: string) => Promise<{ success: boolean; error?: string }>;
  clearError: () => void;
  resetLoading: () => void;
}

const getDisplayName = (user: User | null, profile: Profile | null = null): string => {
  const metadataName = (user?.user_metadata as { full_name?: string; name?: string } | undefined)?.full_name
    ?? (user?.user_metadata as { full_name?: string; name?: string } | undefined)?.name
    ?? profile?.full_name
    ?? user?.email?.split('@')[0]
    ?? 'Hiker';

  return metadataName || 'Hiker';
};

const normalizeUser = (user: User | null, profile: Profile | null = null): AppUser | null => {
  if (!user) return null;
  return {
    ...user,
    name: getDisplayName(user, profile),
  };
};

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  session: null,
  profile: null,
  authToken: null,
  isLoading: false,
  isAuthenticated: false,
  error: null,

  // ─── SIGN IN ──────────────────────────────────────────────────
  signIn: async (email, password) => {
    try {
      set({ isLoading: true, error: null });

      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) throw error;

      if (data.session?.access_token) {
        await SecureStore.setItemAsync('authToken', data.session.access_token);
      }

      set({
        user: data.user,
        session: data.session,
        authToken: data.session?.access_token ?? null,
        isAuthenticated: !!data.session,
        isLoading: false,
      });

      await get().loadProfile();

      return { success: true };
    } catch (error: any) {
      set({ error: error.message, isLoading: false });
      return { success: false, error: error.message };
    }
  },

  // ─── SIGN UP (FIXED FOR SUPABASE) ──────────────────────────
  signUp: async (email, password, fullName, contactNumber) => {
    try {
      set({ isLoading: true, error: null });

      // Step 1: Create user in Supabase Auth
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: 'saka://auth/callback?flow=signup',
          data: {
            full_name: fullName,
            contact_number: contactNumber || null,
            role: 'hiker',
          },
        },
      });

      if (error) {
        console.error('[Auth] Signup error:', error);
        throw error;
      }

      if (!data.user) {
        throw new Error('User creation failed');
      }

      if (data.session?.access_token) {
        await SecureStore.setItemAsync('authToken', data.session.access_token);
      }

      set({
        user: normalizeUser(data.user),
        session: data.session,
        authToken: data.session?.access_token ?? null,
        isAuthenticated: !!data.session,
        isLoading: false,
      });

      return { success: true, emailVerificationRequired: !data.session };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Account creation failed unexpectedly.';
      console.error('[Auth] Signup failed:', message);
      set({ error: message, isLoading: false });
      return { success: false, error: message };
    }
  },

  // ─── SIGN OUT ──────────────────────────────────────────────────
  signOut: async () => {
    try {
      set({ isLoading: true });
      const currentUserId = get().user?.id;
      if (currentUserId) {
        try {
          await unregisterEventRsvpPushToken(currentUserId);
        } catch (error) {
          console.warn('[Auth] Could not unregister event RSVP notifications:', error);
        }
      }
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      await SecureStore.deleteItemAsync('authToken');
      set({
        user: null,
        session: null,
        profile: null,
        authToken: null,
        isAuthenticated: false,
        isLoading: false,
        error: null,
      });
    } catch (error: any) {
      set({ error: error.message, isLoading: false });
    }
  },

  // ─── LOAD SESSION ──────────────────────────────────────────────
  loadSession: async () => {
    try {
      set({ isLoading: true });

      const { data: { session } } = await supabase.auth.getSession();

      if (session?.user) {
        const cachedProfile = await getCachedProfile<Profile>(session.user.id);
        const queuedUpdate = await getProfileUpdateStatus(session.user.id);
        await SecureStore.setItemAsync('authToken', session.access_token);
        set({
          session,
          user: normalizeUser(session.user, cachedProfile || null),
          profile: cachedProfile ? { ...cachedProfile, sync_status: queuedUpdate?.status } : null,
          authToken: session.access_token,
          isAuthenticated: true,
          isLoading: false,
        });

        void (async () => {
          const { data: profile, error } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', session.user.id)
            .single();
          if (error) throw error;
          if (!profile) return;

          const currentQueuedUpdate = await getProfileUpdateStatus(session.user.id);
          const currentCachedProfile = await getCachedProfile<Profile>(session.user.id);
          const profileWithSyncStatus = {
            ...profile,
            sync_status: currentQueuedUpdate?.status,
            sync_conflict: currentCachedProfile?.sync_conflict || false,
          };
          await cacheProfileLocally(session.user.id, profileWithSyncStatus);
          set({
            user: normalizeUser(session.user, profileWithSyncStatus),
            profile: profileWithSyncStatus,
          });
        })().catch((error) => {
          console.warn('[Auth] Profile refresh failed; retaining device copy:', error);
        });
      } else {
        await SecureStore.deleteItemAsync('authToken');
        set({
          session: null,
          user: null,
          profile: null,
          authToken: null,
          isAuthenticated: false,
          isLoading: false,
        });
      }

      supabase.auth.onAuthStateChange((_event, session) => {
        if (session?.user) {
          supabase
            .from('profiles')
            .select('*')
            .eq('id', session.user.id)
            .single()
            .then(({ data: profile }) => {
              set({
                session,
                user: normalizeUser(session.user, profile || null),
                profile: profile || null,
                authToken: session.access_token,
                isAuthenticated: true,
              });
            });
        } else {
          set({
            session: null,
            user: null,
            profile: null,
            authToken: null,
            isAuthenticated: false,
          });
        }
      });
    } catch (error) {
      console.error('[Auth] loadSession error:', error);
      set({ isLoading: false });
    }
  },

  // ─── LOAD PROFILE ──────────────────────────────────────────────
  loadProfile: async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const user = session?.user ?? null;
      if (!user) return;

      const cachedProfile = await getCachedProfile<Profile>(user.id);
      if (cachedProfile) {
        const queuedUpdate = await getProfileUpdateStatus(user.id);
        set({
          profile: { ...cachedProfile, sync_status: queuedUpdate?.status },
          user: normalizeUser(user, cachedProfile),
        });
      }

      const { data: profile, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single();
      if (error) throw error;
      if (profile) {
        const queuedUpdate = await getProfileUpdateStatus(user.id);
        const profileWithSyncStatus = {
          ...profile,
          sync_status: queuedUpdate?.status,
          sync_conflict: cachedProfile?.sync_conflict || false,
        };
        await cacheProfileLocally(user.id, profileWithSyncStatus);
        set({
          profile: profileWithSyncStatus,
          user: normalizeUser(user, profileWithSyncStatus),
        });
      }
    } catch (error) {
      console.warn('[Auth] Profile refresh failed; retaining device copy:', error);
    }
  },

  // ─── UPDATE PROFILE ──────────────────────────────────────────────
  updateProfile: async (data) => {
    let queuedData = { ...data } as Record<string, unknown>;
    try {
      set({ isLoading: true, error: null });

      const { data: { session } } = await supabase.auth.getSession();
      const user = session?.user ?? null;
      if (!user) throw new Error('User not authenticated');

      const payload: Partial<Profile> = { ...data };
      if (typeof payload.avatar_url === 'string' && /^(file:|content:)/i.test(payload.avatar_url)) {
        payload.avatar_url = await uploadProfileAvatar(user.id, payload.avatar_url);
      }
      queuedData = { ...payload } as Record<string, unknown>;

      const { error } = await supabase
        .from('profiles')
        .update({
          ...payload,
          updated_at: new Date().toISOString(),
        })
        .eq('id', user.id);

      if (error) throw error;

      await get().loadProfile();

      set({ isLoading: false });
      return { success: true };
    } catch (error: any) {
      const user = get().user;
      if (user && isNetworkFailure(error)) {
        try {
          await queueProfileUpdate(user.id, queuedData, get().profile?.updated_at ?? null);
          const currentProfile = get().profile;
          const localProfile = {
            ...currentProfile,
            ...data,
            id: user.id,
            sync_status: 'pending' as const,
          } as Profile;
          await cacheProfileLocally(user.id, localProfile);
          set({
            profile: localProfile,
            user: normalizeUser(user, localProfile),
            isLoading: false,
            error: null,
          });
          return { success: true, pendingSync: true };
        } catch (queueError) {
          const message = queueError instanceof Error ? queueError.message : 'Unable to save profile changes on this device.';
          set({ error: message, isLoading: false });
          return { success: false, error: message };
        }
      }
      set({ error: error.message, isLoading: false });
      return { success: false, error: error.message };
    }
  },

  retryProfileSync: async () => {
    try {
      await retryProfileUpdateQueue();
    } catch (error) {
      console.error('[Auth] Profile retry failed:', error);
    }
    await get().loadProfile();
  },

  refreshProfileSyncStatus: async () => {
    const userId = get().user?.id;
    const currentProfile = get().profile;
    if (!userId || !currentProfile) return;
    const queuedUpdate = await getProfileUpdateStatus(userId);
    const cachedProfile = await getCachedProfile<Profile>(userId);
    const updatedProfile = {
      ...currentProfile,
      ...(cachedProfile ?? {}),
      sync_status: queuedUpdate?.status,
      sync_conflict: cachedProfile?.sync_conflict ?? currentProfile.sync_conflict,
    };
    set({
      profile: updatedProfile,
      user: normalizeUser(get().user, updatedProfile),
    });
  },

  // ─── RESET PASSWORD ──────────────────────────────────────────────
  resetPassword: async (email) => {
    try {
      set({ isLoading: true, error: null });

      if (!process.env.EXPO_PUBLIC_SUPABASE_URL || !process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY) {
        throw new Error('Supabase is not configured in this app. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY to your environment.');
      }

      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: 'saka://auth/callback',
      });

      if (error) {
        const message = error.message || 'Password reset request failed.';

        if (/redirect.*(not allowed|allowlist)|redirect url.*(invalid|not permitted)/i.test(message)) {
          throw new Error('Supabase rejected the password-reset redirect URL. Add saka://auth/callback to the allowed redirect URLs in Supabase Auth settings.');
        }

        throw new Error(message);
      }

      set({ isLoading: false });
      return { success: true };
    } catch (error: any) {
      const message = error?.message || 'Password reset request failed.';
      set({ error: message, isLoading: false });
      return { success: false, error: message };
    }
  },

  // ─── CLEAR ERROR ──────────────────────────────────────────────────
  clearError: () => {
    set({ error: null });
  },

  // ─── RESET LOADING ──────────────────────────────────────────────
  resetLoading: () => {
    set({ isLoading: false, error: null });
  },
}));

function isNetworkFailure(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /network|fetch|offline|timed?\s*out|connection|internet/i.test(message);
}