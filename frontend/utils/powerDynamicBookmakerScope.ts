import type { Fixture } from '@/services/oddAlerts';
import type { PowerDynamicLeaguePack } from '@/utils/powerDynamicLibraryScore';

/** Preserve fixture home/away identity; existing call matches constrain the price review. */
export function powerDynamicBookmakerScope(packs: readonly PowerDynamicLeaguePack[], dateKey: string,
  allowedIds?: ReadonlySet<number>, now = Date.now()): Fixture[] {
  const rows = new Map<number, Fixture>();
  for (const pack of packs) for (const item of pack.fixtures) {
    if (item.dateKey !== dateKey || item.unix * 1000 <= now || (allowedIds && !allowedIds.has(item.id))) continue;
    rows.set(item.id, {
      id: item.id, status: 'NS', rawStatus: 'NS', minute: null, addedTime: null,
      kickoffUnix: item.unix, kickoff: new Date(item.unix * 1000).toISOString(), gender: 'men', kind: 'club',
      home: { id: item.homeId, name: item.homeName, goals: null, position: null },
      away: { id: item.awayId, name: item.awayName, goals: null, position: null },
      seasonId: pack.seasonId, season: pack.seasonName,
      competition: { id: pack.competitionId, name: pack.name, country: pack.country, type: pack.competitionType,
        isCup: false, isFriendly: false },
    });
  }
  return [...rows.values()].sort((a, b) => a.kickoffUnix - b.kickoffUnix || a.id - b.id);
}
