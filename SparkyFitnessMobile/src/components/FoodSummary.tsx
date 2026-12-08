import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View, Text, Pressable } from 'react-native';
import Toast from 'react-native-toast-message';
import { useCSSVariable } from 'uniwind';
import type { PlannedMealItem } from '@workspace/shared';
import type { FoodEntry } from '../types/foodEntries';
import type { DailyGoals } from '../types/goals';
import type { MealType } from '../types/mealTypes';
import Icon from './Icon';
import SignedGap from './SignedGap';
import { MEAL_CONFIG } from '../constants/meals';
import SwipeableFoodRow, { type FoodRowSelection } from './SwipeableFoodRow';
import {
  PlannedAddAllButton,
  PlannedMealRow,
  plannedKcal,
} from './PlannedMealRows';
import { useSetMealOrder } from '../hooks/usePlannedMeals';
import { buildMealRows, moveRow, type MealRow } from '../utils/mealRows';
import {
  addPlannedOnlyGroups,
  calculateEntryNutrition,
  calculateMealNutrition,
  getMealGroupLabel,
  groupFoodEntriesByMealType,
  getMealTargetCalories,
  type MealGroup,
} from '../utils/mealNutrition';
import { useEnergyUnit } from '../hooks/useEnergyUnit';
import { usePreferences } from '../hooks/usePreferences';
import { formatTimeLabel } from '../utils/entryTimeDisplay';
import { energyUnitLabel, roundedEnergy } from '../utils/energyUnit';

interface FoodSummaryProps {
  onAddToMeal?: (id: string) => void;
  renderMealActions?: (group: MealGroup) => React.ReactNode;
  foodEntries: FoodEntry[];
  /** Planned items for the day; each shows inside its own meal's card. */
  planned?: { items: PlannedMealItem[]; date: string };
  mealTypes: MealType[];
  goals?: DailyGoals;
  calorieGoal?: number;
  onAddFood?: () => void;
  onAdjustServing?: (entry: FoodEntry) => void;
  onCopyEntry?: (entry: FoodEntry) => void;
  getRowSelection?: (entry: FoodEntry) => FoodRowSelection | undefined;
  onPressMealType?: (
    mealTypeId: string | null,
    mealTypeName: string,
    entries: FoodEntry[]
  ) => void;
}

const MEAL_EMOJIS: Record<string, string> = {
  breakfast: '☕',
  lunch: '🥪',
  snack: '🍏',
  snacks: '🍏',
  dinner: '🍽️',
};

interface MealSectionProps {
  onAdd?: () => void;
  actions?: React.ReactNode;
  group: MealGroup;
  plannedItems: PlannedMealItem[];
  plannedDate?: string;
  goals?: DailyGoals;
  calorieGoal?: number;
  getRowSelection?: FoodSummaryProps['getRowSelection'];
  onAdjustServing?: (entry: FoodEntry) => void;
  onCopyEntry?: (entry: FoodEntry) => void;
  onPressMealType?: (
    mealTypeId: string | null,
    mealTypeName: string,
    entries: FoodEntry[]
  ) => void;
  isFirst?: boolean;
  isLast?: boolean;
}

const EmptyState: React.FC<{ onAddFood?: () => void }> = ({ onAddFood }) => {
  const { t } = useTranslation();
  return (
    <Pressable
      onPress={onAddFood}
      accessibilityRole="button"
      accessibilityLabel={t('foodSummary.tapToAddFood', {
        defaultValue: 'Tap to add food',
      })}
      className="rounded-xl p-4 mb-2 items-center py-6 border border-dashed border-border-strong"
    >
      <Text className="text-text-muted text-base">
        {t('foodSummary.tapToAddFood', { defaultValue: 'Tap to add food' })}
      </Text>
    </Pressable>
  );
};

const MealSection: React.FC<MealSectionProps> = ({
  group,
  plannedItems,
  plannedDate,
  actions,
  onAdd,
  goals,
  calorieGoal,
  onAdjustServing,
  onCopyEntry,
  onPressMealType,
  getRowSelection,
  isFirst = false,
  isLast = false,
}: MealSectionProps) => {
  const { t } = useTranslation();
  const accentPrimary = useCSSVariable('--color-accent-primary') as string;

  const emoji = group.isSystem
    ? MEAL_EMOJIS[group.name.toLowerCase()]
    : undefined;

  const label = getMealGroupLabel(group, t);
  // Single canonical MEAL_CONFIG lookup (read once, reuse both fields). A
  // custom category named "breakfast" still gets the neutral icon, never the
  // system one — ownership is decided by isSystem, not by the name.
  const systemConfig = group.isSystem
    ? MEAL_CONFIG[group.name.toLowerCase()]
    : undefined;
  const icon = systemConfig?.icon ?? 'meal-snack';

  const energyUnit = useEnergyUnit();
  const { preferences } = usePreferences();
  const startTime = formatTimeLabel(
    group.defaultTime,
    preferences?.time_format
  );
  const totalCalories = calculateMealNutrition(group.entries).values.calories;
  const targetCalories = React.useMemo(
    () => getMealTargetCalories(group.name, group.isSystem, goals, calorieGoal),
    [group.isSystem, group.name, goals, calorieGoal]
  );

  const plannedCalories = plannedKcal(plannedItems);
  const showPlanned = plannedCalories !== null && plannedCalories > 0;
  const showCalories = totalCalories > 0 || targetCalories > 0;
  const canOpenDetail = !!onPressMealType && group.entries.length > 0;

  // Logged and planned rows share one stored order, so a planned row can sit
  // between logged ones. Reorder mode moves a row up or down; only positions
  // change, never a time.
  const rows = useMemo(
    () => buildMealRows(group.entries, plannedDate ? plannedItems : []),
    [group.entries, plannedItems, plannedDate]
  );
  const setOrder = useSetMealOrder(plannedDate ?? '');
  const canReorder =
    !!plannedDate &&
    !!group.mealTypeId &&
    rows.length > 1 &&
    rows.every((row) => row.orderRow !== null);
  const [reordering, setReordering] = useState(false);
  const signature = rows.map((row) => row.key).join(',');
  const [override, setOverride] = useState<{
    signature: string;
    keys: string[];
  } | null>(null);
  const displayRows: MealRow[] = useMemo(() => {
    // The local order stands until fresh data arrives after the last save.
    if (
      !override ||
      (override.signature !== signature && !setOrder.isPending)
    ) {
      return rows;
    }
    const byKey = new Map(rows.map((row) => [row.key, row]));
    const ordered = override.keys.flatMap((key) => {
      const row = byKey.get(key);
      return row ? [row] : [];
    });
    return [
      ...ordered,
      ...rows.filter((row) => !override.keys.includes(row.key)),
    ];
  }, [rows, override, signature, setOrder.isPending]);

  const move = (index: number, step: -1 | 1) => {
    const next = moveRow(displayRows, index, step);
    if (!next || !plannedDate || !group.mealTypeId) return;
    setOverride({ signature, keys: next.map((row) => row.key) });
    setOrder.mutate(
      {
        date: plannedDate,
        meal_type_id: group.mealTypeId,
        rows: next.flatMap((row) => (row.orderRow ? [row.orderRow] : [])),
      },
      {
        onError: () => {
          setOverride(null);
          Toast.show({
            type: 'error',
            text1: t('foodSummary.reorderError', {
              defaultValue: 'Could not reorder. Nothing was changed.',
            }),
          });
        },
      }
    );
  };

  const headerContent = (
    <>
      {/* The meal icon sits on the timeline rail that runs past its entries. */}
      <View className="w-9 h-9 rounded-full bg-surface items-center justify-center">
        <View className="w-full h-full rounded-full bg-accent-primary/10 items-center justify-center">
          {emoji ? (
            <Text className="text-xl leading-none">{emoji}</Text>
          ) : (
            <Icon name={icon} size={18} color={accentPrimary} />
          )}
        </View>
      </View>
      <View className="flex-1">
        <Text
          className="text-base font-bold text-text-secondary"
          numberOfLines={1}
        >
          {label}
        </Text>
        {startTime && (
          <Text className="text-xs text-text-muted">
            {t('foodSummary.fromTime', {
              defaultValue: 'from {{time}}',
              time: startTime,
            })}
          </Text>
        )}
        {showCalories ? (
          <View className="flex-row flex-wrap items-center gap-2 mt-1">
            <View className="bg-accent-primary/5 rounded-full px-2.5 py-0.5">
              <Text className="text-xs text-accent-primary font-semibold">
                {roundedEnergy(totalCalories, energyUnit)}
                {targetCalories > 0
                  ? ` / ${roundedEnergy(targetCalories, energyUnit)}`
                  : ''}{' '}
                {energyUnitLabel(energyUnit, t)}
              </Text>
            </View>
            {targetCalories > 0 && (
              <SignedGap
                className="text-xs"
                delta={
                  roundedEnergy(totalCalories, energyUnit) -
                  roundedEnergy(targetCalories, energyUnit)
                }
              />
            )}
          </View>
        ) : null}
        {showPlanned && (
          <Text className="text-xs text-text-muted mt-1">
            {t('foodSummary.plannedTotal', {
              defaultValue: '{{total}} planned',
              total: roundedEnergy(totalCalories + plannedCalories, energyUnit),
            })}
            {targetCalories > 0 && (
              <>
                {' '}
                <SignedGap
                  inParens
                  delta={
                    roundedEnergy(totalCalories + plannedCalories, energyUnit) -
                    roundedEnergy(targetCalories, energyUnit)
                  }
                />
              </>
            )}
          </Text>
        )}
      </View>
      {canOpenDetail && !reordering && (
        <Icon name="chevron-forward" size={14} color={accentPrimary} />
      )}
    </>
  );

  const reorderButton = canReorder ? (
    <Pressable
      onPress={() => setReordering((value) => !value)}
      accessibilityRole="button"
      accessibilityLabel={
        reordering
          ? t('foodSummary.reorderDone', { defaultValue: 'Done' })
          : t('foodSummary.reorderNamed', {
              defaultValue: 'Reorder {{label}}',
              label,
            })
      }
      className="min-h-11 justify-center px-2"
    >
      <Text className="text-sm font-semibold text-accent-primary">
        {reordering
          ? t('foodSummary.reorderDone', { defaultValue: 'Done' })
          : t('foodSummary.reorder', { defaultValue: 'Reorder' })}
      </Text>
    </Pressable>
  ) : null;

  return (
    <View className="bg-surface rounded-xl px-4 py-2 shadow-sm relative">
      {/* Timeline vertical rail: runs through the header and entries, bridging across the gap to the next meal card */}
      <View
        className="absolute bg-border"
        style={{
          left: 33.5,
          width: 1,
          top: isFirst ? 34 : -8,
          bottom: isLast ? 28 : -8,
        }}
      />
      <View className="flex-row items-center gap-2">
        {canOpenDetail && !reordering ? (
          <Pressable
            onPress={() =>
              onPressMealType?.(group.mealTypeId, group.name, group.entries)
            }
            className="flex-1 flex-row gap-2 items-center"
            accessibilityRole="button"
            accessibilityLabel={t('foodSummary.nutritionBreakdown', {
              defaultValue: '{{label}} nutrition breakdown',
              label,
            })}
          >
            {headerContent}
          </Pressable>
        ) : (
          <View className="flex-1 flex-row gap-2 items-center">
            {headerContent}
          </View>
        )}
        {reorderButton ? <View className="ml-1">{reorderButton}</View> : null}
        {onAdd && !reordering && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              label + ', ' + t('diary.addFood', { defaultValue: 'Add Food' })
            }
            hitSlop={8}
            onPress={onAdd}
            className="w-11 h-11 items-center justify-center"
          >
            <View className="h-7 w-7 rounded-full bg-accent-primary/10 items-center justify-center">
              <Icon name="add" size={19} color={accentPrimary} />
            </View>
          </Pressable>
        )}
      </View>
      <View>
        {reordering
          ? displayRows.map((row, index) => (
              <View
                key={row.key}
                className="flex-row items-center gap-2 border-b border-border-subtle py-1"
              >
                <View className="flex-1">
                  <Text className="text-md text-text-primary" numberOfLines={1}>
                    {row.name}
                  </Text>
                  {row.type === 'planned' ? (
                    <Text className="text-xs font-semibold uppercase text-text-muted">
                      {t('plannedMeals.title', { defaultValue: 'Planned' })}
                    </Text>
                  ) : null}
                </View>
                <Pressable
                  onPress={() => move(index, -1)}
                  disabled={index === 0 || setOrder.isPending}
                  accessibilityRole="button"
                  accessibilityLabel={t('foodSummary.moveUp', {
                    defaultValue: 'Move {{name}} up',
                    name: row.name,
                  })}
                  className="h-11 w-11 items-center justify-center"
                  style={{ opacity: index === 0 ? 0.3 : 1 }}
                >
                  <Icon name="chevron-up" size={18} color={accentPrimary} />
                </Pressable>
                <Pressable
                  onPress={() => move(index, 1)}
                  disabled={
                    index === displayRows.length - 1 || setOrder.isPending
                  }
                  accessibilityRole="button"
                  accessibilityLabel={t('foodSummary.moveDown', {
                    defaultValue: 'Move {{name}} down',
                    name: row.name,
                  })}
                  className="h-11 w-11 items-center justify-center"
                  style={{
                    opacity: index === displayRows.length - 1 ? 0.3 : 1,
                  }}
                >
                  <Icon name="chevron-down" size={18} color={accentPrimary} />
                </Pressable>
              </View>
            ))
          : displayRows.map((row) => (
              <View key={row.key} className="flex-row items-center">
                <View className="w-9 items-center">
                  <View className="w-2.5 h-2.5 rounded-full border-2 border-accent-primary bg-surface" />
                </View>
                <View className="flex-1 ml-2">
                  {row.type === 'logged' ? (
                    <SwipeableFoodRow
                      entry={row.entry}
                      nutrition={calculateEntryNutrition(row.entry)}
                      onAdjustServing={onAdjustServing}
                      onCopy={onCopyEntry}
                      selection={getRowSelection?.(row.entry)}
                    />
                  ) : (
                    <PlannedMealRow item={row.item} date={plannedDate ?? ''} />
                  )}
                </View>
              </View>
            ))}
        {plannedDate && !reordering ? (
          <PlannedAddAllButton items={plannedItems} date={plannedDate} />
        ) : null}
        {actions}
      </View>
    </View>
  );
};

const FoodSummary: React.FC<FoodSummaryProps> = ({
  renderMealActions,
  onAddToMeal,
  foodEntries,
  planned,
  mealTypes,
  goals,
  calorieGoal,
  onAddFood,
  onAdjustServing,
  onCopyEntry,
  onPressMealType,
  getRowSelection,
}) => {
  const plannedItems = planned?.items ?? [];

  // groupFoodEntriesByMealType only creates groups that have entries (plus the
  // empty ones the timeline asks for); a meal with only planned items gets an
  // empty group so its items have a card.
  const groups = addPlannedOnlyGroups(
    groupFoodEntriesByMealType(
      foodEntries,
      mealTypes,
      Boolean(renderMealActions)
    ),
    mealTypes,
    plannedItems
  );
  if (groups.length === 0) {
    return <EmptyState onAddFood={onAddFood} />;
  }

  return (
    <View className="gap-2 mb-2">
      {groups.map((group, index) => (
        <MealSection
          key={
            group.mealTypeId
              ? `meal:${group.mealTypeId}`
              : `historical:${group.name.toLowerCase()}`
          }
          group={group}
          plannedItems={plannedItems.filter(
            (item) => item.meal_type_id === group.mealTypeId
          )}
          plannedDate={planned?.date}
          onAdd={
            onAddToMeal &&
            mealTypes.some((meal) => meal.id === group.mealTypeId) &&
            group.mealTypeId
              ? onAddToMeal.bind(null, group.mealTypeId)
              : undefined
          }
          actions={renderMealActions?.(group)}
          goals={goals}
          calorieGoal={calorieGoal}
          onAdjustServing={onAdjustServing}
          onCopyEntry={onCopyEntry}
          onPressMealType={onPressMealType}
          getRowSelection={getRowSelection}
          isFirst={index === 0}
          isLast={index === groups.length - 1}
        />
      ))}
    </View>
  );
};

export default FoodSummary;
