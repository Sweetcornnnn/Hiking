import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Image as NativeImage,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image as ExpoImage } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import type { SakagramPost } from '../../services/sakagramService';
import { FULLSCREEN_MODAL_PROPS, ModalScrim } from '../ModalScrim';
import {
  ACCENT_GOLD,
  BG_AVATAR,
  BG_GOLD_TINT,
  BORDER_GOLD_SOFT,
  BORDER_SUBTLE,
  RADIUS_BTN,
  TEXT_DANGER,
  TEXT_FAINT,
  TEXT_MUTED,
  TEXT_PRIMARY,
  TEXT_SECONDARY,
} from '../../theme/designTokens';

interface Props {
  post: SakagramPost;
  onToggleLike: (id: string, liked: boolean) => void | Promise<void>;
  onRemove?: (id: string) => void;
  onPressAuthor?: (userId: string) => void;
  isLikePending?: boolean;
  isLikeQueued?: boolean;
  isOwnPost: boolean;
  locationLabel?: string;
  focused?: boolean;
  fullWidth?: boolean;
}

const DOUBLE_TAP_MS = 300;
const LONG_CAPTION_CHARS = 90;
const VIEWER_HEADER_HEIGHT = 46;
const VIEWER_ASPECT_RATIO = 16 / 9;
const VIEWER_RADIUS = 12;

export default function SakagramPostCard({
  post,
  onToggleLike,
  onRemove,
  onPressAuthor,
  isLikePending = false,
  isLikeQueued = false,
  isOwnPost,
  locationLabel,
  focused = false,
  fullWidth = false,
}: Props) {
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const s = useMemo(() => makeStyles(focused), [focused]);

  const [avatarFailed, setAvatarFailed] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [viewerVisible, setViewerVisible] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [viewerSize, setViewerSize] = useState({ width: 0, height: 0 });
  const lastTap = useRef({ time: 0, index: -1 });
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const viewerPagerRef = useRef<ScrollView | null>(null);
  const heartAnim = useRef(new Animated.Value(0)).current;

  const initials = getInitials(post.authorName);
  const images = useMemo(
    () =>
      (Array.isArray(post.images) ? post.images : [])
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0),
    [post.images],
  );
  const isMulti = images.length > 1;
  const photoMaxHeight = windowHeight * 0.49;
  const hasLongCaption = (post.content?.length ?? 0) > LONG_CAPTION_CHARS;
  const maxViewerWidth = Math.max(1, Math.min(windowWidth - insets.left - insets.right - 32, 720));
  const maxViewerHeight = Math.max(
    1,
    Math.min(windowHeight - insets.top - insets.bottom - 48 - VIEWER_HEADER_HEIGHT, 760),
  );
  const viewerWidth = Math.min(maxViewerWidth, maxViewerHeight * VIEWER_ASPECT_RATIO);
  const viewerHeight = viewerWidth / VIEWER_ASPECT_RATIO;

  useEffect(() => () => {
    if (tapTimer.current) clearTimeout(tapTimer.current);
  }, []);

  useEffect(() => {
    if (!viewerVisible || viewerSize.width <= 0) return;
    const frame = requestAnimationFrame(() => {
      viewerPagerRef.current?.scrollTo({ x: viewerIndex * viewerSize.width, animated: false });
    });
    return () => cancelAnimationFrame(frame);
  }, [viewerIndex, viewerSize.width, viewerVisible]);

  const popHeart = () => {
    heartAnim.setValue(0);
    Animated.sequence([
      Animated.spring(heartAnim, { toValue: 1, friction: 5, tension: 120, useNativeDriver: true }),
      Animated.delay(250),
      Animated.timing(heartAnim, { toValue: 0, duration: 200, useNativeDriver: true }),
    ]).start();
  };

  const handlePhotoPress = (index: number) => {
    const now = Date.now();
    if (
      now - lastTap.current.time < DOUBLE_TAP_MS &&
      index === lastTap.current.index
    ) {
      if (tapTimer.current) clearTimeout(tapTimer.current);
      tapTimer.current = null;
      lastTap.current = { time: 0, index: -1 };
      popHeart();
      if (!post.likedByMe && !isLikePending) {
        void onToggleLike(post.id, true);
      }
    } else {
      if (tapTimer.current) clearTimeout(tapTimer.current);
      lastTap.current = { time: now, index };
      tapTimer.current = setTimeout(() => {
        tapTimer.current = null;
        lastTap.current = { time: 0, index: -1 };
        setViewerIndex(index);
        setViewerVisible(true);
      }, DOUBLE_TAP_MS);
    }
  };

  const pressRef = useRef(handlePhotoPress);
  pressRef.current = handlePhotoPress;
  const stablePhotoPress = useCallback((index: number) => pressRef.current(index), []);

  return (
    <View style={s.card}>
      <View style={s.headerRow}>
        <TouchableOpacity
          onPress={() => onPressAuthor?.(post.user_id)}
          disabled={!onPressAuthor}
          style={s.authorRow}
          accessibilityRole={onPressAuthor ? 'button' : undefined}
          accessibilityLabel={onPressAuthor ? `View ${post.authorName}'s profile` : undefined}
        >
          <View style={s.avatarRing}>
            <View style={s.avatar}>
              {post.authorAvatarUrl && !avatarFailed ? (
                <NativeImage
                  source={{ uri: post.authorAvatarUrl }}
                  style={s.avatarImage}
                  onError={() => setAvatarFailed(true)}
                />
              ) : (
                <Text style={s.avatarInitials}>{initials}</Text>
              )}
            </View>
          </View>
          <View style={s.authorText}>
            <Text style={s.authorName} numberOfLines={1}>{post.authorName}</Text>
            {!!locationLabel && (
              <Text style={s.location} numberOfLines={1}>{locationLabel}</Text>
            )}
          </View>
        </TouchableOpacity>

        {onRemove && (
          <Pressable
            onPress={() => onRemove(post.id)}
            style={[s.likeButton, s.deleteButton]}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Remove inappropriate Sakagram post"
          >
            <Ionicons name="trash-outline" size={focused ? 23 : 18} color={TEXT_DANGER} />
          </Pressable>
        )}
      </View>

      {images.length === 0 || (!isMulti && photoFailed) ? (
        <View style={[s.photoPlaceholder, fullWidth && carouselStyles.fullBleed, { maxHeight: photoMaxHeight }]}>
          <Ionicons name="camera-outline" size={focused ? 54 : 41} color={TEXT_MUTED} />
          <Text style={s.placeholderText}>
            {isOwnPost ? 'You forgot to pack a photo, trailblazer.' : 'This hiker forgot to pack a photo.'}
          </Text>
        </View>
      ) : (
        <View style={fullWidth && carouselStyles.fullBleed}>
          {isMulti ? (
            <ImageCarousel
              images={images}
              authorName={post.authorName}
              maxHeight={photoMaxHeight}
              fallbackWidth={windowWidth - 40}
              fullWidth={fullWidth}
              onPressImage={stablePhotoPress}
              onIndexChange={setActiveIndex}
              radius={fullWidth ? 0 : s.carouselRadius.borderRadius}
            />
          ) : (
            <SingleImage
              uri={images[0]}
              authorName={post.authorName}
              maxHeight={photoMaxHeight}
              fallbackWidth={windowWidth - 40}
              fullWidth={fullWidth}
              onPress={() => stablePhotoPress(0)}
              onError={() => setPhotoFailed(true)}
              radius={fullWidth ? 0 : s.carouselRadius.borderRadius}
            />
          )}

          {isMulti && (
            <View style={s.counter} pointerEvents="none">
              <Text style={s.counterText}>{activeIndex + 1}/{images.length}</Text>
            </View>
          )}

          <Animated.View
            pointerEvents="none"
            style={[
              s.heartBurst,
              {
                opacity: heartAnim,
                transform: [{
                  scale: heartAnim.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1.1] }),
                }],
              },
            ]}
          >
            <Ionicons name="heart" size={focused ? 96 : 72} color="#FFFFFF" />
          </Animated.View>
        </View>
      )}

      {isMulti && (
        <View style={s.dots} pointerEvents="none">
          {images.map((_, i) => (
            <View key={i} style={[s.dot, i === activeIndex && s.dotActive]} />
          ))}
        </View>
      )}

      <View style={s.postDetails}>
        <Pressable
          onPress={() => void onToggleLike(post.id, !post.likedByMe)}
          disabled={isLikePending}
          style={s.likeButton}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={post.likedByMe ? 'Unlike post' : 'Like post'}
          accessibilityState={{ selected: post.likedByMe, disabled: isLikePending }}
        >
          <Ionicons
            name={post.likedByMe ? 'heart' : 'heart-outline'}
            size={focused ? 28 : 22}
            color={post.likedByMe ? TEXT_DANGER : TEXT_PRIMARY}
          />
        </Pressable>
        <Text style={s.likes} accessibilityLabel={`${post.likeCount} likes`}>
          {post.likeCount}
        </Text>
      </View>
      {isLikeQueued ? <Text style={s.pendingSync}>Like saved; waiting to sync</Text> : null}

      {!!post.content && (
        <Text style={s.caption} numberOfLines={expanded ? undefined : 2}>
          {post.content}
        </Text>
      )}
      {hasLongCaption && !expanded && (
        <TouchableOpacity
          onPress={() => setExpanded(true)}
          accessibilityRole="button"
          accessibilityLabel="Show full caption"
        >
          <Text style={s.more}>more</Text>
        </TouchableOpacity>
      )}

      <Text style={s.timestamp}>{formatRelativeTime(post.created_at)}</Text>

      <Modal
        {...FULLSCREEN_MODAL_PROPS}
        visible={viewerVisible}
        animationType="fade"
        onRequestClose={() => setViewerVisible(false)}
      >
        <View style={viewerStyles.root}>
          <ModalScrim color="rgba(4,8,13,0.82)" />
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setViewerVisible(false)}
            accessible={false}
          />
          <View style={[viewerStyles.card, { width: viewerWidth, height: viewerHeight + VIEWER_HEADER_HEIGHT }]}>
            <View style={viewerStyles.header}>
              <View style={viewerStyles.headerInfo}>
                <Text style={viewerStyles.title} numberOfLines={1}>
                  {post.title || 'Photo'}
                </Text>
              </View>
              <View style={viewerStyles.headerActions}>
                <View
                  style={viewerStyles.counter}
                  accessibilityLabel={`Image ${viewerIndex + 1} of ${images.length}`}
                >
                  <Text style={viewerStyles.counterText}>
                    {viewerIndex + 1} of {images.length}
                  </Text>
                </View>
              </View>
            </View>
            <View
              style={viewerStyles.imageArea}
              onLayout={(event) => {
                const { width, height } = event.nativeEvent.layout;
                setViewerSize({ width, height });
              }}
            >
              <ScrollView
                ref={viewerPagerRef}
                style={viewerStyles.pager}
                horizontal
                pagingEnabled
                decelerationRate="fast"
                scrollEnabled={images.length > 1}
                bounces={false}
                showsHorizontalScrollIndicator={false}
                onMomentumScrollEnd={(event) => {
                  if (viewerSize.width > 0) {
                    setViewerIndex(Math.round(event.nativeEvent.contentOffset.x / viewerSize.width));
                  }
                }}
              >
                {images.map((uri, index) => (
                  <View
                    key={`${uri}-${index}`}
                    style={[viewerStyles.imagePage, { width: viewerSize.width, height: viewerSize.height }]}
                  >
                    <ExpoImage
                      source={{ uri }}
                      contentFit="cover"
                      style={viewerStyles.image}
                    />
                  </View>
                ))}
              </ScrollView>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const ITEM_WIDTH_RATIO = 0.84;

function SingleImage({
  uri,
  authorName,
  maxHeight,
  fallbackWidth,
  fullWidth,
  onPress,
  onError,
  radius,
}: {
  uri: string;
  authorName: string;
  maxHeight: number;
  fallbackWidth: number;
  fullWidth: boolean;
  onPress: () => void;
  onError: () => void;
  radius: number;
}) {
  const [containerWidth, setContainerWidth] = useState(0);
  const [ratio, setRatio] = useState<number | null>(null);

  const effectiveWidth = containerWidth > 0 ? containerWidth : fallbackWidth;
  const ratioSafe = ratio ?? 1;
  const width = effectiveWidth * (fullWidth ? 1 : ITEM_WIDTH_RATIO);
  const height = Math.min(width / ratioSafe, maxHeight);

  return (
    <View
      style={carouselStyles.singleWrap}
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0 && Math.abs(w - containerWidth) > 1) setContainerWidth(w);
      }}
    >
      <Pressable
        onPress={onPress}
        accessibilityRole="imagebutton"
        accessibilityLabel={`Photo shared by ${authorName}. Tap to view, double tap to like.`}
      >
        <ExpoImage
          source={{ uri }}
          style={{ width, height, borderRadius: radius, backgroundColor: BG_AVATAR }}
          contentFit="cover"
          transition={0}
          cachePolicy="memory-disk"
          onLoad={(e) => {
            const { width: w, height: h } = e.source;
            if (w > 0 && h > 0) setRatio(w / h);
          }}
          onError={onError}
        />
      </Pressable>
    </View>
  );
}

const ITEM_GAP = 8;
const SIDE_SCALE = 0.78;
const SIDE_OPACITY = 0.35;

const ImageCarousel = memo(function ImageCarousel({
  images,
  authorName,
  maxHeight,
  fallbackWidth,
  fullWidth,
  onPressImage,
  onIndexChange,
  radius,
}: {
  images: string[];
  authorName: string;
  maxHeight: number;
  fallbackWidth: number;
  fullWidth: boolean;
  onPressImage: (index: number) => void;
  onIndexChange: (index: number) => void;
  radius: number;
}) {
  const [containerWidth, setContainerWidth] = useState(0);
  const [failed, setFailed] = useState<Set<number>>(new Set());
  const scrollX = useRef(new Animated.Value(0)).current;
  const lastIndex = useRef(0);

  const effectiveWidth = containerWidth > 0 ? containerWidth : fallbackWidth;
  const itemWidth = effectiveWidth * (fullWidth ? 1 : ITEM_WIDTH_RATIO);
  const itemHeight = Math.min(itemWidth, maxHeight);
  const stride = itemWidth + ITEM_GAP;
  const sidePad = (effectiveWidth - itemWidth) / 2;
  const lastItem = images.length - 1;

  const handleScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
        useNativeDriver: true,
        listener: (e: any) => {
          if (stride <= 0) return;
          const index = Math.max(
            0,
            Math.min(lastItem, Math.round(e.nativeEvent.contentOffset.x / stride)),
          );
          if (index !== lastIndex.current) {
            lastIndex.current = index;
            onIndexChange(index);
          }
        },
      }),
    [scrollX, stride, lastItem, onIndexChange],
  );

  return (
    <View
      style={{ width: '100%', height: itemHeight }}
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0 && Math.abs(w - containerWidth) > 1) setContainerWidth(w);
      }}
    >
      <Animated.FlatList
        data={images}
        horizontal
        keyExtractor={(uri, i) => `${uri}-${i}`}
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        bounces={false}
        nestedScrollEnabled
        removeClippedSubviews={false}
        initialNumToRender={Math.min(images.length, 2)}
        maxToRenderPerBatch={2}
        windowSize={3}
        snapToInterval={stride}
        snapToAlignment="start"
        contentContainerStyle={{ paddingHorizontal: sidePad }}
        getItemLayout={(_, index) => ({ length: stride, offset: stride * index, index })}
        scrollEventThrottle={16}
        onScroll={handleScroll}
        renderItem={({ item, index }) => {
          const inputRange = [(index - 1) * stride, index * stride, (index + 1) * stride];
          const scale = scrollX.interpolate({
            inputRange,
            outputRange: [SIDE_SCALE, 1, SIDE_SCALE],
            extrapolate: 'clamp',
          });
          const opacity = scrollX.interpolate({
            inputRange,
            outputRange: [SIDE_OPACITY, 1, SIDE_OPACITY],
            extrapolate: 'clamp',
          });

          return (
            <Animated.View
              style={{
                width: itemWidth,
                height: itemHeight,
                marginRight: index === lastItem ? 0 : ITEM_GAP,
                transform: [{ scale }],
                opacity,
              }}
            >
              <Pressable
                onPress={() => onPressImage(index)}
                style={{ flex: 1 }}
                accessibilityRole="imagebutton"
                accessibilityLabel={`Photo ${index + 1} of ${images.length} shared by ${authorName}. Tap to view, double tap to like.`}
              >
                {failed.has(index) ? (
                  <View style={[carouselStyles.fallback, { borderRadius: radius }]}>
                    <Ionicons name="image-outline" size={24} color={TEXT_MUTED} />
                  </View>
                ) : (
                  <ExpoImage
                    source={{ uri: item }}
                    style={{ flex: 1, borderRadius: radius, backgroundColor: BG_AVATAR }}
                    contentFit="cover"
                    transition={0}
                    cachePolicy="memory-disk"
                    onError={() =>
                      setFailed((current) => new Set(current).add(index))
                    }
                  />
                )}
              </Pressable>
            </Animated.View>
          );
        }}
      />
    </View>
  );
});

const carouselStyles = StyleSheet.create({
  fallback: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: BG_AVATAR },
  fullBleed: { marginHorizontal: -8 },
  singleWrap: { width: '100%', alignItems: 'center' },
});

const viewerStyles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  card: { overflow: 'hidden', borderRadius: VIEWER_RADIUS, borderWidth: 1, borderColor: BORDER_SUBTLE, backgroundColor: '#05080D' },
  header: { height: VIEWER_HEADER_HEIGHT, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: BG_AVATAR, borderBottomWidth: 1, borderBottomColor: BORDER_SUBTLE },
  headerInfo: { flex: 1, minWidth: 0, gap: 3 },
  title: { color: TEXT_PRIMARY, fontSize: 13, fontWeight: '800' },
  subtitle: { color: TEXT_MUTED, fontSize: 10, lineHeight: 13 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  counter: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: BG_GOLD_TINT, borderWidth: 1, borderColor: BORDER_GOLD_SOFT },
  counterText: { color: ACCENT_GOLD, fontSize: 10, fontWeight: '700' },
  imageArea: { flex: 1, width: '100%', overflow: 'hidden', borderBottomLeftRadius: VIEWER_RADIUS, borderBottomRightRadius: VIEWER_RADIUS, backgroundColor: '#000000' },
  pager: { flex: 1, overflow: 'hidden', borderBottomLeftRadius: VIEWER_RADIUS, borderBottomRightRadius: VIEWER_RADIUS },
  imagePage: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderBottomLeftRadius: VIEWER_RADIUS, borderBottomRightRadius: VIEWER_RADIUS },
  image: { width: '100%', height: '100%', borderBottomLeftRadius: VIEWER_RADIUS, borderBottomRightRadius: VIEWER_RADIUS },
});

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((part) => part[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'H';
}

function formatRelativeTime(value: string): string {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return '';

  const elapsed = Math.max(0, Date.now() - timestamp);
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString();
}

function makeStyles(focused: boolean) {
  const f = (n: number) => Math.round(n * (focused ? 1.3 : 1));
  const avatarSize = f(30);

  return StyleSheet.create({
    card: { marginBottom: f(22) },
    headerRow: { flexDirection: 'row', alignItems: 'center', gap: f(8), paddingBottom: f(9), minHeight: f(40) },
    authorRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: f(9) },
    avatarRing: { padding: 2, borderRadius: (avatarSize + 8) / 2, borderWidth: 2, borderColor: ACCENT_GOLD },
    avatar: { width: avatarSize, height: avatarSize, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderRadius: avatarSize / 2, backgroundColor: BG_AVATAR, borderWidth: 1, borderColor: BORDER_SUBTLE },
    avatarImage: { width: '100%', height: '100%' },
    avatarInitials: { color: ACCENT_GOLD, fontSize: f(10), fontWeight: '800' },
    authorText: { flex: 1, minWidth: 0 },
    authorName: { color: TEXT_PRIMARY, fontSize: f(11), fontWeight: '700' },
    location: { color: TEXT_SECONDARY, fontSize: f(9), marginTop: 1 },
    photo: { width: '100%', aspectRatio: 1, borderRadius: RADIUS_BTN, backgroundColor: BG_AVATAR },
    photoPlaceholder: { width: '100%', aspectRatio: 1, alignItems: 'center', justifyContent: 'center', gap: 8, transform: [{ translateX: 110 }] },
    placeholderText: { color: TEXT_MUTED, fontSize: f(15), textAlign: 'center' },
    carouselRadius: { borderRadius: f(12) },
    counter: { position: 'absolute', top: f(8), right: f(8), paddingHorizontal: f(8), paddingVertical: f(3), borderRadius: 999, backgroundColor: 'rgba(14,21,32,0.7)' },
    counterText: { color: TEXT_PRIMARY, fontSize: f(9), fontWeight: '700' },
    dots: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingTop: f(10) },
    dot: { width: f(6), height: f(6), borderRadius: f(3), backgroundColor: 'rgba(255,255,255,0.25)' },
    dotActive: { backgroundColor: ACCENT_GOLD },
    heartBurst: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
    postDetails: { flexDirection: 'row', alignItems: 'center', gap: f(7), marginTop: f(7) },
    likeButton: { minWidth: 36, minHeight: 34, alignItems: 'flex-end', justifyContent: 'center' },
    deleteButton: { marginRight: f(14) },
    likes: { color: TEXT_PRIMARY, fontSize: f(10), fontWeight: '800' },
    pendingSync: { color: ACCENT_GOLD, fontSize: f(9), marginTop: 3 },
    caption: { color: TEXT_SECONDARY, fontSize: f(10), lineHeight: f(15), marginTop: f(4) },
    more: { color: TEXT_FAINT, fontSize: f(10), marginTop: 2 },
    timestamp: { color: TEXT_FAINT, fontSize: f(8), letterSpacing: 0.4, textTransform: 'uppercase', marginTop: f(6) },
  });
}