import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import BookmakerFixtures from '@/components/analytics/BookmakerFixtures';
import FilterDropdown from '@/components/shared/FilterDropdown';
import type { HollywoodPopularOddsState } from '@/hooks/useHollywoodPopularOdds';
import { hollywoodFixture } from '@/services/bookmakerFixtures';
import { fetchEventDetail } from '@/services/hollywoodbets';
import { assessMarketOpinion, buildPageOneAnalyses, type OpinionSelection } from '@/services/oddsPageOne';
import type { BetSlipLeg } from '@/types/analytics';
import { fonts, spacing, theme } from '@/styles/theme';

type MarketView = 'all' | 'three_way' | 'opposing';
const STATUS = {
  agree: 'Agree - alignment / comfort',
  disagree: 'Disagree - opportunity to investigate',
  no_preference: 'No preferred choice - price difference is below 0.30',
  no_model: 'MM unavailable - no agreement conclusion',
  model_tie: 'MM probabilities are tied - no agreement conclusion',
  unavailable: 'Unavailable - all compared prices must be open and valid',
};
function Opinion({ title, selections, teamPair = false }: {
  title: string; selections: OpinionSelection[]; teamPair?: boolean;
}) {
  const result = assessMarketOpinion(selections);
  const bookTied = result.bookOrder.length > 1 && selections.find(s => s.name === result.bookOrder[0])?.price.odds
    === selections.find(s => s.name === result.bookOrder[1])?.price.odds;
  return <View style={styles.analysis}>
    <Text style={styles.heading}>{title}</Text>
    {selections.map(s => <Text style={styles.text} key={s.name}>
      {s.name}: website {s.price.odds ?? 'unavailable'}{!s.price.open ? ' (closed)' : ''}; MM {s.probability != null && Number.isFinite(s.probability)
        && s.probability >= 0 && s.probability <= 1 ? `${(s.probability * 100).toFixed(2)}%` : 'unavailable'}
    </Text>)}
    {result.bookOrder.length > 0 ? <Text style={styles.text}>
      {bookTied ? 'Bookie prices are tied; no T1/T2 allocation.' : teamPair
        ? `Bookie T1: ${result.bookOrder[0]}; Bookie T2: ${result.bookOrder[1]}`
        : `Bookie order (shortest first): ${result.bookOrder.join(' > ')}`}
    </Text> : null}
    <Text style={styles.text}>{result.machineOrder.length ? teamPair
      ? `MM T1: ${result.machineOrder[0]}; MM T2: ${result.machineOrder[1]}`
      : `MM order (highest probability first): ${result.machineOrder.join(' > ')}`
      : 'MM T1/T2: unavailable or tied'}</Text>
    <Text style={[styles.heading, result.status === 'agree' && styles.agree]}>{STATUS[result.status]}</Text>
  </View>;
}

export default function OddsPageOne({ live, selectedLegs, onAddLeg }: {
  live: HollywoodPopularOddsState; selectedLegs: readonly BetSlipLeg[]; onAddLeg: (leg: BetSlipLeg) => void;
}) {
  const [marketView, setMarketView] = useState<MarketView>('all');
  const [agreement, setAgreement] = useState('');
  const context = live.tournamentId != null && live.categoryId != null
    ? { tournamentId: live.tournamentId, tournamentName: live.source?.tournamentName ?? '', countryId: live.categoryId } : undefined;
  const fixtures = useMemo(() => live.events.map(event => hollywoodFixture(event, live.observedAt,
    live.tournamentId != null && live.categoryId != null ? { tournamentId: live.tournamentId,
      tournamentName: live.source?.tournamentName ?? event.tournament, countryId: live.categoryId } : undefined)),
  [live.events, live.observedAt, live.tournamentId, live.categoryId, live.source?.tournamentName]);
  const analyses = useMemo(() => buildPageOneAnalyses(fixtures, live.events, live.rows, live.marketRows),
    [fixtures, live.events, live.rows, live.marketRows]);
  const lookupStatuses = [...live.modelLookupStatuses.values()];
  const availableModelCount = lookupStatuses.filter(status => status.state === 'available').length;
  const pendingModelCount = lookupStatuses.filter(status =>
    status.state === 'pending' || status.state === 'queued' || status.state === 'loading').length;
  const filtered = fixtures.filter(f => !agreement || assessMarketOpinion(analyses.get(f.id)?.teams ?? []).status === agreement);
  return <View style={styles.container}>
    <Text accessibilityRole="header" style={styles.title}>Odds Page 1</Text>
    <Text style={styles.text}>Website-price classifications and MM (your model) versus bookmaker choices. Home/away categories exclude the draw. Bookie T1 is the shorter-priced team; MM T1 has the higher model probability.</Text>
    <Text style={styles.text}>The 0.30 preference rule is separate from the small/big gap boundary. A shorter price still defines Bookie T1 when the gap is below 0.30, but there is no preferred choice. Three-way markets compare the two shortest prices for preference and include the draw in agreement. Disagreement is a difference of opinion, not proof of value.</Text>
    <View style={styles.controls}>
      <FilterDropdown label="Betting markets" value={marketView} onChange={v => setMarketView(v as MarketView)}
        options={[{ value: 'all', label: 'Three-way and opposing markets' }, { value: 'three_way', label: 'Three-way markets' }, { value: 'opposing', label: 'Opposing markets' }]} />
      <FilterDropdown label="Home/away MM vs bookie" value={agreement} onChange={setAgreement}
        options={[{ value: '', label: 'All comparisons' }, { value: 'agree', label: 'Agree - alignment / comfort' },
          { value: 'disagree', label: 'Disagree - investigate opportunity' }, { value: 'no_preference', label: 'No preferred choice' },
          { value: 'no_model', label: 'MM unavailable' }, { value: 'model_tie', label: 'MM tied' }, { value: 'unavailable', label: 'Prices unavailable' }]} />
    </View>
    <Text style={styles.text}>{filtered.length} of {fixtures.length} fixtures match the comparison filter. Additional classification filters apply below.</Text>
    {fixtures.length > 0 ? <Text style={styles.text}>
      OddAlerts MM coverage: {availableModelCount} of {fixtures.length} fixtures have valid 1X2 probabilities
      {pendingModelCount > 0 ? ` · ${pendingModelCount} lookups pending` : ''}.
    </Text> : null}
    <BookmakerFixtures key={`${live.categoryId}-${live.tournamentId}`} fixtures={filtered} selectedLegs={selectedLegs} onToggleLeg={onAddLeg} showLocationFilters={false}
      marketView={marketView}
      renderFixtureAnalysis={fixture => {
        const analysis = analyses.get(fixture.id);
        const modelStatus = live.modelLookupStatuses.get(Number(fixture.id));
        return analysis ? <>
          <Text style={styles.text}>
            OddAlerts MM status: {modelStatus?.message ?? 'Lookup has not started.'}
          </Text>
          <Opinion title="Home/away MM and Bookie T1/T2" selections={analysis.teams} teamPair />
          {analysis.markets.filter(m => marketView === 'all' || (marketView === 'three_way' ? m.selections.length === 3 : m.selections.length === 2))
            .map(m => <Opinion key={m.title} title={m.title} selections={m.selections} />)}
        </> : null;
      }}
      loadMarkets={async id => {
        const event = await fetchEventDetail(Number(id));
        if (!event || String(event.id) !== id) throw new Error('This fixture is no longer offered by Hollywoodbets.');
        const original = fixtures.find(f => f.id === id);
        if (!original || event.startTime !== original.kickoff) throw new Error('Fixture kickoff changed. Refresh prices before opening markets.');
        return hollywoodFixture(event, new Date().toISOString(), context);
      }} />
  </View>;
}
const styles = StyleSheet.create({
  container: { gap: spacing.sm }, controls: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  title: { color: theme.textPrimary, fontFamily: fonts.bodySemiBold, fontSize: 20 },
  heading: { color: theme.textPrimary, fontFamily: fonts.bodySemiBold, fontSize: 13 },
  text: { color: theme.textMuted, fontFamily: fonts.body, fontSize: 12, lineHeight: 20 },
  analysis: { gap: spacing.xs, paddingVertical: spacing.sm, borderTopWidth: 1, borderColor: theme.border },
  agree: { color: theme.accentGreen },
});
