import {
  assessPair,
  isThreeWayMarket,
  opposingPairs,
  websitePriceFromNet,
  type BookFixture,
  type BookMarket,
  type Price,
} from './bookmakerClassification';
import { BET_TYPE, isMarketOpenStatus, type HbEvent } from './hollywoodTypes';
import type { FusionRow, MarketRow, ModelProbs } from './hollywoodFusion';
import type { HwEventRow } from './hollywoodHunt';
import { snapshotFromEventRows } from './hollywoodHunt';
import type { FixtureKey, MatchableEvent } from './hollywoodMatch';
import { matchFixtureToEvent, normalizeTeam } from './hollywoodMatch';
import type { OddAlertsBookmaker, OddAlertsOddsMarket, Probability, RawFixture } from './oddAlerts';
import { bookmakerRowsFromFixtureOdds } from './pinnacleOdds';
import type { BetwayEvent } from './betwayHunt';

export type OpinionSelection = { name: string; price: Price; probability: number | null };
export type MarketOpinion = {
  bookOrder: string[]; machineOrder: string[];
  status: 'agree' | 'disagree' | 'no_preference' | 'no_model' | 'model_tie' | 'unavailable';
};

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

/** Rank the same market's outcomes. Never substitute bookmaker probabilities for MM. */
export function assessMarketOpinion(selections: readonly OpinionSelection[]): MarketOpinion {
  const empty: MarketOpinion = { bookOrder: [], machineOrder: [], status: 'unavailable' };
  if (selections.length < 2 || new Set(selections.map(s => s.name.trim().toLowerCase())).size !== selections.length
    || selections.some(s => !s.name.trim() || !s.price.open || s.price.odds == null
      || !Number.isFinite(s.price.odds) || s.price.odds < 1)) return empty;
  const book = [...selections].sort((a, b) => a.price.odds! - b.price.odds!);
  const pair = assessPair(book[0].price, book[1].price);
  const result: MarketOpinion = { ...empty, bookOrder: book.map(s => s.name) };
  const modelValid = selections.every(s => s.probability != null && Number.isFinite(s.probability)
    && s.probability >= 0 && s.probability <= 1);
  if (modelValid) {
    const machine = [...selections].sort((a, b) => b.probability! - a.probability!);
    result.machineOrder = machine.map(s => s.name);
    if (machine[0].probability === machine[1].probability) result.machineOrder = [];
  }
  if (!pair || pair.preference === 'none') return { ...result, status: 'no_preference' };
  if (!modelValid) return { ...result, status: 'no_model' };
  if (!result.machineOrder.length) return { ...result, status: 'model_tie' };
  return { ...result, status: result.machineOrder[0] === result.bookOrder[0] ? 'agree' : 'disagree' };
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

function modelProbabilityForSelection(
  fixture: BookFixture,
  market: BookMarket,
  selectionName: string,
  model: ModelProbs,
): number | null {
  const text = normalizedMarketText(`${market.id} ${market.name}`);
  const selection = normalizedMarketText(selectionName);
  const side = normalizeTeam(selectionName) === normalizeTeam(fixture.home.name) || selection === 'home'
    ? 'home'
    : normalizeTeam(selectionName) === normalizeTeam(fixture.away.name) || selection === 'away'
      ? 'away'
      : selection === 'draw' || selection === 'x'
        ? 'draw'
        : null;
  if (isFullTimeResult(market) && side) return model[side];

  if (/\b(?:btts|both teams to score)\b/.test(text)) {
    if (selection === 'yes') return model.btts ?? null;
    if (selection === 'no') return model.btts == null ? null : 1 - model.btts;
  }

  if (/\btotal goals?\b|\bgoals? (?:over|under)\b|\bover\s*\/?\s*under\b/.test(text)) {
    const line = market.line;
    const key = line === 0.5 ? 'over05'
      : line === 1.5 ? 'over15'
        : line === 2.5 ? 'over25'
          : line === 3.5 ? 'over35'
            : null;
    const over = /^over(?:\s|$)/.test(selection);
    const under = /^under(?:\s|$)/.test(selection);
    if (!key || (!over && !under) || model[key] == null) return null;
    return over ? model[key] : 1 - model[key]!;
  }
  return null;
}

export function buildOddsPageOneAnalysis(
  fixture: BookFixture,
  model: ModelProbs | null,
): { teams: OpinionSelection[]; markets: { title: string; selections: OpinionSelection[] }[] } {
  const teams: OpinionSelection[] = [
    { name: fixture.home.name, price: fixture.home, probability: model?.home ?? null },
    { name: fixture.away.name, price: fixture.away, probability: model?.away ?? null },
  ];
  const markets = fixture.markets
    .filter((market) => isThreeWayMarket(market) || opposingPairs(market).length > 0)
    .map((market) => ({
      title: market.line == null || market.name.includes(String(market.line))
        ? market.name
        : `${market.name} / ${market.line}`,
      selections: market.selections.map((selection) => ({
        name: selection.name,
        price: selection,
        probability: model ? modelProbabilityForSelection(fixture, market, selection.name, model) : null,
      })),
    }));
  return { teams, markets };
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

export function buildPageOneAnalyses(fixtures: readonly BookFixture[], events: readonly HbEvent[], fusionRows: readonly FusionRow[], marketRows: readonly MarketRow[]) {
    const map = new Map<string, { teams: OpinionSelection[]; markets: { title: string; selections: OpinionSelection[] }[] }>();
    for (const fixture of fixtures) {
      const event = events.find(e => String(e.id) === fixture.id);
      const row = fusionRows.find(r => String(r.eventId) === fixture.id && r.kickoff === fixture.kickoff);
      const rows = marketRows.filter(r => String(r.eventId) === fixture.id && r.kickoff === fixture.kickoff);
      const modelFor = (number: number) => {
        const matches = rows.filter(r => r.betTypeId === BET_TYPE.FULL_TIME && r.marketNumber === number);
        return matches.length === 1 ? matches[0].modelProb : null;
      };
      const teams: OpinionSelection[] = [
        { name: fixture.home.name, price: fixture.home, probability: row?.modelProb?.home ?? modelFor(1) },
        { name: fixture.away.name, price: fixture.away, probability: row?.modelProb?.away ?? modelFor(3) },
      ];
      const markets: { title: string; selections: OpinionSelection[] }[] = [{ title: 'Full Time - three-way market', selections: [
        teams[0], { name: 'Draw', price: fixture.draw, probability: row?.modelProb?.draw ?? modelFor(2) }, teams[1],
      ] }];
      const groups = new Map<string, typeof rows>();
      for (const item of rows) {
        if (item.betTypeId !== BET_TYPE.BTTS && item.betTypeId !== BET_TYPE.TOTALS) continue;
        const group = groups.get(item.marketName) ?? []; group.push(item); groups.set(item.marketName, group);
      }
      for (const [title, group] of groups) {
        if (group.length !== 2) continue;
        markets.push({ title, selections: group.map(item => {
          // Recover exact website decimals from the source net prices; never round for classification.
          const normalize = (name: string) => name.toLowerCase().replace(/[^a-z0-9.]/g, '');
          const sources = event?.betTypes.filter(b => b.id === item.betTypeId && isMarketOpenStatus(b.status))
            .flatMap(b => b.markets).filter(s => isMarketOpenStatus(s.status) && (item.hbLeg
              ? s.eventDetailId === item.hbLeg.eventDetailId
              : normalize(s.name) === normalize(item.selection))) ?? [];
          const odds = sources.length === 1 ? websitePriceFromNet(sources[0].odds) : null;
          return { name: item.selection, price: { name: item.selection, odds,
            open: odds != null }, probability: item.modelProb };
        }) });
      }
      map.set(fixture.id, { teams, markets });
    }
    return map;
}
