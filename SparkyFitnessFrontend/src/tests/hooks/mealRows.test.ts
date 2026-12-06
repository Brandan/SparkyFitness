import type { PlannedMealItem } from '@workspace/shared';
import { withReplacedRows } from '@workspace/shared';
import { buildMealRows } from '@/hooks/Diary/useMealReorder';
import type { FoodEntry } from '@/types/food';

const entry = (id: string, extra: Partial<FoodEntry> = {}) =>
  ({ id, food_name: id, ...extra }) as FoodEntry;

const planned = (
  item_key: string,
  extra: Partial<PlannedMealItem> = {}
): PlannedMealItem => ({
  template_id: 'tttttttt-tttt-4ttt-8ttt-tttttttttttt',
  template_name: 'Weekdays',
  item_key,
  item_type: 'food',
  meal_type_id: 'm',
  meal_type_name: 'Breakfast',
  meal_id: null,
  food_id: 'f',
  variant_id: 'v',
  name: item_key,
  brand: null,
  quantity: 1,
  unit: 'g',
  foods: [],
  calories: null,
  images: [],
  ...extra,
});

describe('buildMealRows', () => {
  it('keeps planned rows after logged ones in a meal never rearranged', () => {
    const rows = buildMealRows(
      [
        entry('late', { entry_time: '09:00' }),
        entry('early', { entry_time: '07:00' }),
      ],
      [planned('toast')]
    );
    expect(rows.map((row) => row.name)).toEqual(['early', 'late', 'toast']);
  });

  it('places a planned row between logged ones by its stored place', () => {
    const rows = buildMealRows(
      [entry('a', { sort_order: 0 }), entry('b', { sort_order: 2 })],
      [
        planned('copy', {
          template_id: null,
          item_key: 'p1',
          name: 'copy',
          sort_order: 1,
        }),
      ]
    );
    expect(rows.map((row) => row.name)).toEqual(['a', 'copy', 'b']);
    expect(rows[1]?.key).toBe('plannedItem:p1');
  });
});

describe('withReplacedRows', () => {
  it('names a plan item that became a copy by the copy', () => {
    const before = buildMealRows([entry('a')], [planned('toast')]);
    expect(
      withReplacedRows(
        before.map((row) =>
          row.type === 'logged'
            ? { kind: 'foodEntry' as const, id: row.entry.id }
            : {
                kind: 'planItem' as const,
                template_id: row.item.template_id as string,
                item_key: row.item.item_key,
              }
        ),
        [
          {
            template_id: 'tttttttt-tttt-4ttt-8ttt-tttttttttttt',
            item_key: 'toast',
            id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
          },
        ]
      )
    ).toEqual([
      { kind: 'foodEntry', id: 'a' },
      { kind: 'plannedItem', id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' },
    ]);
  });
});
