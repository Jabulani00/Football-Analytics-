import type { FixtureFilters, FixtureGapInput } from './bookmakerClassification';

export type OddsPageOneFilters = {
  classification: FixtureFilters;
  gap: FixtureGapInput;
  oddsAtLeast140: boolean;
  positivePinnacleValue: boolean;
  hollywood: boolean;
  betway: boolean;
  country: string;
  competition: string;
  marketView: 'all' | 'three_way' | 'opposing';
  bookmakerId: number | null;
};
export function defaultOddsPageOneFilters(): OddsPageOneFilters {
  return {
    classification: { query: '', country: '', competition: '', group: '', orientation: '', category: '', preference: '', side: '', gapSize: '', gapOrder: '' },
    gap: { boundary: '1.50', min: '', max: '' },
    oddsAtLeast140: false, positivePinnacleValue: false, hollywood: false, betway: false,
    country: '', competition: '', marketView: 'all', bookmakerId: null,
  };
}
/** Old strategies have no odds configuration. Copy nested state for independent edits. */
export function restoreOddsPageOneFilters(value?: Partial<OddsPageOneFilters> | null): OddsPageOneFilters {
  const defaults = defaultOddsPageOneFilters();
  return { ...defaults, ...value, classification: { ...defaults.classification, ...value?.classification }, gap: { ...defaults.gap, ...value?.gap } };
}
export function matchesOddsListing(id: string, filters: Pick<OddsPageOneFilters, 'hollywood' | 'betway'>,
  hollywood: ReadonlySet<number>, betway: ReadonlySet<number>): boolean {
  return (!filters.hollywood && !filters.betway) ||
    (filters.hollywood && hollywood.has(Number(id))) || (filters.betway && betway.has(Number(id)));
}
