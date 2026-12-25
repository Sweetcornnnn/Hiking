// screens/ChatScreen.tsx
// Landscape-only chat shell, laid out like Manager: rail sidebar on the left,
// main panel on the right. The main panel is either World chat, or a split of
// conversation list + open conversation.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';
import ChatSidebar, { CHAT_SIDEBAR_WIDTH, ChatSidebarTab } from '../../components/chat/ChatSidebar';
import CreateGroupModal from '../../components/chat/CreateGroupModal';
import WorldChatScreen from './WorldChatScreen';
import PrivateChatScreen from './PrivateChatScreen';
import ConversationScreen from './ConversationScreen';
import GroupChatScreen from './GroupChatScreen';

// Horizontal safe padding on each side of the screen (notch / rounded corners).
const SCREEN_PAD_H = 36;

type ActiveConversation = { type: 'private' | 'group'; id: string };

export default function ChatScreen() {
  const router = useRouter();
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const { width } = useWindowDimensions();

  const [active, setActive] = useState<ChatSidebarTab>('world');
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [activeConversation, setActiveConversation] = useState<ActiveConversation | null>(null);

  // The list pane takes half the space when nothing is open and shrinks to
  // make room for the conversation. Sizes follow the screen, not fixed pixels,
  // so a narrow phone in landscape still has room for the open chat.
  const available = Math.max(0, width - SCREEN_PAD_H * 2 - CHAT_SIDEBAR_WIDTH);
  const listWide = Math.round(Math.min(400, Math.max(260, available * 0.5)));
  const listNarrow = Math.round(Math.min(listWide, Math.max(240, available * 0.38)));

  const hasConversation = activeConversation !== null;
  const listAnim = useRef(new Animated.Value(0)).current; // 0 = wide, 1 = narrow

  useEffect(() => {
    Animated.timing(listAnim, {
      toValue: hasConversation ? 1 : 0,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false, // animating width can't use the native driver
    }).start();
  }, [hasConversation, listAnim]);

  const listWidth = listAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [listWide, listNarrow],
  });

  const handleBack = useCallback(() => router.back(), [router]);
  const openCreateGroup = useCallback(() => setShowCreateGroup(true), []);
  const closeConversation = useCallback(() => setActiveConversation(null), []);

  const handleTabChange = useCallback((tab: ChatSidebarTab) => {
    setActive(tab);
    setActiveConversation(null);
  }, []);

  const handleOnlineUserPress = useCallback((userId: string) => {
    setActive('private');
    setActiveConversation({ type: 'private', id: userId });
  }, []);

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.shell}>
        <ChatSidebar
          active={active}
          onChange={handleTabChange}
          onCreateGroup={openCreateGroup}
          onBack={handleBack}
        />

        <View style={styles.main}>
          {active === 'world' ? (
            <WorldChatScreen embedded onSelectUser={handleOnlineUserPress} />
          ) : (
            <View style={styles.split}>
              {/* Conversation list */}
              <Animated.View
                style={[styles.listPane, { width: listWidth }, hasConversation && styles.listPaneDivider]}
              >
                <View style={styles.panelHeader}>
                  <View style={styles.headerText}>
                    <Text style={styles.panelTitle} numberOfLines={1}>
                      Messages
                    </Text>
                    <Text style={styles.panelSubtitle} numberOfLines={1}>
                      Find or start a conversation
                    </Text>
                  </View>
                </View>
                <PrivateChatScreen
                  embedded
                  maxWidth={listWide}
                  onOpenCreateGroup={openCreateGroup}
                  onSelectConversation={setActiveConversation}
                  activeConversationId={activeConversation?.id}
                />
              </Animated.View>

              {/* Open conversation, or an invitation to pick one */}
              <View style={styles.chatPane}>
                {activeConversation ? (
                  activeConversation.type === 'private' ? (
                    <ConversationScreen
                      embedded
                      overrideUserId={activeConversation.id}
                      onClose={closeConversation}
                    />
                  ) : (
                    <GroupChatScreen
                      embedded
                      overrideGroupId={activeConversation.id}
                      onClose={closeConversation}
                    />
                  )
                ) : (
                  <View style={styles.emptyState}>
                    <View style={styles.emptyIconWrap}>
                      <Ionicons name="chatbubbles-outline" size={44} color={colors.accent} />
                    </View>
                    <Text style={styles.emptyTitle}>Pick a conversation</Text>
                    <Text style={styles.emptySubtitle}>
                      Choose a chat from the list, or search for someone to message.
                    </Text>
                    <TouchableOpacity
                      onPress={openCreateGroup}
                      activeOpacity={0.85}
                      style={styles.emptyAction}
                      accessibilityRole="button"
                    >
                      <Text style={styles.emptyActionText}>Create a group</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            </View>
          )}
        </View>
      </View>

      {showCreateGroup && (
        <CreateGroupModal
          onClose={() => setShowCreateGroup(false)}
          onCreated={(groupId) => {
            // Open the new group right here in the split view.
            setActive('private');
            setActiveConversation({ type: 'group', id: groupId });
          }}
        />
      )}
    </SafeAreaView>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: SCREEN_PAD_H, backgroundColor: colors.background },
  shell: { flex: 1, flexDirection: 'row', backgroundColor: colors.background },
  main: { flex: 1, minWidth: 0, backgroundColor: colors.background },

  split: { flex: 1, flexDirection: 'row' },
  listPane: { height: '100%', backgroundColor: colors.background },
  listPaneDivider: { borderRightWidth: 1, borderRightColor: colors.border },
  chatPane: { flex: 1, minWidth: 0, backgroundColor: colors.background },

  // Same header metrics as Manager's panel header.
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 52,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerText: { flex: 1, minWidth: 0 },
  panelTitle: { color: colors.text, fontSize: 14, fontWeight: '700', letterSpacing: -0.1 },
  panelSubtitle: { color: colors.textMuted, fontSize: 10.5, marginTop: 1 },

  // Empty state, same pattern as Manager's.
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
    backgroundColor: colors.background,
  },
  emptyIconWrap: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.accentSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
    borderWidth: 1,
    borderColor: colors.accentBorder,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.text,
    marginBottom: 8,
    letterSpacing: -0.3,
  },
  emptySubtitle: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 280,
    marginBottom: 24,
  },
  emptyAction: {
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: colors.accentSubtle,
    borderWidth: 1,
    borderColor: colors.accentBorder,
  },
  emptyActionText: { color: colors.accent, fontSize: 12, fontWeight: '700' },
  });
}