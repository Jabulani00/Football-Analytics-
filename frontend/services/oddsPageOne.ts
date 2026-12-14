import {
  assessPair,
  isThreeWayMarket,
  type BookFixture,
  type BookMarket,
  type Price,
} from './bookmakerClassification';
import { devig1x2 } from './oddsMath';
import type { ModelProbs } from './hollywoodFusion';
import type { HwEventRow } from './hollywoodHunt';
import { snapshotFromEventRows } from './hollywoodHunt';
import type { FixtureKey, MatchableEvent } from './hollywoodMatch';
import { matchFixtureToEvent, normalizeTeam } from './hollywoodMatch';
import type { OddAlertsBookmaker, OddAlertsOddsMarket, Probability, RawFixture } from './oddAlerts';
import { bookmakerRowsFromFixtureOdds } from './pinnacleOdds';
import type { BetwayEvent } from './betwayHunt';

export type ParsedOddAlertsModelProbability =
  | { state: 'missing_probability' }
  | { state: 'invalid_probability' }
  | { state: 'available'; model: ModelProbs; unavailableMarkets: string[] };

function sortedUnique(values: readonly string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right));
}

export function oddsPageOneLocationOptions(
  fixtures: readonly BookFixture[],
  country: string,
): { countries: string[]; competitions: string[] } {
  const inCountry = fixtures.filter((fixture) => !country || fixture.country.trim() === country);
  return {
    countries: sortedUnique(fixtures.map((fixture) => fixture.country)),
    competitions: sortedUnique(inCountry.map((fixture) => fixture.competition)),
  };
}

export function filterOddsPageOneFixtures(
  fixtures: readonly BookFixture[],
  country: string,
  competition: string,
): BookFixture[] {
  return fixtures.filter((fixture) =>
    (!country || fixture.country.trim() === country)
    && (!competition || fixture.competition.trim() === competition),
  );
}

export type PinnacleValueAssessment = {
  outcome: 'home' | 'draw' | 'away';
  selection: string;
  valuePct: number;
};

function isUsablePrice(price: Price): price is Price & { odds: number } {
  return price.open && price.odds != null && Number.isFinite(price.odds) && price.odds >= 1;
}

export function hasOddsPageOnePrices(fixture: BookFixture): boolean {
  return fixture.markets.some((market) => market.selections.some(isUsablePrice));
}

function uniqueFullTimeResult(fixture: BookFixture): boolean {
  return fixture.markets.filter((market) =>
    isFullTimeResult(market) && isThreeWayMarket(market),
  ).length === 1;
}

/** Best expected-return percentage against a complete, no-vig Pinnacle 1X2 market. */
export function pinnacleValueForFixture(
  offer: BookFixture,
  pinnacle: BookFixture | null | undefined,
): PinnacleValueAssessment | null {
  if (!pinnacle || offer.id !== pinnacle.id ||
    !uniqueFullTimeResult(offer) || !uniqueFullTimeResult(pinnacle) ||
    !isUsablePrice(pinnacle.home) || !isUsablePrice(pinnacle.draw) ||
    !isUsablePrice(pinnacle.away)) return null;

  const fair = devig1x2(pinnacle.home.odds, pinnacle.draw.odds, pinnacle.away.odds);
  if (!fair) return null;

  const outcomes: { outcome: PinnacleValueAssessment['outcome']; price: Price; probability: number }[] = [
    { outcome: 'home', price: offer.home, probability: fair.home },
    { outcome: 'draw', price: offer.draw, probability: fair.draw },
    { outcome: 'away', price: offer.away, probability: fair.away },
  ];
  const values = outcomes.flatMap(({ outcome, price, probability }) => {
    if (!isUsablePrice(price)) return [];
    const valuePct = (probability * price.odds - 1) * 100;
    return Number.isFinite(valuePct) ? [{ outcome, selection: price.name, valuePct }] : [];
  });

  return values.reduce<PinnacleValueAssessment | null>((best, value) =>
    best == null || value.valuePct > best.valuePct ? value : best, null);
}

export type OddsPageOneQuickFilters = {
  oddsAtLeast140: boolean;
  positivePinnacleValue: boolean;
  bookmaker: string;
};

/** Apply Page 1 quick filters to the same bookmaker-source fixture cards. */
export function filterOddsPageOneQuickFixtures(
  fixtures: readonly BookFixture[],
  filters: OddsPageOneQuickFilters,
  pinnacleValues: ReadonlyMap<string, PinnacleValueAssessment | null>,
): BookFixture[] {
  return fixtures.filter((fixture) =>
    (!filters.bookmaker || (fixture.bookmaker === filters.bookmaker && hasOddsPageOnePrices(fixture))) &&
    (!filters.oddsAtLeast140 || [fixture.home, fixture.away].some((price) =>
      isUsablePrice(price) && price.odds >= 1.4)) &&
    (!filters.positivePinnacleValue || (pinnacleValues.get(fixture.id)?.valuePct ?? 0) > 0),
  );
}

function probabilityFraction(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100
    ? value / 100
    : null;
}

/** Keep only probabilities actually returned by OddAlerts; never fill gaps with defaults. */
export function parseOddAlertsModelProbability(
  probability: Probability | null | undefined,
): ParsedOddAlertsModelProbability {
  if (probability == null) return { state: 'missing_probability' };

  const home = probabilityFraction(probability.home_win);
  const draw = probabilityFraction(probability.draw);
  const away = probabilityFraction(probability.away_win);
  if (home == null || draw == null || away == null) return { state: 'invalid_probability' };

  const model: ModelProbs = { home, draw, away };
  const unavailableMarkets: string[] = [];
  const optionalMarkets: { key: string; label: string; modelKey: keyof ModelProbs }[] = [
    { key: 'btts', label: 'Both Teams to Score', modelKey: 'btts' },
    { key: 'o05', label: 'Total Goals 0.5', modelKey: 'over05' },
    { key: 'o15', label: 'Total Goals 1.5', modelKey: 'over15' },
    { key: 'o25', label: 'Total Goals 2.5', modelKey: 'over25' },
    { key: 'o35', label: 'Total Goals 3.5', modelKey: 'over35' },
  ];
  for (const market of optionalMarkets) {
    const value = probabilityFraction(probability[market.key]);
    if (value == null) unavailableMarkets.push(market.label);
    else model[market.modelKey] = value;
  }

  return { state: 'available', model, unavailableMarkets };
}

export type BookmakerPriceRanking = {
  order: string[];
  tied: boolean;
  noClearChoice: boolean;
};

export function rankBookmakerPrices(selections: readonly Price[]): BookmakerPriceRanking | null {
  const names = selections.map(selection => selection.name.trim().toLowerCase());
  if (selections.length < 2 || names.some(name => !name) || new Set(names).size !== names.length
    || selections.some(selection => !selection.open || selection.odds == null
      || !Number.isFinite(selection.odds) || selection.odds < 1)) return null;

  const ordered = [...selections].sort((first, second) => first.odds! - second.odds!);
  const assessment = assessPair(ordered[0], ordered[1]);
  if (!assessment) return null;
  return {
    order: ordered.map(selection => selection.name),
    tied: ordered[0].odds === ordered[1].odds,
    noClearChoice: assessment.preference === 'none',
  };
}

function catalogMarketKey(entry: OddAlertsOddsMarket): string | null {
  const key = entry.market_key ?? entry.key;
  return typeof key === 'string' && key.trim() ? key.trim() : null;
}

function catalogMarketName(entry: OddAlertsOddsMarket): string {
  return entry.title_short ?? entry.title ?? entry.name ?? catalogMarketKey(entry) ?? 'Unknown market';
}

function normalizedMarketText(value: string): string {
  return value.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
}

function isPageOneMarket(entry: OddAlertsOddsMarket): boolean {
  const key = catalogMarketKey(entry) ?? '';
  const text = normalizedMarketText(`${key} ${catalogMarketName(entry)}`);
  if (/\b(?:ht|half time|first half|second half|1st half|2nd half|1h|2h)\b/.test(text)) return false;
  const btts = /\b(?:btts|both teams to score)\b/.test(text)
    && !/\b[ou]\d+(?:\.\d+)?\b/.test(text);
  const totals = /\btotal goals?\b|\bgoals? (?:over|under)\b|\bover\s*\/?\s*under\b/.test(text);
  const fullTimeResult = /\b(?:ft|full time|fulltime|match|1x2|win draw win)\b/.test(text)
    && /\b(?:result|1x2|win draw win)\b/.test(text);
  return btts || totals || fullTimeResult;
}

/** Request only full-time result, BTTS, and total-goal prices used on Page 1. */
export function oddsPageOneMarketFilters(
  catalog: readonly OddAlertsOddsMarket[],
): (string | number)[] {
  const filters = new Map<string, string | number>();
  for (const entry of catalog) {
    if (!isPageOneMarket(entry)) continue;
    const rawId = entry.market_id ?? entry.id;
    const id = typeof rawId === 'number' ? rawId : Number(rawId);
    if (Number.isSafeInteger(id) && id > 0) filters.set(String(id), id);
    else {
      const key = catalogMarketKey(entry);
      if (key) filters.set(key.toLowerCase(), key);
    }
  }
  return [...filters.values()];
}

function marketLine(entry: OddAlertsOddsMarket, key: string): number | null {
  const label = `${entry.title_short ?? ''} ${entry.title ?? ''} ${entry.name ?? ''}`;
  const encoded = /(?:_|-)(\d{2})$/.exec(key);
  const named = /\b(\d+(?:\.\d+)?)\b/.exec(label);
  if (named) {
    const value = Number(named[1]);
    return encoded && Number.isInteger(value) && Number(encoded[1]) === value
      ? value / 10
      : value;
  }
  return encoded ? Number(encoded[1]) / 10 : null;
}

function isFullTimeResult(market: BookMarket): boolean {
  const text = normalizedMarketText(`${market.id} ${market.name}`);
  return !/\b(?:ht|half time|first half|second half|1st half|2nd half)\b/.test(text)
    && /\b(?:ft|full time|fulltime|match|1x2|win draw win)\b/.test(text)
    && /\b(?:result|1x2|win draw win)\b/.test(text);
}

function outcomeSide(
  outcome: string,
  fixture: RawFixture,
): 'home' | 'draw' | 'away' | null {
  const text = normalizedMarketText(outcome);
  if (['home', 'home win', 'home team', '1', 'home winner'].includes(text)
    || normalizeTeam(outcome) === normalizeTeam(fixture.home_name)) return 'home';
  if (['draw', 'tie', 'x'].includes(text)) return 'draw';
  if (['away', 'away win', 'away team', '2', 'away winner'].includes(text)
    || normalizeTeam(outcome) === normalizeTeam(fixture.away_name)) return 'away';
  return null;
}

function displayOutcome(
  outcome: string,
  entry: OddAlertsOddsMarket,
  key: string,
  fixture: RawFixture,
  line: number | null,
): string {
  if (isPageOneMarket(entry) && isFullTimeResult({
    id: key,
    name: catalogMarketName(entry),
    selections: [],
  })) {
    const side = outcomeSide(outcome, fixture);
    if (side === 'home') return fixture.home_name;
    if (side === 'draw') return 'Draw';
    if (side === 'away') return fixture.away_name;
  }

  const text = normalizedMarketText(outcome);
  if (text === 'yes' || text === 'no') return text === 'yes' ? 'Yes' : 'No';
  const total = /^(over|under)(?:\s+(\d+(?:\.\d+)?))?$/.exec(text);
  if (total) {
    const encodedLine = total[2] == null ? null : Number(total[2]);
    const outcomeLine = encodedLine != null && Number.isInteger(encodedLine) && encodedLine >= 5
      ? encodedLine / 10
      : encodedLine;
    const value = line ?? outcomeLine;
    return value == null ? (total[1] === 'over' ? 'Over' : 'Under') : `${total[1] === 'over' ? 'Over' : 'Under'} ${value}`;
  }
  return outcome.trim().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ')
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

/** Normalize one bookmaker's stored fixture-feed prices into classification cards. */
export function buildOddsPageOneFixtures(
  fixtures: readonly RawFixture[],
  bookmaker: Pick<OddAlertsBookmaker, 'name' | 'slug'>,
  availableBookmakers: readonly OddAlertsBookmaker[],
  catalog: readonly OddAlertsOddsMarket[],
  observedAt: string,
): BookFixture[] {
  const filters = oddsPageOneMarketFilters(catalog);
  const included = new Set(filters.map((filter) => String(filter).toLowerCase()));
  const byKey = new Map<string, OddAlertsOddsMarket>();
  const byId = new Map<string, OddAlertsOddsMarket>();
  for (const entry of catalog) {
    const key = catalogMarketKey(entry);
    if (key) byKey.set(key.toLowerCase(), entry);
    const id = entry.market_id ?? entry.id;
    if (id != null) byId.set(String(id).toLowerCase(), entry);
  }
  const rows = bookmakerRowsFromFixtureOdds(
    fixtures,
    bookmaker.slug,
    bookmaker.name,
    availableBookmakers.map(({ slug, name }) => ({ slug, name })),
  );
  const rowsByFixture = new Map<number, typeof rows>();
  for (const row of rows) {
    const group = rowsByFixture.get(row.fixture_id) ?? [];
    group.push(row);
    rowsByFixture.set(row.fixture_id, group);
  }

  return fixtures.map((fixture) => {
    const grouped = new Map<string, { entry: OddAlertsOddsMarket; key: string; prices: Map<string, number | null> }>();
    for (const row of rowsByFixture.get(fixture.id) ?? []) {
      const rowKey = row.market_key?.trim() ?? '';
      const entry = byKey.get(rowKey.toLowerCase()) ?? byId.get(rowKey.toLowerCase());
      if (!entry || !isPageOneMarket(entry)) continue;
      const identity = catalogMarketKey(entry) ?? String(entry.market_id ?? entry.id ?? rowKey);
      const filterId = String(entry.market_id ?? entry.id ?? identity).toLowerCase();
      if (!included.has(filterId) && !included.has(identity.toLowerCase())) continue;
      const line = marketLine(entry, identity);
      const outcome = displayOutcome(row.outcome ?? '', entry, identity, fixture, line);
      if (!outcome) continue;

      const market = grouped.get(identity) ?? { entry, key: identity, prices: new Map<string, number | null>() };
      const existing = market.prices.get(outcome);
      market.prices.set(outcome, existing === undefined || existing === row.odds ? row.odds : null);
      grouped.set(identity, market);
    }

    const markets: BookMarket[] = [...grouped.values()].map(({ entry, key, prices }) => ({
      id: key,
      name: catalogMarketName(entry),
      line: marketLine(entry, key),
      selections: [...prices].map(([name, odds]) => ({ name, odds, open: odds != null })),
    }));
    const resultMarket = markets.find((market) =>
      isFullTimeResult(market) && isThreeWayMarket(market),
    );
    const priceFor = (side: 'home' | 'draw' | 'away', name: string): Price => {
      const selection = resultMarket?.selections.find((item) => outcomeSide(item.name, fixture) === side);
      return { name, odds: selection?.odds ?? null, open: selection?.open ?? false };
    };
    const kickoff = Number.isFinite(fixture.unix) && fixture.unix > 0
      ? new Date(fixture.unix * 1_000).toISOString()
      : fixture.date;
    return {
      id: String(fixture.id),
      bookmaker: bookmaker.name,
      name: `${fixture.home_name} vs ${fixture.away_name}`,
      country: fixture.competition_country,
      competition: fixture.competition_name,
      kickoff,
      observedAt,
      home: priceFor('home', fixture.home_name),
      draw: priceFor('draw', 'Draw'),
      away: priceFor('away', fixture.away_name),
      markets,
    };
  });
}

/** Stable request scope: preference changes reuse the same multi-book feed. */
export function oddsPageOneBookmakerSlugs(bookmakers: readonly OddAlertsBookmaker[]): string {
  return [...new Set(bookmakers.map(book => book.slug.trim()).filter(Boolean))].sort().join(',');
}

function record(value: unknown): Record<string, unknown> | null {
  return value != null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}

/** Multi-book responses must name their source; never relabel an anonymous board. */
function attributedFixture(fixture: RawFixture, book: Pick<OddAlertsBookmaker, 'name' | 'slug'>): RawFixture {
  const key = (value: string) => value.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  const keys = new Set([key(book.slug), key(book.name)]);
  const find = (value: Record<string, unknown>) => Object.entries(value)
    .find(([name, payload]) => keys.has(key(name)) && record(payload) != null)?.[1];
  const root = record(fixture.odds) ?? {};
  const markets = record(root.markets) ?? record(root.odds) ?? root;
  const named = find(root) ?? find(markets);
  if (named) return { ...fixture, odds: { [book.slug]: named } as RawFixture['odds'] };
  const scoped: Record<string, unknown> = {};
  for (const [market, value] of Object.entries(markets)) {
    const source = record(value);
    const selected = source && find(source);
    if (selected) scoped[market] = selected;
  }
  return { ...fixture, odds: { [book.slug]: { markets: scoped } } as RawFixture['odds'] };
}

/** Keep the preferred book if any supported price exists; otherwise try books in slug order.
 * Entire fixture boards move together, so outcomes and markets never mix sources.
 */
export function buildOddsPageOneFixturesWithFallback(
  fixtures: readonly RawFixture[],
  preferred: Pick<OddAlertsBookmaker, 'name' | 'slug'>,
  bookmakers: readonly OddAlertsBookmaker[],
  catalog: readonly OddAlertsOddsMarket[],
  observedAt: string,
): BookFixture[] {
  const books = [preferred, ...bookmakers.filter(book => book.slug !== preferred.slug)
    .sort((a, b) => a.slug.localeCompare(b.slug))];
  const result = new Map<string, BookFixture>();
  let missing = [...fixtures];
  for (const book of books) {
    if (!missing.length) break;
    const boards = buildOddsPageOneFixtures(missing.map(fixture => attributedFixture(fixture, book)),
      book, bookmakers, catalog, observedAt);
    const resolved = new Set<string>();
    for (const board of boards) {
      const priced = board.markets.some(market => market.selections.some(selection =>
        selection.open && selection.odds != null && Number.isFinite(selection.odds) && selection.odds >= 1));
      if (!result.has(board.id) || priced) result.set(board.id, board);
      if (priced) resolved.add(board.id);
    }
    missing = missing.filter(fixture => !resolved.has(String(fixture.id)));
  }
  return fixtures.map(fixture => result.get(String(fixture.id))!);
}

const MAX_HOLLYWOOD_PRESENCE_AGE_MS = 5 * 60_000;

function uniquelyListedFixtureIds<E extends MatchableEvent>(
  keys: (FixtureKey & { fixtureId: number })[], events: E[],
): Set<number> {
  const candidates = keys.map(fixture => ({
    fixture, events: events.filter(event => matchFixtureToEvent(fixture, [event]) != null),
  }));
  const uses = new Map<E, number>();
  for (const candidate of candidates) {
    for (const event of candidate.events) uses.set(event, (uses.get(event) ?? 0) + 1);
  }
  return new Set(candidates.filter(candidate => candidate.events.length === 1
    && uses.get(candidate.events[0]) === 1).map(candidate => candidate.fixture.fixtureId));
}

/** Presence only: suspended prices do not mean a fixture is absent. */
export function confirmedBetwayFixtureIds(
  fixtures: readonly RawFixture[], events: readonly BetwayEvent[], now = Date.now(),
): Set<number> {
  const current = events.filter((event) => {
    const seen = Date.parse(event.last_seen_at);
    return event.removed_at == null
      && ['active', 'suspended', 'reopened', 'rescheduled'].includes(event.lifecycle_state)
      && Date.parse(event.start_time) > now
      && Number.isFinite(seen) && seen <= now + 5 * 60_000 && now - seen <= 20 * 60_000;
  }).map((event) => {
    const parts = event.competition?.split(',').map(part => part.trim()) ?? [];
    return {
      name: `${event.home_team} vs ${event.away_team}`,
      startTime: event.start_time,
      country: parts.length > 1 ? parts.at(-1) : undefined,
      tournament: parts[0],
    };
  });
  const keys = fixtures.filter(fixture => Number.isFinite(fixture.unix) && fixture.unix * 1_000 > now).map(fixture => ({
    homeName: fixture.home_name, awayName: fixture.away_name,
    kickoffUnix: fixture.unix, country: fixture.competition_country,
    league: fixture.competition_name, fixtureId: fixture.id,
  }));
  return uniquelyListedFixtureIds(keys, current);
}

/** Only show a Hollywood tick for a matched fixture seen in a recent crawl. */
export function confirmedHollywoodFixtureIds(
  fixtures: readonly RawFixture[],
  currentEvents: readonly HwEventRow[],
  now = Date.now(),
): Set<number> {
  const recentEvents = currentEvents.filter((event) => {
    if (event.removed_at != null || Date.parse(event.start_time) <= now) return false;
    const seenAt = Date.parse(event.last_seen);
    return Number.isFinite(seenAt) && seenAt <= now + 5 * 60_000
      && now - seenAt <= MAX_HOLLYWOOD_PRESENCE_AGE_MS;
  });
  const keys = fixtures.filter(fixture => Number.isFinite(fixture.unix) && fixture.unix * 1_000 > now).map((fixture) => ({
    homeName: fixture.home_name,
    awayName: fixture.away_name,
    kickoffUnix: fixture.unix,
    country: fixture.competition_country,
    league: fixture.competition_name,
    fixtureId: fixture.id,
  }));
  const snapshot = snapshotFromEventRows([...recentEvents]);
  return uniquelyListedFixtureIds(keys, snapshot.events);
}
