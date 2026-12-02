import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { fonts, layout, spacing, theme } from '@/styles/theme';
import {
  formatStrategyValue,
  powerStrategySectors,
  powerStrategyTotal,
  type PowerValueStrategy,
} from '@/utils/powerDynamicValueStrategy';

export default function PowerValueStrategyAside({
  strategies,
  activeId,
  onSelect,
  onRemoveEntry,
}: {
  strategies: PowerValueStrategy[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onRemoveEntry: (strategyId: string, entryId: string) => void;
}) {
  const active = strategies.find((item) => item.id === activeId) ?? strategies[0] ?? null;
  const sectors = active ? powerStrategySectors(active) : [];
  const total = active ? powerStrategyTotal(active) : 0;
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.title}>{active?.name ?? 'Power strategy'}</Text>
        <Text style={styles.totalValue}>{formatStrategyValue(total)}</Text>
      </View>
      <Text style={styles.note}>Ticks call fixtures. These numbers are added together into one total. Kept in this browser.</Text>
      {strategies.length === 0 ? (
        <Text style={styles.empty}>No strategy yet. Type a number next to an in-option.</Text>
      ) : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {strategies.map((item) => {
              const on = item.id === active?.id;
              return (
                <Pressable key={item.id} onPress={() => onSelect(item.id)} style={[styles.chip, on && styles.chipOn]}>
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{item.name}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          {active ? (
            <View style={styles.list}>
              {active.entries.length === 0 ? <Text style={styles.empty}>This strategy has no values yet.</Text> : null}
              {sectors.map((sector) => (
                <View key={sector.sectorId} style={styles.sectorBlock}>
                  <View style={styles.sectorHead}>
                    <Text style={styles.sector}>{sector.sectorName}</Text>
                    <Text style={styles.sectorTotal}>{formatStrategyValue(sector.total)}</Text>
                  </View>
                  {sector.entries.map((entry) => (
                    <View key={entry.id} style={styles.entry}>
                      <Text style={styles.value}>{formatStrategyValue(entry.value)}</Text>
                      <View style={styles.entryBody}>
                        <Text style={styles.meta}>Option · {entry.optionLabel}</Text>
                        <Text style={styles.meta}>In-option · {entry.inOptionLabel}</Text>
                      </View>
                      <Pressable
                        onPress={() => onRemoveEntry(active.id, entry.id)}
                        accessibilityLabel={`Remove ${entry.inOptionLabel}`}
                        style={styles.remove}
                      >
                        <Text style={styles.removeText}>×</Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              ))}
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: layout.borderWidth,
    borderColor: theme.border,
    borderRadius: layout.borderRadius,
    backgroundColor: theme.surface,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  head: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.sm },
  title: { flex: 1, fontFamily: fonts.bodySemiBold, fontSize: 14, color: theme.textPrimary },
  totalValue: { fontFamily: fonts.bodySemiBold, fontSize: 22, color: theme.accentGreen },
  note: { fontFamily: fonts.body, fontSize: 12, lineHeight: 16, color: theme.textMuted },
  empty: { fontFamily: fonts.body, fontSize: 12, lineHeight: 16, color: theme.textMuted },
  chips: { gap: spacing.xs, paddingBottom: 2 },
  chip: {
    borderWidth: layout.borderWidth,
    borderColor: theme.border,
    borderRadius: layout.borderRadius,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    backgroundColor: theme.bg,
  },
  chipOn: { borderColor: theme.accentGreen, backgroundColor: 'rgba(5, 150, 105, 0.12)' },
  chipText: { fontFamily: fonts.bodyMedium, fontSize: 12, color: theme.textPrimary },
  chipTextOn: { fontFamily: fonts.bodySemiBold, color: theme.accentGreen },
  list: { gap: spacing.sm },
  sectorBlock: { gap: spacing.xs },
  sectorHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  sectorTotal: { fontFamily: fonts.bodySemiBold, fontSize: 13, color: theme.textPrimary },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderWidth: layout.borderWidth,
    borderColor: theme.border,
    borderRadius: layout.borderRadius,
    padding: spacing.xs,
  },
  entryBody: { flex: 1, gap: 1 },
  value: { width: 42, fontFamily: fonts.bodySemiBold, fontSize: 14, color: theme.textPrimary },
  sector: { flex: 1, fontFamily: fonts.bodySemiBold, fontSize: 12, color: theme.textPrimary },
  meta: { fontFamily: fonts.body, fontSize: 11, lineHeight: 15, color: theme.textMuted },
  remove: { paddingHorizontal: 6, paddingVertical: 2 },
  removeText: { fontFamily: fonts.bodySemiBold, fontSize: 16, color: theme.textMuted },
});
