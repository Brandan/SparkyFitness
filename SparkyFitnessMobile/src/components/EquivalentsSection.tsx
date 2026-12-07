import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { View, Text, TouchableOpacity } from 'react-native';
import BottomSheetPicker from './BottomSheetPicker';
import Button from './ui/Button';
import FormInput from './FormInput';
import Icon from './Icon';
import type { EquivalentUnit } from '../types/foodUnitVariants';
import { makeServingUnitSections } from '../utils/foodFormState';
import { DECIMAL_INPUT_REGEX, parseDecimalInput } from '../utils/numericInput';
import {
  convertServingAmount,
  syncConvertedEquivalents,
  type ServingAmount,
} from '../utils/equivalentSizes';

let equivalentKeyCounter = 0;
function makeEquivalentKey(): string {
  equivalentKeyCounter += 1;
  return `eq-${equivalentKeyCounter}`;
}

export interface EquivalentsSectionProps {
  items: EquivalentUnit[];
  onChange: (next: EquivalentUnit[]) => void;
  /**
   * The unit chosen above has not been saved yet. Its equivalents can only be
   * added once it exists, so the rows are replaced by a short note.
   */
  disabled?: boolean;
  /** The serving the rows are equivalent to, used to fill in converted sizes. */
  serving?: ServingAmount;
  /**
   * Changes when the rows are reloaded for another saved unit. A serving
   * change that comes with a new key is a switch, not an edit to convert.
   */
  servingKey?: string;
  textMuted: string;
  accentColor: string;
}

const EquivalentsSection: React.FC<EquivalentsSectionProps> = ({
  items,
  onChange,
  disabled = false,
  serving,
  servingKey,
  textMuted,
  accentColor,
}) => {
  const { t } = useTranslation();

  // Keep converted rows in step when the serving amount is edited (100 g =
  // 3.53 oz becomes 200 g = 7.05 oz). Only an edit of the same saved unit's
  // amount counts; switching units or loading another unit's rows does not.
  const lastServingRef = useRef<{
    serving?: ServingAmount;
    key?: string;
  } | null>(null);
  useEffect(() => {
    const previous = lastServingRef.current;
    lastServingRef.current = { serving, key: servingKey };
    if (!previous?.serving || !serving || disabled) return;
    if (previous.key !== servingKey) return;
    if (previous.serving.unit !== serving.unit) return;
    if (previous.serving.size === serving.size) return;
    const synced = syncConvertedEquivalents(items, previous.serving, serving);
    if (synced !== items) onChange(synced);
    // Runs on serving changes only; items and onChange are read as they are now.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serving?.size, serving?.unit, servingKey, disabled]);

  const updateRow = (index: number, patch: Partial<EquivalentUnit>) => {
    const next = items.slice();
    next[index] = { ...next[index], ...patch };
    onChange(next);
  };

  const removeRow = (index: number) => {
    const next = items.slice();
    next.splice(index, 1);
    onChange(next);
  };

  const addRow = () => {
    onChange([
      ...items,
      { serving_size: 0, serving_unit: '', _clientKey: makeEquivalentKey() },
    ]);
  };

  if (disabled) {
    return (
      <View className="gap-1 mt-1.5">
        <Text className="text-text-secondary text-sm font-medium">
          {t('foodForm.equivalentSizes', { defaultValue: 'Equivalent sizes' })}
        </Text>
        <Text className="text-text-muted text-sm">
          {t('foodForm.equivalentsAfterSave', {
            defaultValue: 'Save this new unit to add equivalent sizes.',
          })}
        </Text>
      </View>
    );
  }

  return (
    <View className="gap-2 mt-1.5">
      <Text className="text-text-secondary text-sm font-medium">
        {t('foodForm.equivalentSizes', { defaultValue: 'Equivalent sizes' })}
      </Text>
      {items.map((item, index) => {
        const sizeText =
          item._sizeText ??
          (item.serving_size > 0 ? String(item.serving_size) : '');
        return (
          <View
            key={item.id ?? item._clientKey ?? `idx-${index}`}
            className="flex-row gap-2 items-center"
          >
            <View className="flex-1">
              <FormInput
                placeholder="0"
                value={sizeText}
                onChangeText={(text) => {
                  if (!DECIMAL_INPUT_REGEX.test(text)) return;
                  updateRow(index, {
                    _sizeText: text,
                    serving_size: parseDecimalInput(text) || 0,
                    _autoSize: false,
                  });
                }}
                keyboardType="decimal-pad"
                returnKeyType="done"
              />
            </View>
            <View className="flex-1">
              <BottomSheetPicker
                value={item.serving_unit}
                sections={makeServingUnitSections(t)}
                onSelect={(value) => {
                  // A unit that converts by math (g → oz) gets its size filled
                  // in; others (cup, piece) keep what was typed.
                  const converted = serving
                    ? convertServingAmount(serving, value)
                    : null;
                  updateRow(
                    index,
                    converted === null
                      ? { serving_unit: value }
                      : {
                          serving_unit: value,
                          serving_size: converted,
                          _sizeText: undefined,
                          _autoSize: true,
                        }
                  );
                }}
                title={t('foodForm.selectUnit', {
                  defaultValue: 'Select Unit',
                })}
                placeholder={t('foodForm.unit', { defaultValue: 'unit' })}
                renderTrigger={({ onPress, selectedOption }) => (
                  <TouchableOpacity
                    onPress={onPress}
                    activeOpacity={0.7}
                    className="bg-raised rounded-lg border border-border-subtle px-3 py-2.5 flex-row items-center justify-between"
                    style={{ height: 44 }}
                  >
                    <Text
                      className={
                        selectedOption ? 'text-text-primary' : 'text-text-muted'
                      }
                      style={{ fontSize: 16 }}
                    >
                      {selectedOption?.label ??
                        t('foodForm.unit', { defaultValue: 'unit' })}
                    </Text>
                    <Icon
                      name="chevron-down"
                      size={12}
                      color={textMuted}
                      weight="medium"
                    />
                  </TouchableOpacity>
                )}
              />
            </View>
            <TouchableOpacity
              onPress={() => removeRow(index)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityLabel={t('foodForm.removeEquivalent', {
                defaultValue: 'Remove equivalent',
              })}
            >
              <Icon name="remove-circle" size={22} color={textMuted} />
            </TouchableOpacity>
          </View>
        );
      })}
      <Button
        variant="ghost"
        onPress={addRow}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        className="self-start py-0 px-0"
      >
        <Text style={{ color: accentColor }} className="text-sm font-medium">
          {t('foodForm.addEquivalent', { defaultValue: '+ Add equivalent' })}
        </Text>
      </Button>
    </View>
  );
};

export default EquivalentsSection;
