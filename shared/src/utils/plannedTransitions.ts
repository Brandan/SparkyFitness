import { mealOrderRowKey } from '../schemas/api/MealOrder.api.zod.ts';
import type {
  AddedPlannedMeal,
  PlannedMealItem,
} from '../schemas/api/PlannedMeals.api.zod.ts';
import { plannedItemOrderRow } from './mealRowOrder.ts';

/** How long a skipped planned row takes to close up, in ms. */
export const PLANNED_COLLAPSE_MS = 450;

/**
 * How long an added planned row takes to shrink to a logged row's size. Its
 * entry replaces it only after that, so the swap never lands mid-animation.
 */
export const PLANNED_SETTLE_MS = 300;

/** An undone skip opens back up for this long before it counts as settled. */
export const PLANNED_ENTER_MS = 500;

/**
 * How a planned row looks while an add, skip or undo is under way:
 * - `settled`: added; the dashed border and the buttons have faded out.
 * - `dimmed`: skipped, waiting for the server to confirm.
 * - `collapsing`: skip confirmed; the row closes up.
 * - `entering`: a skip was undone; the row opens back up.
 * - `unsettling`: an add was undone; the row fades back to planned.
 */
export type PlannedRowState =
  'settled' | 'dimmed' | 'collapsing' | 'entering' | 'unsettling';

/**
 * A planned item the person just acted on. The row is held on screen (from
 * this copy if the server already dropped it) until the diary entries and the
 * planned list have both caught up, so the two refreshes never show it twice,
 * leave a gap, or move it.
 */
export type PlannedTransition = {
  item: PlannedMealItem;
  date: string;
  /**
   * Where the item sat in the meal's planned list when the person acted on
   * it. A held copy goes back there, so it does not drop to the end of the
   * meal (unplaced plan items sort by list order) when the server's planned
   * list no longer has it.
   */
  position?: number;
} & (
  | {
      kind: 'adding';
      rowIds: string[] | null;
      /**
       * Optional: keep the planned row (and hide its entry) until this time,
       * in ms, so the row can finish shrinking first.
       */
      heldUntil?: number;
    }
  | { kind: 'skipping'; confirmed: boolean }
  | { kind: 'collapsed' }
  | { kind: 'unadding'; rowIds: string[] }
  | { kind: 'back'; animate: boolean; startedAt: number }
);

/** The row key a planned item has in a diary meal. */
export const plannedRowKey = (item: PlannedMealItem): string =>
  mealOrderRowKey(plannedItemOrderRow(item));

/** The ids of the diary rows an add wrote: a meal is one row, a food its own. */
export const plannedAddedRowIds = (added: AddedPlannedMeal): string[] =>
  added.food_entry_meal_ids.length > 0
    ? added.food_entry_meal_ids
    : added.food_entry_ids;

/**
 * What one meal shows while transitions run: entries an undone add wrote are
 * hidden until they are gone, planned items being added or skipped are kept
 * until the entries replace them or they have closed up, and each held row
 * gets its look.
 */
export function applyPlannedTransitions<E extends { id: string }>(
  entries: E[],
  plannedItems: PlannedMealItem[],
  transitions: Map<string, PlannedTransition>,
  /** The current time, in ms; only `heldUntil` reads it. */
  now: number = Number.POSITIVE_INFINITY
): {
  entries: E[];
  plannedItems: PlannedMealItem[];
  states: Map<string, PlannedRowState>;
} {
  const entryIds = new Set(entries.map((entry) => entry.id));
  const hiddenEntryIds = new Set<string>();
  const states = new Map<string, PlannedRowState>();
  let items = plannedItems;
  const show = (key: string, transition: PlannedTransition) => {
    if (items.some((candidate) => plannedRowKey(candidate) === key)) return;
    const at = Math.min(transition.position ?? items.length, items.length);
    items = [...items.slice(0, at), transition.item, ...items.slice(at)];
  };
  const hide = (key: string) => {
    items = items.filter((candidate) => plannedRowKey(candidate) !== key);
  };
  for (const [key, transition] of transitions) {
    switch (transition.kind) {
      case 'adding':
        if (
          transition.rowIds?.some((id) => entryIds.has(id)) &&
          now >= (transition.heldUntil ?? 0)
        ) {
          // The entry is here and takes the item's place.
          hide(key);
        } else {
          // Still shrinking: the entry waits so the two never show at once.
          transition.rowIds?.forEach((id) => hiddenEntryIds.add(id));
          show(key, transition);
          states.set(key, 'settled');
        }
        break;
      case 'skipping':
        show(key, transition);
        states.set(key, transition.confirmed ? 'collapsing' : 'dimmed');
        break;
      case 'collapsed':
        hide(key);
        break;
      case 'unadding':
        transition.rowIds.forEach((id) => hiddenEntryIds.add(id));
        show(key, transition);
        states.set(key, 'unsettling');
        break;
      case 'back':
        show(key, transition);
        if (transition.animate) states.set(key, 'entering');
        break;
    }
  }
  return {
    entries:
      hiddenEntryIds.size > 0
        ? entries.filter((entry) => !hiddenEntryIds.has(entry.id))
        : entries,
    plannedItems: items,
    states,
  };
}

/** True once the server data shows what the transition was waiting for. */
export function isPlannedTransitionFinished(
  transition: PlannedTransition,
  serverHasItem: boolean,
  entryIds: Set<string>,
  now: number
): boolean {
  switch (transition.kind) {
    case 'adding':
      return (
        transition.rowIds !== null &&
        !serverHasItem &&
        now >= (transition.heldUntil ?? 0) &&
        transition.rowIds.every((id) => entryIds.has(id))
      );
    case 'skipping':
      return false;
    case 'collapsed':
      return !serverHasItem;
    case 'unadding':
      return serverHasItem && !transition.rowIds.some((id) => entryIds.has(id));
    case 'back':
      return (
        serverHasItem &&
        (!transition.animate || now - transition.startedAt >= PLANNED_ENTER_MS)
      );
  }
}
