import express from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/authMiddleware.js';
import checkPermissionMiddleware from '../middleware/checkPermissionMiddleware.js';
import mealPlanTemplateService from '../services/mealPlanTemplateService.js';
import plannedMealService, {
  PlannedMealNotFoundError,
} from '../services/plannedMealService.js';
import { ValidationError } from '../utils/errors.js';
import {
  createPlannedFoodBodySchema,
  createPlannedMealBodySchema,
  editPlanItemBodySchema,
  updatePlannedFoodBodySchema,
  convertToPlannedBodySchema,
  plannedMealActionBodySchema,
  plannedMealRestoreBodySchema,
  plannedMealsQuerySchema,
} from '@workspace/shared';
const router = express.Router();
// --- Meal Plan Template Routes ---
/**
 * @swagger
 * /meal-plan-templates:
 *   post:
 *     summary: Create a new meal plan template
 *     tags: [Nutrition & Meals]
 *     description: Creates a new meal plan template for the authenticated user.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/MealPlanTemplate'
 *     responses:
 *       201:
 *         description: The meal plan template was created successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/MealPlanTemplate'
 *       403:
 *         description: User does not have permission to create a meal plan template.
 */
router.post('/', authenticate, async (req, res, next) => {
  try {
    const newPlan = await mealPlanTemplateService.createMealPlanTemplate(
      req.userId,
      req.body
    );
    res.status(201).json(newPlan);
  } catch (error) {
    next(error);
  }
});
/**
 * @swagger
 * /meal-plan-templates:
 *   get:
 *     summary: Get all meal plan templates for a user
 *     tags: [Nutrition & Meals]
 *     description: Retrieves all meal plan templates owned by the authenticated user.
 *     responses:
 *       200:
 *         description: A list of meal plan templates.
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/MealPlanTemplate'
 *       403:
 *         description: User does not have permission to access this resource.
 */
router.get('/', authenticate, async (req, res, next) => {
  try {
    const plans = await mealPlanTemplateService.getMealPlanTemplates(
      req.userId
    );
    res.status(200).json(plans);
  } catch (error) {
    next(error);
  }
});
/**
 * @swagger
 * /meal-plan-templates/{id}:
 *   put:
 *     summary: Update a meal plan template
 *     tags: [Nutrition & Meals]
 *     description: Updates an existing meal plan template.
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: The ID of the meal plan template to update.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/MealPlanTemplate'
 *     responses:
 *       200:
 *         description: The meal plan template was updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/MealPlanTemplate'
 *       403:
 *         description: User does not have permission to update this meal plan template.
 *       404:
 *         description: Meal plan template not found.
 */
router.put('/:id', authenticate, async (req, res, next) => {
  try {
    const updatedPlan = await mealPlanTemplateService.updateMealPlanTemplate(
      req.params.id,

      req.userId,
      req.body
    );
    res.status(200).json(updatedPlan);
  } catch (error) {
    next(error);
  }
});
/**
 * @swagger
 * /meal-plan-templates/{id}:
 *   delete:
 *     summary: Delete a meal plan template
 *     tags: [Nutrition & Meals]
 *     description: Deletes a specific meal plan template.
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: The ID of the meal plan template to delete.
 *     responses:
 *       204:
 *         description: Meal plan template deleted successfully.
 *       403:
 *         description: User does not have permission to delete this meal plan template.
 *       404:
 *         description: Meal plan template not found.
 */
router.delete('/:id', authenticate, async (req, res, next) => {
  try {
    const currentClientDate =
      typeof req.query.currentClientDate === 'string'
        ? req.query.currentClientDate
        : undefined;
    const deleted = await mealPlanTemplateService.deleteMealPlanTemplate(
      req.params.id,

      req.userId,
      currentClientDate
    );
    // The repository DELETE is RLS-scoped and returns the deleted row (or
    // undefined). A missing or not-owned id deletes nothing — return 404
    // instead of a misleading 204 that implies success.
    if (!deleted) {
      return res.status(404).json({ error: 'Meal plan template not found.' });
    }
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

/**
 * @swagger
 * /meal-plan-templates/{id}/duplicate:
 *   post:
 *     summary: Duplicate a meal plan template
 *     tags: [Nutrition & Meals]
 *     description: Clones an existing meal plan template and its assignments.
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: The ID of the meal plan template to duplicate.
 *     responses:
 *       201:
 *         description: The meal plan template was duplicated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/MealPlanTemplate'
 */
router.post('/:id/duplicate', authenticate, async (req, res, next) => {
  try {
    const { currentClientDate } = req.body || {};
    const newPlan = await mealPlanTemplateService.duplicateMealPlanTemplate(
      req.params.id,
      req.userId,
      currentClientDate
    );
    res.status(201).json(newPlan);
  } catch (error) {
    next(error);
  }
});

// --- Planned items ("show as planned" plans) ---

function sendPlannedMealError(
  error: unknown,
  res: express.Response,
  next: express.NextFunction
) {
  if (error instanceof PlannedMealNotFoundError) {
    res.status(404).json({ error: error.message });
  } else if (error instanceof ValidationError) {
    res.status(400).json({ error: error.message });
  } else {
    next(error);
  }
}

/**
 * @swagger
 * /meal-plan-templates/planned:
 *   get:
 *     summary: Planned items for a day
 *     tags: [Nutrition & Meals]
 *     description: >
 *       Items of active meal plans set to "show as planned" that fall on the
 *       given day and have not been added to the diary or skipped. They are
 *       not diary entries and are in no totals.
 *     parameters:
 *       - in: query
 *         name: date
 *         required: true
 *         schema:
 *           type: string
 *           format: date
 *     responses:
 *       200:
 *         description: The planned items for the day.
 *       400:
 *         description: Invalid date.
 */
router.get(
  '/planned',
  authenticate,
  checkPermissionMiddleware('diary'),
  async (req, res, next) => {
    const parsed = plannedMealsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request' });
      return;
    }
    try {
      res
        .status(200)
        .json(
          await plannedMealService.getPlannedMeals(req.userId, parsed.data.date)
        );
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /meal-plan-templates/planned/add:
 *   post:
 *     summary: Add a planned item to the diary
 *     tags: [Nutrition & Meals]
 *     description: Writes the diary entries for one planned item on one day and returns their ids (used to undo).
 *     responses:
 *       201:
 *         description: The entries that were created.
 *       404:
 *         description: The item is no longer planned for that day.
 */
router.post(
  '/planned/add',
  authenticate,
  checkPermissionMiddleware('diary'),
  async (req, res, next) => {
    const parsed = plannedMealActionBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request' });
      return;
    }
    try {
      res
        .status(201)
        .json(await plannedMealService.addPlannedMeal(req.userId, parsed.data));
    } catch (error) {
      sendPlannedMealError(error, res, next);
    }
  }
);

/**
 * @swagger
 * /meal-plan-templates/planned/skip:
 *   post:
 *     summary: Remove a planned item from one day
 *     tags: [Nutrition & Meals]
 *     description: The item does not come back for that day unless restored.
 *     responses:
 *       204:
 *         description: Skipped.
 *       404:
 *         description: The item is no longer planned for that day.
 */
router.post(
  '/planned/skip',
  authenticate,
  checkPermissionMiddleware('diary'),
  async (req, res, next) => {
    const parsed = plannedMealActionBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request' });
      return;
    }
    try {
      await plannedMealService.skipPlannedMeal(req.userId, parsed.data);
      res.status(204).send();
    } catch (error) {
      sendPlannedMealError(error, res, next);
    }
  }
);

/**
 * @swagger
 * /meal-plan-templates/planned/restore:
 *   post:
 *     summary: Undo adding or skipping a planned item
 *     tags: [Nutrition & Meals]
 *     description: >
 *       Removes the entries an add created (by id) and makes the item planned
 *       again for that day.
 *     responses:
 *       204:
 *         description: Restored.
 */
router.post(
  '/planned/restore',
  authenticate,
  checkPermissionMiddleware('diary'),
  async (req, res, next) => {
    const parsed = plannedMealRestoreBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request' });
      return;
    }
    try {
      await plannedMealService.restorePlannedMeal(req.userId, parsed.data);
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @swagger
 * /meal-plan-templates/planned/items:
 *   post:
 *     summary: Plan one food on a day, outside any meal plan
 *     tags: [Nutrition & Meals]
 *     description: >
 *       Creates a one-off planned item. It is listed with the day's other
 *       planned items (with a null template_id) and is in no total until it
 *       is added to the diary.
 *     responses:
 *       201:
 *         description: The planned item.
 *       400:
 *         description: Invalid request, unknown meal, or a serving that does not belong to the food.
 */
router.post(
  '/planned/items',
  authenticate,
  checkPermissionMiddleware('diary'),
  async (req, res, next) => {
    const parsed = createPlannedFoodBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request' });
      return;
    }
    try {
      res
        .status(201)
        .json(
          await plannedMealService.createPlannedFood(req.userId, parsed.data)
        );
    } catch (error) {
      sendPlannedMealError(error, res, next);
    }
  }
);

/**
 * @swagger
 * /meal-plan-templates/planned/meals:
 *   post:
 *     summary: Plan one saved meal on a day, outside any meal plan
 *     tags: [Nutrition & Meals]
 *     description: >
 *       Creates a one-off planned meal. It is listed with the day's other
 *       planned items (with a null template_id and item_type "meal") and is in
 *       no total until it is added to the diary, which logs the meal and its foods.
 *     responses:
 *       201:
 *         description: The planned item.
 *       400:
 *         description: Invalid request, unknown meal type, or unknown saved meal.
 */
router.post(
  '/planned/meals',
  authenticate,
  checkPermissionMiddleware('diary'),
  async (req, res, next) => {
    const parsed = createPlannedMealBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request' });
      return;
    }
    try {
      res
        .status(201)
        .json(
          await plannedMealService.createPlannedMeal(req.userId, parsed.data)
        );
    } catch (error) {
      sendPlannedMealError(error, res, next);
    }
  }
);

/**
 * @swagger
 * /meal-plan-templates/planned/from-diary:
 *   post:
 *     summary: Change logged diary rows back to planned
 *     tags: [Nutrition & Meals]
 *     description: >
 *       Each logged food or meal sent becomes a one-off planned item on the
 *       same day, meal and time, in the same place, and leaves the diary (and
 *       its totals). A logged meal is planned as its saved meal at the same
 *       portion, or as its foods when the saved meal is gone. Rows that cannot
 *       be planned (food no longer in the library, a food inside a logged
 *       meal, a drink counted as water) are left as they were and listed in
 *       skipped. Undo by adding the returned items to the diary.
 *     responses:
 *       200:
 *         description: The new planned items and the rows that were skipped.
 *       400:
 *         description: Invalid request body.
 */
router.post(
  '/planned/from-diary',
  authenticate,
  checkPermissionMiddleware('diary'),
  async (req, res, next) => {
    const parsed = convertToPlannedBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request' });
      return;
    }
    try {
      res.json(
        await plannedMealService.convertToPlanned(req.userId, parsed.data)
      );
    } catch (error) {
      sendPlannedMealError(error, res, next);
    }
  }
);

/**
 * @swagger
 * /meal-plan-templates/planned/plan-item:
 *   post:
 *     summary: Change a meal plan item for one day
 *     tags: [Nutrition & Meals]
 *     description: >
 *       Replaces a meal plan's item on one day with a one-off planned copy
 *       carrying the changes (amount, serving, meal, day, time). The plan
 *       itself and its other days are not changed. Returns the copy.
 *     responses:
 *       200:
 *         description: The one-off copy.
 *       400:
 *         description: Invalid request body.
 *       404:
 *         description: The item is no longer planned for that day.
 */
router.post(
  '/planned/plan-item',
  authenticate,
  checkPermissionMiddleware('diary'),
  async (req, res, next) => {
    const parsed = editPlanItemBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request' });
      return;
    }
    try {
      res
        .status(200)
        .json(await plannedMealService.editPlanItem(req.userId, parsed.data));
    } catch (error) {
      sendPlannedMealError(error, res, next);
    }
  }
);

/**
 * @swagger
 * /meal-plan-templates/planned/items/{id}:
 *   put:
 *     summary: Change a one-off planned food
 *     tags: [Nutrition & Meals]
 *     description: Changes the quantity, unit, serving or meal of an item that is still planned.
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: The updated planned item.
 *       404:
 *         description: The item is no longer planned.
 */
router.put(
  '/planned/items/:id',
  authenticate,
  checkPermissionMiddleware('diary'),
  async (req, res, next) => {
    const id = z.string().uuid().safeParse(req.params.id);
    const parsed = updatePlannedFoodBodySchema.safeParse(req.body);
    if (!id.success || !parsed.success) {
      res.status(400).json({ error: 'Invalid request' });
      return;
    }
    try {
      res
        .status(200)
        .json(
          await plannedMealService.updatePlannedFood(
            req.userId,
            id.data,
            parsed.data
          )
        );
    } catch (error) {
      sendPlannedMealError(error, res, next);
    }
  }
);

export default router;
