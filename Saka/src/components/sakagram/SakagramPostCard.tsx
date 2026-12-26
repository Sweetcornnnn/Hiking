import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  Image as NativeImage,
  Platform,
  Modal,
  PanResponder,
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
import { FULLSCREEN_MODAL_PROPS } from '../ModalScrim';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';
import ZoomableView from '../ZoomableView';
import { Directory, File, Paths } from 'expo-file-system';
import { Alert } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import Svg, { Circle, Defs, LinearGradient, Path as SvgPath, Rect, Stop, Text as SvgText, TextPath } from 'react-native-svg';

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
const VIEWER_RADIUS = 12;
const SAKA_LOGO = require('../../../assets/images/SakaLogo.png');
type DownloadFrame = 'none' | 'trail' | 'paper';
/** Fixed colours so a shared card looks the same in light and dark mode. */
const CARD_THEMES = {
  trail: { label: 'Midnight', bg: '#06090D', ink: '#F2EDE3', accent: '#D9A441' },
  none: { label: 'Ember', bg: '#140A07', ink: '#FBEADB', accent: '#E8763A' },
  paper: { label: 'Silver', bg: '#0B0C0D', ink: '#F4F4F2', accent: '#B9C4CC' },
} as const;
const CARD_SERIF = Platform.select({ ios: 'Georgia', default: 'serif' });

/** Rubber-stamp postmark: ringed lettering, the logo in one ink, and the hike date. */
function TrailStamp({ size, ink, date }: { size: number; ink: string; date: string }) {
  return (
    <View style={{ width: size, height: size, opacity: 0.92, transform: [{ rotate: '-11deg' }] }}>
      <Svg width={size} height={size} viewBox="0 0 120 120">
        <Defs>
          <SvgPath id="stampTop" d="M 14 60 A 46 46 0 0 1 106 60" />
          <SvgPath id="stampBottom" d="M 7 60 A 53 53 0 0 0 113 60" />
        </Defs>
        <Circle cx="60" cy="60" r="58" fill="rgba(0,0,0,0.28)" stroke={ink} strokeWidth="2.6" strokeDasharray="120 3 64 2 90 4" />
        <Circle cx="60" cy="60" r="41" fill="none" stroke={ink} strokeWidth="1.2" strokeDasharray="70 2 40 3" />
        <SvgText fill={ink} fontSize="10.5" fontWeight="bold" letterSpacing="2" textAnchor="middle">
          <TextPath href="#stampTop" startOffset="50%">SAKA TRAILS</TextPath>
        </SvgText>
        <SvgText fill={ink} fontSize="8.5" fontWeight="bold" letterSpacing="1.2" textAnchor="middle">
          <TextPath href="#stampBottom" startOffset="50%">CENTRAL PANAY</TextPath>
        </SvgText>
        <Circle cx="10" cy="60" r="2" fill={ink} />
        <Circle cx="110" cy="60" r="2" fill={ink} />
        <SvgPath d="M 26 71 H 94 M 26 85 H 94" stroke={ink} strokeWidth="1.3" />
        <SvgText x="60" y="81.5" fill={ink} fontSize="9" fontWeight="bold" textAnchor="middle">{date}</SvgText>
      </Svg>
      <NativeImage
        source={SAKA_LOGO}
        resizeMode="contain"
        style={{ position: 'absolute', left: size * 0.27, top: size * 0.25, width: size * 0.46, height: size * 0.32, tintColor: ink }}
      />
    </View>
  );
}

type ExportSticker = 'logo' | 'title';
type StickerPosition = { x: number; y: number };
type StickerPositions = Record<ExportSticker, StickerPosition>;
type StickerScales = Record<ExportSticker, number>;
type StickerRotations = Record<ExportSticker, number>;

function getTouchDistance(touches: Array<{ pageX: number; pageY: number }>): number {
  if (touches.length < 2) return 0;
  const [first, second] = touches;
  return Math.hypot(second.pageX - first.pageX, second.pageY - first.pageY);
}

function getTouchAngle(touches: Array<{ pageX: number; pageY: number }>): number {
  if (touches.length < 2) return 0;
  const [first, second] = touches;
  return Math.atan2(second.pageY - first.pageY, second.pageX - first.pageX) * 180 / Math.PI;
}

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
}: Props) {
  const colors = useThemeStore((state) => state.colors);
  const viewerStyles = useMemo(() => createViewerStyles(colors), [colors]);
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const s = useMemo(() => makeStyles(focused, colors), [focused, colors]);

  const [avatarFailed, setAvatarFailed] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [viewerVisible, setViewerVisible] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [viewerImageZoomed, setViewerImageZoomed] = useState(false);
  const [downloadCustomizerVisible, setDownloadCustomizerVisible] = useState(false);
  const [isSavingDownload, setIsSavingDownload] = useState(false);
  const [exportImageSize, setExportImageSize] = useState<{ width: number; height: number } | null>(null);
  const [includeLogo, setIncludeLogo] = useState(true);
  const [includeTitle, setIncludeTitle] = useState(true);
  const [downloadFrame, setDownloadFrame] = useState<DownloadFrame>('trail');
  const [stickerPositions, setStickerPositions] = useState<StickerPositions>({
    logo: { x: 0.64, y: 0.04 },
    title: { x: 0.05, y: 0.68 },
  });
  const [stickerScales, setStickerScales] = useState<StickerScales>({
    logo: 1,
    title: 1,
  });
  const [stickerRotations, setStickerRotations] = useState<StickerRotations>({
    logo: 0,
    title: 0,
  });
  const exportCanvasRef = useRef<View>(null);
  const exportCardSize = useRef({ width: 0, height: 0 });
  const exportCanvasSize = useRef({ width: 0, height: 0 });
  const stickerBounds = useRef<Record<ExportSticker, { width: number; height: number }>>({
    logo: { width: 0, height: 0 },
    title: { width: 0, height: 0 },
  });
  const stickerPositionsRef = useRef(stickerPositions);
  const stickerScalesRef = useRef(stickerScales);
  const stickerRotationsRef = useRef(stickerRotations);
  const stickerGestureStart = useRef<Record<ExportSticker, {
    position: StickerPosition;
    scale: number;
    distance: number;
    angle: number;
    rotation: number;
  }>>({
    logo: { position: stickerPositions.logo, scale: 1, distance: 0, angle: 0, rotation: 0 },
    title: { position: stickerPositions.title, scale: 1, distance: 0, angle: 0, rotation: 0 },
  });
  const lastTap = useRef({ time: 0, index: -1 });
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const viewerPagerRef = useRef<FlatList>(null);
  const heartAnim = useRef(new Animated.Value(0)).current;

  const openDownloadCustomizer = () => {
    setExportImageSize(null);
    setDownloadCustomizerVisible(true);
  };

  const savePhoto = async () => {
    const current = images[viewerIndex];
    if (!current || !exportCanvasRef.current || !exportImageSize || isSavingDownload) return;
    setIsSavingDownload(true);
    try {
      const directory = new Directory(Paths.document, 'saka-downloads');
      if (!directory.exists) directory.create({ intermediates: true });
      const card = exportCardSize.current;
      const outputScale = 1600 / Math.max(card.width, card.height, 1);
      const outputWidth = Math.round(card.width * outputScale);
      const outputHeight = Math.round(card.height * outputScale);
      const outputUri = await captureRef(exportCanvasRef.current, {
        format: 'jpg',
        quality: 0.95,
        width: outputWidth,
        height: outputHeight,
      });
      const destination = new File(directory, `saka-trail-card-${Date.now()}.jpg`);
      await new File(outputUri).copy(destination);
      setDownloadCustomizerVisible(false);
      Alert.alert('Downloaded', 'Your trail card was saved in your SAKA downloads.');
    } catch (error) {
      console.warn('[Sakagram] download failed:', error);
      Alert.alert('Download failed', error instanceof Error ? error.message : 'The photo could not be saved.');
    } finally {
      setIsSavingDownload(false);
    }
  };

  const initials = getInitials(post.authorName);
  const images = useMemo(
    () =>
      (Array.isArray(post.images) ? post.images : [])
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0),
    [post.images],
  );
  const isMulti = images.length > 1;
  const photoMaxHeight = windowHeight * 0.49;
  const exportPreviewWidth = Math.min(windowWidth - 48, 420);
  const exportAspectRatio = exportImageSize ? exportImageSize.width / exportImageSize.height : 1;
  const exportPreviewHeight = exportPreviewWidth / exportAspectRatio;
  const exportPreviewScale = Math.min(1, windowHeight * 0.4 / exportPreviewHeight);
  const exportCanvasWidth = exportPreviewWidth * exportPreviewScale;
  const exportCanvasHeight = exportPreviewHeight * exportPreviewScale;
  const exportLogoSize = Math.min(128, Math.max(76, exportCanvasWidth * 0.33));
  const exportLogoHeight = exportLogoSize;
  const cardTheme = CARD_THEMES[downloadFrame];
  const createStickerResponder = useCallback((sticker: ExportSticker) => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, gesture) =>
      gesture.numberActiveTouches > 1 || Math.abs(gesture.dx) + Math.abs(gesture.dy) > 2,
    onPanResponderGrant: (event) => {
      const start = stickerGestureStart.current[sticker];
      start.position = stickerPositionsRef.current[sticker];
      start.scale = stickerScalesRef.current[sticker];
      start.distance = getTouchDistance(event.nativeEvent.touches);
      start.angle = getTouchAngle(event.nativeEvent.touches);
      start.rotation = stickerRotationsRef.current[sticker];
    },
    onPanResponderStart: (event) => {
      if (event.nativeEvent.touches.length < 2) return;
      const start = stickerGestureStart.current[sticker];
      start.position = stickerPositionsRef.current[sticker];
      start.scale = stickerScalesRef.current[sticker];
      start.distance = getTouchDistance(event.nativeEvent.touches);
      start.angle = getTouchAngle(event.nativeEvent.touches);
      start.rotation = stickerRotationsRef.current[sticker];
    },
    onPanResponderMove: (event, gesture) => {
      const start = stickerGestureStart.current[sticker];
      const distance = getTouchDistance(event.nativeEvent.touches);
      if (distance > 0 && start.distance > 0) {
        const scale = Math.max(0.5, Math.min(3, start.scale * distance / start.distance));
        const angleDelta = getTouchAngle(event.nativeEvent.touches) - start.angle;
        const rotation = start.rotation + ((angleDelta + 540) % 360) - 180;
        stickerScalesRef.current = { ...stickerScalesRef.current, [sticker]: scale };
        stickerRotationsRef.current = { ...stickerRotationsRef.current, [sticker]: rotation };
        setStickerScales(stickerScalesRef.current);
        setStickerRotations(stickerRotationsRef.current);
        return;
      }

      const canvas = exportCanvasSize.current;
      const bounds = stickerBounds.current[sticker];
      const scale = stickerScalesRef.current[sticker];
      const logoRightAllowance = sticker === 'logo' ? bounds.width * scale * 0.5 : 0;
      const logoBottomAllowance = sticker === 'logo' ? bounds.height * scale * 0.5 : 0;
      const widthLimit = Math.max(0, canvas.width - bounds.width * scale + logoRightAllowance);
      const heightLimit = Math.max(0, canvas.height - bounds.height * scale + logoBottomAllowance);
      const position = {
        x: widthLimit > 0 ? Math.max(0, Math.min(1, (start.position.x * widthLimit + gesture.dx) / widthLimit)) : 0,
        y: heightLimit > 0 ? Math.max(0, Math.min(1, (start.position.y * heightLimit + gesture.dy) / heightLimit)) : 0,
      };
      stickerPositionsRef.current = { ...stickerPositionsRef.current, [sticker]: position };
      setStickerPositions(stickerPositionsRef.current);
    },
    onPanResponderTerminationRequest: () => false,
  }), []);
  const stickerResponders = useMemo(() => ({
    logo: createStickerResponder('logo'),
    title: createStickerResponder('title'),
  }), [createStickerResponder]);
  const stickerStyle = (sticker: ExportSticker) => {
    const bounds = stickerBounds.current[sticker];
    const scale = stickerScales[sticker];
    const logoRightAllowance = sticker === 'logo' ? bounds.width * scale * 0.5 : 0;
    const logoBottomAllowance = sticker === 'logo' ? bounds.height * scale * 0.5 : 0;
    const widthLimit = Math.max(0, exportCanvasWidth - bounds.width * scale + logoRightAllowance);
    const heightLimit = Math.max(0, exportCanvasHeight - bounds.height * scale + logoBottomAllowance);
    const position = stickerPositions[sticker];
    return {
      left: position.x * widthLimit,
      top: position.y * heightLimit,
      transform: [{ rotate: `${stickerRotations[sticker]}deg` }, { scale }],
    };
  };
  const hasLongCaption = (post.content?.length ?? 0) > LONG_CAPTION_CHARS;
  useEffect(() => () => {
    if (tapTimer.current) clearTimeout(tapTimer.current);
  }, []);

  useEffect(() => {
    if (!viewerVisible) return;
    const frame = requestAnimationFrame(() => {
      viewerPagerRef.current?.scrollToIndex({ index: viewerIndex, animated: false });
    });
    return () => cancelAnimationFrame(frame);
  }, [viewerVisible]);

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
        setViewerImageZoomed(false);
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
            {post.authorAvatarUrl && !avatarFailed ? (
              <NativeImage
                source={{ uri: post.authorAvatarUrl }}
                style={s.avatarImage}
                resizeMode="cover"
                onError={() => setAvatarFailed(true)}
              />
            ) : (
              <Text style={s.avatarInitials}>{initials}</Text>
            )}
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
            <Ionicons name="trash-outline" size={focused ? 23 : 18} color={colors.danger} />
          </Pressable>
        )}
      </View>

      {!!post.title && (
        <Text style={s.postTitle} numberOfLines={2}>
          {post.title}
        </Text>
      )}

      {!!post.content && (
        <Text style={[s.caption, images.length === 0 && s.captionTextOnly]} numberOfLines={expanded ? undefined : 2}>
          {post.content}
        </Text>
      )}
      {images.length === 0 && post.content ? (
        <View style={s.textOnlyAccent} pointerEvents="none">
          <View style={s.textOnlyPin} />
          <View style={s.textOnlyRule} />
        </View>
      ) : null}

      {images.length > 0 && (
        <View style={s.photoFrame}>
          {isMulti ? (
            <SakagramPhotoGrid
              images={images}
              authorName={post.authorName}
              maxHeight={photoMaxHeight}
              fallbackWidth={windowWidth - 40}
              onPressImage={stablePhotoPress}
              radius={s.carouselRadius.borderRadius}
            />
          ) : (
            <SingleImage
              uri={images[0]}
              authorName={post.authorName}
              maxHeight={photoMaxHeight}
              fallbackWidth={windowWidth - 40}
              onPress={() => stablePhotoPress(0)}
              onError={() => setPhotoFailed(true)}
              radius={s.carouselRadius.borderRadius}
            />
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
            <Ionicons name="bonfire" size={focused ? 96 : 72} color={colors.accent} />
          </Animated.View>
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
            name={post.likedByMe ? 'bonfire' : 'bonfire-outline'}
            size={focused ? 28 : 22}
            color={post.likedByMe ? colors.accent : colors.text}
          />
        </Pressable>
        <Text style={s.likes} accessibilityLabel={`${post.likeCount} likes`}>
          {post.likeCount} {post.likeCount === 1 ? 'cheer' : 'cheers'}
        </Text>
      </View>
      {isLikeQueued ? <Text style={s.pendingSync}>Like saved; waiting to sync</Text> : null}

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
      <View style={s.postTrailDivider} pointerEvents="none">
        <View style={s.trailDividerEnd} />
        <View style={s.trailDividerLine} />
        <View style={s.trailDividerPennant}>
          <Ionicons name="trail-sign" size={9} color={colors.background} />
        </View>
        <View style={s.trailDividerLine} />
        <View style={s.trailDividerEnd} />
      </View>

      <Modal
        {...FULLSCREEN_MODAL_PROPS}
        visible={viewerVisible}
        animationType="fade"
        onRequestClose={() => {
          if (downloadCustomizerVisible) setDownloadCustomizerVisible(false);
          else {
            setViewerImageZoomed(false);
            setViewerVisible(false);
          }
        }}
      >
        <View style={[
          viewerStyles.profileViewer,
          { paddingTop: downloadCustomizerVisible ? 0 : insets.top, paddingBottom: 1 },
        ]}>
          {!downloadCustomizerVisible && (
            <View style={viewerStyles.profileTop}>
              <View style={viewerStyles.profileTools}>
                <TouchableOpacity
                  style={viewerStyles.profileTool}
                  onPress={() => {
                    setViewerImageZoomed(false);
                    setViewerVisible(false);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Close photo"
                >
                  <Ionicons name="close" size={24} color={colors.accent} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={viewerStyles.profileTool}
                  onPress={openDownloadCustomizer}
                  accessibilityRole="button"
                  accessibilityLabel="Customize and download photo"
                >
                  <Ionicons name="download-outline" size={22} color={colors.accent} />
                </TouchableOpacity>
              </View>
            </View>
          )}
          {!downloadCustomizerVisible && (
            <FlatList
              ref={viewerPagerRef}
              data={images}
              horizontal
              pagingEnabled
              scrollEnabled={!viewerImageZoomed}
              initialScrollIndex={viewerIndex}
              getItemLayout={(_, i) => ({ length: windowWidth, offset: windowWidth * i, index: i })}
              keyExtractor={(uri, i) => `${uri}-${i}`}
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={(event) => setViewerIndex(Math.round(event.nativeEvent.contentOffset.x / windowWidth))}
              renderItem={({ item }) => (
                <ZoomableView
                  key={item}
                  doubleTapMaxDuration={350}
                  accentColor={colors.accent}
                  onZoomChange={setViewerImageZoomed}
                  style={{ width: windowWidth, flex: 1 }}
                >
                  <ExpoImage source={{ uri: item }} style={{ width: '100%', height: '100%' }} contentFit="contain" />
                </ZoomableView>
              )}
            />
          )}
          {!downloadCustomizerVisible && images.length > 1 ? (
            <FlatList
              horizontal
              data={images}
              keyExtractor={(uri, i) => `thumb-${uri}-${i}`}
              style={viewerStyles.thumbnailList}
              contentContainerStyle={viewerStyles.thumbnailRow}
              showsHorizontalScrollIndicator={false}
              renderItem={({ item, index }) => (
                <TouchableOpacity
                  style={[viewerStyles.thumbnail, index === viewerIndex && { borderColor: colors.accent }]}
                  onPress={() => {
                    setViewerImageZoomed(false);
                    setViewerIndex(index);
                    viewerPagerRef.current?.scrollToIndex({ index, animated: true });
                  }}
                >
                  <ExpoImage source={{ uri: item }} style={viewerStyles.thumbnailImage} contentFit="cover" />
                </TouchableOpacity>
              )}
            />
          ) : null}
          {downloadCustomizerVisible && (
            <View
              style={[
                viewerStyles.customizerOverlay,
                { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 },
              ]}
            >
              <View style={viewerStyles.customizer}>
                <ScrollView
                  style={viewerStyles.customizerScroll}
                  contentContainerStyle={viewerStyles.customizerContent}
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                >
                  <View
                    ref={exportCanvasRef}
                    collapsable={false}
                    onLayout={(event) => {
                      exportCardSize.current = {
                        width: event.nativeEvent.layout.width,
                        height: event.nativeEvent.layout.height,
                      };
                    }}
                    style={[viewerStyles.keepsake, { width: exportCanvasWidth, backgroundColor: cardTheme.bg }]}
                  >
                  <View
                    collapsable={false}
                    onLayout={(event) => {
                      exportCanvasSize.current = {
                        width: event.nativeEvent.layout.width,
                        height: event.nativeEvent.layout.height,
                      };
                    }}
                    style={[viewerStyles.exportCanvas, { width: exportCanvasWidth, height: exportCanvasHeight, overflow: 'hidden' }]}
                  >
                    <ExpoImage
                      source={{ uri: images[viewerIndex] }}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      onLoad={({ source }) => {
                        if (source.width && source.height) {
                          setExportImageSize({ width: source.width, height: source.height });
                        }
                      }}
                    />
                    <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width={exportCanvasWidth} height={exportCanvasHeight}>
                      <Defs>
                        <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
                          <Stop offset="0.55" stopColor={cardTheme.bg} stopOpacity="0" />
                          <Stop offset="1" stopColor={cardTheme.bg} stopOpacity="1" />
                        </LinearGradient>
                      </Defs>
                      <Rect x="0" y="0" width={exportCanvasWidth} height={exportCanvasHeight} fill="url(#fade)" />
                    </Svg>
                    {includeLogo && (
                      <View
                        {...stickerResponders.logo.panHandlers}
                        accessibilityRole="imagebutton"
                        accessibilityLabel="Saka logo sticker. Drag to reposition; pinch and twist to resize and rotate."
                        onLayout={(event) => {
                          stickerBounds.current.logo = {
                            width: event.nativeEvent.layout.width,
                            height: event.nativeEvent.layout.height,
                          };
                        }}
                        style={[
                          viewerStyles.exportLogoSticker,
                          {
                            width: exportLogoSize,
                            height: exportLogoHeight,
                          },
                          stickerStyle('logo'),
                        ]}
                      >
                        <TrailStamp
                          size={exportLogoSize}
                          ink={cardTheme.ink}
                          date={new Date(post.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }).toUpperCase()}
                        />
                      </View>
                    )}
                  </View>
                    <View style={viewerStyles.poster}>
                      {includeTitle && !!post.title && (
                        <Text style={[viewerStyles.posterTitle, { color: cardTheme.ink }]} numberOfLines={3} adjustsFontSizeToFit>
                          {post.title.toUpperCase()}
                        </Text>
                      )}
                      {!!locationLabel && (
                        <Text style={[viewerStyles.posterPlace, { color: cardTheme.accent }]} numberOfLines={1}>{locationLabel}</Text>
                      )}
                      <Text style={[viewerStyles.posterCredit, { color: cardTheme.ink }]} numberOfLines={1}>
                        A SAKA trail story by {post.authorName}
                      </Text>
                    </View>
                  </View>

                  <View style={viewerStyles.choicesCard}>
                    <View style={viewerStyles.choicesHeader}>
                      <View style={viewerStyles.customizerHeading}>
                        <Text style={viewerStyles.customizerTitle}>Your trail card</Text>
                        <Text style={viewerStyles.customizerSubtitle}>Drag the stamp, then pick a style.</Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => setDownloadCustomizerVisible(false)}
                        style={viewerStyles.customizerClose}
                        accessibilityRole="button"
                        accessibilityLabel="Close download options"
                      >
                        <Ionicons name="close" size={22} color={colors.accent} />
                      </TouchableOpacity>
                    </View>
                    <View style={viewerStyles.exportOptions}>
                      <Text style={viewerStyles.optionHeading}>Include</Text>
                      <View style={viewerStyles.includeChoices}>
                        {[
                          { label: 'Stamp', value: includeLogo, setValue: (value: boolean) => setIncludeLogo(value) },
                          {
                            label: 'Title',
                            value: includeTitle,
                            setValue: (value: boolean) => setIncludeTitle(value),
                          },
                        ].map((option) => (
                          <TouchableOpacity
                            key={option.label}
                            onPress={() => option.setValue(!option.value)}
                            style={[
                              viewerStyles.includeChoice,
                              option.value && { borderColor: colors.accent, backgroundColor: colors.accentSubtle },
                            ]}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: option.value }}
                          >
                            <Text style={[
                              viewerStyles.frameChoiceText,
                              option.value && { color: colors.accent },
                            ]}>{option.label}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </View>

                    <View style={viewerStyles.frameOptions}>
                      <Text style={viewerStyles.optionHeading}>Style</Text>
                      <View style={viewerStyles.frameChoices}>
                        {(['trail', 'none', 'paper'] as const).map((value) => [value, CARD_THEMES[value].label] as const).map(([value, label]) => (
                          <TouchableOpacity
                            key={value}
                            onPress={() => setDownloadFrame(value)}
                            style={[
                              viewerStyles.frameChoice,
                              downloadFrame === value && { borderColor: colors.accent, backgroundColor: colors.accentSubtle },
                            ]}
                            accessibilityRole="radio"
                            accessibilityState={{ checked: downloadFrame === value }}
                          >
                            <Text style={[
                              viewerStyles.frameChoiceText,
                              downloadFrame === value && { color: colors.accent },
                            ]}>{label}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </View>

                    <TouchableOpacity
                      onPress={() => void savePhoto()}
                      disabled={!exportImageSize || isSavingDownload}
                      style={[viewerStyles.downloadButton, (!exportImageSize || isSavingDownload) && { opacity: 0.55 }]}
                      accessibilityRole="button"
                    >
                      <Ionicons name="download-outline" size={18} color={colors.background} />
                      <Text style={viewerStyles.downloadButtonText}>{isSavingDownload ? 'Saving…' : 'Download card'}</Text>
                    </TouchableOpacity>
                  </View>
                </ScrollView>
              </View>
            </View>
          )}
        </View>
      </Modal>
    </View>
  );
}

export function SingleImage({
  uri,
  authorName,
  maxHeight,
  fallbackWidth,
  onPress,
  onError,
  radius,
}: {
  uri: string;
  authorName: string;
  maxHeight: number;
  fallbackWidth: number;
  onPress: () => void;
  onError: () => void;
  radius: number;
}) {
  const colors = useThemeStore((state) => state.colors);
  const [containerWidth, setContainerWidth] = useState(0);
  const [ratio, setRatio] = useState<number | null>(null);

  const effectiveWidth = containerWidth > 0 ? containerWidth : fallbackWidth;
  const ratioSafe = ratio ?? 1;
  const unconstrainedHeight = effectiveWidth / ratioSafe;
  const height = Math.min(unconstrainedHeight, maxHeight);
  const width = unconstrainedHeight > maxHeight ? height * ratioSafe : effectiveWidth;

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
          style={{
            width,
            height,
            borderRadius: 0,
            backgroundColor: colors.surfaceAlt,
            borderWidth: 1,
            borderColor: colors.accent,
          }}
          contentFit="contain"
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

export const SakagramPhotoGrid = memo(function SakagramPhotoGrid({
  images,
  authorName,
  maxHeight,
  fallbackWidth,
  onPressImage,
  radius,
}: {
  images: string[];
  authorName: string;
  maxHeight: number;
  fallbackWidth: number;
  onPressImage: (index: number) => void;
  radius: number;
}) {
  const colors = useThemeStore((state) => state.colors);
  const [containerWidth, setContainerWidth] = useState(0);
  const [containerHeight, setContainerHeight] = useState(0);
  const [failed, setFailed] = useState<Set<number>>(new Set());
  const effectiveWidth = containerWidth > 0 ? containerWidth : fallbackWidth;
  const count = images.length;
  const topTileWidth = effectiveWidth / 2;
  const bottomTileWidth = effectiveWidth / 3;
  const topTileHeight = topTileWidth;
  const bottomPhotos = images.slice(2, 5);
  const bottomTileHeight = bottomTileWidth;

  return (
    <View
      style={count >= 5 ? carouselStyles.complexGrid : carouselStyles.grid}
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        const h = e.nativeEvent.layout.height;
        if (w > 0 && Math.abs(w - containerWidth) > 1) setContainerWidth(w);
        if (h > 0 && Math.abs(h - containerHeight) > 1) setContainerHeight(h);
      }}
    >
      {count >= 5 ? (
        <>
          {images.slice(0, 2).map((uri, index) => (
            <PhotoTile
              key={`${uri}-${index}`}
              uri={uri}
              index={index}
              count={count}
              authorName={authorName}
              width={topTileWidth}
              height={topTileHeight}
              radius={radius}
              failed={failed.has(index)}
              onPressImage={onPressImage}
              onError={() => setFailed((current) => new Set(current).add(index))}
              colors={colors}
            />
          ))}
          {bottomPhotos.map((uri, index) => {
            const photoIndex = index + 2;
            const isOverflowTile = photoIndex === 4 && count > 5;
            return (
              <PhotoTile
                key={`${uri}-${photoIndex}`}
                uri={uri}
                index={photoIndex}
                count={count}
                authorName={authorName}
                width={bottomTileWidth}
                height={bottomTileHeight}
                radius={radius}
                failed={failed.has(photoIndex)}
                overflowCount={isOverflowTile ? count - 5 : 0}
                onPressImage={onPressImage}
                onError={() => setFailed((current) => new Set(current).add(photoIndex))}
                colors={colors}
              />
            );
          })}
        </>
      ) : (
        images.map((uri, index) => {
          const tileWidth =
            count === 1
              ? effectiveWidth
              : count === 2 || count === 4
                ? effectiveWidth / 2
                : count === 3 && index === 2
                  ? effectiveWidth
                  : count === 3
                    ? effectiveWidth / 2
                    : effectiveWidth / 3;
          const tileHeight =
            count === 1
              ? undefined
              : count === 2
                ? topTileWidth
                : count === 3
                  ? index === 2
                    ? topTileHeight
                    : topTileWidth
                  : count === 4
                    ? topTileWidth
                    : bottomTileWidth;
          return (
            <PhotoTile
              key={`${uri}-${index}`}
              uri={uri}
              index={index}
              count={count}
              authorName={authorName}
              width={tileWidth}
              height={tileHeight}
              radius={radius}
              failed={failed.has(index)}
              onPressImage={onPressImage}
              onError={() => setFailed((current) => new Set(current).add(index))}
              colors={colors}
            />
          );
        })
      )}
    </View>
  );
});

function PhotoTile({
  uri,
  index,
  count,
  authorName,
  width,
  height,
  radius,
  failed,
  overflowCount = 0,
  onPressImage,
  onError,
  colors,
}: {
  uri: string;
  index: number;
  count: number;
  authorName: string;
  width: number;
  height?: number;
  radius: number;
  failed: boolean;
  overflowCount?: number;
  onPressImage: (index: number) => void;
  onError: () => void;
  colors: AppThemeColors;
}) {
  return (
    <Pressable
      onPress={() => onPressImage(index)}
      style={[
        carouselStyles.gridItem,
        {
          width,
          height,
          backgroundColor: colors.surfaceAlt,
          borderRadius: 0,
          borderWidth: count > 1 ? StyleSheet.hairlineWidth : 1,
          borderColor: colors.accent,
        },
      ]}
      accessibilityRole="imagebutton"
      accessibilityLabel={`Photo ${index + 1} of ${count} shared by ${authorName}. Tap to view, double tap to like.`}
    >
      {failed ? (
        <View style={[carouselStyles.fallback, { borderRadius: 0 }]}>
          <Ionicons name="image-outline" size={24} color={colors.textMuted} />
        </View>
      ) : (
        <ExpoImage
          source={{ uri }}
          style={{ flex: 1, width: '100%', height: '100%', borderRadius: 0 }}
          contentFit={height ? 'cover' : 'contain'}
          transition={0}
          cachePolicy="memory-disk"
          onError={onError}
        />
      )}
      {overflowCount > 0 ? (
        <View style={carouselStyles.overflowOverlay} pointerEvents="none">
          <View style={[carouselStyles.overflowStamp, { borderColor: colors.accent, backgroundColor: colors.surface }]}>
            <Text style={[carouselStyles.overflowText, { color: colors.accent }]}>+{overflowCount}</Text>
            <View style={[carouselStyles.overflowRule, { backgroundColor: colors.accent }]} />
            <Text style={[carouselStyles.overflowLabel, { color: colors.text }]}>MORE TRAIL PHOTOS</Text>
          </View>
        </View>
      ) : null}
    </Pressable>
  );
}

const carouselStyles = StyleSheet.create({
  fallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  fullBleed: { marginHorizontal: -8 },
  singleWrap: { width: '100%', alignItems: 'center' },
  grid: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', overflow: 'hidden' },
  complexGrid: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', overflow: 'hidden' },
  gridItem: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  overflowOverlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(12,10,8,0.62)' },
  overflowStamp: {
    minWidth: 58,
    alignItems: 'center',
    paddingHorizontal: 7,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: '#D6B978',
    backgroundColor: 'rgba(23,19,16,0.92)',
    transform: [{ rotate: '-3deg' }],
  },
  overflowText: { fontSize: 22, lineHeight: 23, fontWeight: '900', letterSpacing: 0.5 },
  overflowRule: { width: 26, height: 1, marginVertical: 2 },
  overflowLabel: { fontSize: 5, fontWeight: '900', letterSpacing: 0.7, textAlign: 'center' },
});

function createViewerStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    root: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
    profileViewer: { flex: 1, backgroundColor: '#000000' },
    profileTop: { height: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', paddingHorizontal: 12, marginBottom: 12 },
    profileTools: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    profileTool: { width: 44, height: 44, position: 'relative', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.accentBorder, marginLeft: -1 },
    thumbnailList: { height: 64, flexGrow: 0, flexShrink: 0, marginTop: 12 },
    thumbnailRow: { height: 64, flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12 },
    thumbnail: { width: 58, height: 58, borderRadius: 6, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent' },
    thumbnailImage: { width: '100%', height: '100%' },
    customizerOverlay: {
      ...StyleSheet.absoluteFillObject,
      zIndex: 2,
      elevation: 2,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 18,
      backgroundColor: 'transparent',
    },
    customizer: {
      width: '100%',
      maxWidth: 460,
      maxHeight: '100%',
      flexShrink: 1,
    },
    choicesCard: {
      width: '100%',
      gap: 12,
      padding: 14,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 14,
    },
    choicesHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    customizerClose: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
    customizerHeading: { flex: 1, gap: 3 },
    customizerTitle: { color: colors.text, fontSize: 19, fontWeight: '800' },
    customizerSubtitle: { color: colors.textMuted, fontSize: 11 },
    customizerScroll: { flexShrink: 1 },
    customizerContent: { width: '100%', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 16, gap: 12 },
    keepsake: { alignSelf: 'center', overflow: 'hidden' },
    poster: { alignItems: 'center', paddingHorizontal: 18, paddingBottom: 20, marginTop: -34, gap: 8 },
    posterTitle: { fontFamily: CARD_SERIF, fontSize: 28, lineHeight: 34, letterSpacing: 4, textAlign: 'center' },
    posterPlace: { fontFamily: CARD_SERIF, fontSize: 13, fontStyle: 'italic', letterSpacing: 1 },
    posterCredit: { fontSize: 9, letterSpacing: 1.5, opacity: 0.7, marginTop: 6 },
    exportCanvas: {
      alignSelf: 'center',
      overflow: 'hidden',
      backgroundColor: '#111111',
      borderRadius: 14,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.3,
      shadowRadius: 12,
      elevation: 8,
    },
    exportInnerFrame: { ...StyleSheet.absoluteFillObject, margin: 6, borderWidth: 1, borderColor: colors.accent },
    exportLogoSticker: { position: 'absolute', zIndex: 5, overflow: 'hidden' },
    exportLogoImage: {
      position: 'absolute',
      width: '135.1%',
      height: '232.6%',
      left: '-17.6%',
      top: '-58.1%',
    },
    exportTitleSticker: {
      position: 'absolute', zIndex: 5, maxWidth: '65%',
      paddingHorizontal: 3, paddingVertical: 2,
    },
    exportTitle: {
      color: '#FFFFFF', fontSize: 14, fontWeight: '800',
      textShadowColor: 'rgba(0,0,0,0.85)', textShadowOffset: { width: 1, height: 1 }, textShadowRadius: 3,
    },
    exportOptions: { width: '100%', gap: 2 },
    optionHeading: { color: colors.text, fontSize: 13, fontWeight: '800', marginBottom: 4 },
    includeChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    includeChoice: {
      minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
      paddingHorizontal: 12, borderWidth: 1, borderColor: colors.borderSubtle,
      borderRadius: 8, backgroundColor: colors.surface,
    },
    frameOptions: { width: '100%' },
    frameChoices: { flexDirection: 'row', gap: 8 },
    frameChoice: {
      flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center',
      borderWidth: 1, borderColor: colors.borderSubtle, borderRadius: 8,
    },
    frameChoiceText: { color: colors.textMuted, fontSize: 11, fontWeight: '700' },
    downloadButton: {
      minHeight: 46, width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
      borderRadius: 10, backgroundColor: colors.accent,
    },
    downloadButtonText: { color: colors.background, fontSize: 13, fontWeight: '800' },
    card: { overflow: 'hidden', borderRadius: VIEWER_RADIUS, borderWidth: 1, borderColor: colors.borderSubtle, backgroundColor: colors.surface },
    header: { height: VIEWER_HEADER_HEIGHT, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: colors.surfaceAlt, borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
    headerInfo: { flex: 1, minWidth: 0, gap: 3 },
    title: { color: colors.text, fontSize: 13, fontWeight: '800' },
    subtitle: { color: colors.textMuted, fontSize: 10, lineHeight: 13 },
    headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    counter: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: colors.accentSubtle, borderWidth: 1, borderColor: colors.accentBorder },
    counterText: { color: colors.accent, fontSize: 10, fontWeight: '700' },
    imageArea: { flex: 1, width: '100%', overflow: 'hidden', borderBottomLeftRadius: VIEWER_RADIUS, borderBottomRightRadius: VIEWER_RADIUS, backgroundColor: colors.background },
    pager: { flex: 1, overflow: 'hidden', borderBottomLeftRadius: VIEWER_RADIUS, borderBottomRightRadius: VIEWER_RADIUS },
    imagePage: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderBottomLeftRadius: VIEWER_RADIUS, borderBottomRightRadius: VIEWER_RADIUS },
    image: { width: '100%', height: '100%', borderBottomLeftRadius: VIEWER_RADIUS, borderBottomRightRadius: VIEWER_RADIUS },
  });
}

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

function makeStyles(focused: boolean, colors: AppThemeColors) {
  const f = (n: number) => Math.round(n * (focused ? 1.3 : 1));
  const avatarSize = f(30);

  return StyleSheet.create({
    card: { marginBottom: 0, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 14, borderBottomWidth: 0, backgroundColor: 'transparent' },
    photoFrame: { paddingHorizontal: 16, overflow: 'hidden', borderRadius: 0, backgroundColor: 'transparent' },
    headerRow: { flexDirection: 'row', alignItems: 'center', gap: f(8), paddingBottom: f(9), minHeight: f(40) },
    authorRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: f(9) },
    avatarRing: { width: avatarSize + 8, height: avatarSize + 8, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 0.9, borderColor: colors.accent, backgroundColor: colors.surfaceAlt, transform: [{ rotate: '-5deg' }] },
    avatar: { width: avatarSize, height: avatarSize, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceAlt },
    avatarImage: { width: '100%', height: '100%' },
    avatarInitials: { color: colors.accent, fontSize: f(10), fontWeight: '800' },
    authorText: { flex: 1, minWidth: 0 },
    authorName: { color: colors.text, fontSize: f(13), fontWeight: '700' },
    location: { color: colors.textSecondary, fontSize: f(9), marginTop: 1 },
    postTitle: { color: colors.accent, fontSize: f(18), lineHeight: f(22), fontWeight: '900', marginBottom: f(2), letterSpacing: 0.2 },
    photo: { width: '100%', aspectRatio: 1, borderRadius: 8, backgroundColor: colors.surfaceAlt },
    photoPlaceholder: { width: '100%', aspectRatio: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 16 },
    placeholderText: { color: colors.textMuted, fontSize: f(15), textAlign: 'center' },
    carouselRadius: { borderRadius: 0 },
    counter: { position: 'absolute', top: f(8), right: f(8), paddingHorizontal: f(8), paddingVertical: f(3), borderRadius: 999, backgroundColor: colors.surfaceAlt },
    counterText: { color: colors.text, fontSize: f(9), fontWeight: '700' },
    dots: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingTop: f(10) },
    dot: { width: f(6), height: f(6), borderRadius: f(3), backgroundColor: colors.textFaint },
    dotActive: { backgroundColor: colors.accent },
    heartBurst: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
    postDetails: { flexDirection: 'row', alignItems: 'center', gap: f(7), marginTop: f(7) },
    likeButton: { minWidth: 36, minHeight: 34, alignItems: 'center', justifyContent: 'center' },
    deleteButton: { marginRight: f(14) },
    likes: { color: colors.text, fontSize: f(12), fontWeight: '800' },
    pendingSync: { color: colors.accent, fontSize: f(9), marginTop: 3 },
    caption: { color: colors.textSecondary, fontSize: f(13), lineHeight: f(19), marginBottom: f(10) },
    captionTextOnly: {
      marginHorizontal: 8,
      marginBottom: 0,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderWidth: 1.5,
      borderColor: colors.accent,
      borderLeftWidth: 5,
      backgroundColor: colors.surface,
      color: colors.text,
      fontStyle: 'italic',
    },
    textOnlyAccent: { height: 14, marginHorizontal: 8, flexDirection: 'row', alignItems: 'center' },
    textOnlyPin: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.accent, marginRight: 5 },
    textOnlyRule: { flex: 1, height: 1, backgroundColor: colors.accentBorder },
    more: { color: colors.textFaint, fontSize: f(10), marginTop: 2 },
    timestamp: { color: colors.textFaint, fontSize: f(8), letterSpacing: 0.4, textTransform: 'uppercase', marginTop: f(6) },
    postTrailDivider: { height: 18, marginTop: 10, flexDirection: 'row', alignItems: 'center' },
    trailDividerEnd: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.accent },
    trailDividerLine: { flex: 1, height: 1.5, backgroundColor: colors.accentBorder },
    trailDividerPennant: {
      width: 20,
      height: 20,
      alignItems: 'center',
      justifyContent: 'center',
      marginHorizontal: 6,
      backgroundColor: colors.accent,
      transform: [{ rotate: '-6deg' }],
    },
  });
}