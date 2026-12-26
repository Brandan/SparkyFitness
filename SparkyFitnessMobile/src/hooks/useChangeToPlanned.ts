import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import Toast from 'react-native-toast-message';
import type {
  ConvertToPlannedBody,
  ConvertToPlannedResponse,
  ConvertToPlannedSkipReason,
} from '@workspace/shared';
import {
  addPlannedMeal,
  convertToPlanned,
} from '../services/api/plannedMealsApi';
import { invalidateFoodCache } from './invalidateFoodCache';
import { plannedMealsRootQueryKey } from './queryKeys';

type DiaryRow = ConvertToPlannedBody['rows'][number];

/**
 * Changes logged diary rows (one food, one logged meal, or a whole meal) to
 * planned items on the same day and meal, with an Undo that logs them again.
 */
export function useChangeToPlanned(date: string) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: plannedMealsRootQueryKey });
    invalidateFoodCache(queryClient, date);
  };

  const convert = useMutation({
    mutationFn: (rows: DiaryRow[]) => convertToPlanned({ rows }),
    onSuccess: refresh,
  });

  const undo = useMutation({
    mutationFn: async (result: ConvertToPlannedResponse) => {
      for (const item of result.planned) {
        await addPlannedMeal({
          template_id: null,
          date,
          item_key: item.item_key,
        });
      }
    },
    onSettled: refresh,
    onError: () =>
      Toast.show({
        type: 'error',
        text1: t('plannedMeals.undoError', {
          defaultValue: 'Could not undo that.',
        }),
      }),
  });

  const reasonText = (reason: ConvertToPlannedSkipReason) => {
    switch (reason) {
      case 'food_missing':
        return t('plannedMeals.skipReason.foodMissing', {
          defaultValue: 'Its food is no longer in your library.',
        });
      case 'linked_water':
        return t('plannedMeals.skipReason.linkedWater', {
          defaultValue: 'It was logged as a drink and counts as water.',
        });
      case 'in_meal':
        return t('plannedMeals.skipReason.inMeal', {
          defaultValue: 'It is part of a logged meal. Change the meal instead.',
        });
      case 'empty':
        return t('plannedMeals.skipReason.empty', {
          defaultValue: 'The meal has no foods to plan.',
        });
      default:
        return t('plannedMeals.skipReason.notFound', {
          defaultValue: 'It is no longer in your diary.',
        });
    }
  };

  /**
   * `name` names a single row in the toast; leave it out for several.
   * Resolves true when at least one row became planned.
   */
  const changeToPlanned = async (
    rows: DiaryRow[],
    name?: string
  ): Promise<boolean> => {
    if (rows.length === 0 || convert.isPending) return false;
    let result: ConvertToPlannedResponse;
    try {
      result = await convert.mutateAsync(rows);
    } catch {
      Toast.show({
        type: 'error',
        text1: t('plannedMeals.changeToPlannedError', {
          defaultValue: 'Could not change that to planned.',
        }),
      });
      return false;
    }
    const changed = rows.length - result.skipped.length;
    const firstSkip = result.skipped[0];
    if (changed === 0 || !result.planned.length) {
      Toast.show({
        type: 'error',
        text1: name
          ? t('plannedMeals.couldNotPlanName', {
              name,
              defaultValue: "Couldn't plan {{name}}",
            })
          : t('plannedMeals.couldNotPlanAny', {
              defaultValue: "Couldn't plan these items",
            }),
        text2: firstSkip ? reasonText(firstSkip.reason) : undefined,
      });
      return false;
    }
    Toast.show({
      type: 'info',
      text1:
        name && rows.length === 1
          ? t('plannedMeals.changedToPlanned', {
              name,
              defaultValue: '{{name}} is now planned',
            })
          : t('plannedMeals.changedToPlannedCount', {
              count: changed,
              defaultValue: '{{count}} items are now planned',
              defaultValue_one: '{{count}} item is now planned',
              defaultValue_other: '{{count}} items are now planned',
            }),
      text2: firstSkip
        ? t('plannedMeals.changedSomeSkipped', {
            count: result.skipped.length,
            reason: reasonText(firstSkip.reason),
            defaultValue: '{{count}} stayed logged: {{reason}}',
            defaultValue_one: '{{count}} stayed logged: {{reason}}',
            defaultValue_other: '{{count}} stayed logged: {{reason}}',
          })
        : undefined,
      visibilityTime: 6000,
      props: {
        action: {
          label: t('plannedMeals.undo', { defaultValue: 'Undo' }),
          onPress: () => {
            Toast.hide();
            undo.mutate(result);
          },
        },
      },
    });
    return true;
  };

  return { changeToPlanned, isChanging: convert.isPending };
}
