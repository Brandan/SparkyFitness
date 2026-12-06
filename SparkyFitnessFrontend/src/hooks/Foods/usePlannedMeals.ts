import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type {
  PlannedItemChanges,
  PlannedMealItem,
  PlannedMealActionBody,
} from '@workspace/shared';
import {
  addPlannedMeal,
  createPlannedFood,
  createPlannedMeal,
  updatePlannedFood,
  editPlanItem,
  getPlannedMeals,
  restorePlannedMeal,
  skipPlannedMeal,
} from '@/api/Foods/plannedMeals';
import { plannedMealKeys } from '@/api/keys/meals';
import { useDiaryInvalidation } from '@/hooks/useInvalidateKeys';

export const usePlannedMeals = (date: string) => {
  const { t } = useTranslation();
  return useQuery({
    queryKey: plannedMealKeys.byDate(date),
    queryFn: () => getPlannedMeals(date),
    enabled: !!date,
    meta: {
      errorMessage: t(
        'plannedMeals.loadError',
        'Failed to load planned meals.'
      ),
    },
  });
};

export const useAddPlannedMealMutation = () => {
  const { t } = useTranslation();
  const invalidateDiary = useDiaryInvalidation();
  return useMutation({
    mutationFn: (target: PlannedMealActionBody) => addPlannedMeal(target),
    onSuccess: invalidateDiary,
    meta: {
      errorMessage: t(
        'plannedMeals.addError',
        'Could not add the planned meal to your diary.'
      ),
    },
  });
};

export const useSkipPlannedMealMutation = () => {
  const { t } = useTranslation();
  const invalidateDiary = useDiaryInvalidation();
  return useMutation({
    mutationFn: (target: PlannedMealActionBody) => skipPlannedMeal(target),
    onSuccess: invalidateDiary,
    meta: {
      errorMessage: t(
        'plannedMeals.skipError',
        'Could not remove the planned meal.'
      ),
    },
  });
};

export const useRestorePlannedMealMutation = () => {
  const { t } = useTranslation();
  const invalidateDiary = useDiaryInvalidation();
  return useMutation({
    mutationFn: restorePlannedMeal,
    onSuccess: invalidateDiary,
    meta: {
      errorMessage: t('plannedMeals.undoError', 'Could not undo that.'),
    },
  });
};

export const useCreatePlannedFoodMutation = () => {
  const { t } = useTranslation();
  const invalidateDiary = useDiaryInvalidation();
  return useMutation({
    mutationFn: createPlannedFood,
    onSuccess: invalidateDiary,
    meta: {
      errorMessage: t(
        'plannedMeals.planFoodError',
        'Could not plan that food.'
      ),
    },
  });
};

export const useCreatePlannedMealMutation = () => {
  const { t } = useTranslation();
  const invalidateDiary = useDiaryInvalidation();
  return useMutation({
    mutationFn: createPlannedMeal,
    onSuccess: invalidateDiary,
    meta: {
      errorMessage: t(
        'plannedMeals.planMealError',
        'Could not plan that meal.'
      ),
    },
  });
};

/**
 * Changes a planned item: a one-off directly, a meal plan's item for that day
 * only (it becomes a one-off copy; the plan stays as it is).
 */
export const useEditPlannedItemMutation = () => {
  const { t } = useTranslation();
  const invalidateDiary = useDiaryInvalidation();
  return useMutation({
    mutationFn: ({
      item,
      date,
      changes,
    }: {
      item: PlannedMealItem;
      date: string;
      changes: PlannedItemChanges;
    }) =>
      item.template_id === null
        ? updatePlannedFood(item.item_key, changes)
        : editPlanItem({
            template_id: item.template_id,
            date,
            item_key: item.item_key,
            changes,
          }),
    onSuccess: invalidateDiary,
    meta: {
      errorMessage: t(
        'plannedMeals.updateError',
        'Could not change the planned food.'
      ),
    },
  });
};
