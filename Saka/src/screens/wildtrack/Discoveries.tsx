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
  Image,
  Pressable,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { FULLSCREEN_MODAL_PROPS, ModalScrim } from '../../components/ModalScrim';

import { useWildTrackStore } from '../../store/wildtrackStore';
import { SpeciesCard } from '../../components/wildtrack/SpeciesCard';
import Toast, { ToastHandle } from '../../components/Toast';

import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';

const GRID_GAP = 10;
const H_PADDING = 16;

export default function DiscoveriesScreen() {
  const colors = useThemeStore((state) => state.colors);
  const styles = useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // 2 columns on phones, 3 on tablets
  const columns = width >= 600 ? 3 : 2;

  const { discoveries, fetchDiscoveries, selectedMountainId, removeDiscovery } =
    useWildTrackStore();

  const [selectedDiscovery, setSelectedDiscovery] = useState<any | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const toastRef = useRef<ToastHandle>(null);

  useEffect(() => {
    fetchDiscoveries(selectedMountainId);
  }, [selectedMountainId]);

  const cardWidth =
    (width -
      insets.left -
      insets.right -
      H_PADDING * 2 -
      GRID_GAP * (columns - 1)) /
    columns;

  const handleRemoveDiscovery = async () => {
    if (!selectedDiscovery) return;

    setRemoving(true);
    setRemoveError(null);
    try {
      const { error } = await removeDiscovery(selectedDiscovery.id);
      if (error) {
        setRemoveError(error);
        return;
      }

      const removedName =
        selectedDiscovery.common_name || selectedDiscovery.scientific_name || 'Species';
      setSelectedDiscovery(null);
      toastRef.current?.show({
        type: 'success',
        title: 'Discovery removed',
        message: `${removedName} removed from your discoveries.`,
      });
    } finally {
      setRemoving(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      {/* HEADER */}
      <View
        style={[
          styles.header,
          {
            paddingLeft: insets.left + H_PADDING,
            paddingRight: insets.right + H_PADDING,
          },
        ]}
      >
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={20} color={colors.text} />
        </TouchableOpacity>

        <View style={styles.headerTextContainer}>
          <Text style={styles.title}>My Discoveries</Text>
          <Text style={styles.subtitle}>Your trail-side collection of wild little wonders.</Text>
        </View>

        <View style={styles.discoveryBadge}>
          <Ionicons name="leaf-outline" size={13} color={colors.accent} />
        </View>
      </View>

      {/* GRID */}
      <FlatList
        data={discoveries}
        keyExtractor={(item) => item.id.toString()}
        key={`grid-${columns}`}
        numColumns={columns}
        showsVerticalScrollIndicator={false}
        columnWrapperStyle={styles.columnWrapper}
        contentContainerStyle={[
          styles.listContent,
          {
            paddingLeft: insets.left + H_PADDING,
            paddingRight: insets.right + H_PADDING,
          },
        ]}
        renderItem={({ item }) => (
          <View style={{ width: cardWidth }}>
            <SpeciesCard
              species={{
                id: item.species_id,
                scientific_name: item.scientific_name || 'Unknown',
                common_name: item.common_name || 'Unknown',
                category: item.category || 'Others',
                conservation_status: item.conservation_status,
                image_url: item.image_url,
                discovered: true,
              }}
              onPress={() => {
                setRemoveError(null);
                setSelectedDiscovery(item);
              }}
              isDiscovered
              onUndiscover={async () => {
                const { error } = await removeDiscovery(item.id);
                const removedName =
                  item.common_name || item.scientific_name || 'Species';
                toastRef.current?.show({
                  type: error ? 'error' : 'success',
                  title: error ? 'Discovery not removed' : 'Discovery removed',
                  message: error || `${removedName} removed from your discoveries.`,
                });
                return !error;
              }}
            />
          </View>
        )}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <View style={styles.emptyIconWrapper}>
              <Ionicons name="leaf-outline" size={36} color={colors.accent} />
            </View>
            <Text style={styles.emptyTitle}>No Discoveries Yet</Text>
            <Text style={styles.emptyText}>
              Start exploring mountain ecosystems and mark species discoveries during your
              hiking adventures.
            </Text>
            <TouchableOpacity
              style={styles.exploreButton}
              onPress={() => router.replace('/wildtrack/WildTrack')}
              activeOpacity={0.85}
            >
              <Ionicons name="compass-outline" size={16} color={colors.background} />
              <Text style={styles.exploreButtonText}>Explore WildTrack</Text>
            </TouchableOpacity>
          </View>
        }
      />

      {/* MODAL — landscape species profile */}
      <Modal
        {...FULLSCREEN_MODAL_PROPS}
        visible={!!selectedDiscovery}
        animationType="fade"
        onRequestClose={() => setSelectedDiscovery(null)}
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
          onPress={() => setSelectedDiscovery(null)}
        >
          <ModalScrim color="rgba(0,0,0,0.55)" />
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            {selectedDiscovery && (
              <>
                <View style={styles.modalImageWrap}>
                  {selectedDiscovery.image_url ? (
                    <Image
                      source={{
                        uri:
                          typeof selectedDiscovery.image_url === 'number'
                            ? Image.resolveAssetSource(selectedDiscovery.image_url).uri
                            : selectedDiscovery.image_url,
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
                    {selectedDiscovery.common_name || 'Discovery'}
                  </Text>
                  <Text style={styles.modalScientific} numberOfLines={1}>
                    {selectedDiscovery.scientific_name || 'Unknown species'}
                  </Text>
                  <Text style={styles.modalDescription} numberOfLines={4}>
                    {selectedDiscovery.category || 'Wildlife'}
                    {selectedDiscovery.conservation_status
                      ? ` • ${selectedDiscovery.conservation_status}`
                      : ''}
                  </Text>

                  <View style={styles.discoveredBadge}>
                    <Ionicons name="checkmark-circle" size={15} color={colors.accent} />
                    <Text style={styles.discoveredText}>Recorded</Text>
                  </View>

                  <TouchableOpacity
                    onPress={handleRemoveDiscovery}
                    style={styles.removeButton}
                    disabled={removing}
                    activeOpacity={0.85}
                  >
                    {removing ? (
                      <ActivityIndicator color={colors.background} />
                    ) : (
                      <>
                        <Ionicons name="trash-outline" size={18} color={colors.background} />
                        <Text style={styles.removeButtonText}>Remove Discovery</Text>
                      </>
                    )}
                  </TouchableOpacity>
                  {removeError && (
                    <Text style={styles.removeError}>{removeError}</Text>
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
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingTop: 8,
      paddingBottom: 10,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    backButton: {
      width: 40,
      height: 40,
      borderRadius: 13,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 12,
    },
    headerTextContainer: { flex: 1, alignItems: 'center', paddingHorizontal: 8 },
    title: { fontSize: 19, fontWeight: '800', color: colors.text, textAlign: 'center' },
    subtitle: { fontSize: 11, color: colors.textMuted, marginTop: 2, textAlign: 'center' },
    discoveryBadge: {
      width: 40,
      height: 40,
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    listContent: { padding: H_PADDING, paddingBottom: 24, flexGrow: 1 },
    columnWrapper: { justifyContent: 'flex-start', gap: GRID_GAP, marginBottom: GRID_GAP },
    emptyState: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 30,
      paddingVertical: 60,
    },
    emptyIconWrapper: {
      width: 74,
      height: 74,
      borderRadius: 999,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 16,
    },
    emptyTitle: { fontSize: 18, fontWeight: '700', color: colors.text, marginBottom: 8 },
    emptyText: { fontSize: 12, color: colors.textMuted, textAlign: 'center', lineHeight: 18, maxWidth: 300 },
    exploreButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 20,
      paddingVertical: 12,
      paddingHorizontal: 18,
      borderRadius: 14,
      backgroundColor: colors.accent,
      gap: 8,
    },
    exploreButtonText: { color: colors.background, fontSize: 12, fontWeight: '700' },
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
      backgroundColor: colors.accentSubtle,
      borderRadius: 13,
      paddingVertical: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      borderWidth: 1,
      borderColor: colors.accentBorder,
    },
    discoveredText: { color: colors.text, fontSize: 13, fontWeight: '700' },
    removeButton: {
      marginTop: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.danger,
      borderRadius: 13,
      paddingVertical: 12,
      gap: 8,
    },
    removeButtonText: { color: colors.background, fontSize: 13, fontWeight: '700' },
    removeError: { color: colors.danger, fontSize: 11, lineHeight: 15, marginTop: 6 },
  });
}