import { describe, it, expect, vi, beforeEach } from 'vitest';
import { convertToPlannedBodySchema } from '@workspace/shared';
import plannedMealService from '../services/plannedMealService.js';
import plannedFoodItemRepository, {
  plannedMealQuantityForLogged,
} from '../models/plannedFoodItemRepository.js';
import { clearUserTdeeCache } from '../services/AdaptiveTdeeService.js';

vi.mock('../models/plannedFoodItemRepository.js', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../models/plannedFoodItemRepository.js')
    >();
  return {
    ...actual,
    default: {
      convertDiaryRowsToPlanned: vi.fn(),
      getOpenItemsForDay: vi.fn().mockResolvedValue([]),
    },
  };
});

vi.mock('../services/AdaptiveTdeeService.js', () => ({
  clearUserTdeeCache: vi.fn(),
}));

const entryId = '33333333-3333-4333-8333-333333333333';
const mealEntryId = '44444444-4444-4444-8444-444444444444';
const day = '2026-12-26';

const plannedFood = (itemKey: string) => ({
  template_id: null,
  template_name: '',
  item_key: itemKey,
  item_type: 'food' as const,
  meal_type_id: '22222222-2222-4222-8222-222222222222',
  meal_type_name: 'Dinner',
  meal_id: null,
  food_id: 'f1',
  variant_id: 'v1',
  name: 'Rice',
  brand: null,
  quantity: 150,
  unit: 'g',
  foods: [],
  calories: 195,
  nutrition: null,
  images: [],
  sort_order: null,
  entry_time: null,
});

describe('plannedMealQuantityForLogged', () => {
  const meal = { serving_size: 1, serving_unit: 'serving', total_servings: 4 };

  it('keeps the portion of a meal logged in servings', () => {
    expect(
      plannedMealQuantityForLogged(
        {
          quantity: 2,
          unit: 'serving',
          legacy_serving_unit_math: false,
          entry_total_servings: 4,
        },
        meal
      )
    ).toBe(2);
  });

  it('reads an older row whose quantity is a count of servings', () => {
    expect(
      plannedMealQuantityForLogged(
        {
          quantity: 1,
          unit: 'serving',
          legacy_serving_unit_math: true,
          entry_total_servings: null,
        },
        meal
      )
    ).toBe(4);
  });

  it('keeps the portion of a meal measured by weight', () => {
    // 300 g of a 1,200 g pot is a quarter, so 300 of the plan's 1,200.
    expect(
      plannedMealQuantityForLogged(
        {
          quantity: 300,
          unit: 'g',
          legacy_serving_unit_math: false,
          entry_total_servings: null,
        },
        { serving_size: 300, serving_unit: 'g', total_servings: 4 }
      )
    ).toBe(300);
  });

  it('uses the logged total when the saved meal changed since', () => {
    expect(
      plannedMealQuantityForLogged(
        {
          quantity: 1,
          unit: 'serving',
          legacy_serving_unit_math: false,
          entry_total_servings: 2,
        },
        meal
      )
    ).toBe(2);
  });
});

describe('convertToPlannedBodySchema', () => {
  it('takes logged foods and meals', () => {
    expect(
      convertToPlannedBodySchema.safeParse({
        rows: [
          { kind: 'foodEntry', id: entryId },
          { kind: 'foodEntryMeal', id: mealEntryId },
        ],
      }).success
    ).toBe(true);
  });

  it('refuses an empty list and planned rows', () => {
    expect(convertToPlannedBodySchema.safeParse({ rows: [] }).success).toBe(
      false
    );
    expect(
      convertToPlannedBodySchema.safeParse({
        rows: [{ kind: 'plannedItem', id: entryId }],
      }).success
    ).toBe(false);
  });
});

describe('plannedMealService.convertToPlanned', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns the new planned items in the order sent, and the skipped rows', async () => {
    vi.mocked(
      plannedFoodItemRepository.convertDiaryRowsToPlanned
    ).mockResolvedValue({
      created: [
        { row: { kind: 'foodEntry', id: entryId }, ids: ['p2'], date: day },
      ],
      skipped: [
        { row: { kind: 'foodEntryMeal', id: mealEntryId }, reason: 'empty' },
      ],
    });
    vi.mocked(plannedFoodItemRepository.getOpenItemsForDay).mockResolvedValue([
      plannedFood('p1'),
      plannedFood('p2'),
    ]);

    const result = await plannedMealService.convertToPlanned('user-1', {
      rows: [
        { kind: 'foodEntry', id: entryId },
        { kind: 'foodEntryMeal', id: mealEntryId },
      ],
    });

    expect(result.planned.map((item) => item.item_key)).toEqual(['p2']);
    expect(result.skipped).toEqual([
      { kind: 'foodEntryMeal', id: mealEntryId, reason: 'empty' },
    ]);
    expect(plannedFoodItemRepository.getOpenItemsForDay).toHaveBeenCalledWith(
      'user-1',
      day
    );
    expect(clearUserTdeeCache).toHaveBeenCalledWith('user-1');
  });

  it('changes nothing it does not need to when every row is skipped', async () => {
    vi.mocked(
      plannedFoodItemRepository.convertDiaryRowsToPlanned
    ).mockResolvedValue({
      created: [],
      skipped: [
        { row: { kind: 'foodEntry', id: entryId }, reason: 'food_missing' },
      ],
    });

    const result = await plannedMealService.convertToPlanned('user-1', {
      rows: [{ kind: 'foodEntry', id: entryId }],
    });

    expect(result.planned).toEqual([]);
    expect(plannedFoodItemRepository.getOpenItemsForDay).not.toHaveBeenCalled();
    expect(clearUserTdeeCache).not.toHaveBeenCalled();
  });
});
