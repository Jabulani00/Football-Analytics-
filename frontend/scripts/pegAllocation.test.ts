/**
 * Peg allocation — M1 / M2 · T/L · T/LL · DA sign rules (Sipho Odds terminology).
 */
import type { TeamStatRow, TeamStatsExport } from '../types/data';
import {
  PEG_PRACTICAL_EXAMPLES,
  allocateDaRanks,
  allocateNormalRanks,
  buildSiphoCallLines,
  callRelationFromRank,
  daStrict,
  m1BandOf,
  m2TierOf,
  sliceLeagueStat,
  teamAllocationInLeague,
  teamAllocationWorld,
} from '../utils/pegAllocation';

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, detail?: string) {
  if (cond) { console.log(`  ✓ ${name}`); passed += 1; }
  else { console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`); failed += 1; }
}

function row(name: string, id: number, fields: Record<string, number>): TeamStatRow {
  return { team_name: name, team_id: id, league_id: '1', season: '2024', ...fields } as TeamStatRow;
}

console.log('\nM1 bands (60 up · 40 mid · else down)');
{
  check('70 → up', m1BandOf(70) === 'up');
  check('60 → up', m1BandOf(60) === 'up');
  check('59.9 → (M)', m1BandOf(59.9) === '(M)');
  check('40 → (M)', m1BandOf(40) === '(M)');
  check('39.9 → down', m1BandOf(39.9) === 'down');
  check('0 → down', m1BandOf(0) === 'down');
}

console.log('\nM2 thirds (Top / Middle / Bottom tier)');
{
  // 16/3 → ceil 6 top · ceil 12 mid boundary · rest bottom (notes: 3/16 in top third)
  check('rank 1 of 16 → Top tier', m2TierOf(1, 16) === 'Top tier');
  check('rank 3 of 16 → Top tier', m2TierOf(3, 16) === 'Top tier');
  check('rank 6 of 16 → Top tier', m2TierOf(6, 16) === 'Top tier');
  check('rank 7 of 16 → Middle tier', m2TierOf(7, 16) === 'Middle tier');
  check('rank 11 of 16 → Middle tier', m2TierOf(11, 16) === 'Middle tier');
  check('rank 12 of 16 → Bottom tier', m2TierOf(12, 16) === 'Bottom tier');
  check('rank 16 of 16 → Bottom tier', m2TierOf(16, 16) === 'Bottom tier');
}

console.log('\nDA · Home − Away · sign · limits');
{
  const homeDom = daStrict(70, 40); // Δ +30
  check('+ Home dominant when home > away by ≥25', homeDom.sign === '+' && homeDom.dominant === 'Home dominant' && homeDom.isDA);
  const awayDom = daStrict(30, 65); // Δ −35
  check('− Away dominant when away > home by ≥25', awayDom.sign === '-' && awayDom.dominant === 'Away dominant' && awayDom.isDA);
  const none = daStrict(50, 55); // |Δ| 5
  check('0 not a DA when |Δ| ≤ 15', none.sign === '0' && none.dominant === 'not a DA' && !none.isDA);
  const lean = daStrict(50, 30); // |Δ| 20
  check('lean keeps sign but isDA false', lean.sign === '+' && !lean.isDA && lean.band === 'lean');
}

console.log('\nNormal ranks · big value at top');
{
  const ranks = allocateNormalRanks([
    { team: 'Low', teamId: 1, competition: 'L1', value: 30 },
    { team: 'High', teamId: 2, competition: 'L1', value: 80 },
    { team: 'Mid', teamId: 3, competition: 'L1', value: 50 },
  ]);
  check('High is 1/3', ranks[0].team === 'High' && ranks[0].position === '1/3');
  check('Mid is 2/3', ranks[1].team === 'Mid' && ranks[1].position === '2/3');
  check('Low is 3/3', ranks[2].team === 'Low' && ranks[2].position === '3/3');
  check('High M1 up', ranks[0].m1Band === 'up');
  check('Low M1 down', ranks[2].m1Band === 'down');
}

console.log('\nDA ranks · |Δ| big→small · Home/Away dominant lists');
{
  const pack = allocateDaRanks([
    { team: 'Hdom', teamId: 1, competition: 'L1', homeValue: 80, awayValue: 40 }, // +40
    { team: 'Adom', teamId: 2, competition: 'L1', homeValue: 20, awayValue: 70 }, // −50
    { team: 'Flat', teamId: 3, competition: 'L1', homeValue: 50, awayValue: 48 }, // +2 → not DA
  ]);
  check('biggest |Δ| first (Adom 50)', pack.all[0].team === 'Adom' && pack.all[0].position === '1/3');
  check('Home dominant list has Hdom', pack.homeDominant.some((r) => r.team === 'Hdom'));
  check('Away dominant list has Adom', pack.awayDominant.some((r) => r.team === 'Adom'));
  check('Flat not in dominant lists', !pack.homeDominant.some((r) => r.team === 'Flat') && !pack.awayDominant.some((r) => r.team === 'Flat'));
  check('Home dominant renumbered 1/total', pack.homeDominant[0].position.endsWith(`/${pack.homeDominant.length}`));
}

console.log('\nT/L team allocation from export');
{
  const stats: TeamStatsExport = {
    meta: { tables: 3, statsPerTable: 1 },
    tables: {
      ordinary_ft_overall: [
        row('Alpha', 1, { sample_size: 12, btts_yes: 72 }),
        row('Bravo', 2, { sample_size: 11, btts_yes: 55 }),
        row('Charlie', 3, { sample_size: 10, btts_yes: 28 }),
      ],
      ordinary_ft_home: [
        row('Alpha', 1, { sample_size: 6, btts_yes: 80 }),
        row('Bravo', 2, { sample_size: 5, btts_yes: 50 }),
        row('Charlie', 3, { sample_size: 5, btts_yes: 20 }),
      ],
      ordinary_ft_away: [
        row('Alpha', 1, { sample_size: 6, btts_yes: 40 }),
        row('Bravo', 2, { sample_size: 6, btts_yes: 60 }),
        row('Charlie', 3, { sample_size: 5, btts_yes: 35 }),
      ],
    },
  };
  const { normal, da } = teamAllocationInLeague(stats, 'Test League', 'Alpha', 1, 'btts_yes', 'BTTS%');
  check('T/L Normal position 1/3', normal.position === '1/3' && normal.scope === 'T/L' && normal.kind === 'Normal');
  check('T/L Normal M1 up', normal.m1Band === 'up');
  check('T/L DA has + Home dominant', da.da?.sign === '+' && da.da.dominant === 'Home dominant');
  check('DA dominant list position set', da.dominantListLabel === 'Home dominant' && !!da.dominantPosition);
  check('detail keeps T/L · M1 · M2 wording', /T\/L Normal · M1 up/.test(normal.detail) && /M2/.test(normal.detail));

  const sipho = buildSiphoCallLines('Home', { normal, da }, null);
  check('Non DA line 1 is M1/M2', /^1\. M1 /.test(sipho.nonDa[0]) && /M2 /.test(sipho.nonDa[0]));
  check('Non DA line 2 is T/L with position', sipho.nonDa[1].includes('[T/L]') && sipho.nonDa[1].includes('[1/3]'));
  check('Non DA line 3 T/LL pending without world', sipho.nonDa[2].includes('[T/LL]') && /pending/.test(sipho.nonDa[2]));
  check('DA line 2 names dominant list', sipho.da[1].includes('[T/L]') && /Home dominant list/.test(sipho.da[1]));
}

console.log('\nT/LL one pot');
{
  const a: TeamStatsExport = {
    meta: { tables: 3, statsPerTable: 1 },
    tables: {
      ordinary_ft_overall: [row('Alpha', 1, { sample_size: 12, btts_yes: 90 })],
      ordinary_ft_home: [row('Alpha', 1, { sample_size: 6, btts_yes: 95 })],
      ordinary_ft_away: [row('Alpha', 1, { sample_size: 6, btts_yes: 40 })],
    },
  };
  const b: TeamStatsExport = {
    meta: { tables: 3, statsPerTable: 1 },
    tables: {
      ordinary_ft_overall: [
        row('Beta', 2, { sample_size: 12, btts_yes: 50 }),
        row('Gamma', 3, { sample_size: 12, btts_yes: 20 }),
      ],
      ordinary_ft_home: [
        row('Beta', 2, { sample_size: 6, btts_yes: 55 }),
        row('Gamma', 3, { sample_size: 6, btts_yes: 25 }),
      ],
      ordinary_ft_away: [
        row('Beta', 2, { sample_size: 6, btts_yes: 45 }),
        row('Gamma', 3, { sample_size: 6, btts_yes: 15 }),
      ],
    },
  };
  const slices = [sliceLeagueStat(a, 'LA', 'btts_yes'), sliceLeagueStat(b, 'LB', 'btts_yes')];
  const { normal } = teamAllocationWorld(slices, 'LA', 'Alpha', 1, 'btts_yes', 'BTTS%');
  check('T/LL Normal scope', normal.scope === 'T/LL');
  check('T/LL Alpha tops pot 1/3', normal.position === '1/3');
  check('small pot top third → strong call', callRelationFromRank(1, 3) === 'strong call');
  check('small pot bottom third → weak call', callRelationFromRank(3, 3) === 'weak call');
  check('large pot Top 200 → strong', callRelationFromRank(8, 500) === 'strong call');
  check('large pot Bottom 200 → weak', callRelationFromRank(350, 500) === 'weak call');
}

console.log('\nPractical sectors');
{
  const sectors = new Set(PEG_PRACTICAL_EXAMPLES.map((e) => e.sector));
  check('Home/Away present', sectors.has('Home/Away'));
  check('1st H / 2nd H present', sectors.has('1st H / 2nd H'));
  check('Colours present', sectors.has('Colours'));
  check('Opposites present', sectors.has('Opposites'));
  check('each example maps tool + strategy', PEG_PRACTICAL_EXAMPLES.every((e) => e.tool && e.strategy && e.example));
}

console.log(`\npegAllocation: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
