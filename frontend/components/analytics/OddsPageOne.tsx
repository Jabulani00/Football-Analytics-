import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import BookmakerFixtures from '@/components/analytics/BookmakerFixtures';
import FilterDropdown from '@/components/shared/FilterDropdown';
import type { LiveCompetitionFeed } from '@/hooks/useLiveCompetitions';
import { huntStoreFromEnv } from '@/services/huntStore';
import { fetchBetwayHunt } from '@/services/betwayHunt';
import type { OddAlertsBookmaker, OddAlertsOddsMarket } from '@/services/oddAlerts';
import {
  assessMarketOpinion,
  buildOddsPageOneAnalysis,
  buildOddsPageOneFixturesWithFallback,
  confirmedHollywoodFixtureIds,
  confirmedBetwayFixtureIds,
  filterOddsPageOneFixtures,
  oddsPageOneMarketFilters,
  oddsPageOneLocationOptions,
  parseOddAlertsModelProbability,
  type OpinionSelection,
  type ParsedOddAlertsModelProbability,
} from '@/services/oddsPageOne';
import type { BookFixture } from '@/services/bookmakerClassification';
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
const time = (value: string | null) => value && Number.isFinite(Date.parse(value))
  ? new Date(value).toLocaleString()
  : 'Time unavailable';

function Opinion({ title, selections, teamPair = false }: {
  title: string; selections: OpinionSelection[]; teamPair?: boolean;
}) {
  const result = assessMarketOpinion(selections);
  const bookTied = result.bookOrder.length > 1 && selections.find(s => s.name === result.bookOrder[0])?.price.odds
    === selections.find(s => s.name === result.bookOrder[1])?.price.odds;
  return <View style={styles.analysis}>
    <Text style={styles.heading}>{title}</Text>
    {selections.map(s => <Text style={styles.text} key={s.name}>
      {s.name}: website {s.price.odds == null ? 'unavailable' : `${s.price.odds}${!s.price.open ? ' (closed)' : ''}`}; MM {s.probability != null && Number.isFinite(s.probability)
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

function modelStatusMessage(parsed: ParsedOddAlertsModelProbability | undefined): string {
  if (!parsed) return 'OddAlerts model probability was not included in this fixture row.';
  if (parsed.state === 'missing_probability') return 'OddAlerts returned no probability payload for this fixture.';
  if (parsed.state === 'invalid_probability') return 'OddAlerts probabilities are invalid or incomplete for Home, Draw, or Away.';
  return parsed.unavailableMarkets.length
    ? `Valid Home/Draw/Away probabilities loaded. Model markets unavailable: ${parsed.unavailableMarkets.join(', ')}.`
    : 'Valid OddAlerts Home/Draw/Away probabilities loaded.';
}

export default function OddsPageOne({
  feed,
  feedReady,
  bookmaker,
  bookmakers,
  marketCatalog,
  bookmakerLoading,
  marketsLoading,
  bookmakerError,
  marketsError,
  onSelectBookmaker,
}: {
  feed: LiveCompetitionFeed;
  feedReady: boolean;
  bookmaker: OddAlertsBookmaker | null;
  bookmakers: readonly OddAlertsBookmaker[];
  marketCatalog: readonly OddAlertsOddsMarket[];
  bookmakerLoading: boolean;
  marketsLoading: boolean;
  bookmakerError: string | null;
  marketsError: string | null;
  onSelectBookmaker: (id: number | null) => void;
}) {
  const [marketView, setMarketView] = useState<MarketView>('all');
  const [agreement, setAgreement] = useState('');
  const [countryFilter, setCountryFilter] = useState('');
  const [competitionFilter, setCompetitionFilter] = useState('');
  const marketFilterCount = useMemo(
    () => oddsPageOneMarketFilters(marketCatalog).length,
    [marketCatalog],
  );
  const fixtures = useMemo<BookFixture[]>(() => feedReady && bookmaker
    ? buildOddsPageOneFixturesWithFallback(feed.fixtures, bookmaker, bookmakers, marketCatalog, feed.fetchedAt ?? '')
    : [],
  [feedReady, bookmaker, bookmakers, marketCatalog, feed.fixtures, feed.fetchedAt]);
  const allLocations = useMemo(
    () => oddsPageOneLocationOptions(fixtures, ''),
    [fixtures],
  );
  const selectedCountry = allLocations.countries.includes(countryFilter) ? countryFilter : '';
  const competitionsForCountry = useMemo(
    () => selectedCountry ? oddsPageOneLocationOptions(fixtures, selectedCountry).competitions : [],
    [fixtures, selectedCountry],
  );
  const selectedCompetition = competitionsForCountry.includes(competitionFilter) ? competitionFilter : '';
  const locationFiltered = useMemo(
    () => filterOddsPageOneFixtures(fixtures, selectedCountry, selectedCompetition),
    [fixtures, selectedCountry, selectedCompetition],
  );
  const modelResults = useMemo(() => {
    const result = new Map<number, ParsedOddAlertsModelProbability>();
    for (const fixture of feed.fixtures) {
      result.set(fixture.id, parseOddAlertsModelProbability(fixture.probability));
    }
    return result;
  }, [feed.fixtures]);
  const analyses = useMemo(() => new Map(fixtures.map((fixture) => {
    const parsed = modelResults.get(Number(fixture.id));
    return [
      fixture.id,
      buildOddsPageOneAnalysis(fixture, parsed?.state === 'available' ? parsed.model : null),
    ] as const;
  })), [fixtures, modelResults]);
  const availableModelCount = locationFiltered.filter((fixture) =>
    modelResults.get(Number(fixture.id))?.state === 'available',
  ).length;
  const filtered = locationFiltered.filter((fixture) =>
    !agreement || assessMarketOpinion(analyses.get(fixture.id)?.teams ?? []).status === agreement,
  );
  const listing = useQuery({
    queryKey: ['odds-page-one', 'hollywood-current-listing'],
    queryFn: () => huntStoreFromEnv().currentListing({ limit: 20_000 }),
    staleTime: 60_000,
    refetchInterval: 60_000,
  });
  const nowMinute = Math.floor(Date.now() / 60_000) * 60_000;
  const betwayListing = useQuery({
    queryKey: ['odds-page-one', 'betway-current-listing'],
    queryFn: () => fetchBetwayHunt(),
    staleTime: 60_000,
    refetchInterval: 60_000,
  });
  const betwayFixtureIds = useMemo(
    () => feedReady ? confirmedBetwayFixtureIds(feed.fixtures, betwayListing.data?.currentEvents ?? [], nowMinute) : new Set<number>(),
    [feedReady, feed.fixtures, betwayListing.data, nowMinute],
  );
  const hollywoodFixtureIds = useMemo(
    () => feedReady ? confirmedHollywoodFixtureIds(feed.fixtures, listing.data ?? [], nowMinute) : new Set<number>(),
    [feedReady, feed.fixtures, listing.data, nowMinute],
  );
  const latestHollywoodSeen = listing.data?.reduce<string | null>((latest, event) => {
    const seenAt = Date.parse(event.last_seen);
    return Number.isFinite(seenAt) && (latest == null || seenAt > Date.parse(latest))
      ? event.last_seen
      : latest;
  }, null) ?? null;

  return <View style={styles.container}>
    <Text accessibilityRole="header" style={styles.title}>Odds Page 1</Text>
    <Text style={styles.text}>All competitions in the OddAlerts three-day fixture feed. Choose your preferred OddAlerts bookmaker. If it has no supported prices for a fixture, another available bookmaker is used in alphabetical slug order. Each fixture uses one bookmaker throughout, shown on its card. Prices are stored closing prices, not guaranteed current website quotes. Feed request started: {feedReady ? feed.fetchedAt ? time(feed.fetchedAt) : feed.loading ? 'In progress' : 'Not yet captured' : 'Not started'}.</Text>
    <FilterDropdown
      label="OddAlerts bookmaker"
      value={bookmaker ? String(bookmaker.id) : ''}
      options={bookmakers.map((item) => ({ value: String(item.id), label: item.name }))}
      onChange={(value) => onSelectBookmaker(value ? Number(value) : null)}
    />
    <View style={styles.controls}>
      <FilterDropdown
        label="Country / category"
        value={selectedCountry}
        options={[
          { value: '', label: 'All countries / categories' },
          ...allLocations.countries.map((value) => ({ value, label: value })),
        ]}
        onChange={(value) => {
          setCountryFilter(value);
          setCompetitionFilter('');
        }}
      />
      <FilterDropdown
        label="Competition"
        value={selectedCompetition}
        emptyLabel={selectedCountry ? 'All competitions' : 'Choose a country first'}
        disabled={!selectedCountry}
        options={[
          { value: '', label: 'All competitions' },
          ...competitionsForCountry.map((value) => ({ value, label: value })),
        ]}
        onChange={setCompetitionFilter}
      />
    </View>
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !feedReady || feed.loading }}
      disabled={!feedReady || feed.loading}
      onPress={feed.refresh}
      style={styles.refreshButton}
    >
      <Text style={styles.heading}>{feed.loading ? 'Refreshing OddAlerts closing prices...' : 'Refresh OddAlerts closing prices'}</Text>
    </Pressable>
    {bookmakerLoading ? <Text style={styles.text}>Loading OddAlerts bookmaker catalog...</Text> : null}
    {bookmakerError ? <Text accessibilityRole="alert" style={styles.error}>Could not load OddAlerts bookmakers: {bookmakerError}</Text> : null}
    {!bookmakerLoading && !bookmakerError && bookmakers.length === 0
      ? <Text style={styles.text}>No OddAlerts bookmakers are available for this account.</Text>
      : null}
    {marketsLoading ? <Text style={styles.text}>Loading OddAlerts betting-market catalog...</Text> : null}
    {marketsError ? <Text accessibilityRole="alert" style={styles.error}>Could not load OddAlerts betting markets: {marketsError}</Text> : null}
    {!marketsLoading && !marketsError && marketCatalog.length > 0 && marketFilterCount === 0
      ? <Text style={styles.text}>No full-time result, BTTS, or total-goals markets were found in the OddAlerts catalog.</Text>
      : null}
    <Text style={styles.text}>Hollywood fixture tick: a green tick means the current pulled listing contains a fresh, one-to-one fixture match. No tick is not proof that Hollywood does not offer the fixture.</Text>
    <Text style={styles.text}>Betway is checked independently for every OddAlerts fixture, including fixtures without a Hollywood match. A tick confirms listing presence, not open markets or executable odds. Betway sightings expire after 20 minutes.</Text>
    {listing.isError ? <Text accessibilityRole="alert" style={styles.text}>Hollywood pulled-fixture listing is unavailable; no presence tick can be confirmed.</Text>
      : latestHollywoodSeen ? <Text style={styles.text}>Latest Hollywood listing sighting: {time(latestHollywoodSeen)}.</Text>
        : listing.isPending ? <Text style={styles.text}>Checking the Hollywood pulled-fixture listing...</Text>
          : <Text style={styles.text}>No recent Hollywood pulled-fixture sightings are available to confirm.</Text>}
    {feedReady && feed.loading ? <View style={styles.loading}>
      <ActivityIndicator />
      <Text style={styles.text}>Loading all OddAlerts competition fixtures. Coverage is limited by the 45-page safety cap.</Text>
    </View> : null}
    {feedReady && feed.error ? <Text accessibilityRole="alert" style={styles.error}>
      OddAlerts refresh failed: {feed.error}{feed.fetchedAt ? ' Showing the latest successful cached scan if available.' : ''}
    </Text> : null}
    {feedReady && feed.fetchedAt ? <Text style={feed.truncated ? styles.error : styles.text}>
      {feed.truncated
        ? `Incomplete OddAlerts scan: fetched ${feed.pagesFetched} of ${feed.totalPages ?? 'at least 45'} pages. Fixtures beyond the page cap are not shown.`
        : `OddAlerts scan: ${feed.fixtures.length} fixtures across ${feed.pagesFetched} page${feed.pagesFetched === 1 ? '' : 's'}${feed.totalPages == null ? '' : ` (reported ${feed.totalPages})`}.`}
    </Text> : null}
    {feedReady && !feed.loading && !feed.error && !feed.fetchedAt
      ? <Text style={styles.text}>Waiting for the OddAlerts fixture scan to start.</Text>
      : null}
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
    <Text style={styles.text}>{filtered.length} of {locationFiltered.length} fixtures match the comparison filter. Additional classification filters apply below.</Text>
    {feedReady && feed.fetchedAt && locationFiltered.length > 0 ? <Text style={styles.text}>
      OddAlerts MM coverage: {availableModelCount} of {locationFiltered.length} fixtures have valid 1X2 probabilities.
    </Text> : null}
    <BookmakerFixtures key={bookmaker?.id ?? 'no-bookmaker'} fixtures={filtered} showLocationFilters={false}
      readOnlyPrices observationLabel="OddAlerts feed request started"
      marketView={marketView}
      renderFixtureAnalysis={fixture => {
        const analysis = analyses.get(fixture.id);
        const modelStatus = modelStatusMessage(modelResults.get(Number(fixture.id)));
        const hasHollywoodMatch = hollywoodFixtureIds.has(Number(fixture.id));
        return analysis ? <>
          <Text style={styles.text}>{fixture.bookmaker !== bookmaker?.name
            ? `Fallback odds source: ${fixture.bookmaker}. ${bookmaker?.name ?? 'Preferred bookmaker'} has no supported prices for this fixture.`
            : fixture.markets.some(market => market.selections.some(selection => selection.open && selection.odds != null))
              ? `Odds source: ${fixture.bookmaker} (preferred).`
              : 'No supported prices available from the OddAlerts bookmakers checked. Fixture retained.'}</Text>
          <Text style={!betwayListing.isError && !betwayListing.isPending && betwayFixtureIds.has(Number(fixture.id)) ? styles.hollywoodConfirmed : styles.text}>
            {betwayListing.isError ? 'Betway presence unavailable - listing could not be loaded.'
              : betwayListing.isPending ? 'Checking the Betway pulled-fixture listing...'
                : betwayFixtureIds.has(Number(fixture.id)) ? '✓ Betway - confirmed in the fresh pulled-fixture listing.'
                  : 'Betway - no fresh fixture match confirmed.'}
          </Text>
          <Text style={hasHollywoodMatch ? styles.hollywoodConfirmed : styles.text}>
            {listing.isError
              ? 'Hollywood presence not confirmed - the pulled-fixture listing is unavailable.'
              : listing.isPending
                ? 'Checking the Hollywood pulled-fixture listing...'
              : hasHollywoodMatch
                ? '✓ Confirmed in the fresh Hollywood pulled-fixture listing.'
                : 'No fresh Hollywood pulled-fixture match confirmed.'}
          </Text>
          <Text style={styles.text}>OddAlerts MM status: {modelStatus}</Text>
          <Opinion title="Home/away MM and Bookie T1/T2" selections={analysis.teams} teamPair />
          {analysis.markets.filter(m => marketView === 'all' || (marketView === 'three_way' ? m.selections.length === 3 : m.selections.length === 2))
            .map(m => <Opinion key={m.title} title={m.title} selections={m.selections} />)}
        </> : null;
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
  error: { color: theme.loss, fontFamily: fonts.body, fontSize: 12, lineHeight: 20 },
  hollywoodConfirmed: { color: theme.accentGreen, fontFamily: fonts.bodySemiBold, fontSize: 12, lineHeight: 20 },
  loading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  refreshButton: { alignSelf: 'flex-start', paddingVertical: spacing.xs },
});
