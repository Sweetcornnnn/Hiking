import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Pressable,
  Modal,
  ActivityIndicator,
  Image,
  LayoutAnimation,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { FULLSCREEN_MODAL_PROPS, ModalScrim } from '../../components/ModalScrim';

import { useWildTrackStore, Species } from '../../store/wildtrackStore';
import { SpeciesCarousel } from '../../components/wildtrack/SpeciesCarousel';
import { ProgressCard } from '../../components/wildtrack/ProgressCard';
import { mountainService, Mountain } from '../../services/mountainService';
import { getSpeciesByMountain } from '../../data/curatedSpecies';
import Toast, { ToastHandle } from '../../components/Toast';
import { TutorialHelpButton, useTutorial } from '../../components/TutorialModal';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';

const MOUNTAIN_DESCRIPTION_PREVIEW_LENGTH = 180;

const getMountainDescriptionPreview = (description: string): string => {
  if (description.length <= MOUNTAIN_DESCRIPTION_PREVIEW_LENGTH) return description;

  const preview = description.slice(0, MOUNTAIN_DESCRIPTION_PREVIEW_LENGTH);
  const lastSpace = preview.lastIndexOf(' ');
  return `${preview.slice(0, lastSpace > 120 ? lastSpace : preview.length).trimEnd()}…`;
};

const normalizeMountainName = (name: string): string =>
  name.toLowerCase().replace(/[^a-z0-9]/g, '');

export default function WildTrackScreen() {
  const colors = useThemeStore((state) => state.colors);
  const styles = useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const {
    selectedMountainId,
    setSelectedMountainId,
    featuredSpecies,
    stats,
    isLoading,
    fetchFeaturedSpecies,
    fetchDiscoveries,
    fetchStats,
    fetchMountainBiodiversity,
    mountainBiodiversityById,
    createDiscovery,
    removeDiscovery,
  } = useWildTrackStore();

  const [selectedSpecies, setSelectedSpecies] = useState<Species | null>(null);
  const [showLockedModal, setShowLockedModal] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);
  const [isDiscoveryActionLoading, setIsDiscoveryActionLoading] = useState(false);
  const toastRef = useRef<ToastHandle>(null);
  const [expandedDescriptionMountainId, setExpandedDescriptionMountainId] = useState<string | null>(null);
  const [loadedMountainInfoId, setLoadedMountainInfoId] = useState<string | null>(null);
  const [mountains, setMountains] = useState<Mountain[]>(() =>
    mountainService.getCachedMountains()
  );
  const tutorial = useTutorial('wildtrack', { ready: mountains.length > 0 });

  const currentMountain =
    mountains.find((m) => m.id === selectedMountainId) || mountains[0];
  const selectedMountainBiodiversity = mountainBiodiversityById[selectedMountainId];

  useEffect(() => {
    let mounted = true;

    const loadMountains = async () => {
      try {
        const data = await mountainService.fetchMountains();
        if (!mounted) return;
        setMountains(data);
        if (!selectedMountainId && data[0]) {
          setSelectedMountainId(data[0].id);
        }
      } catch (error) {
        console.error('[WildTrack] Failed to load mountains:', error);
      }
    };

    loadMountains();
    return () => {
      mounted = false;
    };
  }, [selectedMountainId, setSelectedMountainId]);

  const loadWildTrackData = useCallback(async () => {
    if (!selectedMountainId) return;

    await Promise.all([
      fetchFeaturedSpecies(selectedMountainId),
      fetchDiscoveries(selectedMountainId),
      fetchStats(selectedMountainId),
    ]);
  }, [selectedMountainId, fetchFeaturedSpecies, fetchDiscoveries, fetchStats]);

  useFocusEffect(
    useCallback(() => {
      void loadWildTrackData();
    }, [loadWildTrackData]),
  );

  useEffect(() => {
    if (!selectedMountainId) return;

    let active = true;
    if (selectedMountainBiodiversity) {
      setLoadedMountainInfoId(selectedMountainId);
      return () => {
        active = false;
      };
    }

    setLoadedMountainInfoId(null);
    fetchMountainBiodiversity(selectedMountainId).finally(() => {
      if (active) setLoadedMountainInfoId(selectedMountainId);
    });

    return () => {
      active = false;
    };
  }, [selectedMountainId, selectedMountainBiodiversity, fetchMountainBiodiversity]);

  const handleSpeciesPress = (species: Species) => {
    setImageError(false);
    setDiscoveryError(null);
    const normalizeName = (name?: string) => name?.trim().toLowerCase();
    const curatedSpecies = getSpeciesByMountain(selectedMountainId).find(
      (candidate) =>
        normalizeName(candidate.scientific_name) === normalizeName(species.scientific_name) ||
        normalizeName(candidate.common_name) === normalizeName(species.common_name),
    );
    setSelectedSpecies({
      ...species,
      description: species.description?.trim() || curatedSpecies?.description,
    });
    setShowLockedModal(true);
  };

  const saveSpeciesDiscovery = async (
    species: Species,
    discovered: boolean,
  ): Promise<string | null> => {
    if (!selectedMountainId) return 'Select a mountain before recording a discovery.';

    if (discovered) {
      return (await createDiscovery(species.id, selectedMountainId)).error;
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
    if (!discovery) return 'Could not find this discovery to remove. Please try again.';

    return (await removeDiscovery(discovery.id)).error;
  };

  const handlePulledDiscovery = async (
    species: Species,
    discovered: boolean,
  ): Promise<boolean> => {
    const speciesName = species.common_name || species.scientific_name;
    const error = await saveSpeciesDiscovery(species, discovered);
    if (error) {
      toastRef.current?.show({
        type: 'error',
        title: discovered ? 'Discovery not saved' : 'Discovery not removed',
        message: error,
      });
      return false;
    }

    toastRef.current?.show({
      type: 'success',
      title: discovered ? 'Discovery recorded' : 'Discovery removed',
      message: discovered
        ? `${speciesName} added to your discoveries.`
        : `${speciesName} removed from your discoveries.`,
    });
    return true;
  };

  const handleDiscoverSpecies = async () => {
    if (!selectedSpecies) return;
    const speciesName = selectedSpecies.common_name || selectedSpecies.scientific_name;
    setIsDiscoveryActionLoading(true);
    try {
      const wasDiscovered = selectedSpecies.discovered;
      const error = await saveSpeciesDiscovery(selectedSpecies, !wasDiscovered);
      if (error) {
        setDiscoveryError(error);
        return;
      }

      setDiscoveryError(null);
      setShowLockedModal(false);
      setSelectedSpecies(null);
      toastRef.current?.show({
        type: 'success',
        title: wasDiscovered ? 'Discovery removed' : 'Discovery recorded',
        message: wasDiscovered
          ? `${speciesName} removed from your discoveries.`
          : `${speciesName} added to your discoveries.`,
      });
    } finally {
      setIsDiscoveryActionLoading(false);
    }
  };

  const displayMountainInfo = useMemo(() => {
    const mountainBiodiversity = selectedMountainBiodiversity;
    if (!mountainBiodiversity) return null;
    const info: any = mountainBiodiversity;
    return {
      ...info,
      curated_species_count: info.curated_species_count || info.curatedSpeciesCount || 0,
      endemic_species_count: info.endemic_species_count || info.endemicSpeciesCount || 0,
      conservation_status: info.conservation_status || info.conservationStatus || '',
    };
  }, [selectedMountainBiodiversity]);
  const isMountainInfoLoading =
    !!selectedMountainId &&
    loadedMountainInfoId !== selectedMountainId &&
    !selectedMountainBiodiversity;
  const mountainDescription =
    isMountainInfoLoading
      ? 'Loading biodiversity information…'
      : displayMountainInfo?.description ||
        currentMountain?.description ||
        'Biodiversity information is not available yet.';
  const normalizedMountainName = normalizeMountainName(currentMountain?.name || '');
  const canExpandMountainDescription =
    (normalizedMountainName.includes('nantud') || normalizedMountainName.includes('nangtud')) &&
    mountainDescription.length > MOUNTAIN_DESCRIPTION_PREVIEW_LENGTH;
  const isMountainDescriptionExpanded =
    currentMountain?.id != null && expandedDescriptionMountainId === currentMountain.id;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View
        style={[
          styles.header,
          {
            paddingLeft: insets.left + 16,
            paddingRight: insets.right + 16,
          },
        ]}
      >
          <TouchableOpacity
            onPress={() => router.replace('/Home')}
            style={styles.navIconBtn}
            activeOpacity={0.85}
          >
            <Ionicons name="home-outline" size={18} color={colors.text} />
          </TouchableOpacity>

          <View style={styles.navTitleBlock}>
            <View style={styles.navBrandRow}>
              <Ionicons name="leaf" size={22} color={colors.accent} />
              <Text style={styles.navBrand}>WILDTRACK</Text>
            </View>
            <View style={styles.navSubtitleRow}>
              <Text style={styles.navTitle}>Biodiversity Tracker</Text>
              <TutorialHelpButton onPress={tutorial.open} />
            </View>
          </View>

          <View style={styles.navActions}>
            <TouchableOpacity
              onPress={() => router.push('/wildtrack/SpeciesSearch')}
              style={styles.navIconBtnFancy}
              activeOpacity={0.85}
            >
              <Ionicons name="search" size={17} color={colors.background} />
            </TouchableOpacity>
          </View>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.pageContent}>
        {/* HERO: mountain tabs + info (left) + discoveries (right) */}
        <View style={styles.hero}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.selectorScroll}
            contentContainerStyle={styles.selectorContent}
          >
            {mountains.map((m) => {
              const active = selectedMountainId === m.id;
              return (
                <TouchableOpacity
                  key={m.id}
                  onPress={() => {
                    if (m.id !== selectedMountainId) {
                      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                      setSelectedMountainId(m.id);
                    }
                  }}
                  style={[styles.chip, active && styles.chipActive]}
                  activeOpacity={0.85}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {m.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <View style={styles.heroRow}>
            {/* LEFT: mountain info */}
            <View style={styles.infoCard}>
              <View style={styles.infoHeader}>
                <View style={styles.infoTitleBlock}>
                  <Text style={styles.infoEyebrow}>CURRENT MOUNTAIN</Text>
                  <Text style={styles.infoTitle} numberOfLines={2}>
                    {currentMountain?.name || 'Loading...'}
                  </Text>
                </View>
              </View>

              <Text
                style={styles.infoDescription}
                numberOfLines={
                  isMountainInfoLoading
                    ? 2
                    : canExpandMountainDescription && !isMountainDescriptionExpanded
                      ? 3
                      : undefined
                }
              >
                {isMountainInfoLoading
                  ? mountainDescription
                  : canExpandMountainDescription && !isMountainDescriptionExpanded
                  ? getMountainDescriptionPreview(mountainDescription)
                  : mountainDescription}
              </Text>
              {!isMountainInfoLoading && canExpandMountainDescription && (
                <TouchableOpacity
                  onPress={() => setExpandedDescriptionMountainId(
                    isMountainDescriptionExpanded ? null : currentMountain?.id || null
                  )}
                  style={styles.descriptionToggle}
                  activeOpacity={0.75}
                >
                  <Text style={styles.descriptionToggleText}>
                    {isMountainDescriptionExpanded ? 'Show less' : 'Read more'}
                  </Text>
                </TouchableOpacity>
              )}
              <View style={styles.infoMetaRow}>
                <Text style={styles.infoMetaText} numberOfLines={2}>
                  Ecosystem: {displayMountainInfo?.ecosystem || 'Habitat pending'}
                </Text>
                <Text style={styles.infoMetaText} numberOfLines={2}>
                  Conservation: {displayMountainInfo?.conservation_status || 'Status pending'}
                </Text>
              </View>
            </View>

            {/* RIGHT: your discoveries */}
            <View style={styles.progressWrap}>
              <ProgressCard
                stats={stats}
                mountainName={currentMountain?.name || 'Mountain'}
                onExplorePress={() => router.push('/wildtrack/SpeciesSearch')}
                onDiscoveriesPress={() => router.push('/wildtrack/Discoveries')}
              />
            </View>
          </View>
        </View>

        {/* FEATURED SPECIES */}
        <View style={styles.featuredCard}>
          <View style={styles.featuredHeader}>
            <View>
              <Text style={styles.featuredTitle}>Featured Species</Text>
              <Text style={styles.featuredSubtitle}>Curated for this mountain</Text>
            </View>
            <TouchableOpacity onPress={() => router.push('/wildtrack/FeaturedSpecies')}>
              <Text style={styles.seeAllText}>See all</Text>
            </TouchableOpacity>
          </View>

          {isLoading && featuredSpecies.length === 0 ? (
            <ActivityIndicator color={colors.accent} style={styles.loader} />
          ) : featuredSpecies.length > 0 ? (
            <SpeciesCarousel
              species={featuredSpecies}
              onSpeciesPress={handleSpeciesPress}
              onDiscoveryChange={handlePulledDiscovery}
              discoveredSpecies={
                new Set(featuredSpecies.filter((s) => s.discovered).map((s) => s.id))
              }
            />
          ) : (
            <Text style={styles.emptyFeaturedText}>
              No curated species have been added for this mountain yet.
            </Text>
          )}
        </View>

        </View>
      </ScrollView>

      {/* SPECIES DETAIL — floating centered modal, tap the backdrop to close */}
      <Modal
        {...FULLSCREEN_MODAL_PROPS}
        visible={showLockedModal}
        animationType="fade"
        onRequestClose={() => setShowLockedModal(false)}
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
          onPress={() => setShowLockedModal(false)}
        >
          <ModalScrim color="rgba(0,0,0,0.55)" />
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            {selectedSpecies && (
              <>
                <View style={styles.modalImgWrap}>
                  {selectedSpecies.image_url && !imageError ? (
                    <Image
                      source={{
                        uri:
                          typeof selectedSpecies.image_url === 'number'
                            ? Image.resolveAssetSource(selectedSpecies.image_url).uri
                            : selectedSpecies.image_url,
                      }}
                      style={styles.modalImg}
                      resizeMode="cover"
                      onError={() => setImageError(true)}
                    />
                  ) : (
                    <View style={styles.modalImgFallback}>
                      <Ionicons name="leaf-outline" size={34} color={colors.textMuted} />
                    </View>
                  )}
                </View>

                <View style={styles.modalTextBlock}>
                  <Text style={styles.modalName} numberOfLines={1}>
                    {selectedSpecies.common_name}
                  </Text>
                  <Text style={styles.modalScientific} numberOfLines={1}>
                    {selectedSpecies.scientific_name}
                  </Text>
                  <Text style={styles.modalDescription} numberOfLines={3}>
                    {selectedSpecies.description ||
                      'No species description is available yet.'}
                  </Text>

                  {selectedSpecies.discovered ? (
                    <TouchableOpacity
                      onPress={handleDiscoverSpecies}
                      style={styles.undiscoverBtn}
                      disabled={isDiscoveryActionLoading}
                      activeOpacity={0.8}
                    >
                      <Ionicons name="close-circle-outline" size={15} color={colors.success} />
                      <Text style={styles.undiscoverBtnText}>
                        {isDiscoveryActionLoading ? 'Updating...' : 'Undiscover'}
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <>
                      <TouchableOpacity
                        onPress={handleDiscoverSpecies}
                        style={styles.discoverBtn}
                        disabled={isDiscoveryActionLoading}
                      >
                        <Ionicons name="leaf" size={15} color={colors.background} />
                        <Text style={styles.discoverBtnText}>
                          {isDiscoveryActionLoading ? 'Saving...' : 'Mark discovered'}
                        </Text>
                      </TouchableOpacity>
                      {discoveryError && (
                        <Text style={styles.discoveryError}>{discoveryError}</Text>
                      )}
                    </>
                  )}
                </View>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
      {tutorial.element}
      <Toast ref={toastRef} position="top" topOffset={insets.top + 10} />
    </SafeAreaView>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    scrollView: { flex: 1 },
    scrollContent: { paddingTop: 8, paddingBottom: 12 },
    pageContent: { gap: 12 },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingTop: 8,
      paddingBottom: 8,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      backgroundColor: colors.background,
    },
    navIconBtn: {
      width: 40,
      height: 40,
      borderRadius: 13,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.border,
    },
    navIconBtnFancy: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.accent,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: colors.accent,
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.4,
      shadowRadius: 8,
      elevation: 4,
    },
    navActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    navTitleBlock: { flex: 1, alignItems: 'center', gap: 3 },
    navBrandRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
    navBrand: { color: colors.accent, fontSize: 20, fontWeight: '800', letterSpacing: 1 },
    navSubtitleRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    navTitle: { color: colors.textSecondary, fontSize: 12, fontWeight: '600', letterSpacing: 0.3 },
    hero: { gap: 12 },
    heroRow: { flexDirection: 'column', alignItems: 'stretch', gap: 10, paddingHorizontal: 16 },
    progressWrap: { width: '100%' },
    selectorScroll: { marginHorizontal: 0, width: '100%' },
    selectorContent: { gap: 8, paddingVertical: 2, paddingHorizontal: 16 },
    chip: {
      backgroundColor: colors.surfaceAlt,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 14,
      paddingVertical: 9,
    },
    chipActive: { borderColor: colors.accent, backgroundColor: colors.accentSubtle },
    chipText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
    chipTextActive: { color: colors.text },
    infoCard: {
      width: '100%',
      backgroundColor: 'transparent',
      padding: 0,
    },
    infoHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: 6,
    },
    infoTitleBlock: { flex: 1 },
    infoEyebrow: {
      color: colors.textMuted,
      fontSize: 9,
      fontWeight: '700',
      letterSpacing: 0.7,
      marginBottom: 3,
    },
    infoTitle: { color: colors.text, fontSize: 17, fontWeight: '700' },
    infoDescription: { color: colors.textSecondary, fontSize: 13, lineHeight: 19, marginTop: 5 },
    descriptionToggle: { alignSelf: 'flex-start', marginTop: 3 },
    descriptionToggleText: { color: colors.accent, fontSize: 12, fontWeight: '700' },
    infoMetaRow: { flexDirection: 'column', gap: 2, marginTop: 5 },
    infoMetaText: { color: colors.textMuted, fontSize: 12 },
    featuredCard: {
      backgroundColor: 'transparent',
      paddingHorizontal: 0,
    },
    featuredHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 8,
      paddingHorizontal: 16,
    },
    featuredTitle: { color: colors.text, fontSize: 14, fontWeight: '700' },
    featuredSubtitle: { color: colors.textSecondary, fontSize: 11, marginTop: 2 },
    seeAllText: { color: colors.accent, fontSize: 11, fontWeight: '700' },
    loader: { marginVertical: 28 },
    emptyFeaturedText: {
      color: colors.textSecondary,
      fontSize: 12,
      lineHeight: 17,
      paddingVertical: 12,
      textAlign: 'center',
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: 'transparent',
      justifyContent: 'center',
      alignItems: 'center',
    },
    modalCard: {
      flexDirection: 'column',
      width: '92%',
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
    modalImgWrap: {
      height: 220,
      width: '100%',
      borderRadius: 18,
      overflow: 'hidden',
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
    },
    modalImg: { width: '100%', height: '100%' },
    modalImgFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    modalTextBlock: { gap: 4 },
    modalName: { color: colors.text, fontSize: 17, fontWeight: '700' },
    modalScientific: { color: colors.accent, fontSize: 12, fontStyle: 'italic' },
    modalDescription: { color: colors.textSecondary, fontSize: 12, lineHeight: 17, marginTop: 6 },
    discoverBtn: {
      marginTop: 14,
      backgroundColor: colors.accent,
      borderRadius: 13,
      paddingVertical: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    discoverBtnText: { color: colors.background, fontSize: 13, fontWeight: '700' },
    discoveryError: { color: colors.danger, fontSize: 11, lineHeight: 15, marginTop: 6 },
    undiscoverBtn: {
      marginTop: 14,
      backgroundColor: colors.dangerSubtle,
      borderRadius: 13,
      paddingVertical: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      borderWidth: 1,
      borderColor: colors.dangerBorder,
    },
    undiscoverBtnText: { color: colors.danger, fontSize: 13, fontWeight: '700' },
  });
}