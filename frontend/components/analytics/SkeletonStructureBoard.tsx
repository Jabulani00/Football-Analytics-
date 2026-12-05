/**
 * Skeleton structure board — Page 1 (FT Rule 1) + Page 2 (Left Tools / Right Strategy)
 * + PEG M1/M2 · T/L · T/LL · DA · practical sectors.
 * Reference map always; optional live fill when a fixture measurement is open.
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useState } from 'react';

import { PEG_GROUPS, SYSTEM_WEIGHTS, type FixtureMeasurement } from '@/utils/fixtureMeasurement';
import { PEG_PRACTICAL_EXAMPLES, m1BandLabel } from '@/utils/pegAllocation';
import { fonts, layout, spacing, theme } from '@/styles/theme';

const RULE1_MAP = [
  { n: '1–2', label: 'Home / Away · FT league + team stats' },
  { n: '3–4', label: 'Character mixing' },
  { n: '5–6', label: '1st Half · league + team stats' },
  { n: '7–8', label: '2nd Half · league + team stats' },
  { n: '9–10', label: 'last 5 / Recent · team stats' },
  { n: '11–12', label: 'last game' },
  { n: '13–14', label: '1st H / 2nd H relation · 4 Separators' },
] as const;

const LEFT_TOOLS = [
  'Above/below the league Avg stats',
  'PPG · Sc/m · Conc/m · Sc% · Conc% · BTTS% · AVG · FTS · CS',
  'Scoring · 4 points · Sc/m · Sc% · Sc/F · Sc 1H↔2H (each = 1)',
  'Conceding · Conc* · Conc% · Conc/m · Conc/F',
  'DA H/A · DA 1H/2H · DA Colour · DA Opposites · DA Strength',
  'Team strengths & weaknesses · PPG · Sc/Conc · CS · character · PD compare',
  'PEG · M1 (60 up · 40 (M) · down) · M2 (thirds) · T/L · T/LL · Non DA Peg / DA Peg',
  'Called stat · Non DA Peg (M1/M2 · T/L · T/LL) + DA Peg · H/A (+ dominant list)',
] as const;

const RIGHT_STRATEGY = [
  'Clear objective · Over/Under 2.5 · league 55%+ or top tier',
  'Factors for LESS goals (8) · Factors for MORE goals (character mix)',
  'More-goals concoctions · Sc↑+Conc · Conc+Conc · DA-type FT/1H/2H',
  'Scarcity agent · Peg high · factor ledger tags more/less',
  'Factor points · allocatable like Peg · present factors earn pts',
  'Holistic · Strong I–VII grades + factor pts → combined prediction',
  'T1 / T2 / concoction counting · group & single calls',
  'Sc/m · Sc% · Sc* · Sc/F as characters · Top / Middle tier',
  'Hidden things · sync bookies · net worth · 4 separations',
  'Peg importance · Strong I–VII payroll (1·A … 3·A) · DA / non-DA',
  'trigger · allowing · Hunger · Scarcity · limiting · Colour',
  '→ register the Score · goals ↑ / goals ↓',
] as const;

type Props = {
  /** When set, fill the map with live fixture reads. */
  live?: FixtureMeasurement | null;
  /** Compact strip for Strategy Builder chrome. */
  compact?: boolean;
};

export default function SkeletonStructureBoard({ live, compact }: Props) {
  const [open, setOpen] = useState(!compact);

  const ruleHits = live ? live.rule1.filter((s) => s.ok).length : null;
  const pegReads = live?.left.pegReads;

  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((x) => !x)}
        style={styles.head}
      >
        <Text style={styles.title}>
          Skeleton · Full-time Rule 1 · Left Tools (M1/M2) · Right Strategy · Peg
        </Text>
        <Text style={styles.toggle}>{open ? 'Hide map' : 'Show map'}</Text>
      </Pressable>

      {!open ? (
        <Text style={styles.teaser}>
          Gate 8/4/4 · 14 Rule 1 slots · Tools ↔ Strategy → register the Score · Peg Gr 1=7 … Gr 7=1
          {live ? ` · live ${live.total}/${live.max} · Rule 1 ${ruleHits}/14` : ''}
        </Text>
      ) : (
        <View style={styles.body}>
          <View style={styles.gateRow}>
            <Text style={styles.gateChip}>Overall MP ≥ 8</Text>
            <Text style={styles.gateChip}>Home MP ≥ 4</Text>
            <Text style={styles.gateChip}>Away MP ≥ 4</Text>
            {live ? (
              <Text style={[styles.gateChip, { borderColor: live.eligible ? theme.accentGreen : theme.loss }]}>
                {live.eligible ? 'Gate pass' : 'Gated'}
              </Text>
            ) : null}
          </View>

          <Text style={styles.section}>Page 1 · Full-time Rule 1 · 14 slots</Text>
          {RULE1_MAP.map((row) => (
            <Text key={row.n} style={styles.line}>
              <Text style={styles.n}>{row.n}</Text>  {row.label}
            </Text>
          ))}
          {live ? (
            <Text style={styles.liveNote}>
              Live · {ruleHits}/14 · {live.verdict.call}
            </Text>
          ) : null}

          <View style={styles.split}>
            <View style={styles.col}>
              <Text style={styles.section}>Page 2 · Left · Tools (M 1 / M 2)</Text>
              {LEFT_TOOLS.map((t) => (
                <Text key={t} style={styles.line}>· {t}</Text>
              ))}
            </View>
            <View style={styles.col}>
              <Text style={styles.section}>Page 2 · Right · Strategy</Text>
              {RIGHT_STRATEGY.map((t) => (
                <Text key={t} style={styles.line}>· {t}</Text>
              ))}
            </View>
          </View>

          <Text style={styles.section}>PEG grouping · M1 & M2 separate · T/L · T/LL · DA</Text>
          <Text style={styles.line}>M1 · up 60–100% · (M) 40–59.9% · down 0–39.9%</Text>
          <Text style={styles.line}>M2 · divide table by 3 · Top tier · Middle tier · Bottom tier</Text>
          <Text style={styles.line}>T/L · one league · big→small · e.g. 6/16</Text>
          <Text style={styles.line}>T/LL · all active leagues one pot · Top/Bottom 200 strong/weak · e.g. 8/200</Text>
          <Text style={styles.line}>DA H/A · Home−Away · + Home dominant · − Away dominant · 0 not a DA · Home/Away dominant lists</Text>
          <Text style={styles.line}>DA 1H/2H · 1H−2H · DA Colour · character · DA Opposites · pairs · DA Strength · PPG/CS/PD</Text>
          <Text style={styles.line}>DA Peg · T/L · T/LL difference ranks (same sign rules as DA H/A)</Text>

          {pegReads ? (
            <View style={styles.liveBox}>
              <Text style={styles.section}>Live allocation · BTTS% · Non DA Peg / DA Peg · H/A</Text>
              {([
                ['Home T/L · Non DA Peg', pegReads.homeTl.normal],
                ['Home T/L · DA Peg · H/A', pegReads.homeTl.da],
                ['Away T/L · Non DA Peg', pegReads.awayTl.normal],
                ['Away T/L · DA Peg · H/A', pegReads.awayTl.da],
              ] as const).map(([label, read]) => (
                <Text key={label} style={styles.line}>
                  {label} · {read.position ?? '—'}
                  {read.m1Band ? ` · M1 ${read.m1Band} (${m1BandLabel(read.m1Band)})` : ''}
                  {read.m2Tier ? ` · M2 ${read.m2Tier}` : ''}
                  {read.da ? ` · ${read.da.sign} ${read.da.dominant}` : ''}
                  {read.dominantPosition ? ` · list ${read.dominantPosition}` : ''}
                </Text>
              ))}
              {pegReads.homeTll ? (
                <>
                  <Text style={styles.line}>
                    Home T/LL Normal · {pegReads.homeTll.normal.position ?? '—'}
                    {pegReads.homeTll.normal.m1Band ? ` · M1 ${pegReads.homeTll.normal.m1Band}` : ''}
                    {pegReads.homeTll.normal.m2Tier ? ` · M2 ${pegReads.homeTll.normal.m2Tier}` : ''}
                  </Text>
                  <Text style={styles.line}>
                    Away T/LL Normal · {pegReads.awayTll?.normal.position ?? '—'}
                    {pegReads.awayTll?.normal.m1Band ? ` · M1 ${pegReads.awayTll.normal.m1Band}` : ''}
                    {pegReads.awayTll?.normal.m2Tier ? ` · M2 ${pegReads.awayTll.normal.m2Tier}` : ''}
                  </Text>
                </>
              ) : (
                <Text style={styles.muted}>T/LL fills when world bundles are loaded (open card in Measure).</Text>
              )}
              {(live?.left.pegCallLines ?? []).map((board) => (
                <View key={`sipho-${board.side}`}>
                  <Text style={styles.section}>{board.side} · Non DA Peg</Text>
                  {board.nonDa.map((line) => (
                    <Text key={line} style={styles.line}>{line}</Text>
                  ))}
                  <Text style={styles.section}>{board.side} · DA Peg · H/A</Text>
                  {board.da.map((line) => (
                    <Text key={line} style={styles.line}>{line}</Text>
                  ))}
                </View>
              ))}
            </View>
          ) : null}

          <Text style={styles.section}>Where they work · Tools ↔ Strategy & scoring</Text>
          {PEG_PRACTICAL_EXAMPLES.map((ex) => (
            <View key={ex.id} style={styles.practical}>
              <Text style={styles.sector}>{ex.sector}</Text>
              <Text style={styles.line}>Tools · {ex.tool}</Text>
              <Text style={styles.line}>Strategy & scoring · {ex.strategy}</Text>
              <Text style={styles.muted}>{ex.example}</Text>
            </View>
          ))}

          <Text style={styles.section}>
            Peg · Stats Grading Strong I–VII payroll · I = 7 … VII = 1 · some DA / some non-DA
          </Text>
          {PEG_GROUPS.map((g) => (
            <Text key={g.id} style={styles.line}>
              Strong {g.roman} · {g.combined} · {g.da ? 'DA' : 'non-DA'} · {g.label}
              {live ? ` · ${live.groups.find((x) => x.groupId === g.id)?.earned ?? 0}/${SYSTEM_WEIGHTS[g.id]}` : ` · ${SYSTEM_WEIGHTS[g.id]} pts`}
            </Text>
          ))}

          {live?.scoringPoints ? (
            <View style={styles.liveBox}>
              <Text style={styles.section}>
                Scoring · {live.scoringPoints.points}/4 points
              </Text>
              {live.scoringPoints.items.map((it) => (
                <Text key={it.id} style={styles.line}>
                  {it.ok ? '✓' : '·'} {it.label} — {it.detail}
                </Text>
              ))}
            </View>
          ) : null}

          {live?.holistic ? (
            <View style={styles.liveBox}>
              <Text style={styles.section}>{live.holistic.prediction}</Text>
              <Text style={styles.line}>
                Combined {live.holistic.combinedTotal}/{live.holistic.combinedMax}
                {` · Holistic ${live.holistic.score}`}
                {` · Grades ${live.holistic.gradeEarned}/${live.holistic.gradeMax}`}
                {` · Factors ${live.holistic.factorEarned}/${live.holistic.factorMax}`}
              </Text>
              <Text style={styles.muted}>{live.holistic.detail}</Text>
              {live.factorPoints.present.length > 0 ? (
                <Text style={styles.muted}>
                  Present · {live.factorPoints.present.length} factors · Less {live.factorPoints.lessEarned}/{live.factorPoints.lessMax} · More {live.factorPoints.moreEarned}/{live.factorPoints.moreMax}
                </Text>
              ) : null}
            </View>
          ) : null}

          {live?.register ? (
            <View style={styles.register}>
              <Text style={styles.section}>{live.register.label}</Text>
              <Text style={styles.line}>
                {live.register.hits}/{live.register.possible}
                {` · Scoring ${live.register.scoring.points}/4`}
                {` · ${live.register.note}`}
              </Text>
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderWidth: layout.borderWidth,
    borderColor: theme.border,
    borderRadius: layout.borderRadius,
    backgroundColor: theme.surface,
    padding: spacing.md,
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  wrapCompact: { padding: spacing.sm },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  title: { flex: 1, fontFamily: fonts.bodySemiBold, fontSize: 13, color: theme.textPrimary },
  toggle: { fontFamily: fonts.bodySemiBold, fontSize: 11, color: theme.accentBlue },
  teaser: { fontFamily: fonts.body, fontSize: 11, color: theme.textMuted, lineHeight: 15 },
  body: { gap: 4, marginTop: 4 },
  gateRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 4 },
  gateChip: {
    fontFamily: fonts.bodySemiBold, fontSize: 10, color: theme.textPrimary,
    borderWidth: 1, borderColor: theme.border, borderRadius: 4,
    paddingHorizontal: 6, paddingVertical: 3, overflow: 'hidden',
  },
  section: {
    fontFamily: fonts.bodySemiBold, fontSize: 11, color: theme.accentBlue,
    textTransform: 'uppercase', letterSpacing: 0.4, marginTop: 8, marginBottom: 2,
  },
  line: { fontFamily: fonts.body, fontSize: 11, color: theme.textPrimary, lineHeight: 15 },
  n: { fontFamily: fonts.bodySemiBold, color: theme.accentBlue },
  muted: { fontFamily: fonts.body, fontSize: 11, color: theme.textMuted, lineHeight: 15 },
  liveNote: { fontFamily: fonts.bodySemiBold, fontSize: 11, color: theme.accentGreen, marginTop: 4 },
  liveBox: {
    borderWidth: 1, borderColor: theme.border, borderRadius: layout.borderRadius,
    padding: spacing.sm, backgroundColor: theme.surfaceHover, gap: 2, marginTop: 4,
  },
  split: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  col: { flexGrow: 1, flexBasis: 160, minWidth: 140, gap: 2 },
  practical: { marginTop: 4, gap: 1, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border, paddingTop: 4 },
  sector: { fontFamily: fonts.bodySemiBold, fontSize: 12, color: theme.accentBlue },
  register: {
    marginTop: 6, borderWidth: 1, borderColor: theme.accentGreen, borderRadius: layout.borderRadius,
    padding: spacing.sm, backgroundColor: 'rgba(22,163,74,0.06)',
  },
});
