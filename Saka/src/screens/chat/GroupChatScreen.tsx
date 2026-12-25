// screens/GroupChatScreen.tsx
import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  TextInput,
  Pressable,
  Animated,
  PanResponder,
  Clipboard,
} from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../lib/supabase';
import { useAuthStore } from '../../store/authStore';
import { MessageBubble } from '../../components/chat/MessageBubble';
import ChatLoadingSkeleton from '../../components/chat/ChatLoadingSkeleton';
import type { ReactionType } from '../../utils/reactionTypes';
import MessageActionSheet from '../../components/chat/MessageActionSheet';
import ChatReportModal from '../../components/chat/ChatReportModal';
import ReactionsList from '../../components/chat/ReactionsList';
import ProfileCard from '../../components/chat/ProfileCard';
import ChatPaneHeader, { ChatHeaderButton } from '../../components/chat/ChatPaneHeader';
import MessageInput from '../../components/chat/MessageInput';
import { ChatPanel, ChatDialog, MenuRow, PersonRow, ChatPanelButton } from '../../components/chat/ChatPanels';
import {
  CHAT_RADIUS_BTN,
} from '../../theme/designTokens';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';
import UserSearch from '../../components/chat/UserSearch';
import {
  ReactionRow,
  summarizeReactions,
} from '../../utils/reactions';
import {
  getQueuedTextMessages,
  queueTextMessage,
  subscribeToQueuedMessages,
} from '../../services/offlineMessageQueue';
import type { QueuedTextMessage } from '../../services/offlineMessageQueue';
import {
  cacheChatMessages,
  getCachedChatMessages,
} from '../../services/offlineChatCache';

type ProfileData = {
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  id?: string;
};

type Message = {
  id: number;
  group_id: number;
  sender_id: string;
  content: string;
  type: 'text' | 'image' | 'file' | 'system';
  media_url: string | null;
  metadata?: any;
  created_at: string;
  updated_at: string;
  is_edited: boolean;
  profiles?: any;
  reply_to_id: number | null;
  reply_to_sender: string | null;
  reply_to_content: string | null;
  reaction: ReactionType | null;
  sync_status?: 'pending' | 'failed';
};

type GroupMember = {
  id: number;
  group_id: number;
  user_id: string;
  role: 'admin' | 'moderator' | 'member';
  joined_at: string;
  profiles: any;
};

type Group = {
  id: number;
  name: string;
  description: string | null;
  creator_id: string;
  avatar_url: string | null;
};

const normalizeProfile = (profiles: any): ProfileData | null => {
  if (!profiles) return null;
  if (Array.isArray(profiles)) return profiles[0] || null;
  return profiles;
};

const formatSystemMessage = (item: Message, currentUserId: string): string => {
  if (!item.metadata) return item.content;
  const { action, actor_id, actor_name, target_id, target_name } = item.metadata;

  if (action === 'member_added') {
    if (actor_id === currentUserId) return `You added ${target_name} to the group.`;
    if (target_id === currentUserId) return `${actor_name} added you to the group.`;
    return `${actor_name} added ${target_name} to the group.`;
  }
  if (action === 'member_left') {
    if (actor_id === currentUserId) return 'You left the group.';
    return `${actor_name} left the group.`;
  }
  return item.content;
};

const isEdited = (m: { is_edited?: boolean }) => m.is_edited === true;

const isSameDay = (first: string, second: string) => {
  const firstDate = new Date(first);
  const secondDate = new Date(second);
  if (isNaN(firstDate.getTime()) || isNaN(secondDate.getTime())) return false;
  return (
    firstDate.getFullYear() === secondDate.getFullYear() &&
    firstDate.getMonth() === secondDate.getMonth() &&
    firstDate.getDate() === secondDate.getDate()
  );
};

const formatDateDivider = (timestamp: string) => {
  const messageDate = new Date(timestamp);
  if (isNaN(messageDate.getTime())) return '';

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const messageStart = new Date(
    messageDate.getFullYear(),
    messageDate.getMonth(),
    messageDate.getDate()
  );
  const dayDifference = Math.round(
    (todayStart.getTime() - messageStart.getTime()) / 86_400_000
  );

  if (dayDifference === 0) return 'Today';
  if (dayDifference === 1) return 'Yesterday';
  return messageDate.toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
    ...(messageDate.getFullYear() !== now.getFullYear()
      ? { year: 'numeric' as const }
      : {}),
  });
};

const SELECT_COLS = `
  id,
  group_id,
  sender_id,
  content,
  type,
  media_url,
  metadata,
  created_at,
  updated_at,
  is_edited,
  reply_to_id,
  reply_to_sender,
  reply_to_content,
  reaction,
  profiles:profiles (
    full_name,
    username,
    avatar_url
  )
`;

function toQueuedGroupMessage(
  entry: QueuedTextMessage,
  userId: string,
  groupId: string,
  fullName: string | null,
  username: string | null,
): Message {
  return {
    id: entry.id,
    group_id: Number(groupId),
    sender_id: userId,
    content: String(entry.payload.content ?? ''),
    type: 'text',
    media_url: null,
    created_at: entry.createdAt,
    updated_at: entry.createdAt,
    is_edited: false,
    reply_to_id: null,
    reply_to_sender: null,
    reply_to_content: null,
    reaction: null,
    profiles: { full_name: fullName, username, avatar_url: null },
    sync_status: entry.status,
  };
}

const REACTIONS_SELECT = `
  id,
  message_id,
  user_id,
  reaction,
  created_at,
  profiles:profiles (
    full_name,
    username,
    avatar_url
  )
`;

const REPLY_THRESHOLD = 56;
const REPLY_MAX = 76;

// Messages from the same sender within this window read as one run: the name
// shows on the first bubble, the avatar on the last, and the gap between is tight.
const RUN_GAP_MS = 5 * 60 * 1000;
const isSameRun = (
  a: { sender_id?: string | null; created_at: string; type?: string | null } | null | undefined,
  b: { sender_id?: string | null; created_at: string; type?: string | null } | null | undefined
): boolean =>
  !!a &&
  !!b &&
  a.type !== 'system' &&
  b.type !== 'system' &&
  !!a.sender_id &&
  a.sender_id === b.sender_id &&
  isSameDay(a.created_at, b.created_at) &&
  Math.abs(new Date(b.created_at).getTime() - new Date(a.created_at).getTime()) < RUN_GAP_MS;

function SwipeableRow({
  onReply,
  disabled,
  children,
}: {
  onReply: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const translateX = useRef(new Animated.Value(0)).current;

  const springBack = () => {
    Animated.spring(translateX, {
      toValue: 0,
      useNativeDriver: true,
      speed: 22,
      bounciness: 5,
    }).start();
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, g) =>
        !disabled &&
        Math.abs(g.dx) > 12 &&
        Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderMove: (_, g) => {
        const dx = Math.max(0, Math.min(g.dx, REPLY_MAX));
        translateX.setValue(dx);
      },
      onPanResponderRelease: (_, g) => {
        if (g.dx >= REPLY_THRESHOLD) onReply();
        springBack();
      },
      onPanResponderTerminate: () => springBack(),
    })
  ).current;

  const iconOpacity = translateX.interpolate({
    inputRange: [0, REPLY_THRESHOLD * 0.45, REPLY_THRESHOLD],
    outputRange: [0, 0.35, 1],
    extrapolate: 'clamp',
  });

  const iconScale = translateX.interpolate({
    inputRange: [0, REPLY_THRESHOLD],
    outputRange: [0.55, 1],
    extrapolate: 'clamp',
  });

  const iconBg = translateX.interpolate({
    inputRange: [0, REPLY_THRESHOLD],
    outputRange: [colors.accentSubtle, colors.accentBorder],
    extrapolate: 'clamp',
  });

  return (
    <View style={styles.swipeContainer}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.swipeIconWrap,
          { opacity: iconOpacity, backgroundColor: iconBg },
        ]}
      >
        <Animated.View style={{ transform: [{ scale: iconScale }] }}>
          <Ionicons name="arrow-undo" size={16} color={colors.accent} />
        </Animated.View>
      </Animated.View>

      <Animated.View
        style={{ width: '100%', transform: [{ translateX }] }}
        {...panResponder.panHandlers}
      >
        {children}
      </Animated.View>
    </View>
  );
}

export default function GroupChatScreen({
  embedded = false,
  overrideGroupId,
  onClose,
}: {
  embedded?: boolean;
  overrideGroupId?: string;
  onClose?: () => void;
}) {
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  const params = useLocalSearchParams();
  const groupId = overrideGroupId || (params.groupId as string);

  const [messages, setMessages] = useState<Message[]>([]);
  const [group, setGroup] = useState<Group | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inputText, setInputText] = useState('');
  const [showMembers, setShowMembers] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [showAddMembers, setShowAddMembers] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [notice, setNotice] = useState<{ title: string; message: string } | null>(null);

  const [profileUserId, setProfileUserId] = useState<string | null>(null);

  const [editingMessage, setEditingMessage] = useState<Message | null>(null);
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [actionTarget, setActionTarget] = useState<Message | null>(null);
  const [reportTarget, setReportTarget] = useState<Message | null>(null);
  const [pendingUnsend, setPendingUnsend] = useState<Message | null>(null);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);

  const [reactionsByMessage, setReactionsByMessage] = useState<
    Record<number, ReactionRow[]>
  >({});
  const [reactionsTarget, setReactionsTarget] = useState<number | null>(null);

  const listRef = useRef<FlatList>(null);
  const inputRef = useRef<TextInput>(null);
  const user = useAuthStore((state) => state.user);
  const subscriptionRef = useRef<any>(null);
  const reactionsChannelRef = useRef<any>(null);
  const mountedRef = useRef(true);
  const historyCacheIdentityRef = useRef<string | null>(null);

  const isNearBottomRef = useRef(true);
  const initialScrollIndexRef = useRef<number | null>(null);
  const initialPositionPendingRef = useRef(false);
  const initialPositionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const myDisplayName =
    user?.user_metadata?.full_name ||
    user?.user_metadata?.username ||
    user?.email?.split('@')[0] ||
    'You';

  const handleScroll = useCallback((event: any) => {
    const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent;
    const paddingToBottom = 80;
    isNearBottomRef.current =
      layoutMeasurement.height + contentOffset.y >=
      contentSize.height - paddingToBottom;
  }, []);

  const handleContentSizeChange = useCallback(() => {
    if (initialPositionPendingRef.current && messages.length > 0) {
      const index = initialScrollIndexRef.current;
      if (index !== null && index < messages.length) {
        listRef.current?.scrollToIndex({ index, animated: false, viewPosition: 0.85 });
        initialScrollIndexRef.current = null;
      } else {
        listRef.current?.scrollToEnd({ animated: false });
      }
      if (initialPositionTimerRef.current) clearTimeout(initialPositionTimerRef.current);
      initialPositionTimerRef.current = setTimeout(() => {
        initialPositionPendingRef.current = false;
        initialScrollIndexRef.current = null;
      }, 750);
    }
  }, [messages.length]);

  const handleLayout = useCallback(() => {
    if (initialPositionPendingRef.current && messages.length > 0) {
      requestAnimationFrame(() => {
        const index = initialScrollIndexRef.current;
        if (index !== null && index < messages.length) {
          listRef.current?.scrollToIndex({ index, animated: false, viewPosition: 0.85 });
          initialScrollIndexRef.current = null;
        } else {
          listRef.current?.scrollToEnd({ animated: false });
        }
      });
    }
  }, [messages.length]);

  const markGroupAsRead = useCallback(async () => {
    if (!user || !groupId) return;
    try {
      await supabase
        .from('group_read_receipts')
        .upsert(
          {
            group_id: groupId,
            user_id: user.id,
            last_read_at: new Date().toISOString(),
          },
          { onConflict: 'group_id,user_id' }
        );
    } catch {
      return;
    }
  }, [user, groupId]);

  const loadGroup = useCallback(async () => {
    if (!groupId) return;
    try {
      const { data, error } = await supabase
        .from('groups')
        .select('id, name, description, creator_id, avatar_url')
        .eq('id', groupId)
        .single();
      if (error) throw error;
      setGroup(data);
    } catch {
      setError('Failed to load group');
    }
  }, [groupId]);

  const loadMembers = useCallback(async () => {
    if (!groupId) return;
    try {
      const { data, error } = await supabase
        .from('group_members')
        .select(`
          id,
          group_id,
          user_id,
          role,
          joined_at,
          profiles:profiles (
            id,
            full_name,
            username,
            avatar_url
          )
        `)
        .eq('group_id', groupId);

      if (error) throw error;

      const normalizedMembers: GroupMember[] = (data || []).map((member: any) => ({
        ...member,
        profiles: normalizeProfile(member.profiles),
      }));

      setMembers(normalizedMembers);
    } catch {
      return;
    }
  }, [groupId]);

  const loadReactionsForMessages = useCallback(async (messageIds: number[]) => {
    if (messageIds.length === 0) {
      setReactionsByMessage({});
      return;
    }
    try {
      const { data, error } = await supabase
        .from('group_message_reactions')
        .select(REACTIONS_SELECT)
        .in('message_id', messageIds);

      if (error) throw error;

      const grouped: Record<number, ReactionRow[]> = {};
      for (const row of (data || []) as any[]) {
        const list = grouped[row.message_id] || [];
        list.push({
          ...row,
          profiles: Array.isArray(row.profiles) ? row.profiles[0] : row.profiles,
        });
        grouped[row.message_id] = list;
      }
      if (mountedRef.current) setReactionsByMessage(grouped);
    } catch (err) {
      console.warn('[reactions] load failed:', err);
    }
  }, []);

  const loadReactionsForOne = useCallback(async (messageId: number) => {
    try {
      const { data, error } = await supabase
        .from('group_message_reactions')
        .select(REACTIONS_SELECT)
        .eq('message_id', messageId);

      if (error) throw error;

      const rows: ReactionRow[] = (data || []).map((row: any) => ({
        ...row,
        profiles: Array.isArray(row.profiles) ? row.profiles[0] : row.profiles,
      }));

      if (mountedRef.current) {
        setReactionsByMessage((prev) => ({ ...prev, [messageId]: rows }));
      }
    } catch (err) {
      console.warn('[reactions] single load failed:', err);
    }
  }, []);

  const loadMessages = useCallback(
    async (refresh = false) => {
      if (!user || !groupId) return;

      let cachedMessages: Message[] | null = null;
      try {
        setError(null);
        if (!refresh) setLoading(true);
        try {
          cachedMessages = await getCachedChatMessages<Message>(user.id, 'group', groupId);
          if (cachedMessages) {
            const queued = await getQueuedTextMessages('group', user.id, groupId);
            historyCacheIdentityRef.current = `${user.id}:group:${groupId}`;
            setMessages([
              ...cachedMessages,
              ...queued.map((entry) => toQueuedGroupMessage(
                entry,
                user.id,
                groupId,
                user.user_metadata?.full_name || null,
                user.user_metadata?.username || null,
              )),
            ].sort((a, b) => a.created_at.localeCompare(b.created_at)));
            setLoading(false);
          }
        } catch (cacheError) {
          console.warn('[loadMessages] failed to read saved group history:', cacheError);
        }

        const { data: receipt } = await supabase
          .from('group_read_receipts')
          .select('last_read_at')
          .eq('group_id', groupId)
          .eq('user_id', user.id)
          .maybeSingle();

        const lastReadAt = receipt?.last_read_at
          ? new Date(receipt.last_read_at).getTime()
          : 0;

        const { data, error: queryError } = await supabase
          .from('group_messages')
          .select(SELECT_COLS)
          .eq('group_id', groupId)
          .order('created_at', { ascending: true })
          .limit(200);

        if (queryError) throw queryError;

        const normalizedMessages: Message[] = (data || []).map((msg: any) => ({
          ...msg,
          profiles: normalizeProfile(msg.profiles),
        }));
        const queued = await getQueuedTextMessages('group', user.id, groupId);
        const mergedMessages: Message[] = [
          ...normalizedMessages,
          ...queued.map((entry) => toQueuedGroupMessage(
            entry,
            user.id,
            groupId,
            user.user_metadata?.full_name || null,
            user.user_metadata?.username || null,
          )),
        ].sort((a, b) => a.created_at.localeCompare(b.created_at));

        const firstUnreadIndex = normalizedMessages.findIndex(
          (message) =>
            message.sender_id !== user.id &&
            new Date(message.created_at).getTime() > lastReadAt
        );
        initialScrollIndexRef.current = firstUnreadIndex >= 0 ? firstUnreadIndex : null;
        initialPositionPendingRef.current = true;

        historyCacheIdentityRef.current = `${user.id}:group:${groupId}`;
        setMessages(mergedMessages);

        const ids = normalizedMessages
          .filter((m) => m.type !== 'system')
          .map((m) => m.id);
        await loadReactionsForMessages(ids);

        setTimeout(() => {
          if (firstUnreadIndex >= 0) {
            listRef.current?.scrollToIndex({
              index: firstUnreadIndex,
              animated: false,
              viewPosition: 0.85,
            });
          } else {
            listRef.current?.scrollToEnd({ animated: false });
          }
        }, 300);
        await markGroupAsRead();
      } catch {
        const queued = await getQueuedTextMessages('group', user.id, groupId);
        if (cachedMessages || queued.length > 0) {
          setMessages([
            ...(cachedMessages ?? []),
            ...queued.map((entry) => toQueuedGroupMessage(
              entry,
              user.id,
              groupId,
              user.user_metadata?.full_name || null,
              user.user_metadata?.username || null,
            )),
          ].sort((a, b) => a.created_at.localeCompare(b.created_at)));
          setError(null);
        } else {
          setError('Failed to load messages');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user, groupId, markGroupAsRead, loadReactionsForMessages]
  );

  useEffect(() => {
    if (
      !user ||
      !groupId ||
      historyCacheIdentityRef.current !== `${user.id}:group:${groupId}`
    ) return;
    const savedMessages = messages.filter((message) => message.sync_status === undefined);
    void cacheChatMessages(user.id, 'group', groupId, savedMessages).catch((cacheError: unknown) => {
      console.warn('[OfflineChatCache] Failed to save group history:', cacheError);
    });
  }, [messages, user, groupId]);

  useEffect(() => subscribeToQueuedMessages(() => {
    if (mountedRef.current) void loadMessages(true);
  }), [loadMessages]);

  const sendMessage = async () => {
    if (!user || !groupId || !inputText.trim() || sending) return;

    const text = inputText.trim();
    setInputText('');
    setSending(true);

    const reply = replyingTo;
    const repliedToName = reply
      ? reply.sender_id === user.id
        ? myDisplayName
        : normalizeProfile(reply.profiles)?.full_name ||
          normalizeProfile(reply.profiles)?.username ||
          'Member'
      : null;

    const tempId = Date.now();
    const optimisticMessage: Message = {
      id: tempId,
      group_id: Number(groupId),
      sender_id: user.id,
      content: text,
      type: 'text',
      media_url: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      is_edited: false,
      reply_to_id: reply?.id ?? null,
      reply_to_sender: repliedToName,
      reply_to_content: reply?.content ?? null,
      reaction: null,
      profiles: {
        full_name: user.user_metadata?.full_name || null,
        username: user.user_metadata?.username || null,
        avatar_url: null,
      },
    };

    setMessages((prev) => [...prev, optimisticMessage]);
    setReplyingTo(null);
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);

    try {
      const { data, error } = await supabase
        .from('group_messages')
        .insert({
          group_id: Number(groupId),
          sender_id: user.id,
          content: text,
          type: 'text',
          reply_to_id: reply?.id ?? null,
          reply_to_sender: repliedToName,
          reply_to_content: reply?.content ?? null,
        })
        .select(SELECT_COLS)
        .single();

      if (error) throw error;

      const normalizedMessage: Message = {
        ...data,
        profiles: normalizeProfile(data.profiles),
      };

      setMessages((prev) =>
        prev.map((msg) => (msg.id === tempId ? normalizedMessage : msg))
      );
      await markGroupAsRead();
    } catch {
      try {
        await queueTextMessage('group', user.id, {
          group_id: Number(groupId),
          sender_id: user.id,
          content: text,
          type: 'text',
          reply_to_id: reply?.id ?? null,
          reply_to_sender: repliedToName,
          reply_to_content: reply?.content ?? null,
        }, tempId);
        setMessages((prev) => prev.map((msg) => (
          msg.id === tempId ? { ...msg, sync_status: 'pending' } : msg
        )));
      } catch (queueError) {
        setMessages((prev) => prev.filter((msg) => msg.id !== tempId));
        setNotice({ title: 'Message not saved', message: queueError instanceof Error ? queueError.message : 'Unable to save message on this device.' });
      }
    } finally {
      setSending(false);
    }
  };

  const openEditFromSheet = () => {
    if (!actionTarget || actionTarget.sender_id !== user?.id) return;
    const target = actionTarget;
    setReplyingTo(null);
    setEditingMessage(target);
    setInputText(target.content);
    setActionTarget(null);
    setTimeout(() => inputRef.current?.focus(), 120);
  };

  const cancelEdit = () => {
    setEditingMessage(null);
    setInputText('');
  };

  const saveEdit = async () => {
    if (
      !editingMessage ||
      editingMessage.sender_id !== user?.id ||
      !inputText.trim() ||
      sending
    ) return;

    const newContent = inputText.trim();
    if (newContent === editingMessage.content) {
      cancelEdit();
      return;
    }

    const targetId = editingMessage.id;
    const backup = messages;
    const now = new Date().toISOString();

    setSending(true);
    setMessages((prev) =>
      prev.map((m) =>
        m.id === targetId
          ? { ...m, content: newContent, updated_at: now, is_edited: true }
          : m
      )
    );

    try {
      const { error } = await supabase
        .from('group_messages')
        .update({ content: newContent, updated_at: now, is_edited: true })
        .eq('id', targetId)
        .eq('sender_id', user.id);

      if (error) throw error;

      setEditingMessage(null);
      setInputText('');
    } catch {
      setMessages(backup);
      setNotice({ title: 'Something went wrong', message: 'Failed to edit message. Please try again.' });
    } finally {
      setSending(false);
    }
  };

  const getSenderLabel = (msg: Message): string => {
    if (msg.sender_id === user?.id) return 'You';
    const p = normalizeProfile(msg.profiles);
    return p?.full_name || p?.username || 'Member';
  };

  const startReply = (msg: Message) => {
    if (editingMessage) {
      setEditingMessage(null);
      setInputText('');
    }
    setReplyingTo(msg);
    setTimeout(() => inputRef.current?.focus(), 120);
  };

  const cancelReply = () => setReplyingTo(null);

  const handleSendOrSave = () => {
    if (editingMessage) return saveEdit();
    return sendMessage();
  };

  const openActionSheet = useCallback((message: Message) => {
    if (message.type === 'system') return;
    if (typeof message.id !== 'number' || message.id >= 1_000_000_000_000) return;
    setActionTarget(message);
  }, []);

  const closeActionSheet = () => {
    setActionTarget(null);
  };

  const applyReaction = async (reaction: ReactionType) => {
    if (!actionTarget || !user) return;
    const messageId = actionTarget.id;
    setActionTarget(null);

    if (typeof messageId !== 'number' || messageId >= 1_000_000_000_000) return;

    const current = reactionsByMessage[messageId] || [];
    const existing = current.find((r) => r.user_id === user.id);
    const next = existing?.reaction === reaction ? null : reaction;

    const backup = reactionsByMessage;
    setReactionsByMessage((prev) => {
      const list = (prev[messageId] || []).filter(
        (r) => r.user_id !== user.id
      );
      if (next) {
        list.push({
          id: `temp-${Date.now()}`,
          message_id: messageId,
          user_id: user.id,
          reaction: next,
          created_at: new Date().toISOString(),
          profiles: {
            full_name: user.user_metadata?.full_name || null,
            username: user.user_metadata?.username || null,
            avatar_url: null,
          },
        });
      }
      return { ...prev, [messageId]: list };
    });

    try {
      if (next === null) {
        const { error } = await supabase
          .from('group_message_reactions')
          .delete()
          .eq('message_id', messageId)
          .eq('user_id', user.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('group_message_reactions')
          .upsert(
            { message_id: messageId, user_id: user.id, reaction: next },
            { onConflict: 'message_id,user_id' }
          );
        if (error) throw error;
      }
    } catch (err: any) {
      console.warn('[reaction] failed:', err);
      setReactionsByMessage(backup);
      setNotice({ title: 'Something went wrong', message: err?.message || 'Failed to react. Please try again.' });
    }
  };

  const confirmDeleteFromSheet = () => {
    if (!actionTarget || actionTarget.sender_id !== user?.id) return;
    setPendingUnsend(actionTarget);
    setActionTarget(null);
  };

  const unsendMessage = async () => {
    if (!pendingUnsend || !user) return;

    const messageToUnsend = pendingUnsend;
    const backup = messages;
    setMessages((prev) => prev.filter((m) => m.id !== messageToUnsend.id));
    setPendingUnsend(null);

    try {
      const { error } = await supabase
        .from('group_messages')
        .delete()
        .eq('id', messageToUnsend.id)
        .eq('sender_id', user.id);

      if (error) throw error;
      setNotice({ title: 'Message unsent', message: 'The message was removed for everyone.' });
    } catch (err) {
      console.error('[unsend] caught:', err);
      setMessages(backup);
      setNotice({ title: 'Something went wrong', message: 'Failed to unsend. Please try again.' });
    }
  };

  const copyMessage = () => {
    if (!actionTarget) return;
    Clipboard.setString(actionTarget.content);
    setActionTarget(null);
  };

  const reportMessage = () => {
    if (!actionTarget || !user) return;
    setReportTarget(actionTarget);
    setActionTarget(null);
  };

  const submitMessageReport = async (reason: string) => {
    if (!reportTarget) return;
    const { error } = await supabase.rpc('submit_chat_report', {
      p_message_type: 'group',
      p_message_id: Number(reportTarget.id),
      p_reported_user_id: reportTarget.sender_id,
      p_message_content: reportTarget.content,
      p_reason: reason,
    });
    if (error) throw new Error(error.message);
  };

  const handleNewMessage = useCallback(
    async (payload: any) => {
      if (!mountedRef.current) return;
      const newMessage = payload.new;
      if (Number(newMessage.group_id) !== Number(groupId)) return;

      const { data, error } = await supabase
        .from('group_messages')
        .select(SELECT_COLS)
        .eq('id', newMessage.id)
        .single();

      if (!error && data && mountedRef.current) {
        const normalizedMessage: Message = {
          ...data,
          profiles: normalizeProfile(data.profiles),
        };

        setMessages((prev) => {
          if (prev.some((m) => m.id === normalizedMessage.id)) return prev;
          return [...prev, normalizedMessage];
        });

        if (isNearBottomRef.current) {
          setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
        }

        await markGroupAsRead();
      }
    },
    [groupId, markGroupAsRead]
  );

  const handleUpdatedMessage = useCallback((payload: any) => {
    if (!mountedRef.current) return;
    const updated = payload.new;
    if (!updated?.id) return;
    setMessages((prev) =>
      prev.map((msg) =>
        msg.id === updated.id
          ? {
              ...msg,
              content: updated.content ?? msg.content,
              updated_at: updated.updated_at ?? msg.updated_at,
              is_edited: updated.is_edited ?? msg.is_edited,
              reply_to_id: updated.reply_to_id ?? msg.reply_to_id,
              reply_to_sender: updated.reply_to_sender ?? msg.reply_to_sender,
              reply_to_content: updated.reply_to_content ?? msg.reply_to_content,
            }
          : msg
      )
    );
  }, []);

  const handleDeletedMessage = useCallback((payload: any) => {
    if (!mountedRef.current) return;
    const deletedId = payload.old?.id;
    if (deletedId === undefined) return;
    setMessages((prev) => prev.filter((m) => m.id !== deletedId));
    setReactionsByMessage((prev) => {
      if (!(deletedId in prev)) return prev;
      const next = { ...prev };
      delete next[deletedId];
      return next;
    });
  }, []);

  useEffect(() => {
    if (!groupId) return;
    const channelName = `group-members-${groupId}-${Date.now()}`;
    const memberChannel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'group_members',
          filter: `group_id=eq.${groupId}`,
        },
        () => loadMembers()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(memberChannel);
    };
  }, [groupId, loadMembers]);

  useEffect(() => {
    mountedRef.current = true;
    loadGroup();
    loadMembers();
    if (groupId) {
      const channelName = `group-messages-${groupId}-${Date.now()}`;
      const channel = supabase
        .channel(channelName)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'group_messages',
            filter: `group_id=eq.${groupId}`,
          },
          handleNewMessage
        )
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'group_messages' },
          handleUpdatedMessage
        )
        .on(
          'postgres_changes',
          { event: 'DELETE', schema: 'public', table: 'group_messages' },
          handleDeletedMessage
        )
        .subscribe();

      subscriptionRef.current = channel;

      return () => {
        mountedRef.current = false;
        if (initialPositionTimerRef.current) clearTimeout(initialPositionTimerRef.current);
        if (subscriptionRef.current) {
          supabase.removeChannel(subscriptionRef.current);
          subscriptionRef.current = null;
        }
      };
    }
    return () => {
      mountedRef.current = false;
    };
  }, [groupId, loadGroup, loadMembers, loadMessages, handleNewMessage, handleDeletedMessage, handleUpdatedMessage]);

  useEffect(() => {
    if (!groupId) return;
    const channelName = `group-reactions-${groupId}-${Date.now()}`;
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'group_message_reactions' },
        (payload: any) => {
          const msgId = payload.new?.message_id ?? payload.old?.message_id;
          if (!msgId) return;
          setMessages((current) => {
            if (current.some((m) => m.id === msgId)) {
              loadReactionsForOne(msgId);
            }
            return current;
          });
        }
      )
      .subscribe();

    reactionsChannelRef.current = channel;

    return () => {
      if (reactionsChannelRef.current) {
        supabase.removeChannel(reactionsChannelRef.current);
        reactionsChannelRef.current = null;
      }
    };
  }, [groupId, loadReactionsForOne]);

  useFocusEffect(
    useCallback(() => {
      loadMessages(true);
    }, [loadMessages])
  );

  const goBack = async () => {
    await markGroupAsRead();
    if (embedded && onClose) {
      onClose();
    } else {
      router.back();
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    loadMessages(true);
    loadMembers();
  };

  const handleLeaveGroup = async () => {
    if (!user || !groupId) return;
    setLeaving(true);

    try {
      const userName =
        user.user_metadata?.full_name || user.user_metadata?.username || 'Someone';

      await supabase.from('group_messages').insert({
        group_id: Number(groupId),
        sender_id: user.id,
        content: `${userName} left the group.`,
        type: 'system',
        metadata: { action: 'member_left', actor_id: user.id, actor_name: userName },
      });

      const { error: leaveError } = await supabase
        .from('group_members')
        .delete()
        .eq('group_id', groupId)
        .eq('user_id', user.id);
      if (leaveError) throw leaveError;

      await supabase
        .from('group_read_receipts')
        .delete()
        .eq('group_id', groupId)
        .eq('user_id', user.id);

      setShowMenu(false);
      setShowLeaveConfirm(false);
      setLeaving(false);
      if (embedded && onClose) {
        onClose();
      } else {
        router.replace('/chat/Chat' as any);
      }
    } catch {
      setLeaving(false);
      setShowLeaveConfirm(false);
      setNotice({ title: 'Couldn’t leave the group', message: 'Please try again.' });
    }
  };

  const confirmLeaveGroup = () => {
    setShowMenu(false);
    setShowLeaveConfirm(true);
  };

  const handleAddMember = async (selectedUser: any) => {
    if (!user || !groupId) return;

    if (members.some((m) => m.user_id === selectedUser.id)) {
      setNotice({
        title: 'Already a member',
        message: 'This user is already in the group.',
      });
      return;
    }

    try {
      const { error: addError } = await supabase.from('group_members').insert({
        group_id: groupId,
        user_id: selectedUser.id,
        role: 'member',
      });
      if (addError) throw addError;

      await supabase.from('group_read_receipts').upsert(
        {
          group_id: groupId,
          user_id: selectedUser.id,
          last_read_at: new Date().toISOString(),
        },
        { onConflict: 'group_id,user_id' }
      );

      const adderName =
        user.user_metadata?.full_name || user.user_metadata?.username || 'Someone';
      const addedName =
        selectedUser.full_name ||
        selectedUser.username ||
        selectedUser.name ||
        'a new member';

      await supabase.from('group_messages').insert({
        group_id: Number(groupId),
        sender_id: user.id,
        content: `${adderName} added ${addedName}`,
        type: 'system',
        metadata: {
          action: 'member_added',
          actor_id: user.id,
          actor_name: adderName,
          target_id: selectedUser.id,
          target_name: addedName,
        },
      });
      setShowAddMembers(false);
      setNotice({
        title: 'Member added',
        message: `${addedName} has been added to the group.`,
      });
    } catch {
      setNotice({ title: 'Something went wrong', message: 'Failed to add member. Please try again.' });
    }
  };

  const renderMessage = useCallback(
    ({ item, index }: { item: Message; index: number }) => {
      const previousMessage = index > 0 ? messages[index - 1] : null;
      const showDateDivider =
        !previousMessage || !isSameDay(previousMessage.created_at, item.created_at);
      const dateLabel = showDateDivider ? formatDateDivider(item.created_at) : '';
      const dateDivider = dateLabel ? (
        <View style={styles.dateDivider}>
          <View style={styles.dateDividerLine} />
          <View style={styles.datePill}>
            <Text style={styles.datePillText}>{dateLabel}</Text>
          </View>
          <View style={styles.dateDividerLine} />
        </View>
      ) : null;

      if (item.type === 'system') {
        const displayText = formatSystemMessage(item, user?.id || '');
        return (
          <>
            {dateDivider}
            <View style={styles.systemMessageContainer}>
              <Text style={styles.systemMessageText}>{displayText}</Text>
            </View>
          </>
        );
      }

      const isMe = item.sender_id === user?.id;
      const profile = normalizeProfile(item.profiles);
      const senderName = profile?.full_name || profile?.username || 'Member';
      const senderAvatar = profile?.avatar_url || null;

      const time = item.created_at
        ? new Date(item.created_at).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
          })
        : '';
      const edited = isEdited(item);
      const hasReply = !!item.reply_to_id;

      const repliedMessage = hasReply
        ? messages.find((message) => message.id === item.reply_to_id)
        : null;
      const repliedToLabel = repliedMessage
        ? getSenderLabel(repliedMessage)
        : item.reply_to_sender || 'a message';
      const replyCaption = isMe
        ? `You replied to ${repliedToLabel}`
        : repliedMessage?.sender_id === user?.id
          ? `${senderName} replied to you`
          : `${senderName} replied to ${repliedToLabel}`;
      const replyPreview =
        repliedMessage?.content ?? item.reply_to_content ?? 'Original message unavailable';

      const nextMessage = index < messages.length - 1 ? messages[index + 1] : null;
      const isFirstInGroup = showDateDivider || !isSameRun(previousMessage, item);
      const isLastInGroup = !isSameRun(item, nextMessage);

      const rows = reactionsByMessage[item.id] || [];
      const summaries = summarizeReactions(rows, user?.id);

      return (
        <>
          {dateDivider}
          <SwipeableRow onReply={() => startReply(item)} disabled={sending}>
            <Pressable
              onLongPress={() => openActionSheet(item)}
              delayLongPress={350}
              style={[styles.messageRow, isMe ? styles.messageRight : styles.messageLeft]}
            >
              <MessageBubble
                content={item.content}
                time={time}
                isMe={isMe}
                deliveryStatus={item.sync_status}
                edited={edited}
                hasReply={hasReply}
                replyCaption={replyCaption}
                replyPreview={replyPreview}
                reactionSummaries={summaries}
                onPressReactions={
                  summaries.length > 0 ? () => setReactionsTarget(item.id) : undefined
                }
                showReadReceipt={false}
                isFirstInGroup={isFirstInGroup}
                isLastInGroup={isLastInGroup}
                showAvatar={isLastInGroup}
                reserveAvatarSpace
                showSenderHeader
                senderName={senderName}
                senderColorSeed={item.sender_id}
                senderAvatarUrl={senderAvatar}
                avatarUri={senderAvatar} // <-- ADDED TO RENDER IMAGE
                avatarLabel={senderName}
                onPressSender={!isMe ? () => setProfileUserId(item.sender_id) : undefined}
              />
            </Pressable>
          </SwipeableRow>
        </>
      );
    },
    [
      messages,
      reactionsByMessage,
      sending,
      user?.id,
      openActionSheet,
    ]
  );

  const renderMember = ({ item }: { item: GroupMember }) => {
    const profile = normalizeProfile(item.profiles);
    const name = profile?.full_name || profile?.username || 'Unknown';
    return (
      <PersonRow
        id={item.user_id}
        name={item.user_id === user?.id ? `${name} (you)` : name}
        avatarUri={profile?.avatar_url}
        badge={item.role === 'admin' ? 'Admin' : item.role === 'moderator' ? 'Moderator' : undefined}
        onPress={() => {
          setShowMembers(false);
          setProfileUserId(item.user_id);
        }}
      />
    );
  };

  if (loading && messages.length === 0) {
    return <ChatLoadingSkeleton variant="messages" />;
  }

  const replyingSenderLabel = replyingTo ? getSenderLabel(replyingTo) : '';
  const isActionTargetMine = !!actionTarget && actionTarget.sender_id === user?.id;

  const actionTargetMyReaction =
    actionTarget && user
      ? (reactionsByMessage[actionTarget.id] || []).find(
          (r) => r.user_id === user.id
        )?.reaction ?? null
      : null;

  const reactionsSummaries =
    reactionsTarget !== null
      ? summarizeReactions(reactionsByMessage[reactionsTarget] || [], user?.id)
      : [];

  const Wrapper = embedded ? View : SafeAreaView;
  const wrapperProps = embedded ? { style: styles.container } : { style: styles.container, edges: ['top'] as any };

  return (
    <Wrapper {...wrapperProps}>
      <ChatPaneHeader
        title={group?.name || 'Group chat'}
        subtitle={`${members.length} member${members.length !== 1 ? 's' : ''}`}
        avatar={{ uri: group?.avatar_url, icon: 'people', seed: groupId || '' }}
        leadingIcon={embedded ? 'close' : 'arrow-back'}
        leadingLabel={embedded ? 'Close group chat' : 'Back'}
        onPressLeading={goBack}
        onPressTitle={() => setShowMembers(true)}
        right={
          <ChatHeaderButton
            icon="ellipsis-vertical"
            label="Group options"
            onPress={() => setShowMenu(true)}
          />
        }
      />

      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      <KeyboardAvoidingView
        style={styles.keyboardContainer}
        behavior={Platform.OS === 'ios' && !embedded ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' && !embedded ? 90 : 0}
      >
        {messages.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Ionicons
              name="chatbubbles-outline"
              size={28}
              color={colors.textMuted}
              style={{ opacity: 0.4 }}
            />
            <Text style={styles.emptyText}>No messages yet</Text>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(item) => String(item.id)}
            renderItem={renderMessage}
            contentContainerStyle={styles.messageList}
            showsVerticalScrollIndicator={false}
            onScroll={handleScroll}
            scrollEventThrottle={16}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={colors.accent}
                colors={[colors.accent]}
              />
            }
            onContentSizeChange={handleContentSizeChange}
            onLayout={handleLayout}
            onScrollToIndexFailed={({ index }) => {
              setTimeout(() => {
                listRef.current?.scrollToIndex({
                  index,
                  animated: false,
                  viewPosition: 0.85,
                });
              }, 100);
            }}
            initialNumToRender={20}
            maxToRenderPerBatch={10}
            windowSize={10}
          />
        )}

        <MessageInput
          value={inputText}
          onChangeText={setInputText}
          onSubmit={handleSendOrSave}
          sending={sending}
          inputRef={inputRef}
          mode={editingMessage ? 'edit' : 'send'}
          placeholder={
            editingMessage ? 'Edit message…' : replyingTo ? 'Reply…' : 'Type a message…'
          }
          reply={
            replyingTo
              ? {
                  label: replyingSenderLabel === 'You' ? 'yourself' : replyingSenderLabel,
                  preview: replyingTo.content,
                  onCancel: cancelReply,
                }
              : null
          }
          edit={
            editingMessage
              ? { preview: editingMessage.content, onCancel: cancelEdit }
              : null
          }
        />
      </KeyboardAvoidingView>

      {/* Members */}
      <ChatPanel
        visible={showMembers}
        onClose={() => setShowMembers(false)}
        title="Members"
        subtitle={`${members.length} in this group`}
        headerRight={
          <ChatPanelButton
            icon="person-add-outline"
            label="Add members"
            tone="gold"
            onPress={() => {
              setShowMembers(false);
              setShowAddMembers(true);
            }}
          />
        }
      >
        <FlatList
          data={members}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderMember}
          contentContainerStyle={{ padding: 6 }}
          showsVerticalScrollIndicator={false}
        />
      </ChatPanel>

      {/* Group options */}
      <ChatPanel
        visible={showMenu}
        onClose={() => setShowMenu(false)}
        title={group?.name || 'Group chat'}
        subtitle={`${members.length} member${members.length !== 1 ? 's' : ''}`}
        avatar={{ uri: group?.avatar_url, icon: 'people', seed: groupId || '' }}
        maxWidth={340}
      >
        <View style={{ padding: 8 }}>
          <MenuRow
            icon="people-outline"
            label="View members"
            onPress={() => {
              setShowMenu(false);
              setShowMembers(true);
            }}
          />
          <MenuRow
            icon="person-add-outline"
            label="Add members"
            tone="gold"
            onPress={() => {
              setShowMenu(false);
              setShowAddMembers(true);
            }}
          />
          <MenuRow icon="exit-outline" label="Leave group" tone="danger" onPress={confirmLeaveGroup} />
        </View>
      </ChatPanel>

      {/* Add members */}
      <ChatPanel
        visible={showAddMembers}
        onClose={() => setShowAddMembers(false)}
        title="Add members"
        subtitle="Search by name, then tap Add"
        maxWidth={400}
      >
        {/* FlatList (not ScrollView) so the results list inside UserSearch doesn't nest in a plain ScrollView */}
        <FlatList
          data={[]}
          keyExtractor={() => 'x'}
          renderItem={null as any}
          ListHeaderComponent={<UserSearch onSelect={handleAddMember} />}
          contentContainerStyle={{ padding: 12 }}
          keyboardShouldPersistTaps="handled"
          nestedScrollEnabled
          showsVerticalScrollIndicator={false}
        />
      </ChatPanel>

      {/* Unified action sheet */}
      <MessageActionSheet
        visible={!!actionTarget}
        isMe={isActionTargetMine}
        currentReaction={actionTargetMyReaction}
        onClose={closeActionSheet}
        onReact={applyReaction}
        onReply={
          !isActionTargetMine && actionTarget
            ? () => {
                const target = actionTarget;
                setActionTarget(null);
                startReply(target);
              }
            : undefined
        }
        onEdit={isActionTargetMine ? openEditFromSheet : undefined}
        onUnsend={isActionTargetMine ? confirmDeleteFromSheet : undefined}
        onCopy={copyMessage}
        onReport={!isActionTargetMine ? reportMessage : undefined}
      />
      <ChatReportModal
        visible={!!reportTarget}
        messagePreview={reportTarget?.content}
        onClose={() => setReportTarget(null)}
        onSubmit={submitMessageReport}
      />

      {/* Who-reacted modal */}
      <ReactionsList
        visible={reactionsTarget !== null}
        onClose={() => setReactionsTarget(null)}
        summaries={reactionsSummaries}
        currentUserId={user?.id}
      />
      
      {/* Profile Card */}
      <ProfileCard
        userId={profileUserId}
        visible={!!profileUserId}
        onClose={() => setProfileUserId(null)}
      />

      <ChatDialog
        visible={notice !== null}
        onClose={() => setNotice(null)}
        title={notice?.title ?? ''}
        message={notice?.message ?? ''}
        icon="checkmark-circle-outline"
      />
      <ChatDialog
        visible={pendingUnsend !== null}
        onClose={() => setPendingUnsend(null)}
        tone="danger"
        icon="trash-outline"
        title="Unsend this message?"
        message="This will remove it for everyone in the group."
        confirmLabel="Unsend"
        cancelLabel="Cancel"
        onConfirm={unsendMessage}
      />
      <ChatDialog
        visible={showLeaveConfirm}
        onClose={() => setShowLeaveConfirm(false)}
        tone="danger"
        icon="exit-outline"
        title="Leave this group?"
        message={`You'll stop receiving messages from "${group?.name || 'this group'}".`}
        confirmLabel="Leave"
        cancelLabel="Cancel"
        loading={leaving}
        onConfirm={handleLeaveGroup}
      />
    </Wrapper>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loadingText: { fontSize: 11, color: colors.textMuted, marginTop: 6 },


  errorBanner: {
    backgroundColor: colors.dangerSubtle,
    padding: 8,
    marginHorizontal: 12,
    marginTop: 8,
    borderRadius: CHAT_RADIUS_BTN,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
  },
  errorText: { color: colors.danger, fontSize: 11, textAlign: 'center' },

  keyboardContainer: { flex: 1 },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 6,
  },
  emptyText: { fontSize: 13, fontWeight: '600', color: colors.textMuted, marginTop: 4 },

  messageList: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    paddingBottom: 6,
    flexGrow: 1,
  },

  swipeContainer: {
    width: '100%',
    marginVertical: 6,
    justifyContent: 'center',
  },
  swipeIconWrap: {
    position: 'absolute',
    left: 10,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    top: '50%',
    marginTop: -15,
  },

  messageRow: { alignSelf: 'stretch' },
  messageLeft: { alignItems: 'flex-start' },
  messageRight: { alignItems: 'flex-end' },

  dateDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 24,
    marginTop: 12,
    marginBottom: 8,
  },
  dateDividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  datePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  datePillText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: colors.textMuted,
  },

  systemMessageContainer: {
    alignItems: 'center',
    marginVertical: 8,
    paddingHorizontal: 24,
  },
  systemMessageText: {
    fontSize: 10,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 14,
    fontWeight: '500',
    fontStyle: 'italic',
    opacity: 0.75,
  },





  });
}