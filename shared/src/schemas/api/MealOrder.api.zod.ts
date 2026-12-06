import { z } from 'zod';
import { isDayString } from '../../utils/timezone.ts';

// The stored order of one diary meal. Logged foods, logged meals and planned
// items share one order, so a planned item can sit between logged ones.
// Moving a row only changes positions; nobody's time changes.

const uuid = z.string().uuid();

export const mealOrderRowSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('foodEntry'), id: uuid }).strict(),
  z.object({ kind: z.literal('foodEntryMeal'), id: uuid }).strict(),
  /** A one-off planned food or meal (`item_key` of a planned item with no plan). */
  z.object({ kind: z.literal('plannedItem'), id: uuid }).strict(),
  /**
   * An item of a meal plan on this day. Plan items are worked out from the
   * plan each day, so one that needs a stored place becomes a one-off copy.
   */
  z
    .object({
      kind: z.literal('planItem'),
      template_id: uuid,
      item_key: z.string().min(1).max(200),
    })
    .strict(),
]);

export type MealOrderRow = z.infer<typeof mealOrderRowSchema>;

/** A stable key for a row, the same on server and clients. */
export function mealOrderRowKey(row: MealOrderRow): string {
  return row.kind === 'planItem'
    ? `planItem:${row.template_id}:${row.item_key}`
    : `${row.kind}:${row.id}`;
}

export const setMealOrderBodySchema = z
  .object({
    date: z.string().refine(isDayString, { message: 'Expected YYYY-MM-DD' }),
    meal_type_id: uuid,
    /** Every row of the meal, top to bottom. */
    rows: z.array(mealOrderRowSchema).min(1).max(200),
  })
  .strict()
  .superRefine((body, context) => {
    const seen = new Set<string>();
    body.rows.forEach((row, index) => {
      const key = mealOrderRowKey(row);
      if (seen.has(key)) {
        context.addIssue({
          code: 'custom',
          path: ['rows', index],
          message: 'Each row may appear only once.',
        });
      }
      seen.add(key);
    });
  });

export type SetMealOrderBody = z.infer<typeof setMealOrderBodySchema>;

export const setMealOrderResponseSchema = z.object({
  /** Plan items that became one-off copies, so an undo can name the copy. */
  replaced: z.array(
    z.object({
      template_id: uuid,
      item_key: z.string(),
      id: uuid,
    })
  ),
});

export type SetMealOrderResponse = z.infer<typeof setMealOrderResponseSchema>;
