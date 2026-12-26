// components/journal/JournalShowcase.tsx
// A column of photo cards, newest first, each shown uncropped.
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';
import { supabase } from '../../lib/supabase';
import { FULLSCREEN_MODAL_PROPS } from '../ModalScrim';
import { Directory, File, Paths } from 'expo-file-system';
import ZoomableView from '../ZoomableView';
import { SakagramPhotoGrid, SingleImage } from '../sakagram/SakagramPostCard';
import type { Mountain } from '../../services/mountainService';
import type { JournalEntry } from '../../types/journal';

interface JournalShowcaseProps {
  entries: JournalEntry[];
  mountains: Mountain[];
  isLoading?: boolean;
  /** Scrolls above the grid. */
  header?: React.ReactElement;
}

interface ShowcasePhoto {
  entry: JournalEntry;
  image: string;
  mountain: string;
  date: string;
}

interface ShowcaseEntry {
  entry: JournalEntry;
  photos: ShowcasePhoto[];
  startIndex: number;
  mountain: string;
  date: string;
}

const getImageUrl = (image: string): string => {
  if (image.startsWith('http://') || image.startsWith('https://')) {
    return image;
  }

  return supabase.storage.from('journal-images').getPublicUrl(image).data.publicUrl;
};

export default function JournalShowcase({ entries, mountains, isLoading = false, header }: JournalShowcaseProps) {
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  const names = new Map(mountains.map((m) => [m.id, m.name]));
  const time = (entry: JournalEntry) => new Date((entry as any).created_at ?? 0).getTime();
  let photoIndex = 0;
  const showcaseEntries: ShowcaseEntry[] = [...entries]
    .sort((a, b) => time(b) - time(a))
    .map((entry) => {
      const createdAt = time(entry);
      const mountain = (entry.mountain_id && names.get(entry.mountain_id)) || 'Unnamed trail';
      const date = createdAt
        ? new Date(createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
        : '';
      const entryPhotos = (entry.images || []).filter(Boolean).map((image) => ({
        entry,
        image: getImageUrl(image),
        mountain,
        date,
      }));
      const group = { entry, photos: entryPhotos, startIndex: photoIndex, mountain, date };
      photoIndex += entryPhotos.length;
      return group;
    })
    .filter((group) => group.photos.length > 0);
  const photos = showcaseEntries.flatMap((group) => group.photos);

  return (
    <>
      <FlatList
        style={styles.scroll}
        data={isLoading ? [] : showcaseEntries}
        keyExtractor={(group) => String(group.entry.id)}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={header}
        ListEmptyComponent={
          isLoading ? (
            <ActivityIndicator style={styles.state} color={colors.accent} />
          ) : (
            <View style={styles.state}>
              <Ionicons name="images-outline" size={32} color={colors.accent} />
              <Text style={styles.emptyTitle}>No photos yet</Text>
              <Text style={styles.emptyBody}>Public journal photos from this hiker will appear here.</Text>
            </View>
          )
        }
        renderItem={({ item }) => (
          <PhotoCard
            group={item}
            onPress={(index) => setOpenIndex(item.startIndex + index)}
          />
        )}
      />
      {openIndex !== null ? (
        <PhotoViewer photos={photos} startIndex={openIndex} onClose={() => setOpenIndex(null)} />
      ) : null}
    </>
  );
}

function PhotoCard({ group, onPress }: { group: ShowcaseEntry; onPress: (index: number) => void }) {
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const { height, width } = useWindowDimensions();
  const [photoFailed, setPhotoFailed] = useState(false);
  const images = group.photos.map((photo) => photo.image);

  return (
    <View style={styles.card}>
      <View style={styles.photoFrame}>
        {images.length > 1 ? (
          <SakagramPhotoGrid
            images={images}
            authorName="this hiker"
            maxHeight={height * 0.49}
            fallbackWidth={width - 40}
            onPressImage={onPress}
            radius={0}
          />
        ) : (
          photoFailed ? (
            <View style={styles.singlePhotoFallback}>
              <Ionicons name="image-outline" size={30} color={colors.textMuted} />
            </View>
          ) : (
            <SingleImage
              uri={images[0]}
              authorName="this hiker"
              maxHeight={height * 0.49}
              fallbackWidth={width - 40}
              onPress={() => onPress(0)}
              onError={() => setPhotoFailed(true)}
              radius={0}
            />
          )
        )}
      </View>
      <View style={styles.cardText}>
        <Text style={styles.cardTitle} numberOfLines={1}>{group.entry.title || group.mountain}</Text>
        {group.entry.title ? <Text style={styles.cardSub} numberOfLines={1}>{group.mountain}</Text> : null}
        {group.date ? <Text style={styles.cardSub} numberOfLines={1}>{group.date}</Text> : null}
      </View>
    </View>
  );
}

function PhotoViewer({
  photos,
  startIndex,
  onClose,
}: {
  photos: ShowcasePhoto[];
  startIndex: number;
  onClose: () => void;
}) {
  const colors = useThemeStore((state) => state.colors);
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(startIndex);
  const [zoomed, setZoomed] = useState(false);
  const [zoomResetKey, setZoomResetKey] = useState(0);
  const viewerRef = React.useRef<FlatList>(null);
  const current = photos[index];

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      viewerRef.current?.scrollToIndex({ index: startIndex, animated: false });
    });
    return () => cancelAnimationFrame(frame);
  }, [startIndex]);

  const savePhoto = () => {
    if (!current) return;
    Alert.alert('Download photo', 'Save this photo to your in-app downloads?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Download',
        onPress: async () => {
          try {
            const directory = new Directory(Paths.document, 'saka-downloads');
            if (!directory.exists) directory.create({ intermediates: true });
            const extension = current.image.split('?')[0].match(/\.([a-z0-9]+)$/i)?.[1] ?? 'jpg';
            const file = new File(directory, `hike-photo-${Date.now()}.${extension}`);
            await File.downloadFileAsync(current.image, file);
            Alert.alert('Downloaded', 'Photo saved in your SAKA downloads.');
          } catch (error) {
            console.warn('[JournalShowcase] download failed:', error);
            Alert.alert('Download failed', 'The photo could not be saved.');
          }
        },
      },
    ]);
  };

  return (
    <Modal {...FULLSCREEN_MODAL_PROPS} visible animationType="fade" onRequestClose={onClose}>
      <View style={[styles.viewer, { paddingTop: insets.top, paddingBottom: 1 }]}>
        <View style={styles.viewerTop}>
          <View style={styles.viewerTools}>
            <TouchableOpacity
              style={styles.viewerTool}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close photo"
            >
              <Ionicons name="close" size={24} color={colors.accent} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.viewerTool}
              onPress={savePhoto}
              accessibilityRole="button"
              accessibilityLabel="Download photo"
            >
              <Ionicons name="download-outline" size={22} color={colors.accent} />
            </TouchableOpacity>
          </View>
        </View>
        <FlatList
          ref={viewerRef}
          data={photos}
          style={styles.viewerPages}
          horizontal
          pagingEnabled
          initialScrollIndex={startIndex}
          extraData={index}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          keyExtractor={(_, i) => String(i)}
          showsHorizontalScrollIndicator={false}
          scrollEnabled={!zoomed}
          onMomentumScrollEnd={(e) => {
            setIndex(Math.round(e.nativeEvent.contentOffset.x / width));
            setZoomed(false);
          }}
          renderItem={({ item, index: photoIndex }) => (
            <ZoomableView
              key={`${item.image}-${photoIndex === index ? 'current' : 'other'}-${zoomResetKey}`}
              doubleTapMaxDuration={350}
              accentColor={colors.accent}
              onZoomChange={(isZoomed) => {
                if (photoIndex === index) setZoomed(isZoomed);
              }}
              style={{ width, flex: 1 }}
            >
              <Image source={{ uri: item.image }} style={{ width: '100%', height: '100%' }} contentFit="contain" />
            </ZoomableView>
          )}
        />
        {photos.length > 1 ? (
          <FlatList
            horizontal
            data={photos}
            style={styles.thumbnailList}
            keyExtractor={(_, i) => `thumb-${i}`}
            contentContainerStyle={styles.thumbnailRow}
            showsHorizontalScrollIndicator={false}
            renderItem={({ item, index: thumbIndex }) => (
              <TouchableOpacity
                style={[styles.thumbnail, thumbIndex === index && styles.thumbnailActive]}
                onPress={() => {
                  setIndex(thumbIndex);
                  setZoomed(false);
                  setZoomResetKey((value) => value + 1);
                  viewerRef.current?.scrollToIndex({ index: thumbIndex, animated: true });
                }}
              >
                <Image source={{ uri: item.image }} style={styles.thumbnailImage} contentFit="cover" />
              </TouchableOpacity>
            )}
          />
        ) : null}
      </View>
    </Modal>
  );
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    scroll: { flex: 1, width: '100%' },
    card: {
      marginBottom: 18,
      paddingHorizontal: 12,
      paddingTop: 12,
    },
    photoFrame: { paddingHorizontal: 16, overflow: 'hidden', backgroundColor: 'transparent' },
    singlePhotoFallback: {
      width: '100%',
      height: 180,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1,
      borderColor: colors.accent,
    },
    cardText: { paddingHorizontal: 16, paddingTop: 10, gap: 2 },
    cardTitle: { color: colors.text, fontSize: 16, fontWeight: '800' },
    cardSub: { color: colors.textMuted, fontSize: 12 },
    state: { alignItems: 'center', padding: 32, gap: 6 },
    emptyTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
    emptyBody: { color: colors.textMuted, fontSize: 12, textAlign: 'center' },
    viewer: { flex: 1, backgroundColor: '#000' },
    viewerPages: { flex: 1 },
    viewerTop: {
      height: 58,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      paddingHorizontal: 12,
      marginBottom: 12,
    },
    viewerTools: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    viewerTool: {
      width: 44,
      height: 44,
      position: 'relative',
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.accentBorder,
      marginLeft: -1,
    },
    thumbnailList: { height: 64, flexGrow: 0, flexShrink: 0, marginTop: 12 },
    thumbnailRow: {
      height: 64,
      flexGrow: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingHorizontal: 12,
    },
    thumbnail: {
      width: 58,
      height: 58,
      borderRadius: 6,
      overflow: 'hidden',
      borderWidth: 2,
      borderColor: 'transparent',
    },
    thumbnailActive: { borderColor: colors.accent },
    thumbnailImage: { width: '100%', height: '100%' },
  });
}