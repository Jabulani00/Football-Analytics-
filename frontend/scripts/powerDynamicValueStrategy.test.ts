/**
 * Local power-dynamics value strategies.
 * Run: npx tsx scripts/powerDynamicValueStrategy.test.ts
 */
import {
  addPowerEntry,
  createPowerStrategy,
  parseStrategyNumber,
  powerRuleTotals,
  powerStrategySectors,
  powerStrategyTotal,
  readPowerStrategies,
  removePowerEntry,
} from '../utils/powerDynamicValueStrategy';

let passed = 0;
let failed = 0;

function check(name: string, cond: boolean): void {
  if (cond) {
    passed += 1;
    console.log(`  ok ${name}`);
  } else {
    failed += 1;
    console.error(`  FAIL ${name}`);
  }
}

const draft = (value: number, sector: string) => ({
  value,
  sectorId: sector,
  sectorName: sector,
  optionId: 'opt',
  optionLabel: 'Option',
  inOptionId: 'in',
  inOptionLabel: 'In-option',
});

check('whole numbers and decimals parse', parseStrategyNumber('4') === 4 && parseStrategyNumber('1,5') === 1.5);
check('blank and words do not parse', parseStrategyNumber('') == null && parseStrategyNumber('great') == null);

const first = addPowerEntry(createPowerStrategy('Home edges', 10), draft(4, 'Baseline'), 11);
const second = addPowerEntry(first, draft(1.5, 'Form'), 12);
check('one strategy holds values from more than one sector', second.entries.length === 2 && second.entries[0].sectorName === 'Baseline' && second.entries[1].value === 1.5);
check('the strategy total adds every sector', powerStrategyTotal(second) === 5.5);
const sectors = powerStrategySectors(second);
check('each sector keeps its own total', sectors.length === 2 && sectors[0].total === 4 && sectors[1].total === 1.5);
check('removing one value leaves the other', removePowerEntry(second, second.entries[0].id).entries.length === 1);

const raw = JSON.stringify([second, { id: 1 }, { id: 'x', name: 'Bad', entries: [{ id: 'e' }] }]);
const read = readPowerStrategies(raw);
check('saved strategies reload and broken rows are dropped', read.length === 1 && read[0].entries.length === 2);

const ruled = powerRuleTotals([
  { sectorName: 'Baseline', value: '4' },
  { sectorName: 'Baseline', value: '1,5' },
  { sectorName: 'Form', value: '' },
]);
check('strategy rules total each sector and every sector together', ruled.total === 5.5 && ruled.sectors[0].total === 5.5 && ruled.sectors[1].total === 0 && ruled.sectors[1].sectorName === 'Form');

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
