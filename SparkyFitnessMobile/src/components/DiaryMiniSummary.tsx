import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useCSSVariable } from 'uniwind';
import type { PlannedNutrition } from '@workspace/shared';

import SignedGap from './SignedGap';
import type { DailySummary } from '../types/dailySummary';
import { useEnergyUnit } from '../hooks/useEnergyUnit';
import { getNetCarbsValue } from '../utils/nutrientUtils';
import {
  energyUnitLabel,
  formatEnergyNumber,
  roundedEnergy,
} from '../utils/energyUnit';

interface DiaryMiniSummaryProps {
  summary: DailySummary;
  /** What the day's planned meals would add; not part of any total. */
  planned?: PlannedNutrition;
  showNetCarbs: boolean;
  /** Scrolls the diary back to the full summary. */
  onPress: () => void;
}

const grams = (value: number) => Math.round(Number.isFinite(value) ? value : 0);

/**
 * The day's figures in one compact bar, pinned at the top of the diary once
 * the full summary has scrolled away: calories eaten against the goal with
 * what is planned, then protein, carbs and fat the same way.
 */
const DiaryMiniSummary: React.FC<DiaryMiniSummaryProps> = ({
  summary,
  planned,
  showNetCarbs,
  onPress,
}) => {
  const { t } = useTranslation();
  const energyUnit = useEnergyUnit();
  const [trackColor, fillColor, proteinColor, carbsColor, fatColor] =
    useCSSVariable([
      '--color-progress-track',
      '--color-calories',
      '--color-macro-protein',
      '--color-macro-carbs',
      '--color-macro-fat',
    ]) as [string, string, string, string, string];

  const { eaten, goal, remaining } = summary.calorieBalance;
  const target = goal > 0 ? eaten + remaining : 0;
  const plannedKcal = Math.round(planned?.calories ?? 0);
  const plannedOf = (key: 'protein' | 'carbs' | 'fat' | 'dietary_fiber') =>
    planned?.[key] ?? 0;

  const eatenShare = target > 0 ? Math.min(1, eaten / target) : 0;
  const plannedShare =
    target > 0 ? Math.min(1 - eatenShare, plannedKcal / target) : 0;

  const macros = [
    {
      key: 'protein',
      label: t('diaryMiniSummary.protein', { defaultValue: 'P' }),
      color: proteinColor,
      eaten: summary.protein.consumed,
      planned: plannedOf('protein'),
    },
    {
      key: 'carbs',
      label: t('diaryMiniSummary.carbs', { defaultValue: 'C' }),
      color: carbsColor,
      eaten: showNetCarbs
        ? getNetCarbsValue(summary.carbs.consumed, summary.fiber.consumed)
        : summary.carbs.consumed,
      planned: showNetCarbs
        ? getNetCarbsValue(plannedOf('carbs'), plannedOf('dietary_fiber'))
        : plannedOf('carbs'),
    },
    {
      key: 'fat',
      label: t('diaryMiniSummary.fat', { defaultValue: 'F' }),
      color: fatColor,
      eaten: summary.fat.consumed,
      planned: plannedOf('fat'),
    },
  ];

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t('diaryMiniSummary.label', {
        defaultValue: 'Day summary',
      })}
      accessibilityHint={t('diaryMiniSummary.hint', {
        defaultValue: 'Scrolls back to the full summary',
      })}
      testID="diary-mini-summary"
      className="bg-background border-b border-border-subtle px-4 pt-2 pb-2"
    >
      <View className="flex-row items-baseline justify-between gap-2">
        <Text className="text-base font-bold text-text-primary">
          {formatEnergyNumber(eaten, energyUnit)}
          {target > 0 && (
            <Text className="font-semibold text-text-muted">
              {/* i18n-audit-ignore-next-line hardcoded-ui-text -- slash and spacing are numeric presentation punctuation. */}
              {t('nutrition.goalSeparator', {
                defaultValue: ' / {{value}}',
                value: formatEnergyNumber(target, energyUnit),
              })}
            </Text>
          )}
          <Text className="text-xs font-normal text-text-muted">
            {' '}
            {energyUnitLabel(energyUnit, t)}
          </Text>
          {target > 0 && (
            <>
              {' '}
              <SignedGap
                className="text-sm"
                delta={
                  roundedEnergy(eaten, energyUnit) -
                  roundedEnergy(target, energyUnit)
                }
              />
            </>
          )}
        </Text>
        {plannedKcal > 0 && (
          <Text className="text-xs text-text-muted" numberOfLines={1}>
            {t('diaryMiniSummary.planned', {
              defaultValue: '+{{amount}} planned',
              amount: formatEnergyNumber(plannedKcal, energyUnit),
            })}
            {target > 0 && (
              <>
                {' '}
                <SignedGap
                  inParens
                  className="text-xs"
                  delta={
                    roundedEnergy(eaten + plannedKcal, energyUnit) -
                    roundedEnergy(target, energyUnit)
                  }
                />
              </>
            )}
          </Text>
        )}
      </View>
      {target > 0 && (
        <View
          className="h-1 rounded-full overflow-hidden flex-row mt-1.5"
          style={{ backgroundColor: trackColor }}
        >
          <View style={{ flex: eatenShare, backgroundColor: fillColor }} />
          <View
            style={{
              flex: plannedShare,
              backgroundColor: fillColor,
              opacity: 0.3,
            }}
          />
          <View style={{ flex: Math.max(0, 1 - eatenShare - plannedShare) }} />
        </View>
      )}
      <View className="flex-row gap-x-4 mt-1.5">
        {macros.map((macro) => (
          <Text key={macro.key} className="text-xs text-text-secondary">
            <Text style={{ color: macro.color }} className="font-semibold">
              {macro.label}
            </Text>{' '}
            {t('diaryMiniSummary.grams', {
              defaultValue: '{{amount}}g',
              amount: grams(macro.eaten),
            })}
            {grams(macro.planned) > 0 ? (
              <Text className="text-text-muted">
                {' '}
                {t('diaryMiniSummary.planned', {
                  defaultValue: '+{{amount}} planned',
                  amount: grams(macro.planned),
                })}
              </Text>
            ) : null}
          </Text>
        ))}
      </View>
    </Pressable>
  );
};

export default DiaryMiniSummary;
