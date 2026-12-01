export type ComplianceLevel = 'green' | 'yellow' | 'red';

export type TimePeriod = 'fulltime' | 'firsthalf' | 'secondhalf';
export type SplitType = 'overall' | 'home' | 'away';
export type RecencyWindow = 'all' | 'last10' | 'last8' | 'last6' | 'last5';

export type DataSource = {
  id: string;
  name: string;
  category: 'stats' | 'odds';
  dataCollected: string[];
  status: 'active' | 'planned' | 'syncing';
};

export type ProjectPhase = {
  number: 1 | 2 | 3 | 4 | 5;
  name: string;
  deliverables: string[];
  status: 'complete' | 'in_progress' | 'planned';
};

export type StatFamily = 'ordinary' | 'ppg' | 'series' | 'ft_only' | 'half_only' | 'league_avg';
export type TableBand = 'all' | 'green' | 'yellow' | 'red';

export type StatMetric = {
  key: string;
  label: string;
  /** Null when the stat was not counted. The table shows a blank, not 0. */
  value: number | null;
  compliance: ComplianceLevel | null;
  /** Raw count/average (e.g. PPG, streak length) — rendered without a % suffix. */
  raw?: boolean;
};

export type StatsTableMeta = {
  id: string;
  name: string;
  group: 'base' | 'lastN';
  family?: StatFamily;
  recency?: RecencyWindow;
  /** Filter teams by their current league-table third; all means no band filter. */
  band?: TableBand;
  split: SplitType;
  period: TimePeriod;
  statCount: number;
};

export type TeamStatsRow = {
  team: string;
  metrics: StatMetric[];
  /** Games that entered this row. Under five, the team is listed after the leaders. */
  played?: number;
  games?: import('@/utils/countedGames').CountedGame[];
};

export type StreamSignal = {
  id: string;
  name: string;
  fixture: string;
  kickoff: string;
  compliance: number;
  level: ComplianceLevel;
  stats: string[];
};

export type StrategyMatch = {
  id: string;
  strategy: string;
  fixture: string;
  date: string;
  kickoff: string;
  compliance: number;
  level: ComplianceLevel;
  motives: string[];
  odds?: { market: string; selection: string; price: number }[];
};

export type BetSlipLeg = {
  id: string;
  fixture: string;
  market: string;
  selection: string;
  odds: number;
  stake?: number;
  /** Price source retained for review and generic sharing. */
  bookmaker?: string;
  kickoff?: string;
  /**
   * Hollywoodbets Share-A-Bet leg metadata. Present when the selection came
   * from live Hollywoodbets odds — required to generate a booking code. Typed
   * as ShareLeg in services/hollywoodbets.ts.
   */
  hbLeg?: import('@/services/hollywoodbets').ShareLeg;
  /** Exact Betway provider identifiers used to refresh this outcome before hand-off. */
  betwayLeg?: import('@/services/betwayBetSlip').BetwaySlipLeg;
  /** References captured for review; they are not current bookmaker offers or qualification. */
  references?: {
    version: 'reference-comparison-v1';
    bookmakerCapturedAt: string | null;
    pinnacle?: import('@/services/bookmakerValue').PinnacleReference;
    machine?: import('@/services/bookmakerValue').MachineReference;
  };
};

export type OddsFusionRow = {
  id: string;
  fixture: string;
  statSignal: string;
  statCompliance: number;
  bookmaker: string;
  market: string;
  odds: number;
  edge: number;
};

export type AnalyticsTab =
  | 'overview'
  | 'apihealth'
  | 'characters'
  | 'grading'
  | 'grading2'
  | 'grading3'
  | 'omit'
  | 'dominance'
  | 'opposite'
  | 'unity'
  | 'skeleton'
  | 'tables'
  | 'additional'
  | 'footy'
  | 'predictions'
  | 'finder'
  | 'streams'
  | 'strategies'
  | 'odds'
  | 'odds2'
  | 'hollywood'
  | 'betway'
  | 'betslip';
