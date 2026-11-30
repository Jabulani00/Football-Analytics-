import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';

import { clientStaleTime } from '@/services/oddAlertsCachePolicy';
import { oddAlertsKeys } from '@/services/oddAlertsKeys';
import { fetchAllFixturesBetween } from '@/services/oddAlerts';
import { predictFromStats } from '@/services/predictionEngine';
import { awayVenue, baselineFromResults, computeTeamStrengths, homeVenue } from '@/services/teamForm';

/** Pre-match xG estimate from the teams' recent OddAlerts match history. */
export function useFixtureXgEstimate(homeId: number | null, awayId: number | null, enabled = true) {
  const teams = homeId != null && awayId != null ? `${homeId},${awayId}` : '';
  const history = useQuery({
    queryKey: oddAlertsKeys.between({ teams, lookbackDays: 250, maxPages: 5 }),
    queryFn: ({ signal }) => {
      const now = Math.floor(Date.now() / 1000);
      return fetchAllFixturesBetween(
        { fromUnix: now - 250 * 86_400, toUnix: now, teams, maxPages: 5 },
        signal,
      );
    },
    enabled: enabled && teams.length > 0,
    staleTime: clientStaleTime('fixtures/between'),
  });

  const estimate = useMemo(() => {
    if (homeId == null || awayId == null || !history.data) return null;
    const teamMatches = new Map<number, typeof history.data>();
    for (const fixture of history.data) {
      if (!['FT', 'AET', 'PEN', 'FT_PEN'].includes(fixture.status) || fixture.home_goals == null || fixture.away_goals == null) continue;
      for (const id of [fixture.home_id, fixture.away_id]) {
        if (id == null) continue;
        const matches = teamMatches.get(id) ?? [];
        matches.push(fixture);
        teamMatches.set(id, matches);
      }
    }
    const home = computeTeamStrengths(teamMatches.get(homeId) ?? [], homeId);
    const away = computeTeamStrengths(teamMatches.get(awayId) ?? [], awayId);
    if (!home.sample || !away.sample) return null;
    const prediction = predictFromStats(homeVenue(home), awayVenue(away), baselineFromResults(history.data));
    return { home: prediction.expectedHome, away: prediction.expectedAway };
  }, [awayId, history.data, homeId]);

  return { estimate, loading: history.isFetching };
}
