import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  applyPlannedTransitions,
  clockInZone,
  isPlannedTransitionFinished,
  PLANNED_COLLAPSE_MS,
  PLANNED_ENTER_MS,
  plannedAddedRowIds as rowIdsOf,
  plannedRowKey,
  type AddedPlannedMeal,
  type PlannedMealItem,
  type PlannedTransition,
} from '@workspace/shared';
import { ToastAction } from '@/components/ui/toast';
import { toast } from '@/hooks/use-toast';
import { usePreferences } from '@/contexts/PreferencesContext';
import {
  useAddPlannedMealMutation,
  useRestorePlannedMealMutation,
  useSkipPlannedMealMutation,
} from '@/hooks/Foods/usePlannedMeals';

interface UsePlannedActionsOptions<E extends { id: string }> {
  selectedDate: string;
  mealName: string;
  /** The meal's logged rows as the server last sent them. */
  entries: E[];
  /** What is planned for the meal, as the server last sent it. */
  plannedItems: PlannedMealItem[];
}

/**
 * Add, skip, Add all and their Undo for one diary meal. A row stays where it
 * is the whole time: an added row fades to a plain row until its diary entry
 * replaces it, and a skipped row dims, then closes up once the server agrees.
 */
export function usePlannedActions<E extends { id: string }>({
  selectedDate,
  mealName,
  entries,
  plannedItems,
}: UsePlannedActionsOptions<E>) {
  const { t } = useTranslation();
  const { timezone } = usePreferences();
  const addMutation = useAddPlannedMealMutation();
  const skipMutation = useSkipPlannedMealMutation();
  const restoreMutation = useRestorePlannedMealMutation();
  const [transitions, setTransitions] = useState(
    () => new Map<string, PlannedTransition>()
  );
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((timer) => clearTimeout(timer));
  }, []);

  const later = useCallback((fn: () => void, ms: number) => {
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      fn();
    }, ms);
    timers.current.add(timer);
  }, []);

  const update = useCallback(
    (
      key: string,
      next: (current: PlannedTransition | undefined) => PlannedTransition | null
    ) =>
      setTransitions((current) => {
        const value = next(current.get(key));
        const copy = new Map(current);
        if (value) copy.set(key, value);
        else copy.delete(key);
        return copy;
      }),
    []
  );

  // Only this day's transitions apply; another day's never touch its rows.
  const today = useMemo(() => {
    const map = new Map<string, PlannedTransition>();
    transitions.forEach((transition, key) => {
      if (transition.date === selectedDate) map.set(key, transition);
    });
    return map;
  }, [transitions, selectedDate]);

  // Drop each transition once the server data has caught up with it. This
  // adjusts state while rendering (React's pattern for state that follows
  // props), so a finished row never shows for one extra frame.
  const [now, setNow] = useState(() => Date.now());
  const finished =
    today.size === 0
      ? []
      : (() => {
          const serverKeys = new Set(plannedItems.map(plannedRowKey));
          const entryIds = new Set(entries.map((entry) => entry.id));
          return [...today].filter(([key, transition]) =>
            isPlannedTransitionFinished(
              transition,
              serverKeys.has(key),
              entryIds,
              now
            )
          );
        })();
  if (finished.length > 0) {
    setTransitions((current) => {
      const copy = new Map(current);
      finished.forEach(([key, transition]) => {
        if (copy.get(key) === transition) copy.delete(key);
      });
      return copy;
    });
  }

  // An undone skip still opening up is checked again when it is done.
  const opening = [...today.values()].some(
    (transition) => transition.kind === 'back' && transition.animate
  );
  useEffect(() => {
    if (opening) later(() => setNow(Date.now()), PLANNED_ENTER_MS);
  }, [opening, today, later]);

  const shown = useMemo(
    () => applyPlannedTransitions(entries, plannedItems, today),
    [entries, plannedItems, today]
  );

  const targetOf = useCallback(
    (item: PlannedMealItem) => ({
      template_id: item.template_id,
      date: selectedDate,
      item_key: item.item_key,
    }),
    [selectedDate]
  );

  const undoAdd = useCallback(
    (done: { item: PlannedMealItem; added: AddedPlannedMeal }[]) => {
      for (const { item, added } of done) {
        const key = plannedRowKey(item);
        const rowIds = rowIdsOf(added);
        update(key, () => ({
          kind: 'unadding',
          item,
          date: selectedDate,
          rowIds,
        }));
        restoreMutation
          .mutateAsync({ ...targetOf(item), ...added })
          // The entries stay, so show them again.
          .catch(() => update(key, () => null));
      }
    },
    [restoreMutation, selectedDate, targetOf, update]
  );

  const undoAction = (onUndo: () => void) => (
    <ToastAction altText={t('plannedMeals.undo', 'Undo')} onClick={onUndo}>
      {t('plannedMeals.undo', 'Undo')}
    </ToastAction>
  );

  /** Adds one item; its time is when it happens, unless one was planned. */
  const addOne = async (item: PlannedMealItem) => {
    const key = plannedRowKey(item);
    update(key, () => ({
      kind: 'adding',
      item,
      date: selectedDate,
      rowIds: null,
    }));
    try {
      const added = await addMutation.mutateAsync({
        ...targetOf(item),
        entry_time: clockInZone(timezone),
      });
      update(key, (current) =>
        current?.kind === 'adding'
          ? { ...current, rowIds: rowIdsOf(added) }
          : (current ?? null)
      );
      return added;
    } catch (error) {
      // Back to planned; the mutation's own toast says what went wrong.
      update(key, () => null);
      throw error;
    }
  };

  const add = (item: PlannedMealItem) => {
    addOne(item).then(
      (added) =>
        toast({
          title: t('plannedMeals.added', 'Added {{name}} to {{mealName}}', {
            name: item.name,
            mealName,
          }),
          action: undoAction(() => undoAdd([{ item, added }])),
        }),
      () => undefined
    );
  };

  const addAll = async (items: PlannedMealItem[]) => {
    // Every row fades at once; the adds run one after another.
    items.forEach((item) =>
      update(plannedRowKey(item), () => ({
        kind: 'adding',
        item,
        date: selectedDate,
        rowIds: null,
      }))
    );
    const done: { item: PlannedMealItem; added: AddedPlannedMeal }[] = [];
    let failed: PlannedMealItem | null = null;
    for (const item of items) {
      try {
        done.push({ item, added: await addOne(item) });
      } catch {
        failed = item;
        break;
      }
    }
    if (failed) {
      // The ones not tried yet go back to planned too.
      items
        .slice(done.length + 1)
        .forEach((item) => update(plannedRowKey(item), () => null));
    }
    // Nothing was added: the mutation's own error toast already says so.
    if (done.length === 0) return;
    // One toast only (they replace each other), so a partial failure is
    // said here instead of being hidden by the success message.
    toast({
      title: failed
        ? t(
            'plannedMeals.addedSome',
            'Added {{count}} of {{total}} to {{mealName}}',
            { count: done.length, total: items.length, mealName }
          )
        : t('plannedMeals.addedAll', 'Added {{count}} items to {{mealName}}', {
            count: done.length,
            mealName,
          }),
      description: failed
        ? t('plannedMeals.couldNotAdd', "Couldn't add {{name}}. Try again.", {
            name: failed.name,
          })
        : undefined,
      action: undoAction(() => undoAdd(done)),
    });
  };

  const skip = (item: PlannedMealItem) => {
    const key = plannedRowKey(item);
    update(key, () => ({
      kind: 'skipping',
      item,
      date: selectedDate,
      confirmed: false,
    }));
    skipMutation.mutateAsync(targetOf(item)).then(
      () => {
        update(key, (current) =>
          current?.kind === 'skipping'
            ? { ...current, confirmed: true }
            : (current ?? null)
        );
        later(
          () =>
            update(key, (current) =>
              current?.kind === 'skipping' && current.confirmed
                ? { kind: 'collapsed', item, date: selectedDate }
                : (current ?? null)
            ),
          PLANNED_COLLAPSE_MS
        );
        toast({
          title: t('plannedMeals.skipped', 'Skipped {{name}} for this day', {
            name: item.name,
          }),
          action: undoAction(() => {
            // A row still on screen brightens in place; one that closed
            // up opens back up where it was.
            update(key, (current) => ({
              kind: 'back',
              item,
              date: selectedDate,
              animate: !(current?.kind === 'skipping' && !current.confirmed),
              startedAt: Date.now(),
            }));
            restoreMutation
              .mutateAsync(targetOf(item))
              .catch(() => update(key, () => null));
          }),
        });
      },
      // Back to planned; the mutation's own toast says what went wrong.
      () => update(key, () => null)
    );
  };

  return {
    /** The meal's logged rows to show. */
    entries: shown.entries,
    /** The meal's planned rows to show, held ones included. */
    plannedItems: shown.plannedItems,
    /** The look of each held planned row, by row key. */
    states: shown.states,
    /** Planned items nobody is acting on, for Add all. */
    openItems: plannedItems.filter((item) => !today.has(plannedRowKey(item))),
    add,
    skip,
    addAll,
    isAdding: addMutation.isPending,
  };
}

export type PlannedActions = ReturnType<typeof usePlannedActions>;
