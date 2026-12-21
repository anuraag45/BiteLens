// Illustrative estimates per 100 g. Recipes and cooking oil vary.
export type Food = {
  name: string;
  calories: number;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  grams: number;
};
export type Recipe = { name: string; parts: Food[]; yield: number };
export const keys = ['calories', 'protein', 'carbs', 'fat'] as const;
const rows: [string, number, number, number, number, number][] = [
  ['Roti / chapati', 297, 11, 55, 4, 35],
  ['Bajra rotla', 260, 8, 50, 4, 60],
  ['Thepla', 300, 8, 45, 10, 45],
  ['Khaman dhokla', 165, 6, 24, 5, 80],
  ['Khandvi', 160, 7, 19, 6, 80],
  ['Poha', 150, 3, 25, 4, 150],
  ['Upma', 135, 4, 21, 4, 150],
  ['Idli', 145, 5, 29, 1, 40],
  ['Plain dosa', 185, 5, 30, 5, 90],
  ['Aloo paratha', 230, 6, 34, 8, 110],
  ['Cooked rice', 130, 2.7, 28, 0.3, 150],
  ['Moong dal cooked', 105, 7, 19, 0.4, 150],
  ['Rajma cooked', 127, 8.7, 23, 0.5, 150],
  ['Chana cooked', 164, 9, 27, 2.6, 150],
  ['Khichdi', 125, 4, 21, 2.5, 200],
  ['Dal tadka', 130, 6, 17, 4, 150],
  ['Sambar', 65, 3, 10, 1.5, 150],
  ['Palak paneer', 165, 8, 6, 12, 150],
  ['Paneer', 265, 18, 3, 21, 100],
  ['Soya chunks dry', 345, 52, 33, 0.5, 50],
  ['Dahi / curd', 61, 3.5, 4.7, 3.3, 100],
  ['Whole milk', 61, 3.2, 4.8, 3.3, 200],
  ['Banana', 89, 1.1, 23, 0.3, 110],
  ['Almonds', 579, 21, 22, 50, 20],
  ['Oil / ghee', 900, 0, 0, 100, 5],
  ['Boiled egg', 155, 13, 1, 11, 50],
  ['Chicken breast cooked', 165, 31, 0, 3.6, 100],
  ['Oats dry', 379, 13, 68, 6.5, 40],
];
export const foods: Food[] = rows.map(([name, calories, protein, carbs, fat, grams]) => ({
  name,
  calories,
  protein,
  carbs,
  fat,
  grams,
}));
export function blend(r: Recipe): Food {
  if (!(r.yield > 0) || !r.parts.length) throw Error('Add ingredients and cooked weight.');
  const result: Food = { name: r.name, grams: r.yield, calories: 0, protein: 0, carbs: 0, fat: 0 };
  for (const key of keys) {
    const value = r.parts.reduce((n, f) => n + ((f[key] ?? 0) * f.grams) / r.yield, 0);
    if (key === 'calories') result.calories = value;
    else result[key] = r.parts.some((f) => f[key] == null) ? null : value;
  }
  return result;
}
