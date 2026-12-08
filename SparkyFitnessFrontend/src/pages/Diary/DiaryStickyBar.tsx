import { useTranslation } from 'react-i18next';
import { usePreferences } from '@/contexts/PreferencesContext';
import { useDailySummary } from '@/hooks/Diary/useDailyProgress';
import { useNutrientGoalPreferences } from '@/hooks/Settings/useNutrientGoalPreferences';
import { getEnergyUnitString } from '@/utils/nutritionCalculations';
import { computeEnergyHeadline, getEnergyRingState } from './energyHeadline';
import { SignedAmount } from './PlannedVariance';
import { PLANNED_FILL_OPACITY } from './plannedVarianceMath';

const RING_PATH =
  'M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831';

interface MacroTotals {
  protein: number;
  carbs: number;
  fat: number;
}

interface DiaryStickyBarProps {
  selectedDate: string;
  dayTotals: MacroTotals;
  goals: MacroTotals;
  /** What the day's planned meals add, beside what was eaten and never inside it. */
  plannedTotals: MacroTotals & { calories: number };
}

const formatWhole = (n: number) => Math.round(n).toLocaleString();

/**
 * One figure of the toolbar: `eaten / goal` with how far that is from the goal
 * on the same line, and under it what the day totals if the planned meals are
 * eaten and how far that lands from the goal.
 */
const Figure = ({
  name,
  unitLabel,
  eaten,
  planned,
  goal,
  goalSuffix,
  nameClass,
}: {
  name: string;
  /** Shown beside the name (calories), where a unit after the total would not fit. */
  unitLabel?: string;
  eaten: number;
  planned: number;
  goal: number;
  /** Appended to the goal, e.g. " g". */
  goalSuffix: string;
  nameClass?: string;
}) => {
  const { t } = useTranslation();
  return (
    <div className="min-w-0 leading-tight" data-testid="sticky-figure">
      <div className="truncate text-xs font-medium">
        <span className={nameClass}>{name}</span>
        {unitLabel && (
          <>
            {' '}
            <span className="font-normal text-gray-500">{unitLabel}</span>
          </>
        )}
      </div>
      <div className="whitespace-nowrap text-sm tabular-nums dark:text-slate-300">
        <span className="font-semibold">{formatWhole(eaten)}</span>{' '}
        <span className="text-xs text-gray-500">
          {t('diary.stickyBar.ofGoal', '/ {{goal}}{{suffix}}', {
            goal: formatWhole(goal),
            suffix: goalSuffix,
          })}
        </span>
        {goal > 0 && (
          <>
            {' '}
            <SignedAmount
              delta={eaten - goal}
              format={formatWhole}
              className="text-xs"
            />
          </>
        )}
      </div>
      {planned > 0 && (
        <div className="whitespace-nowrap text-[11px] text-gray-500 dark:text-slate-400">
          {formatWhole(eaten + planned)} {t('diary.planned', 'planned')}
          {goal > 0 && (
            <>
              {' ('}
              <SignedAmount
                delta={eaten + planned - goal}
                format={formatWhole}
              />
              {')'}
            </>
          )}
        </div>
      )}
    </div>
  );
};

/**
 * The Diary's day summary, pinned beside the date switcher: calorie ring and
 * figures, then protein, carbs and fat against their goals. The calorie
 * numbers come from `computeEnergyHeadline`, the same source as the Daily
 * Energy Goal card.
 */
const DiaryStickyBar = ({
  selectedDate,
  dayTotals,
  goals,
  plannedTotals,
}: DiaryStickyBarProps) => {
  const { t } = useTranslation();
  const { energyUnit, convertEnergy } = usePreferences();
  const { data: summaryData } = useDailySummary(selectedDate);
  const { data: goalTypePreferences } = useNutrientGoalPreferences();

  if (!summaryData?.calorieBalance) return null;

  const headline = computeEnergyHeadline({
    calorieBalance: summaryData.calorieBalance,
    calorieGoalPref: goalTypePreferences?.['calories'],
    plannedKcal: plannedTotals.calories,
    energyUnit,
    convertEnergy,
  });
  const unit = getEnergyUnitString(energyUnit);
  const eatenPct = Math.min(Math.max(headline.progress, 0), 100);
  // The light arc runs from the start out to eaten plus planned, under the solid one.
  const projectedPct =
    headline.goal > 0 && headline.planned > 0
      ? Math.min(
          ((headline.eaten + headline.planned) / headline.goal) * 100,
          100
        )
      : 0;
  const { colorClass } = getEnergyRingState(headline.targetBand);

  return (
    <div
      className="flex min-w-0 flex-1 items-start gap-3 sm:gap-5"
      data-testid="diary-sticky-bar"
    >
      <div className="flex shrink-0 items-start gap-2">
        <svg
          className="mt-0.5 h-10 w-10 -rotate-90"
          viewBox="0 0 36 36"
          aria-hidden="true"
        >
          <path
            className="text-slate-200 dark:text-slate-700"
            stroke="currentColor"
            strokeWidth="4"
            fill="transparent"
            d={RING_PATH}
          />
          {projectedPct > eatenPct && (
            <path
              data-testid="sticky-planned-arc"
              className={colorClass}
              style={{ opacity: PLANNED_FILL_OPACITY }}
              stroke="currentColor"
              strokeWidth="4"
              fill="transparent"
              strokeDasharray={`${projectedPct}, 100`}
              d={RING_PATH}
            />
          )}
          <path
            className={colorClass}
            stroke="currentColor"
            strokeWidth="4"
            fill="transparent"
            strokeDasharray={`${eatenPct}, 100`}
            d={RING_PATH}
          />
        </svg>
        <Figure
          name={t('diary.stickyBar.calories', 'Calories')}
          unitLabel={unit}
          eaten={headline.eaten}
          planned={headline.planned}
          goal={headline.goal}
          goalSuffix=""
        />
      </div>
      <div className="hidden min-w-0 flex-1 gap-5 md:flex">
        <Figure
          name={t('diary.stickyBar.protein', 'Protein')}
          eaten={dayTotals.protein}
          planned={plannedTotals.protein}
          goal={goals.protein}
          goalSuffix=" g"
          nameClass="text-blue-500"
        />
        <Figure
          name={t('diary.stickyBar.carbs', 'Carbs')}
          eaten={dayTotals.carbs}
          planned={plannedTotals.carbs}
          goal={goals.carbs}
          goalSuffix=" g"
          nameClass="text-green-500"
        />
        <Figure
          name={t('diary.stickyBar.fat', 'Fat')}
          eaten={dayTotals.fat}
          planned={plannedTotals.fat}
          goal={goals.fat}
          goalSuffix=" g"
          nameClass="text-yellow-500"
        />
      </div>
    </div>
  );
};

export default DiaryStickyBar;
