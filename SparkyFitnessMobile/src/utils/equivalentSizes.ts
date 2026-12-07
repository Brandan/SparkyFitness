import { getConversionFactor } from '@workspace/shared';
import type { EquivalentUnit } from '../types/foodUnitVariants';

/** A serving amount and its unit, e.g. 100 g. */
export interface ServingAmount {
  size: number;
  unit: string;
}

/** Rounds a converted amount to what a person would type: 3.527 oz → 3.53. */
export function roundConvertedSize(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * The amount of `unit` that equals `serving`, e.g. 100 g → 3.53 oz. Null when
 * the units don't convert by math alone (g → cup, g → piece).
 */
export function convertServingAmount(
  serving: ServingAmount,
  unit: string
): number | null {
  if (!(Number.isFinite(serving.size) && serving.size > 0)) return null;
  if (!serving.unit || !unit) return null;
  const factor = getConversionFactor(serving.unit, unit);
  if (!factor) return null;
  return roundConvertedSize(serving.size / factor);
}

// A saved row still counts as a plain conversion when it is within 1% of the
// exact amount (someone may have typed 3.5 oz for 100 g).
const MATCH_TOLERANCE = 0.01;

function matchesConversion(size: number, expected: number): boolean {
  return (
    Math.abs(size - expected) <= Math.max(expected * MATCH_TOLERANCE, 0.01)
  );
}

/**
 * Keeps equivalent rows that are plain unit conversions in step when the
 * serving amount changes: with 100 g = 3.53 oz, changing the serving to
 * 200 g makes the row 7.05 oz. Rows the user typed a size into, and rows in
 * units that don't convert by math (cup, piece), are left alone. Returns the
 * same array when nothing changed.
 */
export function syncConvertedEquivalents(
  items: EquivalentUnit[],
  previous: ServingAmount,
  next: ServingAmount
): EquivalentUnit[] {
  let changed = false;
  const result = items.map((item) => {
    if (item._autoSize === false) return item;
    const target = convertServingAmount(next, item.serving_unit);
    if (target === null) return item;
    if (item._autoSize !== true) {
      const expected = convertServingAmount(previous, item.serving_unit);
      if (expected === null || !matchesConversion(item.serving_size, expected))
        return item;
    }
    if (item._autoSize === true && item.serving_size === target) return item;
    changed = true;
    return {
      ...item,
      serving_size: target,
      _sizeText: undefined,
      _autoSize: true,
    };
  });
  return changed ? result : items;
}
