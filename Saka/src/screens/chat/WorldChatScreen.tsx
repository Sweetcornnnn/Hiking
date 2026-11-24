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
  Alert,
  TouchableOpacity,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { useAuthStore } from '../../store/authStore';
import { managerService } from '../../services/managerService';
import { MessageBubble } from '../../components/chat/MessageBubble';
import ChatLoadingSkeleton from '../../components/chat/ChatLoadingSkeleton';
import ChatReportModal from '../../components/chat/ChatReportModal';
import MessageInput from '../../components/chat/MessageInput';
import ProfileCard from '../../components/chat/ProfileCard';
import OnlineUsersList from '../../components/chat/OnlineUsersList';
import {
  ACCENT_GOLD,
  TEXT_PRIMARY,
  TEXT_MUTED,
  CHAT_BG,
  CHAT_PANEL,
  CHAT_SUBTLE,
  CHAT_BORDER,
  CHAT_ONLINE,
  CHAT_RADIUS_BTN,
} from '../../theme/designTokens';
import { Ionicons } from '@expo/vector-icons';
import {
  getQueuedTextMessages,
  queueTextMessage,
  subscribeToQueuedMessages,
} from '../../services/offlineMessageQueue';

export default function WorldChatScreen({
  embedded = false,
  onSelectUser,
}: {
  embedded?: boolean;
  onSelectUser?: (userId: string) => void;
}) {
  const router = useRouter();
  const [messages, setMessages] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [onlineCount, setOnlineCount] = useState(0);

  const [profileUserId, setProfileUserId] = useState<string | null>(null);
  const [showProfile, setShowProfile] = useState(false);
  const [reportTarget, setReportTarget] = useState<any | null>(null);

  const listRef = useRef<FlatList>(null);
  const user = useAuthStore((state) => state.user);
  const isManager = useAuthStore((state) => state.profile?.role === 'manager');
  const [managedMountainIds, setManagedMountainIds] = useState<Set<string>>(new Set());

  const subscriptionRef = useRef<any>(null);
  const mountedRef = useRef(true);
  const pendingMessagesRef = useRef(new Map<string, number[]>());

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
        if (active) setError('Mountain moderation access could not be verified.');
      });
    return () => { active = false; };
  }, [isManager, user]);

  const removeMessage = (messageId: number) => {
    Alert.alert('Remove mountain message?', 'This message will be removed and administrators will be notified.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          void managerService.removeMountainChatMessage(messageId)
            .then(() => setMessages((current) => current.filter((message) => message.id !== messageId)))
            .catch((removeError: unknown) => setError(removeError instanceof Error ? removeError.message : 'Unable to remove message.'));
        },
      },
    ]);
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
      setProfileUserId(uid);
      setShowProfile(true);
    },
    [user?.id]
  );

  const closeProfile = () => {
    setShowProfile(false);
    setProfileUserId(null);
  };

  const handleProfileMessage = (uid: string) => {
    setShowProfile(false);
    setProfileUserId(null);
    if (onSelectUser) {
      onSelectUser(uid);
    } else {
      router.push({
        pathname: '/chat/Conversation',
        params: { userId: uid },
      } as any);
    }
  };

  const loadMessages = useCallback(async (refresh = false) => {
    try {
      setError(null);
      if (!refresh) setLoading(true);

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
      setMessages([
        ...(data || []),
        ...queued.map((entry) => ({
          id: entry.id,
          user_id: user?.id,
          content: String(entry.payload.content ?? ''),
          type: 'text',
          media_url: null,
          created_at: entry.createdAt,
          updated_at: entry.createdAt,
          profiles: {
            full_name: user?.user_metadata?.full_name || null,
            username: user?.user_metadata?.username || null,
            avatar_url: null,
          },
          sync_status: entry.status,
        })),
      ]);
      setTimeout(() => {
        listRef.current?.scrollToOffset({ offset: 0, animated: false });
      }, 300);
    } catch {
      setError('Failed to load messages');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user]);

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
        setError('Message could not be sent or saved on this device.');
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

  if (!loading && messages.length === 0 && !error) {
    return (
      <View style={[styles.container, styles.center]}>
        <View style={styles.emptyIcon}>
          <Ionicons name="chatbubbles-outline" size={28} color={TEXT_MUTED} />
        </View>
        <Text style={styles.emptyText}>No messages yet</Text>
        <Text style={styles.emptySubtext}>Be the first to say hello 👋</Text>
      </View>
    );
  }

  const sectionBar = embedded ? (
    <View style={styles.embeddedHeader}>
      <Text style={styles.embeddedTitle}>World Chat</Text>
      <Text style={styles.embeddedSubtitle}>Chat with all registered users</Text>
    </View>
  ) : (
    <View style={styles.sectionHeader}>
      <View style={styles.sectionLeft}>
        <Ionicons name="earth-outline" size={12} color={ACCENT_GOLD} />
        <Text style={styles.sectionTitle}>WORLD CHAT</Text>
      </View>
      <View style={styles.onlinePill}>
        <View style={styles.onlineDot} />
        <Text style={styles.onlineText}>{onlineCount} online</Text>
      </View>
    </View>
  );

  const chatContent = (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' && !embedded ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' && !embedded ? 90 : 0}
    >
      {sectionBar}

      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      <FlatList
        ref={listRef}
        data={[...messages].reverse()}
        inverted
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => {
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
                    showAvatar={true}
                    avatarOffsetY={4}
                    showSenderHeader={true}
                    senderName={senderName}
                    senderColorSeed={item.user_id}
                    senderAvatarUrl={senderAvatar}
                    avatarUri={senderAvatar}
                    avatarLabel={senderName}
                    disableAvatarLift={false}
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
                    <Ionicons name="trash-outline" size={14} color="#E07070" />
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
            tintColor={ACCENT_GOLD}
            colors={[ACCENT_GOLD]}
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

      <View style={styles.inputWrapper}>
        <MessageInput onSend={handleSend} allowSend={!!user} />
      </View>

      <ChatReportModal
        visible={!!reportTarget}
        messagePreview={reportTarget?.content}
        onClose={() => setReportTarget(null)}
        onSubmit={submitMessageReport}
      />

      <ProfileCard
        userId={profileUserId}
        visible={showProfile}
        onClose={closeProfile}
        onMessagePress={handleProfileMessage}
      />
    </KeyboardAvoidingView>
  );

  if (embedded) {
    return (
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <View style={{ flex: 1 }}>{chatContent}</View>
        <OnlineUsersList />
      </View>
    );
  }

  return chatContent;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: CHAT_PANEL },

  embeddedHeader: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: CHAT_BORDER,
  },
  embeddedTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: TEXT_PRIMARY,
    letterSpacing: -0.2,
  },
  embeddedSubtitle: {
    fontSize: 11,
    color: TEXT_MUTED,
    opacity: 0.75,
    marginTop: 2,
  },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderBottomWidth: 0.8,
    borderBottomColor: CHAT_BORDER,
  },
  sectionLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sectionTitle: {
    fontSize: 10,
    fontWeight: '700',
    color: TEXT_PRIMARY,
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
  onlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: CHAT_SUBTLE,
    borderWidth: 1,
    borderColor: CHAT_BORDER,
  },
  onlineDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: CHAT_ONLINE,
  },
  onlineText: {
    fontSize: 10,
    color: TEXT_MUTED,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    letterSpacing: 0.2,
  },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  loadingText: { fontSize: 11, color: TEXT_MUTED, marginTop: 4 },
  emptyIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: CHAT_SUBTLE,
    borderWidth: 1,
    borderColor: CHAT_BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyText: { fontSize: 13, fontWeight: '600', color: TEXT_PRIMARY },
  emptySubtext: { fontSize: 11, color: TEXT_MUTED, opacity: 0.7 },

  list: { flex: 1 },
  messageList: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 8,
    flexGrow: 1,
  },
  messageItem: { marginVertical: 4 },
  removeMessageButton: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(224,112,112,0.12)' },

  inputWrapper: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: Platform.OS === 'ios' ? 8 : 10,
    borderTopWidth: 1,
    borderTopColor: CHAT_BORDER,
    backgroundColor: CHAT_BG,
  },
  errorBanner: {
    backgroundColor: 'rgba(224,112,112,0.10)',
    paddingVertical: 6,
    paddingHorizontal: 12,
    marginHorizontal: 12,
    marginTop: 6,
    borderRadius: CHAT_RADIUS_BTN,
    borderWidth: 1,
    borderColor: 'rgba(224,112,112,0.22)',
  },
  errorText: { color: '#E07070', fontSize: 11, textAlign: 'center' },
});