import { useTranslation } from 'react-i18next';
import { AlertCircle } from 'lucide-react';
import type { MacroCalorieCheck } from '@workspace/shared';
import { Button } from '@/components/ui/button';
import { usePreferences } from '@/contexts/PreferencesContext';

/** Red border for the calorie input when it no longer matches the macros. */
export const MACRO_MISMATCH_INPUT_CLASS =
  'border-destructive focus-visible:ring-destructive';

/**
 * Under a goal form's calorie field while macros are entered in grams: what
 * the macros add up to, and, when the calorie goal no longer matches them, a
 * warning with a button that sets calories to the macros' total.
 */
export const MacroCalorieHint = ({
  check,
  onUseMacroCalories,
}: {
  check: MacroCalorieCheck;
  /** Receives the macros' total in kcal. */
  onUseMacroCalories: (kcal: number) => void;
}) => {
  const { t } = useTranslation();
  const { convertEnergy, energyUnit, getEnergyUnitString } = usePreferences();

  if (check.fromMacros <= 0) return null;
  const amount = Math.round(
    convertEnergy(check.fromMacros, 'kcal', energyUnit)
  );
  const unit = getEnergyUnitString(energyUnit);

  if (!check.mismatched) {
    return (
      <p
        className="text-xs text-muted-foreground"
        data-testid="macro-calorie-hint"
      >
        {t(
          'goals.macroCalories.matches',
          'Matches your macros ({{amount}} {{unit}})',
          { amount, unit }
        )}
      </p>
    );
  }

  return (
    <div
      className="flex flex-wrap items-center gap-x-2 gap-y-1"
      data-testid="macro-calorie-hint"
      role="status"
    >
      <p className="flex items-center gap-1 text-xs font-medium text-destructive">
        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden />
        {t(
          'goals.macroCalories.mismatch',
          "Doesn't match your macros, which add up to {{amount}} {{unit}}",
          { amount, unit }
        )}
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-7 px-2 text-xs"
        onClick={() => onUseMacroCalories(check.fromMacros)}
      >
        {t('goals.macroCalories.useMacros', 'Set to {{amount}} {{unit}}', {
          amount,
          unit,
        })}
      </Button>
    </div>
  );
};
