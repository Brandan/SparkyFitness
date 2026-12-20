import React from 'react';
import { View, Text } from 'react-native';
import { useTranslation } from 'react-i18next';

import SignedGap from './SignedGap';

interface NutrientPillProps {
  label: string;
  consumed: number;
  goal?: number;
  unit?: string;
  /** What the day's planned meals would add; the day's total with them shows on a second line when above 0. */
  planned?: number;
}

const NutrientPill: React.FC<NutrientPillProps> = ({
  label,
  consumed,
  goal,
  unit = 'g',
  planned = 0,
}) => {
  const { t } = useTranslation();
  const roundedPlanned = Math.round(planned);
  const roundedConsumed = Math.round(consumed);
  const roundedGoal = goal && goal > 0 ? Math.round(goal) : 0;
  return (
    <View className="w-[23%] bg-border rounded-xl px-0.5 py-2 items-center">
      <Text className="text-xs text-text-primary mb-1" numberOfLines={1}>
        {label}
      </Text>
      <Text className="text-xs font-bold text-text-primary text-center">
        {roundedGoal > 0
          ? `${roundedConsumed}${unit} / ${roundedGoal}${unit}`
          : `${roundedConsumed}${unit}`}
        {roundedGoal > 0 && (
          <>
            {' '}
            <SignedGap delta={roundedConsumed - roundedGoal} />
          </>
        )}
      </Text>
      {roundedPlanned > 0 && (
        <Text className="text-xs text-text-muted text-center mt-0.5">
          {t('diarySummary.plannedTotal', {
            defaultValue: '{{total}} planned',
            total: roundedConsumed + roundedPlanned,
          })}
          {roundedGoal > 0 && (
            <>
              {' '}
              <SignedGap
                inParens
                delta={roundedConsumed + roundedPlanned - roundedGoal}
              />
            </>
          )}
        </Text>
      )}
    </View>
  );
};

export default NutrientPill;
