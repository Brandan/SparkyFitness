import React, { useEffect, useRef, useState } from 'react';
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, TextInput, View } from 'react-native';
import Toast from 'react-native-toast-message';
import { useCSSVariable } from 'uniwind';
import {
  sumPlannedNutrition,
  type PlannedRowState,
  type PlannedItemChanges,
  type PlannedMealItem,
  type PlannedNutrition,
} from '@workspace/shared';
import Button from './ui/Button';
import FoodThumbnail from './FoodThumbnail';
import { useFoodImageSourceContext } from './FoodImageSourceProvider';
import { useOpenLightbox } from './LightboxProvider';
import { usableFoodImages } from '../utils/foodImages';
import { usePlannedMealMutations } from '../hooks/usePlannedMeals';
import type { PlannedActions } from '../hooks/usePlannedActions';
import { useEnergyUnit } from '../hooks/useEnergyUnit';
import { energyUnitLabel, formatEnergyNumber } from '../utils/energyUnit';
import { DECIMAL_INPUT_REGEX, parseDecimalInput } from '../utils/numericInput';
import { formatTimeLabel } from '../utils/entryTimeDisplay';
import { getMealTypeDisplayLabel } from '../utils/mealNutrition';
import { useMealTypes } from '../hooks/useMealTypes';
import { useFoodVariants } from '../hooks/useFoodVariants';
import { usePreferences } from '../hooks/usePreferences';
import CalendarSheet, { type CalendarSheetRef } from './CalendarSheet';
import TimeSheet, { type TimeSheetRef } from './TimeSheet';
import DateSelectRow from './DateSelectRow';

/** How long the border and buttons take to fade, in ms. */
const FADE_MS = 200;

interface PlannedMealRowProps {
  item: PlannedMealItem;
  /** The day the item is planned on. */
  date: string;
  actions: Pick<PlannedActions, 'add' | 'skip'>;
  /** How the row looks while an add, skip or undo is under way. */
  state?: PlannedRowState;
}

const formatQuantity = (quantity: number, unit: string) =>
  `${Number.isInteger(quantity) ? quantity : Number(quantity.toFixed(2))} ${unit}`;

const formatAmount = (quantity: number) =>
  String(Number.isInteger(quantity) ? quantity : Number(quantity.toFixed(2)));

/**
 * Changes a planned item: amount, serving, meal, day and time. A meal plan's
 * item is changed for this day only (the server makes a one-off copy).
 */
const PlannedItemEditor: React.FC<{
  item: PlannedMealItem;
  date: string;
  disabled: boolean;
  onSave: (changes: PlannedItemChanges) => void;
  onCancel: () => void;
}> = ({ item, date, disabled, onSave, onCancel }) => {
  const { t } = useTranslation();
  const { mealTypes } = useMealTypes();
  const { preferences } = usePreferences();
  const isFood = item.item_type === 'food' && item.food_id !== null;
  const { variants } = useFoodVariants(item.food_id ?? '', {
    enabled: isFood,
  });
  const calendarRef = useRef<CalendarSheetRef>(null);
  const timeSheetRef = useRef<TimeSheetRef>(null);

  const [text, setText] = useState(formatAmount(item.quantity));
  const [variantId, setVariantId] = useState(item.variant_id ?? '');
  const [unit, setUnit] = useState(item.unit);
  const [mealTypeId, setMealTypeId] = useState(item.meal_type_id);
  const [day, setDay] = useState(date);
  const [time, setTime] = useState(item.entry_time ?? '');

  const parsed = parseDecimalInput(text);
  const valid = Number.isFinite(parsed) && parsed > 0;
  const servings = isFood ? (variants ?? []) : [];

  const changes = (): PlannedItemChanges => {
    const result: PlannedItemChanges = {};
    if (parsed !== item.quantity) result.quantity = parsed;
    if (isFood && variantId && variantId !== item.variant_id) {
      result.variant_id = variantId;
    }
    if (unit !== item.unit) result.unit = unit;
    if (mealTypeId !== item.meal_type_id) result.meal_type_id = mealTypeId;
    if (day !== date) result.date = day;
    const newTime = time || null;
    if (newTime !== (item.entry_time ?? null)) result.entry_time = newTime;
    return result;
  };

  const chip = (
    key: string,
    label: string,
    selected: boolean,
    onPress: () => void
  ) => (
    <Pressable
      key={key}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      className={`min-h-11 justify-center rounded-full border px-4 ${
        selected
          ? 'border-accent-primary bg-accent-primary/10'
          : 'border-border-subtle'
      }`}
    >
      <Text
        className={`text-sm ${
          selected ? 'text-accent-primary font-semibold' : 'text-text-primary'
        }`}
      >
        {label}
      </Text>
    </Pressable>
  );

  return (
    <View className="gap-3">
      <View className="gap-1">
        <Text className="text-sm text-text-secondary">
          {t('plannedMeals.amount', {
            defaultValue: 'Amount ({{unit}})',
            unit,
          })}
        </Text>
        <TextInput
          className="rounded-lg border border-border-subtle bg-raised px-3 py-3 text-base text-text-primary"
          value={text}
          onChangeText={(next) => {
            if (next === '' || DECIMAL_INPUT_REGEX.test(next)) setText(next);
          }}
          keyboardType="decimal-pad"
          selectTextOnFocus
          accessibilityLabel={t('plannedMeals.amountNamed', {
            defaultValue: 'Amount of {{name}}',
            name: item.name,
          })}
        />
        {!valid ? (
          <Text className="text-sm text-text-secondary">
            {t('plannedMeals.amountInvalid', {
              defaultValue: 'Enter an amount above 0.',
            })}
          </Text>
        ) : null}
      </View>

      {servings.length > 1 ? (
        <View className="gap-1">
          <Text className="text-sm text-text-secondary">
            {t('plannedMeals.serving', { defaultValue: 'Serving' })}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {servings.map((variant) =>
              chip(
                variant.id,
                `${formatAmount(Number(variant.serving_size))} ${variant.serving_unit}`,
                variant.id === variantId,
                () => {
                  // A new serving starts at one serving of it.
                  setVariantId(variant.id);
                  setUnit(variant.serving_unit);
                  setText(formatAmount(Number(variant.serving_size)));
                }
              )
            )}
          </View>
        </View>
      ) : null}

      <View className="gap-1">
        <Text className="text-sm text-text-secondary">
          {t('plannedMeals.meal', { defaultValue: 'Meal' })}
        </Text>
        <View className="flex-row flex-wrap gap-2">
          {mealTypes.map((type) =>
            chip(
              type.id,
              getMealTypeDisplayLabel(type, t),
              type.id === mealTypeId,
              () => setMealTypeId(type.id)
            )
          )}
        </View>
      </View>

      <View className="flex-row flex-wrap items-center gap-x-4 gap-y-2">
        <DateSelectRow
          date={day}
          onPress={() => calendarRef.current?.present()}
        />
        <Pressable
          onPress={() => timeSheetRef.current?.present()}
          accessibilityRole="button"
          className="min-h-11 flex-row items-center"
        >
          <Text className="text-text-secondary text-base">
            {t('plannedMeals.time', { defaultValue: 'Time' })}
          </Text>
          <Text className="text-text-primary text-base font-medium mx-1.5">
            {formatTimeLabel(time, preferences?.time_format) ??
              t('plannedMeals.noTime', { defaultValue: 'None' })}
          </Text>
        </Pressable>
        {time !== '' ? (
          <Pressable
            onPress={() => setTime('')}
            accessibilityRole="button"
            className="min-h-11 justify-center"
          >
            <Text className="text-text-link text-sm font-medium">
              {t('plannedMeals.clearTime', { defaultValue: 'Clear' })}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {item.template_id !== null ? (
        <Text className="text-xs text-text-muted">
          {t('plannedMeals.editPlanItemNote', {
            defaultValue:
              'Changes apply to this day only. Your meal plan stays the same.',
          })}
        </Text>
      ) : null}

      <View className="flex-row gap-2">
        <Button
          variant="primary"
          className="flex-1 py-3"
          disabled={disabled || !valid}
          onPress={() => {
            if (!valid) return;
            const changed = changes();
            if (Object.keys(changed).length === 0) onCancel();
            else onSave(changed);
          }}
        >
          {t('plannedMeals.save', { defaultValue: 'Save' })}
        </Button>
        <Button
          variant="ghost"
          className="min-h-11 py-3 px-4"
          onPress={onCancel}
        >
          {t('plannedMeals.cancel', { defaultValue: 'Cancel' })}
        </Button>
      </View>

      <CalendarSheet
        ref={calendarRef}
        selectedDate={day}
        onSelectDate={setDay}
      />
      <TimeSheet
        ref={timeSheetRef}
        value={time}
        onSelectTime={setTime}
        timeFormat={preferences?.time_format}
      />
    </View>
  );
};

const formatMacro = (value: number) =>
  (Number.isFinite(value) ? value : 0).toFixed(1);

/** Protein, carbs, and fat in the same colors as the meal plan's daily total. */
const PlannedMacroFigures = ({
  nutrition,
  colors,
}: {
  nutrition: PlannedNutrition;
  colors: { protein: string; carbs: string; fat: string };
}) => {
  const { t } = useTranslation();
  return (
    <Text className="text-sm">
      <Text style={{ color: colors.protein }}>
        {t('plannedMeals.protein', {
          defaultValue: 'P: {{amount}}g',
          amount: formatMacro(nutrition.protein),
        })}
      </Text>
      <Text className="text-text-secondary">{'  '}</Text>
      <Text style={{ color: colors.carbs }}>
        {t('plannedMeals.carbs', {
          defaultValue: 'C: {{amount}}g',
          amount: formatMacro(nutrition.carbs),
        })}
      </Text>
      <Text className="text-text-secondary">{'  '}</Text>
      <Text style={{ color: colors.fat }}>
        {t('plannedMeals.fat', {
          defaultValue: 'F: {{amount}}g',
          amount: formatMacro(nutrition.fat),
        })}
      </Text>
    </Text>
  );
};

/** Rounded kcal when any item has a figure on record; null when none do. */
export const plannedKcal = (items: PlannedMealItem[]): number | null => {
  if (
    !items.some(
      (item) => item.nutrition != null || typeof item.calories === 'number'
    )
  ) {
    return null;
  }
  return Math.round(sumPlannedNutrition(items).calories);
};

/** Adds every planned item of a meal to the diary, with one Undo. */
export const PlannedAddAllButton: React.FC<{
  actions: Pick<PlannedActions, 'addAll' | 'openItems' | 'isAdding'>;
}> = ({ actions }) => {
  const { t } = useTranslation();
  const items = actions.openItems;
  if (items.length < 2) return null;

  return (
    <View className="items-end">
      <Button
        variant="secondary"
        className="min-h-11 py-2 px-4"
        disabled={actions.isAdding}
        onPress={() => void actions.addAll(items)}
      >
        {t('plannedMeals.addAll', {
          defaultValue: 'Add all {{count}} to diary',
          count: items.length,
        })}
      </Button>
    </View>
  );
};

/**
 * One planned item, drawn as a dashed row inside its meal's card among the
 * logged rows. It is not a diary entry and is in none of the day's totals
 * until the person adds it.
 */
export const PlannedMealRow: React.FC<PlannedMealRowProps> = ({
  item,
  date,
  actions,
  state,
}) => {
  const { t } = useTranslation();
  const energyUnit = useEnergyUnit();
  const { preferences } = usePreferences();
  const { editPlannedItemAsync, isPending } = usePlannedMealMutations(date);
  const [editing, setEditing] = useState(false);
  const getImageSource = useFoodImageSourceContext();
  const openLightbox = useOpenLightbox();
  const [proteinColor, carbsColor, fatColor] = useCSSVariable([
    '--color-cat-blue',
    '--color-cat-amber',
    '--color-cat-purple',
  ]) as [string, string, string];
  const macroColors = {
    protein: proteinColor,
    carbs: carbsColor,
    fat: fatColor,
  };

  const handleSave = (changes: PlannedItemChanges) => {
    void editPlannedItemAsync({ item, changes })
      .then(() => {
        setEditing(false);
        // A moved item leaves this meal, so say where it went.
        if (changes.date || changes.meal_type_id) {
          Toast.show({
            type: 'info',
            text1: t('plannedMeals.moved', {
              defaultValue: 'Moved {{name}}',
              name: item.name,
            }),
          });
        }
      })
      .catch(() =>
        Toast.show({
          type: 'error',
          text1: t('plannedMeals.updateError', {
            defaultValue: 'Could not change the planned food.',
          }),
        })
      );
  };

  const images = usableFoodImages(item.images);
  const image = images[0] ?? null;
  const plannedLabel = t('plannedMeals.title', { defaultValue: 'Planned' });
  const badge =
    item.template_id === null && !item.template_name
      ? `${plannedLabel} · ${t('plannedMeals.oneOff', { defaultValue: 'One-off' })}`
      : plannedLabel;
  const timeLabel = item.entry_time
    ? formatTimeLabel(item.entry_time, preferences?.time_format)
    : null;

  // While an add, skip or undo runs the row stays put: added, the dashed
  // border and the buttons fade out; skipped, the whole row dims.
  const busy = state !== undefined;
  const faded = state === 'settled';
  const dimmed = state === 'dimmed';
  const borderOpacity = useSharedValue(faded ? 0 : 1);
  const rowOpacity = useSharedValue(dimmed ? 0.35 : 1);
  useEffect(() => {
    borderOpacity.value = withTiming(faded ? 0 : 1, { duration: FADE_MS });
    rowOpacity.value = withTiming(dimmed ? 0.35 : 1, { duration: FADE_MS });
  }, [faded, dimmed, borderOpacity, rowOpacity]);
  const borderStyle = useAnimatedStyle(() => ({
    opacity: borderOpacity.value,
  }));
  const rowStyle = useAnimatedStyle(() => ({ opacity: rowOpacity.value }));

  return (
    <Animated.View
      className="rounded-lg border-2 border-transparent px-2 py-1.5 gap-2 mb-2"
      style={rowStyle}
      accessibilityState={{ busy }}
    >
      <Animated.View
        pointerEvents="none"
        className="absolute -inset-0.5 rounded-lg border-2 border-dashed border-border-strong"
        style={borderStyle}
      />
      <View className="flex-row items-center">
        {image ? (
          <View style={{ opacity: 0.85, marginRight: 8 }}>
            <FoodThumbnail
              image={image}
              getImageSource={getImageSource}
              size={56}
              showFallback={false}
              onPress={() => openLightbox(images, 0, item.name)}
            />
          </View>
        ) : null}
        <View className="flex-1 mr-2">
          <View className="flex-row flex-wrap items-baseline">
            <Text className="text-md text-text-primary">{item.name}</Text>
            <Text className="text-sm text-text-secondary">
              {' · '}
              {formatQuantity(item.quantity, item.unit)}
            </Text>
          </View>
          <Text className="text-xs font-semibold uppercase text-text-muted">
            {timeLabel ? `${badge} · ${timeLabel}` : badge}
          </Text>
          {item.nutrition ? (
            <PlannedMacroFigures
              nutrition={item.nutrition}
              colors={macroColors}
            />
          ) : null}
          {item.foods.length > 0 && (
            <Text className="text-sm text-text-secondary">
              {item.foods
                .map(
                  (food) =>
                    `${food.name} ${formatQuantity(food.quantity, food.unit)}`
                )
                .join(' · ')}
            </Text>
          )}
        </View>
        {typeof item.calories === 'number' ? (
          <Text className="text-sm text-text-secondary font-medium mr-2">
            {formatEnergyNumber(item.calories, energyUnit)}{' '}
            {energyUnitLabel(energyUnit, t)}
          </Text>
        ) : null}
      </View>
      {editing && !busy ? (
        <PlannedItemEditor
          item={item}
          date={date}
          disabled={isPending}
          onCancel={() => setEditing(false)}
          onSave={handleSave}
        />
      ) : !faded ? (
        <Animated.View
          className="flex-row gap-2"
          entering={FadeIn.duration(FADE_MS)}
          exiting={FadeOut.duration(FADE_MS)}
        >
          <Button
            variant="ghost"
            className="min-h-11 py-3 px-4"
            disabled={isPending || busy}
            onPress={() => setEditing(true)}
            accessibilityLabel={t('plannedMeals.editNamed', {
              defaultValue: 'Edit {{name}}',
              name: item.name,
            })}
          >
            {t('plannedMeals.edit', { defaultValue: 'Edit' })}
          </Button>
          <Button
            variant="primary"
            className="flex-1 py-3"
            disabled={isPending || busy}
            onPress={() => actions.add(item)}
          >
            {t('plannedMeals.addToDiary', {
              defaultValue: 'Add to diary',
            })}
          </Button>
          <Button
            variant="ghost"
            className="min-h-11 py-3 px-4"
            disabled={isPending || busy}
            onPress={() => actions.skip(item)}
            accessibilityLabel={t('plannedMeals.skipNamed', {
              defaultValue: 'Skip {{name}} for this day',
              name: item.name,
            })}
          >
            {t('plannedMeals.skip', { defaultValue: 'Skip' })}
          </Button>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
};
