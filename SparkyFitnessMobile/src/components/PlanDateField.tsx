import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useCSSVariable } from 'uniwind';
import Icon from './Icon';
import { formatDateLabel } from '../utils/dateUtils';

interface PlanDateFieldProps {
  label: string;
  /** Calendar day (YYYY-MM-DD), or '' when not set. */
  value: string;
  /** Shown in the field when `value` is empty. */
  emptyText: string;
  onPress: () => void;
  /** When given and a date is set, an × button clears it. */
  onClear?: () => void;
  clearLabel?: string;
}

/**
 * A labelled date field for a plan's start or end date: tap it to open the
 * screen's calendar sheet.
 */
const PlanDateField: React.FC<PlanDateFieldProps> = ({
  label,
  value,
  emptyText,
  onPress,
  onClear,
  clearLabel,
}) => {
  const { t, i18n } = useTranslation();
  const accentColor = useCSSVariable('--color-accent-primary') as string;
  const dateLocale = i18n.language.startsWith('pl') ? 'pl-PL' : 'en-US';
  return (
    <View className="mt-4">
      <Text className="text-sm font-medium text-text-secondary mb-2">
        {label}
      </Text>
      <View className="flex-row items-center gap-3">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          onPress={onPress}
          className="flex-1 min-h-11 px-3 py-2.5 rounded-lg border border-border-subtle bg-raised justify-center"
        >
          <Text className="text-base text-text-primary">
            {value ? formatDateLabel(value, t, dateLocale) : emptyText}
          </Text>
        </Pressable>
        {onClear && value ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={clearLabel}
            hitSlop={12}
            onPress={onClear}
          >
            <Icon name="close" size={20} color={accentColor} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
};

export default PlanDateField;
