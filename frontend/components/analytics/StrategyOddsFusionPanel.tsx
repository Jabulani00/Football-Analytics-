import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';

import BookmakerFixtures from '@/components/analytics/BookmakerFixtures';
import FilterDropdown from '@/components/shared/FilterDropdown';
import type { BookFixture } from '@/services/bookmakerClassification';
import { compareReference } from '@/services/bookmakerValue';
import type { Fixture } from '@/services/oddAlerts';
import {
  loadStrategyOddsReview, strategyFixtureReviewScope, strategyOddsFixtures, strategyPinnacleReference,
  type StrategyOddsResult, type StrategyOddsTeam,
} from '@/services/strategyOddsFusion';
import { fonts, spacing, theme } from '@/styles/theme';
import type { BetSlipLeg } from '@/types/analytics';

type Props = {
  teams: readonly StrategyOddsTeam[];
  fixtures: readonly Fixture[];
  fixtureReviewExclusions?: ReadonlyMap<number, string>;
  mode: 'teams' | 'fixtures';
  strategyName?: string;
  scopeIssue?: string;
  loading?: boolean;
  selectedLegs: readonly BetSlipLeg[];
  onToggleLeg?: (leg: BetSlipLeg) => void;
  onClose: () => void;
};

type Loaded = { fixture: Fixture; odds: StrategyOddsResult };
const MAX_REVIEW_FIXTURES = 4;
const teamKey = (team: StrategyOddsTeam) => JSON.stringify([team.competitionId, team.competition, team.teamId, team.name]);
const fixtureName = (fixture: Fixture) => `${fixture.home.name} vs ${fixture.away.name}`;
const priceKey = (fixture: Fixture, book: BookFixture) => `${fixture.id}:${book.bookmaker}:${book.id}`;
const time = (unix: number) => new Date(unix * 1000).toLocaleString();

export default function StrategyOddsFusionPanel({
  teams, fixtures, fixtureReviewExclusions, mode, strategyName, scopeIssue, loading, selectedLegs, onToggleLeg, onClose,
}: Props) {
  const [teamId, setTeamId] = useState('');
  const [showUnavailable, setShowUnavailable] = useState(false);
  const [picked, setPicked] = useState<number[]>([]);
  const [bookmaker, setBookmaker] = useState('');
  const [offerKey, setOfferKey] = useState('');
  const [loaded, setLoaded] = useState<Loaded[]>([]);
  const [details, setDetails] = useState<Record<string, BookFixture>>({});
  const [error, setError] = useState<string | null>(null);
  const [fetching, setFetching] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const teamOptions = useMemo(() => [...new Map(teams.map((team) => [
    teamKey(team), { value: teamKey(team), label: `${team.name} · ${team.competition}` },
  ])).values()], [teams]);
  const selectedTeam = teams.find((team) => teamKey(team) === teamId);
  const fixtureScope = useMemo(() => mode === 'fixtures' && !scopeIssue && !loading
    ? strategyFixtureReviewScope(fixtures, fixtureReviewExclusions) : null,
  [mode, scopeIssue, loading, fixtures, fixtureReviewExclusions]);
  const scoped = useMemo(() => {
    if (scopeIssue || loading) return [];
    if (fixtureScope) return fixtureScope.eligible;
    return selectedTeam ? strategyOddsFixtures([selectedTeam], fixtures) : [];
  }, [scopeIssue, loading, fixtureScope, selectedTeam, fixtures]);
  const selected = useMemo(() => scoped.filter((item) => picked.includes(item.id)), [scoped, picked]);
  const visible = useMemo(() => {
    const scopeKeys = new Map(selected.map((item) => [item.id, item.kickoffUnix]));
    return loaded.filter(({ fixture }) => scopeKeys.get(fixture.id) === fixture.kickoffUnix);
  }, [loaded, selected]);
  const boards = useMemo(() => {
    const result = new Map<string, Loaded & { book: BookFixture }>();
    for (const item of visible) {
      for (const book of item.odds.fixtures) {
        if (!bookmaker || bookmaker === book.bookmaker) result.set(priceKey(item.fixture, book), { ...item, book });
      }
    }
    return result;
  }, [visible, bookmaker]);
  const boardFixtures = useMemo(() => [...boards].map(([id, item]) => ({ ...item.book, id })), [boards]);
  const offers = [...boards.entries()].flatMap(([key, item]) => {
    const book = details[key] ?? item.book;
    const markets = book.markets.length
      ? book.markets
      : [{ id: 'result', name: 'Full Time', line: null, selections: [item.book.home, item.book.draw, item.book.away] }];
    return markets.flatMap((market, marketIndex) => market.selections.flatMap((price, selectionIndex) =>
      price.open && price.odds != null && Number.isFinite(price.odds) && price.odds >= 1
        ? [{
          key: `${key}:${marketIndex}:${selectionIndex}`, item, market: market.name, marketLine: market.line, price,
          label: `${item.book.name} · ${item.book.bookmaker} · ${market.name} · ${price.name} @ ${price.odds}`,
        }]
        : []));
  });
  const offer = offers.find((item) => item.key === offerKey);
  const reference = offer ? strategyPinnacleReference(
    offer.item.fixture, offer.item.book, offer.market, offer.price.name, offer.item.odds, offer.marketLine,
  ) : null;
  const referenceQuote = reference?.status === 'available' ? reference.reference : reference?.quote;
  const metrics = reference?.status === 'available' && offer?.price.odds != null
    ? compareReference(offer.price.odds, reference.reference.probability)
    : null;

  function resetOdds() {
    request.current?.abort();
    setLoaded([]);
    setDetails({});
    setOfferKey('');
    setError(null);
    setFetching(false);
  }

  async function loadOdds() {
    if (!selected.length || fetching) return;
    resetOdds();
    const controller = new AbortController();
    request.current = controller;
    setFetching(true);
    const results = await loadStrategyOddsReview(selected, controller.signal);
    if (controller.signal.aborted) return;
    setLoaded(results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []));
    const failed = selected.filter((_, index) => results[index].status === 'rejected');
    setError(failed.length ? `Odds could not be loaded for ${failed.map(fixtureName).join(', ')}.` : null);
    setFetching(false);
  }

  async function loadMarkets(id: string): Promise<BookFixture> {
    const item = boards.get(id);
    if (!item) throw new Error('This fixture is no longer selected.');
    const detail = await item.odds.loadMarkets(item.book.bookmaker, item.book.id);
    setDetails((previous) => ({ ...previous, [id]: detail }));
    setOfferKey('');
    return { ...detail, id };
  }

  function toggleLeg(leg: BetSlipLeg) {
    const kickoff = leg.kickoff == null ? NaN : Date.parse(leg.kickoff);
    if (!Number.isFinite(kickoff) || kickoff <= Date.now()) {
      setError('This fixture has started or has no verified kickoff.');
      return;
    }
    onToggleLeg?.(leg);
  }

  return <Modal visible animationType="slide" onRequestClose={onClose}>
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <View style={styles.heading}>
            <Text accessibilityRole="header" style={styles.title}>Odds Fusion</Text>
            <Text style={styles.note}>{strategyName ?? 'Current strategy'} · {mode === 'teams' ? 'Teams' : 'Fixtures'}</Text>
          </View>
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.button}>
            <Text style={styles.action}>Back to Strategy Builder</Text>
          </Pressable>
        </View>
        {scopeIssue ? <Text accessibilityRole="alert" style={styles.error}>{scopeIssue}</Text>
          : loading ? <ActivityIndicator accessibilityLabel="Loading strategy results" />
          : <>
            <Text style={styles.note}>{fixtureScope
              ? `${fixtureScope.eligible.length + fixtureScope.unavailable.length} Builder fixtures · ${scoped.length} available for odds review`
              : `${teamOptions.length} strategy teams. Upcoming fixtures are limited to the Builder’s loaded seven-day feed.`}</Text>
            {fixtureScope && fixtureScope.unavailable.length > 0 ? <>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: showUnavailable }}
                onPress={() => setShowUnavailable((open) => !open)}>
                <Text style={styles.action}>{showUnavailable ? 'Hide' : 'Show'} unavailable fixtures ({fixtureScope.unavailable.length})</Text>
              </Pressable>
              {showUnavailable ? fixtureScope.unavailable.map(({ fixture, reason }) =>
                <Text key={fixture.id} style={styles.note}>{fixtureName(fixture)} · {fixture.competition.name} · {reason}</Text>) : null}
            </> : null}
            {mode === 'teams' && teamOptions.length > 0 ? <FilterDropdown label="Strategy team"
              value={teamId} emptyLabel="Choose a team" options={teamOptions}
              onChange={(value) => { resetOdds(); setPicked([]); setTeamId(value); }} /> : null}
            {mode === 'teams' && !teamOptions.length ? <Text style={styles.note}>No teams in the current strategy results.</Text> : null}
            {((mode === 'teams' && selectedTeam) || mode === 'fixtures') && scoped.length === 0
              ? <Text style={styles.note}>No upcoming fixture in the loaded strategy scope.</Text> : null}
            {scoped.length > 0 ? <>
              <Text style={styles.note}>{selected.length} selected · {scoped.length} in scope · up to {MAX_REVIEW_FIXTURES} per comparison</Text>
              {selected.length < MAX_REVIEW_FIXTURES && scoped.some((item) => !picked.includes(item.id)) ?
                <FilterDropdown label="Add fixture to compare" value="" emptyLabel="Choose a fixture"
                  options={scoped.filter((item) => !picked.includes(item.id)).map((item) => ({
                    value: String(item.id),
                    label: `${fixtureName(item)} · ${item.competition.name} · ${time(item.kickoffUnix)}`,
                  }))}
                  onChange={(id) => { resetOdds(); setPicked((previous) => [...previous, Number(id)]); }} /> : null}
              {selected.map((item) => <Pressable accessibilityRole="button" key={item.id}
                onPress={() => { resetOdds(); setPicked((previous) => previous.filter((id) => id !== item.id)); }}>
                <Text style={styles.action}>Remove {fixtureName(item)} · {time(item.kickoffUnix)}</Text>
              </Pressable>)}
              {selected.length > 0 ? <Pressable accessibilityRole="button" disabled={fetching}
                style={styles.button} onPress={() => void loadOdds()}>
                <Text style={styles.action}>{fetching ? 'Loading prices…' : 'Load bookmaker prices'}</Text>
              </Pressable> : null}
            </> : null}
            {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
            {visible.flatMap(({ fixture, odds }) => odds.issues.map((issue) =>
              <Text key={`${fixture.id}:${issue}`} style={styles.note}>{fixtureName(fixture)}: {issue}</Text>))}
            {visible.length > 0 ? <>
              <FilterDropdown label="Bookmaker" value={bookmaker} onChange={setBookmaker}
                options={[{ value: '', label: 'Both' }, { value: 'Hollywoodbets', label: 'Hollywoodbets' }, { value: 'Betway', label: 'Betway' }]} />
              <BookmakerFixtures fixtures={boardFixtures}
                loadMarkets={loadMarkets} selectedLegs={selectedLegs} onToggleLeg={onToggleLeg ? toggleLeg : undefined} />
              {offers.length ? <FilterDropdown label="Compare a selection with Pinnacle"
                value={offerKey} emptyLabel="Choose a market and outcome"
                options={offers.map((item) => ({ value: item.key, label: item.label }))} onChange={setOfferKey} /> : null}
              {offer && reference ? <View style={styles.result}>
                <Text style={styles.label}>{offer.label}</Text>
                <Text style={styles.note}>Pinnacle closing-mode price {referenceQuote ? referenceQuote.odds.toFixed(2) : 'unavailable'}</Text>
                {referenceQuote ? <Text style={styles.note}>Received {new Date(referenceQuote.capturedAt).toLocaleString()}</Text> : null}
                {metrics ? <Text style={styles.note}>Pinnacle fair odds {metrics.fairOdds?.toFixed(4)} · Value relative to bookmaker {metrics.valueRelativePct.toFixed(4)}%</Text> : null}
                {reference.status === 'unavailable' ? <Text style={styles.note}>{reference.reason}</Text> : null}
              </View> : null}
              <Text style={styles.note}>{selectedLegs.length} selections in the shared bet slip. Review tickets in Bet Slip before hand-off.</Text>
            </> : null}
          </>}
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.bg },
  content: { padding: spacing.md, gap: spacing.md },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  heading: { gap: spacing.xs },
  title: { fontFamily: fonts.display, fontSize: 26, color: theme.textPrimary },
  label: { fontFamily: fonts.bodySemiBold, color: theme.textPrimary },
  note: { fontFamily: fonts.body, color: theme.textMuted },
  error: { fontFamily: fonts.body, color: theme.loss },
  action: { fontFamily: fonts.bodySemiBold, color: theme.accentBlue },
  button: { alignSelf: 'flex-start', borderWidth: 1, borderColor: theme.borderStrong, borderRadius: 6, padding: spacing.sm, backgroundColor: theme.surface },
  result: { borderWidth: 1, borderColor: theme.border, borderRadius: 6, backgroundColor: theme.surface, padding: spacing.md, gap: spacing.xs },
});
