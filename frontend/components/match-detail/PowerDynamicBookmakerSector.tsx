import FilterDropdown from '@/components/shared/FilterDropdown';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import BookmakerFixtures from '@/components/analytics/BookmakerFixtures';
import type { BookFixture } from '@/services/bookmakerClassification';
import type { Fixture } from '@/services/oddAlerts';
import { loadPowerDynamicBookmakerReview, type StrategyOddsResult } from '@/services/strategyOddsFusion';
import { theme, spacing } from '@/styles/theme';

type Loaded = { fixture: Fixture; odds: StrategyOddsResult };
export default function PowerDynamicBookmakerSector({ fixtures }: { fixtures: readonly Fixture[] }) {
  const [bookmaker, setBookmaker] = useState('');
  const [loaded, setLoaded] = useState<Loaded[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const scopeKey = JSON.stringify(fixtures.map(f => [f.id, f.kickoffUnix, f.home.name, f.away.name, f.competition.id]));
  useEffect(() => {
    request.current?.abort(); setLoaded([]); setLoading(false); setError(null);
    return () => request.current?.abort();
  }, [scopeKey]);
  async function load() {
    request.current?.abort();
    const controller = new AbortController(); request.current = controller;
    setLoading(true); setError(null); setLoaded([]);
    try {
      const result = await loadPowerDynamicBookmakerReview(fixtures, controller.signal);
      if (!controller.signal.aborted) setLoaded(result);
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Bookmaker prices unavailable.');
    } finally { if (!controller.signal.aborted) setLoading(false); }
  }
  const boards = new Map<string, { book: BookFixture; odds: StrategyOddsResult }>();
  for (const row of loaded) for (const book of row.odds.fixtures) {
    boards.set(`${row.fixture.id}:${book.bookmaker}:${book.id}`, { book, odds: row.odds });
  }
  const text = { color: theme.textPrimary };
  return <View style={{ gap: spacing.sm }}>
    <Text style={text}>Bookmaker fixture classifications</Text>
    <Text style={text}>Reviews {fixtures.length} upcoming fixtures in this scope. Selected Power Dynamics in-options apply first; bookmaker filters below narrow those results. Each bookmaker is assessed separately using website prices, never model prices.</Text>
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: loading || !fixtures.length }}
      disabled={loading || !fixtures.length} onPress={() => void load()}>
      <Text style={text}>{loading ? 'Loading bookmaker prices...' : 'Load / refresh bookmaker prices'}</Text>
    </Pressable>
    {loading ? <ActivityIndicator /> : null}
    {error ? <Text accessibilityRole="alert" style={text}>{error}</Text> : null}
    {loaded.map(row => row.odds.issues.length ? <Text style={text} key={row.fixture.id}>
      {row.fixture.home.name} vs {row.fixture.away.name}: {row.odds.issues.join(' ')}
    </Text> : null)}
    {loaded.length > 0 ? <FilterDropdown label="Bookmaker" value={bookmaker}
      options={[{ value: '', label: 'Both bookmakers' }, { value: 'Hollywoodbets', label: 'Hollywoodbets' }, { value: 'Betway', label: 'Betway' }]}
      onChange={setBookmaker} /> : null}
    {loaded.length > 0 ? <BookmakerFixtures
      fixtures={[...boards].filter(([, { book }]) => !bookmaker || book.bookmaker === bookmaker).map(([id, { book }]) => ({ ...book, id }))}
      loadMarkets={async id => {
        const entry = boards.get(id);
        if (!entry) throw new Error('Fixture prices are no longer in this scope.');
        const detail = await entry.odds.loadMarkets(entry.book.bookmaker, entry.book.id);
        return { ...detail, id };
      }} /> : null}
  </View>;
}
