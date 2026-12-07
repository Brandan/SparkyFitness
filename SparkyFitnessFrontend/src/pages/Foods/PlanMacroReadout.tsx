import { useTranslation } from 'react-i18next';

export interface DailyTotals {
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
}

/** A day's nutrition goals, calories in kcal. */
export interface PlanGoals {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

interface PlanMacroReadoutProps {
  totals: DailyTotals;
  /** The goals the totals are measured against; omitted while loading. */
  goals?: PlanGoals;
  /** kcal → display string with unit, in the account's energy unit. */
  energyText: (kcal: number) => string;
}

/** Goal line under one nutrient: "of 150g · 10g left". A goal of 0 means
 * none is set, so nothing is shown for it. */
const GoalLine = ({
  total,
  goal,
  format,
}: {
  total: number;
  goal: number;
  format: (value: number) => string;
}) => {
  const { t } = useTranslation();
  if (!(goal > 0)) return null;
  const diff = Math.round(total - goal);
  const over = diff > 0;
  return (
    <span className="text-xs text-muted-foreground">
      {t('mealPlanTemplateForm.goalOf', 'of {{goal}}', {
        goal: format(goal),
      })}
      {' · '}
      <span className={over ? 'font-semibold text-foreground' : undefined}>
        {diff === 0
          ? t('mealPlanTemplateForm.goalOnTarget', 'on goal')
          : over
            ? t('mealPlanTemplateForm.goalOver', '{{amount}} over', {
                amount: format(diff),
              })
            : t('mealPlanTemplateForm.goalLeft', '{{amount}} left', {
                amount: format(-diff),
              })}
      </span>
    </span>
  );
};

/** Calories and P/C/F for a planned day, each with its goal and what is
 * left or over underneath, so a plan can be adjusted toward the goals. */
const PlanMacroReadout = ({
  totals,
  goals,
  energyText,
}: PlanMacroReadoutProps) => {
  const { t } = useTranslation();
  const grams = (value: number) =>
    t('mealPlanTemplateForm.gramsValue', '{{value}}g', {
      value: Math.round(value),
    });
  const columns = [
    {
      key: 'calories',
      className: 'font-medium',
      label: energyText(totals.totalCalories),
      total: totals.totalCalories,
      goal: goals?.calories ?? 0,
      format: energyText,
    },
    {
      key: 'protein',
      className: 'text-blue-500',
      label: t('mealPlanTemplateForm.pTotalProteing', 'P: {{totalProtein}}g', {
        totalProtein: totals.totalProtein.toFixed(1),
      }),
      total: totals.totalProtein,
      goal: goals?.protein ?? 0,
      format: grams,
    },
    {
      key: 'carbs',
      className: 'text-green-500',
      label: t('mealPlanTemplateForm.cTotalCarbsg', 'C: {{totalCarbs}}g', {
        totalCarbs: totals.totalCarbs.toFixed(1),
      }),
      total: totals.totalCarbs,
      goal: goals?.carbs ?? 0,
      format: grams,
    },
    {
      key: 'fat',
      className: 'text-yellow-500',
      label: t('mealPlanTemplateForm.fTotalFatg', 'F: {{totalFat}}g', {
        totalFat: totals.totalFat.toFixed(1),
      }),
      total: totals.totalFat,
      goal: goals?.fat ?? 0,
      format: grams,
    },
  ];
  return (
    <span className="flex flex-wrap items-start gap-x-4 gap-y-1">
      {columns.map((column) => (
        <span key={column.key} className="inline-flex flex-col">
          <span className={column.className}>{column.label}</span>
          {goals && (
            <GoalLine
              total={column.total}
              goal={column.goal}
              format={column.format}
            />
          )}
        </span>
      ))}
    </span>
  );
};

export default PlanMacroReadout;
