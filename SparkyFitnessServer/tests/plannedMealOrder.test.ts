import { describe, it, expect, vi, beforeEach } from 'vitest';
import plannedMealService, {
  PlannedMealNotFoundError,
} from '../services/plannedMealService.js';
import plannedMealRepository from '../models/plannedMealRepository.js';
import plannedFoodItemRepository from '../models/plannedFoodItemRepository.js';
import {
  MealOrderRowMissingError,
  placeRow,
  setMealPositions,
} from '../models/mealOrderRepository.js';
import { createFoodEntry } from '../models/foodEntry.js';
import { ValidationError } from '../utils/errors.js';

vi.mock('../models/plannedMealRepository.js', () => ({
  default: {
    getPlannedItemsForDay: vi.fn(),
    recordOccurrence: vi.fn(),
    removeOccurrence: vi.fn(),
    deleteCreatedEntries: vi.fn(),
  },
}));

vi.mock('../models/plannedFoodItemRepository.js', () => ({
  default: {
    getOpenItemsForDay: vi.fn().mockResolvedValue([]),
    getById: vi.fn(),
    variantBelongsToFood: vi.fn().mockResolvedValue(true),
    mealTypeExists: vi.fn().mockResolvedValue(true),
    addMealToDiary: vi.fn(),
    setStatus: vi.fn().mockResolvedValue(undefined),
    replacePlanItemWithCopy: vi.fn(),
    deleteEntry: vi.fn(),
  },
}));

vi.mock('../models/mealOrderRepository.js', async () => {
  const actual = await vi.importActual<
    typeof import('../models/mealOrderRepository.js')
  >('../models/mealOrderRepository.js');
  return {
    MealOrderRowMissingError: actual.MealOrderRowMissingError,
    setMealPositions: vi.fn().mockResolvedValue(undefined),
    getLoggedMealRows: vi.fn().mockResolvedValue([]),
    placeRow: vi.fn().mockResolvedValue(undefined),
  };
});

vi.mock('../models/foodEntry.js', () => ({ createFoodEntry: vi.fn() }));
vi.mock('../models/foodEntryTimeRepository.js', () => ({
  setFoodEntryTimes: vi.fn(),
}));
vi.mock('../models/foodTemplate.js', () => ({
  createFoodEntriesFromTemplate: vi.fn(),
}));
vi.mock('../services/AdaptiveTdeeService.js', () => ({
  clearUserTdeeCache: vi.fn(),
}));

const userId = 'user-1';
const day = '2026-10-21';
const breakfast = '22222222-2222-4222-8222-222222222222';
const templateId = '11111111-1111-4111-8111-111111111111';
const entryA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const entryB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const copyId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const planItem = (itemKey: string, name: string) => ({
  template_id: templateId,
  template_name: 'Weekdays',
  item_key: itemKey,
  item_type: 'food' as const,
  meal_type_id: breakfast,
  meal_type_name: 'Breakfast',
  meal_id: null,
  food_id: '55555555-5555-4555-8555-555555555555',
  variant_id: '66666666-6666-4666-8666-666666666666',
  name,
  brand: null,
  quantity: 2,
  unit: 'slice',
  foods: [],
  calories: 100,
  nutrition: null,
  images: [],
  sort_order: null,
  entry_time: null,
});

const toast = planItem('food:toast', 'Toast');
const jam = planItem('food:jam', 'Jam');

const copyRecord = {
  id: copyId,
  plan_date: day,
  meal_type_id: breakfast,
  food_id: toast.food_id,
  variant_id: toast.variant_id,
  meal_id: null,
  quantity: 2,
  unit: 'slice',
  status: 'planned' as const,
  food_entry_id: null,
  food_entry_meal_id: null,
  sort_order: 0,
  entry_time: null,
  source_template_id: templateId,
};

const planRow = (itemKey: string) => ({
  kind: 'planItem' as const,
  template_id: templateId,
  item_key: itemKey,
});

describe('setMealOrder', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(plannedMealRepository.getPlannedItemsForDay).mockResolvedValue([
      toast,
      jam,
    ]);
    vi.mocked(plannedFoodItemRepository.getOpenItemsForDay).mockResolvedValue(
      []
    );
    vi.mocked(
      plannedFoodItemRepository.replacePlanItemWithCopy
    ).mockResolvedValue(copyRecord);
  });

  it('stores positions and leaves plan items at the bottom alone', async () => {
    const result = await plannedMealService.setMealOrder(userId, userId, {
      date: day,
      meal_type_id: breakfast,
      rows: [
        { kind: 'foodEntry', id: entryB },
        { kind: 'foodEntryMeal', id: entryA },
        planRow(toast.item_key),
        planRow(jam.item_key),
      ],
    });

    expect(setMealPositions).toHaveBeenCalledWith(
      userId,
      userId,
      day,
      breakfast,
      [
        { kind: 'foodEntry', id: entryB, sort_order: 0 },
        { kind: 'foodEntryMeal', id: entryA, sort_order: 1 },
      ]
    );
    expect(
      plannedFoodItemRepository.replacePlanItemWithCopy
    ).not.toHaveBeenCalled();
    expect(result).toEqual({ replaced: [] });
  });

  it('copies a plan item moved between logged rows into that place', async () => {
    const result = await plannedMealService.setMealOrder(userId, userId, {
      date: day,
      meal_type_id: breakfast,
      rows: [
        { kind: 'foodEntry', id: entryA },
        planRow(toast.item_key),
        { kind: 'foodEntry', id: entryB },
        planRow(jam.item_key),
      ],
    });

    expect(setMealPositions).toHaveBeenCalledWith(
      userId,
      userId,
      day,
      breakfast,
      [
        { kind: 'foodEntry', id: entryA, sort_order: 0 },
        { kind: 'foodEntry', id: entryB, sort_order: 2 },
      ]
    );
    expect(
      plannedFoodItemRepository.replacePlanItemWithCopy
    ).toHaveBeenCalledTimes(1);
    expect(
      plannedFoodItemRepository.replacePlanItemWithCopy
    ).toHaveBeenCalledWith(
      userId,
      { templateId, date: day, itemKey: toast.item_key },
      expect.objectContaining({
        plan_date: day,
        meal_type_id: breakfast,
        food_id: toast.food_id,
        quantity: 2,
        sort_order: 1,
      })
    );
    expect(result).toEqual({
      replaced: [
        { template_id: templateId, item_key: toast.item_key, id: copyId },
      ],
    });
  });

  it('copies trailing plan items whose order was swapped', async () => {
    await plannedMealService.setMealOrder(userId, userId, {
      date: day,
      meal_type_id: breakfast,
      rows: [planRow(jam.item_key), planRow(toast.item_key)],
    });

    // Toast stays last in plan order; Jam moved above it needs a place.
    expect(
      plannedFoodItemRepository.replacePlanItemWithCopy
    ).toHaveBeenCalledTimes(1);
    expect(
      plannedFoodItemRepository.replacePlanItemWithCopy
    ).toHaveBeenCalledWith(
      userId,
      { templateId, date: day, itemKey: jam.item_key },
      expect.objectContaining({ sort_order: 0 })
    );
    expect(setMealPositions).not.toHaveBeenCalled();
  });

  it('refuses a plan item that is not in this meal', async () => {
    await expect(
      plannedMealService.setMealOrder(userId, userId, {
        date: day,
        meal_type_id: '99999999-9999-4999-8999-999999999999',
        rows: [{ kind: 'foodEntry', id: entryA }, planRow(toast.item_key)],
      })
    ).rejects.toBeInstanceOf(MealOrderRowMissingError);
    expect(setMealPositions).not.toHaveBeenCalled();
  });
});

describe('editPlanItem', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(plannedMealRepository.getPlannedItemsForDay).mockResolvedValue([
      toast,
    ]);
  });

  it('replaces the plan item on that day with a changed copy', async () => {
    const copy = { ...toast, template_id: null, item_key: copyId };
    vi.mocked(
      plannedFoodItemRepository.replacePlanItemWithCopy
    ).mockResolvedValue({ ...copyRecord, plan_date: '2026-10-22' });
    vi.mocked(plannedFoodItemRepository.getOpenItemsForDay).mockResolvedValue([
      copy,
    ]);

    const result = await plannedMealService.editPlanItem(userId, {
      template_id: templateId,
      date: day,
      item_key: toast.item_key,
      changes: { date: '2026-10-22', entry_time: '07:30', quantity: 3 },
    });

    expect(
      plannedFoodItemRepository.replacePlanItemWithCopy
    ).toHaveBeenCalledWith(
      userId,
      { templateId, date: day, itemKey: toast.item_key },
      expect.objectContaining({
        plan_date: '2026-10-22',
        quantity: 3,
        entry_time: '07:30',
        sort_order: null,
      })
    );
    expect(result).toBe(copy);
  });

  it('refuses a serving change on a saved meal', async () => {
    vi.mocked(plannedMealRepository.getPlannedItemsForDay).mockResolvedValue([
      {
        ...toast,
        item_type: 'meal',
        meal_id: copyId,
        food_id: null,
        variant_id: null,
      },
    ]);
    await expect(
      plannedMealService.editPlanItem(userId, {
        template_id: templateId,
        date: day,
        item_key: toast.item_key,
        changes: { variant_id: toast.variant_id },
      })
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('is not found once the item was already handled', async () => {
    vi.mocked(
      plannedFoodItemRepository.replacePlanItemWithCopy
    ).mockResolvedValue(null);
    await expect(
      plannedMealService.editPlanItem(userId, {
        template_id: templateId,
        date: day,
        item_key: toast.item_key,
        changes: {},
      })
    ).rejects.toBeInstanceOf(PlannedMealNotFoundError);
  });
});

describe('adding a placed, timed one-off', () => {
  it('uses the planned time and takes the planned place', async () => {
    vi.clearAllMocks();
    vi.mocked(plannedMealRepository.getPlannedItemsForDay).mockResolvedValue(
      []
    );
    vi.mocked(plannedFoodItemRepository.getOpenItemsForDay).mockResolvedValue([
      { ...toast, template_id: null, item_key: copyId },
    ]);
    vi.mocked(plannedFoodItemRepository.getById).mockResolvedValue({
      ...copyRecord,
      sort_order: 3,
      entry_time: '08:15',
    });
    vi.mocked(createFoodEntry).mockResolvedValue({ id: entryA });

    await plannedMealService.addPlannedMeal(userId, {
      template_id: null,
      date: day,
      item_key: copyId,
      entry_time: '12:00',
    });

    expect(createFoodEntry).toHaveBeenCalledWith(
      expect.objectContaining({ entry_time: '08:15' }),
      userId
    );
    // The entry takes the planned item's place, and the item keeps it for undo.
    expect(setMealPositions).toHaveBeenLastCalledWith(
      userId,
      userId,
      day,
      toast.meal_type_id,
      [{ kind: 'foodEntry', id: entryA, sort_order: 0 }]
    );
    expect(placeRow).toHaveBeenCalledWith(userId, 'plannedItem', copyId, 0);
  });
});
