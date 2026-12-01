import assert from 'node:assert/strict';
import { assessMarketOpinion, parseOddAlertsModelProbability, type OpinionSelection } from '../services/oddsPageOne';
const s = (name: string, odds: number, probability: number | null, open = true): OpinionSelection => ({ name, price: { name, odds, open }, probability });
const parsedProbability = parseOddAlertsModelProbability({
  home_win: 55.91, draw: 22.44, away_win: 21.65, btts: 60.44, o05: 93.06, o15: 80.17, o25: 58.21, o35: 36.03,
});
assert.equal(parsedProbability.state, 'available');
if (parsedProbability.state === 'available') {
  assert.ok(Math.abs(parsedProbability.model.home - 0.5591) < 1e-12);
  assert.ok(Math.abs(parsedProbability.model.draw - 0.2244) < 1e-12);
  assert.ok(Math.abs(parsedProbability.model.away - 0.2165) < 1e-12);
  assert.deepEqual(parsedProbability.unavailableMarkets, []);
}
const partialProbability = parseOddAlertsModelProbability({ home_win: 55, draw: 23, away_win: 22 });
assert.equal(partialProbability.state, 'available');
if (partialProbability.state === 'available') {
  assert.equal(partialProbability.model.btts, undefined);
  assert.equal(partialProbability.model.over25, undefined);
  assert.deepEqual(partialProbability.unavailableMarkets, [
    'Both Teams to Score', 'Total Goals 0.5', 'Total Goals 1.5', 'Total Goals 2.5', 'Total Goals 3.5',
  ]);
}
assert.equal(parseOddAlertsModelProbability(undefined).state, 'missing_probability');
assert.equal(parseOddAlertsModelProbability({ home_win: 55, away_win: 22 }).state, 'invalid_probability');
assert.equal(parseOddAlertsModelProbability({ home_win: 101, draw: 0, away_win: 0 }).state, 'invalid_probability');
assert.equal(assessMarketOpinion([s('Home', 2, .6), s('Away', 3, .4)]).status, 'agree');
assert.equal(assessMarketOpinion([s('Home', 2, .4), s('Away', 3, .6)]).status, 'disagree');
assert.equal(assessMarketOpinion([s('Home', 2, .6), s('Away', 2.29, .4)]).status, 'no_preference');
assert.equal(assessMarketOpinion([s('Home', 2, .6), s('Away', 2.3, .4)]).status, 'agree');
assert.equal(assessMarketOpinion([s('Home', 2, .6), s('Away', 2.299999, .4)]).status, 'no_preference');
assert.equal(assessMarketOpinion([s('Home', 2, null), s('Away', 3, null)]).status, 'no_model');
assert.equal(assessMarketOpinion([s('Home', 2, .5), s('Away', 3, .5)]).status, 'model_tie');
assert.equal(assessMarketOpinion([s('Home', 2, .6, false), s('Away', 3, .4)]).status, 'unavailable');
assert.equal(assessMarketOpinion([s('Home', NaN, .6), s('Away', 3, .4)]).status, 'unavailable');
assert.equal(assessMarketOpinion([s('Home', 2, Infinity), s('Away', 3, .4)]).status, 'no_model');
assert.equal(assessMarketOpinion([s('Home', 2, 1.1), s('Away', 3, -.1)]).status, 'no_model');
assert.equal(assessMarketOpinion([s('Home', 2, .6), s('Home', 3, .4)]).status, 'unavailable');
const draw = assessMarketOpinion([s('Home', 3, .2), s('Draw', 2, .6), s('Away', 4, .2)]);
assert.equal(draw.status, 'agree'); assert.equal(draw.bookOrder[0], 'Draw');
assert.equal(assessMarketOpinion([s('Home', 2, .2), s('Draw', 2.2, .6), s('Away', 6, .2)]).status, 'no_preference');
assert.equal(assessMarketOpinion([s('Over 2.5', 2.5, .7), s('Under 2.5', 1.6, .3)]).status, 'disagree');
assert.equal(assessMarketOpinion([s('Home', 2, .5), s('Away', 2, .5)]).status, 'no_preference');
console.log('Odds Page 1 opinion tests passed: agreement, disagreement, exact preference boundary, missing/invalid/tied model, closed prices, three-way draw and opposing markets');
