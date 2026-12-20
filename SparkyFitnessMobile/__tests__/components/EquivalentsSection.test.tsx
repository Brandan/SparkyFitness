import React, { useEffect, useState } from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import EquivalentsSection from '../../src/components/EquivalentsSection';
import type { EquivalentUnit } from '../../src/types/foodUnitVariants';

interface MockPickerProps {
  onSelect: (value: string) => void;
}

// The unit sheet is replaced by buttons that pick a unit directly.
jest.mock('../../src/components/BottomSheetPicker', () => {
  const { Pressable, Text } = require('react-native');
  return {
    __esModule: true,
    default: ({ onSelect }: MockPickerProps) => (
      <>
        <Pressable onPress={() => onSelect('oz')}>
          <Text>pick oz</Text>
        </Pressable>
        <Pressable onPress={() => onSelect('cup')}>
          <Text>pick cup</Text>
        </Pressable>
      </>
    ),
  };
});

jest.mock('../../src/components/Icon', () => {
  const { View } = require('react-native');
  return { __esModule: true, default: () => <View /> };
});

let latestItems: EquivalentUnit[] = [];

function Harness({
  initial,
  size = 100,
  unit = 'g',
  servingKey = 'variant-g',
  disabled = false,
}: {
  initial: EquivalentUnit[];
  size?: number;
  unit?: string;
  servingKey?: string;
  disabled?: boolean;
}) {
  const [items, setItems] = useState(initial);
  useEffect(() => {
    latestItems = items;
  });
  return (
    <EquivalentsSection
      items={items}
      onChange={setItems}
      serving={{ size, unit }}
      servingKey={servingKey}
      disabled={disabled}
      textMuted="#999"
      accentColor="#00f"
    />
  );
}

describe('EquivalentsSection', () => {
  it('fills in the size when a unit converts from the serving', () => {
    const screen = render(
      <Harness initial={[{ serving_size: 0, serving_unit: '' }]} />
    );
    fireEvent.press(screen.getByText('pick oz'));
    expect(screen.getByDisplayValue('3.53')).toBeTruthy();
    expect(latestItems[0]).toMatchObject({
      serving_size: 3.53,
      serving_unit: 'oz',
    });
  });

  it('keeps the typed size for a unit that does not convert', () => {
    const screen = render(
      <Harness initial={[{ serving_size: 0, serving_unit: '' }]} />
    );
    fireEvent.changeText(screen.getByPlaceholderText('0'), '0.75');
    fireEvent.press(screen.getByText('pick cup'));
    expect(latestItems[0]).toMatchObject({
      serving_size: 0.75,
      serving_unit: 'cup',
    });
  });

  it('follows the serving amount for converted rows', () => {
    const initial: EquivalentUnit[] = [
      { id: 'eq-1', serving_size: 3.53, serving_unit: 'oz' },
    ];
    const screen = render(<Harness initial={initial} />);
    screen.rerender(<Harness initial={initial} size={200} />);
    expect(latestItems[0]).toMatchObject({ serving_size: 7.05 });
  });

  it('does not convert rows when another saved unit is loaded', () => {
    const initial: EquivalentUnit[] = [
      { id: 'eq-1', serving_size: 3.53, serving_unit: 'oz' },
    ];
    const screen = render(<Harness initial={initial} />);
    screen.rerender(
      <Harness initial={initial} size={200} servingKey="variant-other" />
    );
    expect(latestItems[0]).toMatchObject({ serving_size: 3.53 });
  });

  it('keeps a size the user typed when the serving changes', () => {
    const initial: EquivalentUnit[] = [{ serving_size: 0, serving_unit: '' }];
    const screen = render(<Harness initial={initial} />);
    fireEvent.press(screen.getByText('pick oz'));
    fireEvent.changeText(screen.getByDisplayValue('3.53'), '3.5');
    screen.rerender(<Harness initial={initial} size={200} />);
    expect(latestItems[0]).toMatchObject({ serving_size: 3.5 });
  });

  it('explains why rows are unavailable for an unsaved unit', () => {
    const screen = render(
      <Harness
        initial={[{ id: 'eq-1', serving_size: 3.53, serving_unit: 'oz' }]}
        disabled
      />
    );
    expect(
      screen.getByText('Save this new unit to add equivalent sizes.')
    ).toBeTruthy();
    expect(screen.queryByText('pick oz')).toBeNull();
  });
});
