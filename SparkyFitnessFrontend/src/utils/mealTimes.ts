import type { FoodEntryTimeChange } from '@workspace/shared';

/**
 * Setting the times of a whole meal at once. The meal's order is stored
 * separately, so a time never moves a row; these helpers only work out times.
 */

export interface MealTimeRow {
  kind: FoodEntryTimeChange['kind'];
  id: string;
  name: string;
  /** 'HH:MM', or null when the row has no time. */
  time: string | null;
}

const DAY_LAST_MINUTE = 23 * 60 + 59;

const toMinutes = (time: string) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

const fromMinutes = (minutes: number) => {
  const clamped = Math.min(Math.max(Math.round(minutes), 0), DAY_LAST_MINUTE);
  return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(
    clamped % 60
  ).padStart(2, '0')}`;
};

/** Times `step` minutes apart from `first`, kept inside the day. */
export function spaceTimes(
  first: string,
  count: number,
  step: number
): string[] {
  const start = Math.min(toMinutes(first), DAY_LAST_MINUTE - (count - 1));
  const gap = Math.max(
    1,
    Math.min(step, Math.floor((DAY_LAST_MINUTE - start) / (count - 1 || 1)))
  );
  return Array.from({ length: count }, (_, i) => fromMinutes(start + i * gap));
}

/** The rows whose time differs from what they hold now ('' clears a time). */
export function timeChanges(
  rows: MealTimeRow[],
  times: string[]
): FoodEntryTimeChange[] {
  return rows.flatMap((row, index) => {
    const time = times[index] || null;
    return time === row.time
      ? []
      : [{ kind: row.kind, id: row.id, entry_time: time }];
  });
}

/** The changes that put every changed row back on its old time. */
export function revertChanges(
  rows: MealTimeRow[],
  changes: FoodEntryTimeChange[]
): FoodEntryTimeChange[] {
  return changes.flatMap((change) => {
    const row = rows.find(
      (candidate) =>
        candidate.kind === change.kind && candidate.id === change.id
    );
    return row ? [{ ...change, entry_time: row.time }] : [];
  });
}
