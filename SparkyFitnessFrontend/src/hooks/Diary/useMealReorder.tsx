import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { arrayMove, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import {
  mealOrderRowKey,
  plannedItemOrderRow,
  withReplacedRows,
  sortMealRows,
  type MealOrderRow,
  type PlannedMealItem,
  type SetMealOrderResponse,
} from '@workspace/shared';
import { ToastAction } from '@/components/ui/toast';
import { toast } from '@/hooks/use-toast';
import { useSetMealOrderMutation } from '@/hooks/Diary/useFoodEntries';
import type { FoodEntry } from '@/types/food';
import type { FoodEntryMeal } from '@/types/meal';

type MealEntry = FoodEntry | FoodEntryMeal;

/** One row of a diary meal: something logged, or something planned. */
export type MealRow =
  | { type: 'logged'; key: string; name: string; entry: MealEntry }
  | { type: 'planned'; key: string; name: string; item: PlannedMealItem };

// Same test MealCard uses to tell a logged meal from a logged food.
const isLoggedMeal = (entry: MealEntry): entry is FoodEntryMeal =>
  'foods' in entry && 'entry_date' in entry;

const loggedOrderRow = (entry: MealEntry): MealOrderRow =>
  isLoggedMeal(entry)
    ? { kind: 'foodEntryMeal', id: entry.id }
    : { kind: 'foodEntry', id: entry.id };

const orderRowOf = (row: MealRow): MealOrderRow =>
  row.type === 'logged'
    ? loggedOrderRow(row.entry)
    : plannedItemOrderRow(row.item);

/** The meal's rows in diary order, logged and planned together. */
export function buildMealRows(
  entries: MealEntry[],
  plannedItems: PlannedMealItem[]
): MealRow[] {
  const rows: MealRow[] = [
    ...entries.map((entry): MealRow => ({
      type: 'logged',
      key: mealOrderRowKey(loggedOrderRow(entry)),
      name: (isLoggedMeal(entry) ? entry.name : entry.food_name) ?? '',
      entry,
    })),
    ...plannedItems.map((item): MealRow => ({
      type: 'planned',
      key: mealOrderRowKey(plannedItemOrderRow(item)),
      name: item.name,
      item,
    })),
  ];
  return sortMealRows(rows, (row) =>
    row.type === 'logged'
      ? {
          sort_order: row.entry.sort_order,
          entry_time: row.entry.entry_time,
          created_at: row.entry.created_at,
        }
      : {
          sort_order: row.item.sort_order,
          entry_time: row.item.entry_time,
          planned: true,
        }
  );
}

interface UseMealReorderOptions {
  /** The meal's logged foods and meals. */
  entries: MealEntry[];
  /** What is planned for this meal and not yet added or skipped. */
  plannedItems: PlannedMealItem[];
  date: string;
  /** Meal type the rows belong to; undefined while meal types load. */
  mealTypeId?: string;
}

/**
 * Drag-to-reorder for one diary meal. Logged and planned rows share one
 * stored order, so a planned row can sit between logged ones; a move changes
 * only positions, never a time. The new order shows at once (a local order
 * until the server data catches up), and every move offers Undo.
 */
export function useMealReorder({
  entries,
  plannedItems,
  date,
  mealTypeId,
}: UseMealReorderOptions) {
  const { t } = useTranslation();
  const { mutate, isPending } = useSetMealOrderMutation();

  const rows = useMemo(
    () => buildMealRows(entries, plannedItems),
    [entries, plannedItems]
  );

  // An order shown before the server confirms it, tied to the rows it was
  // made against: once fresh data arrives it is dropped.
  const signature = rows.map((row) => row.key).join(',');
  const [override, setOverride] = useState<{
    signature: string;
    keys: string[];
  } | null>(null);

  const displayRows = useMemo(() => {
    if (!override || override.signature !== signature) return rows;
    const byKey = new Map(rows.map((row) => [row.key, row]));
    const ordered = override.keys.flatMap((key) => {
      const row = byKey.get(key);
      return row ? [row] : [];
    });
    return [
      ...ordered,
      ...rows.filter((row) => !override.keys.includes(row.key)),
    ];
  }, [rows, override, signature]);

  const sensors = useSensors(
    // A few pixels of travel before a drag starts, so a click on the grip
    // does not count as a move.
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const save = (
    next: MealRow[],
    orderRows: MealOrderRow[],
    onSaved: (response: SetMealOrderResponse) => void
  ) => {
    if (!mealTypeId) return;
    setOverride({ signature, keys: next.map((row) => row.key) });
    mutate(
      { date, meal_type_id: mealTypeId, rows: orderRows },
      {
        onSuccess: onSaved,
        // The mutation's own error toast explains; put the list back.
        onError: () => setOverride(null),
      }
    );
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id || !mealTypeId) return;
    const from = displayRows.findIndex((row) => row.key === active.id);
    const to = displayRows.findIndex((row) => row.key === over.id);
    if (from < 0 || to < 0) return;
    const before = displayRows;
    const next = arrayMove(displayRows, from, to);
    const moved = next[to];
    save(next, next.map(orderRowOf), (response) =>
      toast({
        title: t('diary.reorder.moved', 'Moved {{name}}', {
          name: moved?.name ?? '',
        }),
        action: (
          <ToastAction
            altText={t('plannedMeals.undo', 'Undo')}
            onClick={() =>
              mutate(
                {
                  date,
                  meal_type_id: mealTypeId,
                  rows: withReplacedRows(
                    before.map(orderRowOf),
                    response.replaced
                  ),
                },
                {
                  onSuccess: () =>
                    toast({
                      title: t('diary.reorder.undone', 'Order restored'),
                    }),
                }
              )
            }
          >
            {t('plannedMeals.undo', 'Undo')}
          </ToastAction>
        ),
      })
    );
  };

  return {
    rows: displayRows,
    itemKeys: displayRows.map((row) => row.key),
    sensors,
    handleDragEnd,
    canReorder: displayRows.length > 1 && !!mealTypeId,
    isSaving: isPending,
  };
}
