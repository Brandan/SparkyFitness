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
  }: {
    food: unknown;
    open: boolean;
    onSelect: (
      food: unknown,
      quantity: number,
      unit: string,
      variant: unknown
    ) => void;
  }) =>
    open ? (
      <button
        onClick={() =>
          onSelect(food, 1, 'g', {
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
        confirm-oats
      </button>
    ) : null,
}));

/** This file's call sites pass no default string, so the test i18n mock
 * falls back to the raw key. */
const addFoodButtonLabel = 'mealPlanTemplateForm.addFoodOrMealButton';

const expandDay = (dayName: string) =>
  fireEvent.click(screen.getByText(dayName));

const linkOnly = (...dayNames: string[]) => {
  fireEvent.click(screen.getByText('Clear')); // unlink everything first
  for (const dayName of dayNames) {
    fireEvent.click(screen.getByRole('button', { name: `Include ${dayName}` }));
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
