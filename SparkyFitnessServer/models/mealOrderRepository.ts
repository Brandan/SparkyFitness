import { getClient } from '../db/poolManager.js';
import { log } from '../config/logging.js';

/** A row of a diary meal that has a stored place, with its new position. */
export interface MealOrderPosition {
  kind: 'foodEntry' | 'foodEntryMeal' | 'plannedItem';
  id: string;
  sort_order: number;
}

export class MealOrderRowMissingError extends Error {
  statusCode = 404;
  constructor() {
    super('One or more rows are no longer in this meal.');
    this.name = 'MealOrderRowMissingError';
  }
}

/**
 * Writes the positions of one meal's rows in one transaction. Every row must
 * still be in that day and meal (a logged food inside a logged meal is not a
 * row of its own, and a planned item must still be planned), or nothing is
 * written. Only sort_order changes.
 */
export async function setMealPositions(
  ownerUserId: string,
  actingUserId: string,
  date: string,
  mealTypeId: string,
  positions: MealOrderPosition[]
): Promise<void> {
  const byKind = (kind: MealOrderPosition['kind']) =>
    positions.filter((position) => position.kind === kind);
  const foods = byKind('foodEntry');
  const meals = byKind('foodEntryMeal');
  const planned = byKind('plannedItem');
  const client = await getClient(ownerUserId, actingUserId);
  try {
    await client.query('BEGIN');
    let updated = 0;
    if (foods.length > 0) {
      const result = await client.query(
        `UPDATE food_entries fe
            SET sort_order = c.sort_order
           FROM unnest($4::uuid[], $5::int[]) AS c(id, sort_order)
          WHERE fe.id = c.id AND fe.user_id = $1 AND fe.entry_date = $2
            AND fe.meal_type_id = $3 AND fe.food_entry_meal_id IS NULL`,
        [
          ownerUserId,
          date,
          mealTypeId,
          foods.map((row) => row.id),
          foods.map((row) => row.sort_order),
        ]
      );
      updated += result.rowCount ?? 0;
    }
    if (meals.length > 0) {
      const result = await client.query(
        `UPDATE food_entry_meals fem
            SET sort_order = c.sort_order
           FROM unnest($4::uuid[], $5::int[]) AS c(id, sort_order)
          WHERE fem.id = c.id AND fem.user_id = $1 AND fem.entry_date = $2
            AND fem.meal_type_id = $3`,
        [
          ownerUserId,
          date,
          mealTypeId,
          meals.map((row) => row.id),
          meals.map((row) => row.sort_order),
        ]
      );
      updated += result.rowCount ?? 0;
    }
    if (planned.length > 0) {
      const result = await client.query(
        `UPDATE planned_food_items p
            SET sort_order = c.sort_order, updated_at = now()
           FROM unnest($4::uuid[], $5::int[]) AS c(id, sort_order)
          WHERE p.id = c.id AND p.user_id = $1 AND p.plan_date = $2
            AND p.meal_type_id = $3 AND p.status = 'planned'`,
        [
          ownerUserId,
          date,
          mealTypeId,
          planned.map((row) => row.id),
          planned.map((row) => row.sort_order),
        ]
      );
      updated += result.rowCount ?? 0;
    }
    if (updated !== positions.length) {
      await client.query('ROLLBACK');
      throw new MealOrderRowMissingError();
    }
    await client.query('COMMIT');
  } catch (error) {
    if (!(error instanceof MealOrderRowMissingError)) {
      await client.query('ROLLBACK').catch(() => undefined);
      log('error', 'setMealPositions failed:', error);
    }
    throw error;
  } finally {
    client.release();
  }
}

/** A top-level row of a logged diary meal, with what decides its place. */
export interface LoggedMealRow {
  kind: 'foodEntry' | 'foodEntryMeal';
  id: string;
  sort_order: number | null;
  entry_time: string | null;
  created_at: string | null;
}

/**
 * The logged rows of one diary meal: logged meals and the foods that are not
 * part of one (a logged meal's foods are not rows of their own).
 */
export async function getLoggedMealRows(
  userId: string,
  date: string,
  mealTypeId: string
): Promise<LoggedMealRow[]> {
  const client = await getClient(userId);
  try {
    const result = await client.query(
      `SELECT 'foodEntry' AS kind, id, sort_order,
              to_char(entry_time, 'HH24:MI:SS') AS entry_time, created_at
         FROM food_entries
        WHERE user_id = $1 AND entry_date = $2 AND meal_type_id = $3
          AND food_entry_meal_id IS NULL
       UNION ALL
       SELECT 'foodEntryMeal' AS kind, id, sort_order,
              to_char(entry_time, 'HH24:MI:SS') AS entry_time, created_at
         FROM food_entry_meals
        WHERE user_id = $1 AND entry_date = $2 AND meal_type_id = $3`,
      [userId, date, mealTypeId]
    );
    const rows = result.rows as {
      kind: 'foodEntry' | 'foodEntryMeal';
      id: string;
      sort_order: number | null;
      entry_time: string | null;
      created_at: Date | null;
    }[];
    return rows.map((row) => ({
      kind: row.kind,
      id: row.id,
      sort_order: row.sort_order === null ? null : Number(row.sort_order),
      entry_time: row.entry_time,
      created_at: row.created_at
        ? new Date(row.created_at).toISOString()
        : null,
    }));
  } finally {
    client.release();
  }
}

/**
 * Stores one row's place, whatever its state: used to give a one-off planned
 * item the place its entry took, so an undo puts it back there.
 */
export async function placeRow(
  userId: string,
  kind: 'foodEntry' | 'foodEntryMeal' | 'plannedItem',
  id: string,
  sortOrder: number
): Promise<void> {
  const table =
    kind === 'foodEntry'
      ? 'food_entries'
      : kind === 'foodEntryMeal'
        ? 'food_entry_meals'
        : 'planned_food_items';
  const client = await getClient(userId);
  try {
    await client.query(
      `UPDATE ${table} SET sort_order = $1 WHERE id = $2 AND user_id = $3`,
      [sortOrder, id, userId]
    );
  } finally {
    client.release();
  }
}
