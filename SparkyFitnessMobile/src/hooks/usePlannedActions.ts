import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Toast from 'react-native-toast-message';
import {
  applyPlannedTransitions,
  isPlannedTransitionFinished,
  PLANNED_COLLAPSE_MS,
  PLANNED_ENTER_MS,
  PLANNED_SETTLE_MS,
  plannedAddedRowIds,
  plannedRowKey,
  type AddedPlannedMeal,
  type PlannedMealItem,
  type PlannedTransition,
} from '@workspace/shared';
import { usePlannedMealMutations } from './usePlannedMeals';

const targetOf = (item: PlannedMealItem, date: string) => ({
  template_id: item.template_id,
  date,
  item_key: item.item_key,
});

/** The time it happens; the server keeps a planned time instead. */
const nowTime = () => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
};

/** A toast with a visible Undo button. */
const useUndoToast = () => {
  const { t } = useTranslation();
  return (title: string, undo: () => void, detail?: string) => {
    Toast.show({
      type: 'info',
      text1: title,
      text2: detail,
      visibilityTime: 6000,
      props: {
        action: {
          label: t('plannedMeals.undo', { defaultValue: 'Undo' }),
          onPress: () => {
            Toast.hide();
            undo();
          },
        },
      },
    });
  };
};

interface UsePlannedActionsOptions<E extends { id: string }> {
  /** The day the meal is on; empty when planned rows are not shown. */
  date: string;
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
  date,
  entries,
  plannedItems,
}: UsePlannedActionsOptions<E>) {
  const { t } = useTranslation();
  const { addPlannedMealAsync, skipPlannedMealAsync, restorePlannedMealAsync } =
    usePlannedMealMutations(date);
  const showUndo = useUndoToast();
  const [transitions, setTransitions] = useState(
    () => new Map<string, PlannedTransition>()
  );
  const [adding, setAdding] = useState(0);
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

  // Where an item sits in the meal now, so a held copy keeps its place.
  const positionOf = (item: PlannedMealItem) => {
    const key = plannedRowKey(item);
    const index = plannedItems.findIndex(
      (candidate) => plannedRowKey(candidate) === key
    );
    return index >= 0 ? index : transitions.get(key)?.position;
  };

  // Only this day's transitions apply; another day's never touch its rows.
  const today = useMemo(() => {
    const map = new Map<string, PlannedTransition>();
    transitions.forEach((transition, key) => {
      if (transition.date === date) map.set(key, transition);
    });
    return map;
  }, [transitions, date]);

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
    () => applyPlannedTransitions(entries, plannedItems, today, now),
    [entries, plannedItems, today, now]
  );

  const undoError = () =>
    Toast.show({
      type: 'error',
      text1: t('plannedMeals.undoError', {
        defaultValue: 'Could not undo that.',
      }),
    });

  const addError = () =>
    Toast.show({
      type: 'error',
      text1: t('plannedMeals.addError', {
        defaultValue: 'Could not add the planned meal to your diary.',
      }),
    });

  const undoAdd = (
    done: { item: PlannedMealItem; added: AddedPlannedMeal }[]
  ) => {
    for (const { item, added } of done) {
      const key = plannedRowKey(item);
      update(key, (current) => ({
        kind: 'unadding',
        item,
        date,
        position: current?.position,
        rowIds: plannedAddedRowIds(added),
      }));
      restorePlannedMealAsync({
        ...targetOf(item, date),
        food_entry_ids: added.food_entry_ids,
        food_entry_meal_ids: added.food_entry_meal_ids,
      }).catch(() => {
        // The entries stay, so show them again.
        update(key, () => null);
        undoError();
      });
    }
  };

  /** Adds one item; the row is held faded until its entry takes its place. */
  const addOne = async (item: PlannedMealItem) => {
    const key = plannedRowKey(item);
    const position = positionOf(item);
    update(key, (current) =>
      current?.kind === 'adding'
        ? current
        : { kind: 'adding', item, date, position, rowIds: null }
    );
    // The row shrinks first; its entry takes over once that is done.
    const heldUntil = Date.now() + PLANNED_SETTLE_MS;
    later(() => setNow(Date.now()), PLANNED_SETTLE_MS);
    setAdding((count) => count + 1);
    try {
      const added = await addPlannedMealAsync({
        ...targetOf(item, date),
        entry_time: nowTime(),
      });
      update(key, (current) =>
        current?.kind === 'adding'
          ? { ...current, rowIds: plannedAddedRowIds(added), heldUntil }
          : (current ?? null)
      );
      return added;
    } catch (error) {
      // Back to planned, buttons and all.
      update(key, () => null);
      throw error;
    } finally {
      setAdding((count) => count - 1);
    }
  };

  const add = (item: PlannedMealItem) => {
    addOne(item).then(
      (added) =>
        showUndo(
          t('plannedMeals.added', {
            defaultValue: 'Added {{name}} to {{meal}}',
            name: item.name,
            meal: item.meal_type_name ?? '',
          }),
          () => undoAdd([{ item, added }])
        ),
      addError
    );
  };

  const addAll = async (items: PlannedMealItem[]) => {
    // Every row fades at once; the adds run one after another.
    items.forEach((item) => {
      const position = positionOf(item);
      update(plannedRowKey(item), () => ({
        kind: 'adding',
        item,
        date,
        position,
        rowIds: null,
      }));
    });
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
    if (done.length === 0) {
      addError();
      return;
    }
    // One toast only (a new one replaces the last), so a partial failure is
    // said here instead of being hidden by the success message.
    showUndo(
      failed
        ? t('plannedMeals.addedSome', {
            defaultValue: 'Added {{added}} of {{total}} to your diary',
            added: done.length,
            total: items.length,
          })
        : t('plannedMeals.addedAll', {
            defaultValue: 'Added {{count}} items to your diary',
            count: done.length,
          }),
      () => undoAdd(done),
      failed
        ? t('plannedMeals.couldNotAdd', {
            defaultValue: "Couldn't add {{name}}. Try again.",
            name: failed.name,
          })
        : undefined
    );
  };

  const skip = (item: PlannedMealItem) => {
    const key = plannedRowKey(item);
    const position = positionOf(item);
    update(key, () => ({
      kind: 'skipping',
      item,
      date,
      position,
      confirmed: false,
    }));
    skipPlannedMealAsync(targetOf(item, date)).then(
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
                ? { kind: 'collapsed', item, date, position: current.position }
                : (current ?? null)
            ),
          PLANNED_COLLAPSE_MS
        );
        showUndo(
          t('plannedMeals.skipped', {
            defaultValue: 'Skipped {{name}} for this day',
            name: item.name,
          }),
          () => {
            // A row still on screen brightens in place; one that closed up
            // opens back up where it was.
            update(key, (current) => ({
              kind: 'back',
              item,
              date,
              position: current?.position,
              animate: !(current?.kind === 'skipping' && !current.confirmed),
              startedAt: Date.now(),
            }));
            restorePlannedMealAsync(targetOf(item, date)).catch(() => {
              update(key, () => null);
              undoError();
            });
          }
        );
      },
      () => {
        // Back to planned.
        update(key, () => null);
        Toast.show({
          type: 'error',
          text1: t('plannedMeals.skipError', {
            defaultValue: 'Could not skip the planned meal.',
          }),
        });
      }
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
    isAdding: adding > 0,
  };
}

export type PlannedActions = ReturnType<typeof usePlannedActions>;
