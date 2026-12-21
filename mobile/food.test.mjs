import test from 'node:test';
import assert from 'node:assert/strict';
import { foods, blend } from './src/data/foods.ts';
test('cooked yield changes nutrient density without losing batch energy', () => {
  const parts = [
    { ...foods[0], grams: 100 },
    { ...foods[1], grams: 100 },
  ];
  const result = blend({ name: 'Batch', parts, yield: 250 });
  assert.equal(result.calories * 2.5, 557);
  assert.equal(
    blend({ name: 'Unknown', parts: [{ ...foods[0], protein: null }], yield: 20 }).protein,
    null,
  );
  assert.throws(() => blend({ name: 'Empty', parts: [], yield: 0 }));
});
test('food library has valid portions and unique names', () => {
  assert.equal(new Set(foods.map((f) => f.name)).size, foods.length);
  assert.ok(foods.every((f) => f.grams > 0 && f.calories >= 0));
});
