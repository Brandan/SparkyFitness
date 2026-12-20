/**
 * How many kcal a goal's protein, carbs and fat add up to, and whether the
 * calorie goal agrees with them. Used by the web and mobile goal forms to flag
 * a calorie goal that no longer matches the macros typed in grams.
 */

import { MACRO_KEYS, macroModeOf, type MacroGoalFields } from './macroGoals.ts';

export interface MacroGrams {
  protein: number | null | undefined;
  carbs: number | null | undefined;
  fat: number | null | undefined;
}

/** Atwater factors: 4 kcal per gram of protein and carbs, 9 per gram of fat. */
export const KCAL_PER_GRAM = { protein: 4, carbs: 4, fat: 9 } as const;

/**
 * A difference this small (in kcal) still counts as a match, so grams rounded
 * to whole numbers (at most 0.5 g each, 8.5 kcal in all) are never flagged.
 */
export const MACRO_CALORIE_TOLERANCE_KCAL = 10;

const grams = (value: number | null | undefined): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;

/** Whole kcal the macros add up to. */
export function caloriesFromMacros(macros: MacroGrams): number {
  return Math.round(
    grams(macros.protein) * KCAL_PER_GRAM.protein +
      grams(macros.carbs) * KCAL_PER_GRAM.carbs +
      grams(macros.fat) * KCAL_PER_GRAM.fat
  );
}

export interface MacroCalorieCheck {
  /** Whole kcal from the macros. */
  fromMacros: number;
  /** Calorie goal minus the macros' kcal (positive: the goal is higher). */
  difference: number;
  /**
   * True when the goal and the macros differ by more than the tolerance. Never
   * true while no macro is set, since there is nothing to compare against.
   */
  mismatched: boolean;
}

export function checkMacroCalories(
  calories: number | null | undefined,
  macros: MacroGrams
): MacroCalorieCheck {
  const fromMacros = caloriesFromMacros(macros);
  const goal = grams(calories);
  const difference = Math.round(goal - fromMacros);
  return {
    fromMacros,
    difference,
    mismatched:
      fromMacros > 0 && Math.abs(difference) > MACRO_CALORIE_TOLERANCE_KCAL,
  };
}

/**
 * The same check, but only while every macro is typed in grams. A macro entered
 * as a percentage of calories or as grams per kilogram is derived from other
 * values, so the calorie goal cannot disagree with it the way typed grams can.
 * Returns null when any macro is in another mode.
 */
export function checkGramMacroCalories(
  calories: number | null | undefined,
  goal: MacroGoalFields & MacroGrams
): MacroCalorieCheck | null {
  const allGrams = MACRO_KEYS.every(
    (macro) => macroModeOf(goal, macro) === 'grams'
  );
  return allGrams ? checkMacroCalories(calories, goal) : null;
}
