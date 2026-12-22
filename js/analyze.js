/* ==========================================================================
   BiteLens Web Application - Unified Optical & Nutritional Analysis Engine
   Single source of truth for:
   1. Real Tesseract.js Client-Side Optical Character Recognition with Bounding Boxes
   2. Open Food Facts Barcode API Lookup (with local catalog fallback)
   3. Documented BiteLens Score (100 - Published Weights) collapsing into 1 Headline Score
   4. Multi-tier Additive Risk Mapping & Goal Alignment
   ========================================================================== */

import { ADDITIVE_DATABASE } from './additive-database.js';
import { INSNormalizer, FuzzyMatcher } from './data-structures.js';
import productsData from './data/products.js';
import Tesseract from 'tesseract.js';

/**
 * Computes the unified Headline BiteLens Score (0–100) using published, transparent weights.
 * Base = 100. Deductions are itemized and verifiable.
 */
export function calculateBiteLensScore(options = {}) {
  const { novaGroup, additives = [], macros } = options ?? {};
  const sodium = macros?.sodium;
  const fat = macros?.fat;
  const addedSugar = macros?.addedSugar ?? macros?.sugar;
  const sugarLabel = macros?.addedSugar == null ? 'Total Sugars' : 'Added Sugars';
  const knownNova = [1, 2, 3, 4].includes(novaGroup);
  if (!knownNova || ![sodium, fat, addedSugar].every(n => Number.isFinite(n) && n >= 0)) {
    return {
      score: null, tier: 'Not enough data', novaGroup: knownNova ? novaGroup : null,
      tierColor: '#475569', tierBg: '#F1F5F9', breakdown: []
    };
  }
  let base = 100;
  const breakdown = [];

  // 1. Base NOVA Processing Penalty
  let novaPenalty = 0;
  if (novaGroup === 1) {
    novaPenalty = 0;
    breakdown.push({ factor: "NOVA Group 1 (Unprocessed / Whole Food)", penalty: 0, type: "nova" });
  } else if (novaGroup === 2) {
    novaPenalty = 5;
    breakdown.push({ factor: "NOVA Group 2 (Culinary Ingredient)", penalty: -5, type: "nova" });
  } else if (novaGroup === 3) {
    novaPenalty = 20;
    breakdown.push({ factor: "NOVA Group 3 (Processed Food)", penalty: -20, type: "nova" });
  } else {
    novaPenalty = 40;
    breakdown.push({ factor: "NOVA Group 4 (Ultra-Processed Formulation)", penalty: -40, type: "nova" });
  }
  base -= novaPenalty;

  // 2. Additive Deductions (Itemized based on scientific & regulatory risk)
  let additiveTotalPenalty = 0;
  additives.forEach(add => {
    const penalty = typeof add.penaltyWeight === 'number' ? add.penaltyWeight : 6;
    additiveTotalPenalty += penalty;
    breakdown.push({
      factor: `${add.code || 'Additive'} (${add.name || 'Synthetic Additive'})`,
      penalty: -penalty,
      type: "additive",
      riskLevel: add.riskLevel || 'moderate'
    });
  });
  base -= Math.min(35, additiveTotalPenalty); // Cap additive penalty at 35 to prevent negative sub-totals

  // 3. Nutritional Threshold Penalties (WHO & FSSAI benchmarks per 100g)

  if (sodium >= 800) {
    base -= 12;
    breakdown.push({ factor: `High Sodium Density (${sodium}mg / 100g)`, penalty: -12, type: "nutrition" });
  } else if (sodium >= 500) {
    base -= 6;
    breakdown.push({ factor: `Moderate Sodium (${sodium}mg / 100g)`, penalty: -6, type: "nutrition" });
  }

  if (addedSugar >= 15) {
    base -= 12;
    breakdown.push({ factor: `High ${sugarLabel} (${addedSugar}g / 100g)`, penalty: -12, type: "nutrition" });
  } else if (addedSugar >= 8) {
    base -= 6;
    breakdown.push({ factor: `Moderate ${sugarLabel} (${addedSugar}g / 100g)`, penalty: -6, type: "nutrition" });
  }

  if (fat >= 25) {
    base -= 6;
    breakdown.push({ factor: `High Fat / Palmolein Density (${fat}g / 100g)`, penalty: -6, type: "nutrition" });
  }

  const finalScore = Math.max(5, Math.min(100, Math.round(base)));

  // Tier Classification
  let tier = 'Excellent';
  let tierColor = '#2D6A4F';
  let tierBg = '#E8F5E9';

  if (finalScore < 40) {
    tier = 'Avoid / Heavy UPF';
    tierColor = '#B91C1C';
    tierBg = '#FEE2E2';
  } else if (finalScore < 65) {
    tier = 'Caution / Ultra-Processed';
    tierColor = '#C2410C';
    tierBg = '#FFEDD5';
  } else if (finalScore < 80) {
    tier = 'Moderate / Processed';
    tierColor = '#B45309';
    tierBg = '#FEF3C7';
  }

  return {
    score: finalScore,
    tier,
    tierColor,
    tierBg,
    novaGroup,
    breakdown,
  };
}

/**
 * Keep unknown declarations visible without assigning an unsupported penalty.
 */
export function resolveAdditive(code) {
  return ADDITIVE_DATABASE.find(item => INSNormalizer.matchCode(code, item.code) ||
    INSNormalizer.matchCode(code, item.eCode)) ??
    { code, name: 'not recognised', riskLevel: 'unknown', penaltyWeight: 0 };
}

export function scoreProduct(product) {
  return calculateBiteLensScore({
    novaGroup: product.novaGroup,
    macros: product.macrosPer100g,
    additives: (product.detectedAdditives ?? []).map(resolveAdditive)
  });
}

export function extractAdditivesFromText(rawText) {
  if (!rawText || typeof rawText !== 'string') return [];
  const text = rawText.replace(/\n+/g, ' ');

  const detected = [];
  const seenCodes = new Set();
  // Bare numbers need a labelled additive list. A mixed list can start
  // with "Contains" when another entry explicitly identifies the list.
  const list = /\b(additives?|acidity regulators?|colou?rs?|preservatives?|flavou?r enhancers?|emulsifiers?|stabili[sz]ers?|antioxidants?|sweeteners?|raising agents?|thickeners?|contains|INS|E\b)\s*:?\s*[\[(]*\s*((?:(?:INS|E)[-:\s]*)?\d{3,4}[a-z]?(?:\([ivx]+\))?(?:[\])]?\s*(?:[,;&]|\band\b)\s*[\[(]?\s*(?:(?:INS|E)[-:\s]*)?\d{3,4}[a-z]?(?:\([ivx]+\))?)*)/gi;
  const ranges = [];
  for (const match of text.matchAll(list)) {
    if (/^contains$/i.test(match[1]) && !/\b(?:INS|E)[-:\s]*\d/i.test(match[2])) continue;
    ranges.push([match.index, match.index + match[0].length]);
  }
  const codes = /\b(?:(INS|E)[-:\s]*)?(\d{3,4}[a-z]?(?:\([ivx]+\))?)(?![\w%]|\.\d|[/-]\d|\s*(?:mg|kg|g|ml|kcal|kj|days?|months?|years?)\b)/gi;
  for (const match of text.matchAll(codes)) {
    if (!match[1] && !ranges.some(([a, b]) => match.index >= a && match.index < b)) continue;
    const number = match[2].toLowerCase();
    if (/^\d+[gl]$/.test(number)) continue;
    const code = match[1]?.toUpperCase() === 'E' ? 'E' + number : 'INS ' + number;
    const entry = resolveAdditive(code);
    if (seenCodes.has(entry.code)) continue;
    seenCodes.add(entry.code);
    detected.push({ ...entry, rawMatched: match[0], startIndex: match.index, endIndex: match.index + match[0].length });
  }

  // 2. Additive Name & Alias matching (e.g. "Monosodium Glutamate", "MSG", "Tartrazine", "Carrageenan")
  ADDITIVE_DATABASE.forEach(item => {
    if (seenCodes.has(item.code)) return;

    // Check exact name
    const nameRegex = new RegExp(`\\b${escapeRegExp(item.name)}\\b`, 'i');
    if (nameRegex.test(text)) {
      seenCodes.add(item.code);
      detected.push({
        ...item,
        rawMatched: item.name
      });
      return;
    }

    // Check aliases
    if (Array.isArray(item.aliases)) {
      for (const alias of item.aliases) {
        if (alias.length < 3) continue; // Avoid 1-2 char false positives
        const aliasRegex = new RegExp(`\\b${escapeRegExp(alias)}\\b`, 'i');
        if (aliasRegex.test(text)) {
          seenCodes.add(item.code);
          detected.push({
            ...item,
            rawMatched: alias
          });
          break;
        }
      }
    }
  });

  return detected;
}

function escapeRegExp(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Executes REAL client-side Optical Character Recognition via Tesseract.js.
 * Returns extracted text along with word-level bounding boxes for visual annotation.
 */
export async function performOpticalOCR(imageFileOrUrl, onProgress = () => {}) {
  try {
    const bitmap = await createImageBitmap(imageFileOrUrl);
    bitmap.close();
    const worker = await Tesseract.createWorker(
      'eng', 1,
      {
        workerPath: new URL('/ocr/worker.min.js', location.origin).href,
        corePath: new URL('/ocr/tesseract-core-lstm.wasm.js', location.origin).href,
        langPath: new URL('/ocr', location.origin).href,
        logger: m => {
          if (m.status === 'recognizing text') {
            onProgress(Math.round((m.progress || 0) * 100));
          }
        }
      }
    );

    let result;
    try {
      result = await worker.recognize(imageFileOrUrl, {}, { text: true, blocks: true });
    } finally {
      await worker.terminate();
    }
    const fullText = result.data.text || '';
    if (!fullText.trim()) return { success: false, error: 'No readable text' };
    const words = (result.data.blocks ?? [])
      .flatMap(block => block.paragraphs ?? [])
      .flatMap(paragraph => paragraph.lines ?? [])
      .flatMap(line => line.words ?? [])
      .filter(word => word.text && word.bbox);

    // Correlate detected additives with their bounding box positions
    const detectedAdditives = extractAdditivesFromText(fullText);
    const annotatedAdditives = correlateBoxesWithAdditives(words, detectedAdditives);

    return {
      success: true,
      rawText: fullText,
      words,
      additives: detectedAdditives,
      annotatedBoxes: annotatedAdditives
    };
  } catch (error) {
    console.error("OCR recognition error:", error);
    return {
      success: false,
      error: error.message || "Failed to process image OCR"
    };
  }
}

/**
 * Correlates detected additives with word bounding boxes to draw overlays on images.
 */
function correlateBoxesWithAdditives(words, additives) {
  const annotated = [];

  additives.forEach(add => {
    const codeNum = add.code.replace(/INS\s*/i, '').trim();
    // Search words for token matching
    const matchedWords = words.filter(w => {
      const cleanW = w.text.replace(/[^a-zA-Z0-9]/g, '');
      const norm = INSNormalizer.normalizeCode(cleanW);
      return norm.number === codeNum || cleanW.toLowerCase().includes(codeNum.toLowerCase());
    });

    if (matchedWords.length > 0) {
      // Merge bounding boxes
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      matchedWords.forEach(w => {
        minX = Math.min(minX, w.bbox.x0);
        minY = Math.min(minY, w.bbox.y0);
        maxX = Math.max(maxX, w.bbox.x1);
        maxY = Math.max(maxY, w.bbox.y1);
      });

      annotated.push({
        additive: add,
        bbox: { x0: minX, y0: minY, x1: maxX, y1: maxY },
        color: add.riskLevel === 'unknown' ? '#475569' : add.riskLevel === 'caution' ? '#DC2626' : (add.riskLevel === 'moderate' ? '#D97706' : '#16A34A')
      });
    }
  });

  return annotated;
}

/**
 * Universal Barcode Telemetry Resolver.
 * Queries local sample catalog first, then Open Food Facts API as fallback.
 */
export async function lookupBarcodeTelemetry(barcode) {
  if (!barcode) return null;
  const cleanCode = String(barcode).trim();

  // 1. Check local catalog
  const localMatch = productsData.find(p => p.barcode === cleanCode || p.id === cleanCode);
  if (localMatch) {
    const scoreData = scoreProduct(localMatch);

    return {
      source: 'local_catalog',
      product: localMatch,
      scoreData
    };
  }

  // 2. Query Live Open Food Facts Global API
  try {
    const response = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(cleanCode)}.json`, { signal: AbortSignal.timeout(8000) });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error('Product service unavailable');
    {
      const json = await response.json();
      if (json.status === 0) return null;
      if (json.status === 1 && json.product && typeof json.product === 'object') {
        const prod = json.product;
        const ingText = prod.ingredients_text || prod.ingredients_text_en || '';
        if (!ingText.trim()) throw new Error('Incomplete label');
        const detected = extractAdditivesFromText(ingText);
        const nova = /^[1-4]$/.test(String(prod.nova_group)) ? Number(prod.nova_group) : null;
        const n = prod.nutriments ?? {};
        const macros = {
          calories: n['energy-kcal_100g'],
          protein: n.proteins_100g,
          carbs: n.carbohydrates_100g,
          sugar: n.sugars_100g,
          addedSugar: n['added-sugars_100g'],
          fat: n.fat_100g,
          sodium: Number.isFinite(n.sodium_100g) ? n.sodium_100g * 1000 :
            Number.isFinite(n.salt_100g) ? n.salt_100g * 400 : undefined
        };

        const scoreData = calculateBiteLensScore({
          novaGroup: nova,
          additives: detected,
          macros
        });

        const formattedProduct = {
          id: `off-${cleanCode}`,
          name: prod.product_name || prod.product_name_en || 'Packaged Product',
          brand: prod.brands || 'Packaged Food',
          category: prod.categories ? prod.categories.split(',')[0].trim() : 'Packaged Goods',
          barcode: cleanCode,
          icon: '📦',
          ingredientsRaw: ingText || 'Ingredients not specified in public database',
          detectedAdditives: detected.map(a => a.code),
          novaGroup: nova,
          macrosPer100g: macros,
          diaryValues: {
            calories: n['energy-kcal_100g'],
            protein: n.proteins_100g,
            carbs: n.carbohydrates_100g,
            fat: n.fat_100g,
            fibre: n.fiber_100g
          },
          source: 'Open Food Facts',
          swaps: []
        };

        return {
          source: 'open_food_facts',
          product: formattedProduct,
          scoreData
        };
      }
    }
  } catch (err) {
    throw new Error("Lookup unavailable. Try a label photo or manual entry.", { cause: err });
  }

  throw new Error("Unexpected product response");
}
