import type React from 'react';
import { useState, useEffect, useCallback } from 'react';
import { formatDateToYYYYMMDD } from '@/lib/utils';
import { Trans, useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { usePreferences } from '@/contexts/PreferencesContext';
import { debug, error } from '@/utils/logging';
import { toast } from '@/hooks/use-toast';
import type {
  MealPlanTemplate,
  Meal,
  MealPlanTemplateAssignment,
} from '@/types/meal';
import type { Food, FoodVariant } from '@/types/food';
import FoodUnitSelector from '@/components/FoodUnitSelector';
import MealUnitSelector from './MealUnitSelector';
import CopyDayDialog from './CopyDayDialog';
import DayLinkBar, {
  type DailyTotals,
  type DayLinkBarSummary,
} from './DayLinkBar';
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from '@/components/ui/accordion';
import { ToastAction } from '@/components/ui/toast';
import { copyDayAssignments, countAssignmentsByDay } from '@workspace/shared';
import { Copy, Edit, Lock, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { mealViewOptions } from '@/hooks/Foods/useMeals';
import { foodViewOptions } from '@/hooks/Foods/useFoods';
import { foodVariantsOptions } from '@/hooks/Foods/useFoodVariants';
import {
  scaleAssignmentNutrition,
  selectVariantForQuantity,
} from '@/utils/mealPlanAssignmentNutrition';
import FoodSearchDialog from '@/components/FoodSearch/FoodSearchDialog';
import { useMealTypes } from '@/hooks/Diary/useMealTypes';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import SortableRow from '@/components/SortableRow';
import ImageLightbox from '@/components/ImageLightbox';
import { useImageLightbox } from '@/hooks/Foods/useImageLightbox';
import { mealDisplayImages, usableFoodImages } from '@/utils/foodImages';

// Extended assignment type with nutrition data for display.
// `images` and `brand` are display-only and are never saved with the plan.
interface ExtendedAssignment extends MealPlanTemplateAssignment {
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  serving_size?: number;
  serving_unit?: string;
  total_servings?: number;
  images?: string[];
  brand?: string | null;
}

function displayBrand(brand: string | null | undefined): string | null {
  const trimmed = brand?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}

// Multi-day linked editing: mirrors an add/edit/remove across several days
// at once. There is no stable id shared across a row's copies on different
// days (the server deletes and reinserts the whole assignment list on
// save), so rows are matched by identity instead.

/** item_type + the linked food/meal id + meal_type (lowercased): identifies
 * "the same thing" across days for multi-day linked editing. */
function assignmentIdentityKey(a: MealPlanTemplateAssignment): string {
  const itemId = a.item_type === 'meal' ? a.meal_id : a.food_id;
  return `${a.item_type}:${itemId ?? ''}:${a.meal_type.toLowerCase()}`;
}

/** How many earlier rows (lower array index) in the same day share this
 * row's identity. Two identical foods in one meal type get ranks 0 and 1.
 * Rank is positional, not a stable id, so an unlinked edit on one day that
 * reorders duplicate-identity rows can desync which row a later linked edit
 * matches on another day — an accepted tradeoff given there is no stable
 * cross-day row id. */
function occurrenceRankOf(
  items: readonly MealPlanTemplateAssignment[],
  index: number
): number {
  const subject = items[index];
  if (!subject) return 0;
  let rank = 0;
  for (let i = 0; i < index; i++) {
    const other = items[i];
    if (
      other &&
      other.day_of_week === subject.day_of_week &&
      assignmentIdentityKey(other) === assignmentIdentityKey(subject)
    ) {
      rank++;
    }
  }
  return rank;
}

/** Absolute index of the `occurrenceRank`-th row in `dayOfWeek` whose
 * identity key is `targetKey`, or -1 when that day has no such row. */
function findMatchingAssignmentIndex(
  items: readonly MealPlanTemplateAssignment[],
  dayOfWeek: number,
  targetKey: string,
  occurrenceRank: number
): number {
  let seen = 0;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item) continue;
    if (item.day_of_week !== dayOfWeek) continue;
    if (assignmentIdentityKey(item) !== targetKey) continue;
    if (seen === occurrenceRank) return i;
    seen++;
  }
  return -1;
}

/** Rows that should change together with the row at `sourceIndex`: that row
 * itself, plus its identity+rank match in every other linked day (see
 * `resolveTargetDays`). Used by both edit and remove. */
function linkedMatchedIndices(
  items: readonly MealPlanTemplateAssignment[],
  sourceIndex: number,
  linkedDays: number[]
): Set<number> {
  const subject = items[sourceIndex];
  if (!subject) return new Set<number>([sourceIndex]);

  const targetKey = assignmentIdentityKey(subject);
  const rank = occurrenceRankOf(items, sourceIndex);
  const targetDays = resolveTargetDays(linkedDays, subject.day_of_week);

  const matched = new Set<number>([sourceIndex]);
  for (const day of targetDays) {
    if (day === subject.day_of_week) continue;
    const idx = findMatchingAssignmentIndex(items, day, targetKey, rank);
    if (idx !== -1) matched.add(idx);
  }
  return matched;
}

/** Days an add/edit/remove on `editedDay` should mirror onto. Editing a day
 * that isn't itself linked never mirrors, regardless of what else is
 * linked, so narrowing the selection reproduces today's single-day
 * behavior exactly. */
function resolveTargetDays(linkedDays: number[], editedDay: number): number[] {
  return linkedDays.includes(editedDay) && linkedDays.length > 1
    ? linkedDays
    : [editedDay];
}

/** Full-day sync mode: one linked day (the lowest-numbered one, so it's
 * always the same, predictable day) is the only editable "source" day;
 * every other linked day is locked and gets completely replaced with a
 * copy of the source day's current content after every change — like
 * running "Copy to…" automatically. This is a different, stricter model
 * than the identity-matched mirroring above, and the two are mutually
 * exclusive per edit: a change on the source day takes this path instead
 * of the identity-matched one. */
function resyncLinkedDays<T extends MealPlanTemplateAssignment>(
  items: T[],
  masterDay: number,
  linkedDays: number[]
): T[] {
  const otherDays = linkedDays.filter((day) => day !== masterDay);
  return otherDays.length > 0
    ? copyDayAssignments(items, masterDay, otherDays)
    : items;
}

/** Average per-day totals across `days`. Callers treat an empty `days` as
 * "nothing to show" rather than a literal zero total. */
function averageDailyTotals(
  calcForDay: (day: number) => DailyTotals,
  days: readonly number[]
): DailyTotals {
  if (days.length === 0) {
    return { totalCalories: 0, totalProtein: 0, totalCarbs: 0, totalFat: 0 };
  }
  const sums = days.reduce<DailyTotals>(
    (acc, day) => {
      const dayTotals = calcForDay(day);
      return {
        totalCalories: acc.totalCalories + dayTotals.totalCalories,
        totalProtein: acc.totalProtein + dayTotals.totalProtein,
        totalCarbs: acc.totalCarbs + dayTotals.totalCarbs,
        totalFat: acc.totalFat + dayTotals.totalFat,
      };
    },
    { totalCalories: 0, totalProtein: 0, totalCarbs: 0, totalFat: 0 }
  );
  return {
    totalCalories: sums.totalCalories / days.length,
    totalProtein: sums.totalProtein / days.length,
    totalCarbs: sums.totalCarbs / days.length,
    totalFat: sums.totalFat / days.length,
  };
}

type LinkedDaysToastKey = 'addedToDays' | 'updatedOnDays' | 'removedFromDays';

const LINKED_DAYS_TOAST_DEFAULTS: Record<
  LinkedDaysToastKey,
  { one: (count: number) => string; other: (count: number) => string }
> = {
  addedToDays: {
    one: (count) => `Added to ${count} day`,
    other: (count) => `Added to ${count} days`,
  },
  updatedOnDays: {
    one: (count) => `Updated on ${count} day`,
    other: (count) => `Updated on ${count} days`,
  },
  removedFromDays: {
    one: (count) => `Removed from ${count} day`,
    other: (count) => `Removed from ${count} days`,
  },
};

interface MealPlanTemplateFormProps {
  template?: MealPlanTemplate;
  onSave: (template: Partial<MealPlanTemplate>) => void;
  onClose: () => void;
}

const MealPlanTemplateForm: React.FC<MealPlanTemplateFormProps> = ({
  template,
  onSave,
  onClose,
}) => {
  const { t } = useTranslation();
  const { loggingLevel, energyUnit, convertEnergy, getEnergyUnitString } =
    usePreferences();
  // Assignments carry kcal; totals are shown in the account's energy unit.
  const energyText = (kcal: number) =>
    `${Math.round(convertEnergy(kcal, 'kcal', energyUnit))} ${getEnergyUnitString(energyUnit)}`;
  const [planName, setPlanName] = useState(template?.plan_name || '');
  const [description, setDescription] = useState(template?.description || '');
  const [startDate, setStartDate] = useState(
    template?.start_date
      ? String(template.start_date).split('T')[0]
      : formatDateToYYYYMMDD(new Date())
  );
  const [endDate, setEndDate] = useState(() => {
    if (template?.end_date) return String(template.end_date).split('T')[0];
    const date = new Date();
    date.setDate(date.getDate() + 7);
    return formatDateToYYYYMMDD(date);
  });
  const [isActive, setIsActive] = useState(template?.is_active || false);
  // New plans start as "show as planned"; plans saved earlier keep adding automatically.
  const [autoLog, setAutoLog] = useState(
    template ? template.auto_log !== false : false
  );
  const [assignments, setAssignments] = useState<MealPlanTemplateAssignment[]>(
    template?.assignments || []
  );
  const [extendedAssignments, setExtendedAssignments] = useState<
    ExtendedAssignment[]
  >([]);
  const [isFoodSelectionOpen, setIsFoodSelectionOpen] = useState(false);
  const [isFoodUnitSelectorOpen, setIsFoodUnitSelectorOpen] = useState(false);
  const [isMealUnitSelectorOpen, setIsMealUnitSelectorOpen] = useState(false);
  const [selectedFood, setSelectedFood] = useState<Food | null>(null);
  const [selectedMeal, setSelectedMeal] = useState<Meal | null>(null);
  const [currentDay, setCurrentDay] = useState<number | null>(null);
  const [copySourceDay, setCopySourceDay] = useState<number | null>(null);
  const [currentMealType, setCurrentMealType] = useState<string | null>(null);
  const [editingAssignmentIndex, setEditingAssignmentIndex] = useState<
    number | null
  >(null);
  // Which days an add/edit/remove mirrors onto. Default = every day, so
  // editing behaves like "edit the whole week" until narrowed; this is a
  // local draft setting, never saved with the plan.
  const [linkedDays, setLinkedDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  // Full-day sync: when on, only the lowest-numbered linked day stays
  // editable and every other linked day is locked and kept an exact copy
  // of it. Off by default so identity-matched mirroring (above) applies.
  const [fullSyncEnabled, setFullSyncEnabled] = useState(false);
  // Which days' accordion sections are expanded. Controlled so a day that
  // becomes locked (full sync turns on, or the link selection changes) can
  // be force-collapsed rather than staying open from before it was locked.
  const [openDays, setOpenDays] = useState<string[]>([]);

  const masterDay =
    fullSyncEnabled && linkedDays.length > 1 ? Math.min(...linkedDays) : null;
  const isDayLocked = (day: number) =>
    masterDay !== null && linkedDays.includes(day) && day !== masterDay;

  const queryClient = useQueryClient();
  const { data: availableMealTypes = [] } = useMealTypes();
  const { lightboxProps, openLightbox } = useImageLightbox();
  // Helper function to fetch nutrition data for an assignment
  const fetchNutritionForAssignment = useCallback(
    async (
      assignment: MealPlanTemplateAssignment
    ): Promise<ExtendedAssignment> => {
      try {
        if (assignment.item_type === 'meal' && assignment.meal_id) {
          const meal = await queryClient.fetchQuery(
            mealViewOptions(assignment.meal_id)
          );
          if (meal) {
            const images = mealDisplayImages(meal);
            if (meal.foods) {
              // Calculate total nutrition from meal's component foods
              let totalCalories = 0;
              let totalProtein = 0;
              let totalCarbs = 0;
              let totalFat = 0;

              meal.foods.forEach((mf) => {
                const scaled = scaleAssignmentNutrition(mf);
                totalCalories += scaled.calories;
                totalProtein += scaled.protein;
                totalCarbs += scaled.carbs;
                totalFat += scaled.fat;
              });

              return {
                ...assignment,
                calories: totalCalories,
                protein: totalProtein,
                carbs: totalCarbs,
                fat: totalFat,
                serving_size: meal.serving_size || 1,
                serving_unit: meal.serving_unit || 'serving',
                total_servings: meal.total_servings || 1,
                images,
              };
            }
            return { ...assignment, images };
          }
        } else if (assignment.item_type === 'food' && assignment.food_id) {
          const food = await queryClient.fetchQuery(
            foodViewOptions(assignment.food_id)
          );
          const images = usableFoodImages(food?.images);
          const brand = displayBrand(food?.brand);

          // The plan stores the serving the person picked (often ounces).
          // Dividing that quantity into the default serving treats 1 oz as
          // 1 ml or 1 g. Use the saved serving when its unit matches, and
          // otherwise a serving the row's unit can be converted into.
          let variants: FoodVariant[] = food?.default_variant
            ? [food.default_variant]
            : [];
          try {
            const loaded = await queryClient.fetchQuery(
              foodVariantsOptions(assignment.food_id)
            );
            if (loaded.length > 0) variants = loaded;
          } catch (variantError) {
            error(
              loggingLevel,
              'Failed to fetch food variants for plan nutrition:',
              variantError
            );
          }
          const variant = selectVariantForQuantity(
            variants,
            assignment.variant_id,
            assignment.unit
          );
          if (variant) {
            return {
              ...assignment,
              calories: Number(variant.calories) || 0,
              protein: Number(variant.protein) || 0,
              carbs: Number(variant.carbs) || 0,
              fat: Number(variant.fat) || 0,
              serving_size: Number(variant.serving_size) || 1,
              serving_unit: variant.serving_unit ?? undefined,
              images,
              brand,
            };
          }
          return { ...assignment, images, brand };
        }
      } catch (err) {
        error(loggingLevel, `Failed to fetch nutrition for assignment:`, err);
      }
      return { ...assignment }; // Return without nutrition if fetch fails
    },
    [loggingLevel, queryClient]
  );

  // Fetch nutrition data for existing assignments when template loads
  useEffect(() => {
    const loadNutritionForAssignments = async () => {
      if (template?.assignments && template.assignments.length > 0) {
        const extendedPromises = template.assignments.map((assignment) =>
          fetchNutritionForAssignment(assignment)
        );
        const extendedResults = await Promise.all(extendedPromises);
        setExtendedAssignments(extendedResults);
      }
    };

    loadNutritionForAssignments();
  }, [
    template?.id,
    setExtendedAssignments,
    fetchNutritionForAssignment,
    template?.assignments,
  ]); // Only run when template ID changes

  // Toasts the result of a linked-day mirror, with an Undo that restores the
  // full previous state. Silent when only one day was actually affected, so
  // today's single-day behavior is unchanged unless linking is in effect.
  const notifyLinkedDays = (
    count: number,
    key: LinkedDaysToastKey,
    undo: () => void
  ) => {
    if (count <= 1) return;
    const defaults = LINKED_DAYS_TOAST_DEFAULTS[key];
    toast({
      title: t(`mealPlanTemplateForm.${key}`, {
        count,
        defaultValue_one: defaults.one(count),
        defaultValue_other: defaults.other(count),
      }),
      action: (
        <ToastAction
          altText={t('mealPlanTemplateForm.undoCopy', 'Undo')}
          onClick={undo}
        >
          {t('mealPlanTemplateForm.undoCopy', 'Undo')}
        </ToastAction>
      ),
    });
  };

  // Toasts a full-day sync (count = how many other linked days were just
  // replaced), with an Undo that restores the full previous state.
  const notifySynced = (count: number, undo: () => void) => {
    if (count <= 0) return;
    toast({
      title: t('mealPlanTemplateForm.syncedToDays', {
        count,
        defaultValue_one: `Synced to ${count} day`,
        defaultValue_other: `Synced to ${count} days`,
      }),
      action: (
        <ToastAction
          altText={t('mealPlanTemplateForm.undoCopy', 'Undo')}
          onClick={undo}
        >
          {t('mealPlanTemplateForm.undoCopy', 'Undo')}
        </ToastAction>
      ),
    });
  };

  // Turning sync on immediately makes the other linked days an exact copy
  // of the (new) source day, rather than waiting for the next edit, and
  // force-collapses them since they're no longer individually editable.
  const handleFullSyncChange = (enabled: boolean) => {
    setFullSyncEnabled(enabled);
    if (enabled && linkedDays.length > 1) {
      const newMaster = Math.min(...linkedDays);
      setAssignments((prev) => resyncLinkedDays(prev, newMaster, linkedDays));
      setExtendedAssignments((prev) =>
        resyncLinkedDays(prev, newMaster, linkedDays)
      );
      setOpenDays((prev) => prev.filter((v) => Number(v) === newMaster));
    }
  };

  // Keeps the source day and the locked set correct as the link selection
  // itself changes, while sync is already on.
  const handleLinkedDaysChange = (days: number[]) => {
    setLinkedDays(days);
    if (fullSyncEnabled && days.length > 1) {
      const newMaster = Math.min(...days);
      setAssignments((prev) => resyncLinkedDays(prev, newMaster, days));
      setExtendedAssignments((prev) => resyncLinkedDays(prev, newMaster, days));
      setOpenDays((prev) => prev.filter((v) => Number(v) === newMaster));
    }
  };

  const handleAddFood = (day: number, mealType: string) => {
    setEditingAssignmentIndex(null);
    setCurrentDay(day);
    setCurrentMealType(mealType);
    setIsFoodSelectionOpen(true);
  };

  const handleMealUnitSelected = async (
    meal: Meal,
    quantity: number,
    unit: string
  ) => {
    if (currentDay === null || currentMealType === null) return;

    if (editingAssignmentIndex !== null) {
      const assignmentAtIndex = assignments[editingAssignmentIndex];
      if (assignmentAtIndex) {
        const updatedAssignment: MealPlanTemplateAssignment = {
          ...assignmentAtIndex,
          quantity,
          unit,
        };
        const extendedPatch =
          await fetchNutritionForAssignment(updatedAssignment);
        const previousAssignments = assignments;
        const previousExtended = extendedAssignments;

        if (masterDay !== null && assignmentAtIndex.day_of_week === masterDay) {
          const updated = assignments.map((a, i) =>
            i === editingAssignmentIndex ? updatedAssignment : a
          );
          const updatedExt = extendedAssignments.map((a, i) =>
            i === editingAssignmentIndex ? extendedPatch : a
          );
          setAssignments(resyncLinkedDays(updated, masterDay, linkedDays));
          setExtendedAssignments(
            resyncLinkedDays(updatedExt, masterDay, linkedDays)
          );
          setEditingAssignmentIndex(null);
          notifySynced(linkedDays.length - 1, () => {
            setAssignments(previousAssignments);
            setExtendedAssignments(previousExtended);
          });
        } else {
          const matchedIndices = linkedMatchedIndices(
            assignments,
            editingAssignmentIndex,
            linkedDays
          );
          setAssignments((prev) =>
            prev.map((a, i) =>
              matchedIndices.has(i) ? { ...a, quantity, unit } : a
            )
          );
          setExtendedAssignments((prev) =>
            prev.map((a, i) =>
              matchedIndices.has(i)
                ? { ...extendedPatch, day_of_week: a.day_of_week }
                : a
            )
          );
          setEditingAssignmentIndex(null);

          notifyLinkedDays(matchedIndices.size, 'updatedOnDays', () => {
            setAssignments(previousAssignments);
            setExtendedAssignments(previousExtended);
          });
        }
      }
    } else if (masterDay !== null && currentDay === masterDay) {
      const baseAssignment: MealPlanTemplateAssignment = {
        item_type: 'meal',
        day_of_week: currentDay,
        meal_type: currentMealType,
        meal_id: meal.id,
        meal_name: meal.name,
        quantity,
        unit,
      };
      const baseExtended = await fetchNutritionForAssignment(baseAssignment);
      const previousAssignments = assignments;
      const previousExtended = extendedAssignments;

      setAssignments(
        resyncLinkedDays(
          [...assignments, baseAssignment],
          masterDay,
          linkedDays
        )
      );
      setExtendedAssignments(
        resyncLinkedDays(
          [...extendedAssignments, baseExtended],
          masterDay,
          linkedDays
        )
      );
      notifySynced(linkedDays.length - 1, () => {
        setAssignments(previousAssignments);
        setExtendedAssignments(previousExtended);
      });
    } else {
      const targetDays = resolveTargetDays(linkedDays, currentDay);
      const baseAssignment: MealPlanTemplateAssignment = {
        item_type: 'meal',
        day_of_week: currentDay,
        meal_type: currentMealType,
        meal_id: meal.id,
        meal_name: meal.name,
        quantity,
        unit,
      };
      const baseExtended = await fetchNutritionForAssignment(baseAssignment);

      const previousAssignments = assignments;
      const previousExtended = extendedAssignments;
      setAssignments((prev) => [
        ...prev,
        ...targetDays.map((day) => ({ ...baseAssignment, day_of_week: day })),
      ]);
      setExtendedAssignments((prev) => [
        ...prev,
        ...targetDays.map((day) => ({ ...baseExtended, day_of_week: day })),
      ]);

      notifyLinkedDays(targetDays.length, 'addedToDays', () => {
        setAssignments(previousAssignments);
        setExtendedAssignments(previousExtended);
      });
    }

    setIsMealUnitSelectorOpen(false);
    setSelectedMeal(null);
  };

  const handleFoodSelected = (item: Food | Meal, type: 'food' | 'meal') => {
    if (currentDay === null || currentMealType === null) return;

    setIsFoodSelectionOpen(false);

    if (type === 'meal') {
      const meal = item as Meal;
      // Open quantity selector for meals instead of directly adding
      setSelectedMeal(meal);
      setIsMealUnitSelectorOpen(true);
    } else {
      const food = item as Food;
      setSelectedFood(food);
      setIsFoodUnitSelectorOpen(true);
    }
  };

  const handleFoodUnitSelected = async (
    food: Food,
    quantity: number,
    unit: string,
    selectedVariant: FoodVariant
  ) => {
    if (currentDay === null || currentMealType === null) return;

    if (editingAssignmentIndex !== null) {
      const assignmentAtIndex = assignments[editingAssignmentIndex];
      if (assignmentAtIndex) {
        const updatedAssignment: MealPlanTemplateAssignment = {
          ...assignmentAtIndex,
          quantity,
          unit,
          variant_id: selectedVariant.id,
        };
        const extendedPatch: ExtendedAssignment = {
          ...updatedAssignment,
          calories: selectedVariant.calories,
          protein: selectedVariant.protein,
          carbs: selectedVariant.carbs,
          fat: selectedVariant.fat,
          serving_size: selectedVariant.serving_size,
          serving_unit: selectedVariant.serving_unit,
          images: usableFoodImages(food.images),
          brand: displayBrand(food.brand),
        };

        const previousAssignments = assignments;
        const previousExtended = extendedAssignments;

        if (masterDay !== null && assignmentAtIndex.day_of_week === masterDay) {
          const updated = assignments.map((a, i) =>
            i === editingAssignmentIndex
              ? { ...a, quantity, unit, variant_id: selectedVariant.id }
              : a
          );
          const updatedExt = extendedAssignments.map((a, i) =>
            i === editingAssignmentIndex ? extendedPatch : a
          );
          setAssignments(resyncLinkedDays(updated, masterDay, linkedDays));
          setExtendedAssignments(
            resyncLinkedDays(updatedExt, masterDay, linkedDays)
          );
          setEditingAssignmentIndex(null);
          notifySynced(linkedDays.length - 1, () => {
            setAssignments(previousAssignments);
            setExtendedAssignments(previousExtended);
          });
        } else {
          const matchedIndices = linkedMatchedIndices(
            assignments,
            editingAssignmentIndex,
            linkedDays
          );
          setAssignments((prev) =>
            prev.map((a, i) =>
              matchedIndices.has(i)
                ? { ...a, quantity, unit, variant_id: selectedVariant.id }
                : a
            )
          );
          setExtendedAssignments((prev) =>
            prev.map((a, i) =>
              matchedIndices.has(i)
                ? { ...extendedPatch, day_of_week: a.day_of_week }
                : a
            )
          );
          setEditingAssignmentIndex(null);

          notifyLinkedDays(matchedIndices.size, 'updatedOnDays', () => {
            setAssignments(previousAssignments);
            setExtendedAssignments(previousExtended);
          });
        }
      }
    } else if (masterDay !== null && currentDay === masterDay) {
      const baseAssignment: MealPlanTemplateAssignment = {
        item_type: 'food',
        day_of_week: currentDay,
        meal_type: currentMealType,
        food_id: food.id,
        food_name: food.name,
        variant_id: selectedVariant.id,
        quantity,
        unit,
      };
      const baseExtended: ExtendedAssignment = {
        ...baseAssignment,
        calories: selectedVariant.calories,
        protein: selectedVariant.protein,
        carbs: selectedVariant.carbs,
        fat: selectedVariant.fat,
        serving_size: selectedVariant.serving_size,
        serving_unit: selectedVariant.serving_unit,
        images: usableFoodImages(food.images),
        brand: displayBrand(food.brand),
      };

      const previousAssignments = assignments;
      const previousExtended = extendedAssignments;
      setAssignments(
        resyncLinkedDays(
          [...assignments, baseAssignment],
          masterDay,
          linkedDays
        )
      );
      setExtendedAssignments(
        resyncLinkedDays(
          [...extendedAssignments, baseExtended],
          masterDay,
          linkedDays
        )
      );
      notifySynced(linkedDays.length - 1, () => {
        setAssignments(previousAssignments);
        setExtendedAssignments(previousExtended);
      });
    } else {
      const targetDays = resolveTargetDays(linkedDays, currentDay);
      const baseAssignment: MealPlanTemplateAssignment = {
        item_type: 'food',
        day_of_week: currentDay,
        meal_type: currentMealType,
        food_id: food.id,
        food_name: food.name,
        variant_id: selectedVariant.id,
        quantity,
        unit,
      };
      const baseExtended: ExtendedAssignment = {
        ...baseAssignment,
        calories: selectedVariant.calories,
        protein: selectedVariant.protein,
        carbs: selectedVariant.carbs,
        fat: selectedVariant.fat,
        serving_size: selectedVariant.serving_size,
        serving_unit: selectedVariant.serving_unit,
        images: usableFoodImages(food.images),
        brand: displayBrand(food.brand),
      };

      const previousAssignments = assignments;
      const previousExtended = extendedAssignments;
      setAssignments((prev) => [
        ...prev,
        ...targetDays.map((day) => ({ ...baseAssignment, day_of_week: day })),
      ]);
      setExtendedAssignments((prev) => [
        ...prev,
        ...targetDays.map((day) => ({ ...baseExtended, day_of_week: day })),
      ]);

      notifyLinkedDays(targetDays.length, 'addedToDays', () => {
        setAssignments(previousAssignments);
        setExtendedAssignments(previousExtended);
      });
    }

    setIsFoodUnitSelectorOpen(false);
    setSelectedFood(null);
  };

  // Drag to reorder within a day's meal. Rows are identified by their index
  // in the whole list, and one move applied to both index-aligned lists keeps
  // every other day and meal in its place. The server numbers items in the
  // order they are saved, and the plan adds them to the diary in that order.
  const reorderSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );
  const handleReorder = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = Number(active.id);
    const to = Number(over.id);
    const subject = assignments[from];
    const reordered = arrayMove(assignments, from, to);
    const reorderedExt = arrayMove(extendedAssignments, from, to);

    if (masterDay !== null && subject && subject.day_of_week === masterDay) {
      const previousAssignments = assignments;
      const previousExtended = extendedAssignments;
      setAssignments(resyncLinkedDays(reordered, masterDay, linkedDays));
      setExtendedAssignments(
        resyncLinkedDays(reorderedExt, masterDay, linkedDays)
      );
      notifySynced(linkedDays.length - 1, () => {
        setAssignments(previousAssignments);
        setExtendedAssignments(previousExtended);
      });
      return;
    }

    setAssignments(reordered);
    setExtendedAssignments(reorderedExt);
  };

  const handleRemoveAssignment = (index: number) => {
    const subject = assignments[index];
    const previousAssignments = assignments;
    const previousExtended = extendedAssignments;

    if (masterDay !== null && subject && subject.day_of_week === masterDay) {
      const removed = assignments.filter((_, i) => i !== index);
      const removedExt = extendedAssignments.filter((_, i) => i !== index);
      setAssignments(resyncLinkedDays(removed, masterDay, linkedDays));
      setExtendedAssignments(
        resyncLinkedDays(removedExt, masterDay, linkedDays)
      );
      notifySynced(linkedDays.length - 1, () => {
        setAssignments(previousAssignments);
        setExtendedAssignments(previousExtended);
      });
      return;
    }

    const matchedIndices = linkedMatchedIndices(assignments, index, linkedDays);
    setAssignments((prev) => prev.filter((_, i) => !matchedIndices.has(i)));
    setExtendedAssignments((prev) =>
      prev.filter((_, i) => !matchedIndices.has(i))
    );

    notifyLinkedDays(matchedIndices.size, 'removedFromDays', () => {
      setAssignments(previousAssignments);
      setExtendedAssignments(previousExtended);
    });
  };

  const handleCopyDay = (toDays: number[]) => {
    if (copySourceDay === null) return;
    const fromDay = copySourceDay;
    const previousAssignments = assignments;
    const previousExtended = extendedAssignments;
    setAssignments(copyDayAssignments(assignments, fromDay, toDays));
    setExtendedAssignments(
      copyDayAssignments(extendedAssignments, fromDay, toDays)
    );
    setCopySourceDay(null);
    toast({
      title: t(
        'mealPlanTemplateForm.dayCopied',
        'Copied {{day}} to {{count}} days',
        {
          day: daysOfWeek[fromDay],
          count: toDays.length,
        }
      ),
      action: (
        <ToastAction
          altText={t('mealPlanTemplateForm.undoCopy', 'Undo')}
          onClick={() => {
            setAssignments(previousAssignments);
            setExtendedAssignments(previousExtended);
          }}
        >
          {t('mealPlanTemplateForm.undoCopy', 'Undo')}
        </ToastAction>
      ),
    });
  };

  const handleEditAssignment = async (index: number) => {
    const assignment = extendedAssignments[index];
    if (!assignment) return;

    setEditingAssignmentIndex(index);
    // handleFoodUnitSelected/handleMealUnitSelected require both to be set
    // and otherwise no-op; handleAddFood is the only other place that sets
    // them, so editing before ever adding a food left them null.
    setCurrentDay(assignment.day_of_week);
    setCurrentMealType(assignment.meal_type);

    if (assignment.item_type === 'meal' && assignment.meal_id) {
      try {
        const meal = await queryClient.fetchQuery(
          mealViewOptions(assignment.meal_id)
        );
        setSelectedMeal(meal);
        setIsMealUnitSelectorOpen(true);
      } catch (err) {
        error(loggingLevel, 'Failed to fetch meal for editing:', err);
      }
    } else if (assignment.item_type === 'food' && assignment.food_id) {
      try {
        const food = await queryClient.fetchQuery(
          foodViewOptions(assignment.food_id)
        );
        setSelectedFood(food);
        setIsFoodUnitSelectorOpen(true);
      } catch (err) {
        error(loggingLevel, 'Failed to fetch food for editing:', err);
      }
    }
  };

  // Calculate nutrition totals for a specific meal type on a specific day
  const calculateMealTypeNutrition = (
    dayIndex: number,
    mealType: string
  ): DailyTotals => {
    const relevantAssignments = extendedAssignments.filter(
      (a) =>
        a.day_of_week === dayIndex &&
        a.meal_type.toLowerCase() === mealType.toLowerCase()
    );

    let totalCalories = 0;
    let totalProtein = 0;
    let totalCarbs = 0;
    let totalFat = 0;

    relevantAssignments.forEach((assignment) => {
      // Meals scale by quantity / (serving size × total servings). Foods leave
      // total servings unset, so that factor is 1. A row logged in ounces is
      // converted into a gram or ounce serving before that division.
      const scaled = scaleAssignmentNutrition(assignment);
      totalCalories += scaled.calories;
      totalProtein += scaled.protein;
      totalCarbs += scaled.carbs;
      totalFat += scaled.fat;
    });

    return { totalCalories, totalProtein, totalCarbs, totalFat };
  };

  // Calculate total nutrition for an entire day
  const calculateDailyNutrition = (dayIndex: number): DailyTotals => {
    const relevantAssignments = extendedAssignments.filter(
      (a) => a.day_of_week === dayIndex
    );

    let totalCalories = 0;
    let totalProtein = 0;
    let totalCarbs = 0;
    let totalFat = 0;

    relevantAssignments.forEach((assignment) => {
      const scaled = scaleAssignmentNutrition(assignment);
      totalCalories += scaled.calories;
      totalProtein += scaled.protein;
      totalCarbs += scaled.carbs;
      totalFat += scaled.fat;
    });

    return { totalCalories, totalProtein, totalCarbs, totalFat };
  };

  const handleSave = () => {
    if (!planName.trim()) {
      toast({
        title: t('common.error'),
        description: t('mealPlanTemplateForm.planNameEmptyError'),
        variant: 'destructive',
      });
      return;
    }
    if (startDate && endDate && startDate > endDate) {
      toast({
        title: t('common.error'),
        description: t('mealPlanTemplateForm.endDateError'),
        variant: 'destructive',
      });
      return;
    }
    const dataToSave = {
      ...template,
      plan_name: planName,
      description,
      start_date: startDate,
      end_date: endDate,
      is_active: isActive,
      auto_log: autoLog,
      assignments,
    };
    debug(
      loggingLevel,
      'MealPlanTemplateForm: Saving template data:',
      dataToSave
    ); // Use debug
    onSave(dataToSave);
  };

  const daysOfWeek = [
    t('common.sunday', 'Sunday'),
    t('common.monday', 'Monday'),
    t('common.tuesday', 'Tuesday'),
    t('common.wednesday', 'Wednesday'),
    t('common.thursday', 'Thursday'),
    t('common.friday', 'Friday'),
    t('common.saturday', 'Saturday'),
  ];
  const mealTypes =
    availableMealTypes.length > 0
      ? availableMealTypes.map((mt) => mt.name)
      : [
          t('common.breakfast', 'breakfast'),
          t('common.lunch', 'lunch'),
          t('common.dinner', 'dinner'),
          t('common.snacks', 'snacks'),
        ];

  const soleLinkedDay = linkedDays.length === 1 ? linkedDays[0] : undefined;
  const linkedDaysSummary: DayLinkBarSummary =
    soleLinkedDay !== undefined
      ? {
          mode: 'single',
          dayLabel: daysOfWeek[soleLinkedDay],
          totals: calculateDailyNutrition(soleLinkedDay),
        }
      : linkedDays.length > 1
        ? {
            mode: 'average',
            count: linkedDays.length,
            totals: averageDailyTotals(calculateDailyNutrition, linkedDays),
          }
        : { mode: 'none' };

  return (
    <>
      <Dialog open={true} onOpenChange={onClose}>
        <DialogContent className="max-w-6xl max-h-[80vh] overflow-y-auto pt-0">
          {/* The scroll container's own top padding never scrolls away (a
              CSS quirk for overflow+padding), which left a gap above the
              sticky bar below that scrolled content could show through.
              Giving the header its own top padding instead makes that
              spacing ordinary, scrollable content. */}
          <DialogHeader className="pt-6">
            <DialogTitle>
              {template
                ? t('mealPlanTemplateForm.editTitle')
                : t('mealPlanTemplateForm.createTitle')}
            </DialogTitle>
            <DialogDescription>
              {template
                ? t('mealPlanTemplateForm.editDescription')
                : t('mealPlanTemplateForm.createDescription')}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="sticky top-0 z-10 -mx-6 border-b bg-background px-6 py-2">
              <DayLinkBar
                dayNames={daysOfWeek}
                linkedDays={linkedDays}
                onChange={handleLinkedDaysChange}
                summary={linkedDaysSummary}
                energyText={energyText}
                fullSyncEnabled={fullSyncEnabled}
                onFullSyncChange={handleFullSyncChange}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="planName">
                {t('mealPlanTemplateForm.planNameLabel')}
              </Label>
              <Input
                id="planName"
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="description">
                {t('mealPlanTemplateForm.descriptionLabel')}
              </Label>
              <Textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="startDate">
                  {t('mealPlanTemplateForm.startDateLabel')}
                </Label>
                <Input
                  id="startDate"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="endDate">
                  {t('mealPlanTemplateForm.endDateLabel')}
                </Label>
                <Input
                  id="endDate"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </div>
            <div className="flex flex-col space-y-1">
              <div className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  id="isActive"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                />
                <Label htmlFor="isActive">
                  {t('mealPlanTemplateForm.setActiveLabel')}
                </Label>
              </div>
              <p className="text-xs text-muted-foreground ml-6">
                {t(
                  'mealPlanTemplateForm.multipleActiveHint',
                  'Multiple meal plans can be active at the same time. Active plans automatically populate diary entries.'
                )}
              </p>
            </div>
            <div className="space-y-2">
              <Label id="mealPlanAutoLogLabel">
                {t('mealPlanTemplateForm.autoLogLabel', 'Add to diary')}
              </Label>
              <RadioGroup
                aria-labelledby="mealPlanAutoLogLabel"
                value={autoLog ? 'auto' : 'planned'}
                onValueChange={(value) => setAutoLog(value === 'auto')}
              >
                <Label
                  htmlFor="autoLogPlanned"
                  className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-1 hover:bg-muted"
                >
                  <RadioGroupItem value="planned" id="autoLogPlanned" />
                  <span>
                    {t('mealPlanTemplateForm.autoLogPlanned', 'I add them')}
                    <span className="block text-sm font-normal text-muted-foreground">
                      {t(
                        'mealPlanTemplateForm.autoLogPlannedHint',
                        'Items show as Planned each day.'
                      )}
                    </span>
                  </span>
                </Label>
                <Label
                  htmlFor="autoLogAuto"
                  className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-1 hover:bg-muted"
                >
                  <RadioGroupItem value="auto" id="autoLogAuto" />
                  <span>
                    {t('mealPlanTemplateForm.autoLogAuto', 'Automatically')}
                    <span className="block text-sm font-normal text-muted-foreground">
                      {t(
                        'mealPlanTemplateForm.autoLogAutoHint',
                        'Each day is filled in ahead of time.'
                      )}
                    </span>
                  </span>
                </Label>
              </RadioGroup>
            </div>
            <Accordion
              type="multiple"
              className="space-y-4"
              value={openDays}
              onValueChange={setOpenDays}
            >
              {daysOfWeek.map((day, dayIndex) => {
                const dailyTotals = calculateDailyNutrition(dayIndex);
                const hasDailyAssignments = extendedAssignments.some(
                  (a) => a.day_of_week === dayIndex
                );
                const locked = isDayLocked(dayIndex);

                return (
                  <AccordionItem
                    value={String(dayIndex)}
                    key={dayIndex}
                    className="rounded-lg border px-4"
                    disabled={locked}
                  >
                    <AccordionTrigger>
                      <div className="flex items-center gap-2">
                        <h3 className="text-lg font-semibold">{day}</h3>
                        {masterDay === dayIndex && (
                          <Badge variant="secondary" className="text-xs">
                            {t('mealPlanTemplateForm.syncSource', 'Source')}
                          </Badge>
                        )}
                      </div>
                      {locked ? (
                        <div className="flex items-center gap-1 text-sm text-muted-foreground">
                          <Lock className="h-3 w-3" aria-hidden="true" />
                          {t(
                            'mealPlanTemplateForm.syncedWithDay',
                            'Synced with {{day}}',
                            { day: daysOfWeek[masterDay ?? 0] }
                          )}
                        </div>
                      ) : (
                        hasDailyAssignments && (
                          <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                            <span className="font-medium">
                              {energyText(dailyTotals.totalCalories)}
                            </span>
                            <span className="text-blue-500">
                              {t(
                                'mealPlanTemplateForm.pTotalProteing',
                                'P: {{totalProtein}}g',
                                {
                                  totalProtein:
                                    dailyTotals.totalProtein.toFixed(1),
                                }
                              )}
                            </span>
                            <span className="text-green-500">
                              {t(
                                'mealPlanTemplateForm.cTotalCarbsg',
                                'C: {{totalCarbs}}g',
                                {
                                  totalCarbs: dailyTotals.totalCarbs.toFixed(1),
                                }
                              )}
                            </span>
                            <span className="text-yellow-500">
                              {t(
                                'mealPlanTemplateForm.fTotalFatg',
                                'F: {{totalFat}}g',
                                { totalFat: dailyTotals.totalFat.toFixed(1) }
                              )}
                            </span>
                          </div>
                        )
                      )}
                    </AccordionTrigger>
                    <AccordionContent>
                      {hasDailyAssignments && (
                        <div className="flex justify-end mb-2">
                          <Button
                            type="button"
                            variant="outline"
                            className="min-h-11"
                            disabled={
                              extendedAssignments.length !== assignments.length
                            }
                            onClick={() => setCopySourceDay(dayIndex)}
                            aria-label={t(
                              'mealPlanTemplateForm.copyDayNamed',
                              'Copy to… ({{day}})',
                              { day }
                            )}
                          >
                            <Copy className="mr-2 h-4 w-4" aria-hidden="true" />
                            {extendedAssignments.length !== assignments.length
                              ? t('common.loading', 'Loading…')
                              : t('mealPlanTemplateForm.copyDay', 'Copy to…')}
                          </Button>
                        </div>
                      )}
                      <div className="grid grid-cols-2 gap-4">
                        {mealTypes.map((mealType) => {
                          const mealTypeTotals = calculateMealTypeNutrition(
                            dayIndex,
                            mealType
                          );
                          const assignmentsForMealType =
                            extendedAssignments.filter(
                              (a) =>
                                a.day_of_week === dayIndex &&
                                a.meal_type.toLowerCase() ===
                                  mealType.toLowerCase()
                            );

                          return (
                            <div
                              key={mealType}
                              className="p-4 border rounded-lg"
                            >
                              <h4 className="font-semibold capitalize">
                                {mealType}
                              </h4>
                              <DndContext
                                sensors={reorderSensors}
                                collisionDetection={closestCenter}
                                onDragEnd={handleReorder}
                              >
                                <SortableContext
                                  items={assignmentsForMealType.map(
                                    (assignment) =>
                                      String(
                                        extendedAssignments.indexOf(assignment)
                                      )
                                  )}
                                  strategy={verticalListSortingStrategy}
                                >
                                  <div className="space-y-2 mt-2">
                                    {assignmentsForMealType.map(
                                      (assignment) => {
                                        const actualIndex =
                                          extendedAssignments.indexOf(
                                            assignment
                                          );
                                        const itemName =
                                          assignment.item_type === 'meal'
                                            ? assignment.meal_name
                                            : assignment.food_name;
                                        const {
                                          calories,
                                          protein,
                                          carbs,
                                          fat,
                                        } =
                                          scaleAssignmentNutrition(assignment);
                                        const images = usableFoodImages(
                                          assignment.images
                                        );
                                        const image = images[0] ?? null;

                                        return (
                                          <SortableRow
                                            key={actualIndex}
                                            id={String(actualIndex)}
                                            handleLabel={t(
                                              'mealPlanTemplateForm.reorder',
                                              'Reorder {{name}}',
                                              { name: itemName ?? '' }
                                            )}
                                            // Nutrition still loading: the two lists
                                            // are not aligned yet.
                                            disabled={
                                              extendedAssignments.length !==
                                              assignments.length
                                            }
                                          >
                                            {(handle) => (
                                              <div className="flex items-start gap-3 rounded-md border bg-gray-50 p-3 dark:bg-gray-800">
                                                {image && (
                                                  <button
                                                    type="button"
                                                    className="flex-shrink-0 self-center rounded-md focus:outline-none focus:ring-2 focus:ring-ring"
                                                    onClick={() =>
                                                      openLightbox(
                                                        images,
                                                        0,
                                                        itemName ?? undefined
                                                      )
                                                    }
                                                    aria-label={t(
                                                      'food.viewImages',
                                                      'View images'
                                                    )}
                                                  >
                                                    <img
                                                      src={image}
                                                      alt={itemName ?? ''}
                                                      className="h-16 w-16 rounded-md object-cover"
                                                      loading="lazy"
                                                      onError={(e) => {
                                                        const button =
                                                          e.currentTarget
                                                            .parentElement;
                                                        if (button) {
                                                          button.style.display =
                                                            'none';
                                                        }
                                                      }}
                                                    />
                                                  </button>
                                                )}
                                                <div className="min-w-0 flex-1 space-y-2">
                                                  <div className="flex items-start justify-between gap-2">
                                                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                                                      <span className="font-medium">
                                                        {itemName}
                                                      </span>
                                                      {assignment.brand ? (
                                                        <Badge
                                                          variant="secondary"
                                                          className="text-xs"
                                                        >
                                                          {assignment.brand}
                                                        </Badge>
                                                      ) : null}
                                                    </div>
                                                    <div className="flex shrink-0 items-center gap-1">
                                                      <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-11 w-11"
                                                        onClick={() =>
                                                          handleEditAssignment(
                                                            actualIndex
                                                          )
                                                        }
                                                        title={t(
                                                          'mealPlanTemplateForm.editQuantity',
                                                          'Edit quantity'
                                                        )}
                                                        aria-label={t(
                                                          'mealPlanTemplateForm.editQuantity',
                                                          'Edit quantity'
                                                        )}
                                                      >
                                                        <Edit className="h-4 w-4" />
                                                      </Button>
                                                      <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-11 w-11"
                                                        onClick={() =>
                                                          handleRemoveAssignment(
                                                            actualIndex
                                                          )
                                                        }
                                                        title={t(
                                                          'mealPlanTemplateForm.remove',
                                                          'Remove'
                                                        )}
                                                        aria-label={t(
                                                          'mealPlanTemplateForm.remove',
                                                          'Remove'
                                                        )}
                                                      >
                                                        <X className="h-4 w-4" />
                                                      </Button>
                                                      {assignmentsForMealType.length >
                                                        1 && (
                                                        <span className="ml-1 inline-flex">
                                                          {handle}
                                                        </span>
                                                      )}
                                                    </div>
                                                  </div>
                                                  <div className="flex flex-col sm:flex-row justify-between text-sm text-muted-foreground">
                                                    <div>
                                                      {assignment.quantity || 1}{' '}
                                                      {assignment.unit ||
                                                        t(
                                                          'mealPlanTemplateForm.serving',
                                                          'serving'
                                                        )}
                                                    </div>
                                                    <div className="flex space-x-3 mt-1 sm:mt-0">
                                                      <span>
                                                        {energyText(calories)}
                                                      </span>
                                                      <span className="text-blue-500">
                                                        {t(
                                                          'mealPlanTemplateForm.pProteing',
                                                          'P: {{protein}}g',
                                                          {
                                                            protein:
                                                              protein.toFixed(
                                                                1
                                                              ),
                                                          }
                                                        )}
                                                      </span>
                                                      <span className="text-green-500">
                                                        {t(
                                                          'mealPlanTemplateForm.cCarbsg',
                                                          'C: {{carbs}}g',
                                                          {
                                                            carbs:
                                                              carbs.toFixed(1),
                                                          }
                                                        )}
                                                      </span>
                                                      <span className="text-yellow-500">
                                                        {t(
                                                          'mealPlanTemplateForm.fFatg',
                                                          'F: {{fat}}g',
                                                          {
                                                            fat: fat.toFixed(1),
                                                          }
                                                        )}
                                                      </span>
                                                    </div>
                                                  </div>
                                                </div>
                                              </div>
                                            )}
                                          </SortableRow>
                                        );
                                      }
                                    )}
                                  </div>
                                </SortableContext>
                              </DndContext>
                              {assignmentsForMealType.length > 0 && (
                                <div className="text-xs text-muted-foreground mt-2 p-2 bg-muted rounded">
                                  <Trans
                                    i18nKey="mealPlanTemplateForm.totalEnergyPGC"
                                    defaults={
                                      '<strong>Total:</strong> {{totalCalories}} | P: {{totalProtein}}g | C: {{totalCarbs}}g | F: {{totalFat}}g'
                                    }
                                    values={{
                                      totalCalories: energyText(
                                        mealTypeTotals.totalCalories
                                      ),
                                      totalProtein:
                                        mealTypeTotals.totalProtein.toFixed(1),
                                      totalCarbs:
                                        mealTypeTotals.totalCarbs.toFixed(1),
                                      totalFat:
                                        mealTypeTotals.totalFat.toFixed(1),
                                    }}
                                    components={{ strong: <strong /> }}
                                  />
                                </div>
                              )}
                              <div className="flex space-x-2 mt-2">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() =>
                                    handleAddFood(dayIndex, mealType)
                                  }
                                >
                                  {t(
                                    'mealPlanTemplateForm.addFoodOrMealButton'
                                  )}
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      {hasDailyAssignments && (
                        <div className="mt-4 p-3 bg-primary/5 rounded-lg border border-primary/20">
                          <h4 className="font-semibold text-sm mb-2">
                            {t('mealPlanTemplateForm.dailyTotal', {
                              day,
                              defaultValue: `Daily Total for ${day}`,
                            })}
                          </h4>
                          <div className="text-sm space-x-4">
                            <span className="font-medium">
                              {energyText(dailyTotals.totalCalories)}
                            </span>
                            <span className="text-blue-500">
                              {t(
                                'mealPlanTemplateForm.pTotalProteing',
                                'P: {{totalProtein}}g',
                                {
                                  totalProtein:
                                    dailyTotals.totalProtein.toFixed(1),
                                }
                              )}
                            </span>
                            <span className="text-green-500">
                              {t(
                                'mealPlanTemplateForm.cTotalCarbsg',
                                'C: {{totalCarbs}}g',
                                {
                                  totalCarbs: dailyTotals.totalCarbs.toFixed(1),
                                }
                              )}
                            </span>
                            <span className="text-yellow-500">
                              {t(
                                'mealPlanTemplateForm.fTotalFatg',
                                'F: {{totalFat}}g',
                                { totalFat: dailyTotals.totalFat.toFixed(1) }
                              )}
                            </span>
                          </div>
                        </div>
                      )}
                    </AccordionContent>
                  </AccordionItem>
                );
              })}
            </Accordion>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button onClick={handleSave}>{t('common.saveChanges')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ImageLightbox {...lightboxProps} />

      <FoodSearchDialog
        open={isFoodSelectionOpen}
        onOpenChange={setIsFoodSelectionOpen}
        onFoodSelect={(item, type) => handleFoodSelected(item, type)}
        title={t('mealPlanTemplateForm.addFoodToMealPlanTitle')}
        description={t('mealPlanTemplateForm.addFoodToMealPlanDescription')}
      />

      {selectedFood && (
        <FoodUnitSelector
          key={`${selectedFood.id}-${editingAssignmentIndex ?? 'new'}`}
          food={selectedFood}
          open={isFoodUnitSelectorOpen}
          onOpenChange={setIsFoodUnitSelectorOpen}
          onSelect={handleFoodUnitSelected}
          initialQuantity={
            editingAssignmentIndex !== null
              ? extendedAssignments[editingAssignmentIndex]?.quantity
              : undefined
          }
          initialUnit={
            editingAssignmentIndex !== null
              ? extendedAssignments[editingAssignmentIndex]?.unit
              : undefined
          }
          initialVariantId={
            editingAssignmentIndex !== null
              ? extendedAssignments[editingAssignmentIndex]?.variant_id
              : undefined
          }
        />
      )}

      <CopyDayDialog
        fromDay={copySourceDay}
        dayNames={daysOfWeek}
        itemCounts={countAssignmentsByDay(assignments)}
        onCopy={handleCopyDay}
        onClose={() => setCopySourceDay(null)}
      />

      {selectedMeal && (
        <MealUnitSelector
          key={`${selectedMeal?.id}-${isMealUnitSelectorOpen}`}
          meal={selectedMeal}
          open={isMealUnitSelectorOpen}
          onOpenChange={setIsMealUnitSelectorOpen}
          onSelect={handleMealUnitSelected}
        />
      )}
    </>
  );
};

export default MealPlanTemplateForm;
