import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import BookmakerFixtures, { QuickFilterChip } from '@/components/analytics/BookmakerFixtures';
import type { OddsPageOneFilters } from '@/services/oddsPageOneFilters';
import type { LiveCompetitionFeed } from '@/hooks/useLiveCompetitions';
import { huntStoreFromEnv } from '@/services/huntStore';
import { fetchBetwayHunt } from '@/services/betwayHunt';
import type { OddAlertsBookmaker, OddAlertsOddsMarket } from '@/services/oddAlerts';
import { isThreeWayMarket, opposingPairs, type BookFixture, type Price } from '@/services/bookmakerClassification';
import {
  rankBookmakerPrices,
  buildOddsPageOneFixturesWithFallback,
  confirmedHollywoodFixtureIds,
  confirmedBetwayFixtureIds,
  filterOddsPageOneFixtures,
  oddsPageOneMarketFilters,
  oddsPageOneLocationOptions,
  pinnacleValueForFixture,
} from '@/services/oddsPageOne';
import { fonts, spacing, theme } from '@/styles/theme';

type MarketView = 'all' | 'three_way' | 'opposing';
const time = (value: string | null) => value && Number.isFinite(Date.parse(value))
  ? new Date(value).toLocaleString()
  : 'Time unavailable';

function BookmakerPriceOrder({ title, selections, teamPair = false }: {
  title: string; selections: readonly Price[]; teamPair?: boolean;
}) {
  const ranking = rankBookmakerPrices(selections);
  return <View style={styles.analysis}>
    <Text style={styles.heading}>{title}</Text>
    {selections.map((selection, index) => <Text style={styles.text} key={`${selection.name}-${index}`}>
      {selection.name}: website {selection.odds == null ? 'unavailable' : `${selection.odds}${!selection.open ? ' (closed)' : ''}`}
    </Text>)}
    {ranking ? <Text style={styles.text}>
      {ranking.tied ? 'Bookie prices are tied; no T1/T2 allocation.' : teamPair
        ? `Bookie T1: ${ranking.order[0]}; Bookie T2: ${ranking.order[1]}`
        : `Bookie order (shortest first): ${ranking.order.join(' > ')}`}
    </Text> : <Text style={styles.text}>Unavailable - all compared prices must be open and valid.</Text>}
    {ranking?.noClearChoice ? <Text style={styles.text}>No preferred choice - price difference is below 0.30.</Text> : null}
  </View>;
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
  oddsFilters,
  onOddsFiltersChange,
}: {
  oddsFilters: OddsPageOneFilters;
  onOddsFiltersChange: (value: OddsPageOneFilters) => void;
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
  const { marketView, country: countryFilter, competition: competitionFilter } = oddsFilters;
  const update = (patch: Partial<OddsPageOneFilters>) => onOddsFiltersChange({ ...oddsFilters, ...patch });
  const chips = (label: string, value: string, options: { value: string; label: string }[], onChange: (value: string) => void) =>
    <View style={styles.analysis}><Text style={styles.heading}>{label}</Text><View style={styles.controls}>
      {options.map((option) => <QuickFilterChip key={option.value} label={option.label}
        accessibilityLabel={`${label}: ${option.label}`} selected={value === option.value}
        onPress={() => onChange(option.value)} />)}
    </View></View>;
  const marketFilterCount = useMemo(
    () => oddsPageOneMarketFilters(marketCatalog).length,
    [marketCatalog],
  );
  const fixtures = useMemo<BookFixture[]>(() => feedReady && bookmaker
    ? buildOddsPageOneFixturesWithFallback(feed.fixtures, bookmaker, bookmakers, marketCatalog, feed.fetchedAt ?? '')
    : [],
  [feedReady, bookmaker, bookmakers, marketCatalog, feed.fixtures, feed.fetchedAt]);
  const pinnacleBookmaker = useMemo(
    () => bookmakers.find((item) => item.slug.trim().toLowerCase() === 'pinnacle'
      || item.name.trim().toLowerCase() === 'pinnacle') ?? null,
    [bookmakers],
  );
  const pinnacleFixtures = useMemo<BookFixture[]>(() => feedReady && pinnacleBookmaker
    ? buildOddsPageOneFixturesWithFallback(feed.fixtures, pinnacleBookmaker, [pinnacleBookmaker],
      marketCatalog, feed.fetchedAt ?? '')
    : [],
  [feedReady, pinnacleBookmaker, feed.fixtures, marketCatalog, feed.fetchedAt]);
  const pinnacleFixturesById = useMemo(
    () => new Map(pinnacleFixtures.map((fixture) => [fixture.id, fixture])),
    [pinnacleFixtures],
  );
  const pinnacleValues = useMemo(
    () => new Map(fixtures.map((fixture) => [
      fixture.id,
      pinnacleValueForFixture(fixture, pinnacleFixturesById.get(fixture.id)),
    ])),
    [fixtures, pinnacleFixturesById],
  );
  const allLocations = useMemo(
    () => oddsPageOneLocationOptions(fixtures, ''),
    [fixtures],
  );
  const selectedCountry = countryFilter;
  const competitionsForCountry = useMemo(
    () => oddsPageOneLocationOptions(fixtures, selectedCountry).competitions,
    [fixtures, selectedCountry],
  );
  const selectedCompetition = competitionFilter;
  const locationFiltered = useMemo(
    () => filterOddsPageOneFixtures(fixtures, selectedCountry, selectedCompetition),
    [fixtures, selectedCountry, selectedCompetition],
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
    {chips('OddAlerts bookmaker', bookmaker ? String(bookmaker.id) : '',
      bookmakers.map((item) => ({ value: String(item.id), label: item.name })),
      (value) => onSelectBookmaker(value ? Number(value) : null))}
    {chips('Country / category', selectedCountry, [{ value: '', label: 'All countries / categories' },
      ...[...new Set([...allLocations.countries, ...(selectedCountry ? [selectedCountry] : [])])].map((value) => ({ value, label: value }))],
      (country) => update({ country, competition: '' }))}
    {chips('Competition', selectedCompetition, [{ value: '', label: 'All competitions' },
      ...[...new Set([...competitionsForCountry, ...(selectedCompetition ? [selectedCompetition] : [])])].map((value) => ({ value, label: value }))],
      (competition) => update({ competition }))}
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
    <Text style={styles.text}>Bookmaker price classifications and fixture availability. Home/away categories exclude the draw. Bookie T1 is the shorter-priced team; Bookie T2 is the longer-priced team.</Text>
    <Text style={styles.text}>The 0.30 preference rule is separate from the small/big gap boundary. A shorter price still defines Bookie T1 below a 0.30 gap, but there is no preferred choice. These classifications describe bookmaker prices, not outcomes. Pinnacle value is a no-vig market benchmark, not a guarantee of profit.</Text>
    {chips('Betting markets', marketView, [{ value: 'all', label: 'Three-way and opposing markets' },
      { value: 'three_way', label: 'Three-way markets' }, { value: 'opposing', label: 'Opposing markets' }],
      (value) => update({ marketView: value as MarketView }))}
    <BookmakerFixtures key={bookmaker?.id ?? 'no-bookmaker'} fixtures={locationFiltered} showLocationFilters={false}
      readOnlyPrices observationLabel="OddAlerts feed request started"
      pinnacleValues={pinnacleValues}
      oddsFilters={oddsFilters} onOddsFiltersChange={onOddsFiltersChange}
      hollywoodFixtureIds={listing.isError || listing.isPending ? new Set<number>() : hollywoodFixtureIds}
      betwayFixtureIds={betwayListing.isError || betwayListing.isPending ? new Set<number>() : betwayFixtureIds}
      marketView={marketView}
      renderFixtureStatus={fixture => {
        const hasHollywoodMatch = hollywoodFixtureIds.has(Number(fixture.id));
        return <>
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
          <BookmakerPriceOrder
            title="Home/away Bookie T1/T2"
            selections={[fixture.home, fixture.away]}
            teamPair
          />
          {fixture.markets.filter(market => marketView === 'all'
            ? isThreeWayMarket(market) || opposingPairs(market).length > 0
            : marketView === 'three_way'
              ? isThreeWayMarket(market)
              : opposingPairs(market).length > 0)
            .map(market => <BookmakerPriceOrder
              key={`${market.id}-${market.line ?? ''}`}
              title={market.line == null || market.name.includes(String(market.line))
                ? market.name
                : `${market.name} / ${market.line}`}
              selections={market.selections}
            />)}
        </>;
      }} />
  </View>;
}
const styles = StyleSheet.create({
  container: { gap: spacing.sm }, controls: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  title: { color: theme.textPrimary, fontFamily: fonts.bodySemiBold, fontSize: 20 },
  heading: { color: theme.textPrimary, fontFamily: fonts.bodySemiBold, fontSize: 13 },
  text: { color: theme.textMuted, fontFamily: fonts.body, fontSize: 12, lineHeight: 20 },
  analysis: { gap: spacing.xs, paddingVertical: spacing.sm, borderTopWidth: 1, borderColor: theme.border },
  error: { color: theme.loss, fontFamily: fonts.body, fontSize: 12, lineHeight: 20 },
  hollywoodConfirmed: { color: theme.accentGreen, fontFamily: fonts.bodySemiBold, fontSize: 12, lineHeight: 20 },
  loading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  refreshButton: { alignSelf: 'flex-start', paddingVertical: spacing.xs },
});
