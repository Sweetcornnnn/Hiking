import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { OccurrenceRecord } from '../../types/wildtrack';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';

interface ObservationTimelineProps {
  observations?: OccurrenceRecord[];
  embedded?: boolean;
}

export const ObservationTimeline: React.FC<ObservationTimelineProps> = ({
  observations = [],
  embedded = false,
}) => {
  const colors = useThemeStore((state) => state.colors);
  const styles = useMemo(() => createStyles(colors), [colors]);
  const visible = observations.slice(0, 5);

  if (visible.length === 0) {
    return (
      <View style={[styles.container, embedded && styles.embeddedContainer]}>
        <Text style={styles.title}>OBSERVATION TIMELINE</Text>
        <Text style={styles.emptyText}>No recent field observations available yet.</Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, embedded && styles.embeddedContainer]}>
      <Text style={styles.title}>OBSERVATION TIMELINE</Text>
      <View style={styles.observationsGrid}>
        {visible.map((item) => (
          <View key={item.id} style={styles.row}>
            <Text style={styles.source}>
              {item.source === 'inaturalist' ? 'iNaturalist' : 'GBIF'}
            </Text>
            <Text style={styles.when}>
              {item.recordedAt && Number.isFinite(new Date(item.recordedAt).getTime())
                ? new Date(item.recordedAt).toLocaleDateString()
                : 'Date not provided'}
            </Text>
            <Text style={styles.where}>
              {item.locality || item.country || 'Location not provided'}
            </Text>
            {(item.habitat || item.dataset) && (
              <Text style={styles.meta}>
                {item.habitat
                  ? `Habitat: ${item.habitat}`
                  : `Dataset: ${item.dataset}`}
              </Text>
            )}
          </View>
        ))}
      </View>
    </View>
  );
};

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    container: {
      backgroundColor: 'transparent',
      padding: 0,
    },
    embeddedContainer: {
      backgroundColor: 'transparent',
      borderWidth: 0,
      borderRadius: 0,
      padding: 0,
    },
    title: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.text,
      marginBottom: 12,
      letterSpacing: 0.2,
    },
    observationsGrid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 14 },
    row: { flexBasis: '47%', flexGrow: 1 },
    source: { fontSize: 9, color: colors.success, fontWeight: '700', marginBottom: 2 },
    when: { fontSize: 12, color: colors.text, fontWeight: '500' },
    where: { fontSize: 10, color: colors.textMuted, marginTop: 2 },
    meta: { fontSize: 9, color: colors.textMuted, marginTop: 2 },
    emptyText: { color: colors.textMuted, fontSize: 10 },
  });
}