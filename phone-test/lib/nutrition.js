import ingredients from './usda.json' with { type: 'json' };
export { ingredients };
export const nutrients = ['calories', 'protein', 'carbs', 'fat', 'fibre'];
export const units = { g: 1, roti: 35, katori: 150, bowl: 250, cup: 240, spoon: 5 };
export const weight = (parts) => parts.reduce((sum, p) => sum + Number(p.grams), 0);
export function calculate({ grams, parts }) {
  const total = weight(parts);
  return Object.fromEntries(
    nutrients.map((key, i) => [
      key,
      (parts.reduce((sum, p) => sum + ingredients[p.food][i + 2] * p.grams, 0) * grams) / (100 * total),
    ]),
  );
}
export function combine(dishes) {
  const rows = dishes.map(calculate);
  return Object.fromEntries(
    nutrients.map((k) => [k, Number(rows.reduce((n, row) => n + row[k], 0).toFixed(2))]),
  );
}
