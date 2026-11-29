/**
 * Probability checker UI for Strategy Builder — scores upcoming fixtures with
 * the seven peg graders. Does not alter listing / grade-qualification results.
 */
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import PageControls, { PAGE_SIZE } from '@/components/shared/PageControls';
import FilterDropdown from '@/components/shared/FilterDropdown';
import type { Fixture } from '@/services/oddAlerts';
import type { LeagueBundle } from '@/utils/strategyBuilder';
import {
  BTTS_PROB_FLOOR,
  MEASUREMENT_MARKETS,
  PEG_GROUPS,
  measureFixture,
  resolveWeights,
  sortMeasurements,
  systemWeights,
  type MeasurementMarket,
  type MeasureListItem,
  type MeasureSort,
  type PegGroupId,
  type PegWeights,
  type PointMode,
} from '@/utils/fixtureMeasurement';
import { fonts, layout, spacing, theme } from '@/styles/theme';

const ALL = 'all';

type Props = {
  fixtures: Fixture[];
  bundles: LeagueBundle[];
  loading?: boolean;
  narrow?: boolean;
};

function kickoffLabel(unix: number, fallback: string): string {
  if (!Number.isFinite(unix) || unix <= 0) return fallback;
  try {
    return new Date(unix * 1000).toLocaleString(undefined, {
      weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
    });
  } catch { return fallback; }
}

function strengthTone(pct: number): string {
  if (pct >= 65) return theme.accentGreen;
  if (pct >= 45) return theme.yellow;
  return theme.loss;
}

export default function FixtureMeasurementPanel({ fixtures, bundles, loading, narrow }: Props) {
  const [market, setMarket] = useState<MeasurementMarket>('ft_btts');
  const [pointMode, setPointMode] = useState<PointMode>('system');
  const [manual, setManual] = useState<PegWeights>(() => systemWeights());
  const [sort, setSort] = useState<MeasureSort>('probability');
  const [league, setLeague] = useState(ALL);
  const [eligibleOnly, setEligibleOnly] = useState(true);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const weights = useMemo(() => resolveWeights(pointMode, manual), [pointMode, manual]);

  const bundleByComp = useMemo(() => {
    const m = new Map<string, LeagueBundle>();
    for (const b of bundles) m.set(b.competition, b);
    return m;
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
        stats: bundle?.stats,
        market,
        weights,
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
  }, [fixtures, bundleByComp, market, weights, sort]);

  const leagueOptions = useMemo(() => {
    const names = [...new Set(rows.map((r) => r.competition))].sort();
    return [{ value: ALL, label: 'All leagues' }, ...names.map((n) => ({ value: n, label: n }))];
  }, [rows]);

  const filtered = useMemo(() => {
    let list = rows;
    if (league !== ALL) list = list.filter((r) => r.competition === league);
    if (eligibleOnly) list = list.filter((r) => r.measurement.eligible);
    return list;
  }, [rows, league, eligibleOnly]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safe = Math.min(page, pages);
  const start = (safe - 1) * PAGE_SIZE;
  const visible = filtered.slice(start, start + PAGE_SIZE);

  const setWeight = (id: PegGroupId, raw: string) => {
    const n = Number(raw);
    setManual((cur) => ({ ...cur, [id]: Number.isFinite(n) ? n : 0 }));
    setPointMode('manual');
  };

  const resetSystem = () => {
    setManual(systemWeights());
    setPointMode('system');
  };

  const marketMeta = MEASUREMENT_MARKETS.find((m) => m.value === market);

  return (
    <View style={styles.wrap}>
      <Text style={styles.hint}>
        Probability checker — scores upcoming fixtures with seven peg graders. Listing / grade-qualification stays untouched.
        Gate: overall ≥ 8 · home ≥ 4 · away ≥ 4. Round 1 market: {marketMeta?.label ?? 'FT BTTS'} (venue BTTS ≥ {BTTS_PROB_FLOOR}%).
      </Text>

      <View style={[styles.row, narrow && styles.col]}>
        <FilterDropdown
          label="Market"
          value={market}
          options={MEASUREMENT_MARKETS.map((m) => ({ value: m.value, label: m.label }))}
          onChange={(v) => setMarket(v as MeasurementMarket)}
          style={narrow ? styles.full : styles.flex}
        />
        <FilterDropdown
          label="Arrange"
          value={sort}
          options={[
            { value: 'probability', label: 'By probability' },
            { value: 'kickoff', label: 'By kick-off' },
            { value: 'fixture', label: 'By fixture name' },
          ]}
          onChange={(v) => { setSort(v as MeasureSort); setPage(1); }}
          style={narrow ? styles.full : styles.flex}
        />
        <FilterDropdown
          label="League"
          value={league}
          options={leagueOptions}
          onChange={(v) => { setLeague(v); setPage(1); }}
          style={narrow ? styles.full : styles.flex}
        />
      </View>

      <View style={styles.modeRow}>
        {([['system', 'System points'], ['manual', 'My points']] as const).map(([v, label]) => {
          const on = pointMode === v;
          return (
            <Pressable
              key={v}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => setPointMode(v)}
              style={[styles.modeBtn, on && styles.modeBtnOn]}
            >
              <Text style={[styles.modeBtnText, on && styles.modeBtnTextOn]}>{label}</Text>
            </Pressable>
          );
        })}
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
        {pointMode === 'manual' ? (
          <Pressable accessibilityRole="button" onPress={resetSystem} style={styles.resetBtn}>
            <Text style={styles.resetBtnText}>Reset to system</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.weightsCard}>
        <Text style={styles.weightsTitle}>
          Peg graders · {pointMode === 'system' ? 'system weights (1→7 pts)' : 'your weights'}
        </Text>
        <View style={styles.weightGrid}>
          {PEG_GROUPS.map((g) => (
            <View key={g.id} style={styles.weightRow}>
              <View style={styles.weightMeta}>
                <Text style={styles.weightRank}>G{g.rank}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.weightLabel}>{g.short}</Text>
                  <Text style={styles.weightNote} numberOfLines={2}>{g.note}</Text>
                </View>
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
      </View>

      {loading ? (
        <Text style={styles.empty}>Building league stats for the measurement scan…</Text>
      ) : filtered.length === 0 ? (
        <Text style={styles.empty}>
          {rows.length === 0
            ? 'No upcoming fixtures in the capped leagues yet.'
            : eligibleOnly
              ? 'No eligible fixtures (need 8 overall · 4 home · 4 away each side). Turn off “Eligible only” to inspect gated rows.'
              : 'No fixtures match this league filter.'}
        </Text>
      ) : (
        <>
          <Text style={styles.countLine}>
            {filtered.length} fixture{filtered.length === 1 ? '' : 's'} · preferred {marketMeta?.preferred ?? 'BTTS Yes'}
          </Text>
          <PageControls page={safe} pages={pages} total={filtered.length} from={start + 1} to={start + visible.length} onChange={setPage} />
          <View style={styles.list}>
            {visible.map((r) => {
              const open = openKey === r.key;
              const m = r.measurement;
              return (
                <Pressable
                  key={r.key}
                  accessibilityRole="button"
                  onPress={() => setOpenKey(open ? null : r.key)}
                  style={[styles.card, !m.eligible && styles.cardGated]}
                >
                  <View style={styles.cardTop}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.fixture} numberOfLines={1}>{r.homeName} vs {r.awayName}</Text>
                      <Text style={styles.meta} numberOfLines={1}>
                        {r.competition} · {kickoffLabel(r.kickoffUnix, r.source.kickoff)}
                      </Text>
                    </View>
                    <View style={styles.scoreBox}>
                      <Text style={[styles.scoreValue, { color: strengthTone(m.strengthPct) }]}>
                        {m.total}/{m.max}
                      </Text>
                      <Text style={styles.scorePct}>{m.strengthPct}%</Text>
                    </View>
                  </View>

                  <View style={styles.pillRow}>
                    {m.eligible ? (
                      <Text style={[styles.pill, { color: theme.accentGreen }]}>Eligible</Text>
                    ) : (
                      <Text style={[styles.pill, { color: theme.loss }]}>Gated</Text>
                    )}
                    {m.strategyLetter ? (
                      <Text style={styles.pill}>Letter {m.strategyLetter}</Text>
                    ) : null}
                    {m.topMarkets.map((t) => (
                      <Text key={t} style={styles.pill}>{t}</Text>
                    ))}
                  </View>

                  {open ? (
                    <View style={styles.detail}>
                      <Text style={styles.detailLine}>
                        Home BTTS (H) {m.home.venueBtts == null ? '—' : `${Math.round(m.home.venueBtts)}%`}
                        {' · '}Away BTTS (A) {m.away.venueBtts == null ? '—' : `${Math.round(m.away.venueBtts)}%`}
                        {' · '}MP H {m.home.overallMp ?? '—'}/{m.home.homeMp ?? '—'}/{m.home.awayMp ?? '—'}
                        {' · '}A {m.away.overallMp ?? '—'}/{m.away.homeMp ?? '—'}/{m.away.awayMp ?? '—'}
                      </Text>
                      {m.characterMixNote ? (
                        <Text style={styles.detailLine}>{m.characterMixNote}</Text>
                      ) : null}
                      {!m.eligible ? (
                        <Text style={styles.gateReason}>
                          {[...m.homeGate.reasons.map((x) => `Home ${x}`), ...m.awayGate.reasons.map((x) => `Away ${x}`)].join(' · ') || 'Missing league export'}
                        </Text>
                      ) : null}
                      {m.groups.map((g) => {
                        const def = PEG_GROUPS.find((x) => x.id === g.groupId)!;
                        return (
                          <View key={g.groupId} style={styles.groupBlock}>
                            <View style={styles.groupHead}>
                              <Text style={styles.groupTitle}>G{def.rank} · {def.label}</Text>
                              <Text style={styles.groupScore}>{g.earned}/{g.weight}</Text>
                            </View>
                            {g.hits.map((h) => (
                              <Text key={h.id} style={[styles.hitLine, { color: h.ok ? theme.accentGreen : theme.textMuted }]}>
                                {h.ok ? '✓' : '·'} {h.label} — {h.detail}
                              </Text>
                            ))}
                          </View>
                        );
                      })}
                    </View>
                  ) : (
                    <Text style={styles.tapHint}>Tap for peg breakdown</Text>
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
  hint: { fontFamily: fonts.body, fontSize: 11, lineHeight: 16, color: theme.textMuted, marginBottom: spacing.xs },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  col: { flexDirection: 'column' },
  flex: { flexGrow: 1, flexBasis: 160, minWidth: 140 },
  full: { width: '100%', minWidth: 0, flexBasis: 'auto', flexGrow: 0 },
  modeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  modeBtn: {
    borderWidth: 1.5, borderColor: theme.border, borderRadius: layout.borderRadius,
    paddingVertical: spacing.sm, paddingHorizontal: spacing.md, backgroundColor: theme.surface,
  },
  modeBtnOn: { borderColor: theme.accentPurple, backgroundColor: 'rgba(124,58,237,0.08)' },
  modeBtnText: { fontFamily: fonts.bodySemiBold, fontSize: 12, color: theme.textMuted },
  modeBtnTextOn: { color: theme.accentPurple },
  resetBtn: {
    borderWidth: 1.5, borderColor: theme.border, borderRadius: 999,
    paddingHorizontal: spacing.md, paddingVertical: 6, backgroundColor: theme.surface, alignSelf: 'center',
  },
  resetBtnText: { fontFamily: fonts.bodySemiBold, fontSize: 11, color: theme.accentBlue },
  weightsCard: {
    borderWidth: layout.borderWidth, borderColor: theme.border, borderRadius: layout.borderRadius,
    backgroundColor: theme.surface, padding: spacing.md, gap: spacing.sm,
  },
  weightsTitle: { fontFamily: fonts.bodySemiBold, fontSize: 13, color: theme.textPrimary },
  weightGrid: { gap: spacing.xs },
  weightRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  weightMeta: { flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, minWidth: 0 },
  weightRank: {
    fontFamily: fonts.bodySemiBold, fontSize: 11, color: theme.accentPurple,
    minWidth: 22, marginTop: 2,
  },
  weightLabel: { fontFamily: fonts.bodySemiBold, fontSize: 12, color: theme.textPrimary },
  weightNote: { fontFamily: fonts.body, fontSize: 10, color: theme.textMuted, lineHeight: 14 },
  weightInput: {
    width: 56, borderWidth: layout.borderWidth, borderColor: theme.borderStrong, borderRadius: layout.borderRadius,
    paddingHorizontal: spacing.sm, paddingVertical: 6, textAlign: 'center',
    fontFamily: fonts.bodySemiBold, fontSize: 14, color: theme.textPrimary, backgroundColor: theme.surfaceHover,
  },
  weightInputLocked: { opacity: 0.7, backgroundColor: theme.surfaceMuted },
  empty: { fontFamily: fonts.body, fontSize: 13, color: theme.textMuted, textAlign: 'center', paddingVertical: spacing.lg },
  countLine: { fontFamily: fonts.bodyMedium, fontSize: 12, color: theme.textMuted, marginTop: spacing.xs },
  list: { gap: spacing.sm, marginTop: spacing.xs },
  card: {
    borderWidth: layout.borderWidth, borderColor: theme.border, borderLeftWidth: 4, borderLeftColor: theme.accentPurple,
    borderRadius: layout.borderRadius, backgroundColor: theme.surface, padding: spacing.md, gap: 6,
  },
  cardGated: { borderLeftColor: theme.textFaint, opacity: 0.85 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.sm },
  fixture: { fontFamily: fonts.bodySemiBold, fontSize: 15, color: theme.textPrimary },
  meta: { fontFamily: fonts.body, fontSize: 11, color: theme.textMuted, marginTop: 2 },
  scoreBox: { alignItems: 'flex-end' },
  scoreValue: { fontFamily: fonts.display, fontSize: 22 },
  scorePct: { fontFamily: fonts.bodySemiBold, fontSize: 11, color: theme.textMuted },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: {
    fontFamily: fonts.bodySemiBold, fontSize: 10, color: theme.textPrimary,
    borderWidth: 1, borderColor: theme.border, borderRadius: 999,
    paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden',
  },
  tapHint: { fontFamily: fonts.body, fontSize: 10, color: theme.textFaint },
  detail: { marginTop: 4, gap: 6 },
  detailLine: { fontFamily: fonts.body, fontSize: 11, color: theme.textMuted, lineHeight: 16 },
  gateReason: { fontFamily: fonts.body, fontSize: 11, color: theme.loss, lineHeight: 16 },
  groupBlock: {
    borderWidth: 1, borderColor: theme.border, borderRadius: layout.borderRadius,
    padding: spacing.sm, backgroundColor: theme.surfaceHover, gap: 3,
  },
  groupHead: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  groupTitle: { fontFamily: fonts.bodySemiBold, fontSize: 12, color: theme.textPrimary, flex: 1 },
  groupScore: { fontFamily: fonts.bodySemiBold, fontSize: 12, color: theme.accentPurple },
  hitLine: { fontFamily: fonts.body, fontSize: 11, lineHeight: 15 },
});
