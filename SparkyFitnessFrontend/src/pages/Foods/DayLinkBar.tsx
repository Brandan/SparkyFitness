import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';

export interface DailyTotals {
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
}

export interface DayLinkBarSummary {
  mode: 'none' | 'single' | 'average';
  /** Only when mode === 'single'. */
  dayLabel?: string;
  /** Only when mode === 'average'. */
  count?: number;
  /** Absent when mode === 'none'. */
  totals?: DailyTotals;
}

interface DayLinkBarProps {
  /** 7 full day names, index 0 = Sunday. */
  dayNames: string[];
  linkedDays: number[];
  onChange: (days: number[]) => void;
  summary: DayLinkBarSummary;
  energyText: (kcal: number) => string;
  fullSyncEnabled: boolean;
  onFullSyncChange: (enabled: boolean) => void;
}

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

const MacroReadout = ({
  totals,
  energyText,
}: {
  totals: DailyTotals;
  energyText: (kcal: number) => string;
}) => {
  const { t } = useTranslation();
  return (
    <span className="flex flex-wrap items-center gap-3">
      <span className="font-medium">{energyText(totals.totalCalories)}</span>
      <span className="text-blue-500">
        {t('mealPlanTemplateForm.pTotalProteing', 'P: {{totalProtein}}g', {
          totalProtein: totals.totalProtein.toFixed(1),
        })}
      </span>
      <span className="text-green-500">
        {t('mealPlanTemplateForm.cTotalCarbsg', 'C: {{totalCarbs}}g', {
          totalCarbs: totals.totalCarbs.toFixed(1),
        })}
      </span>
      <span className="text-yellow-500">
        {t('mealPlanTemplateForm.fTotalFatg', 'F: {{totalFat}}g', {
          totalFat: totals.totalFat.toFixed(1),
        })}
      </span>
    </span>
  );
};

/** Lets the meal-plan editor apply an add/edit/remove to several days at
 * once. Defaults to all 7 days linked; narrowing to fewer scopes future
 * edits to just those days. Shows the macros that scope is currently
 * planning, so a tweak's effect is visible without scrolling to each day. */
const DayLinkBar = ({
  dayNames,
  linkedDays,
  onChange,
  summary,
  energyText,
  fullSyncEnabled,
  onFullSyncChange,
}: DayLinkBarProps) => {
  const { t } = useTranslation();
  const allSelected = linkedDays.length === ALL_DAYS.length;

  const toggleDay = (day: number) =>
    onChange(
      linkedDays.includes(day)
        ? linkedDays.filter((d) => d !== day)
        : [...linkedDays, day].sort((a, b) => a - b)
    );

  return (
    <div className="space-y-1 py-1">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-muted-foreground">
            {t('mealPlanTemplateForm.linkDaysLabel', 'Apply changes to:')}
          </span>
          <div className="flex gap-1">
            {ALL_DAYS.map((day) => {
              const included = linkedDays.includes(day);
              const label = dayNames[day] ?? '';
              return (
                <button
                  key={day}
                  type="button"
                  className={`min-h-11 min-w-11 rounded-md border px-2 text-sm font-medium transition-colors ${
                    included
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-input bg-background text-muted-foreground hover:bg-muted'
                  }`}
                  aria-pressed={included}
                  aria-label={t(
                    'mealPlanTemplateForm.includeDayAria',
                    'Include {{day}}',
                    { day: label }
                  )}
                  title={label}
                  onClick={() => toggleDay(day)}
                >
                  {label.slice(0, 3)}
                </button>
              );
            })}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11"
            onClick={() => onChange(allSelected ? [] : ALL_DAYS)}
          >
            {allSelected
              ? t('mealPlanTemplateForm.copyDayClear', 'Clear')
              : t('mealPlanTemplateForm.copyDaySelectAll', 'Select all')}
          </Button>
        </div>
        <div className="text-sm">
          {summary.mode === 'none' && (
            <span className="text-muted-foreground">
              {t(
                'mealPlanTemplateForm.linkedDaysNone',
                'Select a day to see its totals'
              )}
            </span>
          )}
          {summary.mode === 'single' && summary.totals && (
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-medium text-muted-foreground">
                {t('mealPlanTemplateForm.dailyTotal', {
                  day: summary.dayLabel,
                  defaultValue: `Daily Total for ${summary.dayLabel}`,
                })}
              </span>
              <MacroReadout totals={summary.totals} energyText={energyText} />
            </div>
          )}
          {summary.mode === 'average' && summary.totals && (
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-medium text-muted-foreground">
                {t(
                  'mealPlanTemplateForm.linkedDaysAverageLabel',
                  'Per day across {{count}} linked days',
                  { count: summary.count }
                )}
              </span>
              <MacroReadout totals={summary.totals} energyText={energyText} />
            </div>
          )}
        </div>
      </div>
      {linkedDays.length > 1 && (
        <Label className="flex min-h-11 w-fit cursor-pointer items-center gap-2 text-sm font-normal text-muted-foreground">
          <Checkbox
            checked={fullSyncEnabled}
            onCheckedChange={(checked) => onFullSyncChange(checked === true)}
          />
          {t('mealPlanTemplateForm.keepInSyncLabel', 'Keep these days in sync')}
        </Label>
      )}
    </div>
  );
};

export default DayLinkBar;
