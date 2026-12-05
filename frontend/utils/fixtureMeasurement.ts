/**
 * Fixture measurement — Strategy Builder (Skeleton) probability checker.
 *
 * Left tools → right strategy hits → register the score → seven peg graders.
 * Sidecar only: never touches listing / evaluateStrategy sort contracts.
 *
 * Round 1 market: Full time · BTTS Yes (goals ↑ approach).
 */
import type { RawFixture } from '@/services/oddAlerts';
import type { TeamStatRow, TeamStatsExport } from '@/types/data';
import { COMPLIANCE_THRESHOLDS } from '@/utils/compliance';
import { differenceDaBand } from '@/utils/daBands';
import { buildHomeAwayDominance, buildHalfDominance, type DominanceRow } from '@/utils/dominance';
import { buildLeagueStatTable, type LeagueStatSide } from '@/utils/leagueStats';
import { resultFilter, recentResultStat } from '@/utils/lastResults';
import { buildOppositeStats, type OppositeRow } from '@/utils/oppositeStats';
import {
  MIN_GAMES_OVERALL,
  MIN_GAMES_PER_VENUE,
  bttsMix,
  characterFor,
  levelForAvgM1,
  strategyFor,
  type CharLevel,
  type StatsCharacter,
  type StrategyLetter,
} from '@/utils/statsCharacters';
import { teamResultsFromFixtures, type TeamResult } from '@/utils/teamResults';
import {
  PEG_PRACTICAL_EXAMPLES,
  callRelationFromRank,
  m1BandLabel,
  sliceLeagueStat,
  teamAllocationInLeague,
  teamAllocationWorld,
  type PegPracticalExample,
  type TeamAllocationRead,
} from '@/utils/pegAllocation';

/* ----------------------------------------------------------------- market */

export type MeasurementMarket = 'ft_btts';
export const MEASUREMENT_MARKETS: { value: MeasurementMarket; label: string; preferred: string }[] = [
  { value: 'ft_btts', label: 'Full time · BTTS Yes', preferred: 'BTTS Yes' },
];

/** Green compliance cut-off — "65 or more" in the strategy notes. */
export const BTTS_PROB_FLOOR = COMPLIANCE_THRESHOLDS.green;

export type GoalsApproach = 'up' | 'down';

/* ----------------------------------------------------------------- peg groups */

export type PegGroupId =
  | 'league_prob'
  | 'characters'
  | 'limiting'
  | 'da_power'
  | 'enhancer'
  | 'last5'
  | 'half_relation';

/** Stats-grading Roman figures I–VII on the Peg scoreboard. */
export type PegRoman = 'I' | 'II' | 'III' | 'IV' | 'V' | 'VI' | 'VII';

export type PegGroupDef = {
  id: PegGroupId;
  rank: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  /** Same ladder as stats grading Roman groups. */
  roman: PegRoman;
  label: string;
  short: string;
  note: string;
};

/** Seven graders — Roman I = 7 pts … VII = 1 pt (system). */
export const PEG_GROUPS: PegGroupDef[] = [
  { id: 'league_prob', rank: 1, roman: 'I', short: 'League · prob', label: 'League / probability core', note: 'Home BTTS% (home) and Away BTTS% (away) each clear the 65% floor.' },
  { id: 'characters', rank: 2, roman: 'II', short: 'Characters', label: 'Characters favour BTTS', note: 'Sc × Conc characters and the BTTS mix / strategy letter.' },
  { id: 'limiting', rank: 3, roman: 'III', short: 'Limiting', label: 'Limiting stats', note: 'Sc↑ / Conc↑ support BTTS; Sc↓ / FTS↑ / CS↑ suppress it.' },
  { id: 'da_power', rank: 4, roman: 'IV', short: 'DA · tools', label: 'DA optimisation', note: 'Home/Away · 1H/2H dominance, opposite pairs, colour lean.' },
  { id: 'enhancer', rank: 5, roman: 'V', short: 'Enhancer', label: 'Strategy enhancer', note: 'Overall BTTS, trigger, allowing, concoction.' },
  { id: 'last5', rank: 6, roman: 'VI', short: 'Last 5', label: 'Recent · last 5 / last game', note: 'Last-5 and last-game narrative support.' },
  { id: 'half_relation', rank: 7, roman: 'VII', short: '1H ↔ 2H', label: '1H / 2H relation', note: 'Half BTTS lean + half-dominance relation.' },
];

export const PEG_ROMAN_BY_RANK: Record<1 | 2 | 3 | 4 | 5 | 6 | 7, PegRoman> = {
  1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI', 7: 'VII',
};

export const PEG_GROUP_BY_ID = Object.fromEntries(PEG_GROUPS.map((g) => [g.id, g])) as Record<PegGroupId, PegGroupDef>;

export const SYSTEM_WEIGHTS: Record<PegGroupId, number> = {
  league_prob: 7,
  characters: 6,
  limiting: 5,
  da_power: 4,
  enhancer: 3,
  last5: 2,
  half_relation: 1,
};

export type PointMode = 'system' | 'manual';
export type PegWeights = Record<PegGroupId, number>;

export function systemWeights(): PegWeights {
  return { ...SYSTEM_WEIGHTS };
}
export function clampWeight(n: number): number {
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(20, Math.round(n * 10) / 10);
}
export function resolveWeights(mode: PointMode, manual: PegWeights | null | undefined): PegWeights {
  if (mode === 'manual' && manual) {
    const out = systemWeights();
    for (const g of PEG_GROUPS) out[g.id] = clampWeight(manual[g.id] ?? SYSTEM_WEIGHTS[g.id]);
    return out;
  }
  return systemWeights();
}
export function maxPoints(weights: PegWeights): number {
  return PEG_GROUPS.reduce((s, g) => s + (weights[g.id] ?? 0), 0);
}

/* ----------------------------------------------------------------- snapshots */

export type StatRead = {
  key: string;
  label: string;
  value: number | null;
  /** League average when known. */
  leagueAvg: number | null;
  side: LeagueStatSide | null;
  raw?: boolean;
};

export type SideSnapshot = {
  team: string;
  teamId: number | null;
  overallMp: number | null;
  homeMp: number | null;
  awayMp: number | null;
  venueBtts: number | null;
  overallBtts: number | null;
  last5Btts: number | null;
  htBtts: number | null;
  h2Btts: number | null;
  scAvg: number | null;
  concAvg: number | null;
  scPct: number | null;
  concPct: number | null;
  ftsPct: number | null;
  csPct: number | null;
  avgGoals: number | null;
  ppg: number | null;
  scoredFirst: number | null;
  /** Sc* 1H share of FT scoring (0–100). */
  sc1hShare: number | null;
  sc2hShare: number | null;
  conc1hShare: number | null;
  conc2hShare: number | null;
  scLevel: CharLevel | null;
  concLevel: CharLevel | null;
  character: StatsCharacter | null;
  lastGameBtts: boolean | null;
  lastGameScored: boolean | null;
  lastGameConceded: boolean | null;
  last5ScPct: number | null;
};

export type Eligibility = {
  ok: boolean;
  overallOk: boolean;
  homeOk: boolean;
  awayOk: boolean;
  reasons: string[];
};

export function eligibilityOf(side: SideSnapshot): Eligibility {
  const overallOk = (side.overallMp ?? 0) >= MIN_GAMES_OVERALL;
  const homeOk = (side.homeMp ?? 0) >= MIN_GAMES_PER_VENUE;
  const awayOk = (side.awayMp ?? 0) >= MIN_GAMES_PER_VENUE;
  const reasons: string[] = [];
  if (!overallOk) reasons.push(`overall MP ${(side.overallMp ?? 0)} < ${MIN_GAMES_OVERALL}`);
  if (!homeOk) reasons.push(`home MP ${(side.homeMp ?? 0)} < ${MIN_GAMES_PER_VENUE}`);
  if (!awayOk) reasons.push(`away MP ${(side.awayMp ?? 0)} < ${MIN_GAMES_PER_VENUE}`);
  return { ok: overallOk && homeOk && awayOk, overallOk, homeOk, awayOk, reasons };
}

/* ----------------------------------------------------------------- left / right boards */

export type ToolFlag = {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
};

/** Left side — Tools (M1/M2 reads, league avg, DA, scoring/conceding trees). */
export type LeftToolsBoard = {
  method: 'method1';
  homeStats: StatRead[];
  awayStats: StatRead[];
  scoringHome: StatRead[];
  scoringAway: StatRead[];
  concedingHome: StatRead[];
  concedingAway: StatRead[];
  daHomeAway: ToolFlag[];
  daHalves: ToolFlag[];
  daColours: ToolFlag[];
  opposites: ToolFlag[];
  /** PEG · M1/M2 · T/L · T/LL · Normal + DA allocation lines. */
  pegAllocation: ToolFlag[];
  /** Home/Away · 1st H / 2nd H · Colours · Opposites — where they work. */
  practical: PegPracticalExample[];
  /** Structured reads for home / away (BTTS% primary call). */
  pegReads: {
    homeTl: { normal: TeamAllocationRead; da: TeamAllocationRead };
    awayTl: { normal: TeamAllocationRead; da: TeamAllocationRead };
    homeTll: { normal: TeamAllocationRead; da: TeamAllocationRead } | null;
    awayTll: { normal: TeamAllocationRead; da: TeamAllocationRead } | null;
  } | null;
};

/** Right side — strategy layer. */
export type RightStrategyBoard = {
  enhanced: ToolFlag[];
  concoction: ToolFlag[];
  trigger: ToolFlag[];
  allowing: ToolFlag[];
  hunger: ToolFlag[];
  scarcity: ToolFlag[];
  limiting: ToolFlag[];
  colourVerification: ToolFlag[];
};

/** Scoring tree · 4 points (each stat = 1). */
export type ScoringPointHit = {
  id: 'sc_m' | 'sc_pct' | 'sc_f' | 'sc_half';
  label: string;
  ok: boolean;
  detail: string;
};

export type ScoringPoints = {
  /** Hits that cleared — each is 1 point on the register. */
  hits: number;
  possible: 4;
  points: number;
  items: ScoringPointHit[];
};

export type RegisterScore = {
  approach: GoalsApproach;
  label: string;
  note: string;
  /** Accumulated strategy hits that backed the approach. */
  hits: number;
  possible: number;
  /** Scoring · Sc/m · Sc% · Sc/F · Sc 1H↔2H — each 1 of 4 points. */
  scoring: ScoringPoints;
};

/** Page 2 · Full-time Rule 1 — 14 paired slots. */
export type Rule1SlotId =
  | 'ft_home'
  | 'ft_away'
  | 'h1_home'
  | 'h1_away'
  | 'h2_home'
  | 'h2_away'
  | 'last5_home'
  | 'last5_away'
  | 'last_game_home'
  | 'last_game_away'
  | 'half_rel_home'
  | 'half_rel_away'
  | 'char_mix_home'
  | 'char_mix_away';

export type Rule1Slot = {
  id: Rule1SlotId;
  n: number;
  label: string;
  side: 'home' | 'away' | 'pair';
  ok: boolean;
  detail: string;
  valueText: string;
};

export type ComponentHit = {
  id: string;
  label: string;
  share: number;
  detail: string;
  ok: boolean;
};

export type GroupScore = {
  groupId: PegGroupId;
  weight: number;
  earned: number;
  hits: ComponentHit[];
};

/** Plain-language call tier for the list + open card. */
export type VerdictTier = 'strong' | 'lean' | 'thin' | 'gated';

export type FixtureVerdict = {
  tier: VerdictTier;
  /** One short headline, e.g. "Strong BTTS lean". */
  headline: string;
  /** Why it ranks — max ~4 easy bullets. */
  why: string[];
  /** What is weak / missing — max ~3. */
  watch: string[];
  /** One-line call for the preferred market. */
  call: string;
};

export type FixtureMeasurement = {
  market: MeasurementMarket;
  preferredMarket: string;
  approach: GoalsApproach;
  home: SideSnapshot;
  away: SideSnapshot;
  homeGate: Eligibility;
  awayGate: Eligibility;
  eligible: boolean;
  left: LeftToolsBoard;
  right: RightStrategyBoard;
  register: RegisterScore;
  /** Scoring 4-point block (also nested on register.scoring). */
  scoringPoints: ScoringPoints;
  rule1: Rule1Slot[];
  groups: GroupScore[];
  total: number;
  max: number;
  strengthPct: number;
  strategyLetter: StrategyLetter | null;
  characterMixNote: string | null;
  topMarkets: string[];
  verdict: FixtureVerdict;
};

export function verdictTierOf(strengthPct: number, eligible: boolean): VerdictTier {
  if (!eligible) return 'gated';
  if (strengthPct >= 65) return 'strong';
  if (strengthPct >= 45) return 'lean';
  return 'thin';
}

export function verdictTone(tier: VerdictTier): string {
  if (tier === 'strong') return themeAccentGreen();
  if (tier === 'lean') return themeYellow();
  if (tier === 'gated') return themeTextFaint();
  return themeLoss();
}

/** Lazy theme colours without importing the RN theme into pure tests awkwardly. */
function themeAccentGreen(): string { return '#059669'; }
function themeYellow(): string { return '#CA8A04'; }
function themeLoss(): string { return '#DC2626'; }
function themeTextFaint(): string { return '#94A3B8'; }

function buildVerdict(opts: {
  eligible: boolean;
  strengthPct: number;
  preferred: string;
  approach: GoalsApproach;
  home: SideSnapshot;
  away: SideSnapshot;
  groups: GroupScore[];
  rule1: Rule1Slot[];
  register: RegisterScore;
  letter: StrategyLetter | null;
  mixNote: string | null;
  homeGate: Eligibility;
  awayGate: Eligibility;
}): FixtureVerdict {
  const { eligible, strengthPct, preferred, approach, home, away, groups, rule1, register, letter, mixNote, homeGate, awayGate } = opts;
  const tier = verdictTierOf(strengthPct, eligible);

  if (!eligible) {
    const reasons = [
      ...homeGate.reasons.map((r) => `Home ${r}`),
      ...awayGate.reasons.map((r) => `Away ${r}`),
    ];
    return {
      tier: 'gated',
      headline: 'Gated · Overall MP / Home MP / Away MP',
      why: [],
      watch: reasons.length ? reasons.slice(0, 3) : ['Overall MP ≥ 8 · Home MP ≥ 4 · Away MP ≥ 4'],
      call: `Hold ${preferred} — gate not met`,
    };
  }

  const why: string[] = [];
  const watch: string[] = [];

  const chars = groups.find((g) => g.groupId === 'characters');
  const lim = groups.find((g) => g.groupId === 'limiting');
  const enh = groups.find((g) => g.groupId === 'enhancer');
  const last5 = groups.find((g) => g.groupId === 'last5');
  const da = groups.find((g) => g.groupId === 'da_power');

  const homeBtts = home.venueBtts;
  const awayBtts = away.venueBtts;
  if (homeBtts != null && awayBtts != null) {
    const bothClear = homeBtts >= BTTS_PROB_FLOOR && awayBtts >= BTTS_PROB_FLOOR;
    if (bothClear) {
      why.push(`League / probability · Home BTTS% ${Math.round(homeBtts)} · Away BTTS% ${Math.round(awayBtts)} (≥ ${BTTS_PROB_FLOOR})`);
    } else if (homeBtts >= BTTS_PROB_FLOOR || awayBtts >= BTTS_PROB_FLOOR) {
      why.push(`League / probability · one side ≥ ${BTTS_PROB_FLOOR} (Home BTTS% ${Math.round(homeBtts)} · Away BTTS% ${Math.round(awayBtts)})`);
      watch.push(`League / probability · other side under ${BTTS_PROB_FLOOR} BTTS%`);
    } else {
      watch.push(`League / probability · Home BTTS% ${Math.round(homeBtts)} · Away BTTS% ${Math.round(awayBtts)} under ${BTTS_PROB_FLOOR}`);
    }
  }

  if (chars && chars.earned > 0) {
    why.push(mixNote ? `Character mixing · ${mixNote}` : letter ? `Character mixing · Strategy letter ${letter}` : 'Character mixing');
  } else if (chars) {
    watch.push('Character mixing · weak vs BTTS');
  }

  if (lim && lim.earned >= (lim.weight * 0.6)) {
    why.push(`Limiting stats ↑ · Sc↑ / Conc↑ (${lim.earned}/${lim.weight})`);
  } else if (lim && lim.hits.some((h) => h.id === 'not_lim_down' && !h.ok)) {
    watch.push('Limiting stats ↓ · suppressor present');
  }

  if (da && da.earned > 0) why.push(`DA optimisation · ${da.earned}/${da.weight}`);
  if (enh && enh.earned > 0) {
    why.push(`Strategy enhanced · trigger / allowing / Concoction (${enh.earned}/${enh.weight})`);
  }
  if (last5 && last5.earned > 0) why.push(`Last 5 / Recent · ${last5.earned}/${last5.weight}`);
  else if (last5) watch.push('Last 5 / Recent · soft');

  const ruleHits = rule1.filter((s) => s.ok).length;
  if (ruleHits >= 8) why.push(`Full-time Rule 1 · ${ruleHits}/14`);
  else if (ruleHits <= 4) watch.push(`Full-time Rule 1 · ${ruleHits}/14`);

  if (register.scoring.points > 0) {
    why.push(`Scoring · ${register.scoring.points}/4 points (Sc/m · Sc% · Sc/F · 1H↔2H)`);
  } else {
    watch.push('Scoring · 0/4 points');
  }
  if (register.possible > 0 && register.hits / register.possible >= 0.55) {
    why.push(`register the Score · ${register.hits}/${register.possible} · goals ${approach === 'up' ? '↑' : '↓'} approach`);
  }

  const headline =
    tier === 'strong' ? `Strong · ${preferred}` :
    tier === 'lean' ? `Lean · ${preferred}` :
    `Thin · ${preferred}`;

  const call =
    tier === 'strong' ? `${preferred} · Peg alignment high` :
    tier === 'lean' ? `${preferred} · Peg lean — check Limiting / Last 5` :
    `${preferred} · Peg thin`;

  return {
    tier,
    headline,
    why: why.slice(0, 4),
    watch: watch.slice(0, 3),
    call,
  };
}

export type MeasureFixtureInput = {
  homeName: string;
  homeId?: number | null;
  awayName: string;
  awayId?: number | null;
  competition?: string;
  stats: TeamStatsExport | null | undefined;
  /** Season fixtures for last-game / recent reads (optional). */
  fixtures?: RawFixture[] | null;
  market?: MeasurementMarket;
  weights?: PegWeights;
  /** Override registered approach; default goals ↑ for FT BTTS. */
  approach?: GoalsApproach;
  /**
   * When false, skip the heavy left-tools board (DA / opposite rebuilds) so the
   * fixture list can score without blowing memory. Open a card with detail:true
   * for the full skeleton.
   */
  detail?: boolean;
  /**
   * Other active league exports for T/LL (one pot). Cap upstream — Measure
   * only slices when detail:true.
   */
  worldBundles?: { competition: string; stats: TeamStatsExport }[] | null;
};

/* ----------------------------------------------------------------- helpers */

function cellNum(row: TeamStatRow | undefined, key: string): number | null {
  if (!row) return null;
  const v = row[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function teamKey(name: string): string {
  return String(name).trim().toLowerCase();
}

function findRow(rows: TeamStatRow[] | undefined, name: string, teamId?: number | null): TeamStatRow | undefined {
  if (!rows?.length) return undefined;
  if (teamId != null) {
    const byId = rows.find((r) => Number(r.team_id) === teamId);
    if (byId) return byId;
  }
  const key = teamKey(name);
  return rows.find((r) => teamKey(String(r.team_name)) === key);
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function shareOf(part: number | null, whole: number | null): number | null {
  if (part == null || whole == null || whole <= 0) return null;
  return Math.round((100 * part) / whole);
}

function leagueSideFor(
  stats: TeamStatsExport,
  tableKey: string,
  leagueKey: string,
  statKey: string,
  team: string,
): { avg: number | null; side: LeagueStatSide | null } {
  const table = buildLeagueStatTable({
    statKey,
    teamRows: stats.tables[tableKey] ?? [],
    leagueRow: stats.tables[leagueKey]?.[0] ?? null,
  });
  if (!table) return { avg: null, side: null };
  const row = table.rows.find((r) => teamKey(r.team) === teamKey(team));
  return { avg: table.average?.value ?? null, side: row?.side ?? null };
}

function readStat(
  stats: TeamStatsExport,
  tableKey: string,
  leagueKey: string,
  team: string,
  teamId: number | null | undefined,
  key: string,
  label: string,
  raw?: boolean,
): StatRead {
  const row = findRow(stats.tables[tableKey], team, teamId);
  const value = cellNum(row, key);
  const { avg, side } = leagueSideFor(stats, tableKey, leagueKey, key, team);
  return { key, label, value, leagueAvg: avg, side, raw };
}

function daFlagsFrom(rows: DominanceRow[], labelA: string, labelB: string, prefix: string): ToolFlag[] {
  const interesting = rows.filter((r) => r.side === 'a' || r.side === 'b').slice(0, 6);
  if (!interesting.length) {
    return [{ id: `${prefix}_none`, label: `${prefix} DA`, ok: false, detail: 'no Home/Away or half split on graded stats' }];
  }
  return interesting.map((r) => {
    const winner = r.side === 'a' ? labelA : labelB;
    const band = differenceDaBand(r.measure);
    return {
      id: `${prefix}_${r.key}`,
      label: `${r.label} · ${winner}`,
      ok: band === 'da' || band === 'lean',
      detail: r.measure == null
        ? `${labelA} ${r.a ?? '—'} · ${labelB} ${r.b ?? '—'}`
        : `Δ${Math.round(r.measure)}${r.pctBased ? '%' : ''} · ${band} · ${labelA} ${r.a ?? '—'} / ${labelB} ${r.b ?? '—'}`,
    };
  });
}

function oppositeFlags(row: OppositeRow | undefined, who: string): ToolFlag[] {
  if (!row) {
    return [{ id: `opp_${who}`, label: `${who} opposites`, ok: false, detail: 'no opposite row' }];
  }
  const flags: ToolFlag[] = [{
    id: `opp_trigger_${who}`,
    label: `${who} trigger (Sc/m & Conc/m ≥ 1)`,
    ok: row.trigger,
    detail: `Sc/m ${row.scAvg?.toFixed(2) ?? '—'} · Conc/m ${row.concAvg?.toFixed(2) ?? '—'}`,
  }];
  for (const p of row.pairs) {
    flags.push({
      id: `opp_${who}_${p.aLabel}`,
      label: `${who} ${p.aLabel}↔${p.bLabel}`,
      ok: p.isDA || p.allocation === 'borderline',
      detail: p.difference == null
        ? 'n/a'
        : `Δ${Math.round(p.difference)}% · ${p.allocation}${p.isDA ? ' · DA' : ''}`,
    });
  }
  return flags;
}

function lastGameFromFixtures(
  fixtures: RawFixture[] | null | undefined,
  teamId: number | null | undefined,
): Pick<SideSnapshot, 'lastGameBtts' | 'lastGameScored' | 'lastGameConceded' | 'last5ScPct'> {
  if (teamId == null || !fixtures?.length) {
    return { lastGameBtts: null, lastGameScored: null, lastGameConceded: null, last5ScPct: null };
  }
  const results: TeamResult[] = teamResultsFromFixtures(fixtures, teamId);
  const last = results[0];
  const last5 = recentResultStat(results, 'scored', 5);
  return {
    lastGameBtts: last ? resultFilter('btts').hit(last) : null,
    lastGameScored: last ? resultFilter('scored').hit(last) : null,
    lastGameConceded: last ? resultFilter('conceded').hit(last) : null,
    last5ScPct: last5.games ? last5.rate : null,
  };
}

function snapshotFromStats(
  stats: TeamStatsExport,
  name: string,
  teamId: number | null | undefined,
  venue: 'home' | 'away',
  fixtures?: RawFixture[] | null,
): SideSnapshot {
  const overall = findRow(stats.tables['ordinary_ft_overall'], name, teamId);
  const home = findRow(stats.tables['ordinary_ft_home'], name, teamId);
  const away = findRow(stats.tables['ordinary_ft_away'], name, teamId);
  const venueRow = venue === 'home' ? home : away;
  const last5 = findRow(stats.tables['last5_ft_overall'], name, teamId);
  const ht = findRow(stats.tables['ordinary_ht_overall'], name, teamId);
  const h2 = findRow(stats.tables['ordinary_2h_overall'], name, teamId);
  const ppgRow = findRow(stats.tables['ppg_ft_overall'], name, teamId);

  const scAvg = cellNum(overall, 'sc_avg');
  const concAvg = cellNum(overall, 'conc_avg');
  const htSc = cellNum(ht, 'sc_avg');
  const h2Sc = cellNum(h2, 'sc_avg');
  const htConc = cellNum(ht, 'conc_avg');
  const h2Conc = cellNum(h2, 'conc_avg');
  const overallMp = cellNum(overall, 'sample_size');
  const homeMp = cellNum(home, 'sample_size');
  const awayMp = cellNum(away, 'sample_size');
  const gateOk =
    (overallMp ?? 0) >= MIN_GAMES_OVERALL &&
    (homeMp ?? 0) >= MIN_GAMES_PER_VENUE &&
    (awayMp ?? 0) >= MIN_GAMES_PER_VENUE &&
    scAvg != null &&
    concAvg != null;
  const scLevel = gateOk ? levelForAvgM1(scAvg) : null;
  const concLevel = gateOk ? levelForAvgM1(concAvg) : null;
  const character = scLevel && concLevel ? characterFor(scLevel, concLevel) : null;
  const last = lastGameFromFixtures(fixtures, teamId);

  return {
    team: name,
    teamId: teamId ?? null,
    overallMp,
    homeMp,
    awayMp,
    venueBtts: cellNum(venueRow, 'btts_yes'),
    overallBtts: cellNum(overall, 'btts_yes'),
    last5Btts: cellNum(last5, 'btts_yes'),
    htBtts: cellNum(ht, 'btts_yes'),
    h2Btts: cellNum(h2, 'btts_yes'),
    scAvg,
    concAvg,
    scPct: cellNum(overall, 'sc_pct'),
    concPct: cellNum(overall, 'conc_pct'),
    ftsPct: cellNum(overall, 'fts_pct'),
    csPct: cellNum(overall, 'cs_pct'),
    avgGoals: cellNum(overall, 'avg_goals'),
    ppg: cellNum(ppgRow, 'ppg'),
    scoredFirst: cellNum(overall, 'scored_first'),
    sc1hShare: shareOf(htSc, scAvg),
    sc2hShare: shareOf(h2Sc, scAvg),
    conc1hShare: shareOf(htConc, concAvg),
    conc2hShare: shareOf(h2Conc, concAvg),
    scLevel,
    concLevel,
    character,
    ...last,
  };
}

function emptySide(name: string, teamId?: number | null): SideSnapshot {
  return {
    team: name, teamId: teamId ?? null,
    overallMp: null, homeMp: null, awayMp: null,
    venueBtts: null, overallBtts: null, last5Btts: null, htBtts: null, h2Btts: null,
    scAvg: null, concAvg: null, scPct: null, concPct: null, ftsPct: null, csPct: null,
    avgGoals: null, ppg: null, scoredFirst: null,
    sc1hShare: null, sc2hShare: null, conc1hShare: null, conc2hShare: null,
    scLevel: null, concLevel: null, character: null,
    lastGameBtts: null, lastGameScored: null, lastGameConceded: null, last5ScPct: null,
  };
}

function fmtPct(v: number | null): string {
  return v == null ? '—' : `${Math.round(v)}%`;
}
function fmtAvg(v: number | null): string {
  return v == null ? '—' : v.toFixed(2);
}

function earnFromHits(weight: number, hits: ComponentHit[]): number {
  if (weight <= 0 || !hits.length) return 0;
  const share = hits.reduce((s, h) => s + (h.ok ? h.share : 0), 0);
  return round1(Math.min(weight, weight * Math.min(1, share)));
}

function countOk(flags: ToolFlag[]): { hits: number; possible: number } {
  return { hits: flags.filter((f) => f.ok).length, possible: flags.length };
}

/* ----------------------------------------------------------------- boards */

function allocationFlag(id: string, side: string, read: TeamAllocationRead): ToolFlag {
  const ok = read.position != null && (
    read.kind === 'DA'
      ? (read.da?.isDA === true || (read.da?.sign != null && read.da.sign !== '0'))
      : (read.m1Band === 'up' || read.m2Tier === 'Top tier')
  );
  return { id, label: `${side} · ${read.scope} · ${read.kind} · ${read.statLabel}`, ok, detail: read.detail };
}

function buildPegBoard(
  stats: TeamStatsExport,
  competition: string,
  home: SideSnapshot,
  away: SideSnapshot,
  worldBundles: { competition: string; stats: TeamStatsExport }[] | null | undefined,
): {
  pegAllocation: ToolFlag[];
  pegReads: NonNullable<LeftToolsBoard['pegReads']>;
} {
  const statKey = 'btts_yes';
  const statLabel = 'BTTS%';
  const homeTl = teamAllocationInLeague(stats, competition, home.team, home.teamId, statKey, statLabel);
  const awayTl = teamAllocationInLeague(stats, competition, away.team, away.teamId, statKey, statLabel);

  let homeTll: { normal: TeamAllocationRead; da: TeamAllocationRead } | null = null;
  let awayTll: { normal: TeamAllocationRead; da: TeamAllocationRead } | null = null;

  const pegAllocation: ToolFlag[] = [
    allocationFlag('peg_h_tl_n', 'Home', homeTl.normal),
    allocationFlag('peg_h_tl_da', 'Home', homeTl.da),
    allocationFlag('peg_a_tl_n', 'Away', awayTl.normal),
    allocationFlag('peg_a_tl_da', 'Away', awayTl.da),
  ];

  if (homeTl.normal.m1Band) {
    pegAllocation.push({
      id: 'peg_m1_sep',
      label: `M1 separate · Home ${homeTl.normal.m1Band} (${m1BandLabel(homeTl.normal.m1Band)}) · Away ${awayTl.normal.m1Band ? `${awayTl.normal.m1Band} (${m1BandLabel(awayTl.normal.m1Band)})` : '—'}`,
      ok: homeTl.normal.m1Band === 'up' || awayTl.normal.m1Band === 'up',
      detail: `M2 Home ${homeTl.normal.m2Tier ?? '—'} · Away ${awayTl.normal.m2Tier ?? '—'}`,
    });
  }

  if (homeTl.da.da) {
    pegAllocation.push({
      id: 'peg_h_da_sign',
      label: `Home DA sign · ${homeTl.da.da.sign} · ${homeTl.da.da.dominant}`,
      ok: homeTl.da.da.sign !== '0',
      detail: homeTl.da.position
        ? `${homeTl.da.position} · |Δ| ${Math.round(homeTl.da.da.magnitude)}`
        : `|Δ| ${Math.round(homeTl.da.da.magnitude)}`,
    });
  }
  if (awayTl.da.da) {
    pegAllocation.push({
      id: 'peg_a_da_sign',
      label: `Away DA sign · ${awayTl.da.da.sign} · ${awayTl.da.da.dominant}`,
      ok: awayTl.da.da.sign !== '0',
      detail: awayTl.da.position
        ? `${awayTl.da.position} · |Δ| ${Math.round(awayTl.da.da.magnitude)}`
        : `|Δ| ${Math.round(awayTl.da.da.magnitude)}`,
    });
  }

  if (worldBundles?.length) {
    const slices = worldBundles
      .filter((b) => b.stats)
      .map((b) => sliceLeagueStat(b.stats, b.competition, statKey));
    // Ensure current league is in the pot
    if (!slices.some((s) => s.competition === competition)) {
      slices.unshift(sliceLeagueStat(stats, competition, statKey));
    }
    homeTll = teamAllocationWorld(slices, competition, home.team, home.teamId, statKey, statLabel);
    awayTll = teamAllocationWorld(slices, competition, away.team, away.teamId, statKey, statLabel);
    pegAllocation.push(
      allocationFlag('peg_h_tll_n', 'Home', homeTll.normal),
      allocationFlag('peg_h_tll_da', 'Home', homeTll.da),
      allocationFlag('peg_a_tll_n', 'Away', awayTll.normal),
      allocationFlag('peg_a_tll_da', 'Away', awayTll.da),
    );
    for (const [side, pack] of [['Home', homeTll], ['Away', awayTll]] as const) {
      if (pack.normal.position && pack.normal.value != null) {
        const rank = Number(pack.normal.position.split('/')[0]);
        const total = Number(pack.normal.position.split('/')[1]);
        const call = callRelationFromRank(rank, total);
        pegAllocation.push({
          id: `peg_${side === 'Home' ? 'h' : 'a'}_tll_call`,
          label: `${side} T/LL call · ${call}`,
          ok: call === 'strong call',
          detail: `${pack.normal.position} · Top 200 strong / Bottom 200 weak`,
        });
      }
    }
  }

  return {
    pegAllocation,
    pegReads: { homeTl, awayTl, homeTll, awayTll },
  };
}

function buildLeft(
  stats: TeamStatsExport,
  home: SideSnapshot,
  away: SideSnapshot,
  competition: string,
  worldBundles?: { competition: string; stats: TeamStatsExport }[] | null,
): LeftToolsBoard {
  const coreKeys: { key: string; label: string; raw?: boolean }[] = [
    { key: 'ppg', label: 'PPG', raw: true },
    { key: 'sc_avg', label: 'Sc/m', raw: true },
    { key: 'conc_avg', label: 'Conc/m', raw: true },
    { key: 'sc_pct', label: 'Sc%' },
    { key: 'conc_pct', label: 'Conc%' },
    { key: 'btts_yes', label: 'BTTS%' },
    { key: 'avg_goals', label: 'AVG', raw: true },
    { key: 'fts_pct', label: 'FTS' },
    { key: 'cs_pct', label: 'CS' },
  ];

  const homeStats = coreKeys.map((k) => {
    if (k.key === 'ppg') {
      const row = findRow(stats.tables['ppg_ft_overall'], home.team, home.teamId);
      return { key: k.key, label: k.label, value: cellNum(row, 'ppg'), leagueAvg: null, side: null, raw: true };
    }
    return readStat(stats, 'ordinary_ft_overall', 'league_avg_ft_overall', home.team, home.teamId, k.key, k.label, k.raw);
  });
  const awayStats = coreKeys.map((k) => {
    if (k.key === 'ppg') {
      const row = findRow(stats.tables['ppg_ft_overall'], away.team, away.teamId);
      return { key: k.key, label: k.label, value: cellNum(row, 'ppg'), leagueAvg: null, side: null, raw: true };
    }
    return readStat(stats, 'ordinary_ft_overall', 'league_avg_ft_overall', away.team, away.teamId, k.key, k.label, k.raw);
  });

  const scoringKeys: StatRead[] = [
    { key: 'sc_star_1h', label: 'Sc*', value: home.sc1hShare, leagueAvg: null, side: null },
    { key: 'sc_pct', label: 'Sc%', value: home.scPct, leagueAvg: null, side: null },
    { key: 'sc_avg', label: 'Sc/m', value: home.scAvg, leagueAvg: null, side: null, raw: true },
    { key: 'sc_f', label: 'Sc/F', value: home.scoredFirst, leagueAvg: null, side: null },
  ];
  const scoringAway: StatRead[] = [
    { key: 'sc_star_1h', label: 'Sc*', value: away.sc1hShare, leagueAvg: null, side: null },
    { key: 'sc_pct', label: 'Sc%', value: away.scPct, leagueAvg: null, side: null },
    { key: 'sc_avg', label: 'Sc/m', value: away.scAvg, leagueAvg: null, side: null, raw: true },
    { key: 'sc_f', label: 'Sc/F', value: away.scoredFirst, leagueAvg: null, side: null },
  ];
  const concedingHome: StatRead[] = [
    { key: 'conc_star_1h', label: 'Conc*', value: home.conc1hShare, leagueAvg: null, side: null },
    { key: 'conc_pct', label: 'Conc%', value: home.concPct, leagueAvg: null, side: null },
    { key: 'conc_avg', label: 'Conc/m', value: home.concAvg, leagueAvg: null, side: null, raw: true },
    { key: 'conc_f', label: 'Conc/F', value: home.csPct == null ? null : round1(100 - home.csPct), leagueAvg: null, side: null },
  ];
  const concedingAway: StatRead[] = [
    { key: 'conc_star_1h', label: 'Conc*', value: away.conc1hShare, leagueAvg: null, side: null },
    { key: 'conc_pct', label: 'Conc%', value: away.concPct, leagueAvg: null, side: null },
    { key: 'conc_avg', label: 'Conc/m', value: away.concAvg, leagueAvg: null, side: null, raw: true },
    { key: 'conc_f', label: 'Conc/F', value: away.csPct == null ? null : round1(100 - away.csPct), leagueAvg: null, side: null },
  ];

  const fillLeague = (list: StatRead[], team: string) => {
    for (const s of list) {
      if (s.key === 'sc_pct' || s.key === 'conc_pct' || s.key === 'sc_avg' || s.key === 'conc_avg') {
        const { avg, side } = leagueSideFor(stats, 'ordinary_ft_overall', 'league_avg_ft_overall', s.key, team);
        s.leagueAvg = avg;
        s.side = side;
      }
    }
  };
  fillLeague(scoringKeys, home.team);
  fillLeague(scoringAway, away.team);
  fillLeague(concedingHome, home.team);
  fillLeague(concedingAway, away.team);

  const daHomeAway = [
    ...daFlagsFrom(buildHomeAwayDominance(stats, home.team), 'Home', 'Away', 'ha_home'),
    ...daFlagsFrom(buildHomeAwayDominance(stats, away.team), 'Home', 'Away', 'ha_away'),
  ];
  const daHalves = [
    ...daFlagsFrom(buildHalfDominance(stats, home.team), '1H', '2H', 'hf_home'),
    ...daFlagsFrom(buildHalfDominance(stats, away.team), '1H', '2H', 'hf_away'),
  ];

  const oppHome = buildOppositeStats(stats, 'comp', 'home').find((r) => teamKey(r.team) === teamKey(home.team));
  const oppAway = buildOppositeStats(stats, 'comp', 'away').find((r) => teamKey(r.team) === teamKey(away.team));
  const opposites = [...oppositeFlags(oppHome, 'Home'), ...oppositeFlags(oppAway, 'Away')];

  const daColours: ToolFlag[] = [
    {
      id: 'da_col_home',
      label: `Home · character colour · ${home.character?.colour ?? 'n/a'}`,
      ok: home.character?.colour === 'green' || home.character?.colour === 'middle',
      detail: home.character ? `#${home.character.n} · ${home.character.name}` : 'no character',
    },
    {
      id: 'da_col_away',
      label: `Away · character colour · ${away.character?.colour ?? 'n/a'}`,
      ok: away.character?.colour === 'green' || away.character?.colour === 'middle',
      detail: away.character ? `#${away.character.n} · ${away.character.name}` : 'no character',
    },
    {
      id: 'da_col_mix',
      label: 'Colours · mixing lean (not both red)',
      ok: !(home.character?.colour === 'red' && away.character?.colour === 'red'),
      detail: `${home.character?.colour ?? '—'} × ${away.character?.colour ?? '—'}`,
    },
  ];

  const peg = buildPegBoard(stats, competition || 'League', home, away, worldBundles);

  return {
    method: 'method1',
    homeStats,
    awayStats,
    scoringHome: scoringKeys,
    scoringAway,
    concedingHome,
    concedingAway,
    daHomeAway,
    daHalves,
    daColours,
    opposites,
    pegAllocation: peg.pegAllocation,
    practical: PEG_PRACTICAL_EXAMPLES,
    pegReads: peg.pegReads,
  };
}

function buildRight(
  home: SideSnapshot,
  away: SideSnapshot,
  approach: GoalsApproach,
  letter: StrategyLetter | null,
): RightStrategyBoard {
  const goalsUp = approach === 'up';

  const enhanced: ToolFlag[] = [
    {
      id: 'enh_home_btts',
      label: 'Home overall BTTS ≥ 55%',
      ok: (home.overallBtts ?? 0) >= 55,
      detail: fmtPct(home.overallBtts),
    },
    {
      id: 'enh_away_btts',
      label: 'Away overall BTTS ≥ 55%',
      ok: (away.overallBtts ?? 0) >= 55,
      detail: fmtPct(away.overallBtts),
    },
    {
      id: 'enh_venue',
      label: 'Both venue BTTS ≥ 55%',
      ok: (home.venueBtts ?? 0) >= 55 && (away.venueBtts ?? 0) >= 55,
      detail: `H ${fmtPct(home.venueBtts)} · A ${fmtPct(away.venueBtts)}`,
    },
  ];

  const homeGreen = home.character?.colour === 'green';
  const awayGreen = away.character?.colour === 'green';
  const homeRed = home.character?.colour === 'red';
  const awayRed = away.character?.colour === 'red';

  const concoction: ToolFlag[] = [
    {
      id: 'conc_direction',
      label: goalsUp ? 'Concoction · goals ↑ direction' : 'Concoction · goals ↓ direction',
      ok: goalsUp ? (homeGreen || awayGreen || letter === 'A' || letter === 'B') : (homeRed || awayRed || letter === 'F' || letter === 'E'),
      detail: letter ? `strategy letter ${letter}` : 'no letter yet',
    },
    {
      id: 'conc_no_direction',
      label: 'Concoction · no direction (middle balance)',
      ok: home.character?.colour === 'middle' || away.character?.colour === 'middle',
      detail: `${home.character?.colour ?? '—'} × ${away.character?.colour ?? '—'}`,
    },
  ];

  const trigger: ToolFlag[] = [
    {
      id: 'trig_home',
      label: 'Home trigger (Sc/m & Conc/m ≥ 1)',
      ok: (home.scAvg ?? 0) >= 1 && (home.concAvg ?? 0) >= 1,
      detail: `Sc ${fmtAvg(home.scAvg)} · Conc ${fmtAvg(home.concAvg)}`,
    },
    {
      id: 'trig_away',
      label: 'Away trigger (Sc/m & Conc/m ≥ 1)',
      ok: (away.scAvg ?? 0) >= 1 && (away.concAvg ?? 0) >= 1,
      detail: `Sc ${fmtAvg(away.scAvg)} · Conc ${fmtAvg(away.concAvg)}`,
    },
  ];

  const allowing: ToolFlag[] = [
    {
      id: 'allow_home',
      label: 'Home allowing (Conc↑ or Conc% high)',
      ok: (home.concAvg ?? 0) >= 1.2 || (home.concPct ?? 0) >= 60,
      detail: `Conc/m ${fmtAvg(home.concAvg)} · Conc% ${fmtPct(home.concPct)}`,
    },
    {
      id: 'allow_away',
      label: 'Away allowing (Conc↑ or Conc% high)',
      ok: (away.concAvg ?? 0) >= 1.2 || (away.concPct ?? 0) >= 60,
      detail: `Conc/m ${fmtAvg(away.concAvg)} · Conc% ${fmtPct(away.concPct)}`,
    },
  ];

  // Hunger — "due" to score: strong Sc profile but last game blank / last-5 Sc dip.
  const hunger: ToolFlag[] = [
    {
      id: 'hunger_home',
      label: 'Home hunger (Sc↑ / Sc% high · last blank or dip)',
      ok: ((home.scLevel === 'up') || (home.scPct ?? 0) >= 70) && (home.lastGameScored === false || ((home.last5ScPct ?? 100) < (home.scPct ?? 0) - 10)),
      detail: `Sc ${home.scLevel ?? '—'} · last scored ${home.lastGameScored == null ? '—' : home.lastGameScored ? 'yes' : 'no'} · L5 Sc% ${fmtPct(home.last5ScPct)}`,
    },
    {
      id: 'hunger_away',
      label: 'Away hunger (Sc↑ / Sc% high · last blank or dip)',
      ok: ((away.scLevel === 'up') || (away.scPct ?? 0) >= 70) && (away.lastGameScored === false || ((away.last5ScPct ?? 100) < (away.scPct ?? 0) - 10)),
      detail: `Sc ${away.scLevel ?? '—'} · last scored ${away.lastGameScored == null ? '—' : away.lastGameScored ? 'yes' : 'no'} · L5 Sc% ${fmtPct(away.last5ScPct)}`,
    },
  ];

  const scarcity: ToolFlag[] = [
    {
      id: 'scarce_home',
      label: 'Home scarcity (Sc↓ / low AVG)',
      ok: home.scLevel === 'down' || (home.avgGoals != null && home.avgGoals < 2.0),
      detail: `Sc ${home.scLevel ?? '—'} · AVG ${fmtAvg(home.avgGoals)}`,
    },
    {
      id: 'scarce_away',
      label: 'Away scarcity (Sc↓ / low AVG)',
      ok: away.scLevel === 'down' || (away.avgGoals != null && away.avgGoals < 2.0),
      detail: `Sc ${away.scLevel ?? '—'} · AVG ${fmtAvg(away.avgGoals)}`,
    },
  ];

  const limUp = (s: SideSnapshot) => (s.scAvg ?? 0) >= 1.5 || (s.concAvg ?? 0) >= 1.5;
  const limDown = (s: SideSnapshot) =>
    (s.scAvg != null && s.scAvg < 1.0 && (s.ftsPct ?? 0) >= BTTS_PROB_FLOOR) || (s.csPct ?? 0) >= BTTS_PROB_FLOOR;

  const limiting: ToolFlag[] = [
    {
      id: 'lim_up',
      label: 'Limiting stats ↑ (Sc↑ / Conc↑ support)',
      ok: limUp(home) || limUp(away),
      detail: `H Sc ${fmtAvg(home.scAvg)} Conc ${fmtAvg(home.concAvg)} · A Sc ${fmtAvg(away.scAvg)} Conc ${fmtAvg(away.concAvg)}`,
    },
    {
      id: 'lim_down',
      label: 'Limiting stats ↓ present (suppressor)',
      ok: limDown(home) || limDown(away),
      detail: goalsUp
        ? (limDown(home) || limDown(away) ? 'suppressor — hurts goals ↑' : 'clear of suppressor')
        : (limDown(home) || limDown(away) ? 'supports goals ↓' : 'no suppressor'),
    },
  ];

  // Colour verification — character colours as the verification signal when standings absent.
  const colourVerification: ToolFlag[] = [
    {
      id: 'col_home',
      label: `Home character colour · ${home.character?.colour ?? 'n/a'}`,
      ok: home.character != null,
      detail: home.character ? `#${home.character.n} ${home.character.name}` : 'no character',
    },
    {
      id: 'col_away',
      label: `Away character colour · ${away.character?.colour ?? 'n/a'}`,
      ok: away.character != null,
      detail: away.character ? `#${away.character.n} ${away.character.name}` : 'no character',
    },
    {
      id: 'col_pair',
      label: goalsUp ? 'Colour pair favours abundance' : 'Colour pair favours scarcity',
      ok: goalsUp
        ? letter === 'A' || letter === 'B' || letter === 'C'
        : letter === 'E' || letter === 'F',
      detail: letter ? `letter ${letter}` : 'no letter',
    },
  ];

  return { enhanced, concoction, trigger, allowing, hunger, scarcity, limiting, colourVerification };
}

/**
 * Scoring · 4 points — Sc/m · Sc% · Sc/F · Sc 1H↔2H compare.
 * Each cleared item = 1 point on the register (e.g. 2/4 → 2 points).
 */
export function buildScoringPoints(home: SideSnapshot, away: SideSnapshot, approach: GoalsApproach): ScoringPoints {
  const goalsUp = approach === 'up';
  // Abundance path wants both sides scoring; suppression flips the Sc/m / Sc% bars.
  const scMOk = goalsUp
    ? (home.scAvg ?? 0) >= 1 && (away.scAvg ?? 0) >= 1
    : (home.scAvg ?? 99) < 1 || (away.scAvg ?? 99) < 1;
  const scPctOk = goalsUp
    ? (home.scPct ?? 0) >= 60 && (away.scPct ?? 0) >= 60
    : (home.scPct ?? 100) < 40 || (away.scPct ?? 100) < 40;
  const scFOk = goalsUp
    ? (home.scoredFirst ?? 0) >= 40 && (away.scoredFirst ?? 0) >= 40
    : (home.scoredFirst ?? 100) < 40 || (away.scoredFirst ?? 100) < 40;

  const halfCompare = (s: SideSnapshot): boolean => {
    if (s.sc1hShare == null || s.sc2hShare == null) return false;
    // Comparing 1H vs 2H scoring share — both halves readable and a lean exists
    // (or both contribute ≥ 35% so scoring is not one-half only).
    const gap = Math.abs(s.sc1hShare - s.sc2hShare);
    return gap >= 15 || (s.sc1hShare >= 35 && s.sc2hShare >= 35);
  };
  const scHalfOk = halfCompare(home) || halfCompare(away);

  const items: ScoringPointHit[] = [
    {
      id: 'sc_m',
      label: 'Scoring per match · Sc/m',
      ok: scMOk,
      detail: `H ${fmtAvg(home.scAvg)} · A ${fmtAvg(away.scAvg)}${goalsUp ? ' · need both ≥ 1' : ' · unders lean'}`,
    },
    {
      id: 'sc_pct',
      label: 'Scoring percent · Sc%',
      ok: scPctOk,
      detail: `H ${fmtPct(home.scPct)} · A ${fmtPct(away.scPct)}${goalsUp ? ' · need both ≥ 60%' : ' · unders lean'}`,
    },
    {
      id: 'sc_f',
      label: 'Scored first · Sc/F',
      ok: scFOk,
      detail: `H ${fmtPct(home.scoredFirst)} · A ${fmtPct(away.scoredFirst)}`,
    },
    {
      id: 'sc_half',
      label: 'Scoring · 1st H ↔ 2nd H compare',
      ok: scHalfOk,
      detail: `H 1H ${fmtPct(home.sc1hShare)} / 2H ${fmtPct(home.sc2hShare)} · A 1H ${fmtPct(away.sc1hShare)} / 2H ${fmtPct(away.sc2hShare)}`,
    },
  ];
  const hits = items.filter((i) => i.ok).length;
  return { hits, possible: 4, points: hits, items };
}

function emptyScoring(): ScoringPoints {
  return {
    hits: 0,
    possible: 4,
    points: 0,
    items: [
      { id: 'sc_m', label: 'Scoring per match · Sc/m', ok: false, detail: 'gated' },
      { id: 'sc_pct', label: 'Scoring percent · Sc%', ok: false, detail: 'gated' },
      { id: 'sc_f', label: 'Scored first · Sc/F', ok: false, detail: 'gated' },
      { id: 'sc_half', label: 'Scoring · 1st H ↔ 2nd H compare', ok: false, detail: 'gated' },
    ],
  };
}

function buildRegister(
  right: RightStrategyBoard,
  approach: GoalsApproach,
  scoring: ScoringPoints,
): RegisterScore {
  const bags = [
    right.enhanced, right.concoction, right.trigger, right.allowing,
    right.hunger, right.colourVerification,
  ];
  // For goals ↑, scarcity/limiting-down count against; for ↓ they count for.
  let hits = 0;
  let possible = 0;
  for (const bag of bags) {
    const c = countOk(bag);
    hits += c.hits;
    possible += c.possible;
  }
  const lim = right.limiting;
  const limUp = lim.find((f) => f.id === 'lim_up');
  const limDown = lim.find((f) => f.id === 'lim_down');
  possible += 2;
  if (limUp?.ok) hits += 1;
  if (approach === 'up') {
    if (limDown && !limDown.ok) hits += 1; // absence of suppressor is good for ↑
  } else if (limDown?.ok) hits += 1;

  const scarce = countOk(right.scarcity);
  possible += scarce.possible;
  if (approach === 'down') hits += scarce.hits;
  else hits += scarce.possible - scarce.hits; // scarcity absence helps ↑

  // Scoring 4-point block — each cleared stat = 1 register point.
  hits += scoring.points;
  possible += scoring.possible;

  return {
    approach,
    label: approach === 'up' ? 'Register · goals ↑' : 'Register · goals ↓',
    note: approach === 'up'
      ? `BTTS / goals abundance — Scoring ${scoring.points}/4 + right-strategy hits.`
      : `Unders / suppression — Scoring ${scoring.points}/4 + scarcity / limiting ↓.`,
    hits,
    possible,
    scoring,
  };
}

/**
 * Full-time Rule 1 — 14 slots.
 * Character mixing is the second pair (3–4), not last.
 */
function buildRule1(home: SideSnapshot, away: SideSnapshot, letter: StrategyLetter | null): Rule1Slot[] {
  const venueOk = (s: SideSnapshot, v: number | null) => (v ?? 0) >= BTTS_PROB_FLOOR;
  const slots: Rule1Slot[] = [
    { id: 'ft_home', n: 1, label: 'Home · FT league/team', side: 'home', ok: venueOk(home, home.venueBtts), valueText: fmtPct(home.venueBtts), detail: `home BTTS ${fmtPct(home.venueBtts)} · overall ${fmtPct(home.overallBtts)}` },
    { id: 'ft_away', n: 2, label: 'Away · FT league/team', side: 'away', ok: venueOk(away, away.venueBtts), valueText: fmtPct(away.venueBtts), detail: `away BTTS ${fmtPct(away.venueBtts)} · overall ${fmtPct(away.overallBtts)}` },
    { id: 'char_mix_home', n: 3, label: 'Home · character mixing', side: 'home', ok: home.character != null && (home.character.colour === 'green' || home.character.colour === 'middle'), valueText: home.character ? `#${home.character.n}` : '—', detail: home.character ? `${home.character.name} · ${home.character.colour}` : 'no character' },
    { id: 'char_mix_away', n: 4, label: 'Away · character mixing', side: 'away', ok: away.character != null && (letter === 'A' || letter === 'B' || letter === 'C' || (away.character.colour === 'green' || away.character.colour === 'middle')), valueText: letter ? `Letter ${letter}` : (away.character ? `#${away.character.n}` : '—'), detail: home.character && away.character ? `${home.character.name} × ${away.character.name}` : 'mix pending' },
    { id: 'h1_home', n: 5, label: 'Home · 1st half', side: 'home', ok: (home.htBtts ?? 0) >= 40, valueText: fmtPct(home.htBtts), detail: `1H BTTS ${fmtPct(home.htBtts)} · Sc* ${fmtPct(home.sc1hShare)}` },
    { id: 'h1_away', n: 6, label: 'Away · 1st half', side: 'away', ok: (away.htBtts ?? 0) >= 40, valueText: fmtPct(away.htBtts), detail: `1H BTTS ${fmtPct(away.htBtts)} · Sc* ${fmtPct(away.sc1hShare)}` },
    { id: 'h2_home', n: 7, label: 'Home · 2nd half', side: 'home', ok: (home.h2Btts ?? 0) >= 40, valueText: fmtPct(home.h2Btts), detail: `2H BTTS ${fmtPct(home.h2Btts)} · Sc* ${fmtPct(home.sc2hShare)}` },
    { id: 'h2_away', n: 8, label: 'Away · 2nd half', side: 'away', ok: (away.h2Btts ?? 0) >= 40, valueText: fmtPct(away.h2Btts), detail: `2H BTTS ${fmtPct(away.h2Btts)} · Sc* ${fmtPct(away.sc2hShare)}` },
    { id: 'last5_home', n: 9, label: 'Home · last 5 / recent', side: 'home', ok: (home.last5Btts ?? 0) >= 60, valueText: fmtPct(home.last5Btts), detail: `L5 BTTS ${fmtPct(home.last5Btts)} · L5 Sc% ${fmtPct(home.last5ScPct)}` },
    { id: 'last5_away', n: 10, label: 'Away · last 5 / recent', side: 'away', ok: (away.last5Btts ?? 0) >= 60, valueText: fmtPct(away.last5Btts), detail: `L5 BTTS ${fmtPct(away.last5Btts)} · L5 Sc% ${fmtPct(away.last5ScPct)}` },
    { id: 'last_game_home', n: 11, label: 'Home · last game', side: 'home', ok: home.lastGameBtts === true || home.lastGameScored === true, valueText: home.lastGameBtts == null ? '—' : home.lastGameBtts ? 'BTTS' : home.lastGameScored ? 'Scored' : 'Blank', detail: `BTTS ${home.lastGameBtts == null ? '—' : home.lastGameBtts ? 'yes' : 'no'} · scored ${home.lastGameScored == null ? '—' : home.lastGameScored ? 'yes' : 'no'}` },
    { id: 'last_game_away', n: 12, label: 'Away · last game', side: 'away', ok: away.lastGameBtts === true || away.lastGameScored === true, valueText: away.lastGameBtts == null ? '—' : away.lastGameBtts ? 'BTTS' : away.lastGameScored ? 'Scored' : 'Blank', detail: `BTTS ${away.lastGameBtts == null ? '—' : away.lastGameBtts ? 'yes' : 'no'} · scored ${away.lastGameScored == null ? '—' : away.lastGameScored ? 'yes' : 'no'}` },
    { id: 'half_rel_home', n: 13, label: 'Home · 1H/2H relation · 4 Separators', side: 'home', ok: (home.htBtts != null && home.h2Btts != null && Math.max(home.htBtts, home.h2Btts) >= 40), valueText: `1H ${fmtPct(home.htBtts)} / 2H ${fmtPct(home.h2Btts)}`, detail: 'half relation vs BTTS objective' },
    { id: 'half_rel_away', n: 14, label: 'Away · 1H/2H relation · 4 Separators', side: 'away', ok: (away.htBtts != null && away.h2Btts != null && Math.max(away.htBtts, away.h2Btts) >= 40), valueText: `1H ${fmtPct(away.htBtts)} / 2H ${fmtPct(away.h2Btts)}`, detail: 'half relation vs BTTS objective' },
  ];
  return slots;
}

/* ----------------------------------------------------------------- peg scorers */

function scoreLeagueProb(home: SideSnapshot, away: SideSnapshot, weight: number): GroupScore {
  const hits: ComponentHit[] = [
    { id: 'home_venue_btts', label: 'Home · home BTTS ≥ 65%', share: 0.5, ok: (home.venueBtts ?? 0) >= BTTS_PROB_FLOOR, detail: `home BTTS ${fmtPct(home.venueBtts)}` },
    { id: 'away_venue_btts', label: 'Away · away BTTS ≥ 65%', share: 0.5, ok: (away.venueBtts ?? 0) >= BTTS_PROB_FLOOR, detail: `away BTTS ${fmtPct(away.venueBtts)}` },
  ];
  return { groupId: 'league_prob', weight, earned: earnFromHits(weight, hits), hits };
}

function scoreCharacters(home: SideSnapshot, away: SideSnapshot, weight: number): GroupScore {
  const hc = home.character;
  const ac = away.character;
  if (!hc || !ac) {
    return {
      groupId: 'characters', weight, earned: 0,
      hits: [{ id: 'chars_missing', label: 'Both characters readable', share: 1, ok: false, detail: !hc && !ac ? 'both missing' : !hc ? 'home missing' : 'away missing' }],
    };
  }
  const mix = bttsMix(hc.n, ac.n);
  const letter = strategyFor(hc.colour, ac.colour);
  const mixShare = mix == null ? 0 : mix.band === 'safe' ? 0.5 : mix.band === 'mid' ? 0.25 : 0.1;
  const letterShare = letter === 'A' ? 0.5 : letter === 'B' ? 0.35 : letter === 'C' || letter === 'D' ? 0.2 : 0.05;
  const hits: ComponentHit[] = [
    {
      id: 'btts_mix',
      label: mix ? `BTTS mix ${mix.grade}/${mix.total} · ${mix.band}` : 'BTTS mix',
      share: mixShare || 0.5,
      ok: mixShare > 0,
      detail: mix ? `${hc.name} × ${ac.name}${mix.note ? ` — ${mix.note}` : ''}` : `${hc.name} × ${ac.name}`,
    },
    {
      id: 'strategy_letter',
      label: `Strategy letter ${letter}`,
      share: letterShare,
      ok: letterShare > 0,
      detail: `${hc.colour} + ${ac.colour}`,
    },
  ];
  return { groupId: 'characters', weight, earned: earnFromHits(weight, hits), hits };
}

function scoreLimiting(home: SideSnapshot, away: SideSnapshot, weight: number): GroupScore {
  const scUp = (s: SideSnapshot) => (s.scAvg ?? 0) >= 1.5;
  const concUp = (s: SideSnapshot) => (s.concAvg ?? 0) >= 1.5;
  const limited = (s: SideSnapshot) =>
    (s.scAvg != null && s.scAvg < 1.0 && (s.ftsPct ?? 0) >= BTTS_PROB_FLOOR) || (s.csPct ?? 0) >= BTTS_PROB_FLOOR;
  const hits: ComponentHit[] = [
    { id: 'sc_up', label: 'Sc↑ support', share: 0.35, ok: scUp(home) || scUp(away), detail: `H ${fmtAvg(home.scAvg)} · A ${fmtAvg(away.scAvg)}` },
    { id: 'conc_up', label: 'Conc↑ support', share: 0.35, ok: concUp(home) || concUp(away), detail: `H ${fmtAvg(home.concAvg)} · A ${fmtAvg(away.concAvg)}` },
    { id: 'not_lim_down', label: 'Not limited down', share: 0.3, ok: !(limited(home) || limited(away)), detail: limited(home) || limited(away) ? 'suppressor present' : 'clear' },
  ];
  return { groupId: 'limiting', weight, earned: earnFromHits(weight, hits), hits };
}

function scoreDaPower(left: LeftToolsBoard, home: SideSnapshot, away: SideSnapshot, weight: number): GroupScore {
  const ha = left.daHomeAway.filter((f) => f.ok).length;
  const hf = left.daHalves.filter((f) => f.ok).length;
  const op = left.opposites.filter((f) => f.ok).length;
  // Light path (no left board): use venue BTTS gap + trigger as a cheap DA proxy.
  if (!left.daHomeAway.length && !left.daHalves.length && !left.opposites.length) {
    const venueGap = home.venueBtts != null && away.venueBtts != null
      ? Math.abs(home.venueBtts - away.venueBtts) : null;
    const triggerOk = (home.scAvg ?? 0) >= 1 && (home.concAvg ?? 0) >= 1
      && (away.scAvg ?? 0) >= 1 && (away.concAvg ?? 0) >= 1;
    const hits: ComponentHit[] = [
      { id: 'da_venue_gap', label: 'Venue BTTS gap (light DA)', share: 0.5, ok: (venueGap ?? 0) >= 15, detail: venueGap == null ? 'n/a' : `Δ${Math.round(venueGap)}%` },
      { id: 'da_trigger', label: 'Both sides trigger', share: 0.5, ok: triggerOk, detail: 'Sc/m & Conc/m ≥ 1 both sides' },
    ];
    return { groupId: 'da_power', weight, earned: earnFromHits(weight, hits), hits };
  }
  const hits: ComponentHit[] = [
    { id: 'da_ha', label: 'Home/Away DA lean', share: 0.4, ok: ha > 0, detail: `${ha} flag(s)` },
    { id: 'da_hf', label: '1H/2H DA lean', share: 0.3, ok: hf > 0, detail: `${hf} flag(s)` },
    { id: 'da_opp', label: 'Opposite DA / trigger', share: 0.3, ok: op > 0, detail: `${op} flag(s)` },
  ];
  return { groupId: 'da_power', weight, earned: earnFromHits(weight, hits), hits };
}

function scoreEnhancer(right: RightStrategyBoard, weight: number): GroupScore {
  const e = countOk(right.enhanced);
  const t = countOk(right.trigger);
  const a = countOk(right.allowing);
  const c = countOk(right.concoction);
  const hits: ComponentHit[] = [
    { id: 'enh', label: 'Strategy enhanced', share: 0.35, ok: e.hits > 0, detail: `${e.hits}/${e.possible}` },
    { id: 'trig', label: 'Trigger', share: 0.25, ok: t.hits > 0, detail: `${t.hits}/${t.possible}` },
    { id: 'allow', label: 'Allowing', share: 0.2, ok: a.hits > 0, detail: `${a.hits}/${a.possible}` },
    { id: 'concoc', label: 'Concoction', share: 0.2, ok: c.hits > 0, detail: `${c.hits}/${c.possible}` },
  ];
  return { groupId: 'enhancer', weight, earned: earnFromHits(weight, hits), hits };
}

function scoreLast5(home: SideSnapshot, away: SideSnapshot, right: RightStrategyBoard, weight: number): GroupScore {
  const hunger = countOk(right.hunger);
  const hits: ComponentHit[] = [
    { id: 'l5_h', label: 'Home last-5 BTTS ≥ 60%', share: 0.3, ok: (home.last5Btts ?? 0) >= 60, detail: fmtPct(home.last5Btts) },
    { id: 'l5_a', label: 'Away last-5 BTTS ≥ 60%', share: 0.3, ok: (away.last5Btts ?? 0) >= 60, detail: fmtPct(away.last5Btts) },
    { id: 'lg', label: 'Last game support', share: 0.2, ok: home.lastGameBtts === true || away.lastGameBtts === true, detail: `H ${home.lastGameBtts == null ? '—' : home.lastGameBtts ? 'BTTS' : 'no'} · A ${away.lastGameBtts == null ? '—' : away.lastGameBtts ? 'BTTS' : 'no'}` },
    { id: 'hunger', label: 'Hunger', share: 0.2, ok: hunger.hits > 0, detail: `${hunger.hits}/${hunger.possible}` },
  ];
  return { groupId: 'last5', weight, earned: earnFromHits(weight, hits), hits };
}

function scoreHalfRelation(home: SideSnapshot, away: SideSnapshot, left: LeftToolsBoard, weight: number): GroupScore {
  const halfDa = left.daHalves.filter((f) => f.ok).length;
  const hits: ComponentHit[] = [
    { id: 'ht_h', label: 'Home 1H BTTS ≥ 40%', share: 0.3, ok: (home.htBtts ?? 0) >= 40, detail: fmtPct(home.htBtts) },
    { id: 'ht_a', label: 'Away 1H BTTS ≥ 40%', share: 0.3, ok: (away.htBtts ?? 0) >= 40, detail: fmtPct(away.htBtts) },
    { id: 'h2', label: 'Either 2H BTTS ≥ 40%', share: 0.2, ok: (home.h2Btts ?? 0) >= 40 || (away.h2Btts ?? 0) >= 40, detail: `H ${fmtPct(home.h2Btts)} · A ${fmtPct(away.h2Btts)}` },
    { id: 'sep', label: 'Half DA relation', share: 0.2, ok: halfDa > 0, detail: `${halfDa} half DA flag(s)` },
  ];
  return { groupId: 'half_relation', weight, earned: earnFromHits(weight, hits), hits };
}

/* ----------------------------------------------------------------- public API */

function emptyLeft(): LeftToolsBoard {
  return {
    method: 'method1',
    homeStats: [], awayStats: [],
    scoringHome: [], scoringAway: [],
    concedingHome: [], concedingAway: [],
    daHomeAway: [], daHalves: [], daColours: [], opposites: [],
    pegAllocation: [],
    practical: [],
    pegReads: null,
  };
}

function emptyRight(): RightStrategyBoard {
  return {
    enhanced: [], concoction: [], trigger: [], allowing: [],
    hunger: [], scarcity: [], limiting: [], colourVerification: [],
  };
}

export function measureFixture(input: MeasureFixtureInput): FixtureMeasurement {
  const market: MeasurementMarket = input.market ?? 'ft_btts';
  const preferred = MEASUREMENT_MARKETS.find((m) => m.value === market)?.preferred ?? 'BTTS Yes';
  const weights = input.weights ?? systemWeights();
  const approach: GoalsApproach = input.approach ?? 'up';

  const home = input.stats
    ? snapshotFromStats(input.stats, input.homeName, input.homeId, 'home', input.fixtures)
    : emptySide(input.homeName, input.homeId);
  const away = input.stats
    ? snapshotFromStats(input.stats, input.awayName, input.awayId, 'away', input.fixtures)
    : emptySide(input.awayName, input.awayId);

  const homeGate = eligibilityOf(home);
  const awayGate = eligibilityOf(away);
  const eligible = homeGate.ok && awayGate.ok && !!input.stats;

  const letter = home.character && away.character
    ? strategyFor(home.character.colour, away.character.colour)
    : null;
  const mix = home.character && away.character
    ? bttsMix(home.character.n, away.character.n)
    : null;

  const wantDetail = input.detail !== false;
  const left = input.stats && eligible && wantDetail
    ? buildLeft(input.stats, home, away, input.competition ?? 'League', input.worldBundles)
    : emptyLeft();
  const right = eligible ? buildRight(home, away, approach, letter) : emptyRight();
  const scoringPoints = eligible ? buildScoringPoints(home, away, approach) : emptyScoring();
  const register = eligible
    ? buildRegister(right, approach, scoringPoints)
    : {
        approach,
        label: approach === 'up' ? 'Register · goals ↑' : 'Register · goals ↓',
        note: 'gated out',
        hits: 0,
        possible: 0,
        scoring: emptyScoring(),
      };
  const rule1 = buildRule1(home, away, letter);

  const gateHit = (g: PegGroupId, w: number): GroupScore => ({
    groupId: g, weight: w, earned: 0,
    hits: [{
      id: 'gate_block', label: 'Eligibility gate', share: 1, ok: false,
      detail: !input.stats
        ? 'no league export'
        : [...homeGate.reasons.map((r) => `home ${r}`), ...awayGate.reasons.map((r) => `away ${r}`)].join('; ') || 'ineligible',
    }],
  });

  const groups: GroupScore[] = eligible
    ? [
        scoreLeagueProb(home, away, weights.league_prob),
        scoreCharacters(home, away, weights.characters),
        scoreLimiting(home, away, weights.limiting),
        scoreDaPower(left, home, away, weights.da_power),
        scoreEnhancer(right, weights.enhancer),
        scoreLast5(home, away, right, weights.last5),
        scoreHalfRelation(home, away, left, weights.half_relation),
      ]
    : PEG_GROUPS.map((g) => gateHit(g.id, weights[g.id] ?? 0));

  const total = round1(groups.reduce((s, g) => s + g.earned, 0));
  const max = maxPoints(weights);
  const strengthPct = max > 0 ? Math.round((total / max) * 100) : 0;

  const topMarkets = [preferred];
  if ((home.overallBtts ?? 0) >= 55 && (away.overallBtts ?? 0) >= 55) topMarkets.push('Over 2.5');
  if (mix?.band === 'safe') topMarkets.push('BTTS & Over 2.5');

  const characterMixNote = mix
    ? `BTTS mix ${mix.grade}/${mix.total} · ${mix.band}${mix.note ? ` — ${mix.note}` : ''}`
    : home.character && away.character
      ? `${home.character.name} × ${away.character.name}`
      : null;

  const verdict = buildVerdict({
    eligible,
    strengthPct,
    preferred,
    approach,
    home,
    away,
    groups,
    rule1,
    register,
    letter,
    mixNote: characterMixNote,
    homeGate,
    awayGate,
  });

  return {
    market,
    preferredMarket: preferred,
    approach,
    home,
    away,
    homeGate,
    awayGate,
    eligible,
    left,
    right,
    register,
    scoringPoints,
    rule1,
    groups,
    total,
    max,
    strengthPct,
    strategyLetter: letter,
    characterMixNote,
    topMarkets: [...new Set(topMarkets)].slice(0, 3),
    verdict,
  };
}

export type MeasureSort = 'probability' | 'kickoff' | 'fixture';

export type MeasureListItem<T = unknown> = {
  key: string;
  kickoffUnix: number;
  competition: string;
  homeName: string;
  awayName: string;
  measurement: FixtureMeasurement;
  source: T;
};

export function sortMeasurements<T>(
  rows: MeasureListItem<T>[],
  sort: MeasureSort,
): MeasureListItem<T>[] {
  const copy = [...rows];
  if (sort === 'probability') {
    copy.sort((a, b) =>
      b.measurement.total - a.measurement.total ||
      b.measurement.strengthPct - a.measurement.strengthPct ||
      a.kickoffUnix - b.kickoffUnix,
    );
  } else if (sort === 'kickoff') {
    copy.sort((a, b) => a.kickoffUnix - b.kickoffUnix || b.measurement.total - a.measurement.total);
  } else {
    copy.sort((a, b) => a.homeName.localeCompare(b.homeName) || a.awayName.localeCompare(b.awayName));
  }
  return copy;
}
