import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FULLSCREEN_MODAL_PROPS, ModalScrim } from '../ModalScrim';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';

interface SpeciesGalleryProps {
  images?: string[];
}

export const SpeciesGallery: React.FC<SpeciesGalleryProps> = ({ images = [] }) => {
  const colors = useThemeStore((state) => state.colors);
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [sizeLoading, setSizeLoading] = useState(true);

  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isLandscape = width > height;
  const scrollPos = React.useRef(new Animated.Value(0)).current;
  const cardWidth = width >= 600 ? width * 0.58 : width * 0.66;
  const cardHeight = 165;
  const cardGap = -18;
  const itemSize = cardWidth + cardGap;
  const edgePadding = (width - cardWidth) / 2;
  const snapOffsets = images.map(
    (_, index) => Math.max(0, edgePadding + index * itemSize + cardWidth / 2 - width / 2),
  );

  const handleCarouselScroll = (event: any) => {
    const index = snapOffsets.reduce(
      (closest, offset, offsetIndex) =>
        Math.abs(offset - event.nativeEvent.contentOffset.x) <
        Math.abs(snapOffsets[closest] - event.nativeEvent.contentOffset.x)
          ? offsetIndex
          : closest,
      0,
    );
    setActiveIndex(Math.max(0, Math.min(images.length - 1, index)));
  };

  useEffect(() => {
    if (!open || !images[activeIndex]) return;

    let cancelled = false;
    setSizeLoading(true);
    setNaturalSize(null);

    Image.getSize(
      images[activeIndex],
      (w, h) => {
        if (!cancelled) {
          setNaturalSize({ w, h });
          setSizeLoading(false);
        }
      },
      () => {
        if (!cancelled) setSizeLoading(false);
      }
    );

    return () => {
      cancelled = true;
    };
  }, [open, activeIndex, images]);

  if (!images.length) {
    return (
      <View style={styles.empty}>
        <Ionicons name="images-outline" size={22} color={colors.textMuted} />
        <Text style={styles.emptyText}>No image data available</Text>
      </View>
    );
  }

  const openViewer = (index: number) => {
    setActiveIndex(index);
    setOpen(true);
  };

  const usableWidth = width - insets.left - insets.right - 24;
  const usableHeight = height - insets.top - insets.bottom - 32;
  const maxBoxWidth = usableWidth * (isLandscape ? 0.72 : 0.98);
  const maxBoxHeight = usableHeight * (isLandscape ? 0.85 : 0.7);

  let boxWidth = maxBoxWidth;
  let boxHeight = maxBoxHeight;

  if (naturalSize) {
    const ratio = naturalSize.w / naturalSize.h;
    boxHeight = boxWidth / ratio;
    if (boxHeight > maxBoxHeight) {
      boxHeight = maxBoxHeight;
      boxWidth = boxHeight * ratio;
    }
  }

  return (
    <View style={[styles.carouselContainer, { width, marginLeft: -10 }]}>
      <Animated.FlatList
        data={images}
        keyExtractor={(uri, index) => `${uri}-${index}`}
        horizontal
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToOffsets={snapOffsets}
        snapToAlignment="start"
        disableIntervalMomentum
        nestedScrollEnabled
        contentContainerStyle={{ paddingHorizontal: edgePadding }}
        scrollEventThrottle={16}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { x: scrollPos } } }],
          { useNativeDriver: false, listener: handleCarouselScroll }
        )}
        renderItem={({ item: uri, index }) => {
          const inputRange = [
            (index - 1) * itemSize,
            index * itemSize,
            (index + 1) * itemSize,
          ];
          const scale = scrollPos.interpolate({
            inputRange,
            outputRange: [0.72, 1, 0.72],
            extrapolate: 'clamp',
          });
          const opacity = scrollPos.interpolate({
            inputRange,
            outputRange: [0.3, 1, 0.3],
            extrapolate: 'clamp',
          });

          return (
            <Animated.View
              style={{
                width: cardWidth,
                height: cardHeight,
                marginRight: cardGap,
                transform: [{ scale }],
                opacity,
              }}
            >
              <Pressable
                onPress={() => openViewer(index)}
                style={styles.carouselCard}
              >
                <Image source={{ uri }} style={styles.carouselImage} resizeMode="cover" />
              </Pressable>
            </Animated.View>
          );
        }}
      />

      {/* FULLSCREEN VIEWER — the box is sized to each photo's real aspect
          ratio (measured via Image.getSize), so it hugs the picture instead
          of a fixed box with "contain" leaving blank bars around it. Counter,
          close, and nav controls float on top of the image itself rather
          than sitting in their own bars, so the card doesn't stretch edge
          to edge. Tapping outside still closes it. */}
      <Modal
        {...FULLSCREEN_MODAL_PROPS}
        visible={open}
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <View
          style={[
            styles.modalBackdrop,
            {
              paddingLeft: insets.left + 12,
              paddingRight: insets.right + 12,
              paddingTop: insets.top + 16,
              paddingBottom: insets.bottom + 16,
            },
          ]}
        >
          <ModalScrim color="rgba(0,0,0,0.82)" />
          <Pressable style={styles.backdropTap} onPress={() => setOpen(false)} />

          <View style={[styles.modalCard, { width: boxWidth, height: boxHeight }]}>
            {sizeLoading ? (
              <ActivityIndicator color={colors.accent} />
            ) : (
              <Image
                source={{ uri: images[activeIndex] }}
                style={{ width: boxWidth, height: boxHeight }}
                resizeMode="contain"
              />
            )}

            {/* OVERLAY CONTROLS */}
            <View style={styles.overlayTop} pointerEvents="box-none">
              <View style={styles.overlayCounter}>
                <Text style={styles.modalCounter}>
                  {activeIndex + 1} / {images.length}
                </Text>
              </View>

              <Pressable onPress={() => setOpen(false)} style={styles.closeBtn}>
                <Ionicons name="close" size={20} color={colors.accent} />
              </Pressable>
            </View>

            {images.length > 1 && (
              <View style={styles.overlayNav} pointerEvents="box-none">
                <Pressable
                  onPress={() => setActiveIndex((p) => (p > 0 ? p - 1 : images.length - 1))}
                  style={styles.navBtn}
                >
                  <Ionicons name="chevron-back" size={22} color={colors.accent} />
                </Pressable>

                <Pressable
                  onPress={() => setActiveIndex((p) => (p < images.length - 1 ? p + 1 : 0))}
                  style={styles.navBtn}
                >
                  <Ionicons name="chevron-forward" size={22} color={colors.accent} />
                </Pressable>
              </View>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
};

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    carouselContainer: { height: 165, width: '100%', overflow: 'hidden' },
    carouselCard: {
      flex: 1,
      borderRadius: 14,
      overflow: 'hidden',
      backgroundColor: colors.surfaceAlt,
    },
    carouselImage: { width: '100%', height: '100%' },
    empty: {
      backgroundColor: colors.surface,
      borderRadius: 20,
      padding: 18,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.border,
      gap: 8,
    },
    emptyText: { color: colors.textMuted, fontSize: 10, fontWeight: '600' },
    modalBackdrop: {
      flex: 1,
      backgroundColor: 'transparent',
      justifyContent: 'center',
      alignItems: 'center',
    },
    backdropTap: { ...StyleSheet.absoluteFill },
    modalCard: {
      backgroundColor: colors.background,
      borderRadius: 24,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 12 },
      shadowOpacity: 0.35,
      shadowRadius: 20,
      elevation: 12,
    },
    overlayTop: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: 10,
    },
    overlayCounter: {
      backgroundColor: colors.accent,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 999,
    },
    modalCounter: { color: colors.background, fontSize: 10, fontWeight: '700' },
    closeBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
    },
    overlayNav: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: '50%',
      marginTop: -20,
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingHorizontal: 10,
    },
    navBtn: {
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
}