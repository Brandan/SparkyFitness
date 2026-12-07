import { describe, it, expect } from 'vitest';
import { caloriesFromMacros, checkMacroCalories } from '@workspace/shared';

describe('caloriesFromMacros', () => {
  it('uses 4 kcal per gram of protein and carbs and 9 per gram of fat', () => {
    expect(caloriesFromMacros({ protein: 150, carbs: 200, fat: 70 })).toBe(
      2030
    );
  });

  it('treats missing or negative grams as zero', () => {
    expect(
      caloriesFromMacros({ protein: null, carbs: undefined, fat: -5 })
    ).toBe(0);
  });
});

describe('checkMacroCalories', () => {
  const macros = { protein: 150, carbs: 200, fat: 70 };

  it('flags a goal more than 10 kcal away from the macros', () => {
    expect(checkMacroCalories(2400, macros)).toEqual({
      fromMacros: 2030,
      difference: 370,
      mismatched: true,
    });
    expect(checkMacroCalories(2019, macros).mismatched).toBe(true);
  });

  it('accepts a goal within the rounding tolerance', () => {
    expect(checkMacroCalories(2040, macros).mismatched).toBe(false);
    expect(checkMacroCalories(2020, macros).mismatched).toBe(false);
  });

  it('never flags while no macro is set', () => {
    expect(
      checkMacroCalories(2000, { protein: 0, carbs: 0, fat: 0 }).mismatched
    ).toBe(false);
  });
});
