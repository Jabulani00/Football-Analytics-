/**
 * Peg allocation — M1 / M2 separation for T/L (within league) and T/LL (all
 * leagues in one pot), Normal stats and DA (Home − Away difference).
 *
 * Terminology from Sipho Odds notes — kept intact:
 *   M1 · 60–100% up · 40–59.9% (M) · 0–39.9% down
 *   M2 · divide table by 3 · Top tier / Middle tier / Bottom tier
 *   T/L · one league · T/LL · all active leagues one pot
 *   DA · Home − Away = difference · + Home dominant · − Away dominant · 0 not DA
 *   PEG · grouping that allows the calls we want
 *
 * Pure: no network, no React. Sidecar — does not touch listing.
 */
import type { TeamStatRow, TeamStatsExport } from '@/types/data';
import { DA_MIN, NONE_DA_MAX, differenceDaBand, type DifferenceDaBand } from '@/utils/daBands';
import { BAND_MID, BAND_UP, directionOf, type Direction } from '@/utils/statsGrading';

/* ----------------------------------------------------------------- bands */

/** M1 percentage bands (notes: 60–100 up · 40–59.9 (M) · 0–39.9 down). */
export const M1_UP_MIN = BAND_UP;   // 60
export const M1_MID_MIN = BAND_MID; // 40

export type PegMethod = 'M1' | 'M2';
export type PegScope = 'T/L' | 'T/LL';
export type PegStatKind = 'Normal' | 'DA';
export type PegTier = 'Top tier' | 'Middle tier' | 'Bottom tier';
export type PegM1Band = 'up' | '(M)' | 'down';
export type DaSign = '+' | '-' | '0';
export type DaDominant = 'Home dominant' | 'Away dominant' | 'not a DA';

export function m1BandOf(value: number): PegM1Band {
  const d: Direction = directionOf(value);
  return d === 'up' ? 'up' : d === 'mid' ? '(M)' : 'down';
}

export function m1BandLabel(band: PegM1Band): string {
  if (band === 'up') return `up · ${M1_UP_MIN}–100%`;
  if (band === '(M)') return `(M) · ${M1_MID_MIN}–${M1_UP_MIN - 0.1}%`;
  return `down · 0–${M1_MID_MIN - 0.1}%`;
}

/** M2 · equal thirds of a ranked list (1-based rank). */
export function m2TierOf(rank: number, total: number): PegTier {
  if (total <= 0) return 'Middle tier';
  const third = total / 3;
  if (rank <= Math.ceil(third)) return 'Top tier';
  if (rank <= Math.ceil(2 * third)) return 'Middle tier';
  return 'Bottom tier';
}

/** Map M1 band → Peg tier wording used in calls. */
export function m1BandToTier(band: PegM1Band): PegTier {
  if (band === 'up') return 'Top tier';
  if (band === '(M)') return 'Middle tier';
  return 'Bottom tier';
}

/* ----------------------------------------------------------------- DA sign */

export type DaDiff = {
  /** Home − Away (signed). */
  difference: number;
  /** |Home − Away| for ranking big → small. */
  magnitude: number;
  sign: DaSign;
  dominant: DaDominant;
  band: DifferenceDaBand;
  /** True when abs gap clears DA_MIN (25). */
  isDA: boolean;
};

export function daFromHomeAway(home: number, away: number): DaDiff {
  const difference = home - away;
  const magnitude = Math.abs(difference);
  const band = differenceDaBand(magnitude);
  let sign: DaSign = '0';
  let dominant: DaDominant = 'not a DA';
  if (magnitude === 0 || band === 'none') {
    sign = '0';
    dominant = 'not a DA';
  } else if (difference > 0) {
    sign = '+';
    dominant = 'Home dominant';
  } else {
    sign = '-';
    dominant = 'Away dominant';
  }
  return { difference, magnitude, sign, dominant, band, isDA: band === 'da' };
}

/**
 * DA limits for Home & Away (notes).
 * abs ≤ 15 → 0 not a DA
 * abs ≥ 25 → full DA with sign
 * lean (16–24) → keep sign for Home/Away lists, isDA false
 */
export function daStrict(home: number, away: number): DaDiff {
  const d = daFromHomeAway(home, away);
  if (d.magnitude <= NONE_DA_MAX) {
    return { ...d, sign: '0', dominant: 'not a DA', isDA: false, band: 'none' };
  }
  if (d.magnitude >= DA_MIN) {
    return { ...d, isDA: true, band: 'da' };
  }
  return { ...d, isDA: false, band: 'lean' };
}

/* ----------------------------------------------------------------- ranking */

export type RankedEntry = {
  team: string;
  teamId: number | null;
  competition: string;
  value: number;
  rank: number;
  total: number;
  /** e.g. 6/16 or 8/200 */
  position: string;
  m1Band: PegM1Band;
  m2Tier: PegTier;
};

export type DaRankedEntry = RankedEntry & {
  homeValue: number;
  awayValue: number;
  da: DaDiff;
};

function cellNum(row: TeamStatRow, key: string): number | null {
  const v = row[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function teamName(row: TeamStatRow): string {
  return String(row.team_name);
}

function teamIdOf(row: TeamStatRow): number | null {
  const id = row.team_id;
  return typeof id === 'number' && Number.isFinite(id) ? id : null;
}

function positionOf(rank: number, total: number): string {
  return `${rank}/${total}`;
}

/**
 * Normal stats · arrange big value at top & small at bottom · apply M1 + M2.
 * Scope label is T/L or T/LL depending on caller pot.
 */
export function allocateNormalRanks(
  rows: { team: string; teamId: number | null; competition: string; value: number }[],
): RankedEntry[] {
  const sorted = [...rows].sort((a, b) => b.value - a.value || a.team.localeCompare(b.team));
  const total = sorted.length;
  return sorted.map((r, i) => {
    const rank = i + 1;
    const m1Band = m1BandOf(r.value);
    return {
      ...r,
      rank,
      total,
      position: positionOf(rank, total),
      m1Band,
      m2Tier: m2TierOf(rank, total),
    };
  });
}

/**
 * DA · Home − Away = difference · arrange by |difference| big → small.
 * Split into Home dominant / Away dominant lists by sign.
 */
export function allocateDaRanks(
  rows: { team: string; teamId: number | null; competition: string; homeValue: number; awayValue: number }[],
): { all: DaRankedEntry[]; homeDominant: DaRankedEntry[]; awayDominant: DaRankedEntry[] } {
  const withDa = rows.map((r) => {
    const da = daStrict(r.homeValue, r.awayValue);
    return { ...r, value: da.magnitude, da };
  });
  const sorted = [...withDa].sort((a, b) => b.value - a.value || a.team.localeCompare(b.team));
  const total = sorted.length;
  const all: DaRankedEntry[] = sorted.map((r, i) => {
    const rank = i + 1;
    return {
      team: r.team,
      teamId: r.teamId,
      competition: r.competition,
      value: r.value,
      homeValue: r.homeValue,
      awayValue: r.awayValue,
      da: r.da,
      rank,
      total,
      position: positionOf(rank, total),
      m1Band: m1BandOf(r.value), // magnitude band on the gap %
      m2Tier: m2TierOf(rank, total),
    };
  });
  const homeDominant = all.filter((r) => r.da.sign === '+');
  const awayDominant = all.filter((r) => r.da.sign === '-');
  // Re-number within each dominant list (notes: 8/total home dominant)
  const renumber = (list: DaRankedEntry[]) =>
    list.map((r, i) => ({
      ...r,
      rank: i + 1,
      total: list.length,
      position: positionOf(i + 1, list.length),
    }));
  return {
    all,
    homeDominant: renumber(homeDominant),
    awayDominant: renumber(awayDominant),
  };
}

/* ----------------------------------------------------------------- read from export */

export type LeagueStatSlice = {
  competition: string;
  rows: { team: string; teamId: number | null; value: number }[];
  homeAway: { team: string; teamId: number | null; homeValue: number; awayValue: number }[];
};

export function sliceLeagueStat(
  stats: TeamStatsExport,
  competition: string,
  statKey: string,
  opts?: { overallTable?: string; homeTable?: string; awayTable?: string; minSample?: number },
): LeagueStatSlice {
  const overallKey = opts?.overallTable ?? 'ordinary_ft_overall';
  const homeKey = opts?.homeTable ?? 'ordinary_ft_home';
  const awayKey = opts?.awayTable ?? 'ordinary_ft_away';
  const minSample = opts?.minSample ?? 8;
  const overall = stats.tables[overallKey] ?? [];
  const homeMap = new Map((stats.tables[homeKey] ?? []).map((r) => [String(r.team_name).trim().toLowerCase(), r]));
  const awayMap = new Map((stats.tables[awayKey] ?? []).map((r) => [String(r.team_name).trim().toLowerCase(), r]));

  const rows: LeagueStatSlice['rows'] = [];
  const homeAway: LeagueStatSlice['homeAway'] = [];
  for (const r of overall) {
    const v = cellNum(r, statKey);
    const sample = cellNum(r, 'sample_size') ?? 0;
    if (v == null || sample < minSample) continue;
    const team = teamName(r);
    const tid = teamIdOf(r);
    rows.push({ team, teamId: tid, value: v });
    const key = team.trim().toLowerCase();
    const h = homeMap.get(key);
    const a = awayMap.get(key);
    const hv = h ? cellNum(h, statKey) : null;
    const av = a ? cellNum(a, statKey) : null;
    const hs = h ? cellNum(h, 'sample_size') ?? 0 : 0;
    const as = a ? cellNum(a, 'sample_size') ?? 0 : 0;
    if (hv != null && av != null && hs >= 4 && as >= 4) {
      homeAway.push({ team, teamId: tid, homeValue: hv, awayValue: av });
    }
  }
  return { competition, rows, homeAway };
}

export type TeamAllocationRead = {
  method: PegMethod;
  scope: PegScope;
  kind: PegStatKind;
  statKey: string;
  statLabel: string;
  /** Position in pot e.g. 6/16 */
  position: string | null;
  m1Band: PegM1Band | null;
  m2Tier: PegTier | null;
  value: number | null;
  /** DA only */
  da: DaDiff | null;
  detail: string;
};

/**
 * Pick one team's Normal + DA allocation inside a league (T/L) for a % stat.
 */
export function teamAllocationInLeague(
  stats: TeamStatsExport,
  competition: string,
  team: string,
  teamId: number | null | undefined,
  statKey: string,
  statLabel: string,
): { normal: TeamAllocationRead; da: TeamAllocationRead } {
  const slice = sliceLeagueStat(stats, competition, statKey);
  const normalRanks = allocateNormalRanks(
    slice.rows.map((r) => ({ ...r, competition })),
  );
  const key = team.trim().toLowerCase();
  const byId = teamId != null;
  const normalHit = normalRanks.find((r) =>
    (byId && r.teamId === teamId) || r.team.trim().toLowerCase() === key,
  );

  const daPack = allocateDaRanks(
    slice.homeAway.map((r) => ({ ...r, competition })),
  );
  const daHit = daPack.all.find((r) =>
    (byId && r.teamId === teamId) || r.team.trim().toLowerCase() === key,
  );

  const normal: TeamAllocationRead = {
    method: 'M1',
    scope: 'T/L',
    kind: 'Normal',
    statKey,
    statLabel,
    position: normalHit?.position ?? null,
    m1Band: normalHit?.m1Band ?? null,
    m2Tier: normalHit?.m2Tier ?? null,
    value: normalHit?.value ?? null,
    da: null,
    detail: normalHit
      ? `T/L Normal · M1 ${normalHit.m1Band} (${m1BandLabel(normalHit.m1Band)}) · M2 ${normalHit.m2Tier} · ${normalHit.position}`
      : 'T/L Normal · no rank',
  };

  const da: TeamAllocationRead = {
    method: 'M1',
    scope: 'T/L',
    kind: 'DA',
    statKey,
    statLabel,
    position: daHit?.position ?? null,
    m1Band: daHit?.m1Band ?? null,
    m2Tier: daHit?.m2Tier ?? null,
    value: daHit?.value ?? null,
    da: daHit?.da ?? null,
    detail: daHit
      ? `T/L DA · Home−Away ${daHit.da.sign}${Math.round(daHit.da.magnitude)} · ${daHit.da.dominant} · M2 ${daHit.m2Tier} · ${daHit.position}`
      : 'T/L DA · no difference',
  };

  return { normal, da };
}

/**
 * T/LL · put all league slices in one pot · Normal + DA ranks for one team.
 */
export function teamAllocationWorld(
  slices: LeagueStatSlice[],
  competition: string,
  team: string,
  teamId: number | null | undefined,
  statKey: string,
  statLabel: string,
): { normal: TeamAllocationRead; da: TeamAllocationRead } {
  const normalRows = slices.flatMap((s) =>
    s.rows.map((r) => ({ ...r, competition: s.competition })),
  );
  const daRows = slices.flatMap((s) =>
    s.homeAway.map((r) => ({ ...r, competition: s.competition })),
  );
  const normalRanks = allocateNormalRanks(normalRows);
  const daPack = allocateDaRanks(daRows);
  const key = team.trim().toLowerCase();
  const match = (r: { team: string; teamId: number | null; competition: string }) =>
    r.competition === competition
    && ((teamId != null && r.teamId === teamId) || r.team.trim().toLowerCase() === key);

  const normalHit = normalRanks.find(match);
  const daHit = daPack.all.find(match);

  return {
    normal: {
      method: 'M1',
      scope: 'T/LL',
      kind: 'Normal',
      statKey,
      statLabel,
      position: normalHit?.position ?? null,
      m1Band: normalHit?.m1Band ?? null,
      m2Tier: normalHit?.m2Tier ?? null,
      value: normalHit?.value ?? null,
      da: null,
      detail: normalHit
        ? `T/LL Normal · M1 ${normalHit.m1Band} · M2 ${normalHit.m2Tier} · ${normalHit.position}`
        : 'T/LL Normal · no rank',
    },
    da: {
      method: 'M1',
      scope: 'T/LL',
      kind: 'DA',
      statKey,
      statLabel,
      position: daHit?.position ?? null,
      m1Band: daHit?.m1Band ?? null,
      m2Tier: daHit?.m2Tier ?? null,
      value: daHit?.value ?? null,
      da: daHit?.da ?? null,
      detail: daHit
        ? `T/LL DA · ${daHit.da.sign}${Math.round(daHit.da.magnitude)} · ${daHit.da.dominant} · ${daHit.position}`
        : 'T/LL DA · no difference',
    },
  };
}

/**
 * Practical PEG call relation — Top 200 strong / Bottom 200 weak (notes).
 * When the pot is smaller than top+bottom (T/L or thin T/LL), fall back to
 * non-overlapping thirds so strong and weak do not collide.
 */
export function callRelationFromRank(rank: number, total: number, topN = 200, bottomN = 200): 'strong call' | 'weak call' | 'mid' {
  if (total <= 0) return 'mid';
  const topCut = Math.min(topN, total);
  const bottomCut = Math.min(bottomN, total);
  if (topCut + bottomCut >= total) {
    const third = Math.max(1, Math.ceil(total / 3));
    if (rank <= third) return 'strong call';
    if (rank > total - third) return 'weak call';
    return 'mid';
  }
  if (rank <= topCut) return 'strong call';
  if (rank > total - bottomCut) return 'weak call';
  return 'mid';
}

export type PegPracticalExample = {
  id: string;
  /** Where it works: Home/Away · 1st/2nd H · Colours · Opposites */
  sector: 'Home/Away' | '1st H / 2nd H' | 'Colours' | 'Opposites';
  tool: string;
  strategy: string;
  example: string;
};

/** Fixed practical map — Strategy & scoring ↔ Tools & sections. */
export const PEG_PRACTICAL_EXAMPLES: PegPracticalExample[] = [
  {
    id: 'ha-normal',
    sector: 'Home/Away',
    tool: 'Left Tools · Normal stats (T/L · T/LL) · M1 / M2',
    strategy: 'Strategy enhanced · Peg Gr 1 League / probability',
    example: 'BTTS% Home vs Away tables ranked big→small. M1 up/(M)/down. M2 Top/Middle/Bottom tier. Position 6/16 (T/L) or 8/200 (T/LL).',
  },
  {
    id: 'ha-da',
    sector: 'Home/Away',
    tool: 'DA optimisation · Home/Away',
    strategy: 'Peg Gr 4 DA · limiting / allowing',
    example: 'Home − Away = difference. + Home dominant · − Away dominant · 0 not a DA. Separate Home dominant list & Away dominant list.',
  },
  {
    id: 'half',
    sector: '1st H / 2nd H',
    tool: 'DA optimisation · 1st H / 2nd H',
    strategy: 'Peg Gr 7 · 1H ↔ 2H relation · Rule 1 slots 3–6, 11–12',
    example: 'Same M1/M2 + T/L allocation on 1H BTTS% / 2H BTTS%. Half DA uses 1H − 2H difference with the same sign rules.',
  },
  {
    id: 'colours',
    sector: 'Colours',
    tool: 'DA optimisation · Colours · Colour verification',
    strategy: 'Character mixing · Concoction · register the Score',
    example: 'Character colour (green/middle/red) verifies abundance vs scarcity. Strategy letter A–F sits on Colour verification.',
  },
  {
    id: 'opposites',
    sector: 'Opposites',
    tool: 'DA optimisation · Opposites',
    strategy: 'trigger · allowing · Limiting stats',
    example: 'SC%↔FTS% · Conc%↔CS%. Trigger Sc/m ≥ 1 & Conc/m ≥ 1. Long Δ = DA on the pair — feeds Peg enhancer / limiting.',
  },
];
