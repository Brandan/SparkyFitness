import React from 'react';
import { Text } from 'react-native';
import { useTranslation } from 'react-i18next';

import { formatLocalizedNumber } from '../localization';

interface SignedGapProps {
  /** Eaten (or eaten plus planned) minus the goal, already rounded for display. Positive is over. */
  delta: number;
  /** Wrap the figure in parentheses, for the line that follows a planned total. */
  inParens?: boolean;
  className?: string;
}

/**
 * How far a figure is from its goal: "−527" under, "+7" over. The sign carries
 * the meaning and only going over is coloured. Renders nothing at zero.
 */
const SignedGap: React.FC<SignedGapProps> = ({
  delta,
  inParens = false,
  className = '',
}) => {
  const { t } = useTranslation();
  if (!Number.isFinite(delta) || delta === 0) return null;
  const over = delta > 0;
  const amount = formatLocalizedNumber(Math.abs(delta));
  // i18n-audit-ignore-next-line hardcoded-ui-text -- plus and minus signs are numeric presentation punctuation.
  const signed = `${over ? '+' : '−'}${amount}`;
  return (
    <Text
      testID="signed-gap"
      className={`font-semibold ${over ? 'text-text-warning' : 'text-text-secondary'} ${className}`}
    >
      {inParens
        ? t('diarySummary.gapInParens', {
            defaultValue: '({{gap}})',
            gap: signed,
          })
        : signed}
    </Text>
  );
};

export default SignedGap;
