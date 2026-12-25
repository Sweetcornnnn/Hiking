// components/chat/CreateGroupModal.tsx
//
// Two columns for landscape: the group's name and a live avatar on the left,
// the people picker on the right, and one footer with the next step and the
// buttons. Group creation logic is unchanged; `onCreated` is new (optional).
import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Platform,
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AdminModal from '../../admin/AdminModal';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';
import UserSearch from './UserSearch';
import SelectedMembers from './SelectedMembers';
import { supabase } from '../../lib/supabase';
import { useAuthStore } from '../../store/authStore';
import { useRouter } from 'expo-router';

const NAME_MAX = 50;

export default function CreateGroupModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  /** Called with the new group's id. When given, the app stays on this screen instead of navigating. */
  onCreated?: (groupId: string) => void;
}) {
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const [name, setName] = useState('');
  const [members, setMembers] = useState<any[]>([]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // UI-only: highlights the name field while it is focused
  const [nameFocused, setNameFocused] = useState(false);
  const user = useAuthStore((state) => state.user);
  const router = useRouter();
  const { height: windowHeight } = useWindowDimensions();

  const addMember = (member: any) => {
    // Never add yourself — you're automatically the admin of the group.
    if (!user || member.id === user.id) return;
    if (!members.find((existingMember) => existingMember.id === member.id)) {
      setMembers((currentMembers) => [...currentMembers, member]);
    }
  };

  const removeMember = (id: string) =>
    setMembers((currentMembers) => currentMembers.filter((m) => m.id !== id));

  const createGroup = async () => {
    if (creating) return;

    if (!user) {
      setError('You must be signed in.');
      return;
    }
    if (!name.trim()) {
      setError('Please enter a group name.');
      return;
    }
    if (members.length === 0) {
      setError('Add at least one member.');
      return;
    }

    setCreating(true);
    setError(null);

    // ── 1. Insert the group ──
    let group: { id: number | string } | null = null;
    try {
      const { data, error: groupError } = await supabase
        .from('groups')
        .insert({ name: name.trim(), creator_id: user.id })
        .select()
        .single();

      if (groupError) {
        console.error('[CreateGroup] groups insert failed:', groupError);
        setError(`groups insert: ${groupError.message}`);
        setCreating(false);
        return;
      }
      group = data;
    } catch (e: any) {
      console.error('[CreateGroup] groups insert threw:', e);
      setError(`groups insert: ${e?.message || 'unknown error'}`);
      setCreating(false);
      return;
    }

    if (!group) {
      setError('groups insert: no row returned');
      setCreating(false);
      return;
    }

    // ── 2a. Insert myself as admin first ──
    try {
      const { error: selfError } = await supabase
        .from('group_members')
        .insert({ group_id: group.id, user_id: user.id, role: 'admin' });

      if (selfError) {
        console.error('[CreateGroup] self membership insert failed:', selfError);
        setError(`group_members (self): ${selfError.message}`);
        setCreating(false);
        return;
      }
    } catch (e: any) {
      console.error('[CreateGroup] self membership threw:', e);
      setError(`group_members (self): ${e?.message || 'unknown error'}`);
      setCreating(false);
      return;
    }

    // ── 2b. Insert invited members (excluding myself) ──
    const invitees = members.filter((m) => m.id !== user.id);

    if (invitees.length > 0) {
      try {
        const memberRows = invitees.map((member) => ({
          group_id: group.id,
          user_id: member.id,
          role: 'member',
        }));

        const { error: memberError } = await supabase
          .from('group_members')
          .insert(memberRows);

        if (memberError) {
          console.error('[CreateGroup] invited members insert failed:', memberError);
          setError(`group_members (invitees): ${memberError.message}`);
          setCreating(false);
          return;
        }
      } catch (e: any) {
        console.error('[CreateGroup] invited members threw:', e);
        setError(`group_members (invitees): ${e?.message || 'unknown error'}`);
        setCreating(false);
        return;
      }
    }

    // ── 3. Seed read receipts ──
    try {
      const receiptRows = [
        {
          group_id: group.id,
          user_id: user.id,
          last_read_at: new Date().toISOString(),
        },
        ...invitees.map((member) => ({
          group_id: group.id,
          user_id: member.id,
          last_read_at: '1970-01-01T00:00:00Z',
        })),
      ];

      const { error: receiptError } = await supabase
        .from('group_read_receipts')
        .upsert(receiptRows, { onConflict: 'group_id,user_id' });

      if (receiptError) {
        console.error('[CreateGroup] receipts upsert failed:', receiptError);
        setError(`receipts upsert: ${receiptError.message}`);
        setCreating(false);
        return;
      }
    } catch (e: any) {
      console.error('[CreateGroup] receipts upsert threw:', e);
      setError(`receipts upsert: ${e?.message || 'unknown error'}`);
      setCreating(false);
      return;
    }

    // ── Done ──
    setCreating(false);
    onClose();
    if (onCreated) {
      onCreated(String(group.id));
    } else {
      router.push({
        pathname: '/chat/GroupChat',
        params: { groupId: String(group.id) },
      } as any);
    }
  };

  const canCreate =
    name.trim().length > 0 && members.length > 0 && !creating && !!user;

  // ───────── UI ─────────
  const initials = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase();

  const memberCountLabel =
    members.length === 0 ? null : `${members.length} added`;

  // Says exactly what is still missing before the group can be created.
  const nextStepHint = creating
    ? null
    : !name.trim()
      ? 'Give your group a name to continue'
      : members.length === 0
        ? 'Add at least one person to continue'
        : null;

  // Fixed height so the card doesn't jump as people are added.
  const cardHeight = Math.min(340, windowHeight * 0.86);

  const peopleColumn = (
    <View style={styles.peopleContent}>
      <UserSearch onSelect={addMember} />
      {members.length > 0 ? (
        <View style={styles.selectedWrap}>
          <SelectedMembers members={members} onRemove={removeMember} />
        </View>
      ) : (
        <Text style={styles.peopleEmpty}>People you add will show up here.</Text>
      )}
    </View>
  );

  return (
    <AdminModal visible onClose={onClose} locked={creating}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.kav}
      >
        <View style={[styles.card, { height: cardHeight }]}>
          <View style={styles.header}>
            <View style={styles.headerIcon}>
              <Ionicons name="people" size={16} color={colors.accent} />
            </View>
            <View style={styles.headerText}>
              <Text style={styles.title}>New group</Text>
              <Text style={styles.subtitle}>You'll be the admin.</Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              disabled={creating}
              style={styles.closeBtn}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <Ionicons name="close" size={16} color={colors.text} />
            </TouchableOpacity>
          </View>

          <View style={styles.body}>
            {/* Left: the group itself */}
            <View style={styles.leftCol}>
              <View style={[styles.avatar, initials ? styles.avatarActive : null]}>
                {initials ? (
                  <Text style={styles.avatarText}>{initials}</Text>
                ) : (
                  <Ionicons name="people" size={26} color={colors.textMuted} />
                )}
              </View>

              <View style={styles.labelRow}>
                <Text style={styles.label}>Group name</Text>
                <Text style={[styles.counter, name.length >= NAME_MAX - 5 && styles.counterWarn]}>
                  {name.length}/{NAME_MAX}
                </Text>
              </View>
              <View style={[styles.inputRow, nameFocused && styles.inputRowFocused]}>
                <TextInput
                  placeholder="e.g. Pulag weekend crew"
                  placeholderTextColor={colors.textFaint}
                  value={name}
                  onChangeText={setName}
                  onFocus={() => setNameFocused(true)}
                  onBlur={() => setNameFocused(false)}
                  maxLength={NAME_MAX}
                  style={styles.input}
                  returnKeyType="done"
                  accessibilityLabel="Group name"
                />
                {name.length > 0 ? (
                  <TouchableOpacity
                    onPress={() => setName('')}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel="Clear group name"
                  >
                    <Ionicons name="close-circle" size={18} color={colors.textFaint} />
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>

            {/* Right: the people */}
            <View style={styles.rightCol}>
              <View style={styles.labelRow}>
                <Text style={styles.label}>Add people</Text>
                {memberCountLabel ? (
                  <View style={styles.countPill}>
                    <Text style={styles.countPillText}>{memberCountLabel}</Text>
                  </View>
                ) : null}
              </View>
              {/* FlatList (not ScrollView) so the list inside UserSearch doesn't nest in a plain ScrollView */}
              <FlatList
                data={[]}
                keyExtractor={() => 'x'}
                renderItem={null as any}
                ListHeaderComponent={peopleColumn}
                style={styles.peopleScroll}
                nestedScrollEnabled
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              />
            </View>
          </View>

          <View style={styles.footer}>
            {error ? (
              <View style={styles.footerMsg} accessibilityRole="alert" accessibilityLiveRegion="polite">
                <Ionicons name="alert-circle" size={15} color={colors.danger} />
                <Text style={[styles.footerMsgText, { color: colors.danger }]} numberOfLines={2}>
                  {error}
                </Text>
                <TouchableOpacity
                  onPress={() => setError(null)}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Dismiss error"
                >
                  <Ionicons name="close" size={15} color={colors.danger} />
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.footerMsg}>
                {nextStepHint ? (
                  <>
                    <Ionicons name="information-circle-outline" size={15} color={colors.textMuted} />
                    <Text style={styles.footerMsgText} numberOfLines={1}>
                      {nextStepHint}
                    </Text>
                  </>
                ) : null}
              </View>
            )}

            <TouchableOpacity
              onPress={onClose}
              disabled={creating}
              style={styles.cancelBtn}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Cancel"
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={createGroup}
              disabled={!canCreate}
              style={[styles.createBtn, !canCreate && styles.createDisabled]}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Create group"
              accessibilityState={{ disabled: !canCreate, busy: creating }}
            >
              {creating ? (
                <>
                  <ActivityIndicator size="small" color={colors.background} />
                  <Text style={styles.createText}>Creating…</Text>
                </>
              ) : (
                <>
                  <Ionicons name="checkmark" size={16} color={colors.background} />
                  <Text style={styles.createText}>Create group</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </AdminModal>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
  kav: { width: '100%', alignItems: 'center' },
  card: {
    width: '100%',
    maxWidth: 720,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderTopColor: colors.accentBorder,
    overflow: 'hidden',
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 52,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentSubtle,
    borderWidth: 1,
    borderColor: colors.accentBorder,
  },
  headerText: { flex: 1, minWidth: 0 },
  title: { color: colors.text, fontSize: 14, fontWeight: '700' },
  subtitle: { color: colors.textMuted, fontSize: 11, marginTop: 1 },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },

  body: { flex: 1, flexDirection: 'row' },
  leftCol: {
    width: '40%',
    padding: 14,
    borderRightWidth: 1,
    borderRightColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
  },
  rightCol: { flex: 1, minWidth: 0, paddingTop: 14, paddingHorizontal: 14 },

  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  avatarActive: {
    backgroundColor: colors.accentSubtle,
    borderColor: colors.accentBorder,
  },
  avatarText: { color: colors.accent, fontSize: 20, fontWeight: '800' },

  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  label: { color: colors.textMuted, fontSize: 12, fontWeight: '700' },
  counter: { color: colors.textMuted, fontSize: 11, fontVariant: ['tabular-nums'] },
  counterWarn: { color: colors.accent },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  inputRowFocused: { borderColor: colors.accentBorder },
  input: { flex: 1, color: colors.text, fontSize: 13.5, paddingVertical: 6 },

  countPill: {
    paddingHorizontal: 9,
    paddingVertical: 2,
    borderRadius: 10,
    backgroundColor: colors.accentSubtle,
    borderWidth: 1,
    borderColor: colors.accentBorder,
  },
  countPillText: { color: colors.accent, fontSize: 11, fontWeight: '700' },

  peopleScroll: { flex: 1 },
  peopleContent: { paddingBottom: 12 },
  selectedWrap: { marginTop: 12 },
  peopleEmpty: { color: colors.textMuted, fontSize: 12, marginTop: 14, textAlign: 'center' },

  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  footerMsg: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  footerMsgText: { flexShrink: 1, color: colors.textMuted, fontSize: 12 },
  cancelBtn: {
    height: 38,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  cancelText: { color: colors.text, fontSize: 12.5, fontWeight: '600' },
  createBtn: {
    minWidth: 140,
    height: 38,
    paddingHorizontal: 16,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.accent,
  },
  createDisabled: { opacity: 0.4 },
  createText: { color: colors.background, fontSize: 12.5, fontWeight: '800' },
  });
}