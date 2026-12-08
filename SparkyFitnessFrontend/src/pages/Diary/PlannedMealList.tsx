import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarClock } from 'lucide-react';
import {
  sumPlannedNutrition,
  type PlannedMealItem,
  type PlannedRowState,
} from '@workspace/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { usableFoodImages } from '@/utils/foodImages';
import { cn } from '@/lib/utils';
import { usePreferences } from '@/contexts/PreferencesContext';
import {
  formatNutrientValue,
  getNutrientMetadata,
} from '@/utils/nutrientUtils';
import type { UserCustomNutrient } from '@/types/customNutrient';
import {
  MOBILE_ENTRY_NUTRIENT_LIMIT,
  MOBILE_NUTRIENT_LABEL_OVERRIDES,
} from './mobileEntryNutrients';
import { formatTimeOfDayString } from '@/utils/timeFormatters';
import type { PlannedActions } from '@/hooks/Diary/usePlannedActions';

interface PlannedMealRowProps {
  item: PlannedMealItem;
  /** The meal's add and skip, which keep the row in place while they run. */
  actions: Pick<PlannedActions, 'add' | 'skip'>;
  /** Set while an add, skip or undo of this row is under way. */
  state?: PlannedRowState;
  energyUnit: 'kcal' | 'kJ';
  convertEnergy: (
    value: number,
    fromUnit: 'kcal' | 'kJ',
    toUnit: 'kcal' | 'kJ'
  ) => number;
  /** Opens the card's picture viewer; the thumbnail is a button when given. */
  onOpenImages?: (images: string[], index: number, title?: string) => void;
  /** Opens the full edit (amount, serving, meal, day, time). */
  onEdit: (item: PlannedMealItem) => void;
  /** Nutrients shown on the row, the same ones the meal's entries show. */
  nutrients?: string[];
  customNutrients?: UserCustomNutrient[];
  /** Phone-width layout, matching the entry rows' cards. */
  isMobile?: boolean;
  /** The drag grip, when the meal can be reordered. */
  handle?: ReactNode;
}

const DEFAULT_PLANNED_NUTRIENTS = ['calories', 'protein', 'carbs', 'fat'];

/** What Add to diary will write for `nutrient`, or null when it isn't known. */
const plannedNutrientValue = (
  item: PlannedMealItem,
  nutrient: string
): number | null => {
  if (item.nutrition) {
    const value =
      (item.nutrition as Record<string, unknown>)[nutrient] ??
      item.nutrition.custom_nutrients[nutrient];
    return typeof value === 'number' ? value : null;
  }
  return nutrient === 'calories' ? item.calories : null;
};

const formatQuantity = (quantity: number, unit: string) =>
  `${Number.isInteger(quantity) ? quantity : Number(quantity.toFixed(2))} ${unit}`;

const formatMacro = (value: number) =>
  (Number.isFinite(value) ? value : 0).toFixed(1);

/** Protein, carbs, and fat in the same colors as a meal plan. */
export const PlannedMacroFigures = ({
  protein,
  carbs,
  fat,
}: {
  protein: number;
  carbs: number;
  fat: number;
}) => {
  const { t } = useTranslation();
  return (
    <>
      <span className="text-blue-500">
        {t('plannedMeals.protein', 'P: {{amount}}g', {
          amount: formatMacro(protein),
        })}
      </span>
      <span className="text-green-500">
        {t('plannedMeals.carbs', 'C: {{amount}}g', {
          amount: formatMacro(carbs),
        })}
      </span>
      <span className="text-yellow-500">
        {t('plannedMeals.fat', 'F: {{amount}}g', {
          amount: formatMacro(fat),
        })}
      </span>
    </>
  );
};

interface PlannedAddAllButtonProps {
  actions: Pick<PlannedActions, 'addAll' | 'openItems' | 'isAdding'>;
}

/** Adds every planned item of a meal to the diary, with one Undo. */
export const PlannedAddAllButton = ({ actions }: PlannedAddAllButtonProps) => {
  const { t } = useTranslation();
  const items = actions.openItems;
  if (items.length < 2) return null;
  return (
    <Button
      type="button"
      variant="outline"
      disabled={actions.isAdding}
      onClick={() => void actions.addAll(items)}
    >
      {t('plannedMeals.addAll', 'Add all {{count}} to diary', {
        count: items.length,
      })}
    </Button>
  );
};

/**
 * The look of a held row. An undone add starts faded and an undone skip
 * starts closed, then each changes on the next frame so the CSS animates.
 */
const useRowLook = (state: PlannedRowState | undefined) => {
  const [started, setStarted] = useState(false);
  const waiting = (state === 'unsettling' || state === 'entering') && !started;
  useEffect(() => {
    if (!waiting) return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setStarted(true));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [waiting]);
  const faded = state === 'settled' || (state === 'unsettling' && waiting);
  return {
    /** Added: the dashed border, the badge and the buttons fade out. */
    faded,
    /** Skipped: the row dims while the server confirms. */
    dimmed: state === 'dimmed' || state === 'collapsing',
    /** Closed up: confirmed skip, or an undone skip about to open. */
    closed: state === 'collapsing' || (state === 'entering' && waiting),
    /** Clips the row only while its height animates. */
    clipped: state === 'collapsing' || state === 'entering',
  };
};

/**
 * One planned item in a diary meal: a meal plan's item or a one-off. It is
 * not a diary entry, so nothing here counts toward the day's totals until the
 * person adds it. It sits in the meal's list among the logged rows.
 */
export const PlannedMealRow = ({
  item,
  actions,
  state,
  energyUnit,
  convertEnergy,
  onOpenImages,
  onEdit,
  nutrients = DEFAULT_PLANNED_NUTRIENTS,
  customNutrients = [],
  isMobile = false,
  handle,
}: PlannedMealRowProps) => {
  const { t } = useTranslation();
  const { timeFormat } = usePreferences();
  const look = useRowLook(state);
  // A row being added, skipped or put back takes no more clicks.
  const busy = state !== undefined;
  const energyLabel =
    energyUnit === 'kcal'
      ? t('common.kcalUnit', 'kcal')
      : t('common.kJUnit', 'kJ');
  const images = usableFoodImages(item.images);
  const image = images[0] ?? null;
  const cells = nutrients.flatMap((nutrient) => {
    const value = plannedNutrientValue(item, nutrient);
    return value === null ? [] : [{ nutrient, value }];
  });
  const editLabel = t('plannedMeals.editNamed', 'Edit {{name}}', {
    name: item.name,
  });
  const timeChip = item.entry_time ? (
    <button
      type="button"
      onClick={() => onEdit(item)}
      title={editLabel}
      aria-label={`${formatTimeOfDayString(item.entry_time, timeFormat)}, ${editLabel}`}
      className="w-fit rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:bg-blue-900/30 dark:text-blue-300 dark:hover:bg-blue-900/50"
    >
      {formatTimeOfDayString(item.entry_time, timeFormat)}
    </button>
  ) : null;
  const buttons = (
    <>
      <Button
        variant="outline"
        className="min-h-11"
        disabled={busy}
        onClick={() => onEdit(item)}
        aria-label={editLabel}
      >
        {t('plannedMeals.edit', 'Edit')}
      </Button>
      <Button
        className="min-h-11 flex-1 sm:flex-none"
        disabled={busy}
        onClick={() => actions.add(item)}
      >
        {t('plannedMeals.addToDiary', 'Add to diary')}
      </Button>
      <Button
        variant="ghost"
        className="min-h-11"
        disabled={busy}
        onClick={() => actions.skip(item)}
        aria-label={t('plannedMeals.skipNamed', 'Skip {{name}} for this day', {
          name: item.name,
        })}
      >
        {t('plannedMeals.skip', 'Skip')}
      </Button>
    </>
  );
  const badge = (
    <Badge
      variant="outline"
      className={cn(
        'w-fit gap-1 text-xs transition-opacity duration-200',
        look.faded && 'opacity-0'
      )}
    >
      <CalendarClock className="h-3 w-3" aria-hidden="true" />
      {item.template_id === null && !item.template_name
        ? t('plannedMeals.oneOffBadge', 'Planned · one-off')
        : t('plannedMeals.badge', 'Planned')}
    </Badge>
  );
  const nutrientLabel = (nutrient: string) => {
    const metadata = getNutrientMetadata(nutrient, customNutrients);
    const override = isMobile
      ? MOBILE_NUTRIENT_LABEL_OVERRIDES[nutrient]
      : undefined;
    return override
      ? t(override.label, override.defaultLabel)
      : t(metadata.label, metadata.defaultLabel);
  };
  const nutrientText = (nutrient: string, value: number) => {
    const metadata = getNutrientMetadata(nutrient, customNutrients);
    return nutrient === 'calories'
      ? `${Math.round(convertEnergy(value, 'kcal', energyUnit))} ${energyLabel}`
      : `${formatNutrientValue(nutrient, value, customNutrients)} ${metadata.unit}`;
  };
  const foodsLine =
    item.foods.length > 0
      ? item.foods
          .map(
            (food) => `${food.name} ${formatQuantity(food.quantity, food.unit)}`
          )
          .join(' · ')
      : null;

  // The dashed border sits on top of the row, so it fades instead of
  // snapping to the logged row's look.
  const dashedOverlay = cn(
    "before:pointer-events-none before:absolute before:inset-0 before:rounded-[inherit] before:border-2 before:border-dashed before:border-muted-foreground/40 before:transition-opacity before:duration-200 before:content-['']",
    look.faded && 'before:opacity-0'
  );
  // Dims a skipped row and closes it up once the skip is confirmed.
  const frame = (row: ReactNode) => (
    <div
      className={cn(
        'grid grid-rows-[1fr] transition-[grid-template-rows,opacity] duration-[450ms] ease-out',
        look.dimmed && 'opacity-35',
        look.closed && 'grid-rows-[0fr] opacity-0'
      )}
      aria-busy={busy || undefined}
    >
      <div className={cn('min-h-0', look.clipped && 'overflow-hidden')}>
        {row}
      </div>
    </div>
  );

  if (isMobile) {
    const calories = cells.find((c) => c.nutrient === 'calories');
    const others = cells
      .filter((c) => c.nutrient !== 'calories')
      .slice(0, MOBILE_ENTRY_NUTRIENT_LIMIT);
    return frame(
      <div
        className={cn(
          // The logged row's own border, under a dashed one that fades.
          'relative rounded-xl border bg-card p-4 shadow-sm transition-[border-color] duration-200 dark:bg-secondary/50',
          dashedOverlay,
          !look.faded && 'border-transparent'
        )}
      >
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
          <div className="min-w-0">
            <div className="flex items-start gap-3">
              {image && (
                <button
                  type="button"
                  className="flex-shrink-0 rounded-md focus:outline-none focus:ring-2 focus:ring-ring"
                  disabled={!onOpenImages}
                  onClick={() => onOpenImages?.(images, 0, item.name)}
                  aria-label={t('food.viewImages', 'View images')}
                >
                  <img
                    src={image}
                    alt={item.name}
                    className="h-12 w-12 rounded-md object-cover"
                    loading="lazy"
                    onError={(e) => {
                      const button = e.currentTarget.parentElement;
                      if (button) button.style.display = 'none';
                    }}
                  />
                </button>
              )}
              <div className="min-w-0">
                <div className="text-base font-semibold leading-tight text-card-foreground">
                  {item.name}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  {item.brand && <span>{item.brand}</span>}
                  {item.brand && <span aria-hidden="true">&bull;</span>}
                  <span>{formatQuantity(item.quantity, item.unit)}</span>
                  {timeChip}
                  {badge}
                </div>
              </div>
            </div>
            {foodsLine && (
              <p className="mt-2 text-xs text-muted-foreground">{foodsLine}</p>
            )}
          </div>
          {calories && (
            <div className="text-right">
              <div
                className={cn(
                  'text-xl font-semibold leading-none',
                  getNutrientMetadata('calories', customNutrients).color
                )}
              >
                {Math.round(convertEnergy(calories.value, 'kcal', energyUnit))}
              </div>
              <div className="mt-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                {energyLabel}
              </div>
            </div>
          )}
        </div>
        {others.length > 0 && (
          <div
            className="mt-3 grid gap-2 border-t pt-3"
            style={{
              gridTemplateColumns: `repeat(${others.length}, minmax(0, 1fr))`,
            }}
          >
            {others.map(({ nutrient, value }) => (
              <div key={nutrient} className="min-w-0">
                <div
                  className={cn(
                    'text-sm font-medium leading-tight',
                    getNutrientMetadata(nutrient, customNutrients).color
                  )}
                >
                  {nutrientText(nutrient, value).replace(' ', '')}
                </div>
                <div className="mt-1 truncate text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                  {nutrientLabel(nutrient)}
                </div>
              </div>
            ))}
          </div>
        )}
        {/* A logged row has no button bar: it fades, then closes up. */}
        <div
          className={cn(
            'grid grid-rows-[1fr] [transition:opacity_200ms_ease,grid-template-rows_200ms_ease_200ms]',
            look.faded && 'pointer-events-none grid-rows-[0fr] opacity-0'
          )}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="mt-3 flex items-center gap-2 border-t pt-3">
              {buttons}
              {handle && <div className="ml-auto">{handle}</div>}
            </div>
          </div>
        </div>
      </div>
    );
  }
  return frame(
    <div
      className={cn(
        'relative flex flex-col justify-between gap-4 rounded-lg bg-gray-50 p-3 dark:bg-gray-800 sm:flex-row sm:items-center',
        dashedOverlay
      )}
    >
      {image && (
        <button
          type="button"
          className="flex-shrink-0 self-start rounded-md focus:outline-none focus:ring-2 focus:ring-ring sm:self-center"
          disabled={!onOpenImages}
          onClick={() => onOpenImages?.(images, 0, item.name)}
          aria-label={t('food.viewImages', 'View images')}
        >
          <img
            src={image}
            alt={item.name}
            className="h-16 w-16 rounded-md object-cover"
            loading="lazy"
            onError={(e) => {
              // Hide the button too, so no empty target is left behind.
              const button = e.currentTarget.parentElement;
              if (button) button.style.display = 'none';
            }}
          />
        </button>
      )}
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex flex-col gap-2 sm:flex-row sm:items-center">
          <span className="font-medium">{item.name}</span>
          {item.brand && (
            <Badge variant="secondary" className="w-fit text-xs">
              {item.brand}
            </Badge>
          )}
          <span className="text-sm text-gray-500">
            {formatQuantity(item.quantity, item.unit)}
          </span>
          {timeChip}
          {badge}
        </div>
        {cells.length > 0 && (
          <div
            className="mt-2 grid w-full gap-x-4 gap-y-2 text-xs sm:text-sm"
            style={{
              gridTemplateColumns: 'repeat(auto-fit, minmax(60px, 1fr))',
            }}
          >
            {cells.map(({ nutrient, value }) => {
              const metadata = getNutrientMetadata(nutrient, customNutrients);
              const isEnergy = nutrient === 'calories';
              const display = isEnergy
                ? Math.round(
                    convertEnergy(value, 'kcal', energyUnit)
                  ).toString()
                : formatNutrientValue(nutrient, value, customNutrients);
              return (
                <div key={nutrient} className="min-w-[60px] text-center">
                  <div className={`font-medium ${metadata.color}`}>
                    {display} {isEnergy ? energyLabel : metadata.unit}
                  </div>
                  <div className="text-[10px] text-gray-500 sm:text-xs">
                    {t(metadata.label, metadata.defaultLabel)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {foodsLine && (
          <p className="mt-2 text-sm text-muted-foreground">{foodsLine}</p>
        )}
      </div>
      <div
        className={cn(
          'flex items-center gap-2 transition-opacity duration-200',
          look.faded && 'pointer-events-none opacity-0'
        )}
      >
        {buttons}
        {handle}
      </div>
    </div>
  );
};

/** "Planned:" subtotal under a meal's rows, when more than one item is planned. */
export const PlannedSubtotal = ({
  items,
  energyUnit,
  convertEnergy,
}: Pick<PlannedMealRowProps, 'energyUnit' | 'convertEnergy'> & {
  items: PlannedMealItem[];
}) => {
  const { t } = useTranslation();
  if (items.length < 2 || !items.some((item) => item.nutrition != null)) {
    return null;
  }
  const subtotal = sumPlannedNutrition(items);
  const energyLabel =
    energyUnit === 'kcal'
      ? t('common.kcalUnit', 'kcal')
      : t('common.kJUnit', 'kJ');
  return (
    <div className="rounded bg-muted p-2 text-xs text-muted-foreground">
      <span className="font-semibold text-foreground">
        {t('plannedMeals.subtotal', 'Planned:')}
      </span>{' '}
      {Math.round(convertEnergy(subtotal.calories, 'kcal', energyUnit))}{' '}
      {energyLabel}
      <span className="mx-1">|</span>
      <span className="inline-flex gap-x-3">
        <PlannedMacroFigures
          protein={subtotal.protein}
          carbs={subtotal.carbs}
          fat={subtotal.fat}
        />
      </span>
    </div>
  );
};
