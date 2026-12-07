import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import PlanMacroReadout from '@/pages/Foods/PlanMacroReadout';

jest.mock('react-i18next', () =>
  jest.requireActual('@/tests/mocks/reactI18next')
);

const energyText = (kcal: number) => `${Math.round(kcal)} kcal`;
const totals = {
  totalCalories: 1850,
  totalProtein: 160,
  totalCarbs: 180,
  totalFat: 70,
};

describe('PlanMacroReadout', () => {
  it('shows each goal and what is left or over under the totals', () => {
    render(
      <PlanMacroReadout
        totals={totals}
        goals={{ calories: 2000, protein: 150, carbs: 200, fat: 70 }}
        energyText={energyText}
      />
    );
    expect(screen.getByText('1850 kcal')).toBeInTheDocument();
    expect(screen.getByText(/^of 2000 kcal/)).toBeInTheDocument();
    expect(screen.getByText('150 kcal left')).toBeInTheDocument();
    expect(screen.getByText('10g over')).toBeInTheDocument();
    expect(screen.getByText('20g left')).toBeInTheDocument();
    expect(screen.getByText('on goal')).toBeInTheDocument();
  });

  it('shows only the totals while goals are unknown, and skips unset goals', () => {
    const { rerender } = render(
      <PlanMacroReadout totals={totals} energyText={energyText} />
    );
    expect(screen.getByText('1850 kcal')).toBeInTheDocument();
    expect(screen.queryByText(/^of /)).not.toBeInTheDocument();

    rerender(
      <PlanMacroReadout
        totals={totals}
        goals={{ calories: 2000, protein: 0, carbs: 0, fat: 0 }}
        energyText={energyText}
      />
    );
    expect(screen.getAllByText(/^of /)).toHaveLength(1);
  });
});
