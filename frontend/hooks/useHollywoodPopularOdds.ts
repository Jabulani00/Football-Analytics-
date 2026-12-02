import { useCallback, useEffect, useState } from 'react';
import { useHollywoodNav } from '@/hooks/useHollywoodNav';
import { mergeCompetitionEvents } from '@/services/hollywoodFusionView';

import {
  buildMarketRows,
  buildFusionRows,
  type FusionRow,
  type MarketRow,
  type ModelProbs,
} from '@/services/hollywoodFusion';
import { parseOddAlertsModelProbability } from '@/services/oddsPageOne';
import { pairFixturesToEvents } from '@/services/hollywoodHunt';
import {
  BET_TYPE,
  CORE_BET_TYPE_IDS,
  fetchEvents,
  fetchEventsAllMarkets,
  type HbEvent,
} from '@/services/hollywoodbets';
import {
  fetchAllUpcomingFixtures,
  fetchAllUpcomingValue,
  fetchAllFixturesBetween,
  fetchBookmakers,
  fetchFixtureDetail,
  fetchOddsHistory,
  fetchOddsMarkets,
  fetchSeasonStandings,
  searchCompetitions,
  type OddAlertsOddsMarket,
  type RawFixtureDetail,
  type StandingRow,
} from '@/services/oddAlerts';
import {
  mergeProviderBookmakers,
  normalizeOddAlertsValueBet,
  PRIORITY_BOOKMAKERS,
  compareHollywoodWithProvider,
  type BookmakerCatalogItem,
  type CrossBookComparison,
  type NormalizedBookmakerOffer,
} from '@/services/bookmakerAdapter';
import type { StrategyFixtureContext } from '@/services/strategyEngine';
import { KICKOFF_TOLERANCE_S } from '@/services/hollywoodMatch';
import {
  matchingOddAlertsCompetitionIds,
  oddAlertsCompetitionSearchTerm,
} from '@/services/oddAlertsCompetitionMatch';
import {
  buildPinnacleFixtureOdds,
  pinnacleMarketFilters,
  pinnacleOddsWindow,
  pinnacleRowsFromFixtureOdds,
  type PinnacleFixtureMatch,
  type PinnacleFixtureOdds,
  type PinnacleOddsRow,
} from '@/services/pinnacleOdds';

type Probs = ModelProbs;

type ModelLookupState =
  | 'pending'
  | 'queued'
  | 'loading'
  | 'available'
  | 'no_match'
  | 'detail_missing'
  | 'probability_missing'
  | 'probability_invalid'
  | 'request_failed'
  | 'lookup_failed';

export type ModelLookupStatus = { state: ModelLookupState; message: string };

export type HollywoodPopularOddsState = {
  events: HbEvent[];
  observedAt: string | null;
  navigation: ReturnType<typeof useHollywoodNav>;
  categoryId: number | null;
  tournamentId: number | null;
  selectCategory: (id: number) => void;
  selectTournament: (id: number) => void;
  refresh: () => void;
  enriching: boolean;
  warning: string | null;
  fixtureCount: number;
  pricedFixtureCount: number;
  modelFixtureCount: number;
  modelLookupStatuses: Map<number, ModelLookupStatus>;
  strategyFixtureCount: number;
  rows: FusionRow[];
  /** One row per market selection we can price — the value view. */
  marketRows: MarketRow[];
  source: { tournamentName: string; categoryName: string } | null;
  bookmakers: BookmakerCatalogItem[];
  extraOffers: NormalizedBookmakerOffer[];
  comparisons: CrossBookComparison[];
  pinnacleOdds: PinnacleFixtureOdds[];
  pinnacleLoading: boolean;
  pinnacleError: string | null;
  pinnacleWarning: string | null;
  pinnacleCapturedAt: string | null;
  pinnacleHistoryRowCount: number | null;
  pinnacleMatchedFixtureCount: number;
  pinnacleCatalogMarketCount: number;
  strategyContexts: Map<number, StrategyFixtureContext>;
  loading: boolean;
  error: string | null;
};

type OddsData = Omit<HollywoodPopularOddsState,
  'navigation' | 'categoryId' | 'tournamentId' | 'selectCategory' | 'selectTournament' | 'refresh'>;

const EMPTY: OddsData = {
  events: [],
  observedAt: null,
  enriching: false,
  warning: null,
  fixtureCount: 0,
  pricedFixtureCount: 0,
  modelFixtureCount: 0,
  modelLookupStatuses: new Map(),
  strategyFixtureCount: 0,
  rows: [],
  marketRows: [],
  source: null,
  bookmakers: PRIORITY_BOOKMAKERS,
  extraOffers: [],
  comparisons: [],
  pinnacleOdds: [],
  pinnacleLoading: false,
  pinnacleError: null,
  pinnacleWarning: null,
  pinnacleCapturedAt: null,
  pinnacleHistoryRowCount: null,
  pinnacleMatchedFixtureCount: 0,
  pinnacleCatalogMarketCount: 0,
  strategyContexts: new Map(),
  loading: false,
  error: null,
};

const MAX_STRATEGY_CONTEXTS = 6;

type ModelEvidenceBundle = {
  models: Map<number, Probs>;
  modelLookupStatuses: Map<number, ModelLookupStatus>;
  strategyContexts: Map<number, StrategyFixtureContext>;
  oddAlertsFixtureByEvent: Map<number, { fixtureId: number; kickoffUnix: number | null }>;
  pinnacleRows: PinnacleOddsRow[];
  pinnacleCapturedAt: string;
};

type ModelLookupProgress = (
  models: ReadonlyMap<number, Probs>,
  statuses: ReadonlyMap<number, ModelLookupStatus>,
) => void;

function pendingModelLookupStatuses(events: readonly HbEvent[]): Map<number, ModelLookupStatus> {
  return new Map(events.map((event) => [event.id, {
    state: 'pending',
    message: 'Waiting for OddAlerts fixture matching.',
  }]));
}

function lookupFailureMessage(error: unknown): string {
  if (error instanceof Error) {
    const status = error.message.match(/OddAlerts API (\d{3})/i)?.[1];
    if (status) return `OddAlerts fixture lookup failed (HTTP ${status}).`;
    return `OddAlerts fixture lookup failed: ${error.message}`;
  }
  return 'OddAlerts fixture lookup failed with an unknown error.';
}

function fixtureRequestFailureMessage(error: unknown): string {
  if (error instanceof Error) {
    const status = error.message.match(/OddAlerts API (\d{3})/i)?.[1];
    if (status) return `OddAlerts fixture-detail request failed (HTTP ${status}).`;
    if (/timed out/i.test(error.message)) return 'OddAlerts fixture-detail request timed out.';
  }
  return 'OddAlerts fixture-detail request failed (network error).';
}

function failedModelLookupStatuses(
  events: readonly HbEvent[],
  error: unknown,
): Map<number, ModelLookupStatus> {
  const message = lookupFailureMessage(error);
  return new Map(events.map((event) => [event.id, { state: 'lookup_failed', message }]));
}

/**
 * Resolve our model's 1X2 probabilities for a set of Hollywoodbets events.
 *
 * The two providers share no ids, so events are paired to our fixtures through
 * the Section 10 matcher (`pairFixturesToEvents`) — which is what enforces the
 * country gate, kick-off tolerance and the squad-tier rules, so a reserve side
 * can never pick up the senior fixture's model.
 *
 * Every matched fixture is fetched sequentially through OddAlerts' shared
 * rate limiter and retry queue. Per-fixture status explains missing evidence.
 */
async function modelProbsForEvents(
  events: HbEvent[],
  competitionName: string,
  countryName: string,
  markets: readonly (string | number)[],
  signal: AbortSignal,
  onProgress?: ModelLookupProgress,
): Promise<ModelEvidenceBundle> {
  const models = new Map<number, Probs>();
  const modelLookupStatuses = pendingModelLookupStatuses(events);
  const strategyContexts = new Map<number, StrategyFixtureContext>();
  const oddAlertsFixtureByEvent = new Map<
    number,
    { fixtureId: number; kickoffUnix: number | null }
  >();

  const searchTerm = oddAlertsCompetitionSearchTerm(competitionName, countryName);
  const candidates = await searchCompetitions(searchTerm, signal);
  const competitionIds = matchingOddAlertsCompetitionIds(
    competitionName,
    countryName,
    candidates,
  );
  if (competitionIds.length !== 1) {
    throw new Error(competitionIds.length === 0
      ? `No exact OddAlerts competition match for ${competitionName} (${countryName}).`
      : `OddAlerts competition match for ${competitionName} (${countryName}) is ambiguous.`);
  }

  const window = pinnacleOddsWindow(
    events.map((event) => event.startTime),
    KICKOFF_TOLERANCE_S,
  );
  if (!window) throw new Error('Selected Hollywood fixtures have no valid kickoff times.');
  const includeOdds = markets.length > 0;
  const fixtures = await fetchAllUpcomingFixtures({
    competitions: String(competitionIds[0]),
    from: window.from,
    to: window.to,
    include: includeOdds ? 'odds' : undefined,
    bookmakers: includeOdds ? 'pinnacle' : undefined,
    markets: includeOdds ? markets.map(String).join(',') : undefined,
    perPage: 250,
    maxPages: 4,
  }, signal);
  const pinnacleRows = pinnacleRowsFromFixtureOdds(fixtures);
  const pinnacleCapturedAt = new Date().toISOString();
  if (fixtures.length === 0) {
    for (const event of events) {
      modelLookupStatuses.set(event.id, {
        state: 'no_match',
        message: 'No OddAlerts fixture was found in the selected competition and kickoff window.',
      });
    }
    onProgress?.(new Map(models), new Map(modelLookupStatuses));
    return {
      models,
      modelLookupStatuses,
      strategyContexts,
      oddAlertsFixtureByEvent,
      pinnacleRows,
      pinnacleCapturedAt,
    };
  }

  const keyed = fixtures.map((f) => ({
    homeName: f.home_name,
    awayName: f.away_name,
    kickoffUnix: f.unix,
    country: f.competition_country,
    league: f.competition_name,
    fixtureId: f.id,
    raw: f,
  }));

  const pairs = pairFixturesToEvents(keyed, events);
  for (const pair of pairs) {
    oddAlertsFixtureByEvent.set(pair.event.id, {
      fixtureId: pair.fixture.fixtureId,
      kickoffUnix: Number.isFinite(pair.fixture.kickoffUnix)
        ? pair.fixture.kickoffUnix
        : null,
    });
  }
  const matchedEventIds = new Set(pairs.map((pair) => pair.event.id));
  for (const event of events) {
    modelLookupStatuses.set(event.id, matchedEventIds.has(event.id)
      ? { state: 'queued', message: 'Matched to OddAlerts; probability lookup is queued.' }
      : { state: 'no_match', message: 'No OddAlerts fixture matched these teams and kickoff.' });
  }
  onProgress?.(new Map(models), new Map(modelLookupStatuses));

  const details: { eventId: number; detail: RawFixtureDetail }[] = [];

  for (const pair of pairs) {
    if (signal.aborted) {
      return { models, modelLookupStatuses, strategyContexts, oddAlertsFixtureByEvent, pinnacleRows, pinnacleCapturedAt };
    }
    modelLookupStatuses.set(pair.event.id, {
      state: 'loading',
      message: 'Loading probability data from OddAlerts.',
    });
    onProgress?.(new Map(models), new Map(modelLookupStatuses));

    let detail: RawFixtureDetail | null;
    try {
      detail = await fetchFixtureDetail(pair.fixture.fixtureId, signal);
    } catch (error) {
      if (signal.aborted) {
        return { models, modelLookupStatuses, strategyContexts, oddAlertsFixtureByEvent, pinnacleRows, pinnacleCapturedAt };
      }
      modelLookupStatuses.set(pair.event.id, {
        state: 'request_failed',
        message: fixtureRequestFailureMessage(error),
      });
      onProgress?.(new Map(models), new Map(modelLookupStatuses));
      continue;
    }
    if (signal.aborted) {
      return { models, modelLookupStatuses, strategyContexts, oddAlertsFixtureByEvent, pinnacleRows, pinnacleCapturedAt };
    }
    if (!detail) {
      modelLookupStatuses.set(pair.event.id, {
        state: 'detail_missing',
        message: 'OddAlerts returned no detail record for the matched fixture.',
      });
      onProgress?.(new Map(models), new Map(modelLookupStatuses));
      continue;
    }
    details.push({ eventId: pair.event.id, detail });
    const parsedProbability = parseOddAlertsModelProbability(detail.probability);
    if (parsedProbability.state === 'missing_probability') {
      modelLookupStatuses.set(pair.event.id, {
        state: 'probability_missing',
        message: 'OddAlerts returned fixture details but no probability payload.',
      });
    } else if (parsedProbability.state === 'invalid_probability') {
      modelLookupStatuses.set(pair.event.id, {
        state: 'probability_invalid',
        message: 'OddAlerts probabilities are missing or invalid for Home, Draw, or Away.',
      });
    } else {
      models.set(pair.event.id, parsedProbability.model);
      const missingMarkets = parsedProbability.unavailableMarkets.length > 0
        ? ` No usable MM was returned for: ${parsedProbability.unavailableMarkets.join(', ')}.`
        : '';
      modelLookupStatuses.set(pair.event.id, {
        state: 'available',
        message: `Valid OddAlerts Home/Draw/Away probabilities loaded.${missingMarkets}`,
      });
    }
    onProgress?.(new Map(models), new Map(modelLookupStatuses));
  }

  const standingsCache = new Map<string, Promise<StandingRow[]>>();
  for (const item of details.slice(0, MAX_STRATEGY_CONTEXTS)) {
    if (signal.aborted) {
      return { models, modelLookupStatuses, strategyContexts, oddAlertsFixtureByEvent, pinnacleRows, pinnacleCapturedAt };
    }
    const detail = item.detail;
    let standings: StandingRow[] = [];
    let recentFixtures = [] as Awaited<ReturnType<typeof fetchAllFixturesBetween>>;
    try {
      if (detail.season_id != null) {
        const key = String(detail.season_id);
        let pending = standingsCache.get(key);
        if (!pending) {
          pending = fetchSeasonStandings(detail.season_id, signal);
          standingsCache.set(key, pending);
        }
        standings = await pending;
      }
      const teamIds = [detail.home_id, detail.away_id].filter((id): id is number => id != null);
      if (teamIds.length > 0) {
        const now = Math.floor(Date.now() / 1000);
        recentFixtures = await fetchAllFixturesBetween(
          {
            fromUnix: now - 370 * 24 * 60 * 60,
            toUnix: now,
            teams: teamIds.join(','),
            maxPages: 4,
          },
          signal,
        );
      }
    } catch {
      // Retain the detail/H2H even when a supporting endpoint is unavailable.
    }
    strategyContexts.set(item.eventId, { detail, standings, recentFixtures });
  }

  return { models, modelLookupStatuses, strategyContexts, oddAlertsFixtureByEvent, pinnacleRows, pinnacleCapturedAt };
}

/** Browse the same country/competition tree as Hollywood; never silently pick a league. */
export function useHollywoodPopularOdds(enabled = true): HollywoodPopularOddsState {
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [tournamentId, setTournamentId] = useState<number | null>(null);
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<OddsData>(EMPTY);
  const navigation = useHollywoodNav(categoryId, enabled);
  const category = navigation.categories.find((item) => item.id === categoryId);
  const tournament = navigation.tournaments.find((item) => item.id === tournamentId);

  const selectCategory = useCallback((id: number) => {
    setCategoryId(id);
    setTournamentId(null);
    setState(EMPTY);
  }, []);
  const selectTournament = useCallback((id: number) => {
    setTournamentId(id);
    setState(EMPTY);
  }, []);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    if (!enabled || !category || !tournament) {
      setState(EMPTY);
      return;
    }
    const controller = new AbortController();
    const signal = controller.signal;
    const ctx = { tournamentId: tournament.id, tournamentName: tournament.name, countryId: category.id };
    const source = { tournamentName: tournament.name, categoryName: category.name };
    setState({ ...EMPTY, source, loading: true });

    void (async () => {
      try {
        // Require a successful listing request: a transport failure is not an empty competition.
        const initial = await fetchEvents(category.id, tournament.id, BET_TYPE.FULL_TIME, signal);
        if (signal.aborted) return;
        const initialRows = buildFusionRows(initial, ctx);
        const initialObservedAt = new Date().toISOString();
        setState({ ...EMPTY, source, events: initial, observedAt: initialObservedAt, rows: initialRows,
          marketRows: initial.flatMap((event) => buildMarketRows(event, null, ctx)),
          fixtureCount: initial.length, pricedFixtureCount: initialRows.length,
          modelLookupStatuses: pendingModelLookupStatuses(initial),
          loading: true });

        // Keep every fixture returned for this competition, including those without model evidence.
        const widened = await fetchEventsAllMarkets(category.id, tournament.id, CORE_BET_TYPE_IDS, signal);
        if (signal.aborted) return;
        const events = mergeCompetitionEvents(initial, widened);
        const observedAt = new Date().toISOString();
        const rows = buildFusionRows(events, ctx);
        const marketRows = events.flatMap((event) => buildMarketRows(event, null, ctx));
        const pricedFixtureCount = new Set(marketRows.map((row) => row.eventId)).size;
        setState({ ...EMPTY, source, events, observedAt, rows, marketRows,
          fixtureCount: events.length, pricedFixtureCount, enriching: events.length > 0,
          modelLookupStatuses: pendingModelLookupStatuses(events),
          pinnacleLoading: events.length > 0 });
        if (events.length === 0) return;

        // Optional evidence must not delay the display of Hollywood's own prices.
        const [books, offers, oddsMarkets] = await Promise.allSettled([
          fetchBookmakers(signal),
          fetchAllUpcomingValue({ maxPages: 5 }, signal).then((value) => ({
            value,
            capturedAt: new Date().toISOString(),
          })),
          fetchOddsMarkets(signal),
        ]);
        if (signal.aborted) return;
        const errors: string[] = [];
        const warnings: string[] = [];
        const marketCatalog: OddAlertsOddsMarket[] = oddsMarkets.status === 'fulfilled'
          ? oddsMarkets.value
          : [];
        if (oddsMarkets.status === 'rejected') {
          errors.push(`Odds market catalog unavailable: ${String(oddsMarkets.reason)}`);
        }
        const marketFilters = pinnacleMarketFilters(marketCatalog);
        const evidence = await Promise.allSettled([
          modelProbsForEvents(
            events,
            tournament.name,
            category.name,
            marketFilters.upcoming,
            signal,
            (models, statuses) => {
              if (signal.aborted) return;
              const lookup = (event: HbEvent) => models.get(event.id) ?? null;
              setState((current) => ({
                ...current,
                rows: buildFusionRows(events, ctx, lookup),
                marketRows: events.flatMap((event) => buildMarketRows(event, lookup(event), ctx)),
                modelFixtureCount: models.size,
                modelLookupStatuses: new Map(statuses),
              }));
            },
          ),
        ]).then(([result]) => result);
        if (signal.aborted) return;
        const bundle = evidence.status === 'fulfilled' ? evidence.value : null;
        const modelLookupStatuses = bundle?.modelLookupStatuses
          ?? failedModelLookupStatuses(events, evidence.status === 'rejected' ? evidence.reason : null);
        if (evidence.status === 'rejected') {
          errors.push(`Pinnacle fixture lookup unavailable: ${String(evidence.reason)}`);
        }
        const extraOffers = offers.status === 'fulfilled'
          ? offers.value.value.flatMap((offer) =>
              normalizeOddAlertsValueBet(offer, offers.value.capturedAt),
            )
          : [];
        const lookup = (event: HbEvent) => bundle?.models.get(event.id) ?? null;
        const enrichedRows = events.flatMap((event) => buildMarketRows(event, lookup(event), ctx));
        const matchedFixtures: PinnacleFixtureMatch[] = bundle
          ? events.flatMap((event) => {
              const oddAlertsFixture = bundle.oddAlertsFixtureByEvent.get(event.id);
              return oddAlertsFixture == null ? [] : [{
                eventId: event.id,
                fixture: event.name,
                kickoff: event.startTime,
                oddAlertsFixtureId: oddAlertsFixture.fixtureId,
                oddAlertsKickoffUnix: oddAlertsFixture.kickoffUnix,
              }];
            })
          : [];
        if (bundle && matchedFixtures.length === 0) {
          errors.push('Pinnacle fixture lookup unavailable: no OddAlerts fixtures matched this competition and kickoff window.');
        }
        const fixtureIds = [...new Set(matchedFixtures.map((fixture) => fixture.oddAlertsFixtureId))];
        const currentRows = bundle?.pinnacleRows ?? [];
        let historyRows: PinnacleOddsRow[] = [];
        let historyRowCount: number | null = null;

        if (matchedFixtures.length > 0 && oddsMarkets.status === 'fulfilled') {
          const shouldFetchHistory = marketFilters.history.length > 0;
          if (!marketFilters.upcoming.length) {
            errors.push('Pinnacle odds snapshot unavailable: the OddAlerts market catalog has no usable market filters.');
          }
          if (!shouldFetchHistory) {
            errors.push('Pinnacle price history unavailable: the OddAlerts market catalog has no integer market IDs.');
          }
          if (currentRows.length === 0 && marketFilters.upcoming.length > 0) {
            errors.push('Pinnacle odds snapshot unavailable: OddAlerts returned no Pinnacle prices for the matched fixtures.');
          }

          const historyTask = shouldFetchHistory
            ? (async () => {
                const data: PinnacleOddsRow[] = [];
                for (let offset = 0; offset < fixtureIds.length; offset += 50) {
                  if (signal.aborted) return null;
                  const response = await fetchOddsHistory(
                    fixtureIds.slice(offset, offset + 50),
                    { bookmakers: ['pinnacle'], markets: marketFilters.history },
                    signal,
                  );
                  data.push(...response.data);
                }
                return { data };
              })()
            : Promise.resolve(null);
          const history = await Promise.allSettled([historyTask]).then(([result]) => result);
          if (signal.aborted) return;

          if (history.status === 'rejected') {
            errors.push(`Pinnacle price history unavailable: ${String(history.reason)}`);
          } else if (history.value) {
            historyRows = history.value.data;
            historyRowCount = historyRows.length;
          }
        }
        const pinnacleCapturedAt = bundle?.pinnacleCapturedAt ?? null;
        const pinnacleBookmakerId = books.status === 'fulfilled'
          ? books.value.find((bookmaker) => bookmaker.slug.toLowerCase() === 'pinnacle')?.id
          : undefined;
        const pinnacleOdds = buildPinnacleFixtureOdds(
          matchedFixtures,
          currentRows,
          historyRows,
          marketCatalog,
          pinnacleBookmakerId,
        );
        setState({
          ...EMPTY, source, events, observedAt,
          rows: buildFusionRows(events, ctx, lookup), marketRows: enrichedRows,
          fixtureCount: events.length, pricedFixtureCount,
          modelFixtureCount: bundle?.models.size ?? 0,
          modelLookupStatuses,
          strategyFixtureCount: bundle?.strategyContexts.size ?? 0,
          strategyContexts: bundle?.strategyContexts ?? new Map(),
          bookmakers: books.status === 'fulfilled' ? mergeProviderBookmakers(books.value) : PRIORITY_BOOKMAKERS,
          extraOffers,
          comparisons: compareHollywoodWithProvider(enrichedRows, extraOffers, observedAt),
          pinnacleOdds,
          pinnacleLoading: false,
          pinnacleError: errors.length > 0 ? errors.join(' ') : null,
          pinnacleWarning: warnings.length > 0 ? warnings.join(' ') : null,
          pinnacleCapturedAt,
          pinnacleHistoryRowCount: historyRowCount,
          pinnacleMatchedFixtureCount: matchedFixtures.length,
          pinnacleCatalogMarketCount: marketFilters.upcoming.length,
          warning: evidence.status === 'rejected'
            ? 'Model evidence could not be loaded. Hollywood prices are still available.' : null,
        });
      } catch (error) {
        if (!signal.aborted) setState({ ...EMPTY, source,
          error: error instanceof Error ? error.message : 'Could not load this Hollywood competition.' });
      }
    })();
    return () => controller.abort();
  }, [enabled, category, tournament, revision]);

  return { ...state, navigation, categoryId, tournamentId, selectCategory, selectTournament, refresh };
}
