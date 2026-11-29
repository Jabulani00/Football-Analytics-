/**
 * Fixture measurement — probability checker for Strategy Builder (Skeleton).
 *
 * Sidecar scorer: reads the same league exports / character engines the Builder
 * already uses, awards component points across seven peg graders, and never
 * touches listing / evaluateStrategy sort contracts.
 *
 * Round 1 market: Full time · BTTS Yes.
 */
import type { TeamStatRow, TeamStatsExport } from '@/types/data';
import { COMPLIANCE_THRESHOLDS } from '@/utils/compliance';
import {
  MIN_GAMES_OVERALL,
  MIN_GAMES_PER_VENUE,
  bttsMix,
  characterFor,
  levelForAvgM1,
  strategyFor,
  type CharColour,
  type StatsCharacter,
  type StrategyLetter,
} from '@/utils/statsCharacters';

/* ----------------------------------------------------------------- market */

export type MeasurementMarket = 'ft_btts';
export const MEASUREMENT_MARKETS: { value: MeasurementMarket; label: string; preferred: string }[] = [
  { value: 'ft_btts', label: 'Full time · BTTS Yes', preferred: 'BTTS Yes' },
];

/** Green compliance cut-off — "65 or more" in the strategy notes. */
export const BTTS_PROB_FLOOR = COMPLIANCE_THRESHOLDS.green;

/* ----------------------------------------------------------------- peg groups */

export type PegGroupId =
  | 'league_prob'
  | 'characters'
  | 'limiting'
  | 'da_power'
  | 'enhancer'
  | 'last5'
  | 'half_relation';

export type PegGroupDef = {
  id: PegGroupId;
  /** 1 = highest importance (more default points). */
  rank: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  label: string;
  short: string;
  note: string;
};

/** Seven graders — group 1 carries the most system points, group 7 the least. */
export const PEG_GROUPS: PegGroupDef[] = [
  {
    id: 'league_prob', rank: 1, short: 'League · prob',
    label: 'League / probability core',
    note: 'Home BTTS% (home) and Away BTTS% (away) each clear the 65% floor.',
  },
  {
    id: 'characters', rank: 2, short: 'Characters',
    label: 'Characters favour BTTS',
    note: 'Sc × Conc characters and the BTTS mix / strategy letter.',
  },
  {
    id: 'limiting', rank: 3, short: 'Limiting',
    label: 'Limiting stats',
    note: 'Sc↑ / Conc↑ support BTTS; Sc↓ / FTS↑ / CS↑ suppress it.',
  },
  {
    id: 'da_power', rank: 4, short: 'DA · power',
    label: 'DA / power dynamics',
    note: 'Placeholder Round 1 — reserved for stronger/CS opponent reads.',
  },
  {
    id: 'enhancer', rank: 5, short: 'Enhancer',
    label: 'Strategy enhancer',
    note: 'Overall BTTS abundance and league-leaning support.',
  },
  {
    id: 'last5', rank: 6, short: 'Last 5',
    label: 'Recent · last 5',
    note: 'Last-5 BTTS% for both sides supports the narrative.',
  },
  {
    id: 'half_relation', rank: 7, short: '1H ↔ 2H',
    label: '1H / 2H relation',
    note: 'Half-time BTTS lean aligns with the full-time call.',
  },
];

export const PEG_GROUP_BY_ID = Object.fromEntries(PEG_GROUPS.map((g) => [g.id, g])) as Record<PegGroupId, PegGroupDef>;

/** System default weights — rank 1 → 7 pts … rank 7 → 1 pt. */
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

/* ----------------------------------------------------------------- team snapshot */

export type SideSnapshot = {
  team: string;
  teamId: number | null;
  overallMp: number | null;
  homeMp: number | null;
  awayMp: number | null;
  /** Venue-relevant BTTS% for FT BTTS: home team uses home table, away uses away. */
  venueBtts: number | null;
  overallBtts: number | null;
  last5Btts: number | null;
  htBtts: number | null;
  scAvg: number | null;
  concAvg: number | null;
  scPct: number | null;
  concPct: number | null;
  ftsPct: number | null;
  csPct: number | null;
  character: StatsCharacter | null;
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

/* ----------------------------------------------------------------- hits / groups */

export type ComponentHit = {
  id: string;
  label: string;
  /** Raw fraction of the group's weight this hit contributes (0–1). */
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

export type FixtureMeasurement = {
  market: MeasurementMarket;
  preferredMarket: string;
  home: SideSnapshot;
  away: SideSnapshot;
  homeGate: Eligibility;
  awayGate: Eligibility;
  eligible: boolean;
  groups: GroupScore[];
  total: number;
  max: number;
  /** 0–100 probability-style strength from earned / max. */
  strengthPct: number;
  strategyLetter: StrategyLetter | null;
  characterMixNote: string | null;
  topMarkets: string[];
};

export type MeasureFixtureInput = {
  homeName: string;
  homeId?: number | null;
  awayName: string;
  awayId?: number | null;
  stats: TeamStatsExport | null | undefined;
  market?: MeasurementMarket;
  weights?: PegWeights;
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

function snapshotFromStats(
  stats: TeamStatsExport,
  name: string,
  teamId: number | null | undefined,
  venue: 'home' | 'away',
): SideSnapshot {
  const overall = findRow(stats.tables['ordinary_ft_overall'], name, teamId);
  const home = findRow(stats.tables['ordinary_ft_home'], name, teamId);
  const away = findRow(stats.tables['ordinary_ft_away'], name, teamId);
  const venueRow = venue === 'home' ? home : away;
  const last5 = findRow(stats.tables['last5_ft_overall'], name, teamId);
  const ht = findRow(stats.tables['ordinary_ht_overall'], name, teamId);

  const scAvg = cellNum(overall, 'sc_avg');
  const concAvg = cellNum(overall, 'conc_avg');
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
    scAvg,
    concAvg,
    scPct: cellNum(overall, 'sc_pct'),
    concPct: cellNum(overall, 'conc_pct'),
    ftsPct: cellNum(overall, 'fts_pct'),
    csPct: cellNum(overall, 'cs_pct'),
    character,
  };
}

function emptySide(name: string, teamId?: number | null): SideSnapshot {
  return {
    team: name,
    teamId: teamId ?? null,
    overallMp: null, homeMp: null, awayMp: null,
    venueBtts: null, overallBtts: null, last5Btts: null, htBtts: null,
    scAvg: null, concAvg: null, scPct: null, concPct: null, ftsPct: null, csPct: null,
    character: null,
  };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function earnFromHits(weight: number, hits: ComponentHit[]): number {
  if (weight <= 0 || !hits.length) return 0;
  const share = hits.reduce((s, h) => s + (h.ok ? h.share : 0), 0);
  return round1(Math.min(weight, weight * Math.min(1, share)));
}

/* ----------------------------------------------------------------- group scorers (FT BTTS) */

function scoreLeagueProb(home: SideSnapshot, away: SideSnapshot, weight: number): GroupScore {
  const hits: ComponentHit[] = [
    {
      id: 'home_venue_btts',
      label: 'Home · home BTTS ≥ 65%',
      share: 0.5,
      ok: (home.venueBtts ?? 0) >= BTTS_PROB_FLOOR,
      detail: home.venueBtts == null ? 'no home BTTS%' : `home BTTS ${Math.round(home.venueBtts)}%`,
    },
    {
      id: 'away_venue_btts',
      label: 'Away · away BTTS ≥ 65%',
      share: 0.5,
      ok: (away.venueBtts ?? 0) >= BTTS_PROB_FLOOR,
      detail: away.venueBtts == null ? 'no away BTTS%' : `away BTTS ${Math.round(away.venueBtts)}%`,
    },
  ];
  return { groupId: 'league_prob', weight, earned: earnFromHits(weight, hits), hits };
}

function scoreCharacters(home: SideSnapshot, away: SideSnapshot, weight: number): GroupScore {
  const hc = home.character;
  const ac = away.character;
  const hits: ComponentHit[] = [];

  if (!hc || !ac) {
    hits.push({
      id: 'chars_missing',
      label: 'Both characters readable',
      share: 1,
      ok: false,
      detail: !hc && !ac ? 'both sides thin / no character' : !hc ? 'home character missing' : 'away character missing',
    });
    return { groupId: 'characters', weight, earned: 0, hits };
  }

  const mix = bttsMix(hc.n, ac.n);
  const letter = strategyFor(hc.colour, ac.colour);
  const greenish = (c: CharColour) => c === 'green' || c === 'middle';

  // Mix band: safe full, mid half, risky quarter — of half the weight.
  const mixShare = mix == null ? 0 : mix.band === 'safe' ? 0.5 : mix.band === 'mid' ? 0.25 : 0.1;
  hits.push({
    id: 'btts_mix',
    label: mix ? `BTTS mix grade ${mix.grade}/${mix.total} · ${mix.band}` : 'BTTS mix',
    share: 0.5,
    ok: mixShare > 0,
    detail: mix
      ? `${hc.name} (#${hc.n}) × ${ac.name} (#${ac.n})${mix.note ? ` — ${mix.note}` : ''}`
      : `${hc.name} × ${ac.name} — not on BTTS mix list`,
  });
  // Override share for partial mix credit.
  if (mix) hits[hits.length - 1] = { ...hits[hits.length - 1], share: mixShare, ok: true };

  // Strategy letter / colour abundance — other half.
  const letterShare =
    letter === 'A' ? 0.5 :
    letter === 'B' ? 0.35 :
    letter === 'C' || letter === 'D' ? 0.2 :
    0.05;
  hits.push({
    id: 'strategy_letter',
    label: `Strategy letter ${letter}`,
    share: letterShare,
    ok: letterShare > 0,
    detail: `${hc.colour} + ${ac.colour}${greenish(hc.colour) && greenish(ac.colour) ? ' · abundance lean' : ''}`,
  });

  return { groupId: 'characters', weight, earned: earnFromHits(weight, hits), hits };
}

function scoreLimiting(home: SideSnapshot, away: SideSnapshot, weight: number): GroupScore {
  const hits: ComponentHit[] = [];

  const scUp = (s: SideSnapshot) => (s.scAvg ?? 0) >= 1.5;
  const concUp = (s: SideSnapshot) => (s.concAvg ?? 0) >= 1.5;
  const scDown = (s: SideSnapshot) => s.scAvg != null && s.scAvg < 1.0;
  const ftsHigh = (s: SideSnapshot) => (s.ftsPct ?? 0) >= BTTS_PROB_FLOOR;
  const csHigh = (s: SideSnapshot) => (s.csPct ?? 0) >= BTTS_PROB_FLOOR;

  hits.push({
    id: 'sc_up_support',
    label: 'Sc↑ support (both / either)',
    share: 0.35,
    ok: scUp(home) || scUp(away),
    detail: `home Sc ${home.scAvg?.toFixed(2) ?? '—'} · away Sc ${away.scAvg?.toFixed(2) ?? '—'}`,
  });
  hits.push({
    id: 'conc_up_support',
    label: 'Conc↑ support (both / either)',
    share: 0.35,
    ok: concUp(home) || concUp(away),
    detail: `home Conc ${home.concAvg?.toFixed(2) ?? '—'} · away Conc ${away.concAvg?.toFixed(2) ?? '—'}`,
  });

  // Limiting down: withhold the remaining share when a side is suppressed.
  const limited =
    (scDown(home) && ftsHigh(home)) ||
    (scDown(away) && ftsHigh(away)) ||
    csHigh(home) ||
    csHigh(away);
  hits.push({
    id: 'not_limited_down',
    label: 'Not limited down (FTS↑ / CS↑ / Sc↓)',
    share: 0.3,
    ok: !limited,
    detail: limited
      ? 'suppressor signal present — limiting stats down'
      : 'no strong FTS / CS / Sc↓ suppressor',
  });

  return { groupId: 'limiting', weight, earned: earnFromHits(weight, hits), hits };
}

function scoreDaPower(_home: SideSnapshot, _away: SideSnapshot, weight: number): GroupScore {
  // Round 1 placeholder — keeps the peg slot visible with zero earned until PD wiring.
  return {
    groupId: 'da_power',
    weight,
    earned: 0,
    hits: [{
      id: 'da_power_pending',
      label: 'DA / power (pending)',
      share: 1,
      ok: false,
      detail: 'Round 1 placeholder — stronger / CS opponent reads land here next.',
    }],
  };
}

function scoreEnhancer(home: SideSnapshot, away: SideSnapshot, weight: number): GroupScore {
  const hits: ComponentHit[] = [
    {
      id: 'home_overall_btts',
      label: 'Home overall BTTS ≥ 55%',
      share: 0.5,
      ok: (home.overallBtts ?? 0) >= 55,
      detail: home.overallBtts == null ? 'no overall BTTS%' : `overall BTTS ${Math.round(home.overallBtts)}%`,
    },
    {
      id: 'away_overall_btts',
      label: 'Away overall BTTS ≥ 55%',
      share: 0.5,
      ok: (away.overallBtts ?? 0) >= 55,
      detail: away.overallBtts == null ? 'no overall BTTS%' : `overall BTTS ${Math.round(away.overallBtts)}%`,
    },
  ];
  return { groupId: 'enhancer', weight, earned: earnFromHits(weight, hits), hits };
}

function scoreLast5(home: SideSnapshot, away: SideSnapshot, weight: number): GroupScore {
  const hits: ComponentHit[] = [
    {
      id: 'home_last5_btts',
      label: 'Home last-5 BTTS ≥ 60%',
      share: 0.5,
      ok: (home.last5Btts ?? 0) >= 60,
      detail: home.last5Btts == null ? 'no last-5 BTTS%' : `last-5 BTTS ${Math.round(home.last5Btts)}%`,
    },
    {
      id: 'away_last5_btts',
      label: 'Away last-5 BTTS ≥ 60%',
      share: 0.5,
      ok: (away.last5Btts ?? 0) >= 60,
      detail: away.last5Btts == null ? 'no last-5 BTTS%' : `last-5 BTTS ${Math.round(away.last5Btts)}%`,
    },
  ];
  return { groupId: 'last5', weight, earned: earnFromHits(weight, hits), hits };
}

function scoreHalfRelation(home: SideSnapshot, away: SideSnapshot, weight: number): GroupScore {
  const hits: ComponentHit[] = [
    {
      id: 'home_ht_btts',
      label: 'Home 1H BTTS ≥ 40%',
      share: 0.5,
      ok: (home.htBtts ?? 0) >= 40,
      detail: home.htBtts == null ? 'no 1H BTTS%' : `1H BTTS ${Math.round(home.htBtts)}%`,
    },
    {
      id: 'away_ht_btts',
      label: 'Away 1H BTTS ≥ 40%',
      share: 0.5,
      ok: (away.htBtts ?? 0) >= 40,
      detail: away.htBtts == null ? 'no 1H BTTS%' : `1H BTTS ${Math.round(away.htBtts)}%`,
    },
  ];
  return { groupId: 'half_relation', weight, earned: earnFromHits(weight, hits), hits };
}

const GROUP_SCORERS: Record<PegGroupId, (h: SideSnapshot, a: SideSnapshot, w: number) => GroupScore> = {
  league_prob: scoreLeagueProb,
  characters: scoreCharacters,
  limiting: scoreLimiting,
  da_power: scoreDaPower,
  enhancer: scoreEnhancer,
  last5: scoreLast5,
  half_relation: scoreHalfRelation,
};

/* ----------------------------------------------------------------- public API */

export function measureFixture(input: MeasureFixtureInput): FixtureMeasurement {
  const market: MeasurementMarket = input.market ?? 'ft_btts';
  const preferred = MEASUREMENT_MARKETS.find((m) => m.value === market)?.preferred ?? 'BTTS Yes';
  const weights = input.weights ?? systemWeights();

  const home = input.stats
    ? snapshotFromStats(input.stats, input.homeName, input.homeId, 'home')
    : emptySide(input.homeName, input.homeId);
  const away = input.stats
    ? snapshotFromStats(input.stats, input.awayName, input.awayId, 'away')
    : emptySide(input.awayName, input.awayId);

  const homeGate = eligibilityOf(home);
  const awayGate = eligibilityOf(away);
  const eligible = homeGate.ok && awayGate.ok && !!input.stats;

  const groups = PEG_GROUPS.map((g) => {
    const w = weights[g.id] ?? 0;
    if (!eligible) {
      return {
        groupId: g.id,
        weight: w,
        earned: 0,
        hits: [{
          id: 'gate_block',
          label: 'Eligibility gate',
          share: 1,
          ok: false,
          detail: !input.stats
            ? 'no league export'
            : [...homeGate.reasons.map((r) => `home ${r}`), ...awayGate.reasons.map((r) => `away ${r}`)].join('; ') || 'ineligible',
        }],
      } satisfies GroupScore;
    }
    return GROUP_SCORERS[g.id](home, away, w);
  });

  const total = round1(groups.reduce((s, g) => s + g.earned, 0));
  const max = maxPoints(weights);
  const strengthPct = max > 0 ? Math.round((total / max) * 100) : 0;

  const letter = home.character && away.character
    ? strategyFor(home.character.colour, away.character.colour)
    : null;
  const mix = home.character && away.character
    ? bttsMix(home.character.n, away.character.n)
    : null;

  const topMarkets = [preferred];
  if ((home.overallBtts ?? 0) >= 55 && (away.overallBtts ?? 0) >= 55) topMarkets.push('Over 2.5');
  if (mix?.band === 'safe') topMarkets.push('BTTS & Over 2.5');

  return {
    market,
    preferredMarket: preferred,
    home,
    away,
    homeGate,
    awayGate,
    eligible,
    groups,
    total,
    max,
    strengthPct,
    strategyLetter: letter,
    characterMixNote: mix
      ? `BTTS mix ${mix.grade}/${mix.total} · ${mix.band}${mix.note ? ` — ${mix.note}` : ''}`
      : home.character && away.character
        ? `${home.character.name} × ${away.character.name}`
        : null,
    topMarkets: [...new Set(topMarkets)].slice(0, 3),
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
