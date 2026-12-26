import { loggedPlannableRows } from '../../src/utils/mealRows';
import type { FoodEntry } from '../../src/types/foodEntries';

const entry = (overrides: Partial<FoodEntry>): FoodEntry =>
  ({
    id: 'e1',
    food_id: 'f1',
    user_id: 'u1',
    meal_type: 'dinner',
    quantity: 1,
    unit: 'serving',
    entry_date: '2026-12-26',
    ...overrides,
  }) as FoodEntry;

describe('loggedPlannableRows', () => {
  it('names foods and collapsed logged meals once each', () => {
    expect(
      loggedPlannableRows([
        entry({ id: 'a' }),
        entry({ id: 'm1', food_entry_meal_id: 'm1' }),
        entry({ id: 'm1', food_entry_meal_id: 'm1' }),
      ])
    ).toEqual([
      { kind: 'foodEntry', id: 'a' },
      { kind: 'foodEntryMeal', id: 'm1' },
    ]);
  });

  it('leaves out a food shown on its own from inside a logged meal', () => {
    expect(
      loggedPlannableRows([entry({ id: 'c1', food_entry_meal_id: 'm2' })])
    ).toEqual([]);
  });
});
