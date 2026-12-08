import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import NutritionSummaryCard from '@/pages/Diary/NutritionSummaryCard';
import { DEFAULT_GOALS } from '@/constants/goals';
import {
  scalePlannedNutrition,
  type PlannedNutrition,
} from '@workspace/shared';

let mockShowNetCarbs = false;
let mockVisibleNutrients = ['carbs'];

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, defaultValue?: string) => defaultValue ?? _key,
  }),
}));

jest.mock('@/contexts/PreferencesContext', () => ({
  usePreferences: () => ({
    loggingLevel: 'ERROR',
    nutrientDisplayPreferences: [
      {
        view_group: 'summary',
        platform: 'desktop',
        visible_nutrients: mockVisibleNutrients,
      },
    ],
    showNetCarbs: mockShowNetCarbs,
  }),
}));

jest.mock('@/hooks/use-mobile', () => ({
  useIsMobile: () => false,
}));

jest.mock('@/pages/Diary/MiniNutritionTrends', () => () => (
  <div data-testid="mini-nutrition-trends" />
));

jest.mock('@/pages/Goals/EditGoalsForToday', () => () => (
  <button type="button">Edit Goals</button>
));

jest.mock('@/pages/Diary/CopyFoodEntryDialog', () => () => null);

jest.mock('@/hooks/Diary/useFoodEntries', () => ({
  useCopyAllFoodEntriesMutation: () => ({ mutate: jest.fn() }),
  useCopyAllFoodEntriesFromYesterdayMutation: () => ({ mutate: jest.fn() }),
}));

jest.mock('@/hooks/Settings/useNutrientGoalPreferences', () => ({
  useNutrientGoalPreferences: () => ({ data: {} }),
}));

const renderSummary = (plannedTotals?: PlannedNutrition) =>
  render(
    <NutritionSummaryCard
      selectedDate="2026-05-15"
      dayTotals={{
        calories: 0,
        protein: 0,
        carbs: 30,
        fat: 0,
        dietary_fiber: 8,
      }}
      goals={{ ...DEFAULT_GOALS, carbs: 50 }}
      energyUnit="kcal"
      convertEnergy={(value) => value}
      plannedTotals={plannedTotals}
    />
  );

describe('NutritionSummaryCard net carbs summary', () => {
  beforeEach(() => {
    mockShowNetCarbs = false;
    mockVisibleNutrients = ['carbs'];
  });

  it('shows total carbohydrates by default', () => {
    renderSummary();

    expect(screen.getByText('Carbohydrates')).toBeInTheDocument();
    expect(screen.getByText('30.0')).toBeInTheDocument();
  });

  it('shows net carbs and subtracts fiber when enabled', () => {
    mockShowNetCarbs = true;
    renderSummary();

    expect(screen.getByText('Net Carbs')).toBeInTheDocument();
    expect(screen.getByText('22.0')).toBeInTheDocument();
    expect(screen.getByText('/ 50.0 g')).toBeInTheDocument();
  });
});

describe('NutritionSummaryCard planned amounts', () => {
  beforeEach(() => {
    mockShowNetCarbs = false;
    mockVisibleNutrients = ['carbs'];
  });

  const signed = () =>
    screen.getAllByTestId('signed-amount').map((el) => el.textContent);

  it('shows the calorie total the planned meals would make', () => {
    mockVisibleNutrients = ['calories'];
    renderSummary(scalePlannedNutrition({ calories: 600 }, 1));

    expect(screen.getByText(/600\s+planned/)).toBeInTheDocument();
  });

  it('puts how far eaten is from the goal on the total line', () => {
    renderSummary();

    expect(screen.getByText('30.0')).toBeInTheDocument();
    expect(screen.getByText('/ 50.0 g')).toBeInTheDocument();
    expect(signed()).toEqual(['\u221220.0']);
  });

  it('shows the planned total and how far it lands from the goal', () => {
    renderSummary(scalePlannedNutrition({ carbs: 15 }, 1));

    expect(screen.getByText(/45\.0\s+planned/)).toHaveAttribute(
      'title',
      '45.0g with planned'
    );
    // The light fill runs from the start out to eaten plus planned (45 of 50).
    expect(screen.getByTestId('planned-bar')).toHaveStyle({ width: '90%' });
    expect(signed()).toEqual(['\u221220.0', '\u22125.0']);
  });

  it('shows how far over the goal the planned day lands', () => {
    renderSummary(scalePlannedNutrition({ carbs: 30 }, 1));

    expect(signed()).toEqual(['\u221220.0', '+10.0']);
  });

  it('shows how far under the goal the planned day lands', () => {
    renderSummary(scalePlannedNutrition({ carbs: 5 }, 1));

    expect(signed()).toEqual(['\u221220.0', '\u221215.0']);
  });

  it('subtracts planned fiber when net carbs are shown', () => {
    mockShowNetCarbs = true;
    renderSummary(scalePlannedNutrition({ carbs: 15, dietary_fiber: 5 }, 1));

    // Net carbs: 22 eaten + 10 planned = 32 of 50.
    expect(screen.getByText(/32\.0\s+planned/)).toBeInTheDocument();
  });

  it('shows no planned line when nothing is planned', () => {
    renderSummary(scalePlannedNutrition({ protein: 20 }, 1));

    expect(screen.queryByText(/planned/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('planned-bar')).not.toBeInTheDocument();
  });
});

describe('NutritionSummaryCard calorie budget', () => {
  it('uses the activity-adjusted budget for the calorie label and bar', () => {
    mockVisibleNutrients = ['calories'];
    const { container } = render(
      <NutritionSummaryCard
        selectedDate="2026-10-24"
        dayTotals={{
          calories: 1225,
          protein: 0,
          carbs: 0,
          fat: 0,
          dietary_fiber: 0,
        }}
        goals={{ ...DEFAULT_GOALS, calories: 1800 }}
        calorieBudget={2481}
        energyUnit="kcal"
        convertEnergy={(value) => value}
      />
    );
    expect(screen.getByText('/ 2481')).toBeInTheDocument();
    const bar = container.querySelector<HTMLElement>(
      '.rounded-full.h-1\\.5 > .absolute'
    );
    expect(parseFloat(bar?.style.width ?? '0')).toBeCloseTo(49.375);
  });
});
