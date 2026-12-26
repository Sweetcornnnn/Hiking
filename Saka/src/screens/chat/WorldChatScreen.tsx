// screens/WorldChatScreen.tsx
import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  TouchableOpacity,
  Pressable,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../../lib/supabase';
import { useAuthStore } from '../../store/authStore';
import { managerService } from '../../services/managerService';
import { MessageBubble } from '../../components/chat/MessageBubble';
import ChatLoadingSkeleton from '../../components/chat/ChatLoadingSkeleton';
import ChatReportModal from '../../components/chat/ChatReportModal';
import MessageInput from '../../components/chat/MessageInput';
import OnlineUsersList from '../../components/chat/OnlineUsersList';
import { ChatHeaderButton } from '../../components/chat/ChatPaneHeader';
import { ChatDialog } from '../../components/chat/ChatPanels';
import { CHAT_RADIUS_BTN } from '../../theme/designTokens';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';
import { Ionicons } from '@expo/vector-icons';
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

// Messages from the same person within this window read as one run.
// [left, half-width, height] of each peak in the header ridge.
const PEAKS = [['-8%', 70, 26], ['18%', 95, 40], ['52%', 60, 22], ['66%', 90, 34]] as const;
const STARTERS = ['Who’s hiking this weekend?', 'Any trail updates today?', 'Looking for a hiking buddy!'];

const RUN_GAP_MS = 5 * 60 * 1000;
const isSameRun = (a?: any, b?: any): boolean =>
  !!a &&
  !!b &&
  !!a.user_id &&
  a.user_id === b.user_id &&
  Math.abs(new Date(b.created_at).getTime() - new Date(a.created_at).getTime()) < RUN_GAP_MS;

function toQueuedWorldMessage(
  entry: QueuedTextMessage,
  userId: string,
  fullName: string | null,
  username: string | null,
) {
  return {
    id: entry.id,
    user_id: userId,
    content: String(entry.payload.content ?? ''),
    type: 'text',
    media_url: null,
    created_at: entry.createdAt,
    updated_at: entry.createdAt,
    profiles: { full_name: fullName, username, avatar_url: null },
    sync_status: entry.status,
  };
}

export default function WorldChatScreen({
  embedded = false,
  onSelectUser,
  onBack,
}: {
  onBack?: () => void;
  embedded?: boolean;
  onSelectUser?: (userId: string) => void;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const [messages, setMessages] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, setOnlineCount] = useState(0); // fetchOnlineCount also runs cleanup_stale_users
  const [showOnline, setShowOnline] = useState(false);
  const [onlineNow, setOnlineNow] = useState(0);

  const [reportTarget, setReportTarget] = useState<any | null>(null);
  const [removeTarget, setRemoveTarget] = useState<number | null>(null);

  const listRef = useRef<FlatList>(null);
  const user = useAuthStore((state) => state.user);
  const isManager = useAuthStore((state) => state.profile?.role === 'manager');
  const [managedMountainIds, setManagedMountainIds] = useState<Set<string>>(new Set());

  const subscriptionRef = useRef<any>(null);
  const mountedRef = useRef(true);
  const pendingMessagesRef = useRef(new Map<string, number[]>());
  const historyCacheIdentityRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!isManager || !user) {
      setManagedMountainIds(new Set());
      return () => { active = false; };
    }
    void managerService.fetchAssignedMountains(user.id)
      .then((mountains) => {
        if (active) setManagedMountainIds(new Set(mountains.map((mountain) => mountain.id)));
      })
      .catch((loadError: unknown) => {
        console.warn('[WorldChat] Failed to load manager mountain assignments:', loadError);
        if (active) setError('Couldn’t check your moderator access.');
      });
    return () => { active = false; };
  }, [isManager, user]);

  const removeMessage = (messageId: number) => setRemoveTarget(messageId);

  const confirmRemoveMessage = () => {
    const messageId = removeTarget;
    setRemoveTarget(null);
    if (messageId === null) return;
    void managerService.removeMountainChatMessage(messageId)
      .then(() => setMessages((current) => current.filter((message) => message.id !== messageId)))
      .catch((removeError: unknown) => setError(removeError instanceof Error ? removeError.message : 'Couldn’t remove the message. Try again.'));
  };

  const reportMessage = (item: any) => {
    if (!user || item.user_id === user.id) return;
    setReportTarget(item);
  };

  const submitMessageReport = async (reason: string) => {
    if (!reportTarget) return;
    const { error } = await supabase.rpc('submit_chat_report', {
      p_message_type: 'world',
      p_message_id: Number(reportTarget.id),
      p_reported_user_id: reportTarget.user_id,
      p_message_content: reportTarget.content,
      p_reason: reason,
    });
    if (error) throw new Error(error.message);
  };

  const isNearBottomRef = useRef(true);
  const initialPositionPendingRef = useRef(false);
  const initialPositionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleScroll = useCallback((event: any) => {
    const { contentOffset } = event.nativeEvent;
    const paddingToBottom = 80;
    isNearBottomRef.current = contentOffset.y <= paddingToBottom;
  }, []);

  const handleContentSizeChange = useCallback(() => {
    if (initialPositionPendingRef.current && messages.length > 0) {
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
      if (initialPositionTimerRef.current)
        clearTimeout(initialPositionTimerRef.current);
      initialPositionTimerRef.current = setTimeout(() => {
        initialPositionPendingRef.current = false;
      }, 750);
    }
  }, [messages.length]);

  const handleLayout = useCallback(() => {
    if (initialPositionPendingRef.current && messages.length > 0) {
      requestAnimationFrame(() => {
        listRef.current?.scrollToOffset({ offset: 0, animated: false });
      });
    }
  }, [messages.length]);

  const openProfile = useCallback(
    (uid: string) => {
      if (uid === user?.id) return;
      router.push({ pathname: '/chat/UserProfile', params: { userId: uid } } as any);
    },
    [router, user?.id]
  );

  const loadMessages = useCallback(async (refresh = false) => {
    let cachedMessages: any[] | null = null;
    try {
      setError(null);
      if (!refresh) setLoading(true);
      if (user) {
        try {
          cachedMessages = await getCachedChatMessages<any>(user.id, 'world', 'world');
          if (cachedMessages) {
            const queued = await getQueuedTextMessages('world', user.id);
            historyCacheIdentityRef.current = `${user.id}:world`;
            setMessages([
              ...cachedMessages,
              ...queued.map((entry) => toQueuedWorldMessage(
                entry,
                user.id,
                user.user_metadata?.full_name || null,
                user.user_metadata?.username || null,
              )),
            ].sort((a, b) => a.created_at.localeCompare(b.created_at)));
            setLoading(false);
          }
        } catch (cacheError) {
          console.warn('[loadMessages] failed to read saved world history:', cacheError);
        }
      }

      const { data, error: queryError } = await supabase
        .from('chat_messages')
        .select(`
          id,
          user_id,
          mountain_id,
          content,
          type,
          media_url,
          created_at,
          updated_at,
          profiles:profiles!inner (
            full_name,
            username,
            avatar_url
          )
        `)
        .order('created_at', { ascending: true })
        .limit(200);

      if (queryError) throw queryError;

      initialPositionPendingRef.current = true;

      const queued = user
        ? await getQueuedTextMessages('world', user.id)
        : [];
      const queuedMessages = user
        ? queued.map((entry) => toQueuedWorldMessage(
            entry,
            user.id,
            user.user_metadata?.full_name || null,
            user.user_metadata?.username || null,
          ))
        : [];
      if (user) historyCacheIdentityRef.current = `${user.id}:world`;
      setMessages([
        ...(data || []),
        ...queuedMessages,
      ].sort((a, b) => a.created_at.localeCompare(b.created_at)));
      setTimeout(() => {
        listRef.current?.scrollToOffset({ offset: 0, animated: false });
      }, 300);
    } catch {
      if (user) {
        const queued = await getQueuedTextMessages('world', user.id);
        if (cachedMessages || queued.length > 0) {
          setMessages([
            ...(cachedMessages ?? []),
            ...queued.map((entry) => toQueuedWorldMessage(
              entry,
              user.id,
              user.user_metadata?.full_name || null,
              user.user_metadata?.username || null,
            )),
          ].sort((a, b) => a.created_at.localeCompare(b.created_at)));
          setError(null);
        } else {
          setError('Couldn’t load messages. Check your connection.');
        }
      } else {
        setError('Couldn’t load messages. Check your connection.');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user || historyCacheIdentityRef.current !== `${user.id}:world`) return;
    const savedMessages = messages.filter((message) => message.sync_status === undefined);
    void cacheChatMessages(user.id, 'world', 'world', savedMessages).catch((cacheError: unknown) => {
      console.warn('[OfflineChatCache] Failed to save world history:', cacheError);
    });
  }, [messages, user]);

  useEffect(() => subscribeToQueuedMessages(() => {
    if (mountedRef.current) void loadMessages(true);
  }), [loadMessages]);

  const fetchOnlineCount = useCallback(async () => {
    try {
      await supabase.rpc('cleanup_stale_users');
      const { count, error } = await supabase
        .from('profiles')
        .select('*', { count: 'exact', head: true })
        .eq('is_online', true);
      if (!error && count !== null) setOnlineCount(count);
    } catch {
      return;
    }
  }, []);

  const handleNewMessage = useCallback(async (payload: any) => {
    if (!mountedRef.current) return;
    const { data, error } = await supabase
      .from('chat_messages')
      .select(`
        id,
        user_id,
        mountain_id,
        content,
        type,
        media_url,
        created_at,
        updated_at,
        profiles:profiles!inner (
          full_name,
          username,
          avatar_url
        )
      `)
      .eq('id', payload.new.id)
      .single();

    if (!error && data && mountedRef.current) {
      setMessages((prev) => {
        if (prev.some((m) => m.id === data.id)) return prev;
        const pendingKey = `${data.user_id}:${data.content}`;
        const pendingIds = pendingMessagesRef.current.get(pendingKey);
        const pendingId = pendingIds?.shift();
        if (pendingIds?.length === 0) pendingMessagesRef.current.delete(pendingKey);
        if (pendingId !== undefined) {
          return prev.map((message) =>
            message.id === pendingId ? data : message
          );
        }
        return [...prev, data];
      });

      if (isNearBottomRef.current) {
        setTimeout(() => {
          listRef.current?.scrollToOffset({ offset: 0, animated: true });
        }, 100);
      }
    }
  }, []);

  const handleSend = async (text: string) => {
    if (!user) return;
    const tempId = Date.now();
    const optimisticMessage = {
      id: tempId,
      user_id: user.id,
      content: text,
      type: 'text',
      media_url: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      profiles: {
        full_name: user.user_metadata?.full_name || null,
        username: user.user_metadata?.username || null,
        avatar_url: null,
      },
    };

    const pendingKey = `${user.id}:${text}`;
    const pendingIds = pendingMessagesRef.current.get(pendingKey) || [];
    pendingIds.push(tempId);
    pendingMessagesRef.current.set(pendingKey, pendingIds);
    setMessages((prev) => [...prev, optimisticMessage]);
    setTimeout(() => {
      listRef.current?.scrollToOffset({ offset: 0, animated: true });
    }, 50);

    try {
      const { error } = await supabase
        .from('chat_messages')
        .insert({ user_id: user.id, content: text });
      if (error) throw error;
    } catch {
      const pids = pendingMessagesRef.current.get(pendingKey) || [];
      const idx = pids.indexOf(tempId);
      if (idx !== -1) pids.splice(idx, 1);
      if (pids.length === 0) pendingMessagesRef.current.delete(pendingKey);
      try {
        await queueTextMessage('world', user.id, {
          user_id: user.id,
          content: text,
        }, tempId);
        setMessages((prev) => prev.map((message) => (
          message.id === tempId ? { ...message, sync_status: 'pending' } : message
        )));
      } catch {
        setMessages((prev) => prev.filter((message) => message.id !== tempId));
        setError('Your message wasn’t sent or saved. Try again.');
      }
    }
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadMessages(true);
    await fetchOnlineCount();
  }, [loadMessages, fetchOnlineCount]);

  useEffect(() => {
    mountedRef.current = true;
    loadMessages(true);
    fetchOnlineCount();
    const channelName = `chat-channel-${Date.now()}`;
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'chat_messages' },
        handleNewMessage
      )
      .subscribe();
    subscriptionRef.current = channel;
    const interval = setInterval(fetchOnlineCount, 30000);
    return () => {
      mountedRef.current = false;
      clearInterval(interval);
      if (subscriptionRef.current) {
        supabase.removeChannel(subscriptionRef.current);
        subscriptionRef.current = null;
      }
    };
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      loadMessages(true);
    }, [loadMessages])
  );

  if (loading && messages.length === 0) {
    return <ChatLoadingSkeleton variant="messages" />;
  }

  const displayMessages = [...messages].reverse(); // list is inverted: index 0 is the newest

  const onlineChip = (
    <TouchableOpacity
      onPress={() => setShowOnline((open) => !open)}
      style={[styles.onlineChip, showOnline && styles.onlineChipActive]}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={`${onlineNow} people online`}
      accessibilityState={{ expanded: showOnline }}
    >
      <View style={styles.onlineDot} />
      <Text style={styles.onlineChipText}>{onlineNow} online</Text>
      <Ionicons name={showOnline ? 'chevron-up' : 'chevron-down'} size={12} color={colors.textMuted} />
    </TouchableOpacity>
  );

  const sectionBar = (
    <View style={styles.hero}>
      <View pointerEvents="none" style={styles.ridge}>
        {PEAKS.map(([left, half, height], i) => (
          <View
            key={i}
            style={[styles.peak, { left, borderLeftWidth: half, borderRightWidth: half, borderBottomWidth: height }]}
          />
        ))}
      </View>
      {onBack ? <ChatHeaderButton icon="chevron-back" label="Back" onPress={onBack} /> : null}
      <View style={styles.heroText}>
        <Text style={styles.heroTitle}>Basecamp</Text>
        <Text style={styles.heroSubtitle}>Where every SAKA hiker meets</Text>
      </View>
      {onlineChip}
    </View>
  );

  const emptyView = (
    <View style={styles.center}>
      <Ionicons name="bonfire-outline" size={40} color={colors.accent} />
      <Text style={styles.emptyText}>The campfire’s quiet</Text>
      <Text style={styles.emptySubtext}>
        {user ? 'Tap a line to start the conversation.' : 'Sign in to start the conversation.'}
      </Text>
      {user ? (
        <View style={styles.starters}>
          {STARTERS.map((line) => (
            <TouchableOpacity
              key={line}
              style={styles.starter}
              onPress={() => handleSend(line)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`Send: ${line}`}
            >
              <Text style={styles.starterText}>{line}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}
    </View>
  );

  const chatContent = (
    <KeyboardAvoidingView
      style={styles.container}
      behavior="padding"
      keyboardVerticalOffset={insets.top}
    >
      {sectionBar}

      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      {messages.length === 0 ? (
        emptyView
      ) : (
        <FlatList
          ref={listRef}
          data={displayMessages}
          inverted
          keyExtractor={(item) => String(item.id)}
          renderItem={({ item, index }) => {
            const isMe = item.user_id === user?.id;
            const profile = item.profiles || item.users || {};
            const senderName = profile.full_name || profile.username || 'Anonymous';
            const senderAvatar = profile.avatar_url || null;
            const time = item.created_at
              ? new Date(item.created_at).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : '';
            const canOpenProfile = !isMe && !!item.user_id;
            const older = displayMessages[index + 1];
            const newer = index > 0 ? displayMessages[index - 1] : undefined;
            const isFirstInGroup = !isSameRun(older, item);
            const isLastInGroup = !isSameRun(item, newer);

            return (
              <View style={styles.messageItem}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View style={{ flex: 1 }}>
                    <MessageBubble
                      content={item.content}
                      time={time}
                      isMe={isMe}
                      deliveryStatus={item.sync_status}
                      showReadReceipt={false}
                      isFirstInGroup={isFirstInGroup}
                      isLastInGroup={isLastInGroup}
                      showAvatar={isLastInGroup}
                      reserveAvatarSpace
                      showSenderHeader
                      senderName={senderName}
                      senderColorSeed={item.user_id}
                      senderAvatarUrl={senderAvatar}
                      avatarUri={senderAvatar}
                      avatarLabel={senderName}
                      onPressSender={canOpenProfile ? () => openProfile(item.user_id) : undefined}
                      onPressBubble={canOpenProfile ? () => openProfile(item.user_id) : undefined}
                      onLongPressBubble={!isMe ? () => reportMessage(item) : undefined}
                    />
                  </View>
                  {isManager && item.mountain_id && managedMountainIds.has(item.mountain_id) && (
                    <TouchableOpacity
                      onPress={() => removeMessage(Number(item.id))}
                      style={styles.removeMessageButton}
                      accessibilityRole="button"
                      accessibilityLabel="Remove message from assigned mountain chat"
                    >
                      <Ionicons name="trash-outline" size={14} color={colors.danger} />
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            );
          }}
          style={styles.list}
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
          onScrollToIndexFailed={() => {
            listRef.current?.scrollToOffset({ offset: 0, animated: false });
          }}
          initialNumToRender={20}
          maxToRenderPerBatch={10}
          windowSize={10}
        />
      )}

      <MessageInput
        onSend={handleSend}
        allowSend={!!user}
        placeholder={user ? 'Say something to Basecamp…' : 'Sign in to chat'}
      />

      <View
        style={[styles.onlineOverlay, !showOnline && { display: 'none' }]}
        pointerEvents={showOnline ? 'auto' : 'none'}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => setShowOnline(false)}
          accessibilityLabel="Close online list"
        />
        <View style={styles.onlinePanel}>
          <OnlineUsersList
            onCountChange={setOnlineNow}
            onSelectUser={(uid) => {
              setShowOnline(false);
              openProfile(uid);
            }}
          />
        </View>
      </View>

      <ChatDialog
        visible={removeTarget !== null}
        onClose={() => setRemoveTarget(null)}
        tone="danger"
        icon="trash-outline"
        title="Remove this message?"
        message="It will be removed from the mountain chat, and admins will be notified."
        confirmLabel="Remove"
        cancelLabel="Cancel"
        onConfirm={confirmRemoveMessage}
      />

      <ChatReportModal
        visible={!!reportTarget}
        messagePreview={reportTarget?.content}
        onClose={() => setReportTarget(null)}
        onSubmit={submitMessageReport}
      />

    </KeyboardAvoidingView>
  );

  return chatContent;
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },



  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  loadingText: { fontSize: 11, color: colors.textMuted, marginTop: 4 },
  emptyIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyText: { fontSize: 13, fontWeight: '600', color: colors.text },
  emptySubtext: { fontSize: 11, color: colors.textMuted, opacity: 0.7 },

  hero: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
  },
  ridge: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 26 },
  peak: {
    position: 'absolute',
    bottom: 0,
    width: 0,
    height: 0,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: colors.surface,
  },
  heroText: { flex: 1 },
  heroTitle: { color: colors.text, fontSize: 20, fontWeight: '800', letterSpacing: -0.4 },
  heroSubtitle: { color: colors.textSecondary, fontSize: 10, marginTop: 0 },
  starters: { marginTop: 14, gap: 8, alignItems: 'center' },
  starter: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: colors.accentSubtle,
    borderWidth: 1,
    borderColor: colors.accentBorder,
  },
  starterText: { color: colors.text, fontSize: 13, fontWeight: '600' },

  onlineChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 28,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  onlineChipActive: {
    backgroundColor: colors.successSubtle,
    borderColor: colors.successBorder,
  },
  onlineDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.success },
  onlineChipText: { fontSize: 11, fontWeight: '600', color: colors.text, fontVariant: ['tabular-nums'] },
  // Slide-over below the 52px header; tapping outside closes it.
  onlineOverlay: { position: 'absolute', top: 52, left: 0, right: 0, bottom: 0 },
  onlinePanel: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    width: 220,
    backgroundColor: colors.surface,
    borderLeftWidth: 1,
    borderLeftColor: colors.border,
    shadowColor: '#000',
    shadowOffset: { width: -6, height: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 14,
    elevation: 12,
  },

  list: { flex: 1 },
  messageList: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 8,
    flexGrow: 1,
  },
  messageItem: { marginVertical: 0 },
  removeMessageButton: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.dangerSubtle },

  errorBanner: {
    backgroundColor: colors.dangerSubtle,
    paddingVertical: 6,
    paddingHorizontal: 12,
    marginHorizontal: 12,
    marginTop: 6,
    borderRadius: CHAT_RADIUS_BTN,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
  },
  errorText: { color: colors.danger, fontSize: 11, textAlign: 'center' },
  });
}