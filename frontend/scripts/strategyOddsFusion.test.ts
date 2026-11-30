import assert from 'node:assert/strict';
import type { Fixture } from '../services/oddAlerts';
import { strategyFixtureReviewScope, strategyOddsFixtures } from '../services/strategyOddsFusion';

const now = Date.parse('2026-11-29T09:00:00Z');
const kickoffUnix = now / 1000 + 3600;
const base: Fixture = {
  id: 11, status: 'NS', rawStatus: 'NS', minute: null, addedTime: null,
  kickoffUnix, kickoff: new Date(kickoffUnix * 1000).toISOString(),
  gender: 'men', kind: 'club',
  home: { id: 21, name: 'Example United', goals: null, position: null },
  away: { id: 22, name: 'Example City', goals: null, position: null },
  seasonId: null, season: null,
  competition: { id: 31, name: 'Premier League', country: 'England', type: 'League', isCup: false, isFriendly: false },
};
const cases: Fixture[] = [
  base, { ...base },
  { ...base, id: 12, home: { ...base.home, id: 23 } },
  { ...base, id: 13, competition: { ...base.competition, id: 32, country: 'South Africa' } },
  { ...base, id: 14, home: { ...base.home, id: null, name: 'Example United II' } },
  { ...base, id: 15, status: 'LIVE' },
  { ...base, id: 16, kickoffUnix: now / 1000 },
];
assert.deepEqual(strategyOddsFixtures([
  { teamId: 21, name: 'Example United', competition: 'Premier League', competitionId: 31 },
], cases, now).map((fx) => fx.id), [11]);
assert.deepEqual(strategyOddsFixtures([
  { teamId: 22, name: 'Example City', competition: 'Premier League', competitionId: 31 },
], [base, base], now).map((fx) => fx.id), [11]);
assert.deepEqual(strategyOddsFixtures([], cases, now), []);
const fixtureScope = strategyFixtureReviewScope(cases, new Map([
  [13, 'Outside the current league scan'],
  [14, 'Qualifying team outside the parent strategy'],
]), now);
assert.deepEqual(fixtureScope.eligible.map((fx) => fx.id), [11, 12]);
assert.deepEqual(fixtureScope.unavailable.map(({ fixture, reason }) => [fixture.id, reason]), [
  [13, 'Outside the current league scan'],
  [14, 'Qualifying team outside the parent strategy'],
  [15, 'Fixture is no longer upcoming'],
  [16, 'Fixture is no longer upcoming'],
]);
console.log('Strategy Odds Fusion scope: team and league IDs, squad, kickoff, status, and duplicate guards passed');
