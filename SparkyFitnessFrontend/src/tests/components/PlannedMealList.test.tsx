import { useState } from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { emptyPlannedNutrition, type PlannedMealItem } from '@workspace/shared';
import {
  PlannedAddAllButton,
  PlannedMealRow,
  PlannedSubtotal,
} from '../../pages/Diary/PlannedMealList';
import PlannedItemEditDialog from '../../pages/Diary/PlannedItemEditDialog';
import { usePlannedActions } from '../../hooks/Diary/usePlannedActions';
import { renderWithClient } from '../test-utils';
import { plannedRowKey as plannedRowKeyOf } from '@workspace/shared';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (
      key: string,
      defaultValueOrOpts?: string | Record<string, unknown>,
      opts?: Record<string, unknown>
    ) => {
      const template =
        typeof defaultValueOrOpts === 'string' ? defaultValueOrOpts : key;
      const values =
        typeof defaultValueOrOpts === 'object' ? defaultValueOrOpts : opts;
      return template.replace(/{{(\w+)}}/g, (_match, name: string) =>
        String(values?.[name] ?? '')
      );
    },
  }),
}));

jest.mock('@/contexts/PreferencesContext', () => ({
  usePreferences: () => ({ timezone: 'America/Denver', timeFormat: 'HH:mm' }),
}));

const mockToast = jest.fn();
jest.mock('@/hooks/use-toast', () => ({
  toast: (...args: unknown[]) => mockToast(...args),
}));

const mockAdd = jest.fn();
const mockSkip = jest.fn();
const mockRestore = jest.fn();
const mockUpdate = jest.fn();
const mockEditPlanItem = jest.fn();
jest.mock('@/api/Foods/plannedMeals', () => ({
  updatePlannedFood: (...args: unknown[]) => mockUpdate(...args),
  editPlanItem: (...args: unknown[]) => mockEditPlanItem(...args),
  getPlannedMeals: jest.fn(),
  addPlannedMeal: (...args: unknown[]) => mockAdd(...args),
  skipPlannedMeal: (...args: unknown[]) => mockSkip(...args),
  restorePlannedMeal: (...args: unknown[]) => mockRestore(...args),
}));

const item: PlannedMealItem = {
  template_id: '11111111-1111-4111-8111-111111111111',
  template_name: 'Daily breakfast',
  item_key: 'meal:type:meal:',
  item_type: 'meal',
  meal_type_id: '22222222-2222-4222-8222-222222222222',
  meal_type_name: 'Breakfast',
  meal_id: '33333333-3333-4333-8333-333333333333',
  food_id: null,
  variant_id: null,
  name: 'Eggs and sausage',
  brand: null,
  quantity: 1,
  unit: 'serving',
  foods: [
    { name: 'Eggs', quantity: 2, unit: 'large' },
    { name: 'Sausage', quantity: 2, unit: 'link' },
  ],
  calories: 420,
  images: [],
};

// Adding stamps the time of day it happens.
const TIME_OF_DAY = expect.stringMatching(/^\d{2}:\d{2}$/);

const target = {
  template_id: item.template_id,
  date: '2026-10-24',
  item_key: item.item_key,
};

jest.mock('@/hooks/Diary/useMealTypes', () => ({
  useMealTypes: () => ({
    data: [
      { id: '22222222-2222-4222-8222-222222222222', name: 'Breakfast' },
      { id: '77777777-7777-4777-8777-777777777777', name: 'Lunch' },
    ],
  }),
}));

jest.mock('@/hooks/Foods/useFoodVariants', () => ({
  useFoodVariants: () => ({ data: [] }),
}));

const convert = (value: number) => value;

// The rows as MealCard lays them out, plus the edit dialog it owns.
const Harness = ({
  items,
  onOpenImages,
}: {
  items: PlannedMealItem[];
  onOpenImages?: jest.Mock;
}) => {
  const [editing, setEditing] = useState<PlannedMealItem | null>(null);
  const actions = usePlannedActions({
    selectedDate: '2026-10-24',
    mealName: 'Breakfast',
    entries: [],
    plannedItems: items,
  });
  return (
    <>
      {actions.plannedItems.map((planned) => (
        <PlannedMealRow
          key={planned.item_key}
          item={planned}
          actions={actions}
          state={actions.states.get(plannedRowKeyOf(planned))}
          energyUnit="kcal"
          convertEnergy={convert}
          onOpenImages={onOpenImages}
          onEdit={setEditing}
        />
      ))}
      <PlannedSubtotal
        items={items}
        energyUnit="kcal"
        convertEnergy={convert}
      />
      <PlannedItemEditDialog
        item={editing}
        date="2026-10-24"
        onClose={() => setEditing(null)}
      />
    </>
  );
};

const renderList = (
  items: PlannedMealItem[] = [item],
  onOpenImages?: jest.Mock
) => renderWithClient(<Harness items={items} onOpenImages={onOpenImages} />);

// Add all sits in the meal header, next to Add Food, not in the list.
const AddAllHarness = ({ items }: { items: PlannedMealItem[] }) => {
  const actions = usePlannedActions({
    selectedDate: '2026-10-24',
    mealName: 'Breakfast',
    entries: [],
    plannedItems: items,
  });
  return <PlannedAddAllButton actions={actions} />;
};
const renderAddAll = (items: PlannedMealItem[] = [item]) =>
  renderWithClient(<AddAllHarness items={items} />);

describe('PlannedMealList', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows the planned meal and the foods inside it', () => {
    renderList();

    expect(screen.getByText('Planned')).toBeInTheDocument();
    expect(screen.getByText('Eggs and sausage')).toBeInTheDocument();
    expect(
      screen.getByText('Eggs 2 large · Sausage 2 link')
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Add to diary' })
    ).toBeInTheDocument();
  });

  it('shows the calories Add to diary will write', () => {
    renderList();

    expect(screen.getByText('1 serving')).toBeInTheDocument();
    expect(screen.getByText('420 kcal')).toBeInTheDocument();
  });

  it('shows protein, carbs, and fat, and subtotals them', () => {
    const nutrition = {
      ...emptyPlannedNutrition(),
      calories: 86,
      protein: 1.1,
      carbs: 4.3,
      fat: 7.5,
    };
    const second: PlannedMealItem = {
      ...item,
      item_key: 'food:type:cream:v:1',
      name: 'Heavy Whipping Cream',
      calories: 99,
      foods: [],
      nutrition: {
        ...nutrition,
        calories: 99,
        protein: 2,
        carbs: 2,
        fat: 9.9,
      },
    };
    renderList([
      { ...item, name: 'MCT oil', calories: 86, foods: [], nutrition },
      second,
    ]);

    // Each row carries the same nutrient cells as a diary entry.
    expect(screen.getByText('1.1 g')).toBeInTheDocument();
    expect(screen.getByText('4.3 g')).toBeInTheDocument();
    expect(screen.getByText('7.5 g')).toBeInTheDocument();
    expect(screen.getAllByText('Protein')).toHaveLength(2);
    expect(screen.getByText('Planned:')).toBeInTheDocument();
    expect(screen.getByText(/185 kcal/)).toBeInTheDocument();
    expect(screen.getByText('P: 3.1g')).toBeInTheDocument();
    expect(screen.getByText('C: 6.3g')).toBeInTheDocument();
    expect(screen.getByText('F: 17.4g')).toBeInTheDocument();
  });

  it('leaves calories out when they are not known', () => {
    renderList([{ ...item, calories: null }]);

    expect(screen.getByText('1 serving')).toBeInTheDocument();
  });

  it('adds the item to the diary and offers undo with the created ids', async () => {
    mockAdd.mockResolvedValue({
      food_entry_ids: ['e1', 'e2'],
      food_entry_meal_ids: ['m1'],
    });
    renderList();

    fireEvent.click(screen.getByRole('button', { name: 'Add to diary' }));

    await waitFor(() =>
      expect(mockAdd).toHaveBeenCalledWith({
        ...target,
        entry_time: TIME_OF_DAY,
      })
    );
    await waitFor(() => expect(mockToast).toHaveBeenCalled());
    expect(mockToast.mock.calls[0][0].title).toBe(
      'Added Eggs and sausage to Breakfast'
    );
    expect(mockToast.mock.calls[0][0].action).toBeTruthy();
  });

  it('skips the item for this day without adding anything', async () => {
    mockSkip.mockResolvedValue(undefined);
    renderList();

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Skip Eggs and sausage for this day',
      })
    );

    await waitFor(() => expect(mockSkip).toHaveBeenCalledWith(target));
    expect(mockAdd).not.toHaveBeenCalled();
  });

  it('shows the picture of a planned item that has one, and opens it', () => {
    const onOpenImages = jest.fn();
    renderList(
      [{ ...item, images: ['/uploads/foods/eggs.jpg'] }],
      onOpenImages
    );

    expect(screen.getByAltText('Eggs and sausage')).toHaveAttribute(
      'src',
      '/uploads/foods/eggs.jpg'
    );
    fireEvent.click(screen.getByRole('button', { name: 'View images' }));
    expect(onOpenImages).toHaveBeenCalledWith(
      ['/uploads/foods/eggs.jpg'],
      0,
      'Eggs and sausage'
    );
  });

  it('shows no picture slot when the item has none', () => {
    renderList();

    expect(screen.queryByRole('button', { name: 'View images' })).toBeNull();
  });

  it('offers Add all only when more than one item is planned, and adds each', async () => {
    mockAdd.mockResolvedValue({
      food_entry_ids: ['e1'],
      food_entry_meal_ids: [],
    });
    const second = { ...item, item_key: 'meal:type:other:', name: 'Toast' };
    renderAddAll([item, second]);

    fireEvent.click(screen.getByRole('button', { name: 'Add all 2 to diary' }));

    await waitFor(() => expect(mockAdd).toHaveBeenCalledTimes(2));
    expect(mockAdd).toHaveBeenNthCalledWith(1, {
      ...target,
      entry_time: TIME_OF_DAY,
    });
    expect(mockAdd).toHaveBeenNthCalledWith(2, {
      ...target,
      item_key: 'meal:type:other:',
      entry_time: TIME_OF_DAY,
    });
    await waitFor(() => expect(mockToast).toHaveBeenCalled());
    expect(mockToast.mock.calls[0][0].title).toBe('Added 2 items to Breakfast');
  });

  it('says which item failed when Add all stops part way', async () => {
    mockAdd
      .mockResolvedValueOnce({
        food_entry_ids: ['e1'],
        food_entry_meal_ids: [],
      })
      .mockRejectedValueOnce(new Error('boom'));
    const second = { ...item, item_key: 'meal:type:other:', name: 'Toast' };
    renderAddAll([item, second]);

    fireEvent.click(screen.getByRole('button', { name: 'Add all 2 to diary' }));

    // The mutation's own error toast comes first; ours is the one that stays.
    await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(2));
    const shown = mockToast.mock.calls[1][0];
    expect(shown.title).toBe('Added 1 of 2 to Breakfast');
    expect(shown.description).toBe("Couldn't add Toast. Try again.");
  });

  it('does not offer Add all for a single item', () => {
    renderAddAll();

    expect(screen.queryByRole('button', { name: /Add all/ })).toBeNull();
  });

  describe('a one-off planned food', () => {
    const oneOff: PlannedMealItem = {
      ...item,
      template_id: null,
      template_name: '',
      item_key: '44444444-4444-4444-8444-444444444444',
      item_type: 'food',
      meal_id: null,
      food_id: '55555555-5555-4555-8555-555555555555',
      variant_id: '66666666-6666-4666-8666-666666666666',
      name: 'Birthday cake',
      quantity: 1,
      unit: 'slice',
      foods: [],
    };

    it('is labelled one-off and can be edited', () => {
      renderList([oneOff]);
      expect(screen.getByText('Planned · one-off')).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: 'Edit Birthday cake' })
      ).toBeInTheDocument();
    });

    it('shows the planned time', () => {
      renderList([{ ...oneOff, entry_time: '07:30' }]);
      expect(
        screen.getByRole('button', { name: '07:30, Edit Birthday cake' })
      ).toBeInTheDocument();
    });

    it('adds with a null template id', async () => {
      mockAdd.mockResolvedValue({
        food_entry_ids: ['e1'],
        food_entry_meal_ids: [],
      });
      renderList([oneOff]);
      fireEvent.click(screen.getByRole('button', { name: 'Add to diary' }));
      await waitFor(() =>
        expect(mockAdd).toHaveBeenCalledWith({
          template_id: null,
          date: '2026-10-24',
          item_key: oneOff.item_key,
          entry_time: TIME_OF_DAY,
        })
      );
    });

    it('saves only what changed', async () => {
      mockUpdate.mockResolvedValue({ ...oneOff, quantity: 2 });
      renderList([oneOff]);
      fireEvent.click(
        screen.getByRole('button', { name: 'Edit Birthday cake' })
      );
      const input = await screen.findByLabelText('Amount');
      fireEvent.change(input, { target: { value: '2' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() =>
        expect(mockUpdate).toHaveBeenCalledWith(oneOff.item_key, {
          quantity: 2,
        })
      );
    });

    it('will not save an amount of zero', async () => {
      renderList([oneOff]);
      fireEvent.click(
        screen.getByRole('button', { name: 'Edit Birthday cake' })
      );
      const input = await screen.findByLabelText('Amount');
      fireEvent.change(input, { target: { value: '0' } });
      expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
      expect(screen.getByText('Enter an amount above 0.')).toBeInTheDocument();
    });
  });

  it('edits a plan item for this day only, through a one-off copy', async () => {
    mockEditPlanItem.mockResolvedValue({ ...item, template_id: null });
    renderList([item]);
    fireEvent.click(
      screen.getByRole('button', { name: 'Edit Eggs and sausage' })
    );
    expect(
      await screen.findByText(
        'Changes apply to this day only. Your meal plan stays the same.'
      )
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Amount'), {
      target: { value: '3' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(mockEditPlanItem).toHaveBeenCalledWith({
        ...target,
        changes: { quantity: 3 },
      })
    );
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('keeps an added row in place, faded, with its buttons out of reach', async () => {
    mockAdd.mockResolvedValue({
      food_entry_ids: ['e1'],
      food_entry_meal_ids: ['m1'],
    });
    renderList();

    fireEvent.click(screen.getByRole('button', { name: 'Add to diary' }));

    // The server has not sent the entry yet, so the row stays where it was.
    await waitFor(() => expect(mockToast).toHaveBeenCalled());
    expect(screen.getByText('Eggs and sausage')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add to diary' })).toBeDisabled();
  });

  it('keeps a skipped row on screen, dimmed, while the server confirms', async () => {
    let confirm: () => void = () => undefined;
    mockSkip.mockReturnValue(
      new Promise<void>((resolve) => {
        confirm = resolve;
      })
    );
    renderList();

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Skip Eggs and sausage for this day',
      })
    );

    expect(screen.getByText('Eggs and sausage')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Skip Eggs and sausage for this day' })
    ).toBeDisabled();
    confirm();
    await waitFor(() => expect(mockToast).toHaveBeenCalled());
  });

  it('puts the row back when an add fails', async () => {
    mockAdd.mockRejectedValue(new Error('boom'));
    renderList();

    fireEvent.click(screen.getByRole('button', { name: 'Add to diary' }));

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Add to diary' })
      ).not.toBeDisabled()
    );
  });
});
