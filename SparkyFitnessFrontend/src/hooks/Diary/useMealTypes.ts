import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  createMealType,
  deleteMealType,
  getMealTypeDeletionImpact,
  getMealTypes,
  setMealTypeOrder,
  updateMealType,
} from '@/api/Diary/mealTypeService';
import type { DeleteMealTypeOptions } from '@/api/Diary/mealTypeService';
// Re-exported so components can type these without importing from @/api
// directly, which the no-restricted-imports rule reserves for hooks.
export type {
  DeleteMealTypeOptions,
  MealTypeDeleteMode,
  MealTypeDeletionImpact,
} from '@/api/Diary/mealTypeService';
import {
  foodEntryKeys,
  foodEntryMealKeys,
  mealTypeKeys,
} from '@/api/keys/diary';
import { createMealFromDiary } from '@/api/Foods/meals';
import { mealKeys, mealPlanKeys } from '@/api/keys/meals';
import type { MealTypeDefinition } from '@/types/diary';

export const useMealTypes = () => {
  const { t } = useTranslation();
  return useQuery({
    queryKey: mealTypeKeys.lists(),
    queryFn: getMealTypes,
    meta: {
      errorMessage: t(
        'mealTypeManager.loadError',
        'Failed to load meal categories.'
      ),
    },
  });
};
export const useCreateMealTypeMutation = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation({
    mutationFn: createMealType,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: mealTypeKeys.lists() });
    },
    meta: {
      successMessage: t('mealTypeManager.addSuccess', 'Meal category added.'),
      errorMessage: t('common.error', 'An error occurred'),
    },
  });
};

export const useUpdateMealTypeMutation = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: {
        name?: string;
        sort_order?: number;
        is_visible?: boolean;
        show_in_quick_log?: boolean;
        default_time?: string | null;
      };
    }) => updateMealType(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: mealTypeKeys.lists() });
    },
    meta: {
      successMessage: t(
        'mealTypeManager.updateSuccess',
        'Meal category updated.'
      ),
      errorMessage: t('common.error', 'An error occurred'),
    },
  });
};

/**
 * Saves the person's own meal order (defaults included). The list on screen
 * moves at once; a failed save puts it back and the error toast explains.
 */
export const useSetMealTypeOrderMutation = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation({
    mutationFn: (ids: string[]) => setMealTypeOrder(ids),
    // One save at a time, so a quick second drag never lands first.
    scope: { id: 'meal-type-order' },
    onMutate: async (ids: string[]) => {
      await queryClient.cancelQueries({ queryKey: mealTypeKeys.lists() });
      const previous = queryClient.getQueryData<MealTypeDefinition[]>(
        mealTypeKeys.lists()
      );
      if (previous) {
        const byId = new Map(previous.map((mt) => [mt.id, mt]));
        const ordered = ids
          .map((id) => byId.get(id))
          .filter((mt): mt is MealTypeDefinition => !!mt);
        const rest = previous.filter((mt) => !ids.includes(mt.id));
        queryClient.setQueryData<MealTypeDefinition[]>(
          mealTypeKeys.lists(),
          [...ordered, ...rest].map((mt, index) => ({
            ...mt,
            sort_order: (index + 1) * 10,
          }))
        );
      }
      return { previous };
    },
    onError: (_error, _ids, context) => {
      if (context?.previous) {
        queryClient.setQueryData(mealTypeKeys.lists(), context.previous);
      }
    },
    onSuccess: (mealTypes) => {
      queryClient.setQueryData(mealTypeKeys.lists(), mealTypes);
    },
    onSettled: () => {
      // Diary rows, plans and reports are listed by meal, in this order.
      queryClient.invalidateQueries({ queryKey: mealTypeKeys.all });
      queryClient.invalidateQueries({ queryKey: foodEntryKeys.all });
      queryClient.invalidateQueries({ queryKey: foodEntryMealKeys.all });
      queryClient.invalidateQueries({ queryKey: mealPlanKeys.all });
    },
    meta: {
      errorMessage: t(
        'mealTypeManager.reorderError',
        'Could not save the new meal order.'
      ),
    },
  });
};

// Not a hook, so it cannot call useTranslation itself: the caller passes an
// already-translated message for the global query error handler to surface.
export const mealTypeDeletionImpactOptions = (
  mealTypeId: string | null,
  errorMessage: string
) => ({
  queryKey: mealTypeId
    ? mealTypeKeys.impact(mealTypeId)
    : (['mealTypes', 'impact', 'disabled'] as const),
  queryFn: () => getMealTypeDeletionImpact(mealTypeId!),
  enabled: !!mealTypeId,
  staleTime: 0,
  meta: { errorMessage },
});

export const useDeleteMealTypeMutation = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation({
    mutationFn: ({ id, ...options }: { id: string } & DeleteMealTypeOptions) =>
      deleteMealType(id, options),
    onSuccess: () => {
      // A reassign or force delete rewrites diary and plan rows, not just the
      // meal type list, so every view built on those must be refetched.
      queryClient.invalidateQueries({ queryKey: mealTypeKeys.all });
      queryClient.invalidateQueries({ queryKey: foodEntryKeys.all });
      queryClient.invalidateQueries({ queryKey: foodEntryMealKeys.all });
      queryClient.invalidateQueries({ queryKey: mealPlanKeys.all });
    },
    meta: {
      successMessage: t(
        'mealTypeManager.deleteSuccess',
        'Meal category deleted.'
      ),
      errorMessage: t('common.error', 'Failed to delete.'),
    },
  });
};
export const useCreateMealFromDiaryMutation = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation({
    mutationFn: ({
      date,
      mealType,
      mealName,
      description,
      isPublic,
    }: {
      date: string;
      mealType: string;
      mealName: string;
      description: string | null;
      isPublic: boolean;
    }) => createMealFromDiary(date, mealType, mealName, description, isPublic),
    onSuccess: () => {
      return queryClient.invalidateQueries({
        queryKey: mealKeys.all,
      });
    },
    meta: {
      errorMessage: t(
        'mealCreation.failedToCreateMeal',
        'Failed to create meal from diary entries.'
      ),
      successMessage: t(
        'mealCreation.mealCreatedSuccessfully',
        'Meal created successfully from diary entries.'
      ),
    },
  });
};
