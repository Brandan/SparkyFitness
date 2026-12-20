import { z } from 'zod';

// A person's own order of their meals (Breakfast, Lunch, Dinner, Snacks and
// any of their own), defaults included. Sent top to bottom; the order is the
// person's alone and never moves a default meal for anyone else.

/** More meals than anyone has; a cap so one request stays small. */
export const MEAL_TYPE_ORDER_MAX = 100;

export const setMealTypeOrderBodySchema = z
  .object({
    ids: z.array(z.string().uuid()).min(1).max(MEAL_TYPE_ORDER_MAX),
  })
  .strict()
  .refine((body) => new Set(body.ids).size === body.ids.length, {
    message: 'Each meal type can appear only once',
    path: ['ids'],
  });

export type SetMealTypeOrderBody = z.infer<typeof setMealTypeOrderBodySchema>;
