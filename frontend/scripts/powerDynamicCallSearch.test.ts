/**
 * League-wide call scoring.
 * Run: npx tsx scripts/powerDynamicCallSearch.test.ts
 */
import { POWER_DYNAMIC_CALLS } from '../utils/powerDynamicCalls';
import { splitCallReason } from '../utils/powerDynamicLibraryScore';
import { nearestPointsGap, callAspectsFor, scoreCallAspect, scoreCallFixture, type CallTableRow } from '../utils/powerDynamicCallSearch';
import type { SeasonMatch } from '../utils/bhozomaEngine';

let passed = 0;
let failed = 0;

function check(name: string, cond: boolean, detail = ''): void {
  if (cond) {
    passed += 1;
    console.log(`  ok ${name}`);
  } else {
    failed += 1;
    console.error(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function row(partial: Partial<CallTableRow> & Pick<CallTableRow, 'rank' | 'teamId' | 'name' | 'points' | 'zone'>): CallTableRow {
  return {
    played: 10,
    homePoints: 15,
    awayPoints: 5,
    ...partial,
  };
}

const table: CallTableRow[] = [
  row({ rank: 1, teamId: 1, name: 'Top', points: 30, zone: 'top', homePoints: 24, awayPoints: 6 }),
  row({ rank: 2, teamId: 2, name: 'Close', points: 28, zone: 'top' }),
  row({ rank: 3, teamId: 3, name: 'Mid', points: 15, zone: 'mid', homePoints: 4, awayPoints: 11 }),
  row({ rank: 4, teamId: 4, name: 'Bottom', points: 4, zone: 'bottom', homePoints: 1, awayPoints: 3 }),
];

check('nearest gap for a level neighbour is 2 points here', nearestPointsGap(table[1], table) === 2);
check('a side level with the next one would score 100', scoreCallAspect('bateteme-1-close', row({ rank: 1, teamId: 9, name: 'Level', points: 10, zone: 'mid' }), [
  row({ rank: 1, teamId: 9, name: 'Level', points: 10, zone: 'mid' }),
  row({ rank: 2, teamId: 8, name: 'Other', points: 10, zone: 'mid' }),
])?.percent === 100);
check('two points away is an 60 percent bateteme fit', scoreCallAspect('bateteme-1-close', table[1], table)?.percent === 60);
check('top of the green third is the strongest green match', scoreCallAspect('colour-green', table[0], table)?.percent === 100);
check('a bottom side is not a green match', scoreCallAspect('colour-green', table[3], table)?.percent === 0);
check('home points share becomes the home-strong percentage', scoreCallAspect('venue-home', table[0], table)?.percent === 80);
check('baseline grade is measured', scoreCallAspect('baseline-letter-A', table[0], table)?.percent != null);
check('green at home against red away is G v R', scoreCallFixture('baseline-colour-gr', table[0], table[3], table)?.percent === 100);
check('that fixture is not red at home against green away', scoreCallFixture('baseline-colour-rg', table[0], table[3], table)?.percent === 0);
check('baseline lists the nine colour pairs', callAspectsFor('baseline', 'colours').map((item) => item.label).join(', ') === 'G v G, G v Y, G v R, Y v G, Y v Y, Y v R, R v G, R v Y, R v R');
const sides = splitCallReason('Last 5 · T1 positive +5 · T2 negative −1. T1 support. Clear separation. 3 spaces between the places.');
check('T1 details stay on T1', sides.t1.includes('Last 5 · positive +5') && sides.t1.includes('Last 5 · support'));
check('T2 details stay on T2', sides.t2.length === 1 && sides.t2[0] === 'Last 5 · negative −1');
check('the gap stays shared', sides.shared.includes('Clear separation') && sides.shared.some((line) => line.includes('spaces')));
const colours = splitCallReason('Home G v away R', false);
check('home colour follows the home side when that side is T2', colours.t2.includes('Colour · G') && colours.t1.includes('Colour · R'));
const takeover = 'Alajuelense · Take over 1 · Target attached + Imbangi + fewer games · Target position · Alajuelense · Top 3 · Cartaginés · Top 3, Number 1 · Alajuelense · Take over 1 · Target attached + Imbangi + fewer games · Target position · Alajuelense · Top 3 · Cartaginés · Top 3, Number 1';
const both = 'T1 · Take over 1 · Target attached + Imbangi + fewer games · Top 3 · T2 · Chaser 4 · Target attached + non Imbangi · No target position';
const bothSides = splitCallReason(both, true, { t1: 'Home', t2: 'Away' });
check(
  'T1 keeps its option and what is attached',
  bothSides.t1.join(' | ') === 'Take over 1 | Target attached + Imbangi + fewer games | Top 3',
);
check(
  'T2 keeps its option and what is attached',
  bothSides.t2.join(' | ') === 'Chaser 4 | Target attached + non Imbangi | No target position',
);
const teams = splitCallReason(takeover, true, { t1: 'Alajuelense', t2: 'Cartaginés' });
check(
  'a take-over read keeps each team’s targets apart',
  teams.t1.join(' | ') === 'Take over 1 | Target attached + Imbangi + fewer games | Top 3' &&
    teams.t2.join(' | ') === 'Top 3, Number 1',
);

for (const call of POWER_DYNAMIC_CALLS) {
  for (const fn of call.functions) {
    check(`${call.name} / ${fn.label} has an aspect`, callAspectsFor(call.id, fn.id).length > 0);
  }
}

const wins: SeasonMatch[] = [1, 2, 3, 4, 5, 6].map((unix) => ({
  homeId: 1,
  awayId: 2,
  homeGoals: 1,
  awayGoals: 0,
  unix,
}));
check(
  'six wins in a row is a ticked won-6 match',
  scoreCallAspect('won-6-current::tick', table[0], table, { matches: wins })?.percent === 100,
);
check(
  'the wrong mark is the opposite of six wins',
  scoreCallAspect('won-6-current::wrong', table[3], table, { matches: wins })?.percent === 100,
);
check(
  'the side on the other end of those games has six losses',
  scoreCallAspect('lost-6-current::tick', table[1], table, { matches: wins })?.percent === 100,
);

const unbeaten: SeasonMatch[] = [1, 2].map((unix) => ({
  homeId: 2,
  awayId: 1,
  homeGoals: 1,
  awayGoals: 0,
  unix,
}));
check(
  'tick calls T1 has never beaten T2 when that is true',
  scoreCallFixture('h2h-never-t1::tick', table[0], table[1], table, { matches: unbeaten })?.percent === 100,
);
check(
  'wrong calls the same in-option when T1 has beaten T2',
  scoreCallFixture('h2h-never-t1::wrong', table[0], table[1], table, { matches: wins })?.percent === 100,
);
check(
  'no H2H skips T1 has never beaten T2',
  scoreCallFixture('zidane-never-beat::tick', table[0], table[1], table, { matches: [] }) == null &&
    scoreCallFixture('h2h-never-t1::wrong', table[0], table[1], table, { matches: [] }) == null,
);
check(
  'no H2H still calls the option that asks for no meetings',
  scoreCallFixture('bookie2-no-meetings::tick', table[0], table[1], table, { matches: [] })?.percent === 100,
);
const awayHosted: SeasonMatch[] = [{ homeId: 2, awayId: 1, homeGoals: 1, awayGoals: 0, unix: 3 }];
check(
  'never beaten at home ignores the away side’s home games',
  scoreCallFixture('h2h-unbeaten-home::tick', table[0], table[1], table, { matches: awayHosted }) == null &&
    scoreCallFixture('h2h-unbeaten-home::wrong', table[0], table[1], table, { matches: awayHosted }) == null,
);
const homeHeld: SeasonMatch[] = [
  { homeId: 1, awayId: 2, homeGoals: 2, awayGoals: 0, unix: 4 },
  { homeId: 2, awayId: 1, homeGoals: 0, awayGoals: 1, unix: 5 },
];
check(
  'never beaten at home uses only the side playing at home',
  scoreCallFixture('zidane-unbeaten-home::tick', table[0], table[1], table, { matches: homeHeld })?.percent === 100 &&
    (scoreCallFixture('zidane-unbeaten-home::tick', table[0], table[1], table, { matches: homeHeld })?.reason ?? '').includes('Top has never been beaten at home') &&
    !(scoreCallFixture('zidane-unbeaten-home::tick', table[0], table[1], table, { matches: homeHeld })?.reason ?? '').includes('Close has never been beaten at home'),
);
check(
  'never beaten away uses only the side playing away',
  scoreCallFixture('zidane-unbeaten-away::tick', table[0], table[1], table, { matches: homeHeld })?.percent === 0,
);
check(
  'a stronger neighbour is a compliant match',
  scoreCallAspect('compliant-stronger', table[0], table)?.percent === 100,
);
check(
  'five wins in the last five is Good',
  scoreCallAspect('naming-l5-good::tick', table[0], table, { matches: wins })?.percent === 100,
);
check(
  'Good vs Bad is the last-5 form matchup',
  scoreCallFixture('ukulumbana-1::tick', table[0], table[1], table, { matches: wins })?.percent === 100,
);
check(
  'five straight wins for T1 is a polar edge',
  scoreCallFixture('h2h-polar::tick', table[0], table[1], table, {
    matches: wins.slice(0, 5),
    fixture: { homeId: 1, awayId: 2, unix: 9 },
  })?.percent === 100,
);
check(
  'Negative change is the last-5 label name',
  callAspectsFor('last5', 'label_change').some((item) => item.label === 'Negative change' && item.mark === 'tick'),
);
check(
  'form matchup lists every Ukulumbana pairing',
  callAspectsFor('last5', 'form_matchup').filter((item) => item.id.startsWith('ukulumbana-') && item.mark === 'tick').length === 21,
);

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
