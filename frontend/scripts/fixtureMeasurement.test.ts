/**
 * Fixture measurement — full skeleton (left tools · right strategy · Rule 1 · pegs).
 */
import type { TeamStatRow, TeamStatsExport } from '../types/data';
import {
  BTTS_PROB_FLOOR,
  PEG_GROUPS,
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

const richStats: TeamStatsExport = {
  meta: { tables: 10, statsPerTable: 1 },
  tables: {
    ordinary_ft_overall: [
      row('Alpha', 1, { sample_size: 12, btts_yes: 70, sc_avg: 1.8, conc_avg: 1.6, sc_pct: 85, conc_pct: 80, fts_pct: 15, cs_pct: 20, avg_goals: 3.4, scored_first: 55 }),
      row('Bravo', 2, { sample_size: 11, btts_yes: 68, sc_avg: 1.7, conc_avg: 1.55, sc_pct: 80, conc_pct: 78, fts_pct: 18, cs_pct: 22, avg_goals: 3.25, scored_first: 50 }),
    ],
    ordinary_ft_home: [
      row('Alpha', 1, { sample_size: 6, btts_yes: 72, sc_avg: 2.0, conc_avg: 1.4, sc_pct: 90, conc_pct: 75, fts_pct: 10, cs_pct: 25 }),
      row('Bravo', 2, { sample_size: 5, btts_yes: 40, sc_avg: 1.2, conc_avg: 1.5, sc_pct: 70, conc_pct: 70, fts_pct: 30, cs_pct: 30 }),
    ],
    ordinary_ft_away: [
      row('Alpha', 1, { sample_size: 6, btts_yes: 50, sc_avg: 1.5, conc_avg: 1.8, sc_pct: 75, conc_pct: 85, fts_pct: 25, cs_pct: 15 }),
      row('Bravo', 2, { sample_size: 6, btts_yes: 70, sc_avg: 1.9, conc_avg: 1.6, sc_pct: 85, conc_pct: 80, fts_pct: 15, cs_pct: 20 }),
    ],
    ordinary_ht_overall: [
      row('Alpha', 1, { sample_size: 12, btts_yes: 45, sc_avg: 0.9, conc_avg: 0.7 }),
      row('Bravo', 2, { sample_size: 11, btts_yes: 42, sc_avg: 0.8, conc_avg: 0.75 }),
    ],
    ordinary_2h_overall: [
      row('Alpha', 1, { sample_size: 12, btts_yes: 48, sc_avg: 0.9, conc_avg: 0.9 }),
      row('Bravo', 2, { sample_size: 11, btts_yes: 44, sc_avg: 0.9, conc_avg: 0.8 }),
    ],
    last5_ft_overall: [
      row('Alpha', 1, { sample_size: 5, btts_yes: 80, sc_pct: 80 }),
      row('Bravo', 2, { sample_size: 5, btts_yes: 60, sc_pct: 60 }),
    ],
    ppg_ft_overall: [
      row('Alpha', 1, { sample_size: 12, ppg: 1.9 }),
      row('Bravo', 2, { sample_size: 11, ppg: 1.4 }),
    ],
    league_avg_ft_overall: [
      row('League', 0, { sample_size: 20, btts_yes: 50, sc_avg: 1.3, conc_avg: 1.3, sc_pct: 70, conc_pct: 70, fts_pct: 30, cs_pct: 30, avg_goals: 2.6 }),
    ],
  },
};

const thinStats: TeamStatsExport = {
  meta: { tables: 3, statsPerTable: 1 },
  tables: {
    ordinary_ft_overall: [row('Thin', 3, { sample_size: 3, btts_yes: 100, sc_avg: 2, conc_avg: 2 })],
    ordinary_ft_home: [row('Thin', 3, { sample_size: 2, btts_yes: 100 })],
    ordinary_ft_away: [row('Thin', 3, { sample_size: 1, btts_yes: 100 })],
  },
};

console.log('\nEligibility gate');
{
  const m = measureFixture({ homeName: 'Thin', homeId: 3, awayName: 'Alpha', awayId: 1, stats: thinStats });
  check('thin home fails the gate', !m.eligible);
  check('no points while gated out', m.total === 0);
  check('rule1 still lists 14 slots', m.rule1.length === 14);
}

console.log('\nFT BTTS · full skeleton boards');
{
  const m = measureFixture({
    homeName: 'Alpha', homeId: 1, awayName: 'Bravo', awayId: 2, stats: richStats,
  });
  check('both sides eligible', m.eligible);
  check('approach defaults to goals ↑', m.approach === 'up');
  check('preferred market is BTTS Yes', m.preferredMarket === 'BTTS Yes');
  check(`home venue BTTS clears ${BTTS_PROB_FLOOR}`, (m.home.venueBtts ?? 0) >= BTTS_PROB_FLOOR);
  check(`away venue BTTS clears ${BTTS_PROB_FLOOR}`, (m.away.venueBtts ?? 0) >= BTTS_PROB_FLOOR);

  check('left home stats populated', m.left.homeStats.length >= 8);
  check('left scoring tree has Sc*/Sc%/Sc/m/Sc/F', m.left.scoringHome.length === 4);
  check('left conceding tree has 4 reads', m.left.concedingHome.length === 4);
  check('left DA home/away flags exist', m.left.daHomeAway.length > 0);
  check('left DA H/A labels typed (no undefined)', m.left.daHomeAway.every((f) =>
    f.label.startsWith('DA H/A') && !/undefined/.test(f.label) && !/undefined/.test(f.detail ?? '')));
  check('left DA 1H/2H labels typed', m.left.daHalves.every((f) => f.label.startsWith('DA 1H/2H')));
  check('left opposites exist', m.left.opposites.length > 0);
  check('left DA Opposites labels typed', m.left.opposites.every((f) => f.label.startsWith('DA Opposites')));
  check('left PEG allocation flags exist', m.left.pegAllocation.length > 0);
  check('left DA colours flags exist', m.left.daColours.length >= 2);
  check('left DA Colour labels typed', m.left.daColours.every((f) => f.label.startsWith('DA Colour')));
  check('left DA Strength labels typed', m.left.daStrength.every((f) => f.label.startsWith('DA Strength')));
  check('left practical sectors cover Home/Away · halves · Colours · Opposites', m.left.practical.length === 5);
  check('pegReads T/L Normal present', !!m.left.pegReads?.homeTl.normal.position);
  check('Sipho Non-DA/DA call lines next to called stat', m.left.pegCallLines.length === 2
    && m.left.pegCallLines[0].nonDa.length === 3
    && m.left.pegCallLines[0].da.length === 3
    && m.left.pegCallLines[0].nonDa[1].includes('[T/L]'));
  check('detail:false skips heavy left board', measureFixture({
    homeName: 'Alpha', homeId: 1, awayName: 'Bravo', awayId: 2, stats: richStats, detail: false,
  }).left.pegAllocation.length === 0);

  check('right enhanced flags', m.right.enhanced.length >= 2);
  check('right concoction flags', m.right.concoction.length >= 1);
  check('right trigger flags', m.right.trigger.length === 2);
  check('right allowing flags', m.right.allowing.length === 2);
  check('right hunger flags', m.right.hunger.length === 2);
  check('right scarcity flags', m.right.scarcity.length === 2);
  check('right limiting flags', m.right.limiting.length === 2);
  check('right colour verification', m.right.colourVerification.length >= 2);
  check('less goals factors has 8', m.right.lessGoalsFactors.length === 8);
  check('abundanceAgent aliases less goals', m.right.abundanceAgent === m.right.lessGoalsFactors
    || m.right.abundanceAgent.length === m.right.lessGoalsFactors.length);
  check('character mix has 7 more-goals factors', m.right.characterMixFactors.length === 7);
  check('more goals concoctions present', m.right.moreGoalsConcoctions.length === 2);
  check('concoction DA types present', m.right.concoctionDa.length >= 6);
  check('scarcity agent has 7 factors', m.right.scarcityAgent.length === 7);
  check('factor ledger tags more and less', m.right.factorLedger.some((f) => f.callSide === 'more')
    && m.right.factorLedger.some((f) => f.callSide === 'less'));
  check('clear objective board present', m.right.clearObjective.length >= 5);
  check('T1/T2/concoction counting present', m.right.teamCounting.length === 3);
  check('scoring as characters present', m.right.scoringCharacters.length === 4);
  check('DA strength lives under Tools (left)', m.left.daStrength.length >= 5);
  check('team strengths & weaknesses board', m.left.teamStrengthWeakness.length >= 10
    && m.left.teamStrengthWeakness.some((f) => /STRENGTH/.test(f.label))
    && m.left.teamStrengthWeakness.some((f) => /WEAKNESS/.test(f.label))
    && m.left.teamStrengthWeakness.some((f) => /Compare/.test(f.label)));
  check('Peg importance I–VII', m.right.pegImportance.length === 7);
  check('holistic skeleton combines grades + factors', m.holistic.gradeMax > 0
    && (m.holistic.moreGoalsPossible + m.holistic.lessGoalsPossible) > 0
    && m.holistic.prediction.includes('Holistic'));
  check('factor points board scores present factors', m.factorPoints.items.length === 17
    && m.factorPoints.max > 0);
  check('combined total = grades + approach factors', m.combinedTotal === m.holistic.combinedTotal
    && m.combinedMax === m.holistic.combinedMax);
  check('present factors list only ok hits', m.factorPoints.present.every((id) =>
    m.factorPoints.items.find((i) => i.id === id)?.ok === true));
  check('Peg Strong payroll maps 1·A … 3·A', PEG_GROUPS.map((g) => g.combined).join(' ') === '1·A 1·B 2·A 2·B 1·C 2·C 3·A');
  check('Peg II and IV are DA (Double Agent)', PEG_GROUPS[1].da === true && PEG_GROUPS[3].da === true && PEG_GROUPS[0].da === false);
  check('Peg importance labels Strong combined', m.right.pegImportance[0].label.includes('Strong I') && m.right.pegImportance[0].label.includes('1·A'));
  check('hidden things board present', m.right.hiddenThings.length >= 3);
  check('group / single calls present', m.right.groupSingleCalls.length === 3);
  check('sync bookies board present', m.right.syncBookies.length >= 2);
  check('net worth assets/liabilities/balance', m.right.netWorth.length === 3);
  check('4 separation methods', m.right.fourSeparations.length === 4);
  check('register includes abundance/mix/DA hits', m.register.possible >= 4 + 8 + 7);

  const withOdds = measureFixture({
    homeName: 'Alpha', homeId: 1, awayName: 'Bravo', awayId: 2, stats: richStats,
    odds: {
      ft_result: { home: 2.4, draw: 3.2, away: 2.9 },
      btts: { yes: 2.25, no: 1.65 },
    },
  });
  check('big-odds / sync boards read prices', withOdds.right.hiddenThings.some((f) => f.id === 'hid_big_odds')
    && withOdds.right.syncBookies.some((f) => f.detail.includes('1X2') || f.detail.includes('pending') || f.detail.includes('balanced') || f.detail.includes('off')));
  check('group call can hit both sides', withOdds.right.groupSingleCalls.find((f) => f.id === 'gs_group')?.ok === true);
  check('net worth balance present', withOdds.right.netWorth.some((f) => f.id === 'nw_balance'));

  check('register score has hits', m.register.hits > 0 && m.register.possible > 0, `${m.register.hits}/${m.register.possible}`);
  check('rule1 has 14 slots', m.rule1.length === 14);
  check('rule1 FT home/away are slots 1–2', m.rule1[0].n === 1 && m.rule1[1].n === 2 && m.rule1[0].id === 'ft_home');
  check('character mixing is slots 3–4', m.rule1[2].n === 3 && m.rule1[3].n === 4 && m.rule1[2].id === 'char_mix_home' && m.rule1[3].id === 'char_mix_away');
  check('rule1 FT home/away can hit', m.rule1[0].ok && m.rule1[1].ok);
  check('scoring 4-point block present', m.scoringPoints.possible === 4 && m.scoringPoints.items.length === 4);
  check('scoring points land on register', m.register.scoring.points === m.scoringPoints.points);
  check('Peg groups use Roman I–VII', PEG_GROUPS.every((g, i) => g.roman === (['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'] as const)[i]));

  const league = m.groups.find((g) => g.groupId === 'league_prob')!;
  check('league_prob earns full system weight (7)', league.earned === SYSTEM_WEIGHTS.league_prob, String(league.earned));
  check('da_power can score now', (m.groups.find((g) => g.groupId === 'da_power')?.earned ?? -1) >= 0);
  check('characters group scores', (m.groups.find((g) => g.groupId === 'characters')?.earned ?? 0) > 0);
  check('total > 0 and ≤ max', m.total > 0 && m.total <= m.max, `${m.total}/${m.max}`);
  check('verdict uses preferred market term', m.verdict.headline.includes('BTTS Yes'));
  check('verdict why mentions League / probability or Character mixing or Limiting', m.verdict.why.some((w) => /League \/ probability|Character mixing|Limiting stats|Strategy enhanced|Rule 1|register the Score|DA optimisation|Last 5/.test(w)));
}

console.log('\nGoals ↓ approach flips register note');
{
  const m = measureFixture({
    homeName: 'Alpha', homeId: 1, awayName: 'Bravo', awayId: 2, stats: richStats, approach: 'down',
  });
  check('approach is down', m.approach === 'down');
  check('register label mentions goals ↓', /goals ↓/.test(m.register.label));
}

console.log('\nManual vs system weights');
{
  const manual = resolveWeights('manual', { ...systemWeights(), league_prob: 10, characters: 1 });
  check('manual league_prob is 10', manual.league_prob === 10);
  const sys = resolveWeights('system', { ...systemWeights(), league_prob: 99 });
  check('system mode ignores manual override', sys.league_prob === SYSTEM_WEIGHTS.league_prob);
  const m = measureFixture({
    homeName: 'Alpha', homeId: 1, awayName: 'Bravo', awayId: 2, stats: richStats, weights: manual,
  });
  check('manual weight 10 fully earned', m.groups.find((g) => g.groupId === 'league_prob')!.earned === 10);
}

console.log('\nSort by probability');
{
  const weakStats: TeamStatsExport = {
    meta: { tables: 3, statsPerTable: 1 },
    tables: {
      ordinary_ft_overall: [
        row('Cold', 4, { sample_size: 10, btts_yes: 30, sc_avg: 0.6, conc_avg: 0.7, sc_pct: 40, conc_pct: 40, fts_pct: 60, cs_pct: 50, avg_goals: 1.3 }),
        row('Cool', 5, { sample_size: 10, btts_yes: 32, sc_avg: 0.7, conc_avg: 0.6, sc_pct: 42, conc_pct: 38, fts_pct: 55, cs_pct: 48, avg_goals: 1.3 }),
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
  check('stronger fixture ranks first', sortMeasurements(rows, 'probability')[0].key === 's');
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) throw new Error(`${failed} fixtureMeasurement checks failed`);
