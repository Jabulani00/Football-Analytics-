/**
 * ADVANCED training-data exporter — everything, in the app's terminology.
 *
 * One row per finished match, all features POINT-IN-TIME (only data known before
 * kickoff — no leakage):
 *   • Full form stats per side (overall + venue) — our vocabulary.
 *   • Placement / grouping / grading: live league table position, tier
 *     (green/yellow/red thirds), attack/defence rank, PPG band (UP/MID/DOWN).
 *   • Power-dynamics inputs: position gap, PPG gap, tier match-up, H2H record,
 *     momentum (last-5 vs last-10), expected-goals signals.
 *   • Odds (consensus, every market the feed carries) + de-overround implied
 *     probabilities + the feed's own model probabilities.
 *   • Targets: result, BTTS, over/under, half-time, goal counts.
 *
 * NOTE: the exact Roman combined-list grade (I–VII · A–F) and the full Power
 * Dynamics stream engine need the live whole-league export at each historical
 * date, so this reproduces their *inputs* (table placement, tier, band, gaps,
 * H2H, momentum) point-in-time instead.
 *
 * Usage:  npx tsx scripts/exportTrainingCsvAdvanced.ts [months=24] [maxPages=600] [out=../training_advanced.csv]
 */
import { writeFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const MONTHS = Number(process.argv[2] ?? 24);
const MAX_PAGES = Number(process.argv[3] ?? 600);
const OUT = process.argv[4] ?? '../training_advanced.csv';
const PER_PAGE = 250, CONCURRENCY = 6;
const WIN_OVR = 10, WIN_VEN = 6, WIN_MO = 5, MIN_OVR = 5;
const BAND_UP = 60, BAND_MID = 40;                        // app's directionOf thresholds

function proxyBase(): string {
  try {
    const m = readFileSync(resolve(__dirname, '../.env'), 'utf8').match(/^EXPO_PUBLIC_ODDALERTS_PROXY=(.+)$/m);
    if (m) return m[1].trim();
  } catch { /* ignore */ }
  return 'https://football-analytics-rose.vercel.app/oddalerts';
}
const PROXY = proxyBase();

type Odds = Record<string, Record<string, number>>;
type Prob = Record<string, number>;
type Raw = {
  id: number; unix: number; status: string;
  home_id: number | null; away_id: number | null; home_name: string; away_name: string;
  home_goals: number | null; away_goals: number | null; ht_score: string | null;
  competition_id?: number; competition_name?: string; season?: string | null;
  odds?: Odds; probability?: Prob;
};
const FINISHED = new Set(['FT', 'AET', 'PEN', 'FT_PEN', 'AWD', 'AWARDED', 'WO']);

async function fetchPage(from: number, to: number, page: number): Promise<{ rows: Raw[]; hasNext: boolean }> {
  const url = `${PROXY}?path=fixtures/between&from=${from}&to=${to}&per_page=${PER_PAGE}&page=${page}&include=odds,probability`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`page ${page}: HTTP ${res.status}`);
  const body = await res.json() as { data?: Raw[]; info?: { next_page_url?: string | null } };
  return { rows: body.data ?? [], hasNext: Boolean(body.info?.next_page_url) };
}
function parseHt(s: string | null): [number, number] | null {
  if (!s) return null; const m = s.match(/^(\d+)\s*-\s*(\d+)$/); return m ? [Number(m[1]), Number(m[2])] : null;
}
const rnd = (v: number, d = 3) => Math.round(v * 10 ** d) / 10 ** d;
const band = (pct: number) => (pct >= BAND_UP ? 1 : pct >= BAND_MID ? 0 : -1);   // UP / MID / DOWN

type Persp = { unix: number; isHome: boolean; gf: number; ga: number; htGf: number | null; htGa: number | null };

function form(hist: Persp[], n: number): Record<string, number> {
  const s = hist.slice(-n), g = s.length;
  if (!g) return { n: 0 };
  const sum = (f: (m: Persp) => number) => s.reduce((t, m) => t + f(m), 0);
  const pct = (f: (m: Persp) => boolean) => rnd((100 * s.filter(f).length) / g, 1);
  const ht = s.filter((m) => m.htGf != null && m.htGa != null);
  const htPct = (f: (m: Persp) => boolean) => (ht.length ? rnd((100 * ht.filter(f).length) / ht.length, 1) : 0);
  const pts = sum((m) => (m.gf > m.ga ? 3 : m.gf === m.ga ? 1 : 0));
  return {
    n: g, ppg: rnd(pts / g, 2),
    gf_avg: rnd(sum((m) => m.gf) / g, 2), ga_avg: rnd(sum((m) => m.ga) / g, 2), goals_avg: rnd(sum((m) => m.gf + m.ga) / g, 2),
    scored_pct: pct((m) => m.gf > 0), conceded_pct: pct((m) => m.ga > 0),
    clean_sheet_pct: pct((m) => m.ga === 0), failed_to_score_pct: pct((m) => m.gf === 0),
    btts_pct: pct((m) => m.gf > 0 && m.ga > 0),
    over_1_5_pct: pct((m) => m.gf + m.ga >= 2), over_2_5_pct: pct((m) => m.gf + m.ga >= 3), over_3_5_pct: pct((m) => m.gf + m.ga >= 4),
    under_2_5_pct: pct((m) => m.gf + m.ga <= 2),
    win_pct: pct((m) => m.gf > m.ga), draw_pct: pct((m) => m.gf === m.ga), loss_pct: pct((m) => m.gf < m.ga),
    win_2plus_pct: pct((m) => m.gf - m.ga >= 2),
    scored_1h_pct: htPct((m) => (m.htGf ?? 0) > 0), conceded_1h_pct: htPct((m) => (m.htGa ?? 0) > 0),
    scored_2h_pct: htPct((m) => m.gf - (m.htGf ?? 0) > 0), conceded_2h_pct: htPct((m) => m.ga - (m.htGa ?? 0) > 0),
    lead_ht_pct: htPct((m) => (m.htGf ?? 0) > (m.htGa ?? 0)),
  };
}

// Season league table (point-in-time) → placement / tier / grade inputs.
type TableRow = { teamId: number; pts: number; gf: number; ga: number; played: number };
function placement(table: Map<number, TableRow>, teamId: number): Record<string, number> {
  const rows = [...table.values()];
  const me = table.get(teamId);
  if (!me || rows.length < 4) return {};
  const byPts = [...rows].sort((a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga));
  const pos = byPts.findIndex((r) => r.teamId === teamId) + 1;
  const nTeams = rows.length;
  const third = Math.ceil(nTeams / 3);
  const tier = pos <= third ? 1 : pos <= 2 * third ? 2 : 3;        // 1 green · 2 yellow · 3 red
  const atkRank = [...rows].sort((a, b) => b.gf - a.gf).findIndex((r) => r.teamId === teamId) + 1;
  const defRank = [...rows].sort((a, b) => a.ga - b.ga).findIndex((r) => r.teamId === teamId) + 1;
  return {
    table_pos: pos, table_n: nTeams, table_pct: rnd(pos / nTeams, 3), table_tier: tier,
    table_ppg: rnd(me.pts / Math.max(1, me.played), 2), attack_rank: atkRank, defence_rank: defRank,
  };
}

// --- odds helpers ---
function num(o: Record<string, number> | undefined, k: string): number | '' { const v = o?.[k]; return typeof v === 'number' && v > 1 ? rnd(v, 2) : ''; }
function imp3(h: number | '', d: number | '', a: number | ''): [number | '', number | '', number | ''] {
  if (h === '' || d === '' || a === '') return ['', '', ''];
  const ih = 1 / h, id = 1 / d, ia = 1 / a, s = ih + id + ia;
  return [rnd(ih / s, 3), rnd(id / s, 3), rnd(ia / s, 3)];
}
function imp2(y: number | '', n: number | ''): number | '' { if (y === '' || n === '') return ''; const iy = 1 / y, inn = 1 / n; return rnd(iy / (iy + inn), 3); }

async function main() {
  const now = Math.floor(Date.now() / 1000), from = now - MONTHS * 30 * 24 * 3600;
  console.log(`Proxy ${PROXY}\nWindow ${MONTHS}m · ≤${MAX_PAGES} pages × ${PER_PAGE} (with odds+probability)`);

  const raw: Raw[] = []; let stop = false;
  for (let base = 1; base <= MAX_PAGES && !stop; base += CONCURRENCY) {
    const pages = Array.from({ length: Math.min(CONCURRENCY, MAX_PAGES - base + 1) }, (_, i) => base + i);
    const got = await Promise.all(pages.map(async (p) => {
      try { return await fetchPage(from, now, p); }
      catch { await new Promise((r) => setTimeout(r, 1200)); try { return await fetchPage(from, now, p); } catch { return { rows: [] as Raw[], hasNext: false }; } }
    }));
    for (const g of got) { raw.push(...g.rows); if (!g.rows.length || !g.hasNext) stop = true; }
    if (pages[0] % 60 === 1 || stop) console.log(`  …${raw.length} fixtures`);
  }
  const finished = raw.filter((f) => FINISHED.has(f.status) && f.home_goals != null && f.away_goals != null && f.home_id != null && f.away_id != null)
    .sort((a, b) => a.unix - b.unix);
  console.log(`Finished: ${finished.length}`);

  const hist = new Map<number, Persp[]>();
  const tables = new Map<string, Map<number, TableRow>>();
  const h2h = new Map<string, { homeId: number; hg: number; ag: number }[]>();
  const tableKey = (f: Raw) => `${f.competition_id ?? 0}|${f.season ?? ''}`;
  const pairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
  const push = (id: number, p: Persp) => { const l = hist.get(id) ?? []; l.push(p); hist.set(id, l); };
  const ven = (id: number, home: boolean) => (hist.get(id) ?? []).filter((m) => m.isHome === home);

  const rows: Record<string, string | number>[] = [];
  for (const f of finished) {
    const hId = f.home_id!, aId = f.away_id!, hg = f.home_goals!, ag = f.away_goals!, ht = parseHt(f.ht_score);
    const hHist = hist.get(hId) ?? [], aHist = hist.get(aId) ?? [];
    const table = tables.get(tableKey(f)) ?? new Map<number, TableRow>();

    if (hHist.length >= MIN_OVR && aHist.length >= MIN_OVR) {
      const hOvr = form(hHist, WIN_OVR), hVen = form(ven(hId, true), WIN_VEN), hMo = form(hHist, WIN_MO);
      const aOvr = form(aHist, WIN_OVR), aVen = form(ven(aId, false), WIN_VEN), aMo = form(aHist, WIN_MO);
      const hPl = placement(table, hId), aPl = placement(table, aId);
      const row: Record<string, string | number> = {
        fixture_id: f.id, date: new Date(f.unix * 1000).toISOString().slice(0, 10),
        competition_id: f.competition_id ?? '', competition: f.competition_name ?? '', season: f.season ?? '',
        home_id: hId, home_team: f.home_name, away_id: aId, away_team: f.away_name,
      };
      // form (full stat set)
      for (const [k, v] of Object.entries(hOvr)) row[`h_ovr_${k}`] = v;
      for (const [k, v] of Object.entries(hVen)) row[`h_home_${k}`] = v;
      for (const [k, v] of Object.entries(aOvr)) row[`a_ovr_${k}`] = v;
      for (const [k, v] of Object.entries(aVen)) row[`a_away_${k}`] = v;
      // placement / grouping / grading (our terminology)
      for (const [k, v] of Object.entries(hPl)) row[`h_${k}`] = v;
      for (const [k, v] of Object.entries(aPl)) row[`a_${k}`] = v;
      row.h_band_scored = band(hOvr.scored_pct ?? 0); row.h_band_over25 = band(hOvr.over_2_5_pct ?? 0); row.h_band_btts = band(hOvr.btts_pct ?? 0);
      row.a_band_scored = band(aOvr.scored_pct ?? 0); row.a_band_over25 = band(aOvr.over_2_5_pct ?? 0); row.a_band_btts = band(aOvr.btts_pct ?? 0);
      // power-dynamics inputs
      row.pd_pos_gap = (hPl.table_pos != null && aPl.table_pos != null) ? aPl.table_pos - hPl.table_pos : '';
      row.pd_ppg_gap = rnd((hOvr.ppg ?? 0) - (aOvr.ppg ?? 0), 2);
      row.pd_tier_matchup = (hPl.table_tier != null && aPl.table_tier != null) ? hPl.table_tier * 10 + aPl.table_tier : '';
      row.pd_home_momentum = rnd((hMo.ppg ?? 0) - (hOvr.ppg ?? 0), 2);
      row.pd_away_momentum = rnd((aMo.ppg ?? 0) - (aOvr.ppg ?? 0), 2);
      row.pd_xg_home = rnd(((hVen.gf_avg ?? hOvr.gf_avg ?? 0) + (aVen.ga_avg ?? aOvr.ga_avg ?? 0)) / 2, 2);
      row.pd_xg_away = rnd(((aVen.gf_avg ?? aOvr.gf_avg ?? 0) + (hVen.ga_avg ?? hOvr.ga_avg ?? 0)) / 2, 2);
      row.pd_xg_total = rnd((row.pd_xg_home as number) + (row.pd_xg_away as number), 2);
      row.pd_xg_diff = rnd((row.pd_xg_home as number) - (row.pd_xg_away as number), 2);
      // H2H (prior meetings in the dataset)
      const meets = h2h.get(pairKey(hId, aId)) ?? [];
      const hw = meets.filter((m) => (m.homeId === hId ? m.hg > m.ag : m.ag > m.hg)).length;
      const aw = meets.filter((m) => (m.homeId === hId ? m.hg < m.ag : m.ag < m.hg)).length;
      row.h2h_n = meets.length; row.h2h_home_wins = hw; row.h2h_draws = meets.filter((m) => m.hg === m.ag).length; row.h2h_away_wins = aw;
      row.h2h_goals_avg = meets.length ? rnd(meets.reduce((t, m) => t + m.hg + m.ag, 0) / meets.length, 2) : '';
      row.h2h_btts_pct = meets.length ? rnd((100 * meets.filter((m) => m.hg > 0 && m.ag > 0).length) / meets.length, 1) : '';
      // odds (consensus) + implied + feed model probabilities
      const o = f.odds ?? {}, pr = f.probability ?? {};
      const oh = num(o.ft_result, 'home'), od = num(o.ft_result, 'draw'), oa = num(o.ft_result, 'away');
      const [ih, id, ia] = imp3(oh, od, oa);
      Object.assign(row, {
        odds_home: oh, odds_draw: od, odds_away: oa, imp_home: ih, imp_draw: id, imp_away: ia,
        odds_btts_yes: num(o.btts, 'yes'), odds_btts_no: num(o.btts, 'no'), imp_btts_yes: imp2(num(o.btts, 'yes'), num(o.btts, 'no')),
        odds_over_15: num(o.total_goals, 'over_15'), odds_over_25: num(o.total_goals, 'over_25'), odds_over_35: num(o.total_goals, 'over_35'),
        odds_under_25: num(o.total_goals, 'under_25'),
        imp_over_25: imp2(num(o.total_goals, 'over_25'), num(o.total_goals, 'under_25')),
        odds_dc_1x: num(o.double_chance, 'home_draw'), odds_dc_12: num(o.double_chance, 'home_away'), odds_dc_x2: num(o.double_chance, 'draw_away'),
        // the feed's own model probabilities (great features + a benchmark to beat)
        fp_home: pr.home_win ?? '', fp_draw: pr.draw ?? '', fp_away: pr.away_win ?? '',
        fp_btts: pr.btts ?? '', fp_o15: pr.o15 ?? '', fp_o25: pr.o25 ?? '', fp_o35: pr.o35 ?? '',
        fp_home_ht: pr.home_win_ht ?? '', fp_score_first_home: pr.home_score_first ?? '',
      });
      // targets
      Object.assign(row, {
        y_home_goals: hg, y_away_goals: ag, y_total_goals: hg + ag, y_goal_diff: hg - ag,
        y_result: hg > ag ? 'H' : hg < ag ? 'A' : 'D',
        y_home_win: hg > ag ? 1 : 0, y_draw: hg === ag ? 1 : 0, y_away_win: hg < ag ? 1 : 0,
        y_btts: hg > 0 && ag > 0 ? 1 : 0,
        y_over_1_5: hg + ag >= 2 ? 1 : 0, y_over_2_5: hg + ag >= 3 ? 1 : 0, y_over_3_5: hg + ag >= 4 ? 1 : 0,
        y_ht_btts: ht ? (ht[0] > 0 && ht[1] > 0 ? 1 : 0) : '', y_1h_result: ht ? (ht[0] > ht[1] ? 'H' : ht[0] < ht[1] ? 'A' : 'D') : '',
        y_2h_total: ht ? (hg - ht[0]) + (ag - ht[1]) : '',
      });
      rows.push(row);
    }

    // update state AFTER features (point-in-time).
    push(hId, { unix: f.unix, isHome: true, gf: hg, ga: ag, htGf: ht ? ht[0] : null, htGa: ht ? ht[1] : null });
    push(aId, { unix: f.unix, isHome: false, gf: ag, ga: hg, htGf: ht ? ht[1] : null, htGa: ht ? ht[0] : null });
    const hr = table.get(hId) ?? { teamId: hId, pts: 0, gf: 0, ga: 0, played: 0 };
    const ar = table.get(aId) ?? { teamId: aId, pts: 0, gf: 0, ga: 0, played: 0 };
    hr.gf += hg; hr.ga += ag; hr.played += 1; hr.pts += hg > ag ? 3 : hg === ag ? 1 : 0;
    ar.gf += ag; ar.ga += hg; ar.played += 1; ar.pts += ag > hg ? 3 : hg === ag ? 1 : 0;
    table.set(hId, hr); table.set(aId, ar); tables.set(tableKey(f), table);
    const pk = pairKey(hId, aId); const ms = h2h.get(pk) ?? []; ms.push({ homeId: hId, hg, ag }); h2h.set(pk, ms);
  }

  if (!rows.length) { console.error('No rows.'); process.exit(1); }
  // union of keys (odds/placement rows can vary slightly) → stable header.
  const cols: string[] = []; const seen = new Set<string>();
  for (const r of rows) for (const k of Object.keys(r)) if (!seen.has(k)) { seen.add(k); cols.push(k); }
  const esc = (v: string | number) => { const s = String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c] ?? '')).join(','))].join('\n');
  const outPath = resolve(__dirname, OUT);
  writeFileSync(outPath, csv, 'utf8');
  const withOdds = rows.filter((r) => r.odds_home !== '').length;
  console.log(`\n✓ ${rows.length} rows × ${cols.length} cols`);
  console.log(`  with odds: ${withOdds} (${rnd(100 * withOdds / rows.length, 1)}%)`);
  console.log(`  Leagues ${new Set(rows.map((r) => r.competition)).size} · Teams ${new Set(rows.flatMap((r) => [r.home_team, r.away_team])).size}`);
  console.log(`  File ${outPath}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
