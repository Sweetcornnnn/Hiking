import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Text,
  TouchableOpacity,
  View,
  StyleSheet,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../../store/authStore';
import { Alert } from 'react-native';
import { managerService } from '../../services/managerService';
import Toast, { type ToastHandle } from '../Toast';
import {
  fetchSakagramPosts,
  getCachedSakagramPosts,
  getPendingSakagramLikeIds,
  subscribeToSakagramSync,
  toggleJournalLike,
  type SakagramPost,
} from '../../services/sakagramService';
import SakagramPostCard from './SakagramPostCard';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';

const POSTS_PER_PAGE = 3;

interface Props {
  viewpointId: string;
  viewpointName?: string;
  mountainName?: string;
  mountainId?: string;
  focused?: boolean;
  fullWidth?: boolean;
  /** Set when the screen's footer provides the add-photo action. */
  hideAddButton?: boolean;
  onPressAuthor?: (userId: string) => void;
}

export default function SakagramSection({
  viewpointId,
  viewpointName,
  mountainName,
  mountainId,
  focused = false,
  fullWidth = false,
  hideAddButton = false,
  onPressAuthor,
}: Props) {
  const router = useRouter();
  const colors = useThemeStore((state) => state.colors);
  const s = useMemo(() => makeStyles(focused, colors), [focused, colors]);
  const currentUserId = useAuthStore((state) => state.user?.id ?? null);
  const isManager = useAuthStore((state) => state.profile?.role === 'manager');
  const [posts, setPosts] = useState<SakagramPost[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [likeError, setLikeError] = useState<string | null>(null);
  const [pendingLikeIds, setPendingLikeIds] = useState<Set<string>>(new Set());
  const [queuedLikeIds, setQueuedLikeIds] = useState<Set<string>>(new Set());
  const [visiblePostCount, setVisiblePostCount] = useState(POSTS_PER_PAGE);
  const [reloadKey, setReloadKey] = useState(0);
  const [canModerate, setCanModerate] = useState(false);
  const toastRef = useRef<ToastHandle>(null);
  const cachedFeedIdentity = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    const feedIdentity = `${mountainId ? `mountain:${mountainId}` : `viewpoint:${viewpointId}`}:${currentUserId ?? 'anonymous'}`;
    const readCache = cachedFeedIdentity.current !== feedIdentity;
    if (readCache) {
      setPosts([]);
      setQueuedLikeIds(new Set());
      setVisiblePostCount(POSTS_PER_PAGE);
    }
    setIsLoading(true);
    setLoadError(null);

    void (async () => {
      if (readCache) {
        try {
          const cachedPosts = await getCachedSakagramPosts(viewpointId, currentUserId, mountainId);
          if (active && cachedPosts?.length) {
            setPosts(cachedPosts);
            setIsLoading(false);
          }
        } catch (error) {
          console.warn('[Sakagram] Unable to read cached feed:', error);
        } finally {
          if (active) cachedFeedIdentity.current = feedIdentity;
        }
      }

      if (!active) return;

      try {
        const nextPosts = await fetchSakagramPosts(viewpointId, currentUserId, mountainId);
        if (active) setPosts(nextPosts);

        if (currentUserId) {
          try {
            const ids = await getPendingSakagramLikeIds(currentUserId);
            if (active) setQueuedLikeIds(new Set(ids));
          } catch (error) {
            console.warn('[Sakagram] Unable to load pending like state:', error);
          }
        } else if (active) {
          setQueuedLikeIds(new Set());
        }
      } catch (error: unknown) {
        if (active) {
          setLoadError(error instanceof Error ? error.message : 'Unable to load Sakagram.');
        }
      } finally {
        if (active) setIsLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [viewpointId, currentUserId, mountainId, reloadKey]);

  useEffect(() => {
    let active = true;
    if (!isManager || !currentUserId || !mountainId) {
      setCanModerate(false);
      return () => { active = false; };
    }
    void managerService.isAssignedToMountain(currentUserId, mountainId)
      .then((assigned) => { if (active) setCanModerate(assigned); })
      .catch((error: unknown) => {
        console.warn('[Sakagram] Unable to verify moderation assignment:', error);
        if (active) setCanModerate(false);
      });
    return () => { active = false; };
  }, [currentUserId, isManager, mountainId]);

  const handleRemovePost = (postId: string) => {
    Alert.alert('Remove Sakagram post?', 'This removes the post and all of its photos from this mountain feed. Administrators will be notified.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          void managerService.removeSakagramPost(postId)
            .then(() => {
              setPosts((current) => current.filter((post) => post.id !== postId));
              toastRef.current?.show({
                type: 'success',
                title: 'Post removed',
                message: 'The Sakagram post was removed.',
              });
            })
            .catch((error: unknown) => {
              toastRef.current?.show({
                type: 'error',
                title: 'Could not remove post',
                message: error instanceof Error ? error.message : 'Unable to remove post.',
              });
            });
        },
      },
    ]);
  };

  useEffect(() => subscribeToSakagramSync(() => {
    setReloadKey((value) => value + 1);
  }), []);

  const handleAddPhoto = () => {
    if (!currentUserId) {
      router.replace('/Login');
      return;
    }
    router.push({
      pathname: '/journal',
      params: mountainId
        ? { viewpointId, mountainId, newEntry: '1', fromSakagram: '1' }
        : { viewpointId, newEntry: '1', fromSakagram: '1' },
    });
  };

  const handleToggleLike = async (postId: string, liked: boolean) => {
    if (!currentUserId) {
      router.replace('/Login');
      return;
    }

    const previousPost = posts.find((post) => post.id === postId);
    if (!previousPost || pendingLikeIds.has(postId)) return;

    setLikeError(null);
    setPendingLikeIds((current) => new Set(current).add(postId));
    setPosts((current) => current.map((post) => (
      post.id === postId
        ? {
            ...post,
            likeCount: Math.max(0, post.likeCount + (liked ? 1 : -1)),
            likedByMe: liked,
          }
        : post
    )));

    try {
      await toggleJournalLike(postId, liked);
      const pendingIds = await getPendingSakagramLikeIds(currentUserId);
      setQueuedLikeIds(new Set(pendingIds));
    } catch (error: unknown) {
      setPosts((current) => current.map((post) => (
        post.id === postId
          ? {
              ...post,
              likeCount: previousPost.likeCount,
              likedByMe: previousPost.likedByMe,
            }
          : post
      )));
      setLikeError(error instanceof Error ? error.message : 'Unable to update like.');
    } finally {
      setPendingLikeIds((current) => {
        const next = new Set(current);
        next.delete(postId);
        return next;
      });
    }
  };

  return (
    <View style={s.section}>
      <View style={s.header}>
        <View style={s.trailRow}>
          <View style={s.trailLine} />
          <View style={s.logoMark}>
            <Ionicons name="footsteps" size={focused ? 26 : 22} color={colors.background} />
          </View>
          <View style={s.trailLine} />
        </View>
        <View style={s.headerCopy}>
          <Text style={s.brand}>SAKAGRAM</Text>
          <Text style={s.title}>Hikers were here</Text>
          <View style={s.headerRule}>
            <View style={s.headerRuleAccent} />
          </View>
          <Text style={s.subtitle}>
            Stories and views from {mountainId ? mountainName || 'this mountain' : viewpointName || 'this stop'}
          </Text>
        </View>
      </View>

      {likeError && <Text style={s.inlineError}>{likeError}</Text>}
      {loadError && posts.length > 0 && (
        <Text style={s.inlineError}>Showing saved posts. {loadError}</Text>
      )}

      {isLoading && posts.length === 0 ? (
        <View accessibilityLabel="Loading Sakagram posts">
          {[0, 1].map((item) => (
            <View key={item} style={s.skeleton}>
              <View style={s.skeletonAuthor}>
                <View style={s.skeletonAvatar} />
                <View style={s.skeletonText} />
              </View>
              <View style={s.skeletonPhoto} />
              <View style={s.skeletonTextWide} />
            </View>
          ))}
        </View>
      ) : loadError && posts.length === 0 ? (
        <View style={s.messageState}>
          <Ionicons name="cloud-offline-outline" size={22} color={colors.textMuted} />
          <Text style={s.messageText}>{loadError}</Text>
          <TouchableOpacity
            onPress={() => setReloadKey((value) => value + 1)}
            style={s.retryButton}
            accessibilityRole="button"
          >
            <Ionicons name="refresh-outline" size={13} color={colors.accent} />
            <Text style={s.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : posts.length === 0 ? (
        <View style={s.messageState}>
          <View style={s.emptyIcon}>
            <Ionicons name="footsteps" size={18} color={colors.accent} />
          </View>
          <Text style={s.emptyTitle}>No footprints here yet</Text>
          <Text style={s.messageText}>
            Be the first hiker to share a view from this stop.
          </Text>
        </View>
      ) : (
        <View>
          {posts.slice(0, visiblePostCount).map((post) => (
            <SakagramPostCard
              key={post.id}
              post={post}
              onToggleLike={handleToggleLike}
              onRemove={canModerate ? handleRemovePost : undefined}
              onPressAuthor={onPressAuthor}
              isLikePending={pendingLikeIds.has(post.id)}
              isLikeQueued={queuedLikeIds.has(post.id)}
              isOwnPost={post.user_id === currentUserId}
              locationLabel={viewpointName}
              focused={focused}
              fullWidth={fullWidth}
            />
          ))}
          {visiblePostCount < posts.length && (
            <TouchableOpacity
              onPress={() => setVisiblePostCount((count) => Math.min(count + POSTS_PER_PAGE, posts.length))}
              style={s.loadMoreButton}
              accessibilityRole="button"
              accessibilityLabel="Load more Sakagram posts"
            >
              <Text style={s.loadMoreText}>Keep exploring</Text>
              <Ionicons name="chevron-down" size={14} color={colors.accent} />
            </TouchableOpacity>
          )}
        </View>
      )}
      <Toast ref={toastRef} />
    </View>
  );
}

function makeStyles(focused: boolean, colors: AppThemeColors) {
  const f = (n: number) => Math.round(n * (focused ? 1.3 : 1));

  return StyleSheet.create({
    section: { marginHorizontal: 2, marginTop: 14, marginBottom: 4 },
    header: { alignItems: 'center', marginTop: f(10), marginBottom: f(20) },
    trailRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', gap: 12 },
    trailLine: { flex: 1, height: 2, borderRadius: 1, backgroundColor: colors.accentBorder },
    logoMark: { width: f(48), height: f(48), alignItems: 'center', justifyContent: 'center', borderRadius: f(24), backgroundColor: colors.accent, transform: [{ rotate: '-10deg' }] },
    headerCopy: { width: '100%', alignItems: 'center', paddingHorizontal: 18, marginTop: 12 },
    brand: { color: colors.accent, fontSize: f(11), fontWeight: '900', letterSpacing: 2.4, marginBottom: 3 },
    title: { color: colors.text, fontSize: f(27), lineHeight: f(31), fontWeight: '900', textAlign: 'center', letterSpacing: -0.4 },
    headerRule: { width: 86, height: 2, backgroundColor: colors.accentBorder, marginTop: 8, marginBottom: 7, overflow: 'hidden' },
    headerRuleAccent: { width: 28, height: 2, backgroundColor: colors.accent },
    subtitle: { maxWidth: 280, color: colors.textMuted, fontSize: f(12), lineHeight: f(17), textAlign: 'center' },
    addButton: { minHeight: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 10, paddingHorizontal: f(11), borderRadius: 999, backgroundColor: colors.accent },
    addButtonText: { color: colors.background, fontSize: f(10), fontWeight: '800' },
    inlineError: { color: colors.danger, fontSize: f(10), lineHeight: f(15), marginBottom: 8 },
    skeleton: { marginBottom: f(22) },
    skeletonAuthor: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
    skeletonAvatar: { width: f(32), height: f(32), borderRadius: f(16), backgroundColor: colors.surfaceAlt },
    skeletonText: { width: '42%', height: 9, borderRadius: 5, backgroundColor: colors.surfaceAlt },
    skeletonPhoto: { width: '100%', aspectRatio: 1, maxHeight: 260, borderRadius: 8, backgroundColor: colors.surfaceAlt },
    skeletonTextWide: { width: '72%', height: 9, borderRadius: 5, marginTop: 9, backgroundColor: colors.surfaceAlt },
    messageState: { alignItems: 'center', justifyContent: 'center', paddingVertical: f(22), paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.border, gap: 6 },
    emptyIcon: { width: f(40), height: f(40), alignItems: 'center', justifyContent: 'center', borderRadius: f(20), backgroundColor: colors.surfaceSubtle, borderWidth: 1.5, borderColor: colors.accentBorder },
    emptyTitle: { color: colors.text, fontSize: f(11), fontWeight: '700' },
    messageText: { color: colors.textMuted, fontSize: f(10), lineHeight: f(15), textAlign: 'center' },
    retryButton: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 5, marginTop: 2 },
    retryText: { color: colors.accent, fontSize: f(10), fontWeight: '700' },
    loadMoreButton: {
      minHeight: f(36),
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      marginHorizontal: -2,
      marginBottom: f(16),
      borderTopWidth: 1,
      borderBottomWidth: 1,
      borderColor: colors.border,
    },
    loadMoreText: { color: colors.accent, fontSize: f(10), fontWeight: '700' },
  });
}