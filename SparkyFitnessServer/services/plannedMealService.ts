import { dayOfWeek, sortMealRows } from '@workspace/shared';
import type {
  AddedPlannedMeal,
  ConvertToPlannedBody,
  ConvertToPlannedResponse,
  CreatePlannedFoodBody,
  CreatePlannedMealBody,
  EditPlanItemBody,
  PlannedItemChanges,
  PlannedMealActionBody,
  PlannedMealItem,
  PlannedMealRestoreBody,
  SetMealOrderBody,
  SetMealOrderResponse,
} from '@workspace/shared';
import { createFoodEntriesFromTemplate } from '../models/foodTemplate.js';
import { createFoodEntry } from '../models/foodEntry.js';
import { setFoodEntryTimes } from '../models/foodEntryTimeRepository.js';
import plannedFoodItemRepository from '../models/plannedFoodItemRepository.js';
import plannedMealRepository from '../models/plannedMealRepository.js';
import {
  MealOrderRowMissingError,
  getLoggedMealRows,
  placeRow,
  setMealPositions,
  type MealOrderPosition,
} from '../models/mealOrderRepository.js';
import { log } from '../config/logging.js';
import { clearUserTdeeCache } from './AdaptiveTdeeService.js';
import { ValidationError } from '../utils/errors.js';

export class PlannedMealNotFoundError extends Error {
  constructor() {
    super('That planned item is no longer on the plan.');
    this.name = 'PlannedMealNotFoundError';
  }
}

/**
 * What is planned on `day` and not yet added or skipped: items of "show as
 * planned" plans, then one-off foods the person planned on their own.
 */
async function getPlannedMeals(
  userId: string,
  day: string
): Promise<PlannedMealItem[]> {
  const [fromPlans, oneOffs] = await Promise.all([
    plannedMealRepository.getPlannedItemsForDay(userId, day, dayOfWeek(day)),
    plannedFoodItemRepository.getOpenItemsForDay(userId, day),
  ]);
  return [...fromPlans, ...oneOffs];
}

async function requirePlannedItem(
  userId: string,
  body: PlannedMealActionBody
): Promise<PlannedMealItem> {
  return (await requirePlannedItemOfDay(userId, body)).item;
}

/** The planned item, with everything else planned that day. */
async function requirePlannedItemOfDay(
  userId: string,
  { template_id, date, item_key }: PlannedMealActionBody
): Promise<{ item: PlannedMealItem; planned: PlannedMealItem[] }> {
  const items = await getPlannedMeals(userId, date);
  const item = items.find(
    (candidate) =>
      candidate.template_id === template_id && candidate.item_key === item_key
  );
  if (!item) throw new PlannedMealNotFoundError();
  return { item, planned: items };
}

/** A row of one diary meal as the diary orders it, logged or planned. */
type MealSlotRow =
  | {
      kind: 'foodEntry' | 'foodEntryMeal';
      id: string;
      sort_order: number | null;
      entry_time: string | null;
      created_at: string | null;
    }
  | { kind: 'planned'; item: PlannedMealItem };

/**
 * The meal's rows in the order the diary shows them, read before a planned
 * item is added so the entries it writes can take its place.
 */
async function mealRowsInOrder(
  userId: string,
  date: string,
  item: PlannedMealItem,
  planned: PlannedMealItem[]
): Promise<MealSlotRow[]> {
  const logged = await getLoggedMealRows(userId, date, item.meal_type_id);
  const rows: MealSlotRow[] = [
    ...logged,
    ...planned
      .filter((candidate) => candidate.meal_type_id === item.meal_type_id)
      .map((candidate): MealSlotRow => ({ kind: 'planned', item: candidate })),
  ];
  return sortMealRows(rows, (row) =>
    row.kind === 'planned'
      ? {
          sort_order: row.item.sort_order,
          entry_time: row.item.entry_time,
          planned: true,
        }
      : row
  );
}

const isSameItem = (a: PlannedMealItem, b: PlannedMealItem) =>
  a.template_id === b.template_id && a.item_key === b.item_key;

/**
 * Stores the meal's order with the new entries where the planned item was,
 * so adding never moves a row, whatever the time. Plan items keep no place
 * (they are worked out afresh each day), so they stay below the stored rows.
 * Best effort: the entries are already written, and a failure only means
 * they sort as before.
 */
async function placeInPlannedSlot(
  userId: string,
  date: string,
  item: PlannedMealItem,
  before: MealSlotRow[],
  added: { kind: 'foodEntry' | 'foodEntryMeal'; id: string }[]
): Promise<void> {
  const positions: MealOrderPosition[] = [];
  let slot: number | null = null;
  for (const row of before) {
    if (row.kind !== 'planned') {
      positions.push({
        kind: row.kind,
        id: row.id,
        sort_order: positions.length,
      });
    } else if (isSameItem(row.item, item)) {
      slot = positions.length;
      for (const entry of added) {
        positions.push({ ...entry, sort_order: positions.length });
      }
    } else if (row.item.template_id === null) {
      positions.push({
        kind: 'plannedItem',
        id: row.item.item_key,
        sort_order: positions.length,
      });
    }
  }
  if (slot === null) return;
  try {
    await setMealPositions(userId, userId, date, item.meal_type_id, positions);
    // A one-off keeps the place, so an undo puts it back where it was.
    if (item.template_id === null) {
      await placeRow(userId, 'plannedItem', item.item_key, slot);
    }
  } catch (error) {
    log('warn', 'Could not keep an added planned item in its place:', error);
  }
}

/** Logs a one-off planned food or meal in the diary and remembers what it wrote. */
async function addPlannedOneOff(
  userId: string,
  body: PlannedMealActionBody,
  listed: PlannedMealItem,
  before: MealSlotRow[]
): Promise<AddedPlannedMeal> {
  const item = await plannedFoodItemRepository.getById(userId, body.item_key);
  if (!item || item.status !== 'planned' || item.plan_date !== body.date) {
    throw new PlannedMealNotFoundError();
  }
  if (item.meal_id) {
    const written = await plannedFoodItemRepository.addMealToDiary(
      userId,
      item,
      item.entry_time ?? body.entry_time ?? null
    );
    if (!written) {
      throw new ValidationError('Nothing to add: the planned item is empty.');
    }
    await placeInPlannedSlot(userId, body.date, listed, before, [
      { kind: 'foodEntryMeal', id: written.foodEntryMealId },
    ]);
    clearUserTdeeCache(userId);
    return {
      food_entry_ids: written.foodEntryIds,
      food_entry_meal_ids: [written.foodEntryMealId],
    };
  }
  if (!item.food_id || !item.variant_id) throw new PlannedMealNotFoundError();
  const entry = await createFoodEntry(
    {
      user_id: userId,
      food_id: item.food_id,
      variant_id: item.variant_id,
      meal_type_id: item.meal_type_id,
      quantity: item.quantity,
      unit: item.unit,
      entry_date: item.plan_date,
      // The planned time when there is one, else when it was added.
      entry_time: item.entry_time ?? body.entry_time ?? null,
    },
    userId
  );
  try {
    await plannedFoodItemRepository.setStatus(
      userId,
      item.id,
      'added',
      entry.id
    );
  } catch (error) {
    // Without the record the item would show again next to what was just added.
    await plannedFoodItemRepository.deleteEntry(userId, entry.id);
    throw error;
  }
  // The entry takes the planned item's place in the meal.
  await placeInPlannedSlot(userId, body.date, listed, before, [
    { kind: 'foodEntry', id: entry.id },
  ]);
  clearUserTdeeCache(userId);
  return { food_entry_ids: [entry.id], food_entry_meal_ids: [] };
}

/** Writes the diary entries for one planned item, then remembers it was added. */
async function addPlannedMeal(
  userId: string,
  body: PlannedMealActionBody
): Promise<AddedPlannedMeal> {
  const { item, planned } = await requirePlannedItemOfDay(userId, body);
  const before = await mealRowsInOrder(userId, body.date, item, planned);

  if (body.template_id === null) {
    return addPlannedOneOff(userId, body, item, before);
  }

  const created = await createFoodEntriesFromTemplate(
    body.template_id,
    userId,
    body.date,
    { onlyDay: body.date, itemKey: body.item_key }
  );
  if (created.foodEntryIds.length === 0) {
    throw new ValidationError('Nothing to add: the planned item is empty.');
  }

  try {
    // Stamp when it was added, so the meal sorts by when it was really eaten.
    if (body.entry_time) {
      const entryTime = body.entry_time;
      await setFoodEntryTimes(userId, userId, [
        ...created.foodEntryMealIds.map((id) => ({
          kind: 'foodEntryMeal' as const,
          id,
          entry_time: entryTime,
        })),
        ...created.foodEntryIds.map((id) => ({
          kind: 'foodEntry' as const,
          id,
          entry_time: entryTime,
        })),
      ]);
    }
    await plannedMealRepository.recordOccurrence(
      userId,
      body.template_id,
      body.date,
      body.item_key,
      'added'
    );
  } catch (error) {
    // Without the record the item would show again next to what was just added.
    await plannedMealRepository.deleteCreatedEntries(
      userId,
      body.date,
      body.template_id,
      created.foodEntryIds,
      created.foodEntryMealIds
    );
    throw error;
  }

  // A meal is one row (its foods are inside it); a food is its own row.
  await placeInPlannedSlot(
    userId,
    body.date,
    item,
    before,
    created.foodEntryMealIds.length > 0
      ? created.foodEntryMealIds.map((id) => ({
          kind: 'foodEntryMeal' as const,
          id,
        }))
      : created.foodEntryIds.map((id) => ({ kind: 'foodEntry' as const, id }))
  );
  clearUserTdeeCache(userId);
  return {
    food_entry_ids: created.foodEntryIds,
    food_entry_meal_ids: created.foodEntryMealIds,
  };
}

/** Removes the item from this day for good; it can be put back with restore. */
async function skipPlannedMeal(
  userId: string,
  body: PlannedMealActionBody
): Promise<void> {
  await requirePlannedItem(userId, body);
  if (body.template_id === null) {
    await plannedFoodItemRepository.setStatus(userId, body.item_key, 'skipped');
    return;
  }
  await plannedMealRepository.recordOccurrence(
    userId,
    body.template_id,
    body.date,
    body.item_key,
    'skipped'
  );
}

/**
 * Undo for add and skip. Removes only what an add just wrote (by id), then
 * forgets the add or skip so the item is planned again.
 */
async function restorePlannedMeal(
  userId: string,
  body: PlannedMealRestoreBody
): Promise<void> {
  if (body.template_id === null) {
    // Only the entry this item's own add recorded is removed, never ids from the request.
    const item = await plannedFoodItemRepository.getById(userId, body.item_key);
    if (!item || item.plan_date !== body.date)
      throw new PlannedMealNotFoundError();
    await plannedFoodItemRepository.restore(userId, item.id);
    clearUserTdeeCache(userId);
    return;
  }
  if (body.food_entry_ids.length > 0 || body.food_entry_meal_ids.length > 0) {
    await plannedMealRepository.deleteCreatedEntries(
      userId,
      body.date,
      body.template_id,
      body.food_entry_ids,
      body.food_entry_meal_ids
    );
    clearUserTdeeCache(userId);
  }
  await plannedMealRepository.removeOccurrence(
    userId,
    body.template_id,
    body.date,
    body.item_key
  );
}

/** Plans one food on one day and meal, outside any meal plan. */
async function createPlannedFood(
  userId: string,
  body: CreatePlannedFoodBody
): Promise<PlannedMealItem> {
  await assertUsable(userId, body.meal_type_id, body.food_id, body.variant_id);
  const record = await plannedFoodItemRepository.create(userId, body);
  return requireOneOff(userId, record.id, record.plan_date);
}

/** Plans one saved meal on one day and meal, outside any meal plan. */
async function createPlannedMeal(
  userId: string,
  body: CreatePlannedMealBody
): Promise<PlannedMealItem> {
  if (
    !(await plannedFoodItemRepository.mealTypeExists(userId, body.meal_type_id))
  ) {
    throw new ValidationError('Unknown meal.');
  }
  if (!(await plannedFoodItemRepository.mealExists(userId, body.meal_id))) {
    throw new ValidationError('That saved meal could not be found.');
  }
  const record = await plannedFoodItemRepository.createMeal(userId, body);
  return requireOneOff(userId, record.id, record.plan_date);
}

/** Changes the amount, serving, meal, day or time of a still-planned one-off food or meal. */
async function updatePlannedFood(
  userId: string,
  id: string,
  patch: PlannedItemChanges
): Promise<PlannedMealItem> {
  const current = await plannedFoodItemRepository.getById(userId, id);
  if (!current || current.status !== 'planned') {
    throw new PlannedMealNotFoundError();
  }
  if (current.meal_id) {
    if (patch.variant_id) {
      throw new ValidationError('A saved meal has no serving to change.');
    }
    if (
      patch.meal_type_id &&
      !(await plannedFoodItemRepository.mealTypeExists(
        userId,
        patch.meal_type_id
      ))
    ) {
      throw new ValidationError('Unknown meal.');
    }
  } else {
    await assertUsable(
      userId,
      patch.meal_type_id ?? current.meal_type_id,
      current.food_id ?? '',
      patch.variant_id ?? current.variant_id ?? ''
    );
  }
  const updated = await plannedFoodItemRepository.update(userId, id, patch);
  if (!updated) throw new PlannedMealNotFoundError();
  return requireOneOff(userId, updated.id, updated.plan_date);
}

/**
 * Changes a meal plan's item on one day only: the item is replaced on that
 * day by a one-off copy with the changes, and the plan is left alone.
 */
async function editPlanItem(
  userId: string,
  body: EditPlanItemBody
): Promise<PlannedMealItem> {
  const item = await requirePlannedItem(userId, body);
  const { changes } = body;
  const mealTypeId = changes.meal_type_id ?? item.meal_type_id;
  if (item.meal_id) {
    if (changes.variant_id) {
      throw new ValidationError('A saved meal has no serving to change.');
    }
    if (!(await plannedFoodItemRepository.mealTypeExists(userId, mealTypeId))) {
      throw new ValidationError('Unknown meal.');
    }
  } else {
    await assertUsable(
      userId,
      mealTypeId,
      item.food_id ?? '',
      changes.variant_id ?? item.variant_id ?? ''
    );
  }
  const record = await plannedFoodItemRepository.replacePlanItemWithCopy(
    userId,
    { templateId: body.template_id, date: body.date, itemKey: body.item_key },
    {
      plan_date: changes.date ?? body.date,
      meal_type_id: mealTypeId,
      food_id: item.meal_id ? null : item.food_id,
      variant_id: item.meal_id ? null : (changes.variant_id ?? item.variant_id),
      meal_id: item.meal_id,
      quantity: changes.quantity ?? item.quantity,
      unit: changes.unit ?? item.unit,
      entry_time: changes.entry_time ?? null,
      sort_order: null,
    }
  );
  if (!record) throw new PlannedMealNotFoundError();
  return requireOneOff(userId, record.id, record.plan_date);
}

const planItemIdentity = (templateId: string, itemKey: string) =>
  `${templateId}|${itemKey}`;

/**
 * Stores the order of one diary meal, logged and planned rows together.
 * Plan items at the bottom that are still in plan order keep no place (they
 * already sort there); a plan item moved anywhere else becomes a one-off copy
 * in that place, since plan items are worked out afresh each day.
 */
async function setMealOrder(
  ownerUserId: string,
  actingUserId: string,
  body: SetMealOrderBody
): Promise<SetMealOrderResponse> {
  const { rows } = body;
  const planned = await getPlannedMeals(ownerUserId, body.date);
  const planItems = new Map<string, { item: PlannedMealItem; index: number }>();
  planned.forEach((item, index) => {
    if (item.template_id !== null) {
      planItems.set(planItemIdentity(item.template_id, item.item_key), {
        item,
        index,
      });
    }
  });
  const planItemFor = (row: SetMealOrderBody['rows'][number]) => {
    if (row.kind !== 'planItem') return null;
    const found = planItems.get(
      planItemIdentity(row.template_id, row.item_key)
    );
    if (!found || found.item.meal_type_id !== body.meal_type_id) {
      throw new MealOrderRowMissingError();
    }
    return found;
  };

  // Trailing plan items still in plan order need no stored place.
  let placedCount = rows.length;
  let nextIndex = Number.POSITIVE_INFINITY;
  for (let i = rows.length - 1; i >= 0; i--) {
    const found = planItemFor(rows[i]!);
    if (!found || found.index >= nextIndex) break;
    nextIndex = found.index;
    placedCount = i;
  }

  const positions: MealOrderPosition[] = [];
  const copies: { row: number; item: PlannedMealItem }[] = [];
  rows.slice(0, placedCount).forEach((row, index) => {
    const found = planItemFor(row);
    if (found) copies.push({ row: index, item: found.item });
    else if (row.kind !== 'planItem') {
      positions.push({ kind: row.kind, id: row.id, sort_order: index });
    }
  });

  // Logged and one-off rows first: if one is gone, no copy is made.
  if (positions.length > 0) {
    await setMealPositions(
      ownerUserId,
      actingUserId,
      body.date,
      body.meal_type_id,
      positions
    );
  }

  const replaced: SetMealOrderResponse['replaced'] = [];
  for (const { row, item } of copies) {
    const templateId = item.template_id as string;
    const record = await plannedFoodItemRepository.replacePlanItemWithCopy(
      ownerUserId,
      { templateId, date: body.date, itemKey: item.item_key },
      {
        plan_date: body.date,
        meal_type_id: item.meal_type_id,
        food_id: item.food_id,
        variant_id: item.variant_id,
        meal_id: item.meal_id,
        quantity: item.quantity,
        unit: item.unit,
        entry_time: null,
        sort_order: row,
      }
    );
    if (!record) throw new MealOrderRowMissingError();
    replaced.push({
      template_id: templateId,
      item_key: item.item_key,
      id: record.id,
    });
  }
  return { replaced };
}

/**
 * Turns logged diary rows into one-off planned items on the same day, meal,
 * time and place (for example a meal copied from yesterday that is still to
 * be eaten). Rows that cannot be planned stay in the diary and are listed.
 */
async function convertToPlanned(
  userId: string,
  body: ConvertToPlannedBody
): Promise<ConvertToPlannedResponse> {
  const { created, skipped } =
    await plannedFoodItemRepository.convertDiaryRowsToPlanned(
      userId,
      body.rows
    );
  if (created.length > 0) clearUserTdeeCache(userId);
  const days = [...new Set(created.map((entry) => entry.date))];
  const open = new Map<string, PlannedMealItem>();
  for (const day of days) {
    for (const item of await plannedFoodItemRepository.getOpenItemsForDay(
      userId,
      day
    )) {
      open.set(item.item_key, item);
    }
  }
  return {
    planned: created.flatMap(({ ids }) =>
      ids.flatMap((id) => {
        const item = open.get(id);
        return item ? [item] : [];
      })
    ),
    skipped: skipped.map(({ row, reason }) => ({ ...row, reason })),
  };
}

async function assertUsable(
  userId: string,
  mealTypeId: string,
  foodId: string,
  variantId: string
): Promise<void> {
  if (!(await plannedFoodItemRepository.mealTypeExists(userId, mealTypeId))) {
    throw new ValidationError('Unknown meal.');
  }
  if (
    !(await plannedFoodItemRepository.variantBelongsToFood(
      userId,
      foodId,
      variantId
    ))
  ) {
    throw new ValidationError('That serving does not belong to this food.');
  }
}

async function requireOneOff(
  userId: string,
  id: string,
  day: string
): Promise<PlannedMealItem> {
  const items = await plannedFoodItemRepository.getOpenItemsForDay(userId, day);
  const item = items.find((candidate) => candidate.item_key === id);
  if (!item) throw new PlannedMealNotFoundError();
  return item;
}

export {
  getPlannedMeals,
  addPlannedMeal,
  skipPlannedMeal,
  restorePlannedMeal,
  createPlannedFood,
  createPlannedMeal,
  updatePlannedFood,
  editPlanItem,
  setMealOrder,
  convertToPlanned,
};
export default {
  getPlannedMeals,
  addPlannedMeal,
  skipPlannedMeal,
  restorePlannedMeal,
  createPlannedFood,
  createPlannedMeal,
  updatePlannedFood,
  editPlanItem,
  setMealOrder,
  convertToPlanned,
};
