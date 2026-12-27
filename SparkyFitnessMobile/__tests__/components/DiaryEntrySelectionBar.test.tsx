import { fireEvent, render } from '@testing-library/react-native';
import DiaryEntrySelectionBar from '../../src/components/DiaryEntrySelectionBar';

it('opens the move picker without forwarding the native press event', () => {
  const openMove = jest.fn();
  const screen = render(
    <DiaryEntrySelectionBar
      selectedCount={2}
      isPending={false}
      cancelSelection={jest.fn()}
      confirmDelete={jest.fn()}
      openMove={openMove}
    />
  );

  fireEvent.press(screen.getByText('Move'), {
    nativeEvent: { pageX: 100, pageY: 40 },
  });

  expect(openMove).toHaveBeenCalledWith();
});

it('offers Planned only where the screen can change rows to planned', () => {
  const changeToPlanned = jest.fn();
  const props = {
    selectedCount: 1,
    isPending: false,
    cancelSelection: jest.fn(),
    confirmDelete: jest.fn(),
    openMove: jest.fn(),
  };
  const without = render(<DiaryEntrySelectionBar {...props} />);
  expect(without.queryByText('Planned')).toBeNull();
  without.unmount();

  const screen = render(
    <DiaryEntrySelectionBar {...props} changeToPlanned={changeToPlanned} />
  );
  fireEvent.press(screen.getByLabelText('Change to planned'));
  expect(changeToPlanned).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Move')).toBeTruthy();
  expect(screen.getByText('Delete')).toBeTruthy();
});

it('keeps Planned disabled until something is selected', () => {
  const changeToPlanned = jest.fn();
  const screen = render(
    <DiaryEntrySelectionBar
      selectedCount={0}
      isPending={false}
      cancelSelection={jest.fn()}
      confirmDelete={jest.fn()}
      openMove={jest.fn()}
      changeToPlanned={changeToPlanned}
    />
  );
  fireEvent.press(screen.getByLabelText('Change to planned'));
  expect(changeToPlanned).not.toHaveBeenCalled();
});

it('reorders only when the selection allows it', () => {
  const reorder = jest.fn();
  const props = {
    selectedCount: 1,
    isPending: false,
    cancelSelection: jest.fn(),
    confirmDelete: jest.fn(),
    openMove: jest.fn(),
    reorder,
  };
  const blocked = render(<DiaryEntrySelectionBar {...props} reorderDisabled />);
  fireEvent.press(blocked.getByLabelText('Reorder'));
  expect(reorder).not.toHaveBeenCalled();
  blocked.unmount();

  const screen = render(<DiaryEntrySelectionBar {...props} />);
  fireEvent.press(screen.getByLabelText('Reorder'));
  expect(reorder).toHaveBeenCalledTimes(1);
});
