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
import { MEAL_CONFIG } from '../constants/meals';
import SwipeableFoodRow from './SwipeableFoodRow';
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
import { energyUnitLabel, roundedEnergy } from '../utils/energyUnit';

interface FoodSummaryProps {
  foodEntries: FoodEntry[];
  /** Planned items for the day; each shows inside its own meal's card. */
  planned?: { items: PlannedMealItem[]; date: string };
  mealTypes: MealType[];
  goals?: DailyGoals;
  calorieGoal?: number;
  onAddFood?: () => void;
  onAdjustServing?: (entry: FoodEntry) => void;
  onCopyEntry?: (entry: FoodEntry) => void;
  onPressMealType?: (
    mealTypeId: string | null,
    mealTypeName: string,
    entries: FoodEntry[]
  ) => void;
}

interface MealSectionProps {
  group: MealGroup;
  plannedItems: PlannedMealItem[];
  plannedDate?: string;
  goals?: DailyGoals;
  calorieGoal?: number;
  onAdjustServing?: (entry: FoodEntry) => void;
  onCopyEntry?: (entry: FoodEntry) => void;
  onPressMealType?: (
    mealTypeId: string | null,
    mealTypeName: string,
    entries: FoodEntry[]
  ) => void;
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
      className="bg-surface rounded-xl p-4 mb-2 shadow-sm items-center py-6"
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
  goals,
  calorieGoal,
  onAdjustServing,
  onCopyEntry,
  onPressMealType,
}) => {
  const { t } = useTranslation();
  const accentPrimary = useCSSVariable('--color-accent-primary') as string;

  const label = getMealGroupLabel(group, t);
  // Single canonical MEAL_CONFIG lookup (read once, reuse both fields). A
  // custom category named "breakfast" still gets the neutral icon, never the
  // system one — ownership is decided by isSystem, not by the name.
  const systemConfig = group.isSystem
    ? MEAL_CONFIG[group.name.toLowerCase()]
    : undefined;
  const icon = systemConfig?.icon ?? 'meal-snack';

  const energyUnit = useEnergyUnit();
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
      <Icon name={icon} size={18} color={accentPrimary} />
      <View className="flex-1">
        <Text
          className="text-base font-bold text-text-secondary"
          numberOfLines={1}
        >
          {label}
        </Text>
        {showPlanned || showCalories ? (
          <View className="flex-row flex-wrap items-center gap-2 mt-1">
            {showPlanned && (
              <Text className="text-xs text-text-muted font-semibold">
                {t('foodSummary.plannedCalories', {
                  defaultValue: '+{{calories}} planned',
                  calories: roundedEnergy(plannedCalories, energyUnit),
                })}
              </Text>
            )}
            {showCalories && (
              <View className="bg-accent-primary/5 rounded-full px-2.5 py-0.5">
                <Text className="text-xs text-accent-primary font-semibold">
                  {roundedEnergy(totalCalories, energyUnit)}
                  {targetCalories > 0
                    ? ` / ${roundedEnergy(targetCalories, energyUnit)}`
                    : ''}{' '}
                  {energyUnitLabel(energyUnit, t)}
                </Text>
              </View>
            )}
          </View>
        ) : null}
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
    <View className="bg-surface rounded-xl p-4 overflow-hidden shadow-sm">
      <View className="flex-row items-center">
        {canOpenDetail && !reordering ? (
          <Pressable
            onPress={() =>
              onPressMealType?.(group.mealTypeId, group.name, group.entries)
            }
            className="flex-1 flex-row gap-2 mb-3 items-center"
            accessibilityRole="button"
            accessibilityLabel={t('foodSummary.nutritionBreakdown', {
              defaultValue: '{{label}} nutrition breakdown',
              label,
            })}
          >
            {headerContent}
          </Pressable>
        ) : (
          <View className="flex-1 flex-row gap-2 mb-3 items-center">
            {headerContent}
          </View>
        )}
        {reorderButton ? (
          <View className="mb-3 ml-1">{reorderButton}</View>
        ) : null}
      </View>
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
                style={{ opacity: index === displayRows.length - 1 ? 0.3 : 1 }}
              >
                <Icon name="chevron-down" size={18} color={accentPrimary} />
              </Pressable>
            </View>
          ))
        : displayRows.map((row) =>
            row.type === 'logged' ? (
              <SwipeableFoodRow
                key={row.key}
                entry={row.entry}
                nutrition={calculateEntryNutrition(row.entry)}
                onAdjustServing={onAdjustServing}
                onCopy={onCopyEntry}
              />
            ) : (
              <PlannedMealRow
                key={row.key}
                item={row.item}
                date={plannedDate ?? ''}
              />
            )
          )}
      {plannedDate && !reordering ? (
        <PlannedAddAllButton items={plannedItems} date={plannedDate} />
      ) : null}
    </View>
  );
};

const FoodSummary: React.FC<FoodSummaryProps> = ({
  foodEntries,
  planned,
  mealTypes,
  goals,
  calorieGoal,
  onAddFood,
  onAdjustServing,
  onCopyEntry,
  onPressMealType,
}) => {
  const plannedItems = planned?.items ?? [];
  if (foodEntries.length === 0 && plannedItems.length === 0) {
    return <EmptyState onAddFood={onAddFood} />;
  }

  // groupFoodEntriesByMealType only creates groups that have entries; a meal
  // with only planned items gets an empty group so its items have a card.
  const groups = addPlannedOnlyGroups(
    groupFoodEntriesByMealType(foodEntries, mealTypes),
    mealTypes,
    plannedItems
  );

  if (groups.length === 0) {
    return <EmptyState onAddFood={onAddFood} />;
  }

  return (
    <View className="gap-2 mb-2">
      {groups.map((group) => (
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
          goals={goals}
          calorieGoal={calorieGoal}
          onAdjustServing={onAdjustServing}
          onCopyEntry={onCopyEntry}
          onPressMealType={onPressMealType}
        />
      ))}
    </View>
  );
};

export default FoodSummary;
