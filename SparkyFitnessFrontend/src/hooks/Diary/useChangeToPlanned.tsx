import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type {
  ConvertToPlannedBody,
  ConvertToPlannedResponse,
  ConvertToPlannedSkipReason,
} from '@workspace/shared';
import { ToastAction } from '@/components/ui/toast';
import { toast } from '@/hooks/use-toast';
import { addPlannedMeal, convertToPlanned } from '@/api/Foods/plannedMeals';
import { useDiaryInvalidation } from '@/hooks/useInvalidateKeys';

type DiaryRow = ConvertToPlannedBody['rows'][number];

/**
 * Changes logged diary rows (one food, one logged meal, or a whole meal card)
 * to planned items on the same day and meal, with an Undo that logs them again.
 */
export function useChangeToPlanned(date: string) {
  const { t } = useTranslation();
  const invalidateDiary = useDiaryInvalidation();

  const convert = useMutation({
    mutationFn: (rows: DiaryRow[]) => convertToPlanned({ rows }),
    onSuccess: invalidateDiary,
    meta: {
      errorMessage: t(
        'plannedMeals.changeToPlannedError',
        'Could not change that to planned.'
      ),
    },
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
    onSettled: invalidateDiary,
    meta: {
      errorMessage: t('plannedMeals.undoError', 'Could not undo that.'),
    },
  });

  const reasonText = (reason: ConvertToPlannedSkipReason) => {
    switch (reason) {
      case 'food_missing':
        return t(
          'plannedMeals.skipReason.foodMissing',
          'Its food is no longer in your library.'
        );
      case 'linked_water':
        return t(
          'plannedMeals.skipReason.linkedWater',
          'It was logged as a drink and counts as water.'
        );
      case 'in_meal':
        return t(
          'plannedMeals.skipReason.inMeal',
          'It is part of a logged meal. Change the meal instead.'
        );
      case 'empty':
        return t(
          'plannedMeals.skipReason.empty',
          'The meal has no foods to plan.'
        );
      default:
        return t(
          'plannedMeals.skipReason.notFound',
          'It is no longer in your diary.'
        );
    }
  };

  /** `name` names a single row in the toast; leave it out for several. */
  const changeToPlanned = async (rows: DiaryRow[], name?: string) => {
    if (rows.length === 0) return;
    let result: ConvertToPlannedResponse;
    try {
      result = await convert.mutateAsync(rows);
    } catch {
      return; // The mutation's error toast already said so.
    }
    const changed = rows.length - result.skipped.length;
    if (changed === 0) {
      toast({
        title: name
          ? t('plannedMeals.couldNotPlanName', "Couldn't plan {{name}}", {
              name,
            })
          : t('plannedMeals.couldNotPlanAny', "Couldn't plan these items"),
        description: reasonText(result.skipped[0]!.reason),
        variant: 'destructive',
      });
      return;
    }
    toast({
      title:
        name && rows.length === 1
          ? t('plannedMeals.changedToPlanned', '{{name}} is now planned', {
              name,
            })
          : t('plannedMeals.changedToPlannedCount', {
              count: changed,
              defaultValue: '{{count}} items are now planned',
              defaultValue_one: '{{count}} item is now planned',
              defaultValue_other: '{{count}} items are now planned',
            }),
      description:
        result.skipped.length > 0
          ? t('plannedMeals.changedSomeSkipped', {
              count: result.skipped.length,
              reason: reasonText(result.skipped[0]!.reason),
              defaultValue: '{{count}} stayed logged: {{reason}}',
              defaultValue_one: '{{count}} stayed logged: {{reason}}',
              defaultValue_other: '{{count}} stayed logged: {{reason}}',
            })
          : undefined,
      action: (
        <ToastAction
          altText={t('plannedMeals.undo', 'Undo')}
          onClick={() => undo.mutate(result)}
        >
          {t('plannedMeals.undo', 'Undo')}
        </ToastAction>
      ),
    });
  };

  return { changeToPlanned, isChanging: convert.isPending };
}
