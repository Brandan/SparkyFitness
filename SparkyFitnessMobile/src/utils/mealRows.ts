import {
  mealOrderRowKey,
  plannedItemOrderRow,
  sortMealRows,
  type MealOrderRow,
  type PlannedMealItem,
} from '@workspace/shared';
import type { FoodEntry } from '../types/foodEntries';

/** One row of a diary meal: something logged, or something planned. */
export type MealRow =
  | {
      type: 'logged';
      key: string;
      name: string;
      entry: FoodEntry;
      /** Null for a meal's component food shown on its own (cannot be placed). */
      orderRow: MealOrderRow | null;
    }
  | {
      type: 'planned';
      key: string;
      name: string;
      item: PlannedMealItem;
      orderRow: MealOrderRow;
    };

/**
 * How a diary row is named in an order request. A collapsed logged meal
 * carries its own id as `food_entry_meal_id`; a component food that could not
 * be collapsed has no place of its own.
 */
function loggedOrderRow(entry: FoodEntry): MealOrderRow | null {
  if (!entry.food_entry_meal_id) return { kind: 'foodEntry', id: entry.id };
  return entry.food_entry_meal_id === entry.id
    ? { kind: 'foodEntryMeal', id: entry.id }
    : null;
}

/**
 * The logged rows of a meal that can go back to planned: each food and each
 * collapsed logged meal, once. A component food shown on its own is left out.
 */
export function loggedPlannableRows(
  entries: FoodEntry[]
): { kind: 'foodEntry' | 'foodEntryMeal'; id: string }[] {
  const seen = new Set<string>();
  return entries.flatMap((entry) => {
    const row = loggedOrderRow(entry);
    if (!row || (row.kind !== 'foodEntry' && row.kind !== 'foodEntryMeal')) {
      return [];
    }
    const key = `${row.kind}:${row.id}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ kind: row.kind, id: row.id }];
  });
}

/** The meal's rows in diary order, logged and planned together. */
export function buildMealRows(
  entries: FoodEntry[],
  plannedItems: PlannedMealItem[]
): MealRow[] {
  const rows: MealRow[] = [
    ...entries.map((entry, index): MealRow => {
      const orderRow = loggedOrderRow(entry);
      return {
        type: 'logged',
        key: orderRow
          ? mealOrderRowKey(orderRow)
          : `entry:${entry.id || index}`,
        name: entry.food_name ?? '',
        entry,
        orderRow,
      };
    }),
    ...plannedItems.map((item): MealRow => {
      const orderRow = plannedItemOrderRow(item);
      return {
        type: 'planned',
        key: mealOrderRowKey(orderRow),
        name: item.name,
        item,
        orderRow,
      };
    }),
  ];
  return sortMealRows(rows, (row) =>
    row.type === 'logged'
      ? {
          sort_order: row.entry.sort_order,
          entry_time: row.entry.entry_time,
          created_at: row.entry.created_at,
        }
      : {
          sort_order: row.item.sort_order,
          entry_time: row.item.entry_time,
          planned: true,
        }
  );
}

/** Moves the row at `from` one step up (-1) or down (+1); null at an edge. */
export function moveRow<T>(rows: T[], from: number, step: -1 | 1): T[] | null {
  const to = from + step;
  if (from < 0 || from >= rows.length || to < 0 || to >= rows.length) {
    return null;
  }
  const next = [...rows];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved as T);
  return next;
}
