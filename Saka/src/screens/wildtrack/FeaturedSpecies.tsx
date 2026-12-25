import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  Modal,
  StyleSheet,
  ActivityIndicator,
  useWindowDimensions,
  ScrollView,
  Image,
  Pressable,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWildTrackStore } from '../../store/wildtrackStore';
import { SpeciesCard } from '../../components/wildtrack/SpeciesCard';
import Toast, { ToastHandle } from '../../components/Toast';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { FULLSCREEN_MODAL_PROPS, ModalScrim } from '../../components/ModalScrim';

import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';

const GRID_GAP = 8;
const H_PADDING = 10;

export default function FeaturedSpeciesScreen() {
  const colors = useThemeStore((state) => state.colors);
  const styles = useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const columns = width >= 600 ? 3 : 2;

  const {
    featuredSpecies,
    fetchFeaturedSpecies,
    fetchDiscoveries,
    selectedMountainId,
    createDiscovery,
    removeDiscovery,
    cacheSpecies,
  } = useWildTrackStore();

  const [selectedSpecies, setSelectedSpecies] = useState<any | null>(null);
  const [marking, setMarking] = useState(false);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);
  const toastRef = useRef<ToastHandle>(null);

  useEffect(() => {
    fetchFeaturedSpecies(selectedMountainId);
  }, [selectedMountainId]);

  const cardWidth = (width - H_PADDING * 2 - GRID_GAP * (columns - 1)) / columns;

  const handleMarkDiscovered = async () => {
    if (!selectedSpecies || marking) return;

    setMarking(true);
    setDiscoveryError(null);
    try {
      const { error } = await createDiscovery(selectedSpecies.id, selectedMountainId);
      if (error) {
        setDiscoveryError(error);
        return;
      }

      await cacheSpecies(selectedSpecies);
      const speciesName = selectedSpecies.common_name || selectedSpecies.scientific_name;
      setSelectedSpecies(null);
      toastRef.current?.show({
        type: 'success',
        title: 'Discovery recorded',
        message: `${speciesName} added to your discoveries.`,
      });
    } finally {
      setMarking(false);
    }
  };

  const handleDiscoveryChange = async (
    species: (typeof featuredSpecies)[number],
    discovered: boolean,
  ): Promise<boolean> => {
    if (discovered) {
      const { error } = await createDiscovery(species.id, selectedMountainId);
      if (error) return false;
      await cacheSpecies(species);
      return true;
    }

    let discovery = useWildTrackStore.getState().discoveries.find(
      (item) =>
        item.species_id === species.id &&
        item.mountain_id === selectedMountainId,
    );
    if (!discovery) {
      await fetchDiscoveries(selectedMountainId);
      discovery = useWildTrackStore.getState().discoveries.find(
        (item) =>
          item.species_id === species.id &&
          item.mountain_id === selectedMountainId,
      );
    }
    if (!discovery) return false;

    const { error } = await removeDiscovery(discovery.id);
    return !error;
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* HEADER */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={20} color={colors.text} />
        </TouchableOpacity>

        <View style={styles.headerText}>
          <Text style={styles.title}>Featured Species</Text>
          <Text style={styles.subtitle}>Curated for this mountain</Text>
        </View>

        <View style={styles.headerBadge}>
          <Ionicons name="leaf-outline" size={13} color={colors.accent} />
          <Text style={styles.headerBadgeText}>{featuredSpecies.length}</Text>
        </View>
      </View>

      {/* GRID */}
      <FlatList
        key={`grid-${columns}`}
        data={featuredSpecies}
        numColumns={columns}
        keyExtractor={(item) => item.id.toString()}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        columnWrapperStyle={styles.columnWrapper}
        renderItem={({ item }) => (
          <View style={{ width: cardWidth }}>
            <SpeciesCard
              species={item}
              onPress={() => {
                setDiscoveryError(null);
                setSelectedSpecies(item);
              }}
              isDiscovered={!!item.discovered}
              onDiscover={() => handleDiscoveryChange(item, true)}
              onUndiscover={() => handleDiscoveryChange(item, false)}
            />
          </View>
        )}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <View style={styles.emptyIconWrapper}>
              <Ionicons name="star-outline" size={40} color={colors.accent} />
            </View>
            <Text style={styles.emptyTitle}>No Featured Species</Text>
            <Text style={styles.emptyText}>
              Featured species will appear here once curated for this mountain.
            </Text>
          </View>
        }
      />

      {/* MODAL — landscape species profile */}
      <Modal
        {...FULLSCREEN_MODAL_PROPS}
        visible={!!selectedSpecies}
        animationType="fade"
        onRequestClose={() => setSelectedSpecies(null)}
      >
        <Pressable
          style={[
            styles.modalOverlay,
            {
              paddingLeft: insets.left + 20,
              paddingRight: insets.right + 20,
              paddingTop: insets.top + 20,
              paddingBottom: insets.bottom + 20,
            },
          ]}
          onPress={() => setSelectedSpecies(null)}
        >
          <ModalScrim color="rgba(0,0,0,0.55)" />
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            {selectedSpecies && (
              <>
                <View style={styles.modalImageWrap}>
                  {selectedSpecies.image_url ? (
                    <Image
                      source={{
                        uri:
                          typeof selectedSpecies.image_url === 'number'
                            ? Image.resolveAssetSource(selectedSpecies.image_url).uri
                            : selectedSpecies.image_url,
                      }}
                      style={styles.modalImage}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={styles.modalImageFallback}>
                      <Ionicons name="leaf-outline" size={34} color={colors.textMuted} />
                    </View>
                  )}
                </View>

                <View style={styles.modalTextBlock}>
                  <Text style={styles.modalName} numberOfLines={1}>
                    {selectedSpecies.common_name || 'Species'}
                  </Text>
                  <Text style={styles.modalScientific} numberOfLines={1}>
                    {selectedSpecies.scientific_name}
                  </Text>
                  <Text style={styles.modalDescription} numberOfLines={4}>
                    {selectedSpecies.description ||
                      'This featured species is part of the mountain checklist. Mark it discovered when you spot it on trail.'}
                  </Text>

                  {selectedSpecies.discovered ? (
                    <View style={styles.discoveredBadge}>
                      <Ionicons name="checkmark-circle" size={15} color={colors.success} />
                      <Text style={styles.discoveredText}>Discovered</Text>
                    </View>
                  ) : (
                    <TouchableOpacity
                      onPress={handleMarkDiscovered}
                      style={styles.modalButton}
                      disabled={marking}
                    >
                      {marking ? (
                        <ActivityIndicator color={colors.background} />
                      ) : (
                        <>
                          <Ionicons name="eye-outline" size={18} color={colors.background} />
                          <Text style={styles.modalButtonText}>Mark as Discovered</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  )}
                  {discoveryError && (
                    <Text style={styles.discoveryError}>{discoveryError}</Text>
                  )}
                </View>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
      <Toast ref={toastRef} position="top" topOffset={insets.top + 10} />
    </SafeAreaView>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    header: {
      paddingHorizontal: H_PADDING,
      paddingTop: 8,
      paddingBottom: 12,
      flexDirection: 'row',
      alignItems: 'center',
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    backButton: {
      width: 40,
      height: 40,
      borderRadius: 13,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      marginRight: 12,
    },
    headerText: { flex: 1 },
    title: { fontSize: 19, fontWeight: '800', color: colors.text },
    subtitle: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
    headerBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: colors.surfaceSubtle,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: 999,
    },
    headerBadgeText: { color: colors.accent, fontSize: 11, fontWeight: '700' },
    listContent: { padding: H_PADDING, paddingBottom: 28 },
    columnWrapper: { justifyContent: 'flex-start', gap: GRID_GAP, marginBottom: GRID_GAP },
    emptyState: { alignItems: 'center', paddingVertical: 60, paddingHorizontal: 24 },
    emptyIconWrapper: {
      width: 78,
      height: 78,
      borderRadius: 999,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      marginBottom: 16,
    },
    emptyTitle: { fontSize: 17, fontWeight: '700', color: colors.text, marginBottom: 8 },
    emptyText: { fontSize: 12, color: colors.textMuted, textAlign: 'center', lineHeight: 18 },
    modalOverlay: {
      flex: 1,
      backgroundColor: 'transparent',
      justifyContent: 'center',
      alignItems: 'center',
    },
    modalCard: {
      width: '100%',
      maxWidth: 400,
      backgroundColor: colors.surface,
      borderRadius: 26,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 16,
      gap: 16,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.5,
      shadowRadius: 24,
      elevation: 12,
    },
    modalImageWrap: {
      width: '100%',
      height: 220,
      borderRadius: 18,
      overflow: 'hidden',
      backgroundColor: colors.surfaceSubtle,
      borderWidth: 1,
      borderColor: colors.border,
    },
    modalImage: { width: '100%', height: '100%' },
    modalImageFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    modalTextBlock: { gap: 4 },
    modalName: { color: colors.text, fontSize: 17, fontWeight: '700' },
    modalScientific: { color: colors.accent, fontSize: 12, fontStyle: 'italic' },
    modalDescription: { color: colors.textMuted, fontSize: 12, lineHeight: 17, marginTop: 6 },
    discoveredBadge: {
      marginTop: 14,
      backgroundColor: colors.successSubtle,
      borderRadius: 13,
      paddingVertical: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      borderWidth: 1,
      borderColor: colors.successBorder,
    },
    discoveredText: { color: colors.text, fontSize: 13, fontWeight: '700' },
    modalButton: {
      marginTop: 14,
      backgroundColor: colors.success,
      borderRadius: 13,
      paddingVertical: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    modalButtonText: { color: colors.background, fontSize: 13, fontWeight: '700' },
    discoveryError: { color: colors.danger, fontSize: 11, lineHeight: 15, marginTop: 6 },
  });
}