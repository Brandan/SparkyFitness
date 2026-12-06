import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  Copy,
  Edit,
  Trash2,
  History,
  Utensils,
  ClipboardCopy,
  PlusCircle,
  Users,
  Clock,
  MoreHorizontal,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import MealTimesDialog from './MealTimesDialog';
import type { MealTimeRow } from '@/utils/mealTimes';
import { useState } from 'react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { format, parse } from 'date-fns';
import EnhancedFoodSearch from '../../components/FoodSearch/FoodSearch';
import { FOOD_SEARCH_DIALOG_CONTENT_CLASS } from '../../components/FoodSearch/foodSearchDialogLayout';
import { usePreferences } from '@/contexts/PreferencesContext';
import { useIsMobile } from '@/hooks/use-mobile';
import { debug } from '@/utils/logging';
import {
  getNutrientMetadata,
  formatNutrientValue,
} from '@/utils/nutrientUtils';
import {
  type CopiedItemKind,
  useCopyFoodEntriesFromYesterdayMutation,
  useCopyFoodEntryItemMutation,
} from '@/hooks/Diary/useFoodEntries';
import { toast } from '@/hooks/use-toast';
import CopyFoodEntryDialog from './CopyFoodEntryDialog';
import {
  PlannedAddAllButton,
  PlannedMacroFigures,
  PlannedMealRow,
  PlannedSubtotal,
} from './PlannedMealList';
import PlannedItemEditDialog from './PlannedItemEditDialog';
import {
  sumPlannedNutrition,
  toHourMinute,
  type PlannedMealItem,
} from '@workspace/shared';
import type { Food, FoodEntry, GlycemicIndex } from '@/types/food';
import type { Meal, FoodEntryMeal } from '@/types/meal';
import { formatTimeOfDayString } from '@/utils/timeFormatters';
import { DndContext, closestCenter } from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { useMealReorder } from '@/hooks/Diary/useMealReorder';
import SortableRow from '@/components/SortableRow';
import {
  MOBILE_ENTRY_NUTRIENT_LIMIT,
  MOBILE_NUTRIENT_LABEL_OVERRIDES,
} from './mobileEntryNutrients';
interface MealTotals {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  dietary_fiber: number;
  sugars?: number;
  sodium?: number;
  cholesterol?: number;
  saturated_fat?: number;
  monounsaturated_fat?: number;
  polyunsaturated_fat?: number;
  trans_fat?: number;
  potassium?: number;
  vitamin_a?: number;
  vitamin_c?: number;
  iron?: number;
  caffeine_mg?: number;
  water_ml?: number;
  alcohol_g?: number;
  calcium?: number;
  glycemic_index?: GlycemicIndex;
  custom_nutrients?: Record<string, number>;
}

import type { UserCustomNutrient } from '@/types/customNutrient';
import { DEFAULT_NUTRIENTS } from '@/constants/nutrients';
import { useSearchParams } from 'react-router-dom';
import { cn } from '@/lib/utils';
import AllergenBadges from '@/components/AllergenBadges';
import { diaryEntryImages, usableFoodImages } from '@/utils/foodImages';
import { useImageLightbox } from '@/hooks/Foods/useImageLightbox';
import ImageLightbox from '@/components/ImageLightbox';
import { PlannedProgressBar, VarianceBadge } from './PlannedVariance';
import { getPlannedVariance } from './plannedVarianceMath';

interface MealCardProps {
  meal: {
    name: string;
    type: string;
    entries: (FoodEntry | FoodEntryMeal)[];
    targetCalories?: number;
    selectedDate: string;
  };
  totals: MealTotals;
  selectedDate: string;
  /** `planned` is true when the food is to be planned, not logged as eaten. */
  onFoodSelect: (
    item: Food | Meal,
    mealType: string,
    planned?: boolean
  ) => void;
  onEditEntry: (entry: FoodEntry | FoodEntryMeal) => void;
  onRemoveEntry: (
    itemId: string,
    itemType: 'foodEntry' | 'foodEntryMeal'
  ) => Promise<void>;
  getEntryNutrition: (entry: FoodEntry | FoodEntryMeal) => MealTotals;
  onCopyClick: (mealType: string) => void;
  onCopyFamilyClick: (mealType: string) => void;
  onConvertToMealClick: (mealType: string) => void;
  energyUnit: 'kcal' | 'kJ';
  convertEnergy: (
    value: number,
    fromUnit: 'kcal' | 'kJ',
    toUnit: 'kcal' | 'kJ'
  ) => number;
  customNutrients?: UserCustomNutrient[]; // Add customNutrients prop
  /** Items a "show as planned" plan has for this meal; not in any total. */
  plannedItems?: PlannedMealItem[];
  /** The meal type's id; reordering waits for it. */
  mealTypeId?: string;
  shouldOpenFoodSearch?: boolean;
  onFoodSearchClose?: () => void;
}

const MealCard = ({
  meal,
  totals,
  onFoodSelect,
  onEditEntry,
  onRemoveEntry,
  getEntryNutrition,
  onCopyClick,
  onCopyFamilyClick,
  onConvertToMealClick,
  energyUnit,
  convertEnergy,
  shouldOpenFoodSearch,
  onFoodSearchClose,
  selectedDate,
  customNutrients = [], // Default to empty array
  plannedItems = [],
  mealTypeId,
}: MealCardProps) => {
  const { t } = useTranslation();
  const {
    loggingLevel,
    nutrientDisplayPreferences,
    getDateRelationToToday,
    timeFormat,
  } = usePreferences();
  const isMobile = useIsMobile();
  const platform = isMobile ? 'mobile' : 'desktop';

  const selectedDateRelation = getDateRelationToToday(selectedDate);

  const [internalFoodSearchOpen, setInternalFoodSearchOpen] = useState(false);
  // Nothing chosen yet means follow the day: a future day plans, any other logs.
  const [planChoice, setPlanChoice] = useState<'eaten' | 'planned' | null>(
    null
  );
  const planning =
    (planChoice ??
      (selectedDateRelation === 'future' ? 'planned' : 'eaten')) === 'planned';
  // One viewer for the whole card; the clicked row supplies its own images.
  const { lightboxProps, openLightbox } = useImageLightbox();

  // Check if food search is open to handle state changes
  const isFoodSearchOpen = shouldOpenFoodSearch || internalFoodSearchOpen;

  const handleFoodSearchOpenChange = (open: boolean) => {
    setInternalFoodSearchOpen(open);
    if (!open) setPlanChoice(null);
    if (!open && onFoodSearchClose) {
      onFoodSearchClose();
    }
  };
  const [searchParams] = useSearchParams();
  const highlightFoodId = searchParams.get('highlight') ?? null;
  const { mutate: copyFoodEntriesFromYesterday } =
    useCopyFoodEntriesFromYesterdayMutation();
  const { mutate: copyFoodEntryItem } = useCopyFoodEntryItemMutation();
  const [copyingItem, setCopyingItem] = useState<{
    kind: CopiedItemKind;
    id: string;
    name: string;
  } | null>(null);
  const getEnergyUnitString = (unit: 'kcal' | 'kJ'): string => {
    return unit === 'kcal'
      ? t('common.kcalUnit', 'kcal')
      : t('common.kJUnit', 'kJ');
  };
  debug(loggingLevel, 'MealCard: Component rendered for meal:', meal.name);
  debug(loggingLevel, 'MealCard: meal.entries:', meal.entries);
  const [editingFood, setEditingFood] = useState<Food | null>(null); // Changed from editingFoodEntry to editingFood
  // Drag to reorder: logged and planned rows share one stored order.
  const reorder = useMealReorder({
    entries: meal.entries,
    plannedItems,
    date: selectedDate,
    mealTypeId,
  });
  const canReorder = reorder.canReorder;
  const [editingPlanned, setEditingPlanned] = useState<PlannedMealItem | null>(
    null
  );
  const [timesOpen, setTimesOpen] = useState(false);
  // The logged rows in diary order, for setting the meal's times at once.
  const timeRows: MealTimeRow[] = reorder.rows.flatMap((row) => {
    if (row.type !== 'logged') return [];
    const isLoggedMeal = 'foods' in row.entry && 'entry_date' in row.entry;
    return [
      {
        kind: isLoggedMeal
          ? ('foodEntryMeal' as const)
          : ('foodEntry' as const),
        id: row.entry.id,
        name: row.name,
        time: toHourMinute(row.entry.entry_time),
      },
    ];
  });

  const quickInfoPreferences =
    nutrientDisplayPreferences.find(
      (p) => p.view_group === 'quick_info' && p.platform === platform
    ) ||
    nutrientDisplayPreferences.find(
      (p) => p.view_group === 'quick_info' && p.platform === 'desktop'
    );
  const foodDatabasePreferences =
    nutrientDisplayPreferences.find(
      (p) => p.view_group === 'food_database' && p.platform === platform
    ) ||
    nutrientDisplayPreferences.find(
      (p) => p.view_group === 'food_database' && p.platform === 'desktop'
    );

  // Create a base list of summable nutrients
  const baseSummableNutrients = [
    'calories',
    'protein',
    'carbs',
    'fat',
    'dietary_fiber',
    'sugars',
    'sodium',
    'cholesterol',
    'saturated_fat',
    'monounsaturated_fat',
    'polyunsaturated_fat',
    'trans_fat',
    'potassium',
    'vitamin_a',
    'vitamin_c',
    'iron',
    'calcium',
    'caffeine_mg',
    // Summable like the rest: a meal states the water it holds. The hydration
    // ring still owns the day total, which is computed from its own arm.
    'water_ml',
    'alcohol_g',
  ];

  // Add custom nutrient names to summable nutrients list if they exist
  const summableNutrients = [
    ...baseSummableNutrients,
    ...customNutrients
      .filter((cn) => !baseSummableNutrients.includes(cn.name))
      .map((cn) => cn.name),
  ];

  const quickInfoNutrients = quickInfoPreferences
    ? quickInfoPreferences.visible_nutrients
    : DEFAULT_NUTRIENTS;

  debug(loggingLevel, 'MealCard: isMobile:', isMobile);
  debug(loggingLevel, 'MealCard: platform:', platform);
  debug(loggingLevel, 'MealCard: quickInfoPreferences:', quickInfoPreferences);
  debug(
    loggingLevel,
    'MealCard: foodDatabasePreferences:',
    foodDatabasePreferences
  );

  const visibleNutrientsForGrid = quickInfoNutrients.filter((nutrient) =>
    summableNutrients.includes(nutrient)
  );

  const handleCopyFromYesterday = () => {
    copyFoodEntriesFromYesterday({
      mealType: meal.type,
      targetDate: selectedDate,
    });
  };

  const handleCopyItem = (targetDate: string, targetMealType: string) => {
    if (!copyingItem) return;
    copyFoodEntryItem(
      {
        kind: copyingItem.kind,
        id: copyingItem.id,
        targetDate,
        targetMealType,
      },
      {
        onSuccess: () =>
          toast({
            title: t('diary.copyItemSuccess', 'Copied to {{meal}}, {{date}}.', {
              meal: t(`common.${targetMealType.toLowerCase()}`, targetMealType),
              date: format(parse(targetDate, 'yyyy-MM-dd', new Date()), 'PPP'),
            }),
          }),
      }
    );
  };

  const plannedNutrition = sumPlannedNutrition(plannedItems);
  const plannedDisplay = Math.round(
    convertEnergy(plannedNutrition.calories, 'kcal', energyUnit)
  );
  const mealVariance = getPlannedVariance(
    totals.calories,
    plannedNutrition.calories,
    meal.targetCalories ?? 0
  );
  const plannedMacrosKnown = plannedItems.some(
    (item) => item.nutrition != null
  );

  const plannedRowProps = {
    selectedDate,
    mealName: meal.name,
    energyUnit,
    convertEnergy,
    onOpenImages: openLightbox,
    nutrients: visibleNutrientsForGrid,
    customNutrients,
    isMobile,
    onEdit: setEditingPlanned,
  };

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4">
            <div className="min-w-0 sm:flex-1">
              <div className="flex items-center gap-2">
                <CardTitle className="text-lg sm:text-xl dark:text-slate-300">
                  {meal.name}
                </CardTitle>
                <span className="text-xs sm:text-sm text-gray-500">
                  {Math.round(
                    convertEnergy(totals.calories, 'kcal', energyUnit)
                  )}
                  {!!meal.targetCalories && (
                    <span>{` / ${Math.round(
                      convertEnergy(meal.targetCalories, 'kcal', energyUnit)
                    )}`}</span>
                  )}
                  {getEnergyUnitString(energyUnit)}
                  {mealVariance && (
                    <>
                      {' · '}
                      <VarianceBadge
                        variance={mealVariance}
                        format={(n) =>
                          Math.round(
                            convertEnergy(n, 'kcal', energyUnit)
                          ).toLocaleString()
                        }
                        unit={` ${getEnergyUnitString(energyUnit)}`}
                        showWord
                        warnOver
                        title={t(
                          'diary.variance.mealTitle',
                          "Eaten plus planned vs this meal's target"
                        )}
                        className="text-xs sm:text-sm"
                      />
                    </>
                  )}
                  {plannedDisplay > 0 && (
                    <span>
                      {` · +${plannedDisplay} ${t('diary.planned', 'planned')}`}
                      {plannedMacrosKnown && (
                        <>
                          {' · '}
                          <span className="inline-flex gap-x-3">
                            <PlannedMacroFigures
                              protein={plannedNutrition.protein}
                              carbs={plannedNutrition.carbs}
                              fat={plannedNutrition.fat}
                            />
                          </span>
                        </>
                      )}
                    </span>
                  )}
                </span>
              </div>
              {!!meal.targetCalories && (
                <PlannedProgressBar
                  className="mt-2 max-w-md"
                  eaten={totals.calories}
                  planned={plannedNutrition.calories}
                  goal={meal.targetCalories}
                  color="#16a34a"
                />
              )}
            </div>
            <div className="flex flex-wrap gap-2 sm:gap-4 justify-end">
              <PlannedAddAllButton
                items={plannedItems}
                selectedDate={selectedDate}
                mealName={meal.name}
              />
              <Dialog
                open={isFoodSearchOpen}
                onOpenChange={handleFoodSearchOpenChange}
              >
                <DialogTrigger asChild>
                  <Button
                    size="default"
                    onClick={() =>
                      debug(
                        loggingLevel,
                        `MealCard: Add Food button clicked for ${meal.name}.`
                      )
                    }
                    title={t('mealCard.addFoodTo', 'Add Food to')}
                  >
                    <Utensils className="w-4 h-4" />
                  </Button>
                </DialogTrigger>
                <DialogContent className={FOOD_SEARCH_DIALOG_CONTENT_CLASS}>
                  <DialogHeader>
                    <DialogTitle>
                      {t('mealCard.addFoodToMeal', {
                        mealName: t(`common.${meal.type}`, meal.name),
                        defaultValue: `Add Food to ${t(
                          `common.${meal.type}`,
                          meal.name
                        )}`,
                      })}
                    </DialogTitle>
                    <DialogDescription>
                      {t('mealCard.searchFoodsForMeal', {
                        mealName: t(
                          `common.${meal.type}`,
                          meal.name
                        ).toLowerCase(),
                        defaultValue: `Search for foods to add to your ${t(
                          `common.${meal.type}`,
                          meal.name
                        ).toLowerCase()}.`,
                      })}
                      <br />
                      <span className="text-red-500">
                        {(selectedDateRelation === 'past' &&
                          t(
                            'foodDiary.pastDateWarning',
                            'Warning: You are adding food entries for a past date.'
                          )) ||
                          (selectedDateRelation === 'future' &&
                            !planning &&
                            t(
                              'foodDiary.futureDateWarning',
                              'Warning: You are adding food entries for a future date.'
                            )) ||
                          ''}
                      </span>
                    </DialogDescription>
                  </DialogHeader>
                  <Tabs
                    value={planning ? 'planned' : 'eaten'}
                    onValueChange={(value) =>
                      setPlanChoice(value === 'planned' ? 'planned' : 'eaten')
                    }
                  >
                    <TabsList className="grid w-full grid-cols-2 h-auto">
                      <TabsTrigger value="eaten" className="min-h-11">
                        {t('mealCard.logEaten', 'Eaten')}
                      </TabsTrigger>
                      <TabsTrigger value="planned" className="min-h-11">
                        {t('mealCard.logPlanned', 'Planned')}
                      </TabsTrigger>
                    </TabsList>
                  </Tabs>
                  <EnhancedFoodSearch
                    mealType={meal.type}
                    onFoodSelect={(item, type) => {
                      if (type === 'food') {
                        debug(
                          loggingLevel,
                          'MealCard: Food selected in search:',
                          item
                        );
                        onFoodSelect(item as Food, meal.type, planning);
                      } else {
                        debug(
                          loggingLevel,
                          'MealCard: Meal selected in search:',
                          item
                        );
                        onFoodSelect(item as Meal, meal.type, planning);
                      }
                    }}
                  />
                </DialogContent>
              </Dialog>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="default"
                    aria-label={t(
                      'mealCard.moreActions',
                      'More for {{mealName}}',
                      {
                        mealName: meal.name,
                      }
                    )}
                    title={t('mealCard.moreActions', 'More for {{mealName}}', {
                      mealName: meal.name,
                    })}
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-56">
                  <DropdownMenuItem
                    className="min-h-11"
                    disabled={timeRows.length === 0}
                    onSelect={() => setTimesOpen(true)}
                  >
                    <Clock className="mr-2 h-4 w-4" />
                    {t('mealCard.setTimes', 'Set times…')}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="min-h-11"
                    onSelect={handleCopyFromYesterday}
                  >
                    <History className="mr-2 h-4 w-4" />
                    {t('diary.copyAllFromYesterday', 'Copy all from yesterday')}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="min-h-11"
                    onSelect={() => onCopyClick(meal.type)}
                  >
                    <ClipboardCopy className="mr-2 h-4 w-4" />
                    {t('mealCard.copyToDay', 'Copy to another day…')}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="min-h-11"
                    onSelect={() => onCopyFamilyClick(meal.type)}
                  >
                    <Users className="mr-2 h-4 w-4" />
                    {t('diary.copyFamilyTitle', 'Copy Food with Family')}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="min-h-11"
                    onSelect={() => onConvertToMealClick(meal.type)}
                  >
                    <PlusCircle className="mr-2 h-4 w-4" />
                    {t('mealCreation.convertToMeal', 'Create Meal from Diary')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {reorder.rows.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              {t('foodDiary.noFoodsAddedYet', 'No foods added yet')}
            </div>
          ) : (
            <>
              <DndContext
                sensors={reorder.sensors}
                collisionDetection={closestCenter}
                onDragEnd={reorder.handleDragEnd}
              >
                <SortableContext
                  items={reorder.itemKeys}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="space-y-3">
                    {reorder.rows.map((row) => {
                      const reorderHandleLabel = t(
                        'diary.reorder.handle',
                        'Reorder {{name}}',
                        { name: row.name }
                      );
                      if (row.type === 'planned') {
                        return (
                          <SortableRow
                            key={row.key}
                            id={row.key}
                            handleLabel={reorderHandleLabel}
                            disabled={reorder.isSaving}
                          >
                            {(handle) => (
                              <PlannedMealRow
                                {...plannedRowProps}
                                item={row.item}
                                handle={canReorder ? handle : undefined}
                              />
                            )}
                          </SortableRow>
                        );
                      }
                      const item = row.entry;
                      const entryNutrition = getEntryNutrition(item);
                      const isFoodEntryMeal =
                        'foods' in item && 'entry_date' in item; // More robust check for FoodEntryMeal
                      const isFoodEntry = !isFoodEntryMeal;
                      const isFromMealPlan =
                        isFoodEntry &&
                        (item as FoodEntry).meal_plan_template_id;
                      const entryName = isFoodEntryMeal
                        ? (item as FoodEntryMeal).name
                        : (item as FoodEntry).food_name;
                      const entryDescription = isFoodEntryMeal
                        ? (item as FoodEntryMeal).description
                        : (item as FoodEntry).brand_name;
                      const quantity = (item as FoodEntry | FoodEntryMeal)
                        .quantity;
                      const unit = (item as FoodEntry | FoodEntryMeal).unit;
                      const servingLabel = [quantity, unit]
                        .filter(
                          (value) => value !== undefined && value !== null
                        )
                        .join(' ');
                      const entryIsHighlighted =
                        'food_id' in item &&
                        (item as FoodEntry).food_id === highlightFoodId;
                      // Food entries: per-entry override, else the food's own image.
                      // Logged meals: the meal template's image.
                      const entryImages = isFoodEntry
                        ? diaryEntryImages(item as FoodEntry)
                        : (() => {
                            const override = usableFoodImages(
                              (item as FoodEntryMeal).images
                            );
                            return override.length > 0
                              ? override
                              : usableFoodImages(
                                  (item as FoodEntryMeal).meal_images
                                );
                          })();
                      const entryImageSrc = entryImages[0] ?? null;

                      // Determine glycemic index directly from the entryNutrition object
                      const giValue: GlycemicIndex | undefined | null =
                        entryNutrition.glycemic_index ?? null;
                      const validGiValues: GlycemicIndex[] = [
                        'Very Low',
                        'Low',
                        'Medium',
                        'High',
                        'Very High',
                      ];

                      debug(
                        loggingLevel,
                        `MealCard: Rendering item: ${
                          isFoodEntryMeal
                            ? (item as FoodEntryMeal).name
                            : (item as FoodEntry).food_name
                        }, GI Value: ${giValue}, quickInfoNutrients includes GI: ${quickInfoNutrients.includes(
                          'glycemic_index'
                        )}, giValue is valid: ${
                          giValue != null &&
                          validGiValues.includes(giValue as GlycemicIndex)
                        }`
                      );

                      const getNutrientDisplay = (nutrient: string) => {
                        const metadata = getNutrientMetadata(
                          nutrient,
                          customNutrients
                        );
                        const value =
                          (entryNutrition[
                            nutrient as keyof MealTotals
                          ] as number) ??
                          entryNutrition.custom_nutrients?.[nutrient] ??
                          0;

                        const displayValue =
                          nutrient === 'calories'
                            ? Math.round(
                                convertEnergy(value, 'kcal', energyUnit)
                              ).toString()
                            : formatNutrientValue(
                                nutrient,
                                value,
                                customNutrients
                              );

                        const unitDisplay =
                          nutrient === 'calories'
                            ? getEnergyUnitString(energyUnit)
                            : metadata.unit;

                        return { metadata, displayValue, unitDisplay };
                      };

                      const mobileCalories = visibleNutrientsForGrid.includes(
                        'calories'
                      )
                        ? getNutrientDisplay('calories')
                        : null;
                      const mobileNutrients = visibleNutrientsForGrid
                        .filter((nutrient) => nutrient !== 'calories')
                        .slice(0, MOBILE_ENTRY_NUTRIENT_LIMIT);

                      const timeChipLabel = t(
                        'diary.editTimeNamed',
                        'Edit {{name}}',
                        { name: entryName ?? '' }
                      );

                      if (isMobile) {
                        return (
                          <SortableRow
                            key={row.key}
                            id={row.key}
                            handleLabel={reorderHandleLabel}
                            disabled={reorder.isSaving}
                          >
                            {(handle) => (
                              <div
                                className={cn(
                                  'rounded-xl border bg-card p-4 shadow-sm transition-colors duration-300 dark:bg-secondary/50',
                                  entryIsHighlighted &&
                                    'border-2 border-blue-500'
                                )}
                              >
                                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
                                  <div className="min-w-0">
                                    <div className="text-base font-semibold leading-tight text-card-foreground">
                                      {entryName}
                                    </div>
                                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                                      {entryDescription && (
                                        <span className="break-words">
                                          {entryDescription}
                                        </span>
                                      )}
                                      {entryDescription && servingLabel && (
                                        <span aria-hidden="true">&bull;</span>
                                      )}
                                      {servingLabel && (
                                        <span>{servingLabel}</span>
                                      )}
                                      {item.entry_time && (
                                        <>
                                          <span aria-hidden="true">&bull;</span>
                                          <button
                                            type="button"
                                            onClick={() => onEditEntry(item)}
                                            title={timeChipLabel}
                                            aria-label={`${formatTimeOfDayString(item.entry_time, timeFormat)}, ${timeChipLabel}`}
                                            className="rounded font-medium text-blue-600 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-blue-400"
                                          >
                                            {formatTimeOfDayString(
                                              item.entry_time,
                                              timeFormat
                                            )}
                                          </button>
                                        </>
                                      )}
                                      {isFromMealPlan && (
                                        <Badge
                                          variant="outline"
                                          className="text-[10px]"
                                        >
                                          {t('mealCard.fromPlan', 'From Plan')}
                                        </Badge>
                                      )}
                                      {giValue &&
                                        validGiValues.includes(
                                          giValue as GlycemicIndex
                                        ) &&
                                        quickInfoNutrients.includes(
                                          'glycemic_index'
                                        ) && (
                                          <Badge
                                            variant="secondary"
                                            className="text-[10px] font-medium"
                                          >
                                            {t(
                                              'diary.mealCard.gi',
                                              'GI: {{giValue}}',
                                              {
                                                giValue,
                                              }
                                            )}
                                          </Badge>
                                        )}
                                    </div>
                                    {isFoodEntry && (
                                      <AllergenBadges
                                        allergens={
                                          (item as FoodEntry).allergens
                                        }
                                        traces={(item as FoodEntry).traces}
                                      />
                                    )}
                                  </div>
                                  {mobileCalories && (
                                    <div className="text-right">
                                      <div
                                        className={cn(
                                          'text-xl font-semibold leading-none',
                                          mobileCalories.metadata.color
                                        )}
                                      >
                                        {mobileCalories.displayValue}
                                      </div>
                                      <div className="mt-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                                        {mobileCalories.unitDisplay}
                                      </div>
                                    </div>
                                  )}
                                </div>

                                {mobileNutrients.length > 0 && (
                                  <div
                                    className="mt-3 grid gap-2 border-t pt-3"
                                    style={{
                                      gridTemplateColumns: `repeat(${mobileNutrients.length}, minmax(0, 1fr))`,
                                    }}
                                  >
                                    {mobileNutrients.map((nutrient) => {
                                      const {
                                        metadata,
                                        displayValue,
                                        unitDisplay,
                                      } = getNutrientDisplay(nutrient);
                                      const labelOverride =
                                        MOBILE_NUTRIENT_LABEL_OVERRIDES[
                                          nutrient
                                        ];

                                      return (
                                        <div key={nutrient} className="min-w-0">
                                          <div
                                            className={cn(
                                              'text-sm font-medium leading-tight',
                                              metadata.color
                                            )}
                                          >
                                            {displayValue}
                                            {unitDisplay}
                                          </div>
                                          <div className="mt-1 truncate text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                                            {labelOverride
                                              ? t(
                                                  labelOverride.label,
                                                  labelOverride.defaultLabel
                                                )
                                              : t(
                                                  metadata.label,
                                                  metadata.defaultLabel
                                                )}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}

                                <div className="mt-3 flex items-center gap-2 border-t pt-2">
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    className="h-9 w-9 text-muted-foreground"
                                    onClick={() => {
                                      debug(
                                        loggingLevel,
                                        'MealCard: Edit entry button clicked:',
                                        item.id
                                      );
                                      onEditEntry(item);
                                    }}
                                    title={t('common.edit', 'Edit')}
                                  >
                                    <Edit className="h-4 w-4" />
                                  </Button>
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    className="h-9 w-9 text-muted-foreground"
                                    onClick={() =>
                                      setCopyingItem({
                                        kind: isFoodEntryMeal
                                          ? 'foodEntryMeal'
                                          : 'foodEntry',
                                        id: item.id,
                                        name: entryName ?? '',
                                      })
                                    }
                                    title={t('diary.copyItem', 'Copy')}
                                    aria-label={t('diary.copyItem', 'Copy')}
                                  >
                                    <Copy className="h-4 w-4" />
                                  </Button>
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    className="h-9 w-9 text-muted-foreground"
                                    onClick={() => {
                                      debug(
                                        loggingLevel,
                                        'MealCard: Remove entry button clicked:',
                                        item.id
                                      );
                                      onRemoveEntry(
                                        item.id,
                                        isFoodEntryMeal
                                          ? 'foodEntryMeal'
                                          : 'foodEntry'
                                      );
                                    }}
                                    title={t('common.delete', 'Delete')}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                  {canReorder && (
                                    <div className="ml-auto">{handle}</div>
                                  )}
                                </div>
                              </div>
                            )}
                          </SortableRow>
                        );
                      }

                      return (
                        <SortableRow
                          key={row.key}
                          id={row.key}
                          handleLabel={reorderHandleLabel}
                          disabled={reorder.isSaving}
                        >
                          {(handle) => (
                            <div
                              className={cn(
                                'flex flex-col sm:flex-row sm:items-center justify-between p-3 bg-gray-50 dark:bg-gray-800 rounded-lg gap-4 transition-colors duration-300',
                                entryIsHighlighted && 'border-2 border-blue-500'
                              )}
                            >
                              {entryImageSrc && (
                                <button
                                  type="button"
                                  className="flex-shrink-0 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                                  onClick={() =>
                                    openLightbox(
                                      entryImages,
                                      0,
                                      entryName ?? undefined
                                    )
                                  }
                                  aria-label={t(
                                    'food.viewImages',
                                    'View images'
                                  )}
                                >
                                  <img
                                    src={entryImageSrc}
                                    alt={entryName ?? ''}
                                    className="w-16 h-16 object-cover rounded-md cursor-zoom-in"
                                    loading="lazy"
                                    onError={(e) => {
                                      // A dead provider link shouldn't leave a broken icon.
                                      e.currentTarget.style.display = 'none';
                                    }}
                                  />
                                </button>
                              )}
                              <div className="flex-1">
                                <div className="flex flex-col sm:flex-row sm:items-center gap-2 mb-1">
                                  <span className="font-medium">
                                    {entryName}
                                  </span>
                                  {entryDescription ? (
                                    <Badge
                                      variant="secondary"
                                      className="text-xs w-fit"
                                    >
                                      {entryDescription}
                                    </Badge>
                                  ) : null}
                                  <span className="text-sm text-gray-500">
                                    {servingLabel}
                                  </span>
                                  {item.entry_time && (
                                    <button
                                      type="button"
                                      onClick={() => onEditEntry(item)}
                                      title={timeChipLabel}
                                      aria-label={`${formatTimeOfDayString(item.entry_time, timeFormat)}, ${timeChipLabel}`}
                                      className="w-fit text-xs bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full dark:bg-blue-900/30 dark:text-blue-300 font-medium hover:bg-blue-100 dark:hover:bg-blue-900/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    >
                                      {formatTimeOfDayString(
                                        item.entry_time,
                                        timeFormat
                                      )}
                                    </button>
                                  )}
                                  {isFromMealPlan && (
                                    <Badge
                                      variant="outline"
                                      className="text-xs w-fit"
                                    >
                                      {t('mealCard.fromPlan', 'From Plan')}
                                    </Badge>
                                  )}
                                  {giValue &&
                                    validGiValues.includes(
                                      giValue as GlycemicIndex
                                    ) &&
                                    quickInfoNutrients.includes(
                                      'glycemic_index'
                                    ) && (
                                      <Badge
                                        variant="secondary"
                                        className="text-xs w-fit font-medium px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 dark:bg-transparent dark:text-purple-600"
                                      >
                                        {t(
                                          'diary.mealCard.gi',
                                          'GI: {{giValue}}',
                                          {
                                            giValue,
                                          }
                                        )}
                                      </Badge>
                                    )}
                                </div>
                                <div
                                  className="grid gap-x-4 gap-y-2 text-xs sm:text-sm mt-2 w-full"
                                  style={{
                                    gridTemplateColumns: `repeat(auto-fit, minmax(${isMobile ? '60px' : '80px'}, 1fr))`,
                                  }}
                                >
                                  {visibleNutrientsForGrid.map((nutrient) => {
                                    const {
                                      metadata,
                                      displayValue,
                                      unitDisplay,
                                    } = getNutrientDisplay(nutrient);

                                    return (
                                      <div
                                        key={nutrient}
                                        className="text-center min-w-[60px]"
                                      >
                                        <div
                                          className={`font-medium ${metadata.color}`}
                                        >
                                          {displayValue} {unitDisplay}
                                        </div>
                                        <div className="text-[10px] sm:text-xs text-gray-500">
                                          {t(
                                            metadata.label,
                                            metadata.defaultLabel
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                                {isFoodEntry && (
                                  <AllergenBadges
                                    allergens={(item as FoodEntry).allergens}
                                    traces={(item as FoodEntry).traces}
                                  />
                                )}
                              </div>
                              <div className="flex items-center space-x-2">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => {
                                    debug(
                                      loggingLevel,
                                      'MealCard: Edit entry button clicked:',
                                      item.id
                                    );
                                    onEditEntry(item); // Pass the item directly
                                  }}
                                  title={t('common.edit', 'Edit')}
                                >
                                  <Edit className="h-4 w-4" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    setCopyingItem({
                                      kind: isFoodEntryMeal
                                        ? 'foodEntryMeal'
                                        : 'foodEntry',
                                      id: item.id,
                                      name: entryName ?? '',
                                    })
                                  }
                                  title={t('diary.copyItem', 'Copy')}
                                  aria-label={t('diary.copyItem', 'Copy')}
                                >
                                  <Copy className="h-4 w-4" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => {
                                    debug(
                                      loggingLevel,
                                      'MealCard: Remove entry button clicked:',
                                      item.id
                                    );
                                    onRemoveEntry(
                                      item.id,
                                      isFoodEntryMeal
                                        ? 'foodEntryMeal'
                                        : 'foodEntry'
                                    );
                                  }}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </Button>
                                {canReorder && handle}
                              </div>
                            </div>
                          )}
                        </SortableRow>
                      );
                    })}
                  </div>
                </SortableContext>
              </DndContext>

              {plannedItems.length > 1 && (
                <div className="mt-3">
                  <PlannedSubtotal
                    items={plannedItems}
                    energyUnit={energyUnit}
                    convertEnergy={convertEnergy}
                  />
                </div>
              )}

              {meal.entries.length > 0 && (
                <div className="space-y-3 mt-3">
                  <Separator />

                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center pt-2 gap-4">
                    <span className="font-semibold dark:text-slate-300">
                      {t('mealCard.mealTotal', {
                        mealName: t(`common.${meal.type}`, meal.name),
                        defaultValue: `${meal.name} Total:`,
                      })}
                    </span>
                    <div
                      className="grid gap-x-2 gap-y-2 text-xs sm:text-sm w-full sm:w-[35%] sm:ml-auto"
                      style={{
                        gridTemplateColumns: `repeat(auto-fit, minmax(${isMobile ? '40px' : '60px'}, 1fr))`,
                      }}
                    >
                      {visibleNutrientsForGrid.map((nutrient) => {
                        const metadata = getNutrientMetadata(
                          nutrient,
                          customNutrients
                        );
                        const val = totals[nutrient as keyof MealTotals];
                        const value =
                          (typeof val === 'number' || typeof val === 'string'
                            ? val
                            : totals.custom_nutrients?.[nutrient]) ?? 0;

                        const displayValue =
                          nutrient === 'calories'
                            ? Math.round(
                                convertEnergy(Number(value), 'kcal', energyUnit)
                              ).toString()
                            : formatNutrientValue(
                                nutrient,
                                value,
                                customNutrients
                              );

                        const unitDisplay =
                          nutrient === 'calories'
                            ? getEnergyUnitString(energyUnit)
                            : metadata.unit;

                        return (
                          <div
                            key={nutrient}
                            className="text-center min-w-[40px]"
                          >
                            <div className={`font-bold ${metadata.color}`}>
                              {displayValue} {unitDisplay}
                            </div>
                            <div className="text-xs text-gray-500">
                              {t(metadata.label, metadata.defaultLabel)}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <MealTimesDialog
        open={timesOpen}
        mealName={meal.name}
        rows={timeRows}
        timeFormat={timeFormat}
        onClose={() => setTimesOpen(false)}
      />

      <PlannedItemEditDialog
        item={editingPlanned}
        date={selectedDate}
        onClose={() => setEditingPlanned(null)}
      />

      <CopyFoodEntryDialog
        isOpen={copyingItem !== null}
        onClose={() => setCopyingItem(null)}
        onCopy={handleCopyItem}
        sourceMealType={meal.type}
        itemName={copyingItem?.name ?? ''}
        initialDate={selectedDate}
      />

      {/* Edit Food Database Dialog */}
      {editingFood && (
        <Dialog
          open={true}
          onOpenChange={(open) => !open && setEditingFood(null)}
        >
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                {t('mealCard.editFoodDatabase', 'Edit Food Database')}
              </DialogTitle>
              <DialogDescription>
                {t(
                  'mealCard.editFoodDatabaseDescription',
                  'Edit the nutritional information for this food in your database.'
                )}
              </DialogDescription>
            </DialogHeader>
            <p className="text-red-500">
              {t(
                'mealCard.editingTemporarilyUnavailable',
                'Editing food details is temporarily unavailable due to schema changes.'
              )}
            </p>
          </DialogContent>
        </Dialog>
      )}
      <ImageLightbox {...lightboxProps} />
    </>
  );
};

export default MealCard;
