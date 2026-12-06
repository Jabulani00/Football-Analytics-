/**
 * Progressive per-league Strategy data loader.
 *
 * Avoids mounting thousands of React Query observers for the full scan set.
 * Queues every needed league, fetches with bounded concurrency via
 * queryClient.fetchQuery (cache + staleTime still apply), and accumulates
 * results. Full coverage is preserved — only peak heap / network is capped.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import type { LiveCompetition } from '@/hooks/useLiveCompetitions';
import {
  fetchAllFixturesBetween,
  fetchSeasonStandings,
  seasonWindowUnix,
  type RawFixture,
} from '@/services/oddAlerts';
import { clientStaleTime } from '@/services/oddAlertsCachePolicy';
import { buildLeagueStatsLive } from '@/services/statsBuilder';
import type { TeamStatsExport } from '@/types/data';
import type { TimingRow } from '@/utils/strategyBuilder';

/** Simultaneous season builds — keeps browser heap from exploding. */
export const STRATEGY_FETCH_CONCURRENCY = 3;

export type LeagueDataNeed = {
  export: boolean;
  fixtures: boolean;
  timing: boolean;
};

type TimingPack = TimingRow[];

export type QueuedLeagueData = {
  exportsById: Map<number, TeamStatsExport>;
  fixturesById: Map<number, RawFixture[]>;
  timingById: Map<number, TimingPack>;
  /** Leagues still waiting or in-flight for any needed slice. */
  pendingCount: number;
  /** How many export targets finished vs total. */
  exportDone: number;
  exportTotal: number;
  fetching: boolean;
  /** Bumps when maps change so consumers can memoize. */
  revision: number;
};

export function useQueuedLeagueData(
  leagues: LiveCompetition[],
  needFor: (comp: LiveCompetition) => LeagueDataNeed,
): QueuedLeagueData {
  const qc = useQueryClient();
  const [exportsById, setExportsById] = useState(() => new Map<number, TeamStatsExport>());
  const [fixturesById, setFixturesById] = useState(() => new Map<number, RawFixture[]>());
  const [timingById, setTimingById] = useState(() => new Map<number, TimingPack>());
  const [pendingCount, setPendingCount] = useState(0);
  const [exportDone, setExportDone] = useState(0);
  const [exportTotal, setExportTotal] = useState(0);
  const [fetching, setFetching] = useState(false);
  const [revision, setRevision] = useState(0);

  const needSig = useMemo(
    () => leagues.map((c) => {
      const n = needFor(c);
      return `${c.id}:${n.export ? 1 : 0}${n.fixtures ? 1 : 0}${n.timing ? 1 : 0}`;
    }).join('|'),
    // Caller should memoize needFor; leagues identity drives refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [leagues, needFor],
  );

  const runId = useRef(0);
  const needForRef = useRef(needFor);
  needForRef.current = needFor;
  const leaguesRef = useRef(leagues);
  leaguesRef.current = leagues;

  useEffect(() => {
    const myRun = ++runId.current;
    let cancelled = false;
    const list = leaguesRef.current;
    const need = needForRef.current;

    type Job =
      | { kind: 'export'; comp: LiveCompetition }
      | { kind: 'fixtures'; comp: LiveCompetition }
      | { kind: 'timing'; comp: LiveCompetition };

    const nextExports = new Map<number, TeamStatsExport>();
    const nextFixtures = new Map<number, RawFixture[]>();
    const nextTiming = new Map<number, TimingPack>();
    const jobs: Job[] = [];
    let exportTargets = 0;
    let cachedExports = 0;

    for (const comp of list) {
      const n = need(comp);
      if (n.export) {
        exportTargets += 1;
        const cached = qc.getQueryData<TeamStatsExport>(['strategy-export', comp.id, comp.season]);
        if (cached) {
          nextExports.set(comp.id, cached);
          cachedExports += 1;
        } else {
          jobs.push({ kind: 'export', comp });
        }
      }
      if (n.fixtures) {
        const cached = qc.getQueryData<RawFixture[]>(['strategy-fixtures', comp.id, comp.season]);
        if (cached) nextFixtures.set(comp.id, cached);
        else jobs.push({ kind: 'fixtures', comp });
      }
      if (n.timing && comp.seasonId != null) {
        const cached = qc.getQueryData<TimingPack>(['strategy-timing', comp.id, comp.seasonId]);
        if (cached) nextTiming.set(comp.id, cached);
        else jobs.push({ kind: 'timing', comp });
      }
    }

    setExportsById(nextExports);
    setFixturesById(nextFixtures);
    setTimingById(nextTiming);
    setExportTotal(exportTargets);
    setExportDone(cachedExports);
    setPendingCount(jobs.length);
    setRevision((r) => r + 1);

    if (!jobs.length) {
      setFetching(false);
      return () => { cancelled = true; };
    }

    setFetching(true);
    let cursor = 0;
    let inflight = 0;
    let finishedExports = cachedExports;

    const doneJob = (job: Job, ok: boolean) => {
      if (cancelled || myRun !== runId.current) return;
      if (job.kind === 'export' && ok) {
        finishedExports += 1;
        setExportDone(finishedExports);
      }
      setPendingCount((n) => Math.max(0, n - 1));
      setRevision((r) => r + 1);
    };

    const runOne = async (job: Job) => {
      const { comp } = job;
      try {
        if (job.kind === 'export') {
          const { fromUnix, toUnix } = seasonWindowUnix(comp.season ?? '');
          const data = await qc.fetchQuery({
            queryKey: ['strategy-export', comp.id, comp.season] as const,
            staleTime: clientStaleTime('stats/season'),
            queryFn: ({ signal }) => buildLeagueStatsLive(
              (o) => fetchAllFixturesBetween(o, signal),
              {
                competitionId: comp.id,
                fromUnix,
                toUnix,
                season: comp.season,
                // Strategy / Measure need numeric cells only — skip CountedGame /
                // _signal payload used by Stats Tables drill-down.
                slim: true,
              },
            ),
          });
          if (cancelled || myRun !== runId.current) return;
          setExportsById((prev) => {
            const next = new Map(prev);
            next.set(comp.id, data);
            return next;
          });
          doneJob(job, true);
        } else if (job.kind === 'fixtures') {
          const { fromUnix, toUnix } = seasonWindowUnix(comp.season ?? '');
          const data = await qc.fetchQuery({
            queryKey: ['strategy-fixtures', comp.id, comp.season] as const,
            staleTime: clientStaleTime('stats/season'),
            queryFn: ({ signal }) => fetchAllFixturesBetween(
              { fromUnix, toUnix, competitions: String(comp.id), perPage: 250, maxPages: 8 },
              signal,
            ),
          });
          if (cancelled || myRun !== runId.current) return;
          setFixturesById((prev) => {
            const next = new Map(prev);
            next.set(comp.id, data);
            return next;
          });
          doneJob(job, true);
        } else {
          const data = await qc.fetchQuery({
            queryKey: ['strategy-timing', comp.id, comp.seasonId] as const,
            staleTime: clientStaleTime('stats/season'),
            queryFn: ({ signal }) =>
              fetchSeasonStandings(comp.seasonId as number, signal).then((rows) =>
                rows.map((r) => ({ team: r.name, teamId: r.teamId, timing: r.timing })),
              ),
          });
          if (cancelled || myRun !== runId.current) return;
          setTimingById((prev) => {
            const next = new Map(prev);
            next.set(comp.id, data);
            return next;
          });
          doneJob(job, true);
        }
      } catch {
        if (cancelled || myRun !== runId.current) return;
        doneJob(job, false);
      }
    };

    const pump = () => {
      if (cancelled || myRun !== runId.current) return;
      while (inflight < STRATEGY_FETCH_CONCURRENCY && cursor < jobs.length) {
        const job = jobs[cursor++];
        inflight += 1;
        void runOne(job).finally(() => {
          inflight -= 1;
          if (cancelled || myRun !== runId.current) return;
          if (cursor >= jobs.length && inflight === 0) {
            setFetching(false);
            setPendingCount(0);
          } else {
            pump();
          }
        });
      }
      if (cursor >= jobs.length && inflight === 0) {
        setFetching(false);
        setPendingCount(0);
      }
    };

    pump();
    return () => { cancelled = true; };
  }, [needSig, qc]);

  return {
    exportsById,
    fixturesById,
    timingById,
    pendingCount,
    exportDone,
    exportTotal,
    fetching,
    revision,
  };
}
