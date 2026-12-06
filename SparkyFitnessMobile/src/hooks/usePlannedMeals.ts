import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  PlannedItemChanges,
  PlannedMealActionBody,
  PlannedMealItem,
} from '@workspace/shared';
import {
  addPlannedMeal,
  createPlannedFood,
  editPlanItem,
  updatePlannedFood,
  fetchPlannedMeals,
  restorePlannedMeal,
  skipPlannedMeal,
} from '../services/api/plannedMealsApi';
import { setMealOrder } from '../services/api/mealOrderApi';
import { invalidateFoodCache } from './invalidateFoodCache';
import { plannedMealsQueryKey, plannedMealsRootQueryKey } from './queryKeys';

const EMPTY_PLANNED: Awaited<ReturnType<typeof fetchPlannedMeals>> = [];

export function usePlannedMeals(date: string, options?: { enabled?: boolean }) {
  const query = useQuery({
    queryKey: plannedMealsQueryKey(date),
    queryFn: () => fetchPlannedMeals(date),
    enabled: options?.enabled ?? true,
  });

  return {
    plannedMeals: query.data ?? EMPTY_PLANNED,
    isLoading: query.isLoading,
  };
}

/** Adding, removing and undoing all change both the planned list and the day's diary. */
function usePlannedMealMutations(date: string) {
  const queryClient = useQueryClient();
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: plannedMealsRootQueryKey });
    invalidateFoodCache(queryClient, date);
  };

  const add = useMutation({
    mutationFn: (target: PlannedMealActionBody) => addPlannedMeal(target),
    onSuccess: refresh,
  });
  const skip = useMutation({
    mutationFn: (target: PlannedMealActionBody) => skipPlannedMeal(target),
    onSuccess: refresh,
  });
  const restore = useMutation({
    mutationFn: restorePlannedMeal,
    onSuccess: refresh,
  });

  // A one-off changes in place; a meal plan's item becomes a one-off copy for
  // this day only, and the plan stays as it is.
  const edit = useMutation({
    mutationFn: ({
      item,
      changes,
    }: {
      item: PlannedMealItem;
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
    onSuccess: (_item, { changes }) => {
      refresh();
      // A move to another day changes that day's lists too.
      if (changes.date) invalidateFoodCache(queryClient, changes.date);
    },
  });

  return {
    editPlannedItemAsync: edit.mutateAsync,
    addPlannedMealAsync: add.mutateAsync,
    skipPlannedMealAsync: skip.mutateAsync,
    restorePlannedMealAsync: restore.mutateAsync,
    isPending:
      add.isPending || skip.isPending || restore.isPending || edit.isPending,
  };
}

/** Plans one food on a day and meal outside any meal plan. */
function useCreatePlannedFood() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createPlannedFood,
    onSuccess: (_planned, body) => {
      void queryClient.invalidateQueries({
        queryKey: plannedMealsRootQueryKey,
      });
      invalidateFoodCache(queryClient, body.date);
    },
  });
}

/** Stores the order of one diary meal, logged and planned rows together. */
function useSetMealOrder(date: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: setMealOrder,
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: plannedMealsRootQueryKey,
      });
      invalidateFoodCache(queryClient, date);
    },
  });
}

export { usePlannedMealMutations, useCreatePlannedFood, useSetMealOrder };
