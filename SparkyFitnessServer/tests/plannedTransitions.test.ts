import { describe, expect, it } from 'vitest';
import {
  applyPlannedTransitions,
  isPlannedTransitionFinished,
  PLANNED_ENTER_MS,
  plannedRowKey,
  type PlannedMealItem,
  type PlannedTransition,
} from '@workspace/shared';

const item: PlannedMealItem = {
  template_id: '11111111-1111-4111-8111-111111111111',
  template_name: 'Daily breakfast',
  item_key: 'food:type:yogurt:',
  item_type: 'food',
  meal_type_id: '22222222-2222-4222-8222-222222222222',
  meal_type_name: 'Breakfast',
  meal_id: null,
  food_id: null,
  variant_id: null,
  name: 'Greek yogurt',
  brand: null,
  quantity: 1,
  unit: 'cup',
  foods: [],
  calories: 150,
  images: [],
};
const key = plannedRowKey(item);
const day = '2026-12-08';
const logged = { id: 'salad' };
const added = { id: 'yogurt-entry' };

const run = (
  entries: { id: string }[],
  planned: PlannedMealItem[],
  transition: PlannedTransition
) => applyPlannedTransitions(entries, planned, new Map([[key, transition]]));

describe('applyPlannedTransitions', () => {
  it('holds an added item, faded, until its entry arrives', () => {
    const shown = run([logged], [item], {
      kind: 'adding',
      item,
      date: day,
      rowIds: ['yogurt-entry'],
    });
    expect(shown.plannedItems).toEqual([item]);
    expect(shown.states.get(key)).toBe('settled');
  });

  it('keeps the added item even if the planned list drops it first', () => {
    const shown = run([logged], [], {
      kind: 'adding',
      item,
      date: day,
      rowIds: ['yogurt-entry'],
    });
    expect(shown.plannedItems).toEqual([item]);
  });

  it('puts a held item back where it was, not at the end of the meal', () => {
    const before = { ...item, item_key: 'food:type:granola:', name: 'Granola' };
    const after = { ...item, item_key: 'food:type:berries:', name: 'Berries' };
    const shown = run([logged], [before, after], {
      kind: 'adding',
      item,
      date: day,
      rowIds: ['yogurt-entry'],
      position: 1,
    });
    expect(shown.plannedItems).toEqual([before, item, after]);
  });

  it('keeps the shrinking row and hides its entry until heldUntil', () => {
    const transition: PlannedTransition = {
      kind: 'adding',
      item,
      date: day,
      rowIds: ['yogurt-entry'],
      heldUntil: 1000,
    };
    const map = new Map([[key, transition]]);
    const early = applyPlannedTransitions([logged, added], [], map, 999);
    expect(early.plannedItems).toEqual([item]);
    expect(early.entries).toEqual([logged]);
    expect(
      isPlannedTransitionFinished(
        transition,
        false,
        new Set(['yogurt-entry']),
        999
      )
    ).toBe(false);
    const late = applyPlannedTransitions([logged, added], [], map, 1000);
    expect(late.plannedItems).toEqual([]);
    expect(late.entries).toEqual([logged, added]);
    expect(
      isPlannedTransitionFinished(
        transition,
        false,
        new Set(['yogurt-entry']),
        1000
      )
    ).toBe(true);
  });

  it('shows the entry instead once it arrives, never both', () => {
    const shown = run([logged, added], [item], {
      kind: 'adding',
      item,
      date: day,
      rowIds: ['yogurt-entry'],
    });
    expect(shown.plannedItems).toEqual([]);
    expect(shown.entries).toEqual([logged, added]);
  });

  it('dims a skipped item, then closes it, then leaves it out', () => {
    expect(
      run([], [item], {
        kind: 'skipping',
        item,
        date: day,
        confirmed: false,
      }).states.get(key)
    ).toBe('dimmed');
    expect(
      run([], [], {
        kind: 'skipping',
        item,
        date: day,
        confirmed: true,
      }).states.get(key)
    ).toBe('collapsing');
    expect(
      run([], [item], { kind: 'collapsed', item, date: day }).plannedItems
    ).toEqual([]);
  });

  it('undoing an add hides the entry and fades the item back in its place', () => {
    const shown = run([logged, added], [], {
      kind: 'unadding',
      item,
      date: day,
      rowIds: ['yogurt-entry'],
    });
    expect(shown.entries).toEqual([logged]);
    expect(shown.plannedItems).toEqual([item]);
    expect(shown.states.get(key)).toBe('unsettling');
  });
});

describe('isPlannedTransitionFinished', () => {
  const adding: PlannedTransition = {
    kind: 'adding',
    item,
    date: day,
    rowIds: ['yogurt-entry'],
  };

  it('waits for both the entry and the planned list', () => {
    expect(
      isPlannedTransitionFinished(adding, true, new Set(['yogurt-entry']), 0)
    ).toBe(false);
    expect(isPlannedTransitionFinished(adding, false, new Set(), 0)).toBe(
      false
    );
    expect(
      isPlannedTransitionFinished(adding, false, new Set(['yogurt-entry']), 0)
    ).toBe(true);
  });

  it('never ends a skip on its own, and ends a closed row once the server drops it', () => {
    expect(
      isPlannedTransitionFinished(
        { kind: 'skipping', item, date: day, confirmed: true },
        false,
        new Set(),
        0
      )
    ).toBe(false);
    expect(
      isPlannedTransitionFinished(
        { kind: 'collapsed', item, date: day },
        false,
        new Set(),
        0
      )
    ).toBe(true);
  });

  it('lets an undone skip finish opening before it settles', () => {
    const back: PlannedTransition = {
      kind: 'back',
      item,
      date: day,
      animate: true,
      startedAt: 1000,
    };
    expect(
      isPlannedTransitionFinished(
        back,
        true,
        new Set(),
        1000 + PLANNED_ENTER_MS - 1
      )
    ).toBe(false);
    expect(
      isPlannedTransitionFinished(
        back,
        true,
        new Set(),
        1000 + PLANNED_ENTER_MS
      )
    ).toBe(true);
  });
});
