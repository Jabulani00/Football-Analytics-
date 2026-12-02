import assert from 'node:assert/strict';
import {
  assessMarketOpinion,
  buildOddsPageOneAnalysis,
  buildOddsPageOneFixtures,
  confirmedHollywoodFixtureIds,
  filterOddsPageOneFixtures,
  oddsPageOneMarketFilters,
  oddsPageOneLocationOptions,
  parseOddAlertsModelProbability,
  type OpinionSelection,
} from '../services/oddsPageOne';
import type { HwEventRow } from '../services/hollywoodHunt';
import type { OddAlertsBookmaker, OddAlertsOddsMarket, RawFixture } from '../services/oddAlerts';
const s = (name: string, odds: number, probability: number | null, open = true): OpinionSelection => ({ name, price: { name, odds, open }, probability });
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
assert.equal(assessMarketOpinion([s('Home', 2, .6), s('Away', 3, .4)]).status, 'agree');
assert.equal(assessMarketOpinion([s('Home', 2, .4), s('Away', 3, .6)]).status, 'disagree');
assert.equal(assessMarketOpinion([s('Home', 2, .6), s('Away', 2.29, .4)]).status, 'no_preference');
assert.equal(assessMarketOpinion([s('Home', 2, .6), s('Away', 2.3, .4)]).status, 'agree');
assert.equal(assessMarketOpinion([s('Home', 2, .6), s('Away', 2.299999, .4)]).status, 'no_preference');
assert.equal(assessMarketOpinion([s('Home', 2, null), s('Away', 3, null)]).status, 'no_model');
assert.equal(assessMarketOpinion([s('Home', 2, .5), s('Away', 3, .5)]).status, 'model_tie');
assert.equal(assessMarketOpinion([s('Home', 2, .6, false), s('Away', 3, .4)]).status, 'unavailable');
assert.equal(assessMarketOpinion([s('Home', NaN, .6), s('Away', 3, .4)]).status, 'unavailable');
assert.equal(assessMarketOpinion([s('Home', 2, Infinity), s('Away', 3, .4)]).status, 'no_model');
assert.equal(assessMarketOpinion([s('Home', 2, 1.1), s('Away', 3, -.1)]).status, 'no_model');
assert.equal(assessMarketOpinion([s('Home', 2, .6), s('Home', 3, .4)]).status, 'unavailable');
const draw = assessMarketOpinion([s('Home', 3, .2), s('Draw', 2, .6), s('Away', 4, .2)]);
assert.equal(draw.status, 'agree'); assert.equal(draw.bookOrder[0], 'Draw');
assert.equal(assessMarketOpinion([s('Home', 2, .2), s('Draw', 2.2, .6), s('Away', 6, .2)]).status, 'no_preference');
assert.equal(assessMarketOpinion([s('Over 2.5', 2.5, .7), s('Under 2.5', 1.6, .3)]).status, 'disagree');
assert.equal(assessMarketOpinion([s('Home', 2, .5), s('Away', 2, .5)]).status, 'no_preference');
console.log('Odds Page 1 opinion tests passed: agreement, disagreement, exact preference boundary, missing/invalid/tied model, closed prices, three-way draw and opposing markets');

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
  probability: {
    home_win: 55,
    draw: 23,
    away_win: 22,
    btts: 60,
    o05: 95,
    o15: 82,
    o25: 58,
    o35: 35,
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
const parsed = parseOddAlertsModelProbability(rawFixture.probability);
assert.equal(parsed.state, 'available');
if (parsed.state === 'available') {
  const analysis = buildOddsPageOneAnalysis(pageOneFixtures[0], parsed.model);
  assert.equal(analysis.teams[0].probability, 0.55);
  assert.equal(analysis.markets.length, 3);
  assert.equal(analysis.markets.find((market) => market.title === 'Full Time Result')?.selections[1].name, 'Draw');
  assert.equal(analysis.markets.find((market) => market.title === 'Both Teams to Score')?.selections[0].probability, 0.6);
  assert.ok(analysis.markets.some((market) => market.selections.some((selection) => selection.name === 'Over 2.5')));
}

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
assert.deepEqual(
  [...confirmedHollywoodFixtureIds([rawFixture], [currentHollywoodEvent], listingCheckTime)],
  [101],
);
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
