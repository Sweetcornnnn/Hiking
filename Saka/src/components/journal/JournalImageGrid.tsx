import React from 'react';
import { Image, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RADIUS_BTN } from '../../theme/designTokens';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';

interface JournalImageGridProps {
  images: string[];
  onRemove?: (index: number) => void;
}

export default function JournalImageGrid({ images, onRemove }: JournalImageGridProps) {
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.grid}>
      {images.map((uri, index) => (
        <View key={`${uri}-${index}`} style={styles.imageWrap}>
          <Image source={{ uri }} style={styles.image} />
          {onRemove && (
            <TouchableOpacity style={styles.remove} onPress={() => onRemove(index)}>
              <Ionicons name="close" size={12} color={colors.background} />
            </TouchableOpacity>
          )}
        </View>
      ))}
    </View>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  imageWrap: { width: 76, height: 62, borderRadius: RADIUS_BTN, overflow: 'hidden', backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.borderSubtle },
  image: { width: '100%', height: '100%' },
  remove: { position: 'absolute', top: 4, right: 4, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent },
  });
}
