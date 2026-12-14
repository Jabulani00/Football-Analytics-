import { defaultOddsPageOneFilters, matchesOddsListing } from '../services/oddsPageOneFilters';
import assert from 'node:assert/strict';
import {
  buildOddsPageOneFixtures,
  buildOddsPageOneFixturesWithFallback,
  oddsPageOneBookmakerSlugs,
  confirmedHollywoodFixtureIds,
  confirmedBetwayFixtureIds,
  filterOddsPageOneQuickFixtures,
  filterOddsPageOneFixtures,
  oddsPageOneMarketFilters,
  oddsPageOneLocationOptions,
  parseOddAlertsModelProbability,
  pinnacleValueForFixture,
  rankBookmakerPrices,
} from '../services/oddsPageOne';
import { filterBookFixtures, type FixtureFilters } from '../services/bookmakerClassification';
import type { HwEventRow } from '../services/hollywoodHunt';
import type { BetwayEvent } from '../services/betwayHunt';
import type { OddAlertsBookmaker, OddAlertsOddsMarket, RawFixture } from '../services/oddAlerts';
const price = (name: string, odds: number, open = true) => ({ name, odds, open });

assert.deepEqual(rankBookmakerPrices([price('Home', 2), price('Away', 3)]), {
  order: ['Home', 'Away'], tied: false, noClearChoice: false,
});
assert.equal(rankBookmakerPrices([price('Home', 2), price('Away', 2.29)])?.noClearChoice, true);
assert.equal(rankBookmakerPrices([price('Home', 2), price('Away', 2.3)])?.noClearChoice, false);
assert.deepEqual(rankBookmakerPrices([price('Home', 2), price('Away', 2)]), {
  order: ['Home', 'Away'], tied: true, noClearChoice: true,
});
assert.equal(rankBookmakerPrices([price('Home', 2, false), price('Away', 3)]), null);
assert.equal(rankBookmakerPrices([price('Home', Number.NaN), price('Away', 3)]), null);
assert.equal(rankBookmakerPrices([price('Home', 2), price('home', 3)]), null);
assert.deepEqual(rankBookmakerPrices([price('Home', 3), price('Draw', 2), price('Away', 4)]), {
  order: ['Draw', 'Home', 'Away'], tied: false, noClearChoice: false,
});

const parsedProbability = parseOddAlertsModelProbability({
  home_win: 55.91, draw: 22.44, away_win: 21.65, btts: 60.44, o05: 93.06, o15: 80.17, o25: 58.21, o35: 36.03,
});
assert.equal(parsedProbability.state, 'available');
if (parsedProbability.state === 'available') {
  assert.ok(Math.abs(parsedProbability.model.home - 0.5591) < 1e-12);
  assert.ok(Math.abs(parsedProbability.model.draw - 0.2244) < 1e-12);
  assert.ok(Math.abs(parsedProbability.model.away - 0.2165) < 1e-12);
  assert.deepEqual(parsedProbability.unavailableMarkets, []);
}
const partialProbability = parseOddAlertsModelProbability({ home_win: 55, draw: 23, away_win: 22 });
assert.equal(partialProbability.state, 'available');
if (partialProbability.state === 'available') {
  assert.equal(partialProbability.model.btts, undefined);
  assert.equal(partialProbability.model.over25, undefined);
  assert.deepEqual(partialProbability.unavailableMarkets, [
    'Both Teams to Score', 'Total Goals 0.5', 'Total Goals 1.5', 'Total Goals 2.5', 'Total Goals 3.5',
  ]);
}
assert.equal(parseOddAlertsModelProbability(undefined).state, 'missing_probability');
assert.equal(parseOddAlertsModelProbability({ home_win: 55, away_win: 22 }).state, 'invalid_probability');
assert.equal(parseOddAlertsModelProbability({ home_win: 101, draw: 0, away_win: 0 }).state, 'invalid_probability');
console.log('Odds Page 1 bookmaker ranking and probability parsing tests passed');

const bookmaker: OddAlertsBookmaker = { id: 8, name: 'Betway', slug: 'betway' };
const otherBookmaker: OddAlertsBookmaker = { id: 47, name: 'Pinnacle', slug: 'pinnacle' };
const catalog: OddAlertsOddsMarket[] = [
  { id: 6, market_key: 'ft_result', title: 'Full Time Result' },
  { id: 9, market_key: 'btts', title: 'Both Teams to Score' },
  { id: 21, market_key: 'total_goals_25', title: 'Total Goals 2.5' },
  { id: 22, market_key: 'ht_result', title: 'Half Time Result' },
  { id: 23, market_key: 'btts_o25', title: 'BTTS Over 2.5' },
  { id: 24, market_key: 'total_corners_95', title: 'Total Corners 9.5' },
];
assert.deepEqual(oddsPageOneMarketFilters(catalog), [6, 9, 21]);

const kickoff = Date.parse('2026-11-23T14:00:00Z');
const rawFixture: RawFixture = {
  id: 101,
  home_name: 'Alpha FC',
  away_name: 'Beta FC',
  home_id: 1,
  away_id: 2,
  competition_id: 10,
  competition_country: 'South Africa',
  competition_name: 'Premier League',
  competition_type: 'League',
  competition_predictability: null,
  season: '2026',
  status: 'NS',
  home_goals: null,
  away_goals: null,
  ht_score: null,
  elapsed: null,
  elapsed_seconds: null,
  time_added: null,
  home_position: null,
  away_position: null,
  unix: kickoff / 1_000,
  has_odds: true,
  odds: {
    betway: {
      markets: {
        ft_result: { home: '2.20', draw: '3.30', away: '3.40' },
        btts: { yes: '1.85', no: '2.00' },
        total_goals_25: { over_25: '1.90', under_25: '1.95' },
        ht_result: { home: 2.1, draw: 2.8, away: 3.2 },
      },
    },
    pinnacle: {
      markets: { ft_result: { home: 2.0, draw: 3.5, away: 3.6 } },
    },
  },
  is_friendly: false,
  is_cup: false,
  date: '2026-11-23',
  ko_human: '14:00',
};
const pageOneFixtures = buildOddsPageOneFixtures(
  [rawFixture],
  bookmaker,
  [bookmaker, otherBookmaker],
  catalog,
  '2026-11-23T12:00:00.000Z',
);
assert.equal(pageOneFixtures.length, 1);
assert.equal(pageOneFixtures[0].bookmaker, 'Betway');
assert.equal(pageOneFixtures[0].home.odds, 2.2);
assert.equal(pageOneFixtures[0].away.odds, 3.4);
assert.equal(pageOneFixtures[0].markets.length, 3);
const books = [bookmaker, otherBookmaker];
const fallback = (fixture: RawFixture, available = books) => buildOddsPageOneFixturesWithFallback(
  [fixture], bookmaker, available, catalog, '2026-11-23T12:00:00.000Z',
)[0];
const pinnaclePageOneFixture = buildOddsPageOneFixturesWithFallback(
  [rawFixture], otherBookmaker, [otherBookmaker], catalog, '2026-11-23T12:00:00.000Z',
)[0];
const pinnacleValue = pinnacleValueForFixture(pageOneFixtures[0], pinnaclePageOneFixture);
assert.equal(pinnacleValue?.outcome, 'home');
assert.equal(pinnacleValue?.selection, 'Alpha FC');
assert.ok((pinnacleValue?.valuePct ?? 0) > 0, 'No-vig Pinnacle probability should identify the positive home-price edge');
assert.equal(pinnacleValueForFixture(pageOneFixtures[0], {
  ...pinnaclePageOneFixture,
  draw: { ...pinnaclePageOneFixture.draw, open: false },
}), null, 'Incomplete Pinnacle 1X2 reference is unavailable');
assert.equal(pinnacleValueForFixture(pageOneFixtures[0], {
  ...pinnaclePageOneFixture,
  id: 'another-fixture',
}), null, 'Do not compare prices from different fixtures');
const below140 = {
  ...pageOneFixtures[0], id: '102', home: price('Alpha FC', 1.39), away: price('Beta FC', 1.39),
};
const at140 = {
  ...pageOneFixtures[0], id: '103', home: price('Alpha FC', 1.4), away: price('Beta FC', 1.39),
};
const quickFixtures = [pageOneFixtures[0], below140, at140];
const quickValues = new Map([
  [pageOneFixtures[0].id, pinnacleValue],
  [below140.id, null],
  [at140.id, null],
]);
assert.deepEqual(filterOddsPageOneQuickFixtures(quickFixtures, {
  oddsAtLeast140: true, positivePinnacleValue: false, bookmaker: '',
}, quickValues).map(({ id }) => id), ['101', '103'], '1.40 threshold is inclusive and only home/away prices count');
assert.deepEqual(filterOddsPageOneQuickFixtures(quickFixtures, {
  oddsAtLeast140: false, positivePinnacleValue: true, bookmaker: 'Betway',
}, quickValues).map(({ id }) => id), ['101'], 'Value filtering requires a positive available Pinnacle reference and actual source');
assert.deepEqual(filterOddsPageOneQuickFixtures(quickFixtures, {
  oddsAtLeast140: true, positivePinnacleValue: true, bookmaker: 'Betway',
}, quickValues).map(({ id }) => id), ['101'], 'Quick filters combine with AND semantics');
assert.deepEqual(filterOddsPageOneQuickFixtures([{
  ...pageOneFixtures[0], id: '104', markets: [],
}], {
  oddsAtLeast140: false, positivePinnacleValue: false, bookmaker: 'Betway',
}, new Map()).map(({ id }) => id), [], 'Bookie filters exclude fixtures without an actual supplied price');
const noClassificationFilters: FixtureFilters = {
  query: '', country: '', competition: '', group: '', orientation: '', category: '',
  preference: '', side: '', gapSize: '', gapOrder: '',
};
assert.deepEqual(filterBookFixtures(filterOddsPageOneQuickFixtures([pageOneFixtures[0]], {
  oddsAtLeast140: true, positivePinnacleValue: true, bookmaker: 'Betway',
}, new Map([[pageOneFixtures[0].id, pinnacleValue]])), {
  ...noClassificationFilters, category: '2B', gapSize: 'small',
}).map(({ id }) => id), ['101'], 'Quick filters compose with the existing category and gap filters');
assert.equal(oddsPageOneBookmakerSlugs([...books, bookmaker]), 'betway,pinnacle');
assert.equal(oddsPageOneBookmakerSlugs([...books].reverse()), 'betway,pinnacle');
assert.equal(fallback(rawFixture).bookmaker, 'Betway');
assert.equal(fallback(rawFixture).home.odds, 2.2);
const onlyPinnacle = { ...rawFixture, odds: { pinnacle: { ft_result: { home: 2, draw: 3.5, away: 3.6 } } } };
assert.equal(fallback(onlyPinnacle).bookmaker, 'Pinnacle');
assert.equal(fallback(onlyPinnacle).home.odds, 2);
assert.equal(fallback(onlyPinnacle).markets.length, 1);
assert.equal(fallback({ ...rawFixture, odds: {} }).bookmaker, 'Betway');
assert.equal(fallback({ ...rawFixture, odds: {} }).markets.length, 0);
assert.equal(fallback({ ...rawFixture, odds: { ft_result: { home: 2, draw: 3, away: 4 } } }).markets.length, 0);
const partial = fallback({ ...rawFixture, odds: {
  betway: { ft_result: { home: 2.2 } },
  pinnacle: { ft_result: { home: 2, draw: 3.5, away: 3.6 } },
} });
assert.equal(partial.bookmaker, 'Betway');
assert.equal(partial.away.odds, null, 'Never fill missing outcomes with another bookmaker');
assert.equal(fallback({ ...rawFixture, odds: {
  betway: { ft_result: { home: 0, draw: 'invalid', away: -1 } },
  pinnacle: { ft_result: { home: 2, draw: 3.5, away: 3.6 } },
} }).bookmaker, 'Pinnacle');
assert.equal(fallback({ ...rawFixture, odds: {
  ft_result: { pinnacle: { home: 2, draw: 3.5, away: 3.6 } },
} }).bookmaker, 'Pinnacle');
assert.equal(fallback(onlyPinnacle, [bookmaker]).markets.length, 0);
const multi = buildOddsPageOneFixturesWithFallback(
  [rawFixture, { ...onlyPinnacle, id: 102 }, { ...rawFixture, id: 103, odds: {} }],
  bookmaker, books, catalog, '2026-11-23T12:00:00.000Z',
);
assert.deepEqual(multi.map(fixture => fixture.id), ['101', '102', '103']);
assert.deepEqual(multi.map(fixture => fixture.bookmaker), ['Betway', 'Pinnacle', 'Betway']);
console.log('Odds Page 1 fallback tests passed: preferred source, fallback, partial/invalid/absent prices, attribution, order and stable request scope');
const sameCountryOtherCompetition = { ...pageOneFixtures[0], id: '102', competition: 'Cup' };
const sameCompetitionOtherCountry = { ...pageOneFixtures[0], id: '103', country: 'England' };
const locationFixtures = [pageOneFixtures[0], sameCountryOtherCompetition, sameCompetitionOtherCountry];
const southAfricaOptions = oddsPageOneLocationOptions(locationFixtures, 'South Africa');
assert.deepEqual(southAfricaOptions.countries, ['England', 'South Africa']);
assert.deepEqual(southAfricaOptions.competitions, ['Cup', 'Premier League']);
assert.deepEqual(
  filterOddsPageOneFixtures(locationFixtures, 'South Africa', 'Premier League').map(({ id }) => id),
  ['101'],
);
assert.deepEqual(
  filterOddsPageOneFixtures(locationFixtures, 'South Africa', '').map(({ id }) => id),
  ['101', '102'],
);
assert.deepEqual(
  filterOddsPageOneFixtures(locationFixtures, '', '').map(({ id }) => id),
  ['101', '102', '103'],
);
const currentHollywoodEvent: HwEventRow = {
  event_id: 501,
  source_id: 'sr:match:501',
  name: 'Alpha FC vs Beta FC',
  start_time: new Date(kickoff).toISOString(),
  country_id: 1,
  country: 'South Africa',
  tournament_id: 10,
  tournament: 'Premier League',
  home_team: 'Alpha FC',
  away_team: 'Beta FC',
  odds_home: 2.2,
  odds_draw: 3.3,
  odds_away: 3.4,
  market_open: true,
  last_seen: '2026-11-23T12:00:00.000Z',
  removed_at: null,
};
const listingCheckTime = Date.parse('2026-11-23T12:05:00.000Z');
const betwayEvent: BetwayEvent = {
  provider_event_id: 'bw-501', home_team: 'Alpha FC', away_team: 'Beta FC',
  competition: 'Premier League, South Africa', start_time: new Date(kickoff).toISOString(),
  fixture_status: 'active', lifecycle_state: 'active', odds_home: null, odds_draw: null,
  odds_away: null, market_open: false, market_suspended: false, missing_count: 0,
  missing_since: null, last_seen_at: '2026-11-23T12:00:00.000Z', removed_at: null,
  updated_at: '2026-11-23T12:00:00.000Z', markets: [],
};
assert.deepEqual([...confirmedBetwayFixtureIds([rawFixture], [betwayEvent], listingCheckTime)], [101]);
for (const change of [
  { removed_at: '2026-11-23T12:01:00.000Z' },
  { last_seen_at: '2026-11-23T11:00:00.000Z' },
  { lifecycle_state: 'pending_removal' as const },
  { home_team: 'Alpha FC U19' },
  { competition: 'Premier League, England' },
  { start_time: new Date(kickoff + 24 * 60 * 60 * 1000).toISOString() },
]) {
  assert.equal(confirmedBetwayFixtureIds([rawFixture], [{ ...betwayEvent, ...change }], listingCheckTime).size, 0);
}
assert.equal(confirmedBetwayFixtureIds([rawFixture], [betwayEvent, { ...betwayEvent, provider_event_id: 'duplicate' }], listingCheckTime).size, 0);
assert.equal(confirmedBetwayFixtureIds([rawFixture], [{ ...betwayEvent, fixture_status: 'suspended', lifecycle_state: 'suspended' }], listingCheckTime).size, 1);
assert.deepEqual(
  [...confirmedHollywoodFixtureIds([rawFixture], [currentHollywoodEvent], listingCheckTime)],
  [101],
);
assert.equal(confirmedHollywoodFixtureIds([rawFixture], [currentHollywoodEvent,
  { ...currentHollywoodEvent, event_id: 502 }], listingCheckTime).size, 0);
assert.equal(confirmedHollywoodFixtureIds([rawFixture, { ...rawFixture, id: 102 }],
  [currentHollywoodEvent], listingCheckTime).size, 0);
assert.equal(
  confirmedHollywoodFixtureIds(
    [rawFixture],
    [{ ...currentHollywoodEvent, last_seen: '2026-11-23T11:59:00.000Z' }],
    listingCheckTime,
  ).size,
  0,
);
assert.equal(
  confirmedHollywoodFixtureIds(
    [rawFixture],
    [{ ...currentHollywoodEvent, removed_at: '2026-11-23T12:01:00.000Z' }],
    listingCheckTime,
  ).size,
  0,
);
console.log('Odds Page 1 feed tests passed: scoped markets, selected bookmaker closing odds, country/competition filters, MM markets, and fresh Hollywood matches');

// Listing presence is independent of the selected odds source.
const listingFilters = defaultOddsPageOneFilters();
const hollywoodIds = new Set([101, 103]);
const betwayIds = new Set([102, 103]);
const listed = (hollywood: boolean, betway: boolean, hw = hollywoodIds, bw = betwayIds) =>
  ['101', '102', '103', '104'].filter((id) => matchesOddsListing(id, { ...listingFilters, hollywood, betway }, hw, bw));
assert.deepEqual(listed(false, false), ['101', '102', '103', '104']);
assert.deepEqual(listed(true, false), ['101', '103']);
assert.deepEqual(listed(false, true), ['102', '103']);
assert.deepEqual(listed(true, true), ['101', '102', '103'], 'Both listing chips use OR without duplicates');
assert.deepEqual(listed(true, true, new Set(), betwayIds), ['102', '103'], 'One unavailable listing does not block the other');
assert.deepEqual(listed(true, false, new Set()), [], 'No confirmed matches must not silently broaden a selected filter');
console.log('Odds listing filter tests passed: neither, each, both, overlap and unavailable listings');
