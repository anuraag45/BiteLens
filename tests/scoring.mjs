import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as engine from '../js/analyze.js';
import products from '../js/data/products.js';
import { defaultSwapsEngine as swaps } from '../js/swaps.js';

const { extractAdditivesFromText: extract, calculateBiteLensScore: score } = engine;
const macros = { sodium: 0, fat: 0, sugar: 0 };
for (const text of ['Net weight 100 g. Best before 120 days', 'sodium 621 mg per 100 g', 'Energy 330 kcal, 120 g, 2026-01-01']) {
  test(text, () => assert.deepEqual(extract(text), []));
}
test('additive lists and prefixed colours', () => {
  assert.deepEqual(extract('Acidity Regulator (330), INS 110, E122').map(a => a.code),
    ['INS 330', 'INS 110', 'INS 122']);
});
test('unknown codes stay visible', () => {
  assert.deepEqual(extract('INS 9876, E9999').map(a => a.name), ['not recognised', 'not recognised']);
});
test('incomplete data and photo labels have no score', () => {
  for (const input of [{}, {novaGroup: 1}, {macros}, {novaGroup: 2, macros: {fat: 0}},
    {additives: extract('sugar syrup, palm oil')}]) {
    assert.equal(score(input).score, null);
    assert.equal(score(input).tier, 'Not enough data');
  }
});
test('zero is valid and goals do not affect scores', () => {
  assert.equal(score({novaGroup: 2, macros, userGoal: 'muscle_gain'}).score, 95);
});
test('incomplete external records preserve missing values', async t => {
  const product = { ingredients_text: 'E9876', nova_group: 1, nutriments: {} };
  t.mock.method(globalThis, 'fetch', async () => Response.json({status: 1, product}));
  const lookup = () => engine.lookupBarcodeTelemetry('0000000000000');
  assert.equal((await lookup()).scoreData.score, null);
  product.nutriments = {sodium_100g: 0, fat_100g: 0, sugars_100g: 0};
  assert.equal((await lookup()).scoreData.score, 100);
  delete product.nova_group;
  assert.equal((await lookup()).scoreData.score, null);
});
test('one calculated score for every catalog product', async () => {
  for (const p of products) {
    assert.ok(!('biteLensScore' in p || 'fssaiVerified' in p));
    assert.match(p.nutritionSource, /unverified sample/i);
    const expected = (await engine.lookupBarcodeTelemetry(p.id)).scoreData.score;
    assert.ok(Number.isFinite(expected));
    assert.equal(engine.scoreProduct(p).score, expected);
    assert.equal(swaps.buildSwapComparison(products[0], p).swapScore, expected);
  }
});
test('no invented comparison metrics or fallback claims', () => {
  const result = swaps.buildSwapComparison({}, {name: 'fixture', detectedAdditives: ['INS 110']});
  assert.equal(result.scoreImprovement, null);
  assert.doesNotMatch(result.advantages.join(' '), /0 synthetic/);
  for (const file of ['compare.html', 'index.html', 'js/landing.js', 'js/compare.js']) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /\d+\/100|\+66|goal fit|biteLensScore \|\| 70/i);
  }
});

test('learning examples have no independent health or goal scores', () => {
  const lab = readFileSync('js/telemetry-lab.js', 'utf8');
  assert.equal(/healthScore:\s*\d|baseGoalFitScores|calculateDynamicGoalFit/.test(lab), false);
  assert.ok(lab.includes('calculateBiteLensScore'));
});

test('rendered scan, compare, swap and lookup agree for every catalog row', async t => {
  const scan = await import('../js/scan-studio.js');
  const compare = await import('../js/compare.js');
  const nodes = {};
  globalThis.document = {getElementById(id) {
    return nodes[id] ??= {style: {}, parentElement: {style: {}}, replaceChildren() {}};
  }};
  t.after(() => { delete globalThis.document; });
  for (const p of products) {
    const expected = (await engine.lookupBarcodeTelemetry(p.barcode)).scoreData.score;
    scan.loadSampleProduct(p.id);
    compare.renderProductCard('test', p, '');
    assert.equal(nodes['health-test'].textContent, expected + '/100');
    assert.equal(nodes['dossier-score-val'].textContent, expected);
    for (const swap of swaps.getSwapsForProduct(p)) {
      const value = (await engine.lookupBarcodeTelemetry(swap.swapProduct.id)).scoreData.score;
      assert.equal(swap.swapScore, value);
      assert.ok(nodes['dossier-swap-container'].innerHTML.includes('Score: ' + value + '/100'));
    }
  }
  compare.renderProductCard('test', {}, '');
  assert.equal(nodes['health-test'].textContent, 'Not enough data');
  const adds = extract('sugar syrup, palm oil, E9999');
  scan.renderAnalysisDossier({detectedAdditives: adds, scoreData: score({additives: adds})});
  assert.equal(nodes['dossier-tier-badge'].textContent, 'Not enough data');
  assert.equal(nodes['dossier-score-val'].textContent, '');
  assert.match(nodes['dossier-additives-section'].innerHTML, /E9999.*not recognised/);
  assert.doesNotMatch(nodes['dossier-share-section'].innerHTML, /null|undefined|Excellent/);
});
test('no clean label claim from an empty detection list', () => {
  assert.equal(readFileSync('js/telemetry-lab.js','utf8').includes('Clean Label Confirmed'), false);
});

test('prefixed lists keep all codes and exclude attached units', () => {
  assert.deepEqual(extract('INS 621, 627, 631').map(a => a.code), ['INS 621','INS 627','INS 631']);
  assert.deepEqual(extract('Acidity Regulator (120g), vitamin E 120 mg'), []);
});

for (const [text, expected] of [
  ['Emulsifier [322]', ['INS 322']],
  ['Raising agent [500(ii)]', ['INS 500(ii)']],
  ['Raising agents [500(ii), 503(ii)]', ['INS 500(ii)', 'INS 503(ii)']],
  ['Raising Agents [500(ii) & 503(ii)]', ['INS 500(ii)', 'INS 503(ii)']],
  ['Emulsifiers [(322), (471)]', ['INS 322', 'INS 471']],
  ['Flavour Enhancers (627 and 631)', ['INS 627', 'INS 631']],
  ['Best before 120 days', []],
  ['sodium 621 mg per 100 g', []],
  ['Serving size (100) g, pack of (120)', []],
  ['Contains wheat. Net wt 150 g', []],
]) {
  test(text, () => assert.deepEqual(extract(text).map(a => a.code), expected));
}
