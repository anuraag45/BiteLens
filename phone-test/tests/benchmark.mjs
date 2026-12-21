import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { provider, recognize } from '../lib/vision.js';
import { sanitize } from '../lib/photo.js';
import { combine } from '../lib/nutrition.js';

const file = process.argv[2];
if (!file) throw Error('Supply the path to a labelled JSON manifest.');
const examples = JSON.parse(await readFile(file, 'utf8'));
if (!examples.length || examples.length > 50) throw Error('Use 1–50 labelled photos per run.');
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const normalize = (s) => s.toLowerCase().trim();
const model = provider();
if (!model) throw Error('Set GEMINI_API_KEY in the server environment');
{
  const times = [],
    tokens = [],
    errors = [],
    portions = [];
  let failures = 0,
    correct = 0,
    matched = 0,
    predicted = 0,
    expected = 0;
  for (const example of examples) {
    if (times.length + failures) await new Promise((resolve) => setTimeout(resolve, 12500));
    const image = await sanitize((await readFile(resolve(dirname(file), example.file))).toString('base64'));
    const labels = example.dishes || [];
    expected += labels.length;
    const start = performance.now();
    let result;
    try {
      result = await recognize(image, model);
    } catch (e) {
      failures++;
      if ([400, 401, 403, 429].includes(e.status)) {
        console.warn(model.model, e.message, e.retryAfter);
        break;
      }
      continue;
    }
    times.push(Math.round(performance.now() - start));
    if (result.status === example.status) correct++;
    const remaining = [...result.dishes];
    predicted += remaining.length;
    for (const label of labels) {
      const index = remaining.findIndex((d) => label.names.map(normalize).includes(normalize(d.name)));
      if (index < 0) continue;
      matched++;
      const [dish] = remaining.splice(index, 1);
      if (label.grams > 0) portions.push(Math.abs(dish.grams - label.grams));
    }
    if (result.status === 'ok' && example.kcal > 0)
      errors.push(Math.abs(combine(result.dishes).calories - example.kcal));
    const { input, output } = result.usage;
    if (Number.isFinite(input + output)) tokens.push(input + output);
  }
  times.sort((a, b) => a - b);
  const percentile = (p) =>
    times.length && p === 0.5
      ? (times[Math.floor((times.length - 1) / 2)] + times[Math.floor(times.length / 2)]) / 2
      : (times[Math.ceil(times.length * p) - 1] ?? null);
  console.log({
    model: model.model,
    completed: times.length,
    failures,
    statusAccuracy: times.length ? correct / times.length : null,
    precision: predicted ? matched / predicted : null,
    recall: times.length && expected ? matched / expected : null,
    portionMAEgrams: mean(portions),
    matchedWeights: portions.length,
    mealMAEkcal: mean(errors),
    referenceMeals: errors.length,
    medianMs: percentile(0.5),
    p95Ms: percentile(0.95),
    meanTokensPerSuccess: mean(tokens),
  });
}
