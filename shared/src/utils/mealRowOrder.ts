import { compareByEntryTime, toHourMinute } from './entryTime.ts';
import type {
  MealOrderRow,
  SetMealOrderResponse,
} from '../schemas/api/MealOrder.api.zod.ts';

/** What decides where a row sits in a diary meal. */
export interface MealRowOrderFields {
  /** Stored place in the meal; null when it has none. */
  sort_order?: number | null;
  /** 'HH:MM' or 'HH:MM:SS'; null when no time. */
  entry_time?: string | null;
  /** When a logged row was written; planned rows leave it out. */
  created_at?: string | null;
  /** True for a planned item that is not in the diary yet. */
  planned?: boolean;
}

/**
 * The order of one diary meal, logged and planned rows together. Rows with a
 * stored place come first, in that order. Rows without one (never rearranged,
 * or added since) follow by time, timed first; then logged before planned,
 * then when they were logged. Ties keep the order they arrived in.
 */
export function sortMealRows<T>(
  rows: readonly T[],
  fieldsOf: (row: T) => MealRowOrderFields
): T[] {
  return rows
    .map((row, index) => ({ row, index, fields: fieldsOf(row) }))
    .sort((a, b) => {
      const placeA = a.fields.sort_order ?? null;
      const placeB = b.fields.sort_order ?? null;
      if (placeA !== null && placeB !== null && placeA !== placeB) {
        return placeA - placeB;
      }
      if (placeA !== null && placeB === null) return -1;
      if (placeA === null && placeB !== null) return 1;
      return (
        compareByEntryTime(
          toHourMinute(a.fields.entry_time),
          toHourMinute(b.fields.entry_time)
        ) ||
        Number(a.fields.planned ?? false) - Number(b.fields.planned ?? false) ||
        (a.fields.created_at ?? '').localeCompare(b.fields.created_at ?? '') ||
        a.index - b.index
      );
    })
    .map(({ row }) => row);
}

/** How a planned item is named in a meal order request. */
export function plannedItemOrderRow(item: {
  template_id: string | null;
  item_key: string;
}): MealOrderRow {
  return item.template_id === null
    ? { kind: 'plannedItem', id: item.item_key }
    : {
        kind: 'planItem',
        template_id: item.template_id,
        item_key: item.item_key,
      };
}

/**
 * An earlier order to send for an undo: plan items that became one-off copies
 * in the meantime are named by their copy.
 */
export function withReplacedRows(
  rows: MealOrderRow[],
  replaced: SetMealOrderResponse['replaced']
): MealOrderRow[] {
  return rows.map((row) => {
    if (row.kind !== 'planItem') return row;
    const copy = replaced.find(
      (entry) =>
        entry.template_id === row.template_id && entry.item_key === row.item_key
    );
    return copy ? { kind: 'plannedItem', id: copy.id } : row;
  });
}
