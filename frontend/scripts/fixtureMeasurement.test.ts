/**
 * Fixture measurement — Round 1 FT BTTS probability checker.
 */
import type { TeamStatRow, TeamStatsExport } from '../types/data';
import {
  BTTS_PROB_FLOOR,
  SYSTEM_WEIGHTS,
  measureFixture,
  resolveWeights,
  sortMeasurements,
  systemWeights,
  type MeasureListItem,
} from '../utils/fixtureMeasurement';

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, detail?: string) {
  if (cond) { console.log(`  ✓ ${name}`); passed += 1; }
  else { console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`); failed += 1; }
}

function row(name: string, id: number, fields: Record<string, number>): TeamStatRow {
  return { team_name: name, team_id: id, league_id: '1', season: '2024', ...fields } as TeamStatRow;
}

/** Two open sides that clear the MP gate and favour BTTS. */
const richStats: TeamStatsExport = {
  meta: { tables: 6, statsPerTable: 1 },
  tables: {
    ordinary_ft_overall: [
      row('Alpha', 1, { sample_size: 12, btts_yes: 70, sc_avg: 1.8, conc_avg: 1.6, sc_pct: 85, conc_pct: 80, fts_pct: 15, cs_pct: 20 }),
      row('Bravo', 2, { sample_size: 11, btts_yes: 68, sc_avg: 1.7, conc_avg: 1.55, sc_pct: 80, conc_pct: 78, fts_pct: 18, cs_pct: 22 }),
    ],
    ordinary_ft_home: [
      row('Alpha', 1, { sample_size: 6, btts_yes: 72 }),
      row('Bravo', 2, { sample_size: 5, btts_yes: 40 }),
    ],
    ordinary_ft_away: [
      row('Alpha', 1, { sample_size: 6, btts_yes: 50 }),
      row('Bravo', 2, { sample_size: 6, btts_yes: 70 }),
    ],
    last5_ft_overall: [
      row('Alpha', 1, { sample_size: 5, btts_yes: 80 }),
      row('Bravo', 2, { sample_size: 5, btts_yes: 60 }),
    ],
    ordinary_ht_overall: [
      row('Alpha', 1, { sample_size: 12, btts_yes: 45 }),
      row('Bravo', 2, { sample_size: 11, btts_yes: 42 }),
    ],
  },
};

/** Thin sample — fails the 8/4/4 gate. */
const thinStats: TeamStatsExport = {
  meta: { tables: 3, statsPerTable: 1 },
  tables: {
    ordinary_ft_overall: [row('Thin', 3, { sample_size: 3, btts_yes: 100, sc_avg: 2, conc_avg: 2 })],
    ordinary_ft_home: [row('Thin', 3, { sample_size: 2, btts_yes: 100 })],
    ordinary_ft_away: [row('Thin', 3, { sample_size: 1, btts_yes: 100 })],
  },
};

console.log('\nEligibility gate (8 overall · 4 home · 4 away)');
{
  const m = measureFixture({ homeName: 'Thin', homeId: 3, awayName: 'Alpha', awayId: 1, stats: thinStats });
  check('thin home fails the gate', !m.eligible);
  check('no points while gated out', m.total === 0, String(m.total));
  check('gate reason mentions overall MP', m.homeGate.reasons.some((r) => /overall/.test(r)));
}

console.log('\nFT BTTS · strong Alpha (H) vs Bravo (A)');
{
  const m = measureFixture({
    homeName: 'Alpha', homeId: 1, awayName: 'Bravo', awayId: 2, stats: richStats,
  });
  check('both sides eligible', m.eligible);
  check('preferred market is BTTS Yes', m.preferredMarket === 'BTTS Yes');
  check(`home venue BTTS clears ${BTTS_PROB_FLOOR}`, (m.home.venueBtts ?? 0) >= BTTS_PROB_FLOOR);
  check(`away venue BTTS clears ${BTTS_PROB_FLOOR}`, (m.away.venueBtts ?? 0) >= BTTS_PROB_FLOOR);

  const league = m.groups.find((g) => g.groupId === 'league_prob')!;
  check('league_prob earns full system weight (7)', league.earned === SYSTEM_WEIGHTS.league_prob, String(league.earned));
  check('characters group scores something', (m.groups.find((g) => g.groupId === 'characters')?.earned ?? 0) > 0);
  check('limiting group scores something', (m.groups.find((g) => g.groupId === 'limiting')?.earned ?? 0) > 0);
  check('da_power stays 0 in Round 1', (m.groups.find((g) => g.groupId === 'da_power')?.earned ?? -1) === 0);
  check('total > 0 and ≤ max', m.total > 0 && m.total <= m.max, `${m.total}/${m.max}`);
  check('strengthPct is 0–100', m.strengthPct >= 0 && m.strengthPct <= 100);
  check('top markets include BTTS Yes', m.topMarkets[0] === 'BTTS Yes');
}

console.log('\nManual vs system weights');
{
  const manual = resolveWeights('manual', { ...systemWeights(), league_prob: 10, characters: 1 });
  check('manual league_prob is 10', manual.league_prob === 10);
  check('manual characters is 1', manual.characters === 1);
  const sys = resolveWeights('system', { ...systemWeights(), league_prob: 99 });
  check('system mode ignores manual override', sys.league_prob === SYSTEM_WEIGHTS.league_prob);

  const m = measureFixture({
    homeName: 'Alpha', homeId: 1, awayName: 'Bravo', awayId: 2, stats: richStats, weights: manual,
  });
  const league = m.groups.find((g) => g.groupId === 'league_prob')!;
  check('manual weight 10 fully earned when both BTTS clear', league.earned === 10, String(league.earned));
}

console.log('\nSort by probability');
{
  const weakStats: TeamStatsExport = {
    meta: { tables: 3, statsPerTable: 1 },
    tables: {
      ordinary_ft_overall: [
        row('Cold', 4, { sample_size: 10, btts_yes: 30, sc_avg: 0.6, conc_avg: 0.7, sc_pct: 40, conc_pct: 40, fts_pct: 60, cs_pct: 50 }),
        row('Cool', 5, { sample_size: 10, btts_yes: 32, sc_avg: 0.7, conc_avg: 0.6, sc_pct: 42, conc_pct: 38, fts_pct: 55, cs_pct: 48 }),
      ],
      ordinary_ft_home: [
        row('Cold', 4, { sample_size: 5, btts_yes: 20 }),
        row('Cool', 5, { sample_size: 5, btts_yes: 25 }),
      ],
      ordinary_ft_away: [
        row('Cold', 4, { sample_size: 5, btts_yes: 22 }),
        row('Cool', 5, { sample_size: 5, btts_yes: 28 }),
      ],
    },
  };
  const strong = measureFixture({ homeName: 'Alpha', homeId: 1, awayName: 'Bravo', awayId: 2, stats: richStats });
  const weak = measureFixture({ homeName: 'Cold', homeId: 4, awayName: 'Cool', awayId: 5, stats: weakStats });
  const rows: MeasureListItem[] = [
    { key: 'w', kickoffUnix: 100, competition: 'L', homeName: 'Cold', awayName: 'Cool', measurement: weak, source: null },
    { key: 's', kickoffUnix: 200, competition: 'L', homeName: 'Alpha', awayName: 'Bravo', measurement: strong, source: null },
  ];
  const sorted = sortMeasurements(rows, 'probability');
  check('stronger fixture ranks first', sorted[0].key === 's', sorted.map((r) => r.key).join(','));
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) throw new Error(`${failed} fixtureMeasurement checks failed`);
