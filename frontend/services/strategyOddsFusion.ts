import { PRICE_MATCH_KICKOFF_TOLERANCE_SECONDS } from './bookmakerAdapter';
import type { BookFixture, Price } from './bookmakerClassification';
import { betwayFixture, hollywoodFixture } from './bookmakerFixtures';
import { findPinnacleReference, supportedSelection, type PinnacleReferenceResult } from './bookmakerValue';
import { fetchBetwayHunt, type BetwayEvent } from './betwayHunt';
import { fetchBetwayEventMarkets } from './betwayMarkets';
import { fetchEventDetail } from './hollywoodbets';
import type { HwEventRow } from './hollywoodHunt';
import { normalizeCountry, normalizeTeam, sameSquad, squadTag, stripSquadTokens } from './hollywoodMatch';
import { huntStoreFromEnv } from './huntStore';
import { fetchOddsMarkets, fetchUpcomingFixtures, type Fixture, type RawFixture } from './oddAlerts';
import { matchingOddAlertsCompetitionIds } from './oddAlertsCompetitionMatch';
import { buildPinnacleFixtureOdds, pinnacleMarketFilters, pinnacleRowsFromFixtureOdds, type PinnacleFixtureOdds } from './pinnacleOdds';

export type StrategyOddsTeam = {
  name: string;
  teamId: number | null;
  competition: string;
  competitionId?: number | null;
};

export type StrategyOddsResult = {
  fixtures: BookFixture[];
  issues: string[];
  pinnacleOdds: PinnacleFixtureOdds[];
  pinnacleCapturedAt: string | null;
  loadMarkets: (bookmaker: BookFixture['bookmaker'], id: string) => Promise<BookFixture>;
};

function sameTeam(left: string, right: string): boolean {
  if (!sameSquad(squadTag(left), squadTag(right))) return false;
  const name = stripSquadTokens(left);
  return name.length > 0 && name === stripSquadTokens(right);
}

function hasTeamId(teamId: number | null | undefined): teamId is number {
  return teamId != null && Number.isSafeInteger(teamId) && teamId > 0;
}

function isTeam(side: Fixture['home'], team: StrategyOddsTeam): boolean {
  if (hasTeamId(team.teamId) && hasTeamId(side.id)) {
    return team.teamId === side.id && sameSquad(squadTag(team.name), squadTag(side.name));
  }
  return sameTeam(team.name, side.name);
}

function isUpcoming(fixture: Fixture, now: number): boolean {
  return fixture.status === 'NS' && Number.isFinite(fixture.kickoffUnix) && fixture.kickoffUnix * 1_000 > now;
}

/** Keep every Builder result visible, with a reason when review is unavailable. */
export function strategyFixtureReviewScope(
  fixtures: readonly Fixture[], exclusions: ReadonlyMap<number, string> | undefined, now = Date.now(),
): { eligible: Fixture[]; unavailable: { fixture: Fixture; reason: string }[] } {
  const eligible: Fixture[] = [];
  const unavailable: { fixture: Fixture; reason: string }[] = [];
  for (const fixture of new Map(fixtures.map((item) => [item.id, item])).values()) {
    const reason = exclusions?.get(fixture.id) ?? (isUpcoming(fixture, now) ? null : 'Fixture is no longer upcoming');
    if (reason) unavailable.push({ fixture, reason });
    else eligible.push(fixture);
  }
  return { eligible, unavailable };
}

/** Scope upcoming fixtures to the Builder results using provider team IDs first. */
export function strategyOddsFixtures(teams: readonly StrategyOddsTeam[], fixtures: readonly Fixture[], now = Date.now()): Fixture[] {
  const seen = new Set<number>();
  return fixtures.filter((fixture) => {
    if (seen.has(fixture.id) || !isUpcoming(fixture, now)) return false;
    const matches = teams.some((team) => {
      const competitionMatches = hasTeamId(team.competitionId) && hasTeamId(fixture.competition.id)
        ? team.competitionId === fixture.competition.id
        : team.competition.trim().length > 0 && normalizeCountry(team.competition) === normalizeCountry(fixture.competition.name);
      return competitionMatches && (isTeam(fixture.home, team) || isTeam(fixture.away, team));
    });
    if (matches) seen.add(fixture.id);
    return matches;
  });
}

type FixtureIdentity = { home: string; away: string; kickoff: string; competition: string | null; country?: string | null };

function identityMatches(fixture: Fixture, candidate: FixtureIdentity): boolean {
  const kickoff = Date.parse(candidate.kickoff) / 1_000;
  if (!Number.isFinite(kickoff) || Math.abs(kickoff - fixture.kickoffUnix) > PRICE_MATCH_KICKOFF_TOLERANCE_SECONDS
    || !sameTeam(fixture.home.name, candidate.home) || !sameTeam(fixture.away.name, candidate.away)) return false;
  const country = normalizeCountry(fixture.competition.country);
  if (candidate.country?.trim() && country && country !== normalizeCountry(candidate.country)) return false;
  return !candidate.competition?.trim() || matchingOddAlertsCompetitionIds(
    candidate.competition,
    candidate.country || fixture.competition.country,
    [{ id: fixture.competition.id, name: fixture.competition.name, country: fixture.competition.country }],
  ).length === 1;
}

function hollywoodIdentity(event: HwEventRow): FixtureIdentity | null {
  const sides = event.name.split(/\s+vs?\.?\s+/i);
  const home = event.home_team || (sides.length === 2 ? sides[0] : null);
  const away = event.away_team || (sides.length === 2 ? sides[1] : null);
  return home && away ? { home, away, kickoff: event.start_time, competition: event.tournament, country: event.country } : null;
}

function betwayIdentity(event: BetwayEvent): FixtureIdentity {
  // The hunt feed represents competition as "league, country" when both are available.
  const league = event.competition?.split(',').map((part) => part.trim());
  return {
    home: event.home_team,
    away: event.away_team,
    kickoff: event.start_time,
    competition: league?.[0] ?? null,
    country: league?.at(-1) === league?.[0] ? undefined : league?.at(-1),
  };
}

function checkActive(signal: AbortSignal): void {
  if (signal.aborted) {
    const error = new Error('The selected fixture changed.');
    error.name = 'AbortError';
    throw error;
  }
}

function pendingKickoff(fixture: Fixture): boolean {
  return fixture.status === 'NS' && Number.isFinite(fixture.kickoffUnix) && fixture.kickoffUnix * 1_000 > Date.now();
}

function rawFixtureMatches(fixture: Fixture, row: RawFixture): boolean {
  if (row.id !== fixture.id || row.competition_id !== fixture.competition.id || !Number.isFinite(row.unix)
    || Math.abs(row.unix - fixture.kickoffUnix) > PRICE_MATCH_KICKOFF_TOLERANCE_SECONDS) return false;
  return isTeam(fixture.home, { name: row.home_name, teamId: row.home_id, competition: row.competition_name })
    && isTeam(fixture.away, { name: row.away_name, teamId: row.away_id, competition: row.competition_name });
}

async function loadPinnacle(fixture: Fixture, signal: AbortSignal, listings: ReturnType<typeof snapshotListings>) {
  const [, , catalog] = await listings;
  if (catalog.status === 'rejected') throw new Error('Pinnacle market catalog is unavailable.');
  const { upcoming } = pinnacleMarketFilters(catalog.value);
  if (!upcoming.length) throw new Error('Pinnacle market catalog has no supported filters.');
  const page = await fetchUpcomingFixtures({
    competitions: String(fixture.competition.id),
    from: fixture.kickoffUnix - PRICE_MATCH_KICKOFF_TOLERANCE_SECONDS,
    to: fixture.kickoffUnix + PRICE_MATCH_KICKOFF_TOLERANCE_SECONDS,
    include: 'odds', bookmakers: 'pinnacle', markets: upcoming.join(','), oddsType: 'closing', perPage: 250,
  }, signal);
  if (page.info?.next_page_url) throw new Error('Pinnacle lookup exceeded the single fixture window.');
  const matches = page.data.filter((row) => rawFixtureMatches(fixture, row));
  if (matches.length !== 1) return [];
  const [match] = matches;
  const rows = pinnacleRowsFromFixtureOdds([match]);
  if (!rows.length) return [];
  return buildPinnacleFixtureOdds([{
    eventId: fixture.id,
    fixture: `${fixture.home.name} vs ${fixture.away.name}`,
    kickoff: new Date(fixture.kickoffUnix * 1_000).toISOString(),
    oddAlertsFixtureId: match.id,
    oddAlertsKickoffUnix: match.unix,
  }], rows, [], catalog.value);
}

export function strategyPinnacleReference(
  fixture: Fixture, book: BookFixture, market: string, selection: string, result: StrategyOddsResult,
  marketLine?: number | null,
): PinnacleReferenceResult {
  const side = normalizeTeam(selection);
  const outcome = side === normalizeTeam(book.home.name) ? 'Home'
    : side === normalizeTeam(book.away.name) ? 'Away' : selection;
  let normalizedSelection = supportedSelection(market, selection) ? selection : outcome;
  if (marketLine != null) {
    const target = supportedSelection(market, normalizedSelection);
    if (!target && /^(over|under)$/i.test(normalizedSelection.trim())) {
      normalizedSelection = `${normalizedSelection.trim()} ${marketLine}`;
    }
    if (supportedSelection(market, normalizedSelection)?.line !== marketLine) {
      return { status: 'unavailable', reason: 'The bookmaker market line is unsupported or conflicts with the selection.' };
    }
  }
  return findPinnacleReference({ eventId: fixture.id, kickoff: book.kickoff, marketName: market, selection: normalizedSelection },
    result.pinnacleOdds, result.pinnacleCapturedAt);
}

/** Snapshot prices are informational until exact provider markets are loaded. */
function snapshotFixture(event: BetwayEvent): BookFixture {
  const board = betwayFixture({ ...event, markets: [] });
  const price = (line: Price): Price => ({ name: line.name, odds: line.odds, open: line.open });
  return { ...board, home: price(board.home), draw: price(board.draw), away: price(board.away) };
}

function snapshotListings(signal: AbortSignal, bookmakerOnly = false) {
  const abortableFetch: typeof fetch = (input, init) => fetch(input, { ...init, signal });
  return Promise.allSettled([
    Promise.resolve().then(() => huntStoreFromEnv().currentListing({ limit: 20_000 })),
    fetchBetwayHunt(undefined, abortableFetch),
    bookmakerOnly ? Promise.resolve([]) : fetchOddsMarkets(signal),
  ] as const);
}

export function loadStrategyOddsReview(fixtures: readonly Fixture[], signal: AbortSignal) {
  const listings = snapshotListings(signal);
  return Promise.allSettled(fixtures.map(async (fixture) => ({
    fixture,
    odds: await loadStrategyOddsFusion(fixture, signal, listings),
  })));
}

async function loadStrategyOddsFusion(
  fixture: Fixture, signal: AbortSignal, listings: ReturnType<typeof snapshotListings>, bookmakerOnly = false,
): Promise<StrategyOddsResult> {
  checkActive(signal);
  const fixtures: BookFixture[] = [];
  const issues: string[] = [];
  let pinnacleOdds: PinnacleFixtureOdds[] = [];
  let pinnacleCapturedAt: string | null = null;
  const marketLoaders = new Map<string, () => Promise<BookFixture>>();
  const loadMarkets: StrategyOddsResult['loadMarkets'] = async (bookmaker, id) => {
    checkActive(signal);
    const load = marketLoaders.get(`${bookmaker}:${id}`);
    if (!load || !pendingKickoff(fixture)) throw new Error('This market is no longer available for the selected fixture.');
    const result = await load();
    checkActive(signal);
    if (!pendingKickoff(fixture)) throw new Error('The fixture has started.');
    return result;
  };
  if (!pendingKickoff(fixture)) {
    return { fixtures, issues: ['This fixture is no longer upcoming.'], pinnacleOdds, pinnacleCapturedAt, loadMarkets };
  }

  const abortableFetch: typeof fetch = (input, init) => fetch(input, { ...init, signal });
  const [[hollywood, betway], [pinnacle]] = await Promise.all([
    listings,
    Promise.allSettled([bookmakerOnly ? Promise.resolve([]) : loadPinnacle(fixture, signal, listings)]),
  ]);
  checkActive(signal);

  if (hollywood.status === 'rejected') issues.push('Hollywoodbets fixture listing could not be loaded.');
  else {
    const matches = hollywood.value.filter((event) => {
      const identity = hollywoodIdentity(event);
      return identity != null && event.removed_at == null && identityMatches(fixture, identity);
    });
    if (matches.length !== 1) issues.push(matches.length ? 'Hollywoodbets fixture match is ambiguous.' : 'No matching Hollywoodbets fixture was listed.');
    else {
      const [matched] = matches;
      const load = async () => {
        const event = await fetchEventDetail(matched.event_id, signal);
        const sides = event?.name.split(/\s+vs?\.?\s+/i);
        if (!event || event.isOutright || event.id !== matched.event_id || sides?.length !== 2
          || (matched.country_id != null && event.categoryId !== matched.country_id)
          || !identityMatches(fixture, {
            home: sides[0], away: sides[1], kickoff: event.startTime, competition: event.tournament, country: event.category,
          })) throw new Error('Hollywoodbets no longer returns the same fixture.');
        const context = hasTeamId(matched.country_id) && hasTeamId(matched.tournament_id)
          ? { countryId: matched.country_id, tournamentId: matched.tournament_id, tournamentName: matched.tournament ?? event.tournament }
          : undefined;
        return hollywoodFixture(event, new Date().toISOString(), context);
      };
      try {
        const board = await load();
        checkActive(signal);
        fixtures.push(board);
        marketLoaders.set(`Hollywoodbets:${board.id}`, load);
        if (!hasTeamId(matched.country_id) || !hasTeamId(matched.tournament_id)) issues.push('Hollywoodbets booking information is unavailable for this fixture.');
        if (!board.markets.some((market) => market.selections.some((selection) => selection.open && selection.odds != null))) {
          issues.push('Hollywoodbets has no open prices for this fixture.');
        }
      } catch {
        checkActive(signal);
        issues.push('Hollywoodbets live markets could not be loaded or no longer match this fixture.');
      }
    }
  }

  if (betway.status === 'rejected') issues.push('Betway fixture listing could not be loaded.');
  else {
    const matches = betway.value.currentEvents.filter((event) =>
      event.removed_at == null && identityMatches(fixture, betwayIdentity(event)));
    if (matches.length !== 1) issues.push(matches.length ? 'Betway fixture match is ambiguous.' : 'No matching Betway fixture was listed.');
    else {
      const [matched] = matches;
      const board = snapshotFixture(matched);
      fixtures.push(board);
      if (!board.home.open || !board.away.open) issues.push('Betway listing prices are suspended or unavailable.');
      marketLoaders.set(`Betway:${board.id}`, async () => {
        const { markets, eventId } = await fetchBetwayEventMarkets(matched.provider_event_id, 'All', abortableFetch);
        if (eventId !== matched.provider_event_id) throw new Error('Betway returned markets for a different fixture.');
        return { ...betwayFixture({ ...matched, markets }), observedAt: new Date().toISOString() };
      });
    }
  }

  if (!bookmakerOnly) {
    if (pinnacle.status === 'rejected') issues.push('Pinnacle prices could not be loaded.');
    else if (pinnacle.value.length === 0 || !pinnacle.value.some((match) => match.markets.length > 0)) {
      issues.push('No Pinnacle prices were returned for this fixture.');
    } else {
      pinnacleOdds = pinnacle.value;
      pinnacleCapturedAt = new Date().toISOString();
    }
  }
  return { fixtures, issues, pinnacleOdds, pinnacleCapturedAt, loadMarkets };
}

/** Website classifications only; share listings and bound concurrent fixture requests. */
export async function loadPowerDynamicBookmakerReview(fixtures: readonly Fixture[], signal: AbortSignal) {
  const listings = snapshotListings(signal, true);
  const results: { fixture: Fixture; odds: StrategyOddsResult }[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, fixtures.length) }, async () => {
    while (next < fixtures.length) {
      checkActive(signal);
      const fixture = fixtures[next++];
      const odds = await loadStrategyOddsFusion(fixture, signal, listings, true);
      checkActive(signal);
      results.push({ fixture, odds });
    }
  }));
  return results;
}
