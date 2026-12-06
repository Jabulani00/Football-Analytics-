/**
 * Local power-dynamics strategies. Each one holds many numbered in-options.
 * Storage stays in the browser until a later Supabase sync.
 */

export type PowerStrategyEntry = {
  id: string;
  value: number;
  sectorId: string;
  sectorName: string;
  optionId: string;
  optionLabel: string;
  inOptionId: string;
  inOptionLabel: string;
};

export type PowerValueStrategy = {
  id: string;
  name: string;
  createdAt: string;
  entries: PowerStrategyEntry[];
};

export type PowerStrategyDraft = Omit<PowerStrategyEntry, 'id'>;

const STORAGE_KEY = 'scoreline:power-dynamic-value-strategies';
const ACTIVE_KEY = 'scoreline:power-dynamic-value-strategy-active';
let strategySeq = 0;

export function parseStrategyNumber(text: string): number | null {
  const trimmed = text.trim().replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

function isEntry(value: unknown): value is PowerStrategyEntry {
  if (!value || typeof value !== 'object') return false;
  const row = value as PowerStrategyEntry;
  return typeof row.id === 'string'
    && typeof row.value === 'number'
    && Number.isFinite(row.value)
    && typeof row.sectorName === 'string'
    && typeof row.optionLabel === 'string'
    && typeof row.inOptionLabel === 'string';
}

function isStrategy(value: unknown): value is PowerValueStrategy {
  if (!value || typeof value !== 'object') return false;
  const row = value as PowerValueStrategy;
  return typeof row.id === 'string'
    && typeof row.name === 'string'
    && Array.isArray(row.entries)
    && row.entries.every(isEntry);
}

export function readPowerStrategies(raw: string | null): PowerValueStrategy[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isStrategy);
  } catch {
    return [];
  }
}

export function loadPowerStrategies(): PowerValueStrategy[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    return readPowerStrategies(localStorage.getItem(STORAGE_KEY));
  } catch {
    return [];
  }
}

export function savePowerStrategies(strategies: PowerValueStrategy[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(strategies));
  } catch {
    /* the list still lives in memory for this visit */
  }
}

export function loadPowerActiveId(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(ACTIVE_KEY);
  } catch {
    return null;
  }
}

export function savePowerActiveId(id: string | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (id) localStorage.setItem(ACTIVE_KEY, id);
    else localStorage.removeItem(ACTIVE_KEY);
  } catch {
    /* the open strategy still lives in memory for this visit */
  }
}

export function createPowerStrategy(name: string, now = Date.now()): PowerValueStrategy {
  const trimmed = name.trim();
  strategySeq += 1;
  return {
    id: `pvs-${now}-${strategySeq}`,
    name: trimmed || 'Strategy',
    createdAt: new Date(now).toISOString(),
    entries: [],
  };
}

export function addPowerEntry(
  strategy: PowerValueStrategy,
  draft: PowerStrategyDraft,
  now = Date.now(),
): PowerValueStrategy {
  strategySeq += 1;
  return {
    ...strategy,
    entries: [
      ...strategy.entries,
      { ...draft, id: `pve-${now}-${strategySeq}` },
    ],
  };
}

export function removePowerEntry(strategy: PowerValueStrategy, entryId: string): PowerValueStrategy {
  return { ...strategy, entries: strategy.entries.filter((entry) => entry.id !== entryId) };
}

function addValues(left: number, right: number): number {
  return Math.round((left + right) * 1e6) / 1e6;
}

export type PowerStrategySectorTotal = {
  sectorId: string;
  sectorName: string;
  total: number;
  entries: PowerStrategyEntry[];
};

/** One line per sector, in the order values were added. */
export function powerStrategySectors(strategy: PowerValueStrategy): PowerStrategySectorTotal[] {
  const order: PowerStrategySectorTotal[] = [];
  const byId = new Map<string, PowerStrategySectorTotal>();
  for (const entry of strategy.entries) {
    let group = byId.get(entry.sectorId);
    if (!group) {
      group = { sectorId: entry.sectorId, sectorName: entry.sectorName, total: 0, entries: [] };
      byId.set(entry.sectorId, group);
      order.push(group);
    }
    group.entries.push(entry);
    group.total = addValues(group.total, entry.value);
  }
  return order;
}

/** Every saved number, from every sector, added into one total. */
export function powerStrategyTotal(strategy: PowerValueStrategy): number {
  return strategy.entries.reduce((sum, entry) => addValues(sum, entry.value), 0);
}

export type PowerRuleValue = { sectorName: string; value: string };

/** Sector totals and one grand total for the power-dynamics rules on a strategy. */
export function powerRuleTotals(rows: PowerRuleValue[]): { total: number; sectors: { sectorName: string; total: number }[] } {
  const sectors: { sectorName: string; total: number }[] = [];
  const byName = new Map<string, { sectorName: string; total: number }>();
  let total = 0;
  for (const row of rows) {
    const name = row.sectorName.trim() || 'Power dynamics';
    let group = byName.get(name);
    if (!group) {
      group = { sectorName: name, total: 0 };
      byName.set(name, group);
      sectors.push(group);
    }
    const parsed = parseStrategyNumber(row.value);
    if (parsed == null) continue;
    group.total = addValues(group.total, parsed);
    total = addValues(total, parsed);
  }
  return { total, sectors };
}

export function formatStrategyValue(value: number): string {
  const rounded = Math.round(value * 1e6) / 1e6;
  return String(rounded);
}
