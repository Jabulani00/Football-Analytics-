import type {
  AnalyticsTab,
  BetSlipLeg,
  DataSource,
  OddsFusionRow,
  ProjectPhase,
  RecencyWindow,
  SplitType,
  StatFamily,
  StatsTableMeta,
  StreamSignal,
  StrategyMatch,
  TeamStatsRow,
  TimePeriod,
} from '@/types/analytics';
import { sampleRowsForFamily } from '@/utils/statsTableAdapter';

export const ANALYTICS_TABS: { id: AnalyticsTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'apihealth', label: '⚡ API Health' },
  { id: 'characters', label: 'Stats Characters' },
  { id: 'grading', label: 'Stats Grading' },
  { id: 'grading2', label: 'Stats Grading · Method 2' },
  { id: 'grading3', label: 'Stats Grading · Method 3' },
  { id: 'omit', label: 'Omit Test' },
  { id: 'dominance', label: 'Dominance Checker' },
  { id: 'opposite', label: 'Opposite Stats Analysis' },
  { id: 'unity', label: 'Gap Analytics' },
  { id: 'skeleton', label: 'Strategy Builder' },
  { id: 'tables', label: 'Stats Tables' },
  { id: 'additional', label: 'Additional stats' },
  { id: 'footy', label: 'Footy Stats' },
  { id: 'predictions', label: 'Predictions' },
  { id: 'finder', label: '🔎 Bet Finder' },
  { id: 'streams', label: 'Streams' },
  { id: 'strategies', label: 'Strategies' },
  { id: 'odds', label: 'Odds Page 1' },
  { id: 'odds2', label: 'Odds Page 2' },
  { id: 'hollywood', label: 'Hollywoodbets' },
  { id: 'betway', label: 'Betway' },
  { id: 'betslip', label: 'Bet Slip' },
];

export const PROJECT_SUMMARY = {
  tableCount: 72,
  baseTables: 45,
  lastNTables: 36,
  metricsPerTable: 100,
  dataSources: ['Flashscore', 'Footy Stats', 'Odds Alert API', 'Sofascore', 'Hollywoodbets', 'Betway'],
};

export const DATA_SOURCES: DataSource[] = [
  {
    id: 'flashscore',
    name: 'Flashscore',
    category: 'stats',
    status: 'active',
    dataCollected: ['Results FT/HT/2H', 'Fixtures', 'H2H', 'Standings', 'Line-ups', 'Odds'],
  },
  {
    id: 'footystats',
    name: 'Footy Stats',
    category: 'stats',
    status: 'active',
    dataCollected: ['Referee', 'Cards', 'Corners', 'xG/xGA', 'Fixtures', 'Standings'],
  },
  {
    id: 'sofascore',
    name: 'Sofascore',
    category: 'stats',
    status: 'syncing',
    dataCollected: ['Complementary match data'],
  },
  {
    id: 'oddsalert',
    name: 'Odds Alert API',
    category: 'odds',
    status: 'active',
    dataCollected: ['Live odds alerts', 'Odds comparison'],
  },
  {
    id: 'hollywood',
    name: 'Hollywoodbets',
    category: 'odds',
    status: 'planned',
    dataCollected: ['Odds', 'Bet-slip generation'],
  },
  {
    id: 'betway',
    name: 'Betway',
    category: 'odds',
    status: 'active',
    dataCollected: ['Pre-match 1X2 odds', 'Odds movements', 'Verified fixture removals'],
  },
];

export const PROJECT_PHASES: ProjectPhase[] = [
  {
    number: 1,
    name: 'Data Collection & Scraping',
    status: 'in_progress',
    deliverables: [
      'Flashscore script',
      'Footy Stats script',
      'Sofascore script',
      'Hollywoodbets script',
      'Odds Alert API',
    ],
  },
  {
    number: 2,
    name: 'Database & Stats Engine',
    status: 'in_progress',
    deliverables: ['72 table views (36 all-games groups + 36 Last-N)', '100+ stats per table', 'Colour-coded outputs'],
  },
  {
    number: 3,
    name: 'Streams & Groupings',
    status: 'planned',
    deliverables: [
      'Streams formation',
      'Groupings formation',
      'Stats call-out framework',
      'Fixture support stats',
    ],
  },
  {
    number: 4,
    name: 'Strategy Engine',
    status: 'planned',
    deliverables: [
      'Strategy creation',
      'Fixture call-out by date/time',
      '% compliance',
      'Odds fusion',
      'Motives for support',
    ],
  },
  {
    number: 5,
    name: 'Dashboard & Bet Slip',
    status: 'planned',
    deliverables: [
      'Bet slip generator',
      'Interactive tracking dashboard',
      'Fixture coordination & sorting',
    ],
  },
];

// The Analytics catalogue is 36 all-games team-group views (3 periods × 3
// venue scopes × all/green/yellow/red) plus 36 Last-N views (4 windows × 3 × 3).
const TABLE_PERIODS: { p: TimePeriod; label: string }[] = [
  { p: 'fulltime', label: 'FT' },
  { p: 'firsthalf', label: '1H' },
  { p: 'secondhalf', label: '2H' },
];
const TABLE_SPLITS: SplitType[] = ['overall', 'home', 'away'];
const LASTN_WINDOWS: { r: RecencyWindow; label: string }[] = [
  { r: 'last5', label: 'Last 5' },
  { r: 'last6', label: 'Last 6' },
  { r: 'last8', label: 'Last 8' },
  { r: 'last10', label: 'Last 10' },
];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const PERIOD_NAME: Record<TimePeriod, string> = {
  fulltime: 'Fulltime', firsthalf: 'Halftime', secondhalf: '2nd Half',
};
const SPLIT_NAME: Record<SplitType, string> = { overall: 'Overall', home: 'Home', away: 'Away' };
const TABLE_BANDS: { value: NonNullable<StatsTableMeta['band']>; label: string }[] = [
  { value: 'all', label: '' },
  { value: 'green', label: 'Green' },
  { value: 'yellow', label: 'Yellow' },
  { value: 'red', label: 'Red' },
];

const BASE_TABLES: StatsTableMeta[] = TABLE_PERIODS.flatMap((pr) =>
  TABLE_SPLITS.flatMap((split) =>
    TABLE_BANDS.map<StatsTableMeta>((band) => ({
      id: `${split}-${pr.p}-${band.value}`,
      name: `${SPLIT_NAME[split]} ${PERIOD_NAME[pr.p]}${band.label ? ` ${band.label}` : ''}`,
      group: 'base',
      family: 'ordinary',
      band: band.value,
      split,
      period: pr.p,
      statCount: 34,
    })),
  ),
);

const LASTN_TABLES: StatsTableMeta[] = LASTN_WINDOWS.flatMap((w) =>
  TABLE_PERIODS.flatMap((pr) =>
    TABLE_SPLITS.map<StatsTableMeta>((split) => ({
      id: `${w.r}-${pr.p}-${split}`,
      name: `${w.label} ${SPLIT_NAME[split]} ${PERIOD_NAME[pr.p]}`,
      group: 'lastN',
      family: 'ordinary',
      recency: w.r,
      split,
      period: pr.p,
      statCount: 34,
    })),
  ),
);

export const STATS_TABLES: StatsTableMeta[] = [...BASE_TABLES, ...LASTN_TABLES];

export function getTeamStatsForTable(_tableId: string, family?: StatFamily): TeamStatsRow[] {
  return sampleRowsForFamily(family);
}

export const STREAM_SIGNALS: StreamSignal[] = [
  {
    id: 's1',
    name: 'BTTS + Over 2.5 Stream',
    fixture: 'Arsenal vs Chelsea',
    kickoff: '15:00',
    compliance: 72,
    level: 'green',
    stats: ['BTTS Yes 68%', 'Over 2.5 71%', 'Scoring 1.5+ 65%'],
  },
  {
    id: 's2',
    name: 'Early Goals 1H',
    fixture: 'Man City vs Tottenham',
    kickoff: '17:30',
    compliance: 58,
    level: 'yellow',
    stats: ['Early Goals 1H 55%', 'Over 1.5 HT 52%'],
  },
  {
    id: 's3',
    name: 'Win to Nil — Away',
    fixture: 'Newcastle vs Brighton',
    kickoff: '20:00',
    compliance: 41,
    level: 'yellow',
    stats: ['CS 44%', 'FTS Opp 38%'],
  },
  {
    id: 's4',
    name: 'Under 2.5 Defensive',
    fixture: 'Everton vs Fulham',
    kickoff: '12:30',
    compliance: 28,
    level: 'red',
    stats: ['Under 2.5 31%', 'BTTS No 29%'],
  },
];

export const STRATEGY_MATCHES: StrategyMatch[] = [
  {
    id: 'st1',
    strategy: 'Home Dominance + Over 1.5',
    fixture: 'Arsenal vs Chelsea',
    date: '2026-05-21',
    kickoff: '15:00',
    compliance: 78,
    level: 'green',
    motives: ['Home PPG Green', 'Over 1.5 71% overall', 'Last 5 form WWDWW'],
    odds: [
      { market: 'Match Result', selection: 'Arsenal', price: 1.85 },
      { market: 'Goals', selection: 'Over 1.5', price: 1.22 },
    ],
  },
  {
    id: 'st2',
    strategy: 'BTTS Both Halves',
    fixture: 'Liverpool vs Man Utd',
    date: '2026-05-21',
    kickoff: '17:30',
    compliance: 64,
    level: 'yellow',
    motives: ['BTTS Both Halves 58%', 'Teams score both halves 61%'],
    odds: [{ market: 'BTTS', selection: 'Yes', price: 1.65 }],
  },
  {
    id: 'st3',
    strategy: '2nd Half Goals Surge',
    fixture: 'Tottenham vs West Ham',
    date: '2026-05-21',
    kickoff: '20:00',
    compliance: 55,
    level: 'yellow',
    motives: ['2H Over 1.5 AVG', 'Late Goals FT 70min'],
  },
];

export const ODDS_FUSION_ROWS: OddsFusionRow[] = [
  {
    id: 'o1',
    fixture: 'Arsenal vs Chelsea',
    statSignal: 'Over 2.5 — 71% compliance',
    statCompliance: 71,
    bookmaker: 'Hollywoodbets',
    market: 'Total Goals',
    odds: 1.75,
    edge: 4.2,
  },
  {
    id: 'o2',
    fixture: 'Man City vs Tottenham',
    statSignal: 'BTTS Yes — 68%',
    statCompliance: 68,
    bookmaker: 'Odds Alert',
    market: 'BTTS',
    odds: 1.62,
    edge: 2.8,
  },
  {
    id: 'o3',
    fixture: 'Newcastle vs Brighton',
    statSignal: 'Under 2.5 — 44%',
    statCompliance: 44,
    bookmaker: 'Hollywoodbets',
    market: 'Under 2.5',
    odds: 2.1,
    edge: -1.5,
  },
];

export const DEFAULT_BET_SLIP: BetSlipLeg[] = [
  {
    id: 'b1',
    fixture: 'Arsenal vs Chelsea',
    market: 'Total Goals',
    selection: 'Over 2.5',
    odds: 1.75,
    stake: 50,
  },
  {
    id: 'b2',
    fixture: 'Man City vs Tottenham',
    market: 'BTTS',
    selection: 'Yes',
    odds: 1.62,
    stake: 50,
  },
];

/**
 * Points per game against each third of the table. Every figure is its own
 * average on the 0–3 scale, so `ppg` is the mean of the three columns and not
 * their total — the earlier sample read as a split of one PPG figure, which put
 * this side on 0.2 points per game against the bottom third.
 */
export const PPG_STATS_PREVIEW = [
  { scope: 'FT Overall', ppg: 1.8, green: 1.2, yellow: 1.8, red: 2.4 },
  { scope: 'FT Home', ppg: 2.1, green: 1.5, yellow: 2.1, red: 2.7 },
  { scope: 'FT Away', ppg: 1.5, green: 0.9, yellow: 1.5, red: 2.1 },
  { scope: '1H Overall', ppg: 1.1, green: 0.8, yellow: 1.1, red: 1.4 },
  { scope: '2H Overall', ppg: 1.2, green: 0.9, yellow: 1.2, red: 1.5 },
];
