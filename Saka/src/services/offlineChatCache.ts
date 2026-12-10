import AsyncStorage from '@react-native-async-storage/async-storage';

export type CachedChatKind = 'private' | 'group' | 'world';

const HISTORY_CACHE_PREFIX = 'saka.chat.history.v1:';
const CONVERSATION_CACHE_PREFIX = 'saka.chat.conversations.v1:';
const MAX_CACHED_MESSAGES = 200;

function historyCacheKey(
  userId: string,
  kind: CachedChatKind,
  conversationId: string | number,
): string {
  return `${HISTORY_CACHE_PREFIX}${encodeURIComponent(userId)}:${kind}:${encodeURIComponent(String(conversationId))}`;
}

export async function getCachedChatMessages<T>(
  userId: string,
  kind: CachedChatKind,
  conversationId: string | number,
): Promise<T[] | null> {
  const raw = await AsyncStorage.getItem(historyCacheKey(userId, kind, conversationId));
  if (!raw) return null;

  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('Saved chat history is invalid.');
  return parsed as T[];
}

export async function cacheChatMessages<T>(
  userId: string,
  kind: CachedChatKind,
  conversationId: string | number,
  messages: readonly T[],
): Promise<void> {
  const latestMessages = messages.slice(-MAX_CACHED_MESSAGES);
  await AsyncStorage.setItem(
    historyCacheKey(userId, kind, conversationId),
    JSON.stringify(latestMessages),
  );
}

export async function getCachedConversations<T>(userId: string): Promise<T[] | null> {
  const raw = await AsyncStorage.getItem(
    `${CONVERSATION_CACHE_PREFIX}${encodeURIComponent(userId)}`,
  );
  if (!raw) return null;

  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('Saved chat list is invalid.');
  return parsed as T[];
}

export async function cacheConversations<T>(
  userId: string,
  conversations: readonly T[],
): Promise<void> {
  await AsyncStorage.setItem(
    `${CONVERSATION_CACHE_PREFIX}${encodeURIComponent(userId)}`,
    JSON.stringify(conversations),
  );
}
