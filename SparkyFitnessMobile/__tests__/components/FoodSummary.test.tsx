import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import FoodSummary from '../../src/components/FoodSummary';
import type { DailyGoals } from '../../src/types/goals';
import type { FoodEntry } from '../../src/types/foodEntries';
import type { MealType } from '../../src/types/mealTypes';
import type { PlannedMealItem } from '@workspace/shared';

jest.mock('../../src/components/Icon', () => {
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: ({ name }: { name: string }) => <View testID={`icon-${name}`} />,
  };
});

jest.mock('../../src/components/SwipeableFoodRow', () => {
  const { Text } = require('react-native');
  return {
    __esModule: true,
    default: ({ entry }: { entry: { food_name?: string } }) => (
      <Text testID="food-row">{entry.food_name ?? ''}</Text>
    ),
  };
});

const mockSetOrder = jest.fn();
jest.mock('../../src/hooks/usePlannedMeals', () => ({
  useSetMealOrder: () => ({ mutate: mockSetOrder, isPending: false }),
  usePlannedMealMutations: () => ({
    addPlannedMealAsync: jest.fn(),
    skipPlannedMealAsync: jest.fn(),
    restorePlannedMealAsync: jest.fn(),
  }),
}));

jest.mock('../../src/components/PlannedMealRows', () => {
  const { Text } = require('react-native');
  return {
    __esModule: true,
    plannedKcal: (items: { calories: number | null }[]) =>
      items.some((i) => typeof i.calories === 'number')
        ? items.reduce((sum, i) => sum + (i.calories ?? 0), 0)
        : null,
    PlannedMealRow: ({ item }: { item: { name: string } }) => (
      <Text testID="planned-rows">{item.name}</Text>
    ),
    PlannedAddAllButton: () => null,
  };
});

const planned = (name: string, meal_type_id: string, calories = 100) =>
  ({
    template_id: 't1',
    item_key: name,
    meal_type_id,
    meal_type_name: 'x',
    name,
    calories,
  }) as unknown as PlannedMealItem;

jest.mock('../../src/hooks/usePreferences', () => ({
  usePreferences: () => ({ preferences: { time_format: 'HH:mm' } }),
}));

const mealTypes: MealType[] = [
  {
    id: 'sys-b',
    name: 'breakfast',
    sort_order: 0,
    user_id: null,
    created_at: '',
    is_visible: true,
    show_in_quick_log: true,
  },
  {
    id: 'sys-l',
    name: 'lunch',
    sort_order: 1,
    user_id: null,
    created_at: '',
    is_visible: true,
    show_in_quick_log: true,
  },
  {
    id: 'custom-pw',
    name: 'Pre-Workout',
    sort_order: 0,
    user_id: 'user1',
    created_at: '',
    is_visible: true,
    show_in_quick_log: true,
  },
  {
    id: 'custom-ps',
    name: 'Post-Workout',
    sort_order: 5,
    user_id: 'user1',
    created_at: '',
    is_visible: true,
    show_in_quick_log: true,
  },
  // A CUSTOM category deliberately named like the system type.
  {
    id: 'custom-b',
    name: 'breakfast',
    sort_order: 0,
    user_id: 'user1',
    created_at: '',
    is_visible: true,
    show_in_quick_log: true,
  },
];

const entry = (
  id: string,
  meal_type_id: string,
  meal_type: string,
  extra: Partial<FoodEntry> = {}
): FoodEntry => ({ id, meal_type_id, meal_type, ...extra }) as FoodEntry;

describe('FoodSummary', () => {
  it('renders custom meal types as their own sections (not merged into Other)', () => {
    const view = render(
      <FoodSummary
        foodEntries={[
          entry('1', 'custom-pw', 'Pre-Workout'),
          entry('2', 'custom-ps', 'Post-Workout'),
        ]}
        mealTypes={mealTypes}
      />
    );

    expect(view.getByText('Pre-Workout')).toBeTruthy();
    expect(view.getByText('Post-Workout')).toBeTruthy();
    expect(view.queryByText('Other')).toBeNull();
  });

  it('orders sections by sort_order and renders system labels with canonical English labels', () => {
    const view = render(
      <FoodSummary
        foodEntries={[
          entry('1', 'sys-l', 'lunch'),
          entry('2', 'sys-b', 'breakfast'),
          entry('3', 'custom-ps', 'Post-Workout'),
        ]}
        mealTypes={mealTypes}
      />
    );

    // breakfast (0), Pre-Workout (0), lunch (1), Post-Workout (5) — but only
    // sections with entries render; stable sort keeps breakfast before lunch.
    const texts = view
      .getAllByText(/Breakfast|Lunch|Post-Workout/)
      .map((n) => n.props.children);
    expect(texts).toEqual(['Breakfast', 'Lunch', 'Post-Workout']);
  });

  it('keeps hidden/deleted type entries visible in their own literal group', () => {
    const view = render(
      <FoodSummary
        foodEntries={[entry('1', 'gone-id', 'Deleted Meal')]}
        mealTypes={mealTypes}
      />
    );

    expect(view.getByText('Deleted Meal')).toBeTruthy();
    expect(view.queryByText('Other')).toBeNull();
  });

  it('passes the canonical meal type id and name when a section is pressed', () => {
    const onPressMealType = jest.fn();
    const view = render(
      <FoodSummary
        foodEntries={[entry('1', 'custom-pw', 'Pre-Workout')]}
        mealTypes={mealTypes}
        onPressMealType={onPressMealType}
      />
    );

    fireEvent.press(view.getByText('Pre-Workout'));
    expect(onPressMealType).toHaveBeenCalledWith(
      'custom-pw',
      'Pre-Workout',
      expect.any(Array)
    );
  });

  it('renders a custom category named breakfast literally (not the canonical Breakfast)', () => {
    const view = render(
      <FoodSummary
        foodEntries={[entry('1', 'custom-b', 'breakfast')]}
        mealTypes={mealTypes}
      />
    );

    expect(view.getByText('breakfast')).toBeTruthy();
    expect(view.queryByText('Breakfast')).toBeNull();
  });

  it('uses the neutral icon for a custom category named breakfast', () => {
    const view = render(
      <FoodSummary
        foodEntries={[entry('1', 'custom-b', 'breakfast')]}
        mealTypes={mealTypes}
      />
    );

    // The custom group renders the neutral snack icon, not the system
    // breakfast icon.
    expect(view.queryByTestId('icon-meal-breakfast')).toBeNull();
    expect(view.getByTestId('icon-meal-snack')).toBeTruthy();
  });

  it('system breakfast receives the configured target calories', () => {
    const goals = { breakfast_percentage: 25 } as DailyGoals;
    const { getByText } = render(
      <FoodSummary
        foodEntries={[entry('e1', 'sys-b', 'breakfast')]}
        mealTypes={mealTypes}
        goals={goals}
        calorieGoal={2000}
      />
    );
    // 25% of 2000 = 500 Cal target shown alongside the meal calories.
    expect(getByText(/\/ 500/)).toBeTruthy();
  });

  it('a CUSTOM type named breakfast never inherits the system target calories', () => {
    const goals = { breakfast_percentage: 25 } as DailyGoals;
    const { queryByText } = render(
      <FoodSummary
        foodEntries={[entry('e2', 'custom-b', 'breakfast')]}
        mealTypes={mealTypes}
        goals={goals}
        calorieGoal={2000}
      />
    );
    // No target chip — the custom category must not receive the system Breakfast target.
    expect(queryByText(/\/ 500/)).toBeNull();
    expect(queryByText(/\/ \d+/)).toBeNull();
  });

  it('a custom type shows the target calories configured for it', () => {
    const goals = {
      custom_meal_percentages: { 'pre-workout': 20 },
    } as DailyGoals;
    const { queryByText } = render(
      <FoodSummary
        foodEntries={[entry('e4', 'custom-pw', 'Pre-Workout')]}
        mealTypes={mealTypes}
        goals={goals}
        calorieGoal={2000}
      />
    );
    expect(queryByText(/\/ 400/)).not.toBeNull();
  });

  it('a historical (unresolved) group never inherits target calories', () => {
    const goals = { breakfast_percentage: 25 } as DailyGoals;
    const { queryByText } = render(
      <FoodSummary
        // A deleted/unknown custom name with no id: falls into its own literal
        // historical group (isSystem=false) and must not receive any target.
        foodEntries={[
          {
            id: 'e3',
            meal_type_id: null,
            meal_type: 'my deleted custom',
          } as FoodEntry,
        ]}
        mealTypes={mealTypes}
        goals={goals}
        calorieGoal={2000}
      />
    );
    expect(queryByText(/\/ 500/)).toBeNull();
  });

  describe('planned items', () => {
    it("shows a meal's planned items inside that meal's card", () => {
      const view = render(
        <FoodSummary
          foodEntries={[entry('1', 'sys-b', 'breakfast')]}
          mealTypes={mealTypes}
          planned={{
            items: [planned('Cream', 'sys-b'), planned('Salad', 'sys-l')],
            date: '2026-10-24',
          }}
        />
      );

      const rows = view.getAllByTestId('planned-rows');
      expect(rows.map((r) => r.props.children)).toEqual(['Cream', 'Salad']);
      // One per meal: Breakfast has Cream, Lunch has Salad.
      expect(view.getAllByText('100 planned')).toHaveLength(2);
    });

    it("shows a meal's gap to its target and the total with the plan", () => {
      const goals = { breakfast_percentage: 25 } as DailyGoals;
      const view = render(
        <FoodSummary
          foodEntries={[
            entry('e1', 'sys-b', 'breakfast', {
              calories: 300,
              quantity: 1,
              serving_size: 1,
            }),
          ]}
          mealTypes={mealTypes}
          goals={goals}
          calorieGoal={2000}
          planned={{
            items: [planned('Cream', 'sys-b', 350)],
            date: '2026-10-24',
          }}
        />
      );

      // 300 eaten of a 500 target is -200; with 350 planned it totals 650 (+150).
      expect(view.getByText('\u2212200')).toBeTruthy();
      expect(view.getByText('650 planned (+150)')).toBeTruthy();
    });

    it('gives a meal with only planned items its own card', () => {
      const view = render(
        <FoodSummary
          foodEntries={[entry('1', 'sys-l', 'lunch')]}
          mealTypes={mealTypes}
          planned={{
            items: [planned('Eggs', 'sys-b')],
            date: '2026-10-24',
          }}
        />
      );

      const texts = view
        .getAllByText(/Breakfast|Lunch/)
        .map((n) => n.props.children);
      expect(texts).toEqual(['Breakfast', 'Lunch']);
    });

    it('shows planned items instead of the empty state on a day with no entries', () => {
      const view = render(
        <FoodSummary
          foodEntries={[]}
          mealTypes={mealTypes}
          planned={{ items: [planned('Eggs', 'sys-b')], date: '2026-10-24' }}
        />
      );

      expect(view.queryByText('Tap to add food')).toBeNull();
      expect(view.getByTestId('planned-rows')).toBeTruthy();
    });

    it('does not open a meal detail for a meal with nothing logged', () => {
      const onPressMealType = jest.fn();
      const view = render(
        <FoodSummary
          foodEntries={[]}
          mealTypes={mealTypes}
          planned={{ items: [planned('Eggs', 'sys-b')], date: '2026-10-24' }}
          onPressMealType={onPressMealType}
        />
      );

      fireEvent.press(view.getByText('Breakfast'));
      expect(onPressMealType).not.toHaveBeenCalled();
    });
  });

  describe('meal order', () => {
    it('places a planned item between logged ones by its stored place', () => {
      const view = render(
        <FoodSummary
          foodEntries={[
            entry('a', 'sys-b', 'breakfast', {
              food_name: 'Oats',
              sort_order: 0,
            }),
            entry('b', 'sys-b', 'breakfast', {
              food_name: 'Coffee',
              sort_order: 2,
            }),
          ]}
          mealTypes={mealTypes}
          planned={{
            items: [
              {
                ...planned('Berries', 'sys-b'),
                template_id: null,
                item_key: 'p1',
                sort_order: 1,
              } as PlannedMealItem,
            ],
            date: '2026-10-24',
          }}
        />
      );
      const texts = view
        .getAllByText(/Oats|Berries|Coffee/)
        .map((node) => node.props.children);
      expect(texts).toEqual(['Oats', 'Berries', 'Coffee']);
    });

    it('moves a row down in Reorder mode and saves the whole order', () => {
      const view = render(
        <FoodSummary
          foodEntries={[
            entry('a', 'sys-b', 'breakfast', { food_name: 'Oats' }),
          ]}
          mealTypes={mealTypes}
          planned={{
            items: [planned('Berries', 'sys-b')],
            date: '2026-10-24',
          }}
        />
      );
      fireEvent.press(view.getByLabelText('More for Breakfast'));
      fireEvent.press(view.getByText('Reorder'));
      fireEvent.press(view.getByLabelText('Move Oats down'));
      expect(mockSetOrder).toHaveBeenCalledWith(
        {
          date: '2026-10-24',
          meal_type_id: 'sys-b',
          rows: [
            { kind: 'planItem', template_id: 't1', item_key: 'Berries' },
            { kind: 'foodEntry', id: 'a' },
          ],
        },
        expect.any(Object)
      );
      const texts = view
        .getAllByText(/^(Oats|Berries)$/)
        .map((node) => node.props.children);
      expect(texts).toEqual(['Berries', 'Oats']);
    });

    it('starts Reorder when the screen asks for that meal', () => {
      const props = {
        foodEntries: [entry('a', 'sys-b', 'breakfast', { food_name: 'Oats' })],
        mealTypes,
        planned: {
          items: [planned('Berries', 'sys-b')],
          date: '2026-10-24',
        },
      };
      const view = render(<FoodSummary {...props} />);
      expect(view.queryByLabelText('Move Oats down')).toBeNull();

      view.rerender(
        <FoodSummary
          {...props}
          reorderRequest={{ mealTypeId: 'sys-b', nonce: 1 }}
        />
      );
      expect(view.getByLabelText('Move Oats down')).toBeTruthy();
    });

    it('ignores a Reorder request for another meal', () => {
      const view = render(
        <FoodSummary
          foodEntries={[
            entry('a', 'sys-b', 'breakfast', { food_name: 'Oats' }),
          ]}
          mealTypes={mealTypes}
          planned={{
            items: [planned('Berries', 'sys-b')],
            date: '2026-10-24',
          }}
          reorderRequest={{ mealTypeId: 'sys-l', nonce: 1 }}
        />
      );
      expect(view.queryByLabelText('Move Oats down')).toBeNull();
    });

    it('offers no Reorder for a single row', () => {
      const view = render(
        <FoodSummary
          foodEntries={[entry('a', 'sys-b', 'breakfast')]}
          mealTypes={mealTypes}
          planned={{ items: [], date: '2026-10-24' }}
        />
      );
      expect(view.queryByLabelText('More for Breakfast')).toBeNull();
    });

    it('shows Done while reordering and leaves the mode with it', () => {
      const view = render(
        <FoodSummary
          foodEntries={[
            entry('a', 'sys-b', 'breakfast', { food_name: 'Oats' }),
          ]}
          mealTypes={mealTypes}
          planned={{
            items: [planned('Berries', 'sys-b')],
            date: '2026-10-24',
          }}
        />
      );
      fireEvent.press(view.getByLabelText('More for Breakfast'));
      fireEvent.press(view.getByText('Reorder'));
      fireEvent.press(view.getByLabelText('Done'));
      expect(view.queryByLabelText('Move Oats down')).toBeNull();
    });
  });

  describe('meal menu on the icon', () => {
    const logged = [entry('a', 'sys-b', 'breakfast', { food_name: 'Oats' })];

    it('lists the meal actions the screen provides and runs them on that meal', () => {
      const onCopyMeal = jest.fn();
      const onCopyMealToFamily = jest.fn();
      const onMoveMeal = jest.fn();
      const view = render(
        <FoodSummary
          foodEntries={logged}
          mealTypes={mealTypes}
          mealActions={{ onCopyMeal, onCopyMealToFamily, onMoveMeal }}
        />
      );
      fireEvent.press(view.getByLabelText('More for Breakfast'));
      expect(view.getByText('Copy to family')).toBeTruthy();
      expect(view.getByText('Move meal')).toBeTruthy();
      fireEvent.press(view.getByText('Copy to another day…'));
      expect(onCopyMeal).toHaveBeenCalledWith(
        expect.objectContaining({ mealTypeId: 'sys-b' })
      );
    });

    it('leaves out an action the screen does not provide', () => {
      const view = render(
        <FoodSummary
          foodEntries={logged}
          mealTypes={mealTypes}
          mealActions={{ onCopyMeal: jest.fn() }}
        />
      );
      fireEvent.press(view.getByLabelText('More for Breakfast'));
      expect(view.queryByText('Copy to family')).toBeNull();
      expect(view.queryByText('Move meal')).toBeNull();
    });

    it('is a plain icon, not a button, when the meal has nothing to offer', () => {
      const view = render(
        <FoodSummary
          foodEntries={logged}
          mealTypes={mealTypes}
          mealActions={undefined}
        />
      );
      expect(view.queryByLabelText('More for Breakfast')).toBeNull();
    });
  });

  it("shows the meal type's start time under its name", () => {
    const { getByText } = render(
      <FoodSummary
        foodEntries={[entry('e5', 'sys-b', 'breakfast')]}
        mealTypes={mealTypes.map((mt) =>
          mt.id === 'sys-b' ? { ...mt, default_time: '07:30:00' } : mt
        )}
      />
    );
    expect(getByText('from 07:30')).toBeTruthy();
  });
});
