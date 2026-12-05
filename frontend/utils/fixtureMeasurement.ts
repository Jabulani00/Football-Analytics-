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
import {
  STRONG_COMBINED,
  type Grade,
  type RomanGrade,
  type SourceListId,
} from '@/utils/statsGrading';
import { teamResultsFromFixtures, type TeamResult } from '@/utils/teamResults';
import {
  PEG_PRACTICAL_EXAMPLES,
  buildSiphoCallLines,
  callRelationFromRank,
  m1BandLabel,
  sliceLeagueStat,
  teamAllocationInLeague,
  teamAllocationWorld,
  type PegPracticalExample,
  type SiphoCallLines,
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

/**
 * Stats-grading Roman figures I–VII on the Peg scoreboard.
 * These are the Strong combined payroll from Strategy Builder Stats Grading
 * (STRONG_COMBINED): e.g. Strong I = source 1 · letter A, Strong II = 1 · B (DA).
 */
export type PegRoman = RomanGrade;

/** Strong combined identity, e.g. "1·A" (source list · letter). */
export type PegStrongCombined = `${SourceListId}·${Grade}`;

export type PegGroupDef = {
  id: PegGroupId;
  rank: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  /** Strong combined Roman (Stats Grading payroll). */
  roman: PegRoman;
  /** Source list × letter — same as Strategy Builder combined, e.g. 1·A. */
  combined: PegStrongCombined;
  letter: Grade;
  sourceList: SourceListId;
  /** True when letter is Double Agent (B / E) — DA on the Strong ladder. */
  da: boolean;
  label: string;
  short: string;
  note: string;
};

function pegFromStrong(
  id: PegGroupId,
  rank: 1 | 2 | 3 | 4 | 5 | 6 | 7,
  short: string,
  label: string,
  note: string,
): PegGroupDef {
  const rule = STRONG_COMBINED[rank - 1];
  return {
    id,
    rank,
    roman: rule.roman,
    combined: `${rule.sourceList}·${rule.letter}`,
    letter: rule.letter,
    sourceList: rule.sourceList,
    da: rule.da,
    short,
    label,
    note,
  };
}

/**
 * Seven Peg graders = Stats Grading Strong I–VII payroll.
 * Points: Roman I = 7 … VII = 1 (system). Some rows are DA (II·B, IV·B), rest non-DA.
 */
export const PEG_GROUPS: PegGroupDef[] = [
  pegFromStrong('league_prob', 1, 'League · prob', 'League / probability core', 'Strong I · 1·A (non-DA). Home/Away BTTS% clear the 65% floor.'),
  pegFromStrong('characters', 2, 'Characters', 'Characters favour BTTS', 'Strong II · 1·B (DA). Sc × Conc characters + BTTS mix / strategy letter.'),
  pegFromStrong('limiting', 3, 'Limiting', 'Limiting stats', 'Strong III · 2·A (non-DA). Sc↑ / Conc↑ support; Sc↓ / FTS↑ / CS↑ suppress.'),
  pegFromStrong('da_power', 4, 'DA · tools', 'DA H/A · DA 1H/2H · DA Opposites · DA Colour', 'Strong IV · 2·B (DA). DA H/A · DA 1H/2H · DA Opposites · DA Colour lean.'),
  pegFromStrong('enhancer', 5, 'Enhancer', 'Strategy enhancer', 'Strong V · 1·C (non-DA). Overall BTTS, trigger, allowing, concoction.'),
  pegFromStrong('last5', 6, 'Last 5', 'Recent · last 5 / last game', 'Strong VI · 2·C (non-DA). Last-5 and last-game narrative support.'),
  pegFromStrong('half_relation', 7, '1H ↔ 2H', '1H / 2H relation', 'Strong VII · 3·A (non-DA). Half BTTS lean + half-dominance relation.'),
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

/** Factor call side — more goals vs less goals (FACTORS txt). */
export type FactorCallSide = 'more' | 'less';

/* ----------------------------------------------------------------- factor points (allocatable like Peg grades) */

/** Allocatable factor ids — LESS goals (8) + MORE / abundance (7 mix + 2 concoctions). */
export type FactorPointId =
  | 'lg_stronger'
  | 'lg_cs_opp'
  | 'lg_conc_down_sc_med'
  | 'lg_limiting'
  | 'lg_fts_sc_down'
  | 'lg_conc_vs_sc_down'
  | 'lg_char_favour'
  | 'lg_league_avg_down'
  | 'cm_conc_up'
  | 'cm_sc_up'
  | 'cm_power_force'
  | 'cm_char_favour'
  | 'cm_sc_vs_conc_up'
  | 'cm_enabling'
  | 'cm_avg_down_league'
  | 'mgc_sc_up_conc'
  | 'mgc_conc_conc';

export type FactorPointDef = {
  id: FactorPointId;
  callSide: FactorCallSide;
  rank: number;
  label: string;
  short: string;
};

/** LESS goals factors — system pts 8 … 1 (same idea as Strong I–VII payroll). */
export const LESS_FACTOR_POINTS: FactorPointDef[] = [
  { id: 'lg_stronger', callSide: 'less', rank: 1, short: 'Stronger opp', label: '1 · Stronger enough opponent' },
  { id: 'lg_cs_opp', callSide: 'less', rank: 2, short: 'CS opp', label: '2 · CS opponent' },
  { id: 'lg_conc_down_sc_med', callSide: 'less', rank: 3, short: 'Conc↓ / Sc(M)', label: '3 · Conc↓ / Sc (M) · few-goal wins' },
  { id: 'lg_limiting', callSide: 'less', rank: 4, short: 'Limiting', label: '4 · Limiting stats' },
  { id: 'lg_fts_sc_down', callSide: 'less', rank: 5, short: 'FTS / Sc↓', label: '5 · FTS / Sc↓' },
  { id: 'lg_conc_vs_sc_down', callSide: 'less', rank: 6, short: 'Conc↓ vs Sc↓', label: '6 · Conc↓ vs Sc↓ concoction' },
  { id: 'lg_char_favour', callSide: 'less', rank: 7, short: 'Char favour', label: '7 · Character vs character favour' },
  { id: 'lg_league_avg_down', callSide: 'less', rank: 8, short: 'League avg↓', label: '8 · League average down' },
];

/** MORE goals / abundance — character mix 7 + concoctions 2. */
export const MORE_FACTOR_POINTS: FactorPointDef[] = [
  { id: 'cm_conc_up', callSide: 'more', rank: 1, short: 'Conc↑', label: '1 · Conc↑ [least CS]' },
  { id: 'cm_sc_up', callSide: 'more', rank: 2, short: 'Sc↑', label: '2 · Sc↑ teams' },
  { id: 'cm_power_force', callSide: 'more', rank: 3, short: 'Power force', label: '3 · Power forces character' },
  { id: 'cm_char_favour', callSide: 'more', rank: 4, short: 'Char favour', label: '4 · Character vs Character favour' },
  { id: 'cm_sc_vs_conc_up', callSide: 'more', rank: 5, short: 'Sc↑ vs Conc↑', label: '5 · Sc↑ vs Conc↑' },
  { id: 'cm_enabling', callSide: 'more', rank: 6, short: 'Enabling', label: '6 · Enabling stats' },
  { id: 'cm_avg_down_league', callSide: 'more', rank: 7, short: 'Avg↓ league', label: '7 · Avg down vs league' },
  { id: 'mgc_sc_up_conc', callSide: 'more', rank: 8, short: 'Sc↑+Conc', label: 'Concoction · Sc↑ and Conc' },
  { id: 'mgc_conc_conc', callSide: 'more', rank: 9, short: 'Conc+Conc', label: 'Concoction · Conc and Conc' },
];

export const ALL_FACTOR_POINTS: FactorPointDef[] = [...LESS_FACTOR_POINTS, ...MORE_FACTOR_POINTS];

/** System factor weights — higher rank = more points (like Peg I=7 … VII=1). */
export const SYSTEM_FACTOR_WEIGHTS: Record<FactorPointId, number> = {
  lg_stronger: 8,
  lg_cs_opp: 7,
  lg_conc_down_sc_med: 6,
  lg_limiting: 5,
  lg_fts_sc_down: 4,
  lg_conc_vs_sc_down: 3,
  lg_char_favour: 2,
  lg_league_avg_down: 1,
  cm_conc_up: 7,
  cm_sc_up: 6,
  cm_power_force: 5,
  cm_char_favour: 4,
  cm_sc_vs_conc_up: 3,
  cm_enabling: 2,
  cm_avg_down_league: 1,
  mgc_sc_up_conc: 3,
  mgc_conc_conc: 2,
};

export type FactorWeights = Record<FactorPointId, number>;

export function systemFactorWeights(): FactorWeights {
  return { ...SYSTEM_FACTOR_WEIGHTS };
}

export function resolveFactorWeights(
  mode: PointMode,
  manual: FactorWeights | null | undefined,
): FactorWeights {
  if (mode === 'manual' && manual) {
    const out = systemFactorWeights();
    for (const f of ALL_FACTOR_POINTS) {
      out[f.id] = clampWeight(manual[f.id] ?? SYSTEM_FACTOR_WEIGHTS[f.id]);
    }
    return out;
  }
  return systemFactorWeights();
}

export function maxFactorPoints(weights: FactorWeights, side?: FactorCallSide): number {
  const defs = side == null
    ? ALL_FACTOR_POINTS
    : ALL_FACTOR_POINTS.filter((f) => f.callSide === side);
  return defs.reduce((s, f) => s + (weights[f.id] ?? 0), 0);
}

export type FactorPointHit = {
  id: FactorPointId;
  label: string;
  callSide: FactorCallSide;
  weight: number;
  ok: boolean;
  earned: number;
  detail: string;
};

export type FactorPointsScore = {
  items: FactorPointHit[];
  /** Factors present (ok) on this fixture — for the feature list. */
  present: FactorPointId[];
  lessEarned: number;
  lessMax: number;
  moreEarned: number;
  moreMax: number;
  earned: number;
  max: number;
};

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
  /** Team AVG vs league average (ordinary FT). */
  avgGoalsSide: LeagueStatSide | null;
  /** Team BTTS% vs league average. */
  bttsSide: LeagueStatSide | null;
  /** Team Sc% vs league average. */
  scPctSide: LeagueStatSide | null;
  over25: number | null;
  under25: number | null;
  over25Side: LeagueStatSide | null;
  under25Side: LeagueStatSide | null;
  /** 1H goals average (league/team enhance). */
  htAvgGoals: number | null;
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
  /**
   * DA as a Tool — PPG strength/weakness · suppression · CS · high vs low AVG · PD.
   * Lives on Left Tools (not Strategy).
   */
  daStrength: ToolFlag[];
  /**
   * Team strengths & team weaknesses — both sides evaluated
   * (PPG · Sc/Conc · CS/FTS · character · compare with PD).
   */
  teamStrengthWeakness: ToolFlag[];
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
  /** Sipho Non-DA + DA call lines to show next to the called stat. */
  pegCallLines: SiphoCallLines[];
};

export type FactorLedgerEntry = ToolFlag & {
  callSide: FactorCallSide;
  family: string;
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
  /**
   * FACTORS FOR LESS GOALS (8) — from FACTORS txt.
   * Formerly mislabeled abundance agent.
   */
  lessGoalsFactors: ToolFlag[];
  /** @deprecated alias of lessGoalsFactors — kept for older reads. */
  abundanceAgent: ToolFlag[];
  /**
   * Factors for abundance (more goals) · Character mix (7).
   */
  characterMixFactors: ToolFlag[];
  /** More-goals concoctions · Sc↑+Conc · Conc+Conc. */
  moreGoalsConcoctions: ToolFlag[];
  /** Concoctions · DA-type calculations · FT / 1H / 2H · Home vs Away · top tier 60–100%. */
  concoctionDa: ToolFlag[];
  /** Scarcity / unders path · league under 2.5 · low AVG · Peg high. */
  scarcityAgent: ToolFlag[];
  /** Clear objective · e.g. Over 2.5 / Under 2.5 · league 55%+ or top tier. */
  clearObjective: ToolFlag[];
  /** All tools that impact BTTS strategy (good or bad). */
  strategyImpact: ToolFlag[];
  /** T1 (home) · T2 (away) · concoction counting · 1 point each when found. */
  teamCounting: ToolFlag[];
  /** Sc/m · Sc% · Sc* · Sc/F as characters · Top / Middle tier. */
  scoringCharacters: ToolFlag[];
  /** Peg component importance formula (Roman I–VII weights). */
  pegImportance: ToolFlag[];
  /** Hidden things · big odds · value mismatches. */
  hiddenThings: ToolFlag[];
  /** Group strategy call · single calls (Home / Away). */
  groupSingleCalls: ToolFlag[];
  /** Sync bookies · balances vs stats lean. */
  syncBookies: ToolFlag[];
  /** Net worth · assets & liabilities of the fixture call. */
  netWorth: ToolFlag[];
  /** 1H/2H · 4 separation methods · difference · top tier · T/L · T/LL. */
  fourSeparations: ToolFlag[];
  /** All factors tagged more/less so the feature can identify call side. */
  factorLedger: FactorLedgerEntry[];
};

/** Grades (Strong I–VII) + more/less factors → one skeleton prediction. */
export type HolisticSkeleton = {
  lessGoalsHits: number;
  lessGoalsPossible: number;
  moreGoalsHits: number;
  moreGoalsPossible: number;
  /** Factor points earned (weighted) on the approach side. */
  factorEarned: number;
  factorMax: number;
  gradeEarned: number;
  gradeMax: number;
  /** Grades + approach-side factor points. */
  combinedTotal: number;
  combinedMax: number;
  /** Which factor family leads. */
  lean: FactorCallSide | 'level';
  leanMargin: number;
  /** 0–100 · grades + factor support for the active approach. */
  score: number;
  prediction: string;
  detail: string;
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
  /** Grades + more/less factors combined into one skeleton prediction. */
  holistic: HolisticSkeleton;
  /** Allocatable factor points · present factors on this fixture. */
  factorPoints: FactorPointsScore;
  /** grade total + approach-side factor points (for sort / headline). */
  combinedTotal: number;
  combinedMax: number;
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
  /** Allocatable less/more factor weights (system or manual). */
  factorWeights?: FactorWeights;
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
  /** Optional odds board (OddAlerts / fusion) for hidden · sync bookies. */
  odds?: unknown;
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

/** DA type tags — always label which DA family is shown. */
export type DaTypeTag = 'DA H/A' | 'DA 1H/2H' | 'DA Colour' | 'DA Opposites' | 'DA Peg' | 'DA Strength';

function daFlagsFrom(
  rows: DominanceRow[],
  labelA: string,
  labelB: string,
  prefix: string,
  daType: DaTypeTag,
): ToolFlag[] {
  const interesting = rows.filter((r) => r.side === 'a' || r.side === 'b').slice(0, 6);
  if (!interesting.length) {
    return [{
      id: `${prefix}_none`,
      label: `${daType} · none`,
      ok: false,
      detail: 'no Home/Away or half split on graded stats',
    }];
  }
  return interesting.map((r) => {
    const winner = r.side === 'a' ? labelA : labelB;
    const band = differenceDaBand(r.measure);
    const statName = r.statLabel || r.statKey || 'stat';
    return {
      id: `${prefix}_${r.statKey}`,
      label: `${daType} · ${statName} · ${winner}`,
      ok: band === 'da' || band === 'lean',
      detail: r.measure == null
        ? `${labelA} ${r.a ?? '—'} · ${labelB} ${r.b ?? '—'}`
        : `Δ${Math.round(r.measure)}${r.pctBased ? '%' : ''} · ${band} · ${labelA} ${r.a ?? '—'} / ${labelB} ${r.b ?? '—'}`,
    };
  });
}

function oppositeFlags(row: OppositeRow | undefined, who: string): ToolFlag[] {
  if (!row) {
    return [{ id: `opp_${who}`, label: `DA Opposites · ${who}`, ok: false, detail: 'no opposite row' }];
  }
  const flags: ToolFlag[] = [{
    id: `opp_trigger_${who}`,
    label: `DA Opposites · ${who} trigger (Sc/m & Conc/m ≥ 1)`,
    ok: row.trigger,
    detail: `Sc/m ${row.scAvg?.toFixed(2) ?? '—'} · Conc/m ${row.concAvg?.toFixed(2) ?? '—'}`,
  }];
  for (const p of row.pairs) {
    flags.push({
      id: `opp_${who}_${p.aLabel}`,
      label: `DA Opposites · ${who} ${p.aLabel}↔${p.bLabel}`,
      ok: p.isDA || p.allocation === 'borderline',
      detail: p.difference == null
        ? 'n/a'
        : `Δ${Math.round(p.difference)}% · ${p.allocation}${p.isDA ? ' · DA Opposites' : ''}`,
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
  const avgSide = leagueSideFor(stats, 'ordinary_ft_overall', 'league_avg_ft_overall', 'avg_goals', name);
  const bttsLeague = leagueSideFor(stats, 'ordinary_ft_overall', 'league_avg_ft_overall', 'btts_yes', name);
  const scPctLeague = leagueSideFor(stats, 'ordinary_ft_overall', 'league_avg_ft_overall', 'sc_pct', name);
  const over25Side = leagueSideFor(stats, 'ordinary_ft_overall', 'league_avg_ft_overall', 'over25', name);
  const under25Side = leagueSideFor(stats, 'ordinary_ft_overall', 'league_avg_ft_overall', 'under25', name);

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
    avgGoalsSide: avgSide.side,
    bttsSide: bttsLeague.side,
    scPctSide: scPctLeague.side,
    over25: cellNum(overall, 'over25'),
    under25: cellNum(overall, 'under25'),
    over25Side: over25Side.side,
    under25Side: under25Side.side,
    htAvgGoals: cellNum(ht, 'avg_goals'),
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
    avgGoalsSide: null, bttsSide: null, scPctSide: null,
    over25: null, under25: null, over25Side: null, under25Side: null, htAvgGoals: null,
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
  const kindTag = read.kind === 'DA' ? 'DA Peg' : 'Non DA Peg';
  return {
    id,
    label: `${kindTag} · ${side} · ${read.scope} · ${read.statLabel}`,
    ok,
    detail: read.detail || '—',
  };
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
  pegCallLines: SiphoCallLines[];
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
      label: `DA Peg · Home · ${homeTl.da.da.sign} · ${homeTl.da.da.dominant}`,
      ok: homeTl.da.da.sign !== '0',
      detail: homeTl.da.position
        ? `${homeTl.da.position} · |Δ| ${Math.round(homeTl.da.da.magnitude)}`
        : `|Δ| ${Math.round(homeTl.da.da.magnitude)}`,
    });
  }
  if (awayTl.da.da) {
    pegAllocation.push({
      id: 'peg_a_da_sign',
      label: `DA Peg · Away · ${awayTl.da.da.sign} · ${awayTl.da.da.dominant}`,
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

  const pegCallLines: SiphoCallLines[] = [
    buildSiphoCallLines('Home', homeTl, homeTll),
    buildSiphoCallLines('Away', awayTl, awayTll),
  ];

  return {
    pegAllocation,
    pegReads: { homeTl, awayTl, homeTll, awayTll },
    pegCallLines,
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
    ...daFlagsFrom(buildHomeAwayDominance(stats, home.team), 'Home', 'Away', 'ha_home', 'DA H/A'),
    ...daFlagsFrom(buildHomeAwayDominance(stats, away.team), 'Home', 'Away', 'ha_away', 'DA H/A'),
  ];
  const daHalves = [
    ...daFlagsFrom(buildHalfDominance(stats, home.team), '1H', '2H', 'hf_home', 'DA 1H/2H'),
    ...daFlagsFrom(buildHalfDominance(stats, away.team), '1H', '2H', 'hf_away', 'DA 1H/2H'),
  ];

  const oppHome = buildOppositeStats(stats, 'comp', 'home').find((r) => teamKey(r.team) === teamKey(home.team));
  const oppAway = buildOppositeStats(stats, 'comp', 'away').find((r) => teamKey(r.team) === teamKey(away.team));
  const opposites = [...oppositeFlags(oppHome, 'Home'), ...oppositeFlags(oppAway, 'Away')];

  const daColours: ToolFlag[] = [
    {
      id: 'da_col_home',
      label: `DA Colour · Home · ${home.character?.colour ?? 'n/a'}`,
      ok: home.character?.colour === 'green' || home.character?.colour === 'middle',
      detail: home.character ? `#${home.character.n} · ${home.character.name}` : 'no character',
    },
    {
      id: 'da_col_away',
      label: `DA Colour · Away · ${away.character?.colour ?? 'n/a'}`,
      ok: away.character?.colour === 'green' || away.character?.colour === 'middle',
      detail: away.character ? `#${away.character.n} · ${away.character.name}` : 'no character',
    },
    {
      id: 'da_col_mix',
      label: 'DA Colour · mixing lean (not both red)',
      ok: !(home.character?.colour === 'red' && away.character?.colour === 'red'),
      detail: `${home.character?.colour ?? '—'} × ${away.character?.colour ?? '—'}`,
    },
  ];

  const peg = buildPegBoard(stats, competition || 'League', home, away, worldBundles);
  const daStrength = buildDaStrength(home, away);
  const teamStrengthWeakness = buildTeamStrengthWeakness(home, away);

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
    daStrength,
    teamStrengthWeakness,
    pegAllocation: peg.pegAllocation,
    practical: PEG_PRACTICAL_EXAMPLES,
    pegReads: peg.pegReads,
    pegCallLines: peg.pegCallLines,
  };
}

/** Top-tier band for concoction DA · both calculation ways use 60–100% as up. */
const TOP_TIER_MIN = 60;

function topTierPct(v: number | null): boolean {
  return v != null && v >= TOP_TIER_MIN;
}

function daGapOk(a: number | null, b: number | null): { ok: boolean; gap: number | null; band: string } {
  if (a == null || b == null) return { ok: false, gap: null, band: 'na' };
  const gap = Math.abs(a - b);
  const band = differenceDaBand(gap);
  return { ok: band === 'da' || band === 'lean', gap, band };
}

/**
 * FACTORS FOR LESS GOALS (FACTORS txt) — 8 calculated factors.
 * 1 Stronger enough opponent · 2 CS opponent · 3 Conc↓ / Sc (M) · 4 Limiting
 * 5 FTS / Sc↓ · 6 Conc↓ vs Sc↓ concoction · 7 Char vs char favour · 8 League avg down
 */
function buildLessGoalsFactors(
  home: SideSnapshot,
  away: SideSnapshot,
  letter: StrategyLetter | null,
): ToolFlag[] {
  const homePpg = home.ppg ?? 0;
  const awayPpg = away.ppg ?? 0;
  const stronger = Math.abs(homePpg - awayPpg) >= 0.25 && (homePpg > 0 || awayPpg > 0);
  const csOpp = (home.csPct ?? 0) >= 40 || (away.csPct ?? 0) >= 40;
  const concDownScMed = (s: SideSnapshot) =>
    s.concLevel === 'down' && (s.scLevel === 'mid' || s.scLevel === 'down');
  // Characters that win with few goals / limit strong opponents: #1 #2 #3
  const fewGoalChar = (s: SideSnapshot) =>
    s.character != null && (s.character.n === 1 || s.character.n === 2 || s.character.n === 3);
  const limDown = (s: SideSnapshot) =>
    (s.scAvg != null && s.scAvg < 1.0) || (s.ftsPct ?? 0) >= BTTS_PROB_FLOOR || (s.csPct ?? 0) >= BTTS_PROB_FLOOR;
  const ftsScDown = (s: SideSnapshot) =>
    s.scLevel === 'down' || (s.ftsPct ?? 0) >= BTTS_PROB_FLOOR;
  const concDownVsScDown =
    (home.concLevel === 'down' && home.scLevel === 'down')
    || (away.concLevel === 'down' && away.scLevel === 'down')
    || letter === 'F' || letter === 'E';
  const charFavour = letter === 'D' || letter === 'E' || letter === 'F';
  const leagueAvgDown =
    home.avgGoalsSide === 'below' || away.avgGoalsSide === 'below'
    || home.bttsSide === 'below' || away.bttsSide === 'below';

  return [
    {
      id: 'lg_stronger',
      label: '1 · Stronger enough opponent',
      ok: stronger,
      detail: `PPG H ${fmtAvg(home.ppg)} · A ${fmtAvg(away.ppg)}`,
    },
    {
      id: 'lg_cs_opp',
      label: '2 · CS opponent',
      ok: csOpp,
      detail: `CS% H ${fmtPct(home.csPct)} · A ${fmtPct(away.csPct)}`,
    },
    {
      id: 'lg_conc_down_sc_med',
      label: '3 · Conc↓ / Sc (M) · limit strong opp · wins with few goals',
      ok: concDownScMed(home) || concDownScMed(away) || fewGoalChar(home) || fewGoalChar(away),
      detail: `H ${home.character?.name ?? '—'} · A ${away.character?.name ?? '—'}`,
    },
    {
      id: 'lg_limiting',
      label: '4 · Limiting stats',
      ok: limDown(home) || limDown(away),
      detail: `H Sc ${fmtAvg(home.scAvg)} Conc ${fmtAvg(home.concAvg)} · A Sc ${fmtAvg(away.scAvg)} Conc ${fmtAvg(away.concAvg)}`,
    },
    {
      id: 'lg_fts_sc_down',
      label: '5 · FTS / Sc↓',
      ok: ftsScDown(home) || ftsScDown(away),
      detail: `FTS H ${fmtPct(home.ftsPct)} · A ${fmtPct(away.ftsPct)} · Sc ${home.scLevel ?? '—'}/${away.scLevel ?? '—'}`,
    },
    {
      id: 'lg_conc_vs_sc_down',
      label: '6 · Conc↓ vs Sc↓ [concoction · less goals]',
      ok: concDownVsScDown,
      detail: letter ? `letter ${letter}` : `H Sc${home.scLevel ?? '—'}/Conc${home.concLevel ?? '—'} · A Sc${away.scLevel ?? '—'}/Conc${away.concLevel ?? '—'}`,
    },
    {
      id: 'lg_char_favour',
      label: '7 · Character vs character favour · less goals',
      ok: charFavour && letter != null,
      detail: letter ? `Strategy letter ${letter}` : 'no letter',
    },
    {
      id: 'lg_league_avg_down',
      label: '8 · League average down · team < league avg',
      ok: leagueAvgDown,
      detail: `AVG side H ${home.avgGoalsSide ?? '—'} · A ${away.avgGoalsSide ?? '—'} · BTTS side H ${home.bttsSide ?? '—'} · A ${away.bttsSide ?? '—'}`,
    },
  ];
}

/** More-goals concoctions · Sc↑ and Conc · Conc and Conc (FACTORS txt). */
function buildMoreGoalsConcoctions(
  home: SideSnapshot,
  away: SideSnapshot,
): ToolFlag[] {
  const scUp = (s: SideSnapshot) => s.scLevel === 'up' || (s.scAvg ?? 0) >= 1.5;
  const concUp = (s: SideSnapshot) => s.concLevel === 'up' || (s.concPct ?? 0) >= 60;
  const scUpAndConc =
    (scUp(home) && concUp(away)) || (scUp(away) && concUp(home))
    || (scUp(home) && concUp(home)) || (scUp(away) && concUp(away));
  const concAndConc = concUp(home) && concUp(away);
  return [
    {
      id: 'mgc_sc_up_conc',
      label: 'More goals concoction · Sc↑ and Conc',
      ok: scUpAndConc,
      detail: `H Sc${home.scLevel ?? '—'}/Conc${home.concLevel ?? '—'} · A Sc${away.scLevel ?? '—'}/Conc${away.concLevel ?? '—'}`,
    },
    {
      id: 'mgc_conc_conc',
      label: 'More goals concoction · Conc and Conc',
      ok: concAndConc,
      detail: `Conc H ${home.concLevel ?? '—'} ${fmtPct(home.concPct)} · A ${away.concLevel ?? '—'} ${fmtPct(away.concPct)}`,
    },
  ];
}

function tagFactors(
  flags: ToolFlag[],
  callSide: FactorCallSide,
  family: string,
): FactorLedgerEntry[] {
  return flags.map((f) => ({ ...f, callSide, family }));
}

function buildFactorLedger(right: Omit<RightStrategyBoard, 'factorLedger' | 'abundanceAgent'>): FactorLedgerEntry[] {
  return [
    ...tagFactors(right.lessGoalsFactors, 'less', 'Factors for less goals'),
    ...tagFactors(right.scarcityAgent, 'less', 'Scarcity agent'),
    ...tagFactors(right.characterMixFactors, 'more', 'Character mix · more goals'),
    ...tagFactors(right.moreGoalsConcoctions, 'more', 'More goals concoctions'),
    ...tagFactors(right.concoctionDa, 'more', 'Concoctions · DA types · abundance'),
  ];
}

/**
 * Character mix factors
 * 1 Conc↑ (least CS) · 2 Sc↑ · 3 Power forces character to opponent
 * 4 Char vs char favour · 5 Sc↑ vs Conc↑ · 6 Enabling stats · 7 Avg down vs league
 */
function buildCharacterMixFactors(
  home: SideSnapshot,
  away: SideSnapshot,
  letter: StrategyLetter | null,
): ToolFlag[] {
  const concUpLeastCs = (s: SideSnapshot) =>
    s.concLevel === 'up' || ((s.csPct ?? 100) <= 25 && (s.concPct ?? 0) >= 60);
  const scUp = (s: SideSnapshot) => s.scLevel === 'up' || (s.scAvg ?? 0) >= 1.5;
  // Power forces character onto opponent — dominator / suppressor / BTTS&win top dogs
  const powerForce = (s: SideSnapshot) =>
    s.character != null && (s.character.n === 1 || s.character.n === 2 || s.character.n === 5 || s.character.n === 8);
  const scUpVsConcUp =
    (scUp(home) && concUpLeastCs(away)) || (scUp(away) && concUpLeastCs(home))
    || (scUp(home) && concUpLeastCs(home)) || (scUp(away) && concUpLeastCs(away));
  const enabling =
    (home.scPct ?? 0) >= 60 || (away.scPct ?? 0) >= 60
    || home.scPctSide === 'above' || away.scPctSide === 'above'
    || home.bttsSide === 'above' || away.bttsSide === 'above'
    || (home.overallBtts ?? 0) >= 60 || (away.overallBtts ?? 0) >= 60;
  const avgDownVsLeague =
    home.avgGoalsSide === 'below' || away.avgGoalsSide === 'below';

  return [
    {
      id: 'cm_conc_up',
      label: '1 · Conc↑ [least CS teams]',
      ok: concUpLeastCs(home) || concUpLeastCs(away),
      detail: `Conc H ${home.concLevel ?? '—'} CS ${fmtPct(home.csPct)} · A ${away.concLevel ?? '—'} CS ${fmtPct(away.csPct)}`,
    },
    {
      id: 'cm_sc_up',
      label: '2 · Sc↑ teams',
      ok: scUp(home) || scUp(away),
      detail: `Sc H ${home.scLevel ?? '—'} ${fmtAvg(home.scAvg)} · A ${away.scLevel ?? '—'} ${fmtAvg(away.scAvg)}`,
    },
    {
      id: 'cm_power_force',
      label: '3 · Power forces character to opponent',
      ok: powerForce(home) || powerForce(away),
      detail: `H #${home.character?.n ?? '—'} ${home.character?.name ?? ''} · A #${away.character?.n ?? '—'} ${away.character?.name ?? ''}`,
    },
    {
      id: 'cm_char_favour',
      label: '4 · Character vs Character favour',
      ok: letter != null,
      detail: letter ? `Strategy letter ${letter}` : 'no letter',
    },
    {
      id: 'cm_sc_vs_conc_up',
      label: '5 · Sc↑ vs Conc↑',
      ok: scUpVsConcUp,
      detail: `H Sc${home.scLevel ?? '—'}/Conc${home.concLevel ?? '—'} · A Sc${away.scLevel ?? '—'}/Conc${away.concLevel ?? '—'}`,
    },
    {
      id: 'cm_enabling',
      label: '6 · Enabling stats · Sc% / league high',
      ok: enabling,
      detail: `Sc% H ${fmtPct(home.scPct)} (${home.scPctSide ?? '—'}) · A ${fmtPct(away.scPct)} (${away.scPctSide ?? '—'})`,
    },
    {
      id: 'cm_avg_down_league',
      label: '7 · Avg down team vs league average',
      ok: avgDownVsLeague,
      detail: `AVG side H ${home.avgGoalsSide ?? '—'} · A ${away.avgGoalsSide ?? '—'}`,
    },
  ];
}

/**
 * Concoctions · DA types
 * FT / 1H / 2H · Home vs Away
 * Both ways: M1 top-tier 60–100% · and gap (DA) lean
 */
function buildConcoctionDa(
  home: SideSnapshot,
  away: SideSnapshot,
  left: LeftToolsBoard | null,
): ToolFlag[] {
  const ft = daGapOk(home.venueBtts, away.venueBtts);
  const h1 = daGapOk(home.htBtts, away.htBtts);
  const h2 = daGapOk(home.h2Btts, away.h2Btts);
  const ftTop = topTierPct(home.venueBtts) || topTierPct(away.venueBtts);
  const h1Top = topTierPct(home.htBtts) || topTierPct(away.htBtts);
  const h2Top = topTierPct(home.h2Btts) || topTierPct(away.h2Btts);
  const leftHa = left?.daHomeAway.filter((f) => f.ok).length ?? 0;
  const leftHf = left?.daHalves.filter((f) => f.ok).length ?? 0;

  return [
    {
      id: 'cda_ft_ha',
      label: 'DA H/A · Full time · Home vs Away',
      ok: ft.ok || leftHa > 0,
      detail: `venue BTTS H ${fmtPct(home.venueBtts)} · A ${fmtPct(away.venueBtts)} · Δ${ft.gap == null ? '—' : Math.round(ft.gap)} (${ft.band})`,
    },
    {
      id: 'cda_1h_ha',
      label: 'DA 1H/2H · 1st half · Home vs Away',
      ok: h1.ok || leftHf > 0,
      detail: `1H BTTS H ${fmtPct(home.htBtts)} · A ${fmtPct(away.htBtts)} · Δ${h1.gap == null ? '—' : Math.round(h1.gap)} (${h1.band})`,
    },
    {
      id: 'cda_2h_ha',
      label: 'DA 1H/2H · 2nd half · Home vs Away',
      ok: h2.ok || leftHf > 0,
      detail: `2H BTTS H ${fmtPct(home.h2Btts)} · A ${fmtPct(away.h2Btts)} · Δ${h2.gap == null ? '—' : Math.round(h2.gap)} (${h2.band})`,
    },
    {
      id: 'cda_top_ft',
      label: 'Top tier way · FT 60–100%',
      ok: ftTop,
      detail: `H ${fmtPct(home.venueBtts)} · A ${fmtPct(away.venueBtts)} · M1 up band`,
    },
    {
      id: 'cda_top_1h',
      label: 'Top tier way · 1H 60–100%',
      ok: h1Top,
      detail: `H ${fmtPct(home.htBtts)} · A ${fmtPct(away.htBtts)}`,
    },
    {
      id: 'cda_top_2h',
      label: 'Top tier way · 2H 60–100%',
      ok: h2Top,
      detail: `H ${fmtPct(home.h2Btts)} · A ${fmtPct(away.h2Btts)}`,
    },
    {
      id: 'cda_both_ways',
      label: 'Both ways of calculation · gap DA + top-tier 60–100%',
      ok: (ft.ok || h1.ok || h2.ok || leftHa > 0 || leftHf > 0) && (ftTop || h1Top || h2Top),
      detail: 'Way 1 · Home−Away difference · Way 2 · Top tier M1 60–100%',
    },
  ];
}

/** Pct → character tier (Top ≥60 · Middle ≥40 · else bottom). */
function pctTier(v: number | null): 'Top tier' | 'Middle tier' | 'Bottom tier' | null {
  if (v == null) return null;
  if (v >= 60) return 'Top tier';
  if (v >= 40) return 'Middle tier';
  return 'Bottom tier';
}

function avgTier(level: CharLevel | null): 'Top tier' | 'Middle tier' | 'Bottom tier' | null {
  if (!level) return null;
  if (level === 'up') return 'Top tier';
  if (level === 'mid') return 'Middle tier';
  return 'Bottom tier';
}

/** Scarcity path · Peg high for unders / low-goal calls. */
function buildScarcityAgent(
  home: SideSnapshot,
  away: SideSnapshot,
  letter: StrategyLetter | null,
  approach: GoalsApproach,
): ToolFlag[] {
  const goalsDown = approach === 'down';
  const underHigh = (s: SideSnapshot) => (s.under25 ?? 0) >= 55 || s.under25Side === 'above';
  const lowAvg = (s: SideSnapshot) => (s.avgGoals ?? 99) < 2.3 || s.avgGoalsSide === 'below';
  const triggerRespect = (s: SideSnapshot) =>
    goalsDown
      ? (s.scAvg ?? 0) < 1.2 || (s.concAvg ?? 0) < 1.2
      : (s.scAvg ?? 0) >= 1 && (s.concAvg ?? 0) >= 1;
  const charRespect = goalsDown
    ? letter === 'E' || letter === 'F' || letter === 'D'
    : letter === 'A' || letter === 'B' || letter === 'C';
  const last5Support = goalsDown
    ? (home.last5Btts ?? 100) < 50 || (away.last5Btts ?? 100) < 50
    : (home.last5Btts ?? 0) >= 60 || (away.last5Btts ?? 0) >= 60
      || (home.last5ScPct ?? 0) >= 60 || (away.last5ScPct ?? 0) >= 60;
  const scarcityExplained =
    lowAvg(home) || lowAvg(away)
    || (home.csPct ?? 0) >= 35 || (away.csPct ?? 0) >= 35
    || (home.ftsPct ?? 0) >= 35 || (away.ftsPct ?? 0) >= 35;
  const scarcityUnexplained = last5Support && goalsDown && !scarcityExplained;
  const assurerity = goalsDown
    ? (home.last5Btts ?? 100) < 50 && (away.last5Btts ?? 100) < 50
    : ((home.last5Btts ?? 0) >= 60 || (home.last5ScPct ?? 0) >= 60)
      && ((away.last5Btts ?? 0) >= 60 || (away.last5ScPct ?? 0) >= 60);
  const halfRel = (s: SideSnapshot) =>
    s.htBtts != null && s.h2Btts != null && Math.max(s.htBtts, s.h2Btts) >= 40;
  const halfDom = (s: SideSnapshot) =>
    s.htBtts != null && s.h2Btts != null && Math.abs(s.htBtts - s.h2Btts) >= 15;
  // 0-0 HT 20% or less · proxy: 1H BTTS ≤20 or 1H AVG ≤0.6
  const zeroZeroHtLean =
    (home.htBtts ?? 100) <= 20 || (away.htBtts ?? 100) <= 20
    || (home.htAvgGoals ?? 99) <= 0.6 || (away.htAvgGoals ?? 99) <= 0.6;

  return [
    {
      id: 'sc_u25_high',
      label: '1 · League under 2.5 high',
      ok: underHigh(home) || underHigh(away),
      detail: `U2.5 H ${fmtPct(home.under25)} · A ${fmtPct(away.under25)}`,
    },
    {
      id: 'sc_triggers',
      label: '2 · Triggers (Home/Away) respect strategy · concoction scarcity',
      ok: triggerRespect(home) || triggerRespect(away),
      detail: `H Sc ${fmtAvg(home.scAvg)} Conc ${fmtAvg(home.concAvg)} · A Sc ${fmtAvg(away.scAvg)} Conc ${fmtAvg(away.concAvg)}`,
    },
    {
      id: 'sc_chars',
      label: '3 · Characters respect strategy',
      ok: charRespect && letter != null,
      detail: letter ? `letter ${letter}` : 'no letter',
    },
    {
      id: 'sc_low_avg',
      label: '4 · Overall low AVG · team & league',
      ok: lowAvg(home) || lowAvg(away),
      detail: `AVG H ${fmtAvg(home.avgGoals)} (${home.avgGoalsSide ?? '—'}) · A ${fmtAvg(away.avgGoals)} (${away.avgGoalsSide ?? '—'})`,
    },
    {
      id: 'sc_enhance',
      label: '5 · Enhance strategy · 0-0 HT ≤20% / 1H high AVG',
      ok: goalsDown
        ? zeroZeroHtLean || (home.htBtts ?? 100) <= 35 || (away.htBtts ?? 100) <= 35
        : (home.htAvgGoals ?? 0) >= 1.1 || (away.htAvgGoals ?? 0) >= 1.1 || (home.overallBtts ?? 0) >= 55,
      detail: goalsDown
        ? `0-0 HT lean · 1H BTTS H ${fmtPct(home.htBtts)} · A ${fmtPct(away.htBtts)} · 1H AVG H ${fmtAvg(home.htAvgGoals)} · A ${fmtAvg(away.htAvgGoals)}`
        : `1H AVG H ${fmtAvg(home.htAvgGoals)} · A ${fmtAvg(away.htAvgGoals)}`,
    },
    {
      id: 'sc_last5',
      label: '6 · Last 5 · Sc% high · explained/unexplained · assurerity',
      ok: last5Support || assurerity,
      detail: `L5 BTTS H ${fmtPct(home.last5Btts)} · A ${fmtPct(away.last5Btts)} · Sc% H ${fmtPct(home.last5ScPct)} · A ${fmtPct(away.last5ScPct)} · ${
        scarcityUnexplained ? 'unexplained scarcity' : scarcityExplained ? 'explained' : '—'
      } · assurerity ${assurerity ? 'yes' : 'no'}`,
    },
    {
      id: 'sc_half_rel',
      label: '7 · 1H / 2H relations · dominance · evaluate both · Peg high',
      ok: halfRel(home) || halfRel(away) || halfDom(home) || halfDom(away),
      detail: `H 1H ${fmtPct(home.htBtts)}/2H ${fmtPct(home.h2Btts)}${halfDom(home) ? ' · dom' : ''} · A 1H ${fmtPct(away.htBtts)}/2H ${fmtPct(away.h2Btts)}${halfDom(away) ? ' · dom' : ''}`,
    },
  ];
}

/** Clear objective · Over 2.5 / Under 2.5 · gate already outside. */
function buildClearObjective(
  home: SideSnapshot,
  away: SideSnapshot,
  letter: StrategyLetter | null,
  approach: GoalsApproach,
): ToolFlag[] {
  const goalsUp = approach === 'up';
  const obj = goalsUp ? 'Over 2.5 goals' : 'Under 2.5 goals';
  const leagueHigh = goalsUp
    ? (home.over25 ?? 0) >= 55 || (away.over25 ?? 0) >= 55
    : (home.under25 ?? 0) >= 55 || (away.under25 ?? 0) >= 55;
  const topTier = goalsUp
    ? topTierPct(home.over25) || topTierPct(away.over25) || topTierPct(home.overallBtts) || topTierPct(away.overallBtts)
    : topTierPct(home.under25) || topTierPct(away.under25);
  const charFavour = goalsUp
    ? letter === 'A' || letter === 'B' || letter === 'C'
    : letter === 'E' || letter === 'F';
  const homeAwayCall = goalsUp
    ? (home.venueBtts ?? 0) >= 55 || (away.venueBtts ?? 0) >= 55
    : (home.venueBtts ?? 100) < 50 || (away.venueBtts ?? 100) < 50;
  const highVsLowAvg =
    (home.avgGoals != null && away.avgGoals != null
      && Math.abs(home.avgGoals - away.avgGoals) >= 0.4);
  const gapLine = home.character && away.character
    ? Math.abs(home.character.n - away.character.n)
    : null;

  return [
    {
      id: 'obj_clear',
      label: `1 · Clear objective · ${obj}`,
      ok: true,
      detail: goalsUp ? 'goals ↑ / BTTS & Over lean' : 'goals ↓ / Under lean',
    },
    {
      id: 'obj_league_55',
      label: goalsUp
        ? '5 · League stats high Over 2.5 · 55% or more'
        : '5 · League stats high Under 2.5 · 55% or more',
      ok: leagueHigh,
      detail: goalsUp
        ? `O2.5 H ${fmtPct(home.over25)} · A ${fmtPct(away.over25)}`
        : `U2.5 H ${fmtPct(home.under25)} · A ${fmtPct(away.under25)}`,
    },
    {
      id: 'obj_top_tier',
      label: '2nd way · Top tier leagues / teams · 60–100%',
      ok: topTier,
      detail: 'M1 top-tier band on objective %',
    },
    {
      id: 'obj_chars_gap',
      label: '2 · Characters that favour · number line / gap analysis',
      ok: charFavour && letter != null,
      detail: letter
        ? `letter ${letter}${gapLine != null ? ` · char gap ${gapLine}` : ''}`
        : 'no letter',
    },
    {
      id: 'obj_ha_call',
      label: 'Home/Away call to favour strategy · concoction abundance/scarcity',
      ok: homeAwayCall,
      detail: `venue BTTS H ${fmtPct(home.venueBtts)} · A ${fmtPct(away.venueBtts)}`,
    },
    {
      id: 'obj_high_vs_low_avg',
      label: 'Low AVG vs high AVG · fixture contrast',
      ok: highVsLowAvg,
      detail: `AVG H ${fmtAvg(home.avgGoals)} · A ${fmtAvg(away.avgGoals)}`,
    },
    {
      id: 'obj_high_avg_use',
      label: 'The use of high AVG overall',
      ok: goalsUp
        ? (home.avgGoals ?? 0) >= 2.6 || (away.avgGoals ?? 0) >= 2.6
        : (home.avgGoals ?? 99) < 2.3 || (away.avgGoals ?? 99) < 2.3,
      detail: `AVG H ${fmtAvg(home.avgGoals)} · A ${fmtAvg(away.avgGoals)}`,
    },
  ];
}

function buildStrategyImpact(
  home: SideSnapshot,
  away: SideSnapshot,
  letter: StrategyLetter | null,
  approach: GoalsApproach,
): ToolFlag[] {
  const goalsUp = approach === 'up';
  const haSupport = goalsUp
    ? (home.venueBtts ?? 0) >= 55 && (away.venueBtts ?? 0) >= 55
    : (home.venueBtts ?? 100) < 55 && (away.venueBtts ?? 100) < 55;
  const limBadForBtts = (home.csPct ?? 0) >= 40 || (away.csPct ?? 0) >= 40
    || (home.ftsPct ?? 0) >= 40 || (away.ftsPct ?? 0) >= 40;
  const limGoodForBtts = (home.scAvg ?? 0) >= 1.2 && (away.scAvg ?? 0) >= 1.2
    && (home.concAvg ?? 0) >= 1.0 && (away.concAvg ?? 0) >= 1.0;
  return [
    {
      id: 'imp_ha_behavior',
      label: 'Home & Away behaviour support the strategy',
      ok: haSupport,
      detail: `H ${fmtPct(home.venueBtts)} · A ${fmtPct(away.venueBtts)}`,
    },
    {
      id: 'imp_btts_good',
      label: 'Tools impact BTTS · good (Sc/Conc trigger both ways)',
      ok: limGoodForBtts,
      detail: `H Sc ${fmtAvg(home.scAvg)} Conc ${fmtAvg(home.concAvg)} · A Sc ${fmtAvg(away.scAvg)} Conc ${fmtAvg(away.concAvg)}`,
    },
    {
      id: 'imp_btts_bad',
      label: 'Tools impact BTTS · bad (CS / FTS high)',
      ok: limBadForBtts,
      detail: `CS H ${fmtPct(home.csPct)} · A ${fmtPct(away.csPct)} · FTS H ${fmtPct(home.ftsPct)} · A ${fmtPct(away.ftsPct)}`,
    },
    {
      id: 'imp_char_stronger',
      label: 'Character on its own · which team is stronger',
      ok: home.character != null && away.character != null,
      detail: home.ppg != null && away.ppg != null
        ? `${(home.ppg >= away.ppg ? 'Home' : 'Away')} stronger by PPG · chars #${home.character?.n} vs #${away.character?.n}`
        : `chars #${home.character?.n ?? '—'} vs #${away.character?.n ?? '—'}`,
    },
    {
      id: 'imp_letter',
      label: 'Strategy letter vs Power dynamics compare',
      ok: letter != null,
      detail: letter ? `letter ${letter} · sync with PD when standings loaded` : 'no letter',
    },
  ];
}

function buildDaStrength(home: SideSnapshot, away: SideSnapshot): ToolFlag[] {
  const homeStronger = (home.ppg ?? 0) > (away.ppg ?? 0) + 0.15;
  const awayStronger = (away.ppg ?? 0) > (home.ppg ?? 0) + 0.15;
  const stronger = homeStronger ? home : awayStronger ? away : null;
  const weaker = homeStronger ? away : awayStronger ? home : null;
  const csOpp = weaker != null && (weaker.csPct ?? 0) >= 35;
  const csStrongSuppress = stronger != null && (stronger.csPct ?? 0) >= 35 && (stronger.scLevel === 'mid' || stronger.scLevel === 'down' || stronger.concLevel === 'down');
  const ppgUp = (home.ppg ?? 0) >= 1.5 || (away.ppg ?? 0) >= 1.5;
  const ppgDown = (home.ppg ?? 99) < 1.0 || (away.ppg ?? 99) < 1.0;
  const highVsLow = home.avgGoals != null && away.avgGoals != null
    && Math.abs(home.avgGoals - away.avgGoals) >= 0.5;

  return [
    {
      id: 'das_ppg',
      label: 'DA Strength · PPG up or down · strength / weakness',
      ok: ppgUp || ppgDown,
      detail: `PPG H ${fmtAvg(home.ppg)} · A ${fmtAvg(away.ppg)}`,
    },
    {
      id: 'das_stronger_suppress',
      label: 'DA Strength · stronger opponent · suppression',
      ok: stronger != null && (stronger.concLevel === 'down' || stronger.character?.n === 1 || stronger.character?.n === 2 || stronger.character?.n === 3),
      detail: stronger
        ? `${stronger.team} · ${stronger.character?.name ?? '—'} · Conc ${stronger.concLevel ?? '—'}`
        : 'no clear stronger side',
    },
    {
      id: 'das_cs_opp',
      label: 'DA Strength · clean sheet opponent · reduces',
      ok: csOpp,
      detail: weaker ? `${weaker.team} CS% ${fmtPct(weaker.csPct)}` : '—',
    },
    {
      id: 'das_cs_strong',
      label: 'DA Strength · CS + strong · suppress',
      ok: csStrongSuppress,
      detail: stronger ? `${stronger.team} CS% ${fmtPct(stronger.csPct)} · Sc ${stronger.scLevel ?? '—'}` : '—',
    },
    {
      id: 'das_high_low_avg',
      label: 'DA Strength · high AVG vs low AVG',
      ok: highVsLow,
      detail: `AVG H ${fmtAvg(home.avgGoals)} · A ${fmtAvg(away.avgGoals)}`,
    },
    {
      id: 'das_pd_fixture',
      label: 'DA Strength · power dynamics · characters',
      ok: home.character != null && away.character != null && (home.ppg != null || away.ppg != null),
      detail: `chars #${home.character?.n ?? '—'}×#${away.character?.n ?? '—'} · PPG gap ${home.ppg != null && away.ppg != null ? Math.abs(home.ppg - away.ppg).toFixed(2) : '—'}`,
    },
  ];
}

/**
 * Team strengths & team weaknesses — evaluate both sides.
 * Strengths: PPG up · Sc↑ · CS high · strong character (#1–3) · venue lean.
 * Weaknesses: PPG down · Sc↓ / FTS · Conc↑ · soft character · AVG contrast.
 * Compare: which team is stronger (PPG vs character) · PD of fixture.
 */
function buildTeamStrengthWeakness(home: SideSnapshot, away: SideSnapshot): ToolFlag[] {
  const sideFlags = (s: SideSnapshot, tag: 'Home' | 'Away'): ToolFlag[] => {
    const prefix = tag === 'Home' ? 'h' : 'a';
    const ppgUp = (s.ppg ?? 0) >= 1.5;
    const ppgDown = s.ppg != null && s.ppg < 1.0;
    const scUp = s.scLevel === 'up' || (s.scAvg ?? 0) >= 1.5;
    const scDown = s.scLevel === 'down' || (s.ftsPct ?? 0) >= 40;
    const concUp = s.concLevel === 'up' || (s.concPct ?? 0) >= 70;
    const csStrong = (s.csPct ?? 0) >= 35;
    const strongChar = s.character != null && (s.character.n === 1 || s.character.n === 2 || s.character.n === 3);
    const softChar = s.character != null && (s.character.n === 7 || s.character.n === 8 || s.character.n === 9);
    const venueLean = (s.venueBtts ?? 0) >= 60;
    const venueSoft = (s.venueBtts ?? 100) < 45;

    return [
      {
        id: `tsw_${prefix}_str_ppg`,
        label: `${tag} STRENGTH · PPG up`,
        ok: ppgUp,
        detail: `PPG ${fmtAvg(s.ppg)}`,
      },
      {
        id: `tsw_${prefix}_str_sc`,
        label: `${tag} STRENGTH · Sc↑ / attack`,
        ok: scUp,
        detail: `Sc ${s.scLevel ?? '—'} ${fmtAvg(s.scAvg)} · Sc% ${fmtPct(s.scPct)}`,
      },
      {
        id: `tsw_${prefix}_str_cs`,
        label: `${tag} STRENGTH · CS / defensive floor`,
        ok: csStrong && !concUp,
        detail: `CS% ${fmtPct(s.csPct)} · Conc ${s.concLevel ?? '—'}`,
      },
      {
        id: `tsw_${prefix}_str_char`,
        label: `${tag} STRENGTH · character (#1–3)`,
        ok: strongChar,
        detail: s.character ? `#${s.character.n} ${s.character.name}` : 'no character',
      },
      {
        id: `tsw_${prefix}_str_venue`,
        label: `${tag} STRENGTH · venue lean`,
        ok: venueLean,
        detail: `venue BTTS ${fmtPct(s.venueBtts)}`,
      },
      {
        id: `tsw_${prefix}_wk_ppg`,
        label: `${tag} WEAKNESS · PPG down`,
        ok: ppgDown,
        detail: `PPG ${fmtAvg(s.ppg)}`,
      },
      {
        id: `tsw_${prefix}_wk_sc`,
        label: `${tag} WEAKNESS · Sc↓ / FTS`,
        ok: scDown,
        detail: `Sc ${s.scLevel ?? '—'} · FTS ${fmtPct(s.ftsPct)}`,
      },
      {
        id: `tsw_${prefix}_wk_conc`,
        label: `${tag} WEAKNESS · Conc↑ / open`,
        ok: concUp,
        detail: `Conc ${s.concLevel ?? '—'} ${fmtPct(s.concPct)} · CS ${fmtPct(s.csPct)}`,
      },
      {
        id: `tsw_${prefix}_wk_char`,
        label: `${tag} WEAKNESS · soft character`,
        ok: softChar,
        detail: s.character ? `#${s.character.n} ${s.character.name}` : 'no character',
      },
      {
        id: `tsw_${prefix}_wk_venue`,
        label: `${tag} WEAKNESS · venue soft`,
        ok: venueSoft,
        detail: `venue BTTS ${fmtPct(s.venueBtts)}`,
      },
    ];
  };

  const homeStrongerPpg = (home.ppg ?? 0) > (away.ppg ?? 0) + 0.15;
  const awayStrongerPpg = (away.ppg ?? 0) > (home.ppg ?? 0) + 0.15;
  const homeCharN = home.character?.n ?? 99;
  const awayCharN = away.character?.n ?? 99;
  const homeStrongerChar = home.character != null && away.character != null && homeCharN < awayCharN;
  const awayStrongerChar = home.character != null && away.character != null && awayCharN < homeCharN;
  const agree =
    (homeStrongerPpg && homeStrongerChar) || (awayStrongerPpg && awayStrongerChar);
  const clash =
    (homeStrongerPpg && awayStrongerChar) || (awayStrongerPpg && homeStrongerChar);
  const highVsLow = home.avgGoals != null && away.avgGoals != null
    && Math.abs(home.avgGoals - away.avgGoals) >= 0.5;
  const stronger = homeStrongerPpg ? home : awayStrongerPpg ? away : null;
  const suppress = stronger != null
    && (stronger.concLevel === 'down' || stronger.character?.n === 1 || stronger.character?.n === 2 || stronger.character?.n === 3);

  return [
    ...sideFlags(home, 'Home'),
    ...sideFlags(away, 'Away'),
    {
      id: 'tsw_compare_ppg',
      label: homeStrongerPpg
        ? 'Compare · Home stronger by PPG'
        : awayStrongerPpg
          ? 'Compare · Away stronger by PPG'
          : 'Compare · PPG level',
      ok: homeStrongerPpg || awayStrongerPpg,
      detail: `PPG H ${fmtAvg(home.ppg)} · A ${fmtAvg(away.ppg)}`,
    },
    {
      id: 'tsw_compare_char',
      label: 'Character on its own · which team is stronger',
      ok: home.character != null && away.character != null,
      detail: homeStrongerChar
        ? `Home #${homeCharN} ahead of Away #${awayCharN}`
        : awayStrongerChar
          ? `Away #${awayCharN} ahead of Home #${homeCharN}`
          : `chars #${home.character?.n ?? '—'} × #${away.character?.n ?? '—'}`,
    },
    {
      id: 'tsw_compare_pd',
      label: 'Compare with power dynamics · PPG vs character',
      ok: agree || clash || (home.character != null && away.character != null),
      detail: agree ? 'PPG & character agree' : clash ? 'PPG & character clash' : 'need both signals',
    },
    {
      id: 'tsw_suppress',
      label: 'Stronger team · level of suppression',
      ok: suppress,
      detail: stronger
        ? `${stronger.team} · Conc ${stronger.concLevel ?? '—'} · ${stronger.character?.name ?? '—'}`
        : 'no clear stronger side',
    },
    {
      id: 'tsw_avg_contrast',
      label: 'High AVG vs low AVG · fixture texture',
      ok: highVsLow,
      detail: `AVG H ${fmtAvg(home.avgGoals)} · A ${fmtAvg(away.avgGoals)}`,
    },
  ];
}

/** Counting way · T1=1 · T2=1 · concoction=1 when condition found. */
function buildTeamCounting(
  home: SideSnapshot,
  away: SideSnapshot,
  letter: StrategyLetter | null,
  approach: GoalsApproach,
  rightPartial: { concoction: ToolFlag[]; trigger: ToolFlag[] },
): ToolFlag[] {
  const goalsUp = approach === 'up';
  const sideHit = (s: SideSnapshot) => {
    let n = 0;
    if (goalsUp ? (s.venueBtts ?? 0) >= 55 : (s.venueBtts ?? 100) < 50) n += 1;
    if (goalsUp ? (s.scAvg ?? 0) >= 1 : (s.scAvg ?? 99) < 1.2) n += 1;
    if (goalsUp ? (s.last5ScPct ?? 0) >= 60 || (s.last5Btts ?? 0) >= 60 : (s.last5Btts ?? 100) < 50) n += 1;
    if (s.character != null) n += 1;
    return n;
  };
  const t1 = sideHit(home);
  const t2 = sideHit(away);
  const t1Ok = t1 >= 1;
  const t2Ok = t2 >= 1;
  const concOk = rightPartial.concoction.some((f) => f.ok);
  return [
    {
      id: 'cnt_t1',
      label: `T1 (Home) · ${t1} conditions found · ${t1Ok ? '1' : '0'} point`,
      ok: t1Ok,
      detail: `${home.team} · venue/Sc/L5/char checks`,
    },
    {
      id: 'cnt_t2',
      label: `T2 (Away) · ${t2} conditions found · ${t2Ok ? '1' : '0'} point`,
      ok: t2Ok,
      detail: `${away.team} · venue/Sc/L5/char checks`,
    },
    {
      id: 'cnt_concoction',
      label: `Concoction also scores · ${concOk ? '1' : '0'} point`,
      ok: concOk,
      detail: letter ? `letter ${letter}` : 'direction / no-direction',
    },
  ];
}

/** Sc/m · Sc% · Sc* · Sc/F as characters · Top / Middle tier. */
function buildScoringCharacters(home: SideSnapshot, away: SideSnapshot): ToolFlag[] {
  const row = (
    id: string,
    label: string,
    hTier: string | null,
    aTier: string | null,
    hDetail: string,
    aDetail: string,
  ): ToolFlag => ({
    id,
    label,
    ok: hTier === 'Top tier' || hTier === 'Middle tier' || aTier === 'Top tier' || aTier === 'Middle tier',
    detail: `H ${hTier ?? '—'} (${hDetail}) · A ${aTier ?? '—'} (${aDetail})`,
  });
  return [
    row('sch_scm', 'Sc/m as character · Top / Middle tier', avgTier(home.scLevel), avgTier(away.scLevel), fmtAvg(home.scAvg), fmtAvg(away.scAvg)),
    row('sch_scpct', 'Sc% as character · Top / Middle tier', pctTier(home.scPct), pctTier(away.scPct), fmtPct(home.scPct), fmtPct(away.scPct)),
    row('sch_scstar', 'Sc* (1H↔2H) as character · Top / Middle tier', pctTier(home.sc1hShare), pctTier(away.sc1hShare), `1H ${fmtPct(home.sc1hShare)}/2H ${fmtPct(home.sc2hShare)}`, `1H ${fmtPct(away.sc1hShare)}/2H ${fmtPct(away.sc2hShare)}`),
    row('sch_scf', 'Sc/F as character · Top / Middle tier', pctTier(home.scoredFirst), pctTier(away.scoredFirst), fmtPct(home.scoredFirst), fmtPct(away.scoredFirst)),
  ];
}

/**
 * Peg component points · Stats Grading Strong payroll.
 * Strong I (1·A) = 7 … Strong VII (3·A) = 1. DA rows: II (1·B), IV (2·B).
 */
function buildPegImportance(): ToolFlag[] {
  const max = PEG_GROUPS.reduce((s, g) => s + SYSTEM_WEIGHTS[g.id], 0);
  return PEG_GROUPS.map((g) => {
    const w = SYSTEM_WEIGHTS[g.id];
    const share = max > 0 ? Math.round((100 * w) / max) : 0;
    const daTag = g.da ? 'DA' : 'non-DA';
    return {
      id: `peg_imp_${g.id}`,
      label: `Strong ${g.roman} · ${g.combined} · ${daTag} · ${w} pts (${share}% of Peg)`,
      ok: true,
      detail: `${g.label} — ${g.note}`,
    };
  });
}

/** Light odds dig — BTTS Yes / Over 2.5 / 1X2 — without pulling the PD engine. */
function digMarketPrice(odds: unknown, marketKeys: string[], outcomeKeys: string[]): number | null {
  if (odds == null || typeof odds !== 'object') return null;
  const bag = odds as Record<string, unknown>;
  const tryOutcome = (market: unknown): number | null => {
    if (!market || typeof market !== 'object' || Array.isArray(market)) return null;
    const row = market as Record<string, unknown>;
    for (const k of outcomeKeys) {
      const v = row[k];
      const n = typeof v === 'number' ? v
        : v && typeof v === 'object' ? Number((v as Record<string, unknown>).odd
          ?? (v as Record<string, unknown>).odds
          ?? (v as Record<string, unknown>).price
          ?? (v as Record<string, unknown>).decimal)
        : Number(v);
      if (Number.isFinite(n) && n >= 1.01) return n;
    }
    return null;
  };
  for (const key of marketKeys) {
    const hit = tryOutcome(bag[key]);
    if (hit != null) return hit;
  }
  for (const market of Object.values(bag)) {
    const hit = tryOutcome(market);
    if (hit != null) return hit;
  }
  return null;
}

function buildHiddenThings(
  home: SideSnapshot,
  away: SideSnapshot,
  approach: GoalsApproach,
  odds: unknown,
): ToolFlag[] {
  const goalsUp = approach === 'up';
  const bttsYes = digMarketPrice(odds, ['btts', 'btts_yes', 'both_teams_to_score', 'ft_btts'], ['yes', 'Yes', 'y', '1']);
  const over25 = digMarketPrice(odds, ['over_under_25', 'ou25', 'goals_ou_25', 'over_25'], ['over', 'Over', 'o', 'yes']);
  const price = goalsUp ? (bttsYes ?? over25) : digMarketPrice(
    odds,
    ['btts', 'btts_yes', 'both_teams_to_score', 'over_under_25', 'ou25'],
    ['no', 'No', 'n', 'under', 'Under', 'u'],
  ) ?? (bttsYes != null ? round1(1 / Math.max(0.01, 1 - 1 / bttsYes)) : null);
  const bigOdds = price != null && price >= 2.1;
  const statsLean = goalsUp
    ? (home.venueBtts ?? 0) >= 55 && (away.venueBtts ?? 0) >= 55
    : (home.under25 ?? 0) >= 55 || (away.under25 ?? 0) >= 55 || (home.avgGoals ?? 99) < 2.3;
  const charVsPpg =
    home.character != null && away.character != null && home.ppg != null && away.ppg != null
    && ((home.character.n < away.character.n && home.ppg < away.ppg)
      || (away.character.n < home.character.n && away.ppg < home.ppg));
  const avgContrast = home.avgGoals != null && away.avgGoals != null
    && Math.abs(home.avgGoals - away.avgGoals) >= 0.5;

  return [
    {
      id: 'hid_big_odds',
      label: 'Hidden · big odds on objective',
      ok: bigOdds && statsLean,
      detail: price != null
        ? `price ${price.toFixed(2)} · stats lean ${statsLean ? 'yes' : 'no'}`
        : 'odds pending · board ready when prices load',
    },
    {
      id: 'hid_char_ppg',
      label: 'Hidden · character vs PPG mismatch',
      ok: charVsPpg,
      detail: `chars #${home.character?.n ?? '—'}×#${away.character?.n ?? '—'} · PPG H ${fmtAvg(home.ppg)} · A ${fmtAvg(away.ppg)}`,
    },
    {
      id: 'hid_avg_contrast',
      label: 'Hidden · low AVG vs high AVG texture',
      ok: avgContrast,
      detail: `AVG H ${fmtAvg(home.avgGoals)} · A ${fmtAvg(away.avgGoals)}`,
    },
  ];
}

function buildGroupSingleCalls(
  home: SideSnapshot,
  away: SideSnapshot,
  approach: GoalsApproach,
  letter: StrategyLetter | null,
): ToolFlag[] {
  const goalsUp = approach === 'up';
  const sideHit = (s: SideSnapshot) => {
    let n = 0;
    if (goalsUp ? (s.venueBtts ?? 0) >= 55 : (s.venueBtts ?? 100) < 50) n += 1;
    if (goalsUp ? (s.scAvg ?? 0) >= 1 : (s.scAvg ?? 99) < 1.2) n += 1;
    if (goalsUp ? (s.last5ScPct ?? 0) >= 60 || (s.last5Btts ?? 0) >= 60 : (s.last5Btts ?? 100) < 50) n += 1;
    if (s.character != null) n += 1;
    return n;
  };
  const t1 = sideHit(home);
  const t2 = sideHit(away);
  return [
    {
      id: 'gs_group',
      label: 'Group strategy call · both sides favour',
      ok: t1 >= 1 && t2 >= 1,
      detail: `T1 ${t1} · T2 ${t2}${letter ? ` · letter ${letter}` : ''}`,
    },
    {
      id: 'gs_single_home',
      label: 'Single call · Home (T1)',
      ok: t1 >= 1 && t2 < 1,
      detail: `${home.team} · ${t1} conditions`,
    },
    {
      id: 'gs_single_away',
      label: 'Single call · Away (T2)',
      ok: t2 >= 1 && t1 < 1,
      detail: `${away.team} · ${t2} conditions`,
    },
  ];
}

function buildSyncBookies(
  home: SideSnapshot,
  away: SideSnapshot,
  approach: GoalsApproach,
  odds: unknown,
): ToolFlag[] {
  const goalsUp = approach === 'up';
  const homeWin = digMarketPrice(odds, ['ft_result', '1x2', 'match_result', 'full_time', 'ft'], ['home', '1', 'Home', 'home_win']);
  const awayWin = digMarketPrice(odds, ['ft_result', '1x2', 'match_result', 'full_time', 'ft'], ['away', '2', 'Away', 'away_win']);
  const homeStronger = (home.ppg ?? 0) > (away.ppg ?? 0) + 0.1;
  const awayStronger = (away.ppg ?? 0) > (home.ppg ?? 0) + 0.1;
  const priced = homeWin != null && awayWin != null;
  const bookieAgrees = priced
    && ((homeStronger && homeWin < awayWin) || (awayStronger && awayWin < homeWin)
      || (!homeStronger && !awayStronger && Math.abs(homeWin - awayWin) < 0.35));
  const bttsYes = digMarketPrice(odds, ['btts', 'btts_yes', 'both_teams_to_score', 'ft_btts'], ['yes', 'Yes', 'y']);
  const statsBtts = ((home.venueBtts ?? 0) + (away.venueBtts ?? 0)) / 2;
  const marketBalanced = bttsYes != null && (
    goalsUp
      ? (statsBtts >= 55 && bttsYes <= 2.05) || (statsBtts < 50 && bttsYes >= 2.1)
      : (statsBtts < 50 && bttsYes >= 1.9) || (statsBtts >= 55 && bttsYes <= 1.85)
  );

  return [
    {
      id: 'sync_1x2',
      label: 'Sync bookies · 1X2 balances PPG / strength',
      ok: bookieAgrees === true,
      detail: priced
        ? `1X2 H ${homeWin!.toFixed(2)} · A ${awayWin!.toFixed(2)} · PPG H ${fmtAvg(home.ppg)} · A ${fmtAvg(away.ppg)} · ${bookieAgrees ? 'balanced' : 'off'}`
        : 'odds pending · sync when 1X2 loads',
    },
    {
      id: 'sync_objective',
      label: 'Sync bookies · objective market vs stats lean',
      ok: marketBalanced === true,
      detail: bttsYes != null
        ? `BTTS Yes ${bttsYes.toFixed(2)} · venue mean ${Math.round(statsBtts)}%`
        : 'objective price pending',
    },
  ];
}

/** Net worth · assets (favour strategy) − liabilities (against). */
function buildNetWorth(
  home: SideSnapshot,
  away: SideSnapshot,
  approach: GoalsApproach,
  letter: StrategyLetter | null,
): ToolFlag[] {
  const goalsUp = approach === 'up';
  const assets: string[] = [];
  const liabilities: string[] = [];
  const push = (ok: boolean, bag: string[], label: string) => { if (ok) bag.push(label); };

  push(goalsUp ? (home.venueBtts ?? 0) >= 55 : (home.venueBtts ?? 100) < 50, assets, 'Home venue');
  push(goalsUp ? (away.venueBtts ?? 0) >= 55 : (away.venueBtts ?? 100) < 50, assets, 'Away venue');
  push(goalsUp ? (home.scAvg ?? 0) >= 1 && (away.scAvg ?? 0) >= 1 : (home.scAvg ?? 99) < 1.2 || (away.scAvg ?? 99) < 1.2, assets, 'Sc trigger');
  push(goalsUp
    ? letter === 'A' || letter === 'B' || letter === 'C'
    : letter === 'E' || letter === 'F' || letter === 'D', assets, 'Letter');
  push(goalsUp
    ? (home.avgGoals ?? 0) >= 2.6 || (away.avgGoals ?? 0) >= 2.6
    : (home.avgGoals ?? 99) < 2.3 || (away.avgGoals ?? 99) < 2.3, assets, 'AVG lean');
  push((home.last5Btts ?? 0) >= 60 || (away.last5Btts ?? 0) >= 60 || (home.last5ScPct ?? 0) >= 60, assets, 'Last 5');

  push((home.csPct ?? 0) >= 40 || (away.csPct ?? 0) >= 40, liabilities, 'CS high');
  push((home.ftsPct ?? 0) >= 40 || (away.ftsPct ?? 0) >= 40, liabilities, 'FTS high');
  push(goalsUp && ((home.avgGoals ?? 99) < 2.2 || (away.avgGoals ?? 99) < 2.2), liabilities, 'Low AVG vs ↑');
  push(!goalsUp && ((home.avgGoals ?? 0) >= 2.8 || (away.avgGoals ?? 0) >= 2.8), liabilities, 'High AVG vs ↓');
  push(goalsUp && (letter === 'E' || letter === 'F'), liabilities, 'Letter against ↑');
  push(!goalsUp && (letter === 'A' || letter === 'B'), liabilities, 'Letter against ↓');

  const a = assets.length;
  const l = liabilities.length;
  const net = a - l;
  return [
    {
      id: 'nw_assets',
      label: `Assets · ${a}`,
      ok: a > 0,
      detail: assets.length ? assets.join(' · ') : 'none',
    },
    {
      id: 'nw_liabilities',
      label: `Liabilities · ${l}`,
      ok: l > 0,
      detail: liabilities.length ? liabilities.join(' · ') : 'none',
    },
    {
      id: 'nw_balance',
      label: `Net worth · ${net >= 0 ? '+' : ''}${net}`,
      ok: net > 0,
      detail: `assets ${a} − liabilities ${l} · ${net > 0 ? 'positive call' : net === 0 ? 'flat' : 'negative call'}`,
    },
  ];
}

/**
 * 4 separation methods · both sides vs objective:
 * 1 Difference grade · 2 Top tier · 3 Within the league (T/L) · 4 Amongst leagues (T/LL)
 */
function buildFourSeparations(
  home: SideSnapshot,
  away: SideSnapshot,
  approach: GoalsApproach,
  left: LeftToolsBoard | null,
): ToolFlag[] {
  const goalsUp = approach === 'up';
  const hVal = goalsUp ? home.venueBtts : home.under25 ?? (home.avgGoals != null ? Math.max(0, 100 - home.avgGoals * 25) : null);
  const aVal = goalsUp ? away.venueBtts : away.under25 ?? (away.avgGoals != null ? Math.max(0, 100 - away.avgGoals * 25) : null);
  const gap = hVal != null && aVal != null ? Math.abs(hVal - aVal) : null;
  const band = gap == null ? '—' : differenceDaBand(gap);
  const diffOk = gap != null && (band === 'da' || band === 'lean');
  const topBoth = goalsUp
    ? topTierPct(home.venueBtts) && topTierPct(away.venueBtts)
    : ((home.under25 ?? 0) >= 60 || topTierPct(home.under25)) && ((away.under25 ?? 0) >= 60 || topTierPct(away.under25));
  const topEither = goalsUp
    ? topTierPct(home.venueBtts) || topTierPct(away.venueBtts)
    : (home.under25 ?? 0) >= 60 || (away.under25 ?? 0) >= 60;
  const tlHome = left?.pegReads?.homeTl.normal;
  const tlAway = left?.pegReads?.awayTl.normal;
  const withinLeague = !!(tlHome?.position || tlAway?.position);
  const withinSep =
    tlHome?.m2Tier != null && tlAway?.m2Tier != null && tlHome.m2Tier !== tlAway.m2Tier;
  const tllHome = left?.pegReads?.homeTll?.normal;
  const tllAway = left?.pegReads?.awayTll?.normal;
  const amongst = !!(tllHome?.position || tllAway?.position);
  const amongstSep =
    tllHome?.m2Tier != null && tllAway?.m2Tier != null && tllHome.m2Tier !== tllAway.m2Tier;

  return [
    {
      id: 'sep_diff',
      label: '1 · Difference grade · Home vs Away',
      ok: diffOk,
      detail: `Δ${gap == null ? '—' : Math.round(gap)} · ${band}`,
    },
    {
      id: 'sep_top',
      label: '2 · Top tier · both in relation with objective',
      ok: topBoth || topEither,
      detail: goalsUp
        ? `venue BTTS H ${fmtPct(home.venueBtts)} · A ${fmtPct(away.venueBtts)}${topBoth ? ' · both top' : ' · one top'}`
        : `U2.5 H ${fmtPct(home.under25)} · A ${fmtPct(away.under25)}`,
    },
    {
      id: 'sep_tl',
      label: '3 · Within the league · T/L',
      ok: withinLeague && (withinSep || diffOk),
      detail: withinLeague
        ? `H ${tlHome?.position ?? '—'} ${tlHome?.m2Tier ?? ''} · A ${tlAway?.position ?? '—'} ${tlAway?.m2Tier ?? ''}`
        : 'T/L pending · open detail',
    },
    {
      id: 'sep_tll',
      label: '4 · Amongst leagues · T/LL',
      ok: amongst && (amongstSep || diffOk),
      detail: amongst
        ? `H ${tllHome?.position ?? '—'} ${tllHome?.m2Tier ?? ''} · A ${tllAway?.position ?? '—'} ${tllAway?.m2Tier ?? ''}`
        : 'T/LL fills when world bundles load',
    },
  ];
}

function buildRight(
  home: SideSnapshot,
  away: SideSnapshot,
  approach: GoalsApproach,
  letter: StrategyLetter | null,
  left: LeftToolsBoard | null,
  odds?: unknown,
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

  const lessGoalsFactors = buildLessGoalsFactors(home, away, letter);
  const characterMixFactors = buildCharacterMixFactors(home, away, letter);
  const moreGoalsConcoctions = buildMoreGoalsConcoctions(home, away);
  const concoctionDa = buildConcoctionDa(home, away, left);
  const scarcityAgent = buildScarcityAgent(home, away, letter, approach);
  const clearObjective = buildClearObjective(home, away, letter, approach);
  const strategyImpact = buildStrategyImpact(home, away, letter, approach);
  const teamCounting = buildTeamCounting(home, away, letter, approach, { concoction, trigger });
  const scoringCharacters = buildScoringCharacters(home, away);
  const pegImportance = buildPegImportance();
  const hiddenThings = buildHiddenThings(home, away, approach, odds);
  const groupSingleCalls = buildGroupSingleCalls(home, away, approach, letter);
  const syncBookies = buildSyncBookies(home, away, approach, odds);
  const netWorth = buildNetWorth(home, away, approach, letter);
  const fourSeparations = buildFourSeparations(home, away, approach, left);

  const partial = {
    enhanced, concoction, trigger, allowing, hunger, scarcity, limiting, colourVerification,
    lessGoalsFactors, characterMixFactors, moreGoalsConcoctions, concoctionDa,
    scarcityAgent, clearObjective, strategyImpact,
    teamCounting, scoringCharacters, pegImportance,
    hiddenThings, groupSingleCalls, syncBookies, netWorth, fourSeparations,
  };
  const factorLedger = buildFactorLedger(partial);

  return {
    ...partial,
    abundanceAgent: lessGoalsFactors,
    factorLedger,
  };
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

  // Factor boards + T1/T2 counting — live hits on the register.
  const less = countOk(right.lessGoalsFactors);
  const cm = countOk(right.characterMixFactors);
  const mgc = countOk(right.moreGoalsConcoctions);
  const cda = countOk(right.concoctionDa);
  const sca = countOk(right.scarcityAgent);
  const obj = countOk(right.clearObjective);
  const cnt = countOk(right.teamCounting);
  const sch = countOk(right.scoringCharacters);
  const imp = countOk(right.strategyImpact);
  const hid = countOk(right.hiddenThings);
  const gs = countOk(right.groupSingleCalls);
  const sync = countOk(right.syncBookies);
  const nw = countOk(right.netWorth);
  const sep = countOk(right.fourSeparations);
  hits += less.hits + cm.hits + mgc.hits + cda.hits + sca.hits + obj.hits + cnt.hits + sch.hits
    + imp.hits + hid.hits + gs.hits + sync.hits + nw.hits + sep.hits;
  possible += less.possible + cm.possible + mgc.possible + cda.possible + sca.possible + obj.possible
    + cnt.possible + sch.possible + imp.possible + hid.possible + gs.possible + sync.possible
    + nw.possible + sep.possible;

  return {
    approach,
    label: approach === 'up' ? 'Register · goals ↑' : 'Register · goals ↓',
    note: approach === 'up'
      ? `More goals — Scoring ${scoring.points}/4 · Char mix ${cm.hits}/${cm.possible} · Less factors ${less.hits}/${less.possible} · Net ${nw.hits}/${nw.possible}.`
      : `Less goals — Scoring ${scoring.points}/4 · Less factors ${less.hits}/${less.possible} · Scarcity ${sca.hits}/${sca.possible} · Net ${nw.hits}/${nw.possible}.`,
    hits,
    possible,
    scoring,
  };
}

/** Score allocatable factor points when a factor is present on the fixture. */
export function scoreFactorPoints(
  right: RightStrategyBoard,
  weights: FactorWeights,
): FactorPointsScore {
  const byId = new Map<string, ToolFlag>();
  for (const f of [
    ...right.lessGoalsFactors,
    ...right.characterMixFactors,
    ...right.moreGoalsConcoctions,
  ]) {
    byId.set(f.id, f);
  }
  const items: FactorPointHit[] = ALL_FACTOR_POINTS.map((def) => {
    const flag = byId.get(def.id);
    const weight = weights[def.id] ?? 0;
    const ok = flag?.ok === true;
    return {
      id: def.id,
      label: def.label,
      callSide: def.callSide,
      weight,
      ok,
      earned: ok ? weight : 0,
      detail: flag?.detail ?? '—',
    };
  });
  const present = items.filter((i) => i.ok).map((i) => i.id);
  const lessItems = items.filter((i) => i.callSide === 'less');
  const moreItems = items.filter((i) => i.callSide === 'more');
  const lessEarned = round1(lessItems.reduce((s, i) => s + i.earned, 0));
  const moreEarned = round1(moreItems.reduce((s, i) => s + i.earned, 0));
  const lessMax = round1(lessItems.reduce((s, i) => s + i.weight, 0));
  const moreMax = round1(moreItems.reduce((s, i) => s + i.weight, 0));
  return {
    items,
    present,
    lessEarned,
    lessMax,
    moreEarned,
    moreMax,
    earned: round1(lessEarned + moreEarned),
    max: round1(lessMax + moreMax),
  };
}

function emptyFactorPoints(): FactorPointsScore {
  return {
    items: [],
    present: [],
    lessEarned: 0, lessMax: 0,
    moreEarned: 0, moreMax: 0,
    earned: 0, max: 0,
  };
}

/** Combine Strong I–VII grades with weighted more/less factor points. */
export function buildHolisticSkeleton(
  right: RightStrategyBoard,
  groups: GroupScore[],
  gradeMax: number,
  approach: GoalsApproach,
  factorPoints: FactorPointsScore,
): HolisticSkeleton {
  const lessFb = [
    ...right.lessGoalsFactors,
    ...right.scarcityAgent,
  ];
  const moreFb = [
    ...right.characterMixFactors,
    ...right.moreGoalsConcoctions,
    ...right.concoctionDa,
  ];
  const less = countOk(lessFb);
  const more = countOk(moreFb);
  const gradeEarned = round1(groups.reduce((s, g) => s + g.earned, 0));
  const leanMargin = more.hits - less.hits;
  const lean: FactorCallSide | 'level' =
    leanMargin > 0 ? 'more' : leanMargin < 0 ? 'less' : 'level';
  const factorEarned = approach === 'up' ? factorPoints.moreEarned : factorPoints.lessEarned;
  const factorMax = approach === 'up' ? factorPoints.moreMax : factorPoints.lessMax;
  const combinedTotal = round1(gradeEarned + factorEarned);
  const combinedMax = round1(gradeMax + factorMax);
  const gradePct = gradeMax > 0 ? (100 * gradeEarned) / gradeMax : 0;
  const factorPct = factorMax > 0 ? (100 * factorEarned) / factorMax : 0;
  const agree =
    (approach === 'up' && lean === 'more') || (approach === 'down' && lean === 'less');
  const clash = (approach === 'up' && lean === 'less') || (approach === 'down' && lean === 'more');
  let score = round1(0.55 * gradePct + 0.45 * factorPct);
  if (agree) score = Math.min(100, round1(score + 5));
  if (clash) score = Math.max(0, round1(score - 8));
  const prediction = lean === 'more'
    ? 'Holistic · more goals lean (abundance factors lead)'
    : lean === 'less'
      ? 'Holistic · less goals lean (less-goal factors lead)'
      : 'Holistic · level · more and less factors balanced';
  const presentN = factorPoints.present.length;
  return {
    lessGoalsHits: less.hits,
    lessGoalsPossible: less.possible,
    moreGoalsHits: more.hits,
    moreGoalsPossible: more.possible,
    factorEarned,
    factorMax,
    gradeEarned,
    gradeMax,
    combinedTotal,
    combinedMax,
    lean,
    leanMargin,
    score,
    prediction,
    detail: `Combined ${combinedTotal}/${combinedMax} · Grades ${gradeEarned}/${gradeMax} · Factors ${factorEarned}/${factorMax} (${presentN} present) · More pts ${factorPoints.moreEarned}/${factorPoints.moreMax} · Less pts ${factorPoints.lessEarned}/${factorPoints.lessMax}${agree ? ' · agree' : clash ? ' · clash' : ''}`,
  };
}

function emptyHolistic(): HolisticSkeleton {
  return {
    lessGoalsHits: 0, lessGoalsPossible: 0,
    moreGoalsHits: 0, moreGoalsPossible: 0,
    factorEarned: 0, factorMax: 0,
    gradeEarned: 0, gradeMax: 0,
    combinedTotal: 0, combinedMax: 0,
    lean: 'level', leanMargin: 0, score: 0,
    prediction: 'gated',
    detail: 'gated out',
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
      { id: 'da_venue_gap', label: 'DA H/A · venue BTTS gap (light)', share: 0.5, ok: (venueGap ?? 0) >= 15, detail: venueGap == null ? 'n/a' : `Δ${Math.round(venueGap)}%` },
      { id: 'da_trigger', label: 'DA Opposites · both sides trigger', share: 0.5, ok: triggerOk, detail: 'Sc/m & Conc/m ≥ 1 both sides' },
    ];
    return { groupId: 'da_power', weight, earned: earnFromHits(weight, hits), hits };
  }
  const hits: ComponentHit[] = [
    { id: 'da_ha', label: 'DA H/A lean', share: 0.4, ok: ha > 0, detail: `${ha} flag(s)` },
    { id: 'da_hf', label: 'DA 1H/2H lean', share: 0.3, ok: hf > 0, detail: `${hf} flag(s)` },
    { id: 'da_opp', label: 'DA Opposites / trigger', share: 0.3, ok: op > 0, detail: `${op} flag(s)` },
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
    daStrength: [],
    teamStrengthWeakness: [],
    pegAllocation: [],
    practical: [],
    pegReads: null,
    pegCallLines: [],
  };
}

function emptyRight(): RightStrategyBoard {
  return {
    enhanced: [], concoction: [], trigger: [], allowing: [],
    hunger: [], scarcity: [], limiting: [], colourVerification: [],
    lessGoalsFactors: [], abundanceAgent: [], characterMixFactors: [],
    moreGoalsConcoctions: [], concoctionDa: [],
    scarcityAgent: [], clearObjective: [], strategyImpact: [],
    teamCounting: [], scoringCharacters: [], pegImportance: [],
    hiddenThings: [], groupSingleCalls: [], syncBookies: [], netWorth: [], fourSeparations: [],
    factorLedger: [],
  };
}

export function measureFixture(input: MeasureFixtureInput): FixtureMeasurement {
  const market: MeasurementMarket = input.market ?? 'ft_btts';
  const preferred = MEASUREMENT_MARKETS.find((m) => m.value === market)?.preferred ?? 'BTTS Yes';
  const weights = input.weights ?? systemWeights();
  const factorWeights = input.factorWeights ?? systemFactorWeights();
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
  // Left may be empty on list (detail:false) — concoction DA still uses snapshot proxies.
  // DA strength is a Tool — always fill when eligible so Tools side can show it.
  const left = input.stats && eligible && wantDetail
    ? buildLeft(input.stats, home, away, input.competition ?? 'League', input.worldBundles)
    : emptyLeft();
  if (eligible && left.daStrength.length === 0) {
    left.daStrength = buildDaStrength(home, away);
  }
  if (eligible && left.teamStrengthWeakness.length === 0) {
    left.teamStrengthWeakness = buildTeamStrengthWeakness(home, away);
  }
  const right = eligible
    ? buildRight(home, away, approach, letter, wantDetail ? left : null, input.odds)
    : emptyRight();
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
  const factorPoints = eligible ? scoreFactorPoints(right, factorWeights) : emptyFactorPoints();
  const holistic = eligible
    ? buildHolisticSkeleton(right, groups, max, approach, factorPoints)
    : emptyHolistic();
  const combinedTotal = holistic.combinedTotal;
  const combinedMax = holistic.combinedMax;
  const strengthPct = combinedMax > 0
    ? Math.round((100 * combinedTotal) / combinedMax)
    : (max > 0 ? Math.round((total / max) * 100) : 0);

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
  if (eligible && holistic.prediction !== 'gated') {
    verdict.why = [
      holistic.prediction,
      `Factors · ${factorPoints.present.length} present · ${holistic.factorEarned}/${holistic.factorMax} pts`,
      ...verdict.why,
    ].slice(0, 4);
  }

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
    holistic,
    factorPoints,
    combinedTotal,
    combinedMax,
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
      b.measurement.combinedTotal - a.measurement.combinedTotal ||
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
