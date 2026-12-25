import React, { useMemo, useState } from 'react';
import {
  View,
  StyleSheet,
  useWindowDimensions,
  ScrollView,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from 'react-native';
import { Species } from '../../store/wildtrackStore';
import { SpeciesCard } from './SpeciesCard';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';

interface SpeciesCarouselProps {
  species: Species[];
  onSpeciesPress: (species: Species) => void;
  onDiscoveryChange?: (species: Species, discovered: boolean) => Promise<boolean>;
  discoveredSpecies?: Set<number>;
}

export const SpeciesCarousel: React.FC<SpeciesCarouselProps> = ({
  species,
  onSpeciesPress,
  onDiscoveryChange,
  discoveredSpecies = new Set(),
}) => {
  const colors = useThemeStore((state) => state.colors);
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { width } = useWindowDimensions();
  const [activeIndex, setActiveIndex] = useState(0);
  const [carouselWidth, setCarouselWidth] = useState(0);

  const itemSpacing = 10;
  // One card fully visible with a peek of the next — a familiar phone
  // carousel pattern instead of a fixed desktop card width.
  const viewportWidth = carouselWidth || width;
  const cardWidth = Math.min(220, viewportWidth * 0.55);
  const snapInterval = cardWidth + itemSpacing;
  const edgeGap = 16;

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const centerOffset = event.nativeEvent.contentOffset.x + viewportWidth / 2;
    const cardCenterBase = edgeGap + cardWidth / 2;
    const index = Math.min(
      species.length - 1,
      Math.max(0, Math.round((centerOffset - cardCenterBase) / snapInterval)),
    );
    if (index !== activeIndex) setActiveIndex(index);
  };

  const snapOffsets = species.map(
    (_, index) =>
      Math.max(
        0,
        edgeGap + index * snapInterval + cardWidth / 2 - viewportWidth / 2,
      ),
  );

  if (!species || species.length === 0) {
    return null;
  }

  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        nestedScrollEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        snapToOffsets={snapOffsets}
        snapToAlignment="start"
        decelerationRate="fast"
        scrollEventThrottle={16}
        onScroll={handleScroll}
        onLayout={(event) => {
          const nextWidth = event.nativeEvent.layout.width;
          if (nextWidth !== carouselWidth) setCarouselWidth(nextWidth);
        }}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingHorizontal: edgeGap },
        ]}
      >
        {species.map((item, index) => (
          <View
            key={item.id}
            style={{ width: cardWidth, marginRight: index < species.length - 1 ? itemSpacing : 0 }}
          >
            <SpeciesCard
              species={item}
              onPress={() => onSpeciesPress(item)}
              isDiscovered={discoveredSpecies.has(item.id)}
              onDiscover={() => onDiscoveryChange?.(item, true)}
              onUndiscover={() => onDiscoveryChange?.(item, false)}
              showDiscoveryStatus
            />
          </View>
        ))}
      </ScrollView>

      {species.length > 1 && (
        <View style={styles.paginationContainer}>
          <View style={styles.pagination}>
            {species.map((_, index) => (
              <View
                key={index}
                style={[
                  styles.dot,
                  index === activeIndex ? styles.dotActive : styles.dotInactive,
                ]}
              />
            ))}
          </View>
        </View>
      )}
    </View>
  );
};

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
  container: {
    marginTop: 2,
  },
  scrollContent: {
    paddingHorizontal: 16,
  },
  paginationContainer: {
    alignItems: 'center',
    marginTop: 10,
  },
  pagination: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 5,
    paddingHorizontal: 9,
    borderRadius: 999,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dot: {
    height: 6,
    borderRadius: 999,
  },
  dotActive: {
    width: 18,
    backgroundColor: colors.accent,
  },
  dotInactive: {
    width: 6,
    backgroundColor: colors.textMuted,
  },
  });
}