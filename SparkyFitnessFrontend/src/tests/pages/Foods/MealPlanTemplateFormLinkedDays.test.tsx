import { act, fireEvent, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import type { ReactElement } from 'react';
import MealPlanTemplateForm from '@/pages/Foods/MealPlanTemplateForm';
import { renderWithClient } from '@/tests/test-utils';

jest.mock('react-i18next', () =>
  jest.requireActual('@/tests/mocks/reactI18next')
);
jest.mock('@/contexts/PreferencesContext', () => ({
  usePreferences: () => ({
    loggingLevel: 'SILENT',
    energyUnit: 'kcal',
    convertEnergy: (value: number) => value,
    getEnergyUnitString: (unit: string) => unit,
  }),
}));
jest.mock('@/hooks/Diary/useMealTypes', () => ({
  useMealTypes: () => ({
    data: [{ id: 'breakfast', name: 'Breakfast' }],
  }),
}));
jest.mock('@/pages/Foods/CopyDayDialog', () => () => null);
jest.mock('@/hooks/Goals/useGoals', () => ({
  useDailyGoalsRange: () => ({ data: undefined }),
}));

// handleEditAssignment fetches the food by id before reopening the unit
// selector; without this, "Edit quantity" silently fails to open in tests.
jest.mock('@/api/Foods/foodService', () => ({
  getFoodById: (foodId: string) =>
    Promise.resolve({ id: foodId, name: 'Oats', images: [] }),
}));

const mockToast = jest.fn();
jest.mock('@/hooks/use-toast', () => ({
  toast: (...args: unknown[]) => mockToast(...args),
}));

// Stand in for the two-step picker: one click to "pick" a food, one click to
// "confirm" its quantity, so an add goes through the form's real handlers
// without driving the real multi-step search/unit-selector UI.
jest.mock('@/components/FoodSearch/FoodSearchDialog', () => ({
  __esModule: true,
  default: ({
    open,
    onFoodSelect,
  }: {
    open: boolean;
    onFoodSelect: (food: unknown, type: 'food') => void;
  }) =>
    open ? (
      <button
        onClick={() =>
          onFoodSelect({ id: 'oats', name: 'Oats', images: [] }, 'food')
        }
      >
        pick-oats
      </button>
    ) : null,
}));

jest.mock('@/components/FoodUnitSelector', () => ({
  __esModule: true,
  default: ({
    food,
    open,
    onSelect,
    initialQuantity,
  }: {
    food: unknown;
    open: boolean;
    onSelect: (
      food: unknown,
      quantity: number,
      unit: string,
      variant: unknown
    ) => void;
    initialQuantity?: number;
  }) => {
    if (!open) return null;
    // Editing (initialQuantity set) confirms a different quantity/variant
    // than adding, so a mirrored row's change is distinguishable in tests.
    const isEdit = initialQuantity !== undefined;
    return (
      <button
        onClick={() =>
          isEdit
            ? onSelect(food, 3, 'g', {
                id: 'oats-v2',
                calories: 300,
                protein: 30,
                carbs: 45,
                fat: 6,
                serving_size: 1,
                serving_unit: 'g',
              })
            : onSelect(food, 1, 'g', {
                id: 'oats-v1',
                calories: 100,
                protein: 10,
                carbs: 15,
                fat: 2,
                serving_size: 1,
                serving_unit: 'g',
              })
        }
      >
        {isEdit ? 'confirm-oats-edit' : 'confirm-oats'}
      </button>
    );
  },
}));

/** This file's call sites pass no default string, so the test i18n mock
 * falls back to the raw key. */
const addFoodButtonLabel = 'mealPlanTemplateForm.addFoodOrMealButton';

const expandDay = (dayName: string) =>
  fireEvent.click(screen.getByText(dayName));

const ALL_DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

/** Sets the link selection to exactly `dayNames`, regardless of the
 * selector's current state (toggles only what actually needs to change). */
const linkOnly = (...dayNames: string[]) => {
  for (const dayName of ALL_DAY_NAMES) {
    const button = screen.getByRole('button', {
      name: `Include ${dayName}`,
    });
    const isIncluded = button.getAttribute('aria-pressed') === 'true';
    const shouldBeIncluded = dayNames.includes(dayName);
    if (isIncluded !== shouldBeIncluded) fireEvent.click(button);
  }
};

const addOatsOn = (dayName: string) => {
  expandDay(dayName);
  const addButtons = screen.getAllByText(addFoodButtonLabel);
  const addButton = addButtons[addButtons.length - 1];
  if (!addButton) throw new Error('No "add food" button found');
  fireEvent.click(addButton);
  fireEvent.click(screen.getByText('pick-oats'));
  fireEvent.click(screen.getByText('confirm-oats'));
};

describe('MealPlanTemplateForm linked-day editing', () => {
  beforeEach(() => {
    mockToast.mockClear();
  });

  it('mirrors an add onto every linked day and undo removes all of them', () => {
    renderWithClient(
      <MealPlanTemplateForm onSave={jest.fn()} onClose={jest.fn()} />
    );

    linkOnly('Sunday', 'Monday');
    addOatsOn('Sunday');

    // Mirrored onto Monday too, without touching it directly.
    expandDay('Monday');
    expect(screen.getAllByText('Oats')).toHaveLength(2);

    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Added to 2 days' })
    );
    const toastCall = mockToast.mock.calls[mockToast.mock.calls.length - 1][0];
    const undoAction = toastCall.action as ReactElement<{
      onClick: () => void;
    }>;
    act(() => undoAction.props.onClick());

    expect(screen.queryAllByText('Oats')).toHaveLength(0);
  });

  it('mirrors an edit to an existing item onto every linked day', async () => {
    renderWithClient(
      <MealPlanTemplateForm onSave={jest.fn()} onClose={jest.fn()} />
    );

    linkOnly('Sunday', 'Monday');
    addOatsOn('Sunday');
    expandDay('Monday');

    // Edit Sunday's row (the first of the two "Edit quantity" buttons once
    // both days are expanded). handleEditAssignment fetches the food before
    // reopening the selector, so wait for it to appear.
    const editButtons = screen.getAllByRole('button', {
      name: 'Edit quantity',
    });
    const editButton = editButtons[0];
    if (!editButton) throw new Error('No "Edit quantity" button found');
    fireEvent.click(editButton);
    // The mock confirms quantity 3 of a 300-kcal-per-serving variant, so the
    // scaled display is 900 kcal, not the variant's raw calorie field.
    fireEvent.click(await screen.findByText('confirm-oats-edit'));

    // The old value should be gone everywhere (both rows updated, not just
    // the one that was clicked), and the new value should appear somewhere.
    expect(await screen.findAllByText('900 kcal')).not.toHaveLength(0);
    expect(screen.queryByText('100 kcal')).not.toBeInTheDocument();
  });

  it('leaves a day that was not linked untouched', () => {
    renderWithClient(
      <MealPlanTemplateForm onSave={jest.fn()} onClose={jest.fn()} />
    );

    // Monday and Wednesday are linked; Sunday deliberately is not.
    linkOnly('Monday', 'Wednesday');
    addOatsOn('Sunday');

    expandDay('Monday');
    expandDay('Wednesday');
    expect(screen.queryByText('Oats')).not.toBeNull(); // Sunday's own row
    expect(screen.getAllByText('Oats')).toHaveLength(1); // not mirrored

    expect(mockToast).not.toHaveBeenCalled();
  });
});

describe('MealPlanTemplateForm full-day sync', () => {
  beforeEach(() => {
    mockToast.mockClear();
  });

  it('enabling sync immediately replaces the other linked day and locks it', async () => {
    renderWithClient(
      <MealPlanTemplateForm onSave={jest.fn()} onClose={jest.fn()} />
    );

    // Give Sunday and Monday different content first: Sunday keeps the
    // plain 100 kcal add, Monday is independently edited up to 900 kcal.
    // Neither is linked to the other yet, so nothing mirrors between them.
    linkOnly('Sunday');
    addOatsOn('Sunday');
    linkOnly('Monday');
    addOatsOn('Monday');
    // Sunday's row is still expanded from before, so Monday's edit button
    // is the second of the two now on screen.
    const editButtons = screen.getAllByRole('button', {
      name: 'Edit quantity',
    });
    const mondayEditButton = editButtons[1];
    if (!mondayEditButton) throw new Error('No Monday "Edit quantity" button');
    fireEvent.click(mondayEditButton);
    fireEvent.click(await screen.findByText('confirm-oats-edit'));
    expect(await screen.findAllByText('900 kcal')).not.toHaveLength(0);

    // Now link both days and turn sync on.
    linkOnly('Sunday', 'Monday');
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Keep these days in sync' })
    );

    // Monday's 900 kcal content is gone, replaced by a copy of Sunday's
    // 100 kcal entry, even though nothing about Monday was individually
    // edited — this is the "complete replace" behavior, not identity
    // matching (which would have found no reason to touch Monday here).
    expect(screen.queryByText('900 kcal')).not.toBeInTheDocument();

    // Monday is now locked: its trigger says so and it can't be expanded.
    expect(
      screen.getByText('Synced with Sunday', { exact: false })
    ).toBeInTheDocument();
    const mondayTrigger = screen
      .getAllByRole('button', { name: /Monday/ })
      .find((el) => el.textContent?.includes('Synced with'));
    expect(mondayTrigger).toBeDisabled();

    // Sunday is marked as the source.
    expect(screen.getByText('Source')).toBeInTheDocument();
  });

  it('keeps syncing on every further edit to the source day while enabled', async () => {
    renderWithClient(
      <MealPlanTemplateForm onSave={jest.fn()} onClose={jest.fn()} />
    );

    linkOnly('Sunday', 'Monday');
    addOatsOn('Sunday'); // mirrors to Monday too (identity match, sync off)
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Keep these days in sync' })
    );

    // Add a second item on Sunday (the only unlocked day) and confirm it
    // reaches Monday too, without needing any identity match set up. Monday
    // is locked collapsed, so only Sunday's two rows are visible directly;
    // the aggregate summary (computed from state, not the collapsed DOM)
    // confirms Monday's hidden content doubled too.
    const addButton = screen.getByText(addFoodButtonLabel);
    fireEvent.click(addButton);
    fireEvent.click(screen.getByText('pick-oats'));
    fireEvent.click(screen.getByText('confirm-oats'));

    expect(await screen.findAllByText('Oats')).toHaveLength(2);
    expect(await screen.findAllByText('200 kcal')).not.toHaveLength(0);
    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Synced to 1 day' })
    );
  });
});
