import {
  convertServingAmount,
  roundConvertedSize,
  syncConvertedEquivalents,
} from '../../src/utils/equivalentSizes';
import type { EquivalentUnit } from '../../src/types/foodUnitVariants';

describe('convertServingAmount', () => {
  it('converts between weights and rounds to two decimals', () => {
    expect(convertServingAmount({ size: 100, unit: 'g' }, 'oz')).toBe(3.53);
    expect(convertServingAmount({ size: 1, unit: 'oz' }, 'g')).toBe(28.35);
    expect(convertServingAmount({ size: 1, unit: 'lb' }, 'oz')).toBe(16);
  });

  it('converts between volumes', () => {
    expect(convertServingAmount({ size: 1, unit: 'cup' }, 'ml')).toBe(236.59);
  });

  it('returns null when the units do not convert by math', () => {
    expect(convertServingAmount({ size: 100, unit: 'g' }, 'cup')).toBeNull();
    expect(convertServingAmount({ size: 100, unit: 'g' }, 'piece')).toBeNull();
    expect(convertServingAmount({ size: 1, unit: 'serving' }, 'g')).toBeNull();
  });

  it('returns null without a positive amount or a unit', () => {
    expect(convertServingAmount({ size: 0, unit: 'g' }, 'oz')).toBeNull();
    expect(
      convertServingAmount({ size: Number.NaN, unit: 'g' }, 'oz')
    ).toBeNull();
    expect(convertServingAmount({ size: 100, unit: '' }, 'oz')).toBeNull();
    expect(convertServingAmount({ size: 100, unit: 'g' }, '')).toBeNull();
  });
});

describe('roundConvertedSize', () => {
  it('keeps two decimals', () => {
    expect(roundConvertedSize(3.527396)).toBe(3.53);
    expect(roundConvertedSize(16)).toBe(16);
  });
});

describe('syncConvertedEquivalents', () => {
  const g100 = { size: 100, unit: 'g' };
  const g200 = { size: 200, unit: 'g' };

  it('updates rows that were filled in by conversion', () => {
    const items: EquivalentUnit[] = [
      { serving_size: 3.53, serving_unit: 'oz', _autoSize: true },
    ];
    expect(syncConvertedEquivalents(items, g100, g200)).toEqual([
      { serving_size: 7.05, serving_unit: 'oz', _autoSize: true },
    ]);
  });

  it('treats a saved row that matches the old serving as a conversion', () => {
    const items: EquivalentUnit[] = [
      { id: 'eq-1', serving_size: 3.5, serving_unit: 'oz' },
    ];
    expect(syncConvertedEquivalents(items, g100, g200)).toEqual([
      { id: 'eq-1', serving_size: 7.05, serving_unit: 'oz', _autoSize: true },
    ]);
  });

  it('leaves saved rows that do not match the old serving', () => {
    const items: EquivalentUnit[] = [
      { id: 'eq-1', serving_size: 5, serving_unit: 'oz' },
    ];
    expect(syncConvertedEquivalents(items, g100, g200)).toBe(items);
  });

  it('leaves rows the user typed a size into', () => {
    const items: EquivalentUnit[] = [
      { serving_size: 3.53, serving_unit: 'oz', _autoSize: false },
    ];
    expect(syncConvertedEquivalents(items, g100, g200)).toBe(items);
  });

  it('leaves units that do not convert by math', () => {
    const items: EquivalentUnit[] = [
      { id: 'eq-1', serving_size: 1, serving_unit: 'cup' },
      { id: 'eq-2', serving_size: 1, serving_unit: 'piece' },
    ];
    expect(syncConvertedEquivalents(items, g100, g200)).toBe(items);
  });

  it('returns the same array when nothing changes', () => {
    const items: EquivalentUnit[] = [
      { serving_size: 7.05, serving_unit: 'oz', _autoSize: true },
    ];
    expect(syncConvertedEquivalents(items, g100, g200)).toBe(items);
  });
});
