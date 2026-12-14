import { isBookmakerSelected } from '@/services/bookmakerSelection';
import type { BetSlipLeg } from '@/types/analytics';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import FilterDropdown from '@/components/shared/FilterDropdown';
import { assessPair, assessTeams, filterBookFixtures, opposingPairs, isThreeWayMarket, parseFixtureGapSettings,
  type BookFixture, type FixtureFilters, type FixtureGapInput, type Price } from '@/services/bookmakerClassification';
import { filterOddsPageOneQuickFixtures, type PinnacleValueAssessment } from '@/services/oddsPageOne';
import { defaultOddsPageOneFilters, matchesOddsListing, type OddsPageOneFilters } from '@/services/oddsPageOneFilters';
import { fonts, spacing, theme } from '@/styles/theme';

type PageOneOptions = {
  marketView?: 'all' | 'three_way' | 'opposing';
  renderFixtureStatus?: (fixture: BookFixture) => ReactNode;
  readOnlyPrices?: boolean;
  observationLabel?: string;
};
type PageOneQuickValues = ReadonlyMap<string, PinnacleValueAssessment | null>;
const price = (value: number | null) => value == null ? 'Unavailable' : String(value);
const time = (value: string) => Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString() : value;
export function BookmakerSelectionButton({ selection, label, selectedLegs, onToggleLeg }: {
  selection: Price; label?: string; selectedLegs: readonly BetSlipLeg[]; onToggleLeg?: (leg: BetSlipLeg) => void;
}) {
  const leg = selection.betSlipLeg;
  const selected = leg != null && isBookmakerSelected(selectedLegs, leg);
  const available = selection.open && selection.odds != null && Number.isFinite(selection.odds) && selection.odds >= 1 && leg != null && onToggleLeg != null;
  return <Pressable accessibilityRole="button"
    accessibilityLabel={`${selected ? 'Remove' : 'Add'} ${label ?? selection.name} at ${price(selection.odds)} ${selected ? 'from' : 'to'} bet slip`}
    accessibilityState={{ selected, disabled: !available }} disabled={!available}
    onPress={() => { if (available && leg) onToggleLeg?.(leg); }}
    style={({ pressed }) => [styles.selectionButton, selected && styles.selectedButton, !available && styles.disabledButton, pressed && styles.pressedButton]}>
    <Text style={[styles.text, selected && styles.selectedText]}>{label ?? selection.name}</Text>
    <Text style={[styles.heading, selected && styles.selectedText]}>{price(selection.odds)}{selected ? '  [Selected]' : ''}</Text>
    {!selection.open ? <Text style={styles.note}>Unavailable</Text> : null}
  </Pressable>;
}
function ReadOnlyPrice({ selection, label }: { selection: Price; label?: string }) {
  return <View accessibilityLabel={`${label ?? selection.name}: ${price(selection.odds)}`} style={styles.selectionButton}>
    <Text style={styles.text}>{label ?? selection.name}</Text>
    <Text style={styles.heading}>{price(selection.odds)}</Text>
  </View>;
}
export function QuickFilterChip({ label, accessibilityLabel, selected, disabled = false, onPress }: {
  label: string; accessibilityLabel?: string; selected: boolean; disabled?: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label}
    accessibilityState={{ selected, disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.quickChip, selected && styles.quickChipActive,
      disabled && styles.quickChipDisabled, pressed && styles.quickChipPressed]}>
    <Text style={[styles.quickChipText, selected && styles.quickChipTextActive]}>{label}</Text>
  </Pressable>;
}
export function BookmakerAssessment({ fixture, gapBoundary = 1.5 }: { fixture: BookFixture; gapBoundary?: number }) {
  const result = assessTeams(fixture.home, fixture.away, gapBoundary);
  return <View style={styles.assessment}>
    <Text style={styles.heading}>HOME / AWAY CLASSIFICATION</Text>
    {result ? <>
      <Text style={styles.text}>Ratio: {price(Math.min(fixture.home.odds!, fixture.away.odds!))} / {price(Math.max(fixture.home.odds!, fixture.away.odds!))} = {result.ratio.toFixed(6)}</Text>
      <Text style={styles.heading}>Group {result.group} - {result.band}{result.category ? ` / ${result.category}` : ''}</Text>
      <Text style={styles.text}>{result.orientation === 'equal' ? 'Equal odds - neither A nor B' : result.orientation === 'A'
        ? 'A: Bigger home price / smaller away price' : 'B: Smaller home price / bigger away price'}</Text>
      <Text style={styles.text}>Team gap: {price(Math.max(fixture.home.odds!, fixture.away.odds!))} - {price(Math.min(fixture.home.odds!, fixture.away.odds!))} = {result.gap} ({result.size})</Text>
      <Text style={styles.heading}>{result.preference === 'none' ? 'No clear choice' : `${fixture.bookmaker} Expected To Win: ${result.preference === 'first' ? fixture.home.name : fixture.away.name}`}</Text>
    </> : <Text style={styles.text}>Unavailable - both home and away prices must be open and valid.</Text>}
  </View>;
}
function FixtureCard({ fixture, loadMarkets, selectedLegs, onToggleLeg, gapBoundary, marketView, renderFixtureStatus, readOnlyPrices, observationLabel, pinnacleValue }: {
  fixture: BookFixture; loadMarkets?: (id: string) => Promise<BookFixture>;
  selectedLegs: readonly BetSlipLeg[]; onToggleLeg?: (leg: BetSlipLeg) => void; gapBoundary: number;
  pinnacleValue?: PinnacleValueAssessment | null;
} & PageOneOptions) {
  const [expanded, setExpanded] = useState(false);
  const [detail, setDetail] = useState<BookFixture | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);
  useEffect(() => {
    generation.current += 1;
    setDetail(null); setError(null); setLoading(false); setExpanded(false);
    return () => { generation.current += 1; };
  }, [fixture]);
  const load = async () => {
    if (!loadMarkets) return;
    setExpanded(true); setLoading(true); setError(null);
    const request = ++generation.current;
    try { const result = await loadMarkets(fixture.id); if (generation.current === request) setDetail(result); }
    catch (err) { if (generation.current === request) setError(err instanceof Error ? err.message : 'Markets unavailable'); }
    finally { if (generation.current === request) setLoading(false); }
  };
  // Classification and filters use the same listing prices. Expanded detail is timestamped separately.
  return <View style={styles.card}>
    <Text style={styles.heading}>{fixture.bookmaker} - {fixture.name}</Text>
    <Text style={styles.text}>{[fixture.country, fixture.competition].filter(Boolean).join(' / ')} / {time(fixture.kickoff)}</Text>
    <View style={styles.row}>{(['home', 'draw', 'away'] as const).map((side) =>
      readOnlyPrices
        ? <ReadOnlyPrice key={side} selection={fixture[side]} label={`${side === 'home' ? '1' : side === 'draw' ? 'X' : '2'} - ${fixture[side].name}`} />
        : <BookmakerSelectionButton key={side} selection={fixture[side]} label={`${side === 'home' ? '1' : side === 'draw' ? 'X' : '2'} - ${fixture[side].name}`}
          selectedLegs={selectedLegs} onToggleLeg={onToggleLeg} />
    )}</View>
    <BookmakerAssessment fixture={fixture} gapBoundary={gapBoundary} />
    {renderFixtureStatus?.(fixture)}
    {pinnacleValue !== undefined ? <Text style={styles.note}>
      {pinnacleValue
        ? `Best value vs Pinnacle (no-vig 1X2): ${pinnacleValue.valuePct > 0 ? '+' : ''}${pinnacleValue.valuePct.toFixed(2)}% on ${pinnacleValue.selection}.`
        : 'Pinnacle value unavailable: a complete Pinnacle 1X2 reference is required.'}
    </Text> : null}
    <Text style={styles.note}>{observationLabel ?? 'Prices observed'}: {fixture.observedAt ? time(fixture.observedAt) : 'Time unavailable'}. Draw excluded from classification.</Text>
    {loadMarkets ? <Pressable accessibilityRole="button" accessibilityState={{ expanded }} disabled={loading}
      onPress={() => expanded ? setExpanded(false) : void load()} style={styles.button}>
      <Text style={styles.heading}>{loading ? 'Loading all markets...' : expanded ? 'Hide markets' : 'Show all markets'}</Text>
    </Pressable> : null}
    {expanded && error ? <><Text accessibilityRole="alert" style={styles.text}>{error}</Text><Pressable onPress={() => void load()}><Text style={styles.heading}>Retry markets</Text></Pressable></> : null}
    {expanded && detail && !loading && !error ? <>
      <Text style={styles.note}>Market prices observed: {detail.observedAt ? time(detail.observedAt) : 'Time unavailable'}</Text>
      {detail.markets.length === 0 ? <Text style={styles.text}>No markets returned by the bookmaker.</Text> : null}
      {detail.markets.filter(market => !marketView || (marketView === 'all' ? isThreeWayMarket(market) || opposingPairs(market).length > 0
        : marketView === 'three_way' ? isThreeWayMarket(market) : opposingPairs(market).length > 0)).map((market) => <View key={market.id} style={styles.assessment}>
        <Text style={styles.heading}>{market.name}{market.line != null ? ` / Line ${market.line}` : ''}</Text>
        <View style={styles.row}>{market.selections.map((selection, index) =>
          <BookmakerSelectionButton key={selection.betSlipLeg?.id ?? index} selection={selection} selectedLegs={selectedLegs} onToggleLeg={onToggleLeg} />
        )}</View>
        {opposingPairs(market).map((pair) => {
          const assessment = pair.second ? assessPair(pair.first, pair.second) : null;
          return <Text key={pair.label} style={styles.note}>{pair.label}: {assessment
            ? `Gap ${Math.max(pair.first.odds!, pair.second!.odds!)} - ${Math.min(pair.first.odds!, pair.second!.odds!)} = ${assessment.gap} (${assessment.size}) - ${assessment.preference === 'none' ? 'No clear choice'
              : `Bookmaker preference: ${assessment.preference === 'first' ? pair.first.name : pair.second!.name}`}`
            : 'Unavailable - opposing prices must both be open and valid'}</Text>;
        })}
      </View>)}
    </> : null}
  </View>;
}
export default function BookmakerFixtures({ fixtures, loadMarkets, showLocationFilters = true, selectedLegs = [], onToggleLeg, marketView, renderFixtureStatus, readOnlyPrices, observationLabel, pinnacleValues, oddsFilters, onOddsFiltersChange, hollywoodFixtureIds = new Set<number>(), betwayFixtureIds = new Set<number>() }: {
  fixtures: BookFixture[]; loadMarkets?: (id: string) => Promise<BookFixture>; showLocationFilters?: boolean;
  selectedLegs?: readonly BetSlipLeg[]; onToggleLeg?: (leg: BetSlipLeg) => void;
  pinnacleValues?: PageOneQuickValues;
  oddsFilters?: OddsPageOneFilters;
  onOddsFiltersChange?: (value: OddsPageOneFilters) => void;
  hollywoodFixtureIds?: ReadonlySet<number>;
  betwayFixtureIds?: ReadonlySet<number>;
} & PageOneOptions) {
  const [localOddsFilters, setLocalOddsFilters] = useState(defaultOddsPageOneFilters);
  const state = oddsFilters ?? localOddsFilters;
  const update = (patch: Partial<OddsPageOneFilters>) => {
    const next = { ...state, ...patch };
    if (onOddsFiltersChange) onOddsFiltersChange(next); else setLocalOddsFilters(next);
    setPage(0);
  };
  const filters = state.classification;
  const gapInput = state.gap;
  const { oddsAtLeast140, positivePinnacleValue } = state;
  const [page, setPage] = useState(0);
  const gap = useMemo(() => parseFixtureGapSettings(gapInput), [gapInput]);
  const hasPinnacleValues = pinnacleValues != null && fixtures.some((fixture) => pinnacleValues.get(fixture.id) != null);
  const classified = useMemo(() => gap.status === 'valid'
    ? filterBookFixtures(fixtures, filters, gap.settings)
    : [], [fixtures, filters, gap]);
  const filtered = useMemo(() => pinnacleValues == null ? classified
    : filterOddsPageOneQuickFixtures(classified, {
      oddsAtLeast140,
      positivePinnacleValue,
      bookmaker: '',
    }, pinnacleValues).filter((fixture) => matchesOddsListing(fixture.id, state, hollywoodFixtureIds, betwayFixtureIds)),
    [classified, pinnacleValues, oddsAtLeast140, positivePinnacleValue, state, hollywoodFixtureIds, betwayFixtureIds]);
  const pages = Math.max(1, Math.ceil(filtered.length / 10));
  const current = Math.min(page, pages - 1);
  const change = (key: keyof FixtureFilters, value: string) => update({ classification: { ...filters, [key]: value } });
  const select = (key: keyof FixtureFilters, label: string, values: { value: string; label: string }[], emptyLabel = 'All') =>
    pinnacleValues != null ? <View key={key} style={[styles.quickFilterCard, styles.chipGroup]}>
      <Text style={styles.filterLabel}>{label}</Text><View style={styles.quickRow}>
        {[{ value: '', label: emptyLabel }, ...values].map((option) => <QuickFilterChip key={option.value}
          label={option.label} accessibilityLabel={`${label}: ${option.label}`} selected={filters[key] === option.value}
          onPress={() => change(key, filters[key] === option.value ? '' : option.value)} />)}
      </View></View> : <FilterDropdown key={key} label={label} value={filters[key]} options={[{ value: '', label: emptyLabel }, ...values]} onChange={(value) => change(key, value)} />;
  const gapField = (key: keyof FixtureGapInput, label: string, placeholder: string) => <View key={key} style={styles.gapField}>
    <Text style={styles.filterLabel}>{label}</Text>
    <TextInput accessibilityLabel={label} value={gapInput[key]} placeholder={placeholder} placeholderTextColor={theme.textMuted}
      keyboardType="decimal-pad" onChangeText={(value) => update({ gap: { ...gapInput, [key]: value } })}
      style={styles.input} />
  </View>;
  const options = (values: string[]) => [...new Set(values.filter(Boolean))].map((value) => ({ value, label: value }));
  return <View style={styles.container}>
    <Text style={styles.heading}>BOOKMAKER FIXTURE CLASSIFICATIONS</Text>
    <Text style={styles.note}>Website decimal prices. Ratio = smaller home/away price divided by bigger; team gap = bigger minus smaller. The default small / big boundary is 1.50. The 0.30 preference rule remains separate. Classification uses unrounded values.</Text>
    {pinnacleValues != null ? <View style={styles.quickFilterCard}>
      <Text style={styles.quickFilterTitle}>QUICK FILTERS</Text>
      <Text style={styles.note}>1.40+ checks either home or away 1X2 price. Positive Pinnacle value is (no-vig Pinnacle probability × actual source price − 1) × 100; it requires a complete Pinnacle 1X2 market and is not a profit guarantee.</Text>
      {!hasPinnacleValues ? <Text style={styles.note}>No complete Pinnacle 1X2 comparison is currently available for these fixtures.</Text> : null}
      <View style={styles.quickRow}>
        <QuickFilterChip label="Odds 1.40+" selected={oddsAtLeast140}
          onPress={() => update({ oddsAtLeast140: !oddsAtLeast140 })} />
        <QuickFilterChip label="Value / robbery %" selected={positivePinnacleValue}
          disabled={!hasPinnacleValues && !positivePinnacleValue}
          onPress={() => update({ positivePinnacleValue: !positivePinnacleValue })} />
        {(['hollywood', 'betway'] as const).map((book) => <QuickFilterChip key={book}
          label={book === 'hollywood' ? 'Listed: Hollywood' : 'Listed: Betway'} selected={state[book]}
          onPress={() => update({ [book]: !state[book] })} />)}
        <Text style={styles.note}>Both listing chips match Hollywood or Betway.</Text>
      </View>
      <View style={styles.quickRow}>
        {['1A', '1B', '2A', '2B', '3A', '3B'].map((category) => <QuickFilterChip key={category}
          label={category} accessibilityLabel={`Category ${category}`} selected={filters.category === category}
          onPress={() => change('category', filters.category === category ? '' : category)} />)}
        <QuickFilterChip label="Odds far apart" selected={filters.gapSize === 'big'}
          onPress={() => change('gapSize', filters.gapSize === 'big' ? '' : 'big')} />
        <QuickFilterChip label="Odds closer" selected={filters.gapSize === 'small'}
          onPress={() => change('gapSize', filters.gapSize === 'small' ? '' : 'small')} />
      </View>
    </View> : null}
    <TextInput accessibilityLabel="Search bookmaker fixtures" placeholder="Search teams" placeholderTextColor={theme.textMuted}
      value={filters.query} onChangeText={(value) => change('query', value)} style={styles.input} />
    <View style={styles.row}>
      {showLocationFilters && fixtures.some((item) => item.country) ? select('country', 'Country / category', options(fixtures.map((item) => item.country))) : null}
      {showLocationFilters ? select('competition', 'Competition', options(fixtures.map((item) => item.competition))) : null}
      {select('group', 'Ratio group', [{ value: '1', label: '1 - Below 0.35' }, { value: '2', label: '2 - 0.35 to 0.65' }, { value: '3', label: '3 - Above 0.65' }])}
      {select('orientation', 'Orientation', [{ value: 'A', label: 'A - Bigger home / smaller away' }, { value: 'B', label: 'B - Smaller home / bigger away' }, { value: 'equal', label: 'Equal odds' }])}
      {pinnacleValues == null ? select('gapSize', 'Team gap', [{ value: 'small', label: 'Small - odds closer' }, { value: 'big', label: 'Big - odds apart' }]) : null}
      {select('gapOrder', 'Team gap order', [{ value: 'asc', label: 'Ascending - smallest first' }, { value: 'desc', label: 'Descending - biggest first' }], 'Original order')}
      {pinnacleValues == null ? select('category', 'Category', options(['1A', '1B', '2A', '2B', '3A', '3B'])) : null}
      {select('preference', 'Bookmaker choice', [{ value: 'clear', label: 'Clear choice' }, { value: 'none', label: 'No clear choice' }, { value: 'unavailable', label: 'Unavailable prices' }])}
      {select('side', 'Preferred team', [{ value: 'first', label: 'Home' }, { value: 'second', label: 'Away' }])}
    </View>
    <View style={styles.row}>
      {gapField('boundary', 'Small / big gap boundary', '1.50')}
      {gapField('min', 'Minimum team gap', 'No minimum')}
      {gapField('max', 'Maximum team gap', 'No maximum')}
    </View>
    {gap.status === 'valid' ? <Text style={styles.note}>
      Small is below {gap.settings.boundary}; big is {gap.settings.boundary} or more. Minimum and maximum are inclusive; enter the same value in both to find an exact gap. Unavailable team prices sort last.
    </Text> : <Text accessibilityRole="alert" style={styles.error}>{gap.reason}</Text>}
    <Pressable accessibilityRole="button" onPress={() => {
      update({ ...defaultOddsPageOneFilters(), country: state.country, competition: state.competition, marketView: state.marketView, bookmakerId: state.bookmakerId });
    }}><Text style={styles.heading}>Clear filters</Text></Pressable>
    <Text style={styles.note}>{filtered.length} matching fixtures / {fixtures.length} returned. Page {current + 1} of {pages}</Text>
    {filtered.length === 0 && gap.status === 'valid' ? <Text style={styles.text}>No fixtures match these filters.</Text> : null}
    {gap.status === 'valid' ? filtered.slice(current * 10, (current + 1) * 10).map((fixture) =>
      <FixtureCard key={`${fixture.bookmaker}-${fixture.id}`} fixture={fixture} loadMarkets={loadMarkets}
        selectedLegs={selectedLegs} onToggleLeg={onToggleLeg} gapBoundary={gap.settings.boundary}
        marketView={marketView} renderFixtureStatus={renderFixtureStatus} readOnlyPrices={readOnlyPrices}
        observationLabel={observationLabel} pinnacleValue={pinnacleValues?.get(fixture.id)} />) : null}
    <View style={styles.row}>
      <Pressable accessibilityRole="button" disabled={current === 0} onPress={() => setPage(current - 1)}><Text style={styles.heading}>Previous</Text></Pressable>
      <Pressable accessibilityRole="button" disabled={current + 1 >= pages} onPress={() => setPage(current + 1)}><Text style={styles.heading}>Next</Text></Pressable>
    </View>
  </View>;
}
const styles = StyleSheet.create({
  selectionButton: { flexGrow: 1, minWidth: 100, flexBasis: 140, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', gap: spacing.sm, padding: spacing.sm, backgroundColor: theme.surfaceMuted,
    borderWidth: 2, borderColor: 'transparent', borderRadius: 6 },
  selectedButton: { backgroundColor: '#189F84', borderColor: '#FFD43B' },
  selectedText: { color: '#FFFFFF' },
  disabledButton: { opacity: 0.5 },
  pressedButton: { opacity: 0.8 },
  container: { width: '100%', gap: spacing.sm, marginBottom: spacing.lg },
  card: { width: '100%', padding: spacing.md, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border, borderRadius: 10, gap: spacing.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  quickFilterCard: { gap: spacing.sm, padding: spacing.md, backgroundColor: theme.surface,
    borderWidth: 1, borderColor: theme.border, borderRadius: 10 },
  chipGroup: { flexGrow: 1, flexShrink: 1, flexBasis: 240, maxWidth: '100%' },
  quickFilterTitle: { color: theme.accentOrange, fontFamily: fonts.bodySemiBold, fontSize: 13 },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  quickChip: { borderWidth: 1.5, borderColor: theme.accentOrange, borderRadius: 999,
    paddingHorizontal: spacing.md, paddingVertical: 6, backgroundColor: 'rgba(234,88,12,0.07)' },
  quickChipActive: { backgroundColor: 'rgba(234,88,12,0.18)' },
  quickChipDisabled: { opacity: 0.45 },
  quickChipPressed: { opacity: 0.75 },
  quickChipText: { color: theme.accentOrange, fontFamily: fonts.bodySemiBold, fontSize: 12 },
  quickChipTextActive: { color: theme.accentOrange },
  price: { padding: spacing.sm, flexGrow: 1 },
  heading: { color: theme.textPrimary, fontFamily: fonts.bodySemiBold, fontSize: 13 },
  text: { color: theme.textPrimary, fontFamily: fonts.body, fontSize: 12, lineHeight: 20 },
  note: { color: theme.textMuted, fontFamily: fonts.body, fontSize: 12, lineHeight: 20 },
  error: { color: theme.loss, fontFamily: fonts.body, fontSize: 12, lineHeight: 20 },
  gapField: { minWidth: 160, flexGrow: 1, flexBasis: 160 },
  filterLabel: { fontFamily: fonts.bodySemiBold, fontSize: 11, color: theme.textMuted,
    letterSpacing: 0.4, textTransform: 'uppercase', marginBottom: spacing.xs },
  assessment: { paddingVertical: spacing.sm, gap: spacing.xs, borderTopWidth: 1, borderColor: theme.border },
  button: { paddingVertical: spacing.sm },
  input: { color: theme.textPrimary, fontFamily: fonts.body, padding: spacing.sm, borderWidth: 1, borderColor: theme.border, borderRadius: 8 },
});
