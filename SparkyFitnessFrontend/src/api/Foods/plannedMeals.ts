import type {
  ConvertToPlannedBody,
  ConvertToPlannedResponse,
  EditPlanItemBody,
  AddedPlannedMeal,
  CreatePlannedFoodBody,
  CreatePlannedMealBody,
  UpdatePlannedFoodBody,
  PlannedMealActionBody,
  PlannedMealItem,
  PlannedMealRestoreBody,
} from '@workspace/shared';
import { api } from '@/api/api';

export const getPlannedMeals = async (
  date: string
): Promise<PlannedMealItem[]> => {
  return await api.get('/meal-plan-templates/planned', { params: { date } });
};

export const addPlannedMeal = async (
  target: PlannedMealActionBody
): Promise<AddedPlannedMeal> => {
  return await api.post('/meal-plan-templates/planned/add', { body: target });
};

export const skipPlannedMeal = async (
  target: PlannedMealActionBody
): Promise<void> => {
  await api.post('/meal-plan-templates/planned/skip', { body: target });
};

export const restorePlannedMeal = async (
  target: Omit<
    PlannedMealRestoreBody,
    'food_entry_ids' | 'food_entry_meal_ids'
  > &
    Partial<
      Pick<PlannedMealRestoreBody, 'food_entry_ids' | 'food_entry_meal_ids'>
    >
): Promise<void> => {
  await api.post('/meal-plan-templates/planned/restore', {
    body: { food_entry_ids: [], food_entry_meal_ids: [], ...target },
  });
};

export const createPlannedFood = async (
  body: CreatePlannedFoodBody
): Promise<PlannedMealItem> => {
  return await api.post('/meal-plan-templates/planned/items', { body });
};

export const createPlannedMeal = async (
  body: CreatePlannedMealBody
): Promise<PlannedMealItem> => {
  return await api.post('/meal-plan-templates/planned/meals', { body });
};

/** Changes a meal plan's item for one day; returns the one-off copy. */
export const editPlanItem = async (
  body: EditPlanItemBody
): Promise<PlannedMealItem> => {
  return await api.post('/meal-plan-templates/planned/plan-item', { body });
};

export const updatePlannedFood = async (
  id: string,
  body: UpdatePlannedFoodBody
): Promise<PlannedMealItem> => {
  return await api.put(`/meal-plan-templates/planned/items/${id}`, { body });
};

/** Turns logged diary rows into one-off planned items in the same place. */
export const convertToPlanned = async (
  body: ConvertToPlannedBody
): Promise<ConvertToPlannedResponse> => {
  return await api.post('/meal-plan-templates/planned/from-diary', { body });
};
