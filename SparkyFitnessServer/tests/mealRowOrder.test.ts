import { describe, it, expect } from 'vitest';
import { mealOrderRowKey, sortMealRows } from '@workspace/shared';

type Row = {
  name: string;
  sort_order?: number | null;
  entry_time?: string | null;
  created_at?: string;
  planned?: boolean;
};

const order = (rows: Row[]) =>
  sortMealRows(rows, (row) => row).map((r) => r.name);

describe('sortMealRows', () => {
  it('keeps the time order for a meal never rearranged', () => {
    expect(
      order([
        { name: 'untimed', created_at: '2026-10-21T08:00:00Z' },
        { name: 'nine', entry_time: '09:00:00' },
        { name: 'planned', planned: true },
        { name: 'seven', entry_time: '07:00' },
      ])
    ).toEqual(['seven', 'nine', 'untimed', 'planned']);
  });

  it('puts placed rows first, in place order, planned among logged', () => {
    expect(
      order([
        { name: 'new', entry_time: '06:00' },
        { name: 'b', sort_order: 2, entry_time: '07:00' },
        { name: 'plan', sort_order: 1, planned: true },
        { name: 'a', sort_order: 0, entry_time: '10:00' },
      ])
    ).toEqual(['a', 'plan', 'b', 'new']);
  });

  it('orders a planned row with a time among unplaced logged rows', () => {
    expect(
      order([
        { name: 'logged', entry_time: '12:00' },
        { name: 'planned', entry_time: '08:00', planned: true },
      ])
    ).toEqual(['planned', 'logged']);
  });
});

describe('mealOrderRowKey', () => {
  it('names plan items by plan and item', () => {
    expect(
      mealOrderRowKey({ kind: 'planItem', template_id: 't', item_key: 'k' })
    ).toBe('planItem:t:k');
    expect(mealOrderRowKey({ kind: 'foodEntry', id: 'x' })).toBe('foodEntry:x');
  });
});
