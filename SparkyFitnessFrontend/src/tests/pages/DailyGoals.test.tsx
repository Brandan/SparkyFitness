import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { DailyGoals } from '@/pages/Goals/DailyGoals';
import { DEFAULT_GOALS } from '@/constants/goals';

jest.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'user-1' } }),
}));

jest.mock('@/contexts/PreferencesContext', () => ({
  usePreferences: () => ({
    energyUnit: 'kcal',
    weightUnit: 'kg',
    convertWeight: (val: number) => val,
    convertEnergy: (val: number) => val,
    getEnergyUnitString: () => 'kcal',
  }),
}));

jest.mock('@/hooks/Foods/useCustomNutrients', () => ({
  useCustomNutrients: () => ({ data: [] }),
}));

jest.mock('@/hooks/Diary/useMealTypes', () => ({
  useMealTypes: () => ({ data: [] }),
}));

jest.mock('@/hooks/Goals/useGoals', () => ({
  useSaveGoalsMutation: () => ({
    mutateAsync: jest.fn(),
    isPending: false,
  }),
}));

jest.mock('@/hooks/Diary/useDailyProgress', () => ({
  useDailySummary: () => ({ data: undefined }),
  useMostRecentWeightQuery: () => ({ data: undefined }),
}));

jest.mock('@/hooks/Goals/useNutrientAutoCalculate', () => ({
  useNutrientAutoCalculate: () => ({
    algorithms: {},
    autoCalculateUserData: null,
    goalTypePreferences: {},
    eligibleIds: [],
    selected: new Set(),
    toggleSelected: jest.fn(),
    selectAll: jest.fn(),
    selectNone: jest.fn(),
    applySelected: jest.fn(),
  }),
}));

describe('DailyGoals - Water Goal Exclusivity (Gate 3)', () => {
  it('does not render a generic nutrient input for water_ml even if present in visibleNutrients', () => {
    const goals = { ...DEFAULT_GOALS };
    const setGoals = jest.fn();

    render(
      <DailyGoals
        goals={goals}
        setGoals={setGoals}
        visibleNutrients={['water_ml', 'sodium', 'caffeine_mg', 'alcohol_g']}
        today="2026-09-05"
      />
    );

    // Standard nutrients in visible list should render
    expect(screen.getByText(/Sodium/i)).toBeInTheDocument();
    expect(screen.getByText(/Caffeine/i)).toBeInTheDocument();
    expect(screen.getByText(/Alcohol/i)).toBeInTheDocument();

    // water_ml generic nutrient input must NOT render (Gate 3)
    // Note: Water and Exercise section has Water Goal (ml), but generic grid does not render water_ml
    const nutrientInputContainers = document.querySelectorAll('.grid > div');
    const renderedIds = Array.from(nutrientInputContainers).map(
      (el) => el.textContent
    );
    expect(
      renderedIds.some(
        (text) => text?.includes('Water') && !text.includes('Water Goal')
      )
    ).toBe(false);
  });
});

describe('DailyGoals - calories against macros', () => {
  // 150 g protein, 200 g carbs, 70 g fat = 600 + 800 + 630 = 2030 kcal
  const macros = {
    protein: 150,
    carbs: 200,
    fat: 70,
    protein_percentage: null,
    carbs_percentage: null,
    fat_percentage: null,
  };

  it('marks calories that do not match the macros and offers their total', () => {
    const goals = { ...DEFAULT_GOALS, ...macros, calories: 2400 };
    const setGoals = jest.fn();
    render(
      <DailyGoals
        goals={goals}
        setGoals={setGoals}
        visibleNutrients={[]}
        today="2026-09-05"
      />
    );

    expect(document.getElementById('calories')).toHaveAttribute(
      'aria-invalid',
      'true'
    );
    expect(screen.getByTestId('macro-calorie-hint')).toHaveTextContent(
      "Doesn't match your macros, which add up to 2030 kcal"
    );

    fireEvent.click(screen.getByRole('button', { name: 'Set to 2030 kcal' }));
    const update = setGoals.mock.calls.at(-1)?.[0];
    expect(update(goals).calories).toBe(2030);
  });

  it('says the calories match when they agree with the macros', () => {
    const goals = { ...DEFAULT_GOALS, ...macros, calories: 2035 };
    render(
      <DailyGoals
        goals={goals}
        setGoals={jest.fn()}
        visibleNutrients={[]}
        today="2026-09-05"
      />
    );

    expect(document.getElementById('calories')).not.toHaveAttribute(
      'aria-invalid'
    );
    expect(screen.getByTestId('macro-calorie-hint')).toHaveTextContent(
      'Matches your macros (2030 kcal)'
    );
    expect(
      screen.queryByRole('button', { name: /Set to/ })
    ).not.toBeInTheDocument();
  });
});
