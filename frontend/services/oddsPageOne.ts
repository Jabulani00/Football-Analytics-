import type { BookFixture } from './bookmakerClassification';
import { websitePriceFromNet } from './bookmakerClassification';
import { BET_TYPE, isMarketOpenStatus, type HbEvent } from './hollywoodTypes';
import type { FusionRow, MarketRow } from './hollywoodFusion';
import { assessPair, type Price } from './bookmakerClassification';
import type { ModelProbs } from './hollywoodFusion';
import type { Probability } from './oddAlerts';

export type OpinionSelection = { name: string; price: Price; probability: number | null };
export type MarketOpinion = {
  bookOrder: string[]; machineOrder: string[];
  status: 'agree' | 'disagree' | 'no_preference' | 'no_model' | 'model_tie' | 'unavailable';
};

export type ParsedOddAlertsModelProbability =
  | { state: 'missing_probability' }
  | { state: 'invalid_probability' }
  | { state: 'available'; model: ModelProbs; unavailableMarkets: string[] };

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
