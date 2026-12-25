import React, { useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { TaxonomyNode } from '../../types/wildtrack';
import { type AppThemeColors, useThemeStore } from '../../theme/appTheme';

interface TaxonomyTreeProps {
  taxonomy?: TaxonomyNode;
  source?: 'GBIF' | 'iNaturalist';
  embedded?: boolean;
}

export const TaxonomyTree: React.FC<TaxonomyTreeProps> = ({ taxonomy, source, embedded = false }) => {
  const colors = useThemeStore((state) => state.colors);
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [expanded, setExpanded] = useState(true);

  if (!taxonomy || !source) {
    return null;
  }

  const entries = [
    { label: 'Kingdom', value: taxonomy.kingdom },
    { label: 'Phylum', value: taxonomy.phylum },
    { label: 'Class', value: taxonomy.class },
    { label: 'Order', value: taxonomy.order },
    { label: 'Family', value: taxonomy.family },
    { label: 'Genus', value: taxonomy.genus },
    { label: 'Species', value: taxonomy.species },
  ].filter((entry) => Boolean(entry.value?.trim()));

  if (entries.length === 0) {
    return null;
  }

  return (
    <View style={[styles.container, embedded && styles.embeddedContainer]}>
      <Pressable style={styles.header} onPress={() => setExpanded((prev) => !prev)}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>Taxonomic classification</Text>
          <Text style={styles.subtitle}>Source: {source}</Text>
        </View>
        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={20} color={colors.textMuted} />
      </Pressable>

      {expanded && (
        <View style={styles.list}>
          {entries.map((entry) => (
            <View key={entry.label} style={styles.entryRow}>
              <Text style={styles.rank}>{entry.label}</Text>
              <Text style={styles.value}>{entry.value}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
};

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    container: {
      backgroundColor: colors.surface,
      borderRadius: 18,
      padding: 16,
      borderWidth: 1,
      borderColor: colors.border,
    },
    embeddedContainer: {
      backgroundColor: 'transparent',
      borderWidth: 0,
      borderRadius: 0,
      padding: 0,
    },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
    titleRow: { flex: 1, paddingRight: 10 },
    title: { fontSize: 13, fontWeight: '700', color: colors.text },
    subtitle: { fontSize: 10, color: colors.textMuted, marginTop: 2 },
    list: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 },
    entryRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
    rank: { fontSize: 9, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5 },
    value: { fontSize: 12, color: colors.text, fontWeight: '500' },
  });
}