import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import Toast from 'react-native-toast-message';
import {
  emptyPlannedNutrition,
  plannedRowKey,
  type PlannedMealItem,
} from '@workspace/shared';
import {
  PlannedAddAllButton,
  PlannedMealRow,
} from '../../src/components/PlannedMealRows';
import { usePlannedActions } from '../../src/hooks/usePlannedActions';

// The rows as a meal card lays them out, with Add all under them.
const PlannedMealRows = ({
  items,
  date,
}: {
  items: PlannedMealItem[];
  date: string;
}) => {
  const actions = usePlannedActions({ date, entries: [], plannedItems: items });
  return actions.plannedItems.length === 0 ? null : (
    <>
      {actions.plannedItems.map((planned) => (
        <PlannedMealRow
          key={planned.item_key}
          item={planned}
          date={date}
          actions={actions}
          state={actions.states.get(plannedRowKey(planned))}
        />
      ))}
      <PlannedAddAllButton actions={actions} />
    </>
  );
};

jest.mock('../../src/hooks/useMealTypes', () => ({
  useMealTypes: () => ({
    mealTypes: [
      {
        id: '22222222-2222-4222-8222-222222222222',
        name: 'breakfast',
        user_id: null,
      },
      {
        id: '77777777-7777-4777-8777-777777777777',
        name: 'lunch',
        user_id: null,
      },
    ],
  }),
}));

jest.mock('../../src/hooks/useFoodVariants', () => ({
  useFoodVariants: () => ({ variants: [] }),
}));

jest.mock('../../src/hooks/usePreferences', () => ({
  usePreferences: () => ({ preferences: { time_format: 'HH:mm' } }),
}));

jest.mock('../../src/components/CalendarSheet', () => {
  const ReactActual = require('react');
  return { __esModule: true, default: ReactActual.forwardRef(() => null) };
});

jest.mock('../../src/components/TimeSheet', () => {
  const ReactActual = require('react');
  return { __esModule: true, default: ReactActual.forwardRef(() => null) };
});

jest.mock('react-native-toast-message', () => ({
  __esModule: true,
  default: { show: jest.fn(), hide: jest.fn() },
}));

jest.mock('../../src/components/FoodImageSourceProvider', () => ({
  useFoodImageSourceContext: () => (path: string) => ({
    uri: `https://sparky.test${path}`,
    headers: {},
  }),
}));

const mockAdd = jest.fn();
const mockSkip = jest.fn();
const mockRestore = jest.fn();
const mockEdit = jest.fn();
jest.mock('../../src/hooks/usePlannedMeals', () => ({
  usePlannedMealMutations: () => ({
    addPlannedMealAsync: mockAdd,
    skipPlannedMealAsync: mockSkip,
    restorePlannedMealAsync: mockRestore,
    editPlannedItemAsync: mockEdit,
    isPending: false,
  }),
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

describe('PlannedMealRows', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders nothing when nothing is planned', () => {
    const { toJSON } = render(<PlannedMealRows items={[]} date="2026-10-24" />);
    expect(toJSON()).toBeNull();
  });

  it('shows the planned meal with the foods inside it', () => {
    const { getByText } = render(
      <PlannedMealRows items={[item]} date="2026-10-24" />
    );

    expect(getByText('Planned')).toBeTruthy();
    expect(getByText('Eggs and sausage')).toBeTruthy();
    expect(getByText('Eggs 2 large · Sausage 2 link')).toBeTruthy();
    expect(getByText('Add to diary')).toBeTruthy();
  });

  it('shows the calories Add to diary will write', () => {
    const { getByText } = render(
      <PlannedMealRows items={[item]} date="2026-10-24" />
    );

    expect(getByText(/1 serving/)).toBeTruthy();
    expect(getByText('420 kcal')).toBeTruthy();
  });

  it('shows protein, carbs, and fat', () => {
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
        ...emptyPlannedNutrition(),
        calories: 99,
        protein: 2,
        carbs: 2,
        fat: 9.9,
      },
    };
    const { getByText } = render(
      <PlannedMealRows
        items={[
          { ...item, name: 'MCT oil', calories: 86, foods: [], nutrition },
          second,
        ]}
        date="2026-10-24"
      />
    );

    expect(getByText('P: 1.1g')).toBeTruthy();
    expect(getByText('C: 4.3g')).toBeTruthy();
    expect(getByText('F: 7.5g')).toBeTruthy();
    expect(getByText('P: 2.0g')).toBeTruthy();
    expect(getByText('F: 9.9g')).toBeTruthy();
  });

  it('leaves calories out when they are not known', () => {
    const { queryByText } = render(
      <PlannedMealRows
        items={[{ ...item, calories: null }]}
        date="2026-10-24"
      />
    );

    expect(queryByText(/Cal$/)).toBeNull();
  });

  it('adds the item and offers undo with the created ids', async () => {
    mockAdd.mockResolvedValue({
      food_entry_ids: ['e1', 'e2'],
      food_entry_meal_ids: ['m1'],
    });
    mockRestore.mockResolvedValue(undefined);
    const { getByText } = render(
      <PlannedMealRows items={[item]} date="2026-10-24" />
    );

    fireEvent.press(getByText('Add to diary'));

    await waitFor(() =>
      expect(mockAdd).toHaveBeenCalledWith({
        ...target,
        entry_time: TIME_OF_DAY,
      })
    );
    await waitFor(() => expect(Toast.show).toHaveBeenCalled());
    const toast = (Toast.show as jest.Mock).mock.calls[0][0];
    expect(toast.text1).toBe('Added Eggs and sausage to Breakfast');

    toast.props.action.onPress();
    await waitFor(() =>
      expect(mockRestore).toHaveBeenCalledWith({
        ...target,
        food_entry_ids: ['e1', 'e2'],
        food_entry_meal_ids: ['m1'],
      })
    );
  });

  it('skips the item for this day without adding anything', async () => {
    mockSkip.mockResolvedValue(undefined);
    const { getByText } = render(
      <PlannedMealRows items={[item]} date="2026-10-24" />
    );

    fireEvent.press(getByText('Skip'));

    await waitFor(() => expect(mockSkip).toHaveBeenCalledWith(target));
    expect(mockAdd).not.toHaveBeenCalled();
  });

  it('says so when adding fails, and does not offer undo', async () => {
    mockAdd.mockRejectedValue(new Error('offline'));
    const { getByText } = render(
      <PlannedMealRows items={[item]} date="2026-10-24" />
    );

    fireEvent.press(getByText('Add to diary'));

    await waitFor(() => expect(Toast.show).toHaveBeenCalled());
    const toast = (Toast.show as jest.Mock).mock.calls[0][0];
    expect(toast.type).toBe('error');
    expect(toast.props).toBeUndefined();
  });

  it('shows the picture of a planned item that has one', () => {
    const { getByTestId } = render(
      <PlannedMealRows
        items={[{ ...item, images: ['/uploads/foods/eggs.jpg'] }]}
        date="2026-10-24"
      />
    );

    expect(getByTestId('food-thumbnail')).toBeTruthy();
  });

  it('shows no picture slot when the item has none', () => {
    const { queryByTestId } = render(
      <PlannedMealRows items={[item]} date="2026-10-24" />
    );

    expect(queryByTestId('food-thumbnail')).toBeNull();
  });

  it('adds every planned item with one tap and offers a single undo', async () => {
    mockAdd
      .mockResolvedValueOnce({
        food_entry_ids: ['e1'],
        food_entry_meal_ids: ['m1'],
      })
      .mockResolvedValueOnce({
        food_entry_ids: ['e2'],
        food_entry_meal_ids: [],
      });
    mockRestore.mockResolvedValue(undefined);
    const second = { ...item, item_key: 'meal:type:other:', name: 'Toast' };
    const { getByText } = render(
      <PlannedMealRows items={[item, second]} date="2026-10-24" />
    );

    fireEvent.press(getByText('Add all 2 to diary'));

    await waitFor(() => expect(mockAdd).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(Toast.show).toHaveBeenCalled());
    const toast = (Toast.show as jest.Mock).mock.calls[0][0];
    expect(toast.text1).toBe('Added 2 items to your diary');

    toast.props.action.onPress();
    await waitFor(() => expect(mockRestore).toHaveBeenCalledTimes(2));
    expect(mockRestore).toHaveBeenNthCalledWith(1, {
      ...target,
      food_entry_ids: ['e1'],
      food_entry_meal_ids: ['m1'],
    });
  });

  it('says which item failed when Add all stops part way', async () => {
    mockAdd
      .mockResolvedValueOnce({
        food_entry_ids: ['e1'],
        food_entry_meal_ids: [],
      })
      .mockRejectedValueOnce(new Error('offline'));
    const second = { ...item, item_key: 'meal:type:other:', name: 'Toast' };
    const { getByText } = render(
      <PlannedMealRows items={[item, second]} date="2026-10-24" />
    );

    fireEvent.press(getByText('Add all 2 to diary'));

    await waitFor(() => expect(Toast.show).toHaveBeenCalled());
    const toasts = (Toast.show as jest.Mock).mock.calls;
    expect(toasts).toHaveLength(1);
    expect(toasts[0][0].text1).toBe('Added 1 of 2 to your diary');
    expect(toasts[0][0].text2).toBe("Couldn't add Toast. Try again.");
  });

  it('keeps an added item in place, without its buttons, until its entry arrives', async () => {
    mockAdd.mockResolvedValue({
      food_entry_ids: ['e1'],
      food_entry_meal_ids: [],
    });
    const { getByText, queryByText, rerender } = render(
      <PlannedMealRows items={[item]} date="2026-10-24" />
    );

    fireEvent.press(getByText('Add to diary'));
    await waitFor(() => expect(Toast.show).toHaveBeenCalled());

    // The planned list has already dropped it; the row is still there.
    rerender(<PlannedMealRows items={[]} date="2026-10-24" />);
    expect(getByText('Eggs and sausage')).toBeTruthy();
    expect(queryByText('Add to diary')).toBeNull();
    expect(queryByText('Skip')).toBeNull();
  });

  it('keeps a skipped item on screen, with its buttons off, until the skip is confirmed', async () => {
    let confirm: () => void = () => undefined;
    mockSkip.mockReturnValue(
      new Promise<void>((resolve) => (confirm = resolve))
    );
    const { getByText } = render(
      <PlannedMealRows items={[item]} date="2026-10-24" />
    );

    fireEvent.press(getByText('Skip'));
    expect(getByText('Eggs and sausage')).toBeTruthy();
    fireEvent.press(getByText('Add to diary'));
    expect(mockAdd).not.toHaveBeenCalled();

    confirm();
    await waitFor(() => expect(Toast.show).toHaveBeenCalled());
  });

  it('gives a failed add its buttons back', async () => {
    mockAdd.mockRejectedValue(new Error('offline'));
    const { getByText } = render(
      <PlannedMealRows items={[item]} date="2026-10-24" />
    );

    fireEvent.press(getByText('Add to diary'));
    await waitFor(() => expect(Toast.show).toHaveBeenCalled());

    fireEvent.press(getByText('Add to diary'));
    await waitFor(() => expect(mockAdd).toHaveBeenCalledTimes(2));
  });

  it('does not offer Add all for a single item', () => {
    const { queryByText } = render(
      <PlannedMealRows items={[item]} date="2026-10-24" />
    );

    expect(queryByText(/Add all/)).toBeNull();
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
      unit: 'slice',
      foods: [],
    };

    it('is labelled one-off and can be changed', () => {
      const { getByText, getByLabelText } = render(
        <PlannedMealRows items={[oneOff]} date="2026-10-24" />
      );
      expect(getByText('Planned · One-off')).toBeTruthy();
      expect(getByLabelText('Edit Birthday cake')).toBeTruthy();
    });

    it('shows the planned time beside the label', () => {
      const { getByText } = render(
        <PlannedMealRows
          items={[{ ...oneOff, entry_time: '07:30' }]}
          date="2026-10-24"
        />
      );
      expect(getByText('Planned · One-off · 07:30')).toBeTruthy();
    });

    it('offers no one-off label for a plan item, but can edit it', () => {
      const { queryByText, getByLabelText } = render(
        <PlannedMealRows items={[item]} date="2026-10-24" />
      );
      expect(queryByText(/One-off/)).toBeNull();
      expect(getByLabelText('Edit Eggs and sausage')).toBeTruthy();
    });

    it('moves an item to another meal', async () => {
      mockEdit.mockResolvedValue({ ...oneOff });
      const { getByLabelText, getByText } = render(
        <PlannedMealRows items={[oneOff]} date="2026-10-24" />
      );
      fireEvent.press(getByLabelText('Edit Birthday cake'));
      fireEvent.press(getByText('Lunch'));
      fireEvent.press(getByText('Save'));
      await waitFor(() =>
        expect(mockEdit).toHaveBeenCalledWith({
          item: oneOff,
          changes: { meal_type_id: '77777777-7777-4777-8777-777777777777' },
        })
      );
    });

    it('adds it with a null template id', async () => {
      mockAdd.mockResolvedValue({
        food_entry_ids: ['e1'],
        food_entry_meal_ids: [],
      });
      const { getByText } = render(
        <PlannedMealRows items={[oneOff]} date="2026-10-24" />
      );
      fireEvent.press(getByText('Add to diary'));
      await waitFor(() =>
        expect(mockAdd).toHaveBeenCalledWith({
          template_id: null,
          date: '2026-10-24',
          item_key: oneOff.item_key,
          entry_time: TIME_OF_DAY,
        })
      );
    });

    it('saves a new amount', async () => {
      mockEdit.mockResolvedValue({ ...oneOff, quantity: 2 });
      const { getByLabelText, getByText } = render(
        <PlannedMealRows items={[oneOff]} date="2026-10-24" />
      );
      fireEvent.press(getByLabelText('Edit Birthday cake'));
      fireEvent.changeText(getByLabelText('Amount of Birthday cake'), '2');
      fireEvent.press(getByText('Save'));
      await waitFor(() =>
        expect(mockEdit).toHaveBeenCalledWith({
          item: oneOff,
          changes: { quantity: 2 },
        })
      );
    });

    it('shows what a new amount adds or takes away while it is typed', () => {
      const withNutrition: PlannedMealItem = {
        ...oneOff,
        quantity: 1,
        calories: 300,
        nutrition: {
          ...emptyPlannedNutrition(),
          calories: 300,
          protein: 4,
          carbs: 40,
          fat: 14,
        },
      };
      const { getByLabelText, getByTestId } = render(
        <PlannedMealRows items={[withNutrition]} date="2026-10-24" />
      );
      fireEvent.press(getByLabelText('Edit Birthday cake'));
      fireEvent.changeText(getByLabelText('Amount of Birthday cake'), '1.5');
      const preview = getByTestId('planned-edit-preview');
      expect(preview).toHaveTextContent(/450 kcal \(\+150\)/);
      expect(preview).toHaveTextContent(/P: 6\.0g \(\+2\.0\)/);
      expect(preview).toHaveTextContent(/C: 60\.0g \(\+20\.0\)/);
      expect(preview).toHaveTextContent(/F: 21\.0g \(\+7\.0\)/);

      fireEvent.changeText(getByLabelText('Amount of Birthday cake'), '0.5');
      expect(getByTestId('planned-edit-preview')).toHaveTextContent(
        /F: 7\.0g \(−7\.0\)/
      );
    });

    it('will not save an amount of zero', () => {
      const { getByLabelText, getByText } = render(
        <PlannedMealRows items={[oneOff]} date="2026-10-24" />
      );
      fireEvent.press(getByLabelText('Edit Birthday cake'));
      fireEvent.changeText(getByLabelText('Amount of Birthday cake'), '0');
      fireEvent.press(getByText('Save'));
      expect(mockEdit).not.toHaveBeenCalled();
      expect(getByText('Enter an amount above 0.')).toBeTruthy();
    });
  });
});
