/**
 * Probability checker UI — Left Tools · Right Strategy · register the Score · Peg.
 * Terminology stays as in the skeleton notes. Listing / grade-qualification untouched.
 */
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import PageControls, { PAGE_SIZE } from '@/components/shared/PageControls';
import FilterDropdown from '@/components/shared/FilterDropdown';
import SkeletonStructureBoard from '@/components/analytics/SkeletonStructureBoard';
import type { Fixture } from '@/services/oddAlerts';
import type { LeagueBundle } from '@/utils/strategyBuilder';
import {
  BTTS_PROB_FLOOR,
  LESS_FACTOR_POINTS,
  MEASUREMENT_MARKETS,
  MORE_FACTOR_POINTS,
  PEG_GROUPS,
  measureFixture,
  resolveFactorWeights,
  resolveWeights,
  sortMeasurements,
  systemFactorWeights,
  systemWeights,
  verdictTone,
  type FactorPointId,
  type FactorWeights,
  type FixtureMeasurement,
  type GoalsApproach,
  type MeasurementMarket,
  type MeasureListItem,
  type MeasureSort,
  type PegGroupId,
  type PegWeights,
  type PointMode,
  type StatRead,
  type ToolFlag,
  type VerdictTier,
} from '@/utils/fixtureMeasurement';
import type { PegPracticalExample, SiphoCallLines } from '@/utils/pegAllocation';
import { fonts, layout, spacing, theme } from '@/styles/theme';

const ALL = 'all';
/** Cap world pot for T/LL — keeps detail open from OOM. */
const MEASURE_WORLD_CAP = 8;

type Props = {
  /** Exact fixtures from the active strategy Fixtures list — Measure does not add or drop. */
  fixtures: Fixture[];
  bundles: LeagueBundle[];
  loading?: boolean;
  narrow?: boolean;
  /** When true, fixtures come from Strategy Builder — no independent scan / league trim. */
  strategyBound?: boolean;
  strategyFixtureCount?: number;
};

/** Open-card sections — labels match the skeleton sheet. */
type DetailTab = 'skeleton' | 'verdict' | 'tools' | 'strategy' | 'rule1' | 'pegs';

function kickoffLabel(unix: number, fallback: string): string {
  if (!Number.isFinite(unix) || unix <= 0) return fallback;
  try {
    return new Date(unix * 1000).toLocaleString(undefined, {
      weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
    });
  } catch { return fallback; }
}

function tierLabel(tier: VerdictTier): string {
  if (tier === 'strong') return 'STRONG';
  if (tier === 'lean') return 'LEAN';
  if (tier === 'gated') return 'GATED';
  return 'THIN';
}

function fmtPct(v: number | null): string {
  return v == null ? '—' : `${Math.round(v)}%`;
}

function fmtRead(s: StatRead): string {
  if (s.value == null) return '—';
  const v = s.raw ? s.value.toFixed(2) : `${Math.round(s.value)}%`;
  if (s.side && s.leagueAvg != null) {
    const avg = s.raw ? s.leagueAvg.toFixed(2) : `${Math.round(s.leagueAvg)}%`;
    const mark = s.side === 'above' ? '↑' : s.side === 'below' ? '↓' : '=';
    return `${v} ${mark}L${avg}`;
  }
  return v;
}

function FlagList({ title, flags, limit = 6 }: { title: string; flags: ToolFlag[]; limit?: number }) {
  if (!flags.length) return null;
  const ok = flags.filter((f) => f.ok).length;
  return (
    <View style={styles.block}>
      <View style={styles.blockHead}>
        <Text style={styles.blockTitle}>{title}</Text>
        <Text style={styles.blockCount}>{ok}/{flags.length}</Text>
      </View>
      {flags.slice(0, limit).map((f) => {
        const label = f.label && f.label !== 'undefined' ? f.label : '—';
        const detail = f.detail && f.detail !== 'undefined' ? f.detail : null;
        return (
          <Text key={f.id} style={[styles.flagLine, { color: f.ok ? theme.accentGreen : theme.textMuted }]}>
            {f.ok ? '✓' : '·'} {label}
            {detail ? <Text style={styles.flagDetail}> — {detail}</Text> : null}
          </Text>
        );
      })}
      {flags.length > limit ? <Text style={styles.more}>+{flags.length - limit} more</Text> : null}
    </View>
  );
}

function PracticalMap({ examples }: { examples: PegPracticalExample[] }) {
  if (!examples.length) return null;
  return (
    <View style={styles.block}>
      <Text style={styles.blockTitle}>Where they work · DA H/A · DA 1H/2H · DA Colour · DA Opposites</Text>
      {examples.map((ex) => (
        <View key={ex.id} style={styles.practicalRow}>
          <Text style={styles.practicalSector}>{ex.sector}</Text>
          <Text style={styles.flagLine}>
            <Text style={styles.flagDetail}>Tools · </Text>{ex.tool}
          </Text>
          <Text style={styles.flagLine}>
            <Text style={styles.flagDetail}>Strategy & scoring · </Text>{ex.strategy}
          </Text>
          <Text style={styles.practicalExample}>{ex.example}</Text>
        </View>
      ))}
    </View>
  );
}

function StatGrid({ title, rows }: { title: string; rows: StatRead[] }) {
  if (!rows.length) return null;
  return (
    <View style={styles.block}>
      <Text style={styles.blockTitle}>{title}</Text>
      <View style={styles.statGrid}>
        {rows.map((s) => (
          <View key={`${title}-${s.key}`} style={styles.statCell}>
            <Text style={styles.statKey}>{s.label}</Text>
            <Text style={[
              styles.statVal,
              s.side === 'above' ? { color: theme.accentGreen } : s.side === 'below' ? { color: theme.loss } : null,
            ]}>{fmtRead(s)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Sipho Odds · Non DA + DA lines next to the called stat (BTTS%). */
function SiphoCallBoard({ lines }: { lines: SiphoCallLines[] }) {
  if (!lines.length) return null;
  return (
    <View style={styles.block}>
      <Text style={styles.blockTitle}>Called stat · BTTS% · Non DA Peg / DA Peg · H/A (next to the call)</Text>
      {lines.map((board) => (
        <View key={board.side} style={styles.siphoCard}>
          <Text style={styles.siphoSide}>{board.side} · {board.statLabel}</Text>
          <Text style={styles.siphoHead}>Non DA Peg</Text>
          {board.nonDa.map((line) => (
            <Text key={`${board.side}-n-${line}`} style={styles.siphoLine}>{line}</Text>
          ))}
          <Text style={styles.siphoHead}>DA Peg · H/A</Text>
          {board.da.map((line) => (
            <Text key={`${board.side}-d-${line}`} style={styles.siphoLine}>{line}</Text>
          ))}
        </View>
      ))}
    </View>
  );
}

function PegBars({ m }: { m: FixtureMeasurement }) {
  return (
    <View style={styles.pegBars}>
      {m.groups.map((g) => {
        const def = PEG_GROUPS.find((x) => x.id === g.groupId)!;
        const pct = g.weight > 0 ? Math.min(100, Math.round((g.earned / g.weight) * 100)) : 0;
        return (
          <View key={g.groupId} style={styles.pegBarRow}>
            <Text style={styles.pegBarLabel}>{def.roman}</Text>
            <View style={styles.pegBarTrack}>
              <View style={[styles.pegBarFill, {
                width: `${pct}%`,
                backgroundColor: pct >= 65 ? theme.accentGreen : pct >= 40 ? theme.yellow : theme.borderStrong,
              }]} />
            </View>
            <Text style={styles.pegBarScore}>{g.earned}/{g.weight}</Text>
          </View>
        );
      })}
    </View>
  );
}

function ScoringBoard({ m }: { m: FixtureMeasurement }) {
  const s = m.scoringPoints;
  return (
    <View style={styles.block}>
      <View style={styles.blockHead}>
        <Text style={styles.blockTitle}>Scoring · 4 points</Text>
        <Text style={styles.blockCount}>{s.points}/{s.possible}</Text>
      </View>
      <Text style={styles.flagDetail}>Sc/m · Sc% · Sc/F · 1H↔2H — each cleared = 1 point on register the Score</Text>
      {s.items.map((it) => (
        <Text key={it.id} style={[styles.flagLine, { color: it.ok ? theme.accentGreen : theme.textMuted }]}>
          {it.ok ? '✓' : '·'} {it.label}
          <Text style={styles.flagDetail}> — {it.detail}</Text>
        </Text>
      ))}
    </View>
  );
}

/** Present factors on this fixture with earned allocatable points. */
function FactorPointsBoard({ m }: { m: FixtureMeasurement }) {
  const fp = m.factorPoints;
  const present = fp.items.filter((i) => i.ok);
  return (
    <View style={styles.block}>
      <View style={styles.blockHead}>
        <Text style={styles.blockTitle}>Factor points · present on this fixture</Text>
        <Text style={styles.blockCount}>{fp.earned}/{fp.max}</Text>
      </View>
      <Text style={styles.flagDetail}>
        Less {fp.lessEarned}/{fp.lessMax} · More {fp.moreEarned}/{fp.moreMax} · {fp.present.length} factors available
      </Text>
      {present.length === 0 ? (
        <Text style={styles.flagDetail}>No weighted factors hit yet.</Text>
      ) : (
        present.map((it) => (
          <Text key={it.id} style={[styles.flagLine, { color: theme.accentGreen }]}>
            ✓ {it.callSide === 'more' ? 'MORE' : 'LESS'} · {it.label} · +{it.earned}
            <Text style={styles.flagDetail}> — {it.detail}</Text>
          </Text>
        ))
      )}
    </View>
  );
}

function KeyReads({ m }: { m: FixtureMeasurement }) {
  return (
    <View style={styles.keyReads}>
      <View style={styles.keyCell}>
        <Text style={styles.keyLabel}>Home BTTS%</Text>
        <Text style={styles.keyValue}>{fmtPct(m.home.venueBtts)}</Text>
      </View>
      <View style={styles.keyCell}>
        <Text style={styles.keyLabel}>Away BTTS%</Text>
        <Text style={styles.keyValue}>{fmtPct(m.away.venueBtts)}</Text>
      </View>
      <View style={styles.keyCell}>
        <Text style={styles.keyLabel}>Strategy letter</Text>
        <Text style={styles.keyValue}>{m.strategyLetter ?? '—'}</Text>
      </View>
      <View style={styles.keyCell}>
        <Text style={styles.keyLabel}>Rule 1</Text>
        <Text style={styles.keyValue}>{m.rule1.filter((s) => s.ok).length}/14</Text>
      </View>
      <View style={styles.keyCell}>
        <Text style={styles.keyLabel}>Scoring</Text>
        <Text style={styles.keyValue}>{m.scoringPoints.points}/4</Text>
      </View>
    </View>
  );
}

export default function FixtureMeasurementPanel({
  fixtures,
  bundles,
  loading,
  narrow,
  strategyBound = false,
  strategyFixtureCount,
}: Props) {
  const [market, setMarket] = useState<MeasurementMarket>('ft_btts');
  const [approach, setApproach] = useState<GoalsApproach>('up');
  const [pointMode, setPointMode] = useState<PointMode>('system');
  const [manual, setManual] = useState<PegWeights>(() => systemWeights());
  const [factorPointMode, setFactorPointMode] = useState<PointMode>('system');
  const [manualFactors, setManualFactors] = useState<FactorWeights>(() => systemFactorWeights());
  const [sort, setSort] = useState<MeasureSort>('probability');
  const [league, setLeague] = useState(ALL);
  // Strategy-bound Measure never drops fixtures from the strategy list (gate badges still show).
  const [eligibleOnly, setEligibleOnly] = useState(false);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>('skeleton');
  const [showWeights, setShowWeights] = useState(false);
  const [page, setPage] = useState(1);

  const weights = useMemo(() => resolveWeights(pointMode, manual), [pointMode, manual]);
  const factorWeights = useMemo(
    () => resolveFactorWeights(factorPointMode, manualFactors),
    [factorPointMode, manualFactors],
  );

  const bundleByComp = useMemo(() => {
    const map = new Map<string, LeagueBundle>();
    for (const b of bundles) map.set(b.competition, b);
    return map;
  }, [bundles]);

  const rows = useMemo(() => {
    const out: MeasureListItem<Fixture>[] = [];
    for (const fx of fixtures) {
      if (fx.home.id == null || fx.away.id == null) continue;
      const bundle = bundleByComp.get(fx.competition.name);
      const measurement = measureFixture({
        homeName: fx.home.name,
        homeId: fx.home.id,
        awayName: fx.away.name,
        awayId: fx.away.id,
        competition: fx.competition.name,
        stats: bundle?.stats,
        fixtures: null,
        market,
        weights,
        factorWeights,
        approach,
        detail: false,
      });
      out.push({
        key: String(fx.id),
        kickoffUnix: fx.kickoffUnix,
        competition: fx.competition.name,
        homeName: fx.home.name,
        awayName: fx.away.name,
        measurement,
        source: fx,
      });
    }
    return sortMeasurements(out, sort);
  }, [fixtures, bundleByComp, market, weights, factorWeights, sort, approach]);

  const openDetail = useMemo(() => {
    if (!openKey) return null;
    const row = rows.find((r) => r.key === openKey);
    if (!row) return null;
    const bundle = bundleByComp.get(row.competition);
    const worldBundles = bundles
      .filter((b) => b.stats)
      .slice(0, MEASURE_WORLD_CAP)
      .map((b) => ({ competition: b.competition, stats: b.stats! }));
    return measureFixture({
      homeName: row.homeName,
      homeId: row.source.home.id,
      awayName: row.awayName,
      awayId: row.source.away.id,
      competition: row.competition,
      stats: bundle?.stats,
      fixtures: null,
      market,
      weights,
      factorWeights,
      approach,
      detail: true,
      worldBundles,
    });
  }, [openKey, rows, bundleByComp, bundles, market, weights, factorWeights, approach]);

  const leagueOptions = useMemo(() => {
    const names = [...new Set(rows.map((r) => r.competition))].sort();
    return [{ value: ALL, label: 'All leagues' }, ...names.map((n) => ({ value: n, label: n }))];
  }, [rows]);

  const filtered = useMemo(() => {
    let list = rows;
    // Strategy-bound: keep the strategy fixture set intact (no league / eligibility trim).
    if (strategyBound) return list;
    if (league !== ALL) list = list.filter((r) => r.competition === league);
    if (eligibleOnly) list = list.filter((r) => r.measurement.eligible);
    return list;
  }, [rows, league, eligibleOnly, strategyBound]);

  const summary = useMemo(() => {
    let strong = 0;
    let lean = 0;
    let thin = 0;
    for (const r of filtered) {
      const t = r.measurement.verdict.tier;
      if (t === 'strong') strong += 1;
      else if (t === 'lean') lean += 1;
      else if (t === 'thin') thin += 1;
    }
    return { strong, lean, thin, total: filtered.length };
  }, [filtered]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safe = Math.min(page, pages);
  const start = (safe - 1) * PAGE_SIZE;
  const visible = filtered.slice(start, start + PAGE_SIZE);

  const setWeight = (id: PegGroupId, raw: string) => {
    const n = Number(raw);
    setManual((cur) => ({ ...cur, [id]: Number.isFinite(n) ? n : 0 }));
    setPointMode('manual');
  };

  const setFactorWeight = (id: FactorPointId, raw: string) => {
    const n = Number(raw);
    setManualFactors((cur) => ({ ...cur, [id]: Number.isFinite(n) ? n : 0 }));
    setFactorPointMode('manual');
  };

  const resetSystem = () => {
    setManual(systemWeights());
    setPointMode('system');
  };

  const resetFactorSystem = () => {
    setManualFactors(systemFactorWeights());
    setFactorPointMode('system');
  };

  const marketMeta = MEASUREMENT_MARKETS.find((m) => m.value === market);

  const openCard = (key: string) => {
    if (openKey === key) {
      setOpenKey(null);
      return;
    }
    setOpenKey(key);
    setDetailTab('skeleton');
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.hint}>
        {strategyBound
          ? `Measure · strategy fixtures only · ${strategyFixtureCount ?? fixtures.length} on this strategy (same Fixtures list — no extras added or removed). `
          : 'Measure · '}
        Skeleton live board · Full-time Rule 1 · Peg Roman I–VII (I = 7 … VII = 1). Scoring 4 points · Left Tools (M1/M2) · Right Strategy · register the Score.
        Gate: Overall MP ≥ 8 · Home MP ≥ 4 · Away MP ≥ 4 · BTTS% floor {BTTS_PROB_FLOOR}. Tap a fixture — Skeleton tab shows every section.
      </Text>

      <SkeletonStructureBoard live={openDetail} />

      <View style={[styles.row, narrow && styles.col]}>
        <FilterDropdown
          label="Preferred market"
          value={market}
          options={MEASUREMENT_MARKETS.map((m) => ({ value: m.value, label: m.label }))}
          onChange={(v) => setMarket(v as MeasurementMarket)}
          style={narrow ? styles.full : styles.flex}
        />
        <FilterDropdown
          label="Arrange"
          value={sort}
          options={[
            { value: 'probability', label: 'By Peg probability' },
            { value: 'kickoff', label: 'By kick-off' },
            { value: 'fixture', label: 'By fixture' },
          ]}
          onChange={(v) => { setSort(v as MeasureSort); setPage(1); }}
          style={narrow ? styles.full : styles.flex}
        />
        {strategyBound ? null : (
          <FilterDropdown
            label="League"
            value={league}
            options={leagueOptions}
            onChange={(v) => { setLeague(v); setPage(1); }}
            style={narrow ? styles.full : styles.flex}
          />
        )}
      </View>

      <View style={styles.modeRow}>
        {([['up', 'goals ↑ approach'], ['down', 'goals ↓ approach']] as const).map(([v, label]) => {
          const on = approach === v;
          return (
            <Pressable key={v} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => setApproach(v)} style={[styles.modeBtn, on && styles.modeBtnOn]}>
              <Text style={[styles.modeBtnText, on && styles.modeBtnTextOn]}>{label}</Text>
            </Pressable>
          );
        })}
        {strategyBound ? (
          <View style={[styles.modeBtn, styles.modeBtnOn]}>
            <Text style={[styles.modeBtnText, styles.modeBtnTextOn]}>
              All strategy fixtures
            </Text>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: eligibleOnly }}
            onPress={() => { setEligibleOnly((x) => !x); setPage(1); }}
            style={[styles.modeBtn, eligibleOnly && styles.modeBtnOn]}
          >
            <Text style={[styles.modeBtnText, eligibleOnly && styles.modeBtnTextOn]}>
              {eligibleOnly ? 'Eligible only' : 'Show gated'}
            </Text>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: showWeights }}
          onPress={() => setShowWeights((x) => !x)}
          style={[styles.modeBtn, showWeights && styles.modeBtnOn]}
        >
          <Text style={[styles.modeBtnText, showWeights && styles.modeBtnTextOn]}>
            {showWeights ? 'Hide points' : 'Peg + Factor points'}
          </Text>
        </Pressable>
      </View>

      {showWeights ? (
        <View style={styles.weightsCard}>
          <View style={styles.weightsHead}>
            <Text style={styles.weightsTitle}>
              Peg grades · {pointMode === 'system' ? 'system (Roman I = 7 … VII = 1)' : 'manual points'}
            </Text>
            <View style={styles.modeRow}>
              {([['system', 'System'], ['manual', 'Manual']] as const).map(([v, label]) => {
                const on = pointMode === v;
                return (
                  <Pressable key={v} onPress={() => setPointMode(v)} style={[styles.miniBtn, on && styles.modeBtnOn]}>
                    <Text style={[styles.modeBtnText, on && styles.modeBtnTextOn]}>{label}</Text>
                  </Pressable>
                );
              })}
              {pointMode === 'manual' ? (
                <Pressable onPress={resetSystem} style={styles.miniBtn}>
                  <Text style={styles.resetBtnText}>Reset system</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
          <View style={styles.weightGrid}>
            {PEG_GROUPS.map((g) => (
              <View key={g.id} style={styles.weightRow}>
                <Text style={styles.weightRank}>{g.roman}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.weightLabel}>{g.label}</Text>
                  <Text style={styles.weightNote} numberOfLines={1}>{g.note}</Text>
                </View>
                <TextInput
                  accessibilityLabel={`${g.label} points`}
                  editable={pointMode === 'manual'}
                  keyboardType="decimal-pad"
                  value={String(weights[g.id])}
                  onChangeText={(t) => setWeight(g.id, t)}
                  style={[styles.weightInput, pointMode === 'system' && styles.weightInputLocked]}
                />
              </View>
            ))}
          </View>

          <View style={[styles.weightsHead, { marginTop: spacing.md }]}>
            <Text style={styles.weightsTitle}>
              Factor points · {factorPointMode === 'system' ? 'system (less 8…1 · more 7…1 + concoctions)' : 'manual points'}
            </Text>
            <View style={styles.modeRow}>
              {([['system', 'System'], ['manual', 'Manual']] as const).map(([v, label]) => {
                const on = factorPointMode === v;
                return (
                  <Pressable key={`f-${v}`} onPress={() => setFactorPointMode(v)} style={[styles.miniBtn, on && styles.modeBtnOn]}>
                    <Text style={[styles.modeBtnText, on && styles.modeBtnTextOn]}>{label}</Text>
                  </Pressable>
                );
              })}
              {factorPointMode === 'manual' ? (
                <Pressable onPress={resetFactorSystem} style={styles.miniBtn}>
                  <Text style={styles.resetBtnText}>Reset factors</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
          <Text style={styles.weightNote}>LESS goals</Text>
          <View style={styles.weightGrid}>
            {LESS_FACTOR_POINTS.map((f) => (
              <View key={f.id} style={styles.weightRow}>
                <Text style={styles.weightRank}>L{f.rank}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.weightLabel}>{f.short}</Text>
                  <Text style={styles.weightNote} numberOfLines={1}>{f.label}</Text>
                </View>
                <TextInput
                  accessibilityLabel={`${f.label} points`}
                  editable={factorPointMode === 'manual'}
                  keyboardType="decimal-pad"
                  value={String(factorWeights[f.id])}
                  onChangeText={(t) => setFactorWeight(f.id, t)}
                  style={[styles.weightInput, factorPointMode === 'system' && styles.weightInputLocked]}
                />
              </View>
            ))}
          </View>
          <Text style={styles.weightNote}>MORE goals · abundance</Text>
          <View style={styles.weightGrid}>
            {MORE_FACTOR_POINTS.map((f) => (
              <View key={f.id} style={styles.weightRow}>
                <Text style={styles.weightRank}>M{f.rank}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.weightLabel}>{f.short}</Text>
                  <Text style={styles.weightNote} numberOfLines={1}>{f.label}</Text>
                </View>
                <TextInput
                  accessibilityLabel={`${f.label} points`}
                  editable={factorPointMode === 'manual'}
                  keyboardType="decimal-pad"
                  value={String(factorWeights[f.id])}
                  onChangeText={(t) => setFactorWeight(f.id, t)}
                  style={[styles.weightInput, factorPointMode === 'system' && styles.weightInputLocked]}
                />
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {loading ? (
        <Text style={styles.empty}>Building league stats…</Text>
      ) : filtered.length === 0 ? (
        <Text style={styles.empty}>
          {rows.length === 0
            ? (strategyBound
              ? 'No fixtures on this strategy yet. Create or load a strategy, open Fixtures, then Measure those fixtures.'
              : 'No upcoming fixtures to measure yet.')
            : eligibleOnly
              ? 'No eligible fixtures (Overall MP ≥ 8 · Home MP ≥ 4 · Away MP ≥ 4). Turn off Eligible only to inspect gated rows — strategy fixtures stay on the list.'
              : 'No fixtures match this league filter.'}
        </Text>
      ) : (
        <>
          <View style={styles.summaryStrip}>
            <Text style={styles.countLine}>
              {summary.total} · {marketMeta?.preferred ?? 'BTTS Yes'} · {approach === 'up' ? 'goals ↑ approach' : 'goals ↓ approach'}
            </Text>
            <View style={styles.summaryPills}>
              <Text style={[styles.summaryPill, { color: theme.accentGreen }]}>{summary.strong} strong</Text>
              <Text style={[styles.summaryPill, { color: theme.yellow }]}>{summary.lean} lean</Text>
              <Text style={[styles.summaryPill, { color: theme.loss }]}>{summary.thin} thin</Text>
            </View>
          </View>

          <PageControls page={safe} pages={pages} total={filtered.length} from={start + 1} to={start + visible.length} onChange={setPage} />

          <View style={styles.list}>
            {visible.map((r) => {
              const open = openKey === r.key;
              const m = open && openDetail ? openDetail : r.measurement;
              const v = m.verdict;
              const tone = verdictTone(v.tier);
              return (
                <Pressable
                  key={r.key}
                  accessibilityRole="button"
                  onPress={() => openCard(r.key)}
                  style={[styles.card, { borderLeftColor: tone }, !m.eligible && styles.cardGated]}
                >
                  <View style={styles.cardTop}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={styles.titleRow}>
                        <Text style={[styles.tierBadge, { color: tone, borderColor: tone }]}>{tierLabel(v.tier)}</Text>
                        <Text style={styles.fixture} numberOfLines={1}>{r.homeName} vs {r.awayName}</Text>
                      </View>
                      <Text style={styles.meta} numberOfLines={1}>
                        {r.competition} · {kickoffLabel(r.kickoffUnix, r.source.kickoff)}
                      </Text>
                      <Text style={[styles.headline, { color: tone }]} numberOfLines={1}>{v.headline}</Text>
                    </View>
                    <View style={styles.scoreBox}>
                      <Text style={[styles.scoreValue, { color: tone }]}>{m.combinedTotal}/{m.combinedMax}</Text>
                      <Text style={styles.scorePct}>
                        Combined {m.strengthPct}% · Peg {m.total}/{m.max} · Factors {m.factorPoints.present.length}
                      </Text>
                    </View>
                  </View>

                  <KeyReads m={m} />

                  {!open ? (
                    <>
                      {v.why[0] ? <Text style={styles.whyOne} numberOfLines={2}>✓ {v.why[0]}</Text> : null}
                      {v.watch[0] ? <Text style={styles.watchOne} numberOfLines={1}>! {v.watch[0]}</Text> : null}
                      <Text style={styles.tapHint}>Tap · Skeleton · Left Tools · Right Strategy · Rule 1 · Peg</Text>
                    </>
                  ) : (
                    <View style={styles.detail}>
                      <View style={styles.tabRow}>
                        {([
                          ['skeleton', 'Skeleton'],
                          ['verdict', 'Verdict'],
                          ['tools', 'Left Tools'],
                          ['strategy', 'Right Strategy'],
                          ['rule1', 'Rule 1'],
                          ['pegs', 'Peg'],
                        ] as const).map(([id, label]) => {
                          const on = detailTab === id;
                          return (
                            <Pressable key={id} onPress={() => setDetailTab(id)} style={[styles.tabBtn, on && styles.tabBtnOn]}>
                              <Text style={[styles.tabText, on && styles.tabTextOn]}>{label}</Text>
                            </Pressable>
                          );
                        })}
                      </View>

                      {detailTab === 'skeleton' ? (
                        <View style={styles.tabBody}>
                          <SkeletonStructureBoard live={m} />
                          {m.eligible ? (
                            <>
                              <Text style={styles.sideTitle}>Left · Tools (M 1 / M 2) · Above/below the league Avg stats</Text>
                              <StatGrid title={`Home Team · ${r.homeName}`} rows={m.left.homeStats} />
                              <StatGrid title={`Away Team · ${r.awayName}`} rows={m.left.awayStats} />
                              <SiphoCallBoard lines={m.left.pegCallLines} />
                              <ScoringBoard m={m} />
                              <StatGrid title="Scoring · Sc* · Sc% · Sc/m · Sc/F" rows={m.left.scoringHome} />
                              <StatGrid title="Scoring · Away" rows={m.left.scoringAway} />
                              <StatGrid title="Conceding · Conc* · Conc% · Conc/m · Conc/F" rows={m.left.concedingHome} />
                              <StatGrid title="Conceding · Away" rows={m.left.concedingAway} />
                              <FlagList title="PEG · M1 / M2 · T/L · T/LL · Non DA Peg + DA Peg" flags={m.left.pegAllocation} limit={16} />
                              <FlagList title="DA H/A · Home/Away" flags={m.left.daHomeAway} />
                              <FlagList title="DA 1H/2H · 1st H / 2nd H" flags={m.left.daHalves} />
                              <FlagList title="DA Colour · Colours" flags={m.left.daColours} />
                              <FlagList title="DA Opposites · Opposites" flags={m.left.opposites} />
                              <FlagList title="DA Strength · strength / suppress / CS / AVG / PD" flags={m.left.daStrength} limit={10} />
                              <FlagList title="Team strengths & team weaknesses" flags={m.left.teamStrengthWeakness} limit={24} />
                              <PracticalMap examples={m.left.practical} />
                              <Text style={styles.sideTitle}>Right · Strategy → register the Score</Text>
                              <View style={styles.registerBox}>
                                <Text style={styles.registerTitle}>{m.holistic.prediction}</Text>
                                <Text style={styles.registerScore}>
                                  Combined {m.holistic.combinedTotal}/{m.holistic.combinedMax}
                                  {' · '}Holistic {m.holistic.score}
                                  {' · '}Grades {m.holistic.gradeEarned}/{m.holistic.gradeMax}
                                  {' · '}Factors {m.holistic.factorEarned}/{m.holistic.factorMax}
                                </Text>
                                <Text style={styles.registerNote}>{m.holistic.detail}</Text>
                              </View>
                              <FactorPointsBoard m={m} />
                              <FlagList title="Clear objective" flags={m.right.clearObjective} limit={10} />
                              <FlagList title="Strategy enhanced" flags={m.right.enhanced} />
                              <FlagList title="FACTORS FOR LESS GOALS (8)" flags={m.right.lessGoalsFactors} limit={10} />
                              <FlagList title="Factors for MORE goals · Character mix" flags={m.right.characterMixFactors} limit={10} />
                              <FlagList title="More goals concoctions · Sc↑+Conc · Conc+Conc" flags={m.right.moreGoalsConcoctions} />
                              <FlagList title="Concoctions · DA H/A · DA 1H/2H · FT / 1H / 2H · top tier 60–100%" flags={m.right.concoctionDa} limit={10} />
                              <FlagList title="Scarcity agent · Peg high · less path" flags={m.right.scarcityAgent} limit={10} />
                              <FlagList
                                title="Factor ledger · identify more vs less"
                                flags={m.right.factorLedger.map((f) => ({
                                  ...f,
                                  label: `${f.callSide === 'more' ? 'MORE' : 'LESS'} · ${f.family} · ${f.label}`,
                                }))}
                                limit={16}
                              />
                              <FlagList title="T1 / T2 / Concoction counting" flags={m.right.teamCounting} />
                              <FlagList title="Group strategy · single calls" flags={m.right.groupSingleCalls} />
                              <FlagList title="Sc/m · Sc% · Sc* · Sc/F as characters · Top / Middle" flags={m.right.scoringCharacters} />
                              <FlagList title="BTTS strategy impact · good or bad" flags={m.right.strategyImpact} />
                              <FlagList title="Hidden things · big odds" flags={m.right.hiddenThings} />
                              <FlagList title="Sync bookies · balances" flags={m.right.syncBookies} />
                              <FlagList title="Net worth · assets & liabilities" flags={m.right.netWorth} />
                              <FlagList title="1H/2H · 4 separation methods" flags={m.right.fourSeparations} />
                              <FlagList title="Peg importance · Strong I–VII payroll (stats grading)" flags={m.right.pegImportance} limit={8} />
                              <FlagList title="trigger" flags={m.right.trigger} />
                              <FlagList title="allowing" flags={m.right.allowing} />
                              <FlagList title="Hunger" flags={m.right.hunger} />
                              <FlagList title="Scarcity" flags={m.right.scarcity} />
                              <FlagList title="limiting stats · up & down" flags={m.right.limiting} />
                              <FlagList title="Colour verification" flags={m.right.colourVerification} />
                              <View style={styles.registerBox}>
                                <Text style={styles.registerTitle}>{m.register.label}</Text>
                                <Text style={styles.registerScore}>
                                  {m.register.hits}/{m.register.possible}
                                  {' · '}Scoring {m.register.scoring.points}/4
                                </Text>
                                <Text style={styles.registerNote}>{m.register.note}</Text>
                              </View>
                              <Text style={styles.sideTitle}>Full-time · Rule 1 · {m.rule1.filter((s) => s.ok).length}/14</Text>
                              {m.rule1.map((s) => (
                                <View key={s.id} style={styles.ruleRow}>
                                  <Text style={[styles.ruleN, { color: s.ok ? theme.accentGreen : theme.textFaint }]}>{s.n}</Text>
                                  <View style={{ flex: 1 }}>
                                    <Text style={[styles.ruleLabel, { color: s.ok ? theme.textPrimary : theme.textMuted }]}>
                                      {s.label}
                                    </Text>
                                    <Text style={styles.ruleDetail}>{s.valueText} — {s.detail}</Text>
                                  </View>
                                  <Text style={{ color: s.ok ? theme.accentGreen : theme.textFaint }}>{s.ok ? '✓' : '·'}</Text>
                                </View>
                              ))}
                              <Text style={styles.sideTitle}>Peg · Roman I–VII · {m.total}/{m.max} ({m.strengthPct}%)</Text>
                              <PegBars m={m} />
                            </>
                          ) : (
                            <Text style={styles.gateReason}>
                              {[...m.homeGate.reasons.map((x) => `Home ${x}`), ...m.awayGate.reasons.map((x) => `Away ${x}`)].join(' · ') || 'Missing league export'}
                            </Text>
                          )}
                        </View>
                      ) : null}

                      {detailTab === 'verdict' ? (
                        <View style={styles.verdictBox}>
                          <Text style={styles.callLine}>{v.call}</Text>
                          {v.why.length ? (
                            <View style={styles.whyBlock}>
                              <Text style={styles.sectionEyebrow}>Why</Text>
                              {v.why.map((line) => (
                                <Text key={line} style={styles.whyLine}>✓ {line}</Text>
                              ))}
                            </View>
                          ) : null}
                          {v.watch.length ? (
                            <View style={styles.whyBlock}>
                              <Text style={styles.sectionEyebrow}>Watch</Text>
                              {v.watch.map((line) => (
                                <Text key={line} style={styles.watchLine}>! {line}</Text>
                              ))}
                            </View>
                          ) : null}
                          <Text style={styles.detailLine}>
                            Preferred market · {m.topMarkets.join(' · ')}
                            {m.characterMixNote ? ` · Character mixing · ${m.characterMixNote}` : ''}
                          </Text>
                          <Text style={styles.sectionEyebrow}>Peg snapshot · Roman I–VII</Text>
                          <PegBars m={m} />
                          <ScoringBoard m={m} />
                          <View style={styles.registerBox}>
                            <Text style={styles.registerTitle}>{m.register.label}</Text>
                            <Text style={styles.registerScore}>
                              {m.register.hits}/{m.register.possible}
                              {' · '}Scoring {m.register.scoring.points}/4
                            </Text>
                            <Text style={styles.registerNote}>{m.register.note}</Text>
                          </View>
                        </View>
                      ) : null}

                      {detailTab === 'tools' && m.eligible ? (
                        <View style={styles.tabBody}>
                          <Text style={styles.sideTitle}>Left · Tools (M 1 / M 2) · Above/below the league Avg stats</Text>
                          <ScoringBoard m={m} />
                          <StatGrid title={`Home Team · ${r.homeName}`} rows={m.left.homeStats} />
                          <StatGrid title={`Away Team · ${r.awayName}`} rows={m.left.awayStats} />
                          <SiphoCallBoard lines={m.left.pegCallLines} />
                          <StatGrid title="Scoring · Sc* · Sc% · Sc/m · Sc/F" rows={m.left.scoringHome} />
                          <StatGrid title="Scoring · Away" rows={m.left.scoringAway} />
                          <StatGrid title="Conceding · Conc* · Conc% · Conc/m · Conc/F" rows={m.left.concedingHome} />
                          <StatGrid title="Conceding · Away" rows={m.left.concedingAway} />
                          <FlagList
                            title="PEG · M1 / M2 · T/L · T/LL · Non DA Peg + DA Peg"
                            flags={m.left.pegAllocation}
                            limit={16}
                          />
                          <FlagList title="DA H/A · Home/Away" flags={m.left.daHomeAway} />
                          <FlagList title="DA 1H/2H · 1st H / 2nd H" flags={m.left.daHalves} />
                          <FlagList title="DA Colour · Colours" flags={m.left.daColours} />
                          <FlagList title="DA Opposites · Opposites" flags={m.left.opposites} />
                          <FlagList title="DA Strength · strength / suppress / CS / AVG / PD" flags={m.left.daStrength} limit={10} />
                          <FlagList title="Team strengths & team weaknesses" flags={m.left.teamStrengthWeakness} limit={24} />
                          <PracticalMap examples={m.left.practical} />
                        </View>
                      ) : null}

                      {detailTab === 'strategy' && m.eligible ? (
                        <View style={styles.tabBody}>
                          <Text style={styles.sideTitle}>Right · Strategy → register the Score</Text>
                          <View style={styles.registerBox}>
                            <Text style={styles.registerTitle}>{m.holistic.prediction}</Text>
                            <Text style={styles.registerScore}>
                              Combined {m.holistic.combinedTotal}/{m.holistic.combinedMax}
                              {' · '}Holistic {m.holistic.score}
                              {' · '}Grades {m.holistic.gradeEarned}/{m.holistic.gradeMax}
                              {' · '}Factors {m.holistic.factorEarned}/{m.holistic.factorMax}
                            </Text>
                            <Text style={styles.registerNote}>{m.holistic.detail}</Text>
                          </View>
                          <FactorPointsBoard m={m} />
                          <FlagList title="Clear objective" flags={m.right.clearObjective} limit={10} />
                          <FlagList title="Strategy enhanced" flags={m.right.enhanced} />
                          <FlagList title="FACTORS FOR LESS GOALS (8)" flags={m.right.lessGoalsFactors} limit={10} />
                          <FlagList title="Factors for MORE goals · Character mix" flags={m.right.characterMixFactors} limit={10} />
                          <FlagList title="More goals concoctions · Sc↑+Conc · Conc+Conc" flags={m.right.moreGoalsConcoctions} />
                          <FlagList title="Concoctions · DA H/A · DA 1H/2H · FT / 1H / 2H · top tier 60–100%" flags={m.right.concoctionDa} limit={10} />
                          <FlagList title="Scarcity agent · Peg high · less path" flags={m.right.scarcityAgent} limit={10} />
                          <FlagList
                            title="Factor ledger · identify more vs less"
                            flags={m.right.factorLedger.map((f) => ({
                              ...f,
                              label: `${f.callSide === 'more' ? 'MORE' : 'LESS'} · ${f.family} · ${f.label}`,
                            }))}
                            limit={16}
                          />
                          <FlagList title="T1 / T2 / Concoction counting" flags={m.right.teamCounting} />
                          <FlagList title="Group strategy · single calls" flags={m.right.groupSingleCalls} />
                          <FlagList title="Sc/m · Sc% · Sc* · Sc/F as characters · Top / Middle" flags={m.right.scoringCharacters} />
                          <FlagList title="BTTS strategy impact · good or bad" flags={m.right.strategyImpact} />
                          <FlagList title="Hidden things · big odds" flags={m.right.hiddenThings} />
                          <FlagList title="Sync bookies · balances" flags={m.right.syncBookies} />
                          <FlagList title="Net worth · assets & liabilities" flags={m.right.netWorth} />
                          <FlagList title="1H/2H · 4 separation methods" flags={m.right.fourSeparations} />
                          <FlagList title="Peg importance · Strong I–VII payroll (stats grading)" flags={m.right.pegImportance} limit={8} />
                          <FlagList title="trigger" flags={m.right.trigger} />
                          <FlagList title="allowing" flags={m.right.allowing} />
                          <FlagList title="Hunger" flags={m.right.hunger} />
                          <FlagList title="Scarcity" flags={m.right.scarcity} />
                          <FlagList title="limiting stats · up & down" flags={m.right.limiting} />
                          <FlagList title="Colour verification" flags={m.right.colourVerification} />
                          <ScoringBoard m={m} />
                          <View style={styles.registerBox}>
                            <Text style={styles.registerTitle}>{m.register.label}</Text>
                            <Text style={styles.registerScore}>
                              {m.register.hits}/{m.register.possible}
                              {' · '}Scoring {m.register.scoring.points}/4
                            </Text>
                            <Text style={styles.registerNote}>{m.register.note}</Text>
                          </View>
                        </View>
                      ) : null}

                      {detailTab === 'rule1' ? (
                        <View style={styles.tabBody}>
                          <Text style={styles.sideTitle}>
                            Full-time · Rule 1 · {m.rule1.filter((s) => s.ok).length}/14
                          </Text>
                          {m.rule1.map((s) => (
                            <View key={s.id} style={styles.ruleRow}>
                              <Text style={[styles.ruleN, { color: s.ok ? theme.accentGreen : theme.textFaint }]}>{s.n}</Text>
                              <View style={{ flex: 1 }}>
                                <Text style={[styles.ruleLabel, { color: s.ok ? theme.textPrimary : theme.textMuted }]}>
                                  {s.label}
                                </Text>
                                <Text style={styles.ruleDetail}>{s.valueText} — {s.detail}</Text>
                              </View>
                              <Text style={{ color: s.ok ? theme.accentGreen : theme.textFaint }}>{s.ok ? '✓' : '·'}</Text>
                            </View>
                          ))}
                        </View>
                      ) : null}

                      {detailTab === 'pegs' ? (
                        <View style={styles.tabBody}>
                          <Text style={styles.sideTitle}>Peg · Roman I–VII · {m.total}/{m.max} ({m.strengthPct}%)</Text>
                          <PegBars m={m} />
                          {m.groups.map((g) => {
                            const def = PEG_GROUPS.find((x) => x.id === g.groupId)!;
                            return (
                              <View key={g.groupId} style={styles.groupBlock}>
                                <View style={styles.groupHead}>
                                  <Text style={styles.groupTitle}>{def.roman} · {def.label}</Text>
                                  <Text style={styles.groupScore}>{g.earned}/{g.weight}</Text>
                                </View>
                                <Text style={styles.weightNote}>{def.note}</Text>
                                {g.hits.map((h) => (
                                  <Text key={h.id} style={[styles.flagLine, { color: h.ok ? theme.accentGreen : theme.textMuted }]}>
                                    {h.ok ? '✓' : '·'} {h.label} — {h.detail}
                                  </Text>
                                ))}
                              </View>
                            );
                          })}
                        </View>
                      ) : null}

                      {!m.eligible ? (
                        <Text style={styles.gateReason}>
                          {[...m.homeGate.reasons.map((x) => `Home ${x}`), ...m.awayGate.reasons.map((x) => `Away ${x}`)].join(' · ') || 'Missing league export'}
                        </Text>
                      ) : null}
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>

          <PageControls page={safe} pages={pages} total={filtered.length} from={start + 1} to={start + visible.length} onChange={setPage} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm, marginBottom: spacing.md },
  hint: { fontFamily: fonts.body, fontSize: 12, lineHeight: 17, color: theme.textMuted, marginBottom: spacing.xs },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  col: { flexDirection: 'column' },
  flex: { flexGrow: 1, flexBasis: 160, minWidth: 140 },
  full: { width: '100%', minWidth: 0, flexBasis: 'auto', flexGrow: 0 },
  modeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  modeBtn: {
    borderWidth: 1.5, borderColor: theme.border, borderRadius: layout.borderRadius,
    paddingVertical: spacing.sm, paddingHorizontal: spacing.md, backgroundColor: theme.surface,
  },
  modeBtnOn: { borderColor: theme.accentBlue, backgroundColor: 'rgba(37,99,235,0.08)' },
  modeBtnText: { fontFamily: fonts.bodySemiBold, fontSize: 12, color: theme.textMuted },
  modeBtnTextOn: { color: theme.accentBlue },
  miniBtn: {
    borderWidth: 1, borderColor: theme.border, borderRadius: 999,
    paddingHorizontal: spacing.sm, paddingVertical: 4, backgroundColor: theme.surface,
  },
  resetBtnText: { fontFamily: fonts.bodySemiBold, fontSize: 11, color: theme.accentBlue },
  weightsCard: {
    borderWidth: layout.borderWidth, borderColor: theme.border, borderRadius: layout.borderRadius,
    backgroundColor: theme.surface, padding: spacing.md, gap: spacing.sm,
  },
  weightsHead: { gap: spacing.xs },
  weightsTitle: { fontFamily: fonts.bodySemiBold, fontSize: 13, color: theme.textPrimary },
  weightGrid: { gap: spacing.xs },
  weightRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  weightRank: { fontFamily: fonts.bodySemiBold, fontSize: 11, color: theme.accentBlue, minWidth: 22 },
  weightLabel: { fontFamily: fonts.bodySemiBold, fontSize: 12, color: theme.textPrimary },
  weightNote: { fontFamily: fonts.body, fontSize: 10, color: theme.textMuted, lineHeight: 14 },
  weightInput: {
    width: 56, borderWidth: layout.borderWidth, borderColor: theme.borderStrong, borderRadius: layout.borderRadius,
    paddingHorizontal: spacing.sm, paddingVertical: 6, textAlign: 'center',
    fontFamily: fonts.bodySemiBold, fontSize: 14, color: theme.textPrimary, backgroundColor: theme.surfaceHover,
  },
  weightInputLocked: { opacity: 0.7, backgroundColor: theme.surfaceMuted },
  empty: { fontFamily: fonts.body, fontSize: 13, color: theme.textMuted, textAlign: 'center', paddingVertical: spacing.lg },
  summaryStrip: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, marginTop: spacing.xs },
  countLine: { fontFamily: fonts.bodyMedium, fontSize: 12, color: theme.textMuted },
  summaryPills: { flexDirection: 'row', gap: spacing.sm },
  summaryPill: { fontFamily: fonts.bodySemiBold, fontSize: 11 },
  list: { gap: spacing.sm, marginTop: spacing.xs },
  card: {
    borderWidth: layout.borderWidth, borderColor: theme.border, borderLeftWidth: 4,
    borderRadius: layout.borderRadius, backgroundColor: theme.surface, padding: spacing.md, gap: 6,
  },
  cardGated: { opacity: 0.85 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.sm },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tierBadge: {
    fontFamily: fonts.bodySemiBold, fontSize: 9, letterSpacing: 0.6,
    borderWidth: 1, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 2, overflow: 'hidden',
  },
  fixture: { fontFamily: fonts.bodySemiBold, fontSize: 15, color: theme.textPrimary, flexShrink: 1 },
  meta: { fontFamily: fonts.body, fontSize: 11, color: theme.textMuted, marginTop: 2 },
  headline: { fontFamily: fonts.bodySemiBold, fontSize: 12, marginTop: 4 },
  scoreBox: { alignItems: 'flex-end' },
  scoreValue: { fontFamily: fonts.display, fontSize: 22 },
  scorePct: { fontFamily: fonts.bodySemiBold, fontSize: 11, color: theme.textMuted },
  keyReads: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  keyCell: {
    borderWidth: 1, borderColor: theme.border, borderRadius: 6,
    paddingHorizontal: 8, paddingVertical: 4, minWidth: 72, backgroundColor: theme.surfaceHover,
  },
  keyLabel: { fontFamily: fonts.bodySemiBold, fontSize: 9, color: theme.textMuted, textTransform: 'uppercase' },
  keyValue: { fontFamily: fonts.bodySemiBold, fontSize: 13, color: theme.textPrimary },
  siphoCard: {
    borderWidth: 1, borderColor: theme.border, borderRadius: layout.borderRadius,
    padding: spacing.sm, gap: 2, backgroundColor: theme.surfaceHover, marginTop: 4,
  },
  siphoSide: { fontFamily: fonts.bodySemiBold, fontSize: 12, color: theme.textPrimary, marginBottom: 2 },
  siphoHead: { fontFamily: fonts.bodySemiBold, fontSize: 11, color: theme.accentBlue, marginTop: 4 },
  siphoLine: { fontFamily: fonts.body, fontSize: 11, color: theme.textPrimary, lineHeight: 15 },
  whyOne: { fontFamily: fonts.body, fontSize: 11, color: theme.accentGreen, lineHeight: 15 },
  watchOne: { fontFamily: fonts.body, fontSize: 11, color: theme.accentOrange, lineHeight: 15 },
  tapHint: { fontFamily: fonts.body, fontSize: 10, color: theme.textFaint },
  detail: { marginTop: 6, gap: 8 },
  tabRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tabBtn: {
    borderWidth: 1, borderColor: theme.border, borderRadius: 999,
    paddingHorizontal: 10, paddingVertical: 5, backgroundColor: theme.surfaceHover,
  },
  tabBtnOn: { borderColor: theme.accentBlue, backgroundColor: 'rgba(37,99,235,0.10)' },
  tabText: { fontFamily: fonts.bodySemiBold, fontSize: 11, color: theme.textMuted },
  tabTextOn: { color: theme.accentBlue },
  tabBody: { gap: 6 },
  verdictBox: { gap: 8 },
  callLine: { fontFamily: fonts.bodySemiBold, fontSize: 14, color: theme.textPrimary, lineHeight: 20 },
  whyBlock: { gap: 3 },
  sectionEyebrow: { fontFamily: fonts.bodySemiBold, fontSize: 10, color: theme.textFaint, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 2 },
  whyLine: { fontFamily: fonts.body, fontSize: 12, color: theme.accentGreen, lineHeight: 17 },
  watchLine: { fontFamily: fonts.body, fontSize: 12, color: theme.accentOrange, lineHeight: 17 },
  detailLine: { fontFamily: fonts.body, fontSize: 11, color: theme.textMuted, lineHeight: 16 },
  gateReason: { fontFamily: fonts.body, fontSize: 11, color: theme.loss, lineHeight: 16 },
  sideTitle: { fontFamily: fonts.bodySemiBold, fontSize: 13, color: theme.textPrimary, marginBottom: 2 },
  block: {
    borderWidth: 1, borderColor: theme.border, borderRadius: layout.borderRadius,
    padding: spacing.sm, backgroundColor: theme.surfaceHover, gap: 3, marginBottom: 2,
  },
  blockHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  blockTitle: { fontFamily: fonts.bodySemiBold, fontSize: 11, color: theme.textPrimary },
  blockCount: { fontFamily: fonts.bodySemiBold, fontSize: 10, color: theme.textMuted },
  flagLine: { fontFamily: fonts.body, fontSize: 11, lineHeight: 15 },
  flagDetail: { color: theme.textMuted },
  more: { fontFamily: fonts.body, fontSize: 10, color: theme.textFaint },
  practicalRow: {
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border,
    paddingTop: 6, marginTop: 4, gap: 2,
  },
  practicalSector: { fontFamily: fonts.bodySemiBold, fontSize: 12, color: theme.accentBlue },
  practicalExample: { fontFamily: fonts.body, fontSize: 11, color: theme.textMuted, lineHeight: 15 },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  statCell: {
    borderWidth: 1, borderColor: theme.border, borderRadius: 6,
    paddingHorizontal: 6, paddingVertical: 4, minWidth: 64, backgroundColor: theme.surface,
  },
  statKey: { fontFamily: fonts.bodySemiBold, fontSize: 9, color: theme.textMuted, textTransform: 'uppercase' },
  statVal: { fontFamily: fonts.bodySemiBold, fontSize: 12, color: theme.textPrimary },
  registerBox: {
    borderWidth: 1.5, borderColor: theme.accentBlue, borderRadius: layout.borderRadius,
    padding: spacing.sm, backgroundColor: 'rgba(37,99,235,0.06)', gap: 2, marginTop: 4,
  },
  registerTitle: { fontFamily: fonts.bodySemiBold, fontSize: 12, color: theme.accentBlue },
  registerScore: { fontFamily: fonts.display, fontSize: 20, color: theme.textPrimary },
  registerNote: { fontFamily: fonts.body, fontSize: 10, color: theme.textMuted, lineHeight: 14 },
  pegBars: { gap: 4 },
  pegBarRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pegBarLabel: { fontFamily: fonts.bodySemiBold, fontSize: 10, color: theme.textMuted, width: 22 },
  pegBarTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: theme.surfaceMuted, overflow: 'hidden' },
  pegBarFill: { height: 8, borderRadius: 4 },
  pegBarScore: { fontFamily: fonts.bodySemiBold, fontSize: 10, color: theme.textPrimary, width: 36, textAlign: 'right' },
  ruleRow: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border,
  },
  ruleN: { fontFamily: fonts.bodySemiBold, fontSize: 12, width: 18, marginTop: 1 },
  ruleLabel: { fontFamily: fonts.bodySemiBold, fontSize: 12 },
  ruleDetail: { fontFamily: fonts.body, fontSize: 10, color: theme.textMuted, lineHeight: 14 },
  groupBlock: {
    borderWidth: 1, borderColor: theme.border, borderRadius: layout.borderRadius,
    padding: spacing.sm, backgroundColor: theme.surfaceHover, gap: 3,
  },
  groupHead: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  groupTitle: { fontFamily: fonts.bodySemiBold, fontSize: 12, color: theme.textPrimary, flex: 1 },
  groupScore: { fontFamily: fonts.bodySemiBold, fontSize: 12, color: theme.accentBlue },
});
