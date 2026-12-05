/**
 * Offline test for services/statsBuilder.ts — no network, no RN.
 * Run:  npx tsx scripts/test-stats-builder.ts
 */
import { buildStatsTables } from '../services/statsBuilder';
import { rowGames } from '../utils/countedGames';
import { explainBoard, rankRows, statMeaning } from '../utils/statBoard';

// Minimal RawFixture-shaped results (only the fields the builder reads).
const fx = (o: Partial<any>): any => ({
  competition_id: 100, status: 'FT', season: '2025/2026', ...o,
});

// Team A: 3 finished matches with known scores + HT scores.
const fixtures = [
  fx({ id: 1, unix: 300, home_name: 'A', away_name: 'B', home_id: 1, away_id: 2, home_goals: 2, away_goals: 1, ht_score: '1-0' }),
  fx({ id: 2, unix: 200, home_name: 'B', away_name: 'A', home_id: 2, away_id: 1, home_goals: 0, away_goals: 0, ht_score: '0-0' }),
  fx({ id: 3, unix: 100, home_name: 'A', away_name: 'C', home_id: 1, away_id: 3, home_goals: 3, away_goals: 3, ht_score: '2-1' }),
  fx({ id: 4, unix: 50, status: 'NS', home_name: 'A', away_name: 'B', home_goals: null, away_goals: null }), // ignored
  fx({ id: 5, unix: 400, status: 'AET', home_name: 'A', away_name: 'B', home_goals: 5, away_goals: 0, ht_score: '0-0' }), // extra time is not a 90-minute score
];

let pass = 0, fail = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  if (got === want) { pass++; }
  else { fail++; console.log(`  FAIL ${name}: got ${got}, want ${want}`); }
};

const exp = buildStatsTables({ fixtures, season: '2025/2026' });

// 81 tables: 5 base families × 3 periods × 3 scopes (45) + last-10/8/6/5 × 9 (36).
eq('table count', exp.meta.tables, 81);
eq('all generated table variants are present', Object.keys(exp.tables).length, 81);
eq('quality counts completed score records', exp.data_quality?.completedFixtures, 3);
eq('genuine 0-0 scores are valid data', exp.data_quality?.usableFullTimeScores, 3);
eq('has ordinary_ft_overall', !!exp.tables['ordinary_ft_overall'], true);
eq('has last6_2h_away', !!exp.tables['last6_2h_away'], true);
eq('has last5_2h_away', !!exp.tables['last5_2h_away'], true);
eq('has ppg_ft_overall', !!exp.tables['ppg_ft_overall'], true);
eq('has series_ft_overall', !!exp.tables['series_ft_overall'], true);
eq('has ft_only_ft_overall', !!exp.tables['ft_only_ft_overall'], true);
eq('has league_avg_ft_overall', !!exp.tables['league_avg_ft_overall'], true);

const tierPpg = buildStatsTables({
  season: '2025/2026',
  teamRanks: [
    { teamId: 1, rank: 1 },
    { teamId: 2, rank: 2 },
    { teamId: 3, rank: 3 },
    { teamId: 4, rank: 4 },
    { teamId: 5, rank: 5 },
    { teamId: 6, rank: 6 },
  ],
  fixtures: [
    fx({ id: 11, unix: 300, home_name: 'A', away_name: 'B', home_id: 1, away_id: 2, home_goals: 2, away_goals: 0, ht_score: '1-0' }),
    fx({ id: 12, unix: 200, home_name: 'C', away_name: 'A', home_id: 3, away_id: 1, home_goals: 1, away_goals: 1, ht_score: '0-1' }),
    fx({ id: 13, unix: 100, home_name: 'A', away_name: 'E', home_id: 1, away_id: 5, home_goals: 0, away_goals: 1, ht_score: '0-0' }),
  ],
});
const AByTier = tierPpg.tables['ppg_ft_overall'].find((row) => row.team_name === 'A')!;
eq('PPG vs Green uses the current top-third opponents', AByTier.ppg_vs_green, 3);
eq('PPG vs Yellow uses the current middle-third opponents', AByTier.ppg_vs_yellow, 1);
eq('PPG vs Red uses the current bottom-third opponents', AByTier.ppg_vs_red, 0);

const sixMatchWindow = buildStatsTables({
  season: '2025/2026',
  fixtures: [
    ...fixtures.filter((match) => match.status === 'FT' && (match.home_name === 'A' || match.away_name === 'A')),
    fx({ id: 6, unix: 500, home_name: 'A', away_name: 'D', home_id: 1, away_id: 4, home_goals: 1, away_goals: 0, ht_score: '1-0' }),
    fx({ id: 7, unix: 600, home_name: 'E', away_name: 'A', home_id: 5, away_id: 1, home_goals: 0, away_goals: 2, ht_score: '0-1' }),
    fx({ id: 8, unix: 700, home_name: 'A', away_name: 'F', home_id: 1, away_id: 6, home_goals: 3, away_goals: 0, ht_score: '2-0' }),
  ],
});
const last5A = sixMatchWindow.tables['last5_ft_overall'].find((row) => row.team_name === 'A')!;
eq('Last 5 uses five newest matches when six are available', last5A.sample_size, 5);

const A = exp.tables['ordinary_ft_overall'].find((r) => r.team_name === 'A')!;
// FT overall for A over its 3 matches: (gf,ga) = (2,1),(0,0),(3,3)
eq('A sc_pct', A.sc_pct, 66.7);    // scored in 2/3
eq('A cs_pct', A.cs_pct, 33.3);    // clean sheet 1/3
eq('A fts_pct', A.fts_pct, 33.3);  // failed to score 1/3
eq('A w_pct', A.w_pct, 33.3);      // 1 win
eq('A d_pct', A.d_pct, 66.7);      // 2 draws
eq('A l_pct', A.l_pct, 0);
eq('A btts_yes', A.btts_yes, 66.7);
eq('A btts_no', A.btts_no, 33.3);  // the one game that was not BTTS, not 100 minus a rounded over
eq('A sc_avg', A.sc_avg, 1.7);     // (2+0+3)/3
eq('A conc_avg', A.conc_avg, 1.3); // (1+0+3)/3
eq('A avg_goals', A.avg_goals, 3); // (3+0+6)/3
eq('A over25', A.over25, 66.7);    // totals 3,0,6 -> 2 over 2.5
eq('A under25', A.under25, 33.3);
eq('A sc_pct signal', A.sc_pct_signal, 'green'); // 66.7 >= 65
eq('A w_pct signal', A.w_pct_signal, 'red');     // 33.3 < 45
eq('A sc_avg signal', A.sc_avg_signal, '');      // averages have no signal
eq('A scored_first from determinable FT order', A.scored_first, 50);
eq('A conceded_first from determinable FT order', A.conceded_first, 0);
eq('A first-goal eligible sample', A.first_goal_sample, 2);
const leagueFirstGoal = exp.tables['league_avg_ft_overall'][0];
eq('league SF uses determinable team-match sample', leagueFirstGoal.scored_first, 25);
eq('league CF uses determinable team-match sample', leagueFirstGoal.conceded_first, 25);

// HT period for A: HT (gf,ga) = (1,0),(0,0),(2,1)
const Aht = exp.tables['ordinary_ht_overall'].find((r) => r.team_name === 'A')!;
eq('A HT sc_avg', Aht.sc_avg, 1);  // (1+0+2)/3
eq('A HT cs_pct', Aht.cs_pct, 66.7); // conceded in HT only once

// 2H period for A: 2H = FT-HT = (1,1),(0,0),(1,2)
const A2h = exp.tables['ordinary_2h_overall'].find((r) => r.team_name === 'A')!;
eq('A 2H sc_avg', A2h.sc_avg, 0.7); // (1+0+1)/3

// Home scope: A was home in matches 1 and 3 only.
const Ahome = exp.tables['ordinary_ft_home'].find((r) => r.team_name === 'A')!;
eq('A home sample', (Ahome as any).sample_size, 2);
eq('A overall games', rowGames(A).length, 3);
eq('A home games', rowGames(Ahome).length, 2);
eq('A game keeps the fixture id', rowGames(A).some((game) => game.id === 1 && game.match.includes('A 2-1 B')), true);
eq('A home w_pct', Ahome.w_pct, 50); // won 1 of 2 home (2-1 win, 3-3 draw)

// Away scope: A away in match 2 only (0-0).
const Aaway = exp.tables['ordinary_ft_away'].find((r) => r.team_name === 'A')!;
eq('A away sample', (Aaway as any).sample_size, 1);
eq('A away cs_pct', Aaway.cs_pct, 100);

// Family: series streaks (newest-first FT: (2-1),(0-0),(3-3)).
const Aser = exp.tables['series_ft_overall'].find((r) => r.team_name === 'A')!;
eq('A win_streak', Aser.win_streak, 1);   // won last, then drew
eq('A btts_streak', Aser.btts_streak, 1); // BTTS last, then 0-0
eq('A unbeaten_streak', Aser.unbeaten_streak, 3); // W,D,D all unbeaten
// Family: ppg = (3 + 1 + 1) / 3
const Appg = exp.tables['ppg_ft_overall'].find((r) => r.team_name === 'A')!;
eq('A ppg', Appg.ppg, 1.67);
// HT points: (1-0 win, 0-0 draw, 2-1 win) = 7/3
const AppgHt = exp.tables['ppg_ht_overall'].find((r) => r.team_name === 'A')!;
eq('A HT ppg', AppgHt.ppg, 2.33);
// FT-only patterns use the whole match, so the half table repeats them.
// A: (HT 1-0 FT 2-1), (0-0), (HT 2-1 FT 3-3)
const Aft = exp.tables['ft_only_ft_overall'].find((r) => r.team_name === 'A')!;
eq('A won both halves', Aft.won_both_halves, 0);
eq('A win to nil', Aft.win_to_nil, 0);
eq('A scored both halves', Aft.scored_both_halves, 66.7);
eq('A conceded both halves', Aft.conceded_both_halves, 33.3);
eq('A led HT', Aft.led_ht, 66.7);
eq('A btts both halves', Aft.btts_both_halves, 33.3);
eq('A btts and over 2.5', Aft.btts_over25, 66.7);
eq('A lost to nil', Aft.lost_to_nil, 0);
eq('A rescued points stay blank when never trailing', Number.isNaN(Aft.rescued_points as number), true);
eq('A rescued count is the trailing games', (Aft as any).rescued_n, 0);
eq('A blown points', Aft.blown_points, 1); // led twice: a win drops 0, a draw drops 2
eq('A blown count is the leading games', (Aft as any).blown_n, 2);
eq('A HT/FT win-win', Aft.htft_ww, 33.3);
eq('A HT/FT win-draw', Aft.htft_wd, 33.3);
eq('A HT/FT draw-draw', Aft.htft_dd, 33.3);
eq('A HT/FT lose-lose', Aft.htft_ll, 0);
eq('A blown points has no percent signal', Aft.blown_points_signal, '');
const AftHt = exp.tables['ft_only_ht_overall'].find((r) => r.team_name === 'A')!;
eq('FT-only pattern ignores period', AftHt.won_both_halves, Aft.won_both_halves);
eq('FT-only CS follows the period', AftHt.cs_pct === Aft.cs_pct, false);
eq('A 1H 0-0', AftHt.half_nil, 33.3);
eq('A 1H under 0.5', AftHt.half_under05, 33.3);
eq('A 1H over 1.5', AftHt.half_over15, 33.3);
eq('A 1H avg', AftHt.half_avg, 1.3);
eq('full-time row has no half avg', Number.isNaN(Aft.half_avg as number), true);
const Aft2h = exp.tables['ft_only_2h_overall'].find((r) => r.team_name === 'A')!;
eq('A 2H 0-0', Aft2h.half_nil, 33.3);
eq('A 2H over 1.5', Aft2h.half_over15, 66.7);
eq('A 2H avg', Aft2h.half_avg, 1.7);
eq('A ht sample', (Aft as any).ht_sample, 3);

const missingHt = buildStatsTables({
  fixtures: [
    fx({ id: 10, unix: 10, home_name: 'D', away_name: 'E', home_goals: 1, away_goals: 0, ht_score: null }),
    fx({ id: 11, unix: 9, home_name: 'D', away_name: 'E', home_goals: 2, away_goals: 0, ht_score: '1-0' }),
  ],
  season: '2025/2026',
});
const D = missingHt.tables['ft_only_ft_overall'].find((r) => r.team_name === 'D')!;
eq('missing HT stays in win to nil', D.win_to_nil, 100);
eq('missing HT stays out of won both halves', D.won_both_halves, 100);
eq('missing HT sample', (D as any).ht_sample, 1);
const Dht = missingHt.tables['ft_only_ht_overall'].find((r) => r.team_name === 'D')!;
eq('missing HT stays out of 1H 0-0', Dht.half_nil, 0);
const Dhalf = missingHt.tables['ordinary_ht_overall'].find((r) => r.team_name === 'D')!;
eq('missing HT stays out of the half sample', (Dhalf as any).sample_size, 1);
eq('missing HT stays out of the half game list', rowGames(Dhalf).length, 1);
const Dseries = missingHt.tables['series_ht_overall'].find((r) => r.team_name === 'D')!;
eq('unknown newest half score does not continue an older half streak', Number.isNaN(Dseries.win_streak as number), true);

const impossible = buildStatsTables({
  fixtures: [fx({ id: 20, unix: 20, home_name: 'F', away_name: 'G', home_goals: 1, away_goals: 0, ht_score: '3-0' })],
  season: '2025/2026',
});
const F = impossible.tables['ordinary_ft_overall'].find((r) => r.team_name === 'F')!;
const Fht = impossible.tables['ordinary_ht_overall'].find((r) => r.team_name === 'F')!;
eq('a negative second half still counts at full time', (F as any).sample_size, 1);
eq('a negative second half stays out of both half tables', (Fht as any).sample_size, 0);
eq('a negative second half stays out of the second-half table', (impossible.tables['ordinary_2h_overall'].find((r) => r.team_name === 'F') as any).sample_size, 0);

const duplicateAndMalformed = buildStatsTables({
  fixtures: [
    fx({ id: 30, unix: 30, home_name: 'H', away_name: 'I', home_goals: 0, away_goals: 0, ht_score: '0-0' }),
    fx({ id: 30, unix: 30, home_name: 'H', away_name: 'I', home_goals: 0, away_goals: 0, ht_score: '0-0' }),
    fx({ id: 31, unix: 31, home_name: 'J', away_name: 'K', home_goals: 1, away_goals: 0, ht_score: '1x-0' }),
    fx({ id: 32, unix: 32, home_name: 'L', away_name: 'M', home_goals: -1, away_goals: 0, ht_score: '0-0' }),
  ],
});
eq('duplicate fixture id is counted once', (duplicateAndMalformed.tables['ordinary_ft_overall'].find((r) => r.team_name === 'H') as any).sample_size, 1);
eq('duplicate completed fixture is reported', duplicateAndMalformed.data_quality?.duplicateCompletedFixtures, 1);
eq('malformed half score is separately reported', duplicateAndMalformed.data_quality?.invalidHalfTimeScores, 1);
eq('invalid full score is excluded and flagged', duplicateAndMalformed.data_quality?.missingOrInvalidFullTimeScores, 1);
eq('quality issue names malformed source field', duplicateAndMalformed.data_quality?.issues.some((issue) => issue.fields.includes('ht_score')), true);

const ranked = rankRows(exp.tables['ordinary_ft_overall'], 'sc_pct', 2, 'sample_size');
eq('rank drops a one-game team', ranked.some((row) => row.team_name === 'C'), false);
eq('rank keeps A', ranked[0]?.team_name, 'A');
const tied = rankRows(
  [
    { team_name: 'Small', sc_pct: 50, sample_size: 6 },
    { team_name: 'Large', sc_pct: 50, sample_size: 20 },
  ] as never,
  'sc_pct',
  5,
  'sample_size',
);
eq('the same rate ranks the larger sample first', tied[0]?.team_name, 'Large');
eq('SC% explains scoring', statMeaning('sc_pct', 'ht').includes('first half'), true);
eq('rescued points are an average', statMeaning('rescued_points', 'ft').includes('raw average'), true);
const notes = explainBoard({
  mode: 'ordinary',
  statKey: 'over25',
  statLabel: 'O2.5',
  period: 'ft',
  scope: 'home',
  competitionName: 'Premier League',
  minimum: 8,
  query: 'ars',
  loading: false,
  error: null,
  shown: 3,
  capped: false,
  loadedLeagues: 0,
});
eq('filter story names the stat', notes[0].choice, 'O2.5');
eq('filter story says what over 2.5 counts', notes[0].detail.includes('more than 2.5'), true);
eq('filter story names the competition fetch', notes[1].detail.includes('Premier League'), true);
eq('home scope is described', notes[2].detail.includes('at home'), true);
// Family: league_avg is a single "League" row
eq('league_avg single row', exp.tables['league_avg_ft_overall'].length, 1);
eq('league_avg named League', exp.tables['league_avg_ft_overall'][0].team_name, 'League');
eq('league rate is pooled by games', exp.tables['league_avg_ft_overall'][0].sc_pct, 66.7);
eq('league sample is the pooled team-games', (exp.tables['league_avg_ft_overall'][0] as any).sample_size, 6);

// Slim Strategy path: same numeric stats, no games / signals (heap saver).
const slim = buildStatsTables({ fixtures, season: '2025/2026', slim: true });
const slimA = slim.tables['ordinary_ft_overall'].find((r) => r.team_name === 'A')!;
eq('slim keeps sc_pct', slimA.sc_pct, A.sc_pct);
eq('slim keeps btts_yes', slimA.btts_yes, A.btts_yes);
eq('slim drops counted games', rowGames(slimA).length, 0);
eq('slim drops _signal keys', slimA.sc_pct_signal == null || slimA.sc_pct_signal === undefined, true);
eq('full build still attaches games', rowGames(A).length > 0, true);

console.log(`\n${pass}/${pass + fail} checks passed`);
if (fail === 0) {
  console.log('Sample row (ordinary_ft_overall / A):');
  console.log(JSON.stringify(
    { team_name: A.team_name, sc_pct: A.sc_pct, btts_yes: A.btts_yes, over25: A.over25, sc_avg: A.sc_avg, sample_size: (A as any).sample_size },
    null, 2,
  ));
}
process.exit(fail === 0 ? 0 : 1);
