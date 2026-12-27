import React, { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View, Text, Pressable, type ViewInstance } from 'react-native';
import Toast from 'react-native-toast-message';
import { useCSSVariable } from 'uniwind';
import Animated, {
  FadeIn,
  FadeOut,
  LinearTransition,
} from 'react-native-reanimated';
import {
  PLANNED_COLLAPSE_MS,
  PLANNED_ENTER_MS,
  type PlannedMealItem,
} from '@workspace/shared';
import type { FoodEntry } from '../types/foodEntries';
import type { DailyGoals } from '../types/goals';
import type { MealType } from '../types/mealTypes';
import Icon from './Icon';
import AnchoredMenu, {
  measureAnchoredMenuTrigger,
  type AnchoredMenuItem,
  type AnchorRect,
} from './AnchoredMenu';
import SignedGap from './SignedGap';
import { MEAL_CONFIG } from '../constants/meals';
import SwipeableFoodRow, { type FoodRowSelection } from './SwipeableFoodRow';
import {
  PlannedAddAllButton,
  PlannedMealRow,
  plannedKcal,
} from './PlannedMealRows';
import { useSetMealOrder } from '../hooks/usePlannedMeals';
import { usePlannedActions } from '../hooks/usePlannedActions';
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

/** Each action takes the meal it was chosen on; leave one out to hide it. */
export interface MealMenuActions {
  onCopyMeal?: (group: MealGroup) => void;
  onCopyMealToFamily?: (group: MealGroup) => void;
  onMoveMeal?: (group: MealGroup) => void;
  onChangeMealToPlanned?: (group: MealGroup) => void;
}

/** A logged row that can go back to planned: a food, or a logged meal. */
export type LoggedDiaryRow = {
  kind: 'foodEntry' | 'foodEntryMeal';
  id: string;
};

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
  /** Changes one logged food or meal back to planned. */
  onChangeEntryToPlanned?: (row: LoggedDiaryRow, name: string) => void;
  getRowSelection?: (entry: FoodEntry) => FoodRowSelection | undefined;
  onPressMealType?: (
    mealTypeId: string | null,
    mealTypeName: string,
    entries: FoodEntry[]
  ) => void;
  /** Whole-meal actions offered in the menu on the meal's icon. */
  mealActions?: MealMenuActions;
  /**
   * Puts one meal into reorder mode, as its menu's Reorder does. A new
   * `nonce` asks again.
   */
  reorderRequest?: MealReorderRequest | null;
}

export interface MealReorderRequest {
  mealTypeId: string;
  nonce: number;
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
  onChangeEntryToPlanned?: FoodSummaryProps['onChangeEntryToPlanned'];
  onPressMealType?: (
    mealTypeId: string | null,
    mealTypeName: string,
    entries: FoodEntry[]
  ) => void;
  mealActions?: MealMenuActions;
  reorderRequest?: MealReorderRequest | null;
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
  onChangeEntryToPlanned,
  onPressMealType,
  getRowSelection,
  mealActions,
  reorderRequest,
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
  // Add and skip hold a planned row in place until the diary catches up.
  const plannedActions = usePlannedActions({
    date: plannedDate ?? '',
    entries: group.entries,
    plannedItems: plannedDate ? plannedItems : [],
  });
  const rows = useMemo(
    () => buildMealRows(plannedActions.entries, plannedActions.plannedItems),
    [plannedActions.entries, plannedActions.plannedItems]
  );
  const setOrder = useSetMealOrder(plannedDate ?? '');
  const canReorder =
    !!plannedDate &&
    !!group.mealTypeId &&
    rows.length > 1 &&
    plannedActions.states.size === 0 &&
    rows.every((row) => row.orderRow !== null);
  const [reordering, setReordering] = useState(false);
  // A Reorder asked for from outside the card (the Diary's select bar).
  const [handledReorderNonce, setHandledReorderNonce] = useState<number | null>(
    null
  );
  if (
    reorderRequest &&
    reorderRequest.nonce !== handledReorderNonce &&
    reorderRequest.mealTypeId === group.mealTypeId
  ) {
    setHandledReorderNonce(reorderRequest.nonce);
    if (canReorder) setReordering(true);
  }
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

  // Whole-meal actions. Reorder is this card's own; the rest come from the
  // screen, and only for a real meal that has something logged (the synthetic
  // "other" bucket and historical groups have no single meal type to act on).
  const canActOnMeal =
    !!group.mealTypeId &&
    group.entries.length > 0 &&
    group.name.toLowerCase() !== 'other';
  const menuItems: AnchoredMenuItem[] = [];
  if (canReorder && !reordering) {
    menuItems.push({
      key: 'reorder',
      label: t('foodSummary.reorder', { defaultValue: 'Reorder' }),
      icon: 'swap-vertical',
      onPress: () => setReordering(true),
    });
  }
  if (canActOnMeal && mealActions?.onCopyMeal) {
    const onCopyMeal = mealActions.onCopyMeal;
    menuItems.push({
      key: 'copy',
      label: t('foodSummary.copyToAnotherDay', {
        defaultValue: 'Copy to another day…',
      }),
      icon: 'calendar',
      onPress: () => onCopyMeal(group),
    });
  }
  if (canActOnMeal && mealActions?.onCopyMealToFamily) {
    const onCopyMealToFamily = mealActions.onCopyMealToFamily;
    menuItems.push({
      key: 'copy-family',
      label: t('familyDiary.copyToFamily', { defaultValue: 'Copy to family' }),
      icon: 'people',
      onPress: () => onCopyMealToFamily(group),
    });
  }
  if (canActOnMeal && mealActions?.onMoveMeal) {
    const onMoveMeal = mealActions.onMoveMeal;
    menuItems.push({
      key: 'move',
      label: t('diarySelection.moveMeal', { defaultValue: 'Move meal' }),
      icon: 'swap-horizontal',
      onPress: () => onMoveMeal(group),
    });
  }
  if (canActOnMeal && mealActions?.onChangeMealToPlanned) {
    const onChangeMealToPlanned = mealActions.onChangeMealToPlanned;
    menuItems.push({
      key: 'to-planned',
      label: t('foodSummary.changeAllToPlanned', {
        defaultValue: 'Change all to planned',
      }),
      icon: 'change-to-planned',
      onPress: () => onChangeMealToPlanned(group),
    });
  }
  // A food or a whole logged meal can go back to planned; a food shown alone
  // from inside a logged meal cannot (it has no place of its own).
  const changeToPlannedFor = (row: MealRow) => {
    const orderRow = row.type === 'logged' ? row.orderRow : null;
    if (
      !onChangeEntryToPlanned ||
      !orderRow ||
      (orderRow.kind !== 'foodEntry' && orderRow.kind !== 'foodEntryMeal')
    ) {
      return undefined;
    }
    const target: LoggedDiaryRow = { kind: orderRow.kind, id: orderRow.id };
    return () => onChangeEntryToPlanned(target, row.name);
  };
  const [menuAnchor, setMenuAnchor] = useState<AnchorRect | null>(null);
  const menuTriggerRef = useRef<ViewInstance>(null);

  const mealIcon = (
    <View className="w-9 h-9 rounded-full bg-accent-primary/10 items-center justify-center">
      {emoji ? (
        <Text className="text-xl leading-none">{emoji}</Text>
      ) : (
        <Icon name={icon} size={18} color={accentPrimary} />
      )}
    </View>
  );

  const headerContent = (
    <>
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

  const doneButton = reordering ? (
    <Pressable
      onPress={() => setReordering(false)}
      accessibilityRole="button"
      accessibilityLabel={t('foodSummary.reorderDone', {
        defaultValue: 'Done',
      })}
      className="min-h-11 justify-center px-2"
    >
      <Text className="text-sm font-semibold text-accent-primary">
        {t('foodSummary.reorderDone', { defaultValue: 'Done' })}
      </Text>
    </Pressable>
  ) : null;

  return (
    <View className="bg-surface rounded-xl px-4 py-2 shadow-sm relative">
      <View className="flex-row items-center gap-2">
        {menuItems.length > 0 ? (
          <>
            <View ref={menuTriggerRef} collapsable={false}>
              <Pressable
                onPress={() =>
                  measureAnchoredMenuTrigger(
                    menuTriggerRef.current,
                    setMenuAnchor
                  )
                }
                accessibilityRole="button"
                accessibilityLabel={t('foodSummary.mealMenu', {
                  defaultValue: 'More for {{label}}',
                  label,
                })}
                hitSlop={4}
                className="w-11 h-11 items-center justify-center"
              >
                {mealIcon}
                <View className="absolute bottom-1 right-0.5 h-3.5 w-3.5 items-center justify-center rounded-full border border-border bg-surface">
                  <Icon name="chevron-down" size={8} color={accentPrimary} />
                </View>
              </Pressable>
            </View>
            <AnchoredMenu
              visible={menuAnchor != null}
              anchor={menuAnchor}
              onClose={() => setMenuAnchor(null)}
              minWidth={220}
              items={menuItems}
            />
          </>
        ) : (
          <View className="w-11 h-11 items-center justify-center">
            {mealIcon}
          </View>
        )}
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
        {doneButton}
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
          : displayRows.map((row) => {
              const rowState =
                row.type === 'planned'
                  ? plannedActions.states.get(row.key)
                  : undefined;
              // A confirmed skip leaves at once and fades out while the rows
              // under it slide up.
              if (rowState === 'collapsing') return null;
              return (
                <Animated.View
                  key={row.key}
                  layout={LinearTransition.duration(PLANNED_COLLAPSE_MS)}
                  entering={
                    rowState === 'entering'
                      ? FadeIn.duration(PLANNED_ENTER_MS)
                      : undefined
                  }
                  exiting={
                    rowState === 'dimmed'
                      ? FadeOut.duration(PLANNED_COLLAPSE_MS)
                      : undefined
                  }
                >
                  {row.type === 'logged' ? (
                    <SwipeableFoodRow
                      entry={row.entry}
                      nutrition={calculateEntryNutrition(row.entry)}
                      onAdjustServing={onAdjustServing}
                      onCopy={onCopyEntry}
                      onChangeToPlanned={changeToPlannedFor(row)}
                      selection={getRowSelection?.(row.entry)}
                    />
                  ) : (
                    <PlannedMealRow
                      item={row.item}
                      date={plannedDate ?? ''}
                      actions={plannedActions}
                      state={rowState}
                    />
                  )}
                </Animated.View>
              );
            })}
        {plannedDate && !reordering ? (
          <PlannedAddAllButton actions={plannedActions} />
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
  onChangeEntryToPlanned,
  onPressMealType,
  getRowSelection,
  mealActions,
  reorderRequest,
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
          onChangeEntryToPlanned={onChangeEntryToPlanned}
          onPressMealType={onPressMealType}
          getRowSelection={getRowSelection}
          mealActions={mealActions}
          reorderRequest={reorderRequest}
        />
      ))}
    </View>
  );
};

export default FoodSummary;
