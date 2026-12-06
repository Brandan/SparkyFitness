import { revertChanges, spaceTimes, timeChanges } from '@/utils/mealTimes';

const rows = [
  { kind: 'foodEntry' as const, id: 'a', name: 'Oats', time: '07:00' },
  { kind: 'foodEntryMeal' as const, id: 'b', name: 'Eggs', time: null },
];

describe('mealTimes', () => {
  it('spaces times from the first one, inside the day', () => {
    expect(spaceTimes('08:00', 3, 15)).toEqual(['08:00', '08:15', '08:30']);
    expect(spaceTimes('23:58', 3, 30)).toEqual(['23:57', '23:58', '23:59']);
  });

  it('sends only what changed, and an empty time clears it', () => {
    expect(timeChanges(rows, ['', '08:05'])).toEqual([
      { kind: 'foodEntry', id: 'a', entry_time: null },
      { kind: 'foodEntryMeal', id: 'b', entry_time: '08:05' },
    ]);
    expect(timeChanges(rows, ['07:00', ''])).toEqual([]);
  });

  it('reverts changed rows to their old times', () => {
    expect(
      revertChanges(rows, [
        { kind: 'foodEntryMeal', id: 'b', entry_time: '08:05' },
      ])
    ).toEqual([{ kind: 'foodEntryMeal', id: 'b', entry_time: null }]);
  });
});
