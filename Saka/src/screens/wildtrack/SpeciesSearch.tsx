import React, { useMemo } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  TextInput,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import { SpeciesCard } from '../../components/wildtrack/SpeciesCard';

import { useSpeciesSearch } from '../../hooks/useSpeciesSearch';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';

const GRID_GAP = 10;
const PAGE_GUTTER = 12;

export default function SpeciesSearchScreen() {
  const colors = useThemeStore((state) => state.colors);
  const styles = useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const columns = width >= 600 ? 3 : 2;

  const { query, setQuery, results, isFetching, hasMore, expandResults } = useSpeciesSearch();

  const horizontalInsets = insets.left + insets.right + PAGE_GUTTER * 2;
  const cardWidth =
    (width - horizontalInsets - GRID_GAP * (columns - 1)) / columns;

  const renderSkeleton = () => (
    <View style={styles.skeletonGrid}>
      {Array.from({ length: 6 }).map((_, index) => (
        <View key={index} style={[styles.skeletonCard, { width: cardWidth }]} />
      ))}
    </View>
  );

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      {/* HEADER */}
      <View
        style={[
          styles.header,
          {
            paddingLeft: insets.left + PAGE_GUTTER,
            paddingRight: insets.right + PAGE_GUTTER,
          },
        ]}
      >
        <Pressable style={styles.backButton} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={22} color={colors.accent} />
        </Pressable>

        <View style={styles.searchContainer}>
          <Ionicons name="search-outline" size={16} color={colors.textMuted} />

          <TextInput
            style={styles.searchInput}
            placeholder="Search common or scientific name"
            placeholderTextColor={colors.textMuted}
            value={query}
            onChangeText={setQuery}
          />

          {query.length > 0 && (
            <Pressable onPress={() => setQuery('')}>
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </Pressable>
          )}
        </View>
      </View>

      {/* RESULTS */}
      <View
        style={[
          styles.resultsContainer,
          {
            paddingLeft: insets.left + PAGE_GUTTER,
            paddingRight: insets.right + PAGE_GUTTER,
          },
        ]}
      >
        {isFetching ? (
          renderSkeleton()
        ) : (
          <FlatList
            key={`grid-${columns}`}
            data={results}
            keyExtractor={(item, index) =>
              item?.id?.toString?.() || item?.scientific_name || index.toString()
            }
            numColumns={columns}
            showsVerticalScrollIndicator={false}
            columnWrapperStyle={styles.columnWrapper}
            contentContainerStyle={[
              styles.resultsContent,
              results.length === 0 && styles.resultsContentEmpty,
            ]}
            renderItem={({ item }) => (
              <View style={[styles.speciesCell, { width: cardWidth }]}>
                <SpeciesCard
                  species={item}
                  showDiscoveryStatus={false}
                  detailSections={['gallery', 'quickFacts', 'timeline', 'taxonomy']}
                />
              </View>
            )}
            ListEmptyComponent={
              <View style={[styles.emptyState, !query && styles.emptyStateInitial]}>
                <Ionicons
                  name="leaf"
                  size={220}
                  color={colors.accent}
                  style={styles.emptyLeafBackground}
                />
                {[
                  [20, 28, 12],
                  [58, 12, 8],
                  [176, 34, 10],
                  [205, 86, 7],
                  [34, 150, 9],
                  [190, 176, 11],
                ].map(([left, top, size], index) => (
                  <Ionicons
                    key={index}
                    name="leaf"
                    size={size}
                    color={colors.accent}
                    style={[styles.grainLeaf, { left, top }]}
                  />
                ))}
              </View>
            }
            ListFooterComponent={
              hasMore ? (
                <Pressable style={styles.loadMoreButton} onPress={expandResults}>
                  <Text style={styles.loadMoreText}>Load More Species</Text>
                </Pressable>
              ) : null
            }
          />
        )}
      </View>
    </SafeAreaView>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 6,
      gap: 10,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    backButton: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.border,
    },
    searchContainer: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 10,
      height: 40,
      gap: 8,
    },
    searchInput: {
      flex: 1,
      color: colors.text,
      fontSize: 13,
      fontWeight: '300',
      fontStyle: 'italic',
      padding: 0,
    },
    resultsContainer: { flex: 1, paddingTop: 4 },
    resultsContent: { paddingBottom: 8 },
    resultsContentEmpty: { flexGrow: 1, paddingBottom: 8 },
    columnWrapper: { justifyContent: 'flex-start', gap: GRID_GAP },
    speciesCell: { marginBottom: 6 },
    skeletonGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: GRID_GAP },
    skeletonCard: {
      height: 165,
      backgroundColor: colors.surfaceAlt,
      borderRadius: 16,
      marginBottom: GRID_GAP,
    },
    emptyState: {
      alignItems: 'center',
      justifyContent: 'center',
      height: '100%',
      paddingHorizontal: 12,
      position: 'absolute',
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
    },
    emptyStateInitial: { paddingTop: 0 },
    emptyLeafBackground: {
      position: 'absolute',
      alignSelf: 'center',
      opacity: 0.1,
      textShadowColor: colors.accent,
      textShadowOffset: { width: 1, height: 1 },
      textShadowRadius: 2,
    },
    grainLeaf: {
      position: 'absolute',
      opacity: 0.12,
    },
    emptyTitle: {
      marginTop: 16,
      color: colors.text,
      fontSize: 16,
      fontWeight: '700',
      zIndex: 1,
    },
    emptyText: {
      marginTop: 8,
      color: colors.textMuted,
      fontSize: 12,
      textAlign: 'center',
      lineHeight: 18,
      maxWidth: 320,
      zIndex: 1,
    },
    loadMoreButton: {
      alignSelf: 'center',
      marginTop: 8,
      backgroundColor: colors.accent,
      borderRadius: 16,
      paddingHorizontal: 16,
      paddingVertical: 10,
    },
    loadMoreText: { color: colors.background, fontSize: 11, fontWeight: '700' },
  });
}