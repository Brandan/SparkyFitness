import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import DiaryStickyBar from '@/pages/Diary/DiaryStickyBar';

jest.mock('@/utils/nutritionCalculations', () => ({
  getEnergyUnitString: (unit: string) => unit,
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (
      _key: string,
      defaultValue?: string,
      options?: Record<string, string | number>
    ) =>
      (defaultValue ?? _key).replace(/{{(\w+)}}/g, (_m, name: string) =>
        String(options?.[name] ?? '')
      ),
  }),
}));

jest.mock('@/contexts/PreferencesContext', () => ({
  usePreferences: () => ({
    energyUnit: 'kcal',
    convertEnergy: (value: number) => value,
  }),
}));

jest.mock('@/hooks/Diary/useDailyProgress', () => ({
  useDailySummary: () => ({
    data: {
      calorieBalance: {
        goal: 2550,
        eaten: 2023,
        remaining: 527,
        progress: 79,
      },
    },
  }),
}));

jest.mock('@/hooks/Settings/useNutrientGoalPreferences', () => ({
  useNutrientGoalPreferences: () => ({ data: {} }),
}));

const renderBar = (planned: boolean) =>
  render(
    <DiaryStickyBar
      selectedDate="2026-12-07"
      dayTotals={{ protein: 189, carbs: 42, fat: 120 }}
      goals={{ protein: 205, carbs: 50, fat: 170 }}
      plannedTotals={
        planned
          ? { calories: 485, protein: 9, carbs: 15, fat: 49 }
          : { calories: 0, protein: 0, carbs: 0, fat: 0 }
      }
    />
  );

describe('DiaryStickyBar', () => {
  it('shows eaten / goal with the signed gap on the same line', () => {
    renderBar(false);

    const [calories, protein, carbs, fat] =
      screen.getAllByTestId('sticky-figure');
    expect(calories).toHaveTextContent('Calories kcal');
    expect(calories).toHaveTextContent('2,023 / 2,550');
    expect(calories).toHaveTextContent('−527');
    expect(protein).toHaveTextContent('189 / 205 g −16');
    expect(carbs).toHaveTextContent('42 / 50 g −8');
    expect(fat).toHaveTextContent('120 / 170 g −50');
    expect(screen.queryByText(/planned/)).not.toBeInTheDocument();
  });

  it('adds what the day totals with the plan and how far that lands', () => {
    renderBar(true);

    const [calories, , carbs] = screen.getAllByTestId('sticky-figure');
    expect(calories).toHaveTextContent('2,508 planned (−42)');
    // 42 eaten + 15 planned is 7 over the 50 g goal.
    expect(carbs).toHaveTextContent('57 planned (+7)');
  });
});
