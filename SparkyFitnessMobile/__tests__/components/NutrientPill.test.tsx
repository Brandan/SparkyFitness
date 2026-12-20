import React from 'react';
import { render } from '@testing-library/react-native';
import NutrientPill from '../../src/components/NutrientPill';

describe('NutrientPill', () => {
  it('renders label and consumed/goal/unit text', () => {
    const { getByText } = render(
      <NutrientPill label="Protein" consumed={34} goal={97} />
    );
    expect(getByText('Protein')).toBeTruthy();
    expect(getByText(/^34g \/ 97g/)).toBeTruthy();
  });

  it('omits the goal suffix when goal is undefined', () => {
    const { getByText } = render(
      <NutrientPill label="Protein" consumed={34} />
    );
    expect(getByText('34g')).toBeTruthy();
  });

  it('omits the goal suffix when goal is zero', () => {
    const { getByText } = render(
      <NutrientPill label="Protein" consumed={34} goal={0} />
    );
    expect(getByText('34g')).toBeTruthy();
  });

  it('defaults unit to "g" when not provided', () => {
    const { getByText } = render(
      <NutrientPill label="Protein" consumed={34} goal={97} />
    );
    expect(getByText(/^34g \/ 97g/)).toBeTruthy();
  });

  it('uses a custom unit when provided', () => {
    const { getByText } = render(
      <NutrientPill label="Omega-3" consumed={200} goal={500} unit="mg" />
    );
    expect(getByText(/^200mg \/ 500mg/)).toBeTruthy();
  });

  it('rounds consumed and goal values', () => {
    const { getByText } = render(
      <NutrientPill label="Protein" consumed={34.6} goal={96.7} />
    );
    expect(getByText(/^35g \/ 97g/)).toBeTruthy();
  });

  it('shows the signed gap to the goal beside the amounts', () => {
    const { getByText, getByTestId } = render(
      <NutrientPill label="Protein" consumed={34} goal={97} />
    );
    expect(getByText(/^34g \/ 97g/)).toBeTruthy();
    expect(getByTestId('signed-gap').props.children).toBe('\u221263');
  });

  it('shows the day total with the plan and its gap to the goal', () => {
    const { getByText } = render(
      <NutrientPill label="Carbs" consumed={42} goal={50} planned={15} />
    );
    // 42 eaten + 15 planned is 7 over the goal.
    expect(getByText('57 planned (+7)')).toBeTruthy();
  });
});
