import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { TimeInput } from '@/components/ui/TimeInput';
import { ToastAction } from '@/components/ui/toast';
import { toast } from '@/hooks/use-toast';
import { useSetFoodEntryTimesMutation } from '@/hooks/Diary/useFoodEntries';
import { formatTimeOfDayString } from '@/utils/timeFormatters';
import {
  revertChanges,
  spaceTimes,
  timeChanges,
  type MealTimeRow,
} from '@/utils/mealTimes';

const SPACING_OPTIONS = [1, 5, 10, 15, 30, 60];
const DEFAULT_SPACING = 5;

interface MealTimesDialogProps {
  open: boolean;
  mealName: string;
  /** The meal's logged rows, in diary order. */
  rows: MealTimeRow[];
  timeFormat: string;
  onClose: () => void;
}

/**
 * Sets the times of a whole meal at once. A time never moves a row: the
 * meal's order is stored on its own.
 */
const MealTimesDialog = ({
  open,
  mealName,
  rows,
  timeFormat,
  onClose,
}: MealTimesDialogProps) => (
  <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
    <DialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-2xl">
      {open && (
        <TimesForm
          mealName={mealName}
          rows={rows}
          timeFormat={timeFormat}
          onClose={onClose}
        />
      )}
    </DialogContent>
  </Dialog>
);

const TimesForm = ({
  mealName,
  rows,
  timeFormat,
  onClose,
}: Omit<MealTimesDialogProps, 'open'>) => {
  const { t } = useTranslation();
  const baseId = useId();
  const { mutate, isPending } = useSetFoodEntryTimesMutation();
  const [times, setTimes] = useState<string[]>(() =>
    rows.map((row) => row.time ?? '')
  );
  const [spacing, setSpacing] = useState(String(DEFAULT_SPACING));
  const changes = timeChanges(rows, times);
  const format = (time: string) => formatTimeOfDayString(time, timeFormat);

  const setTimeAt = (index: number, value: string) =>
    setTimes((current) =>
      current.map((time, i) => (i === index ? value : time))
    );

  const handleSave = () => {
    if (changes.length === 0) return;
    const undo = revertChanges(rows, changes);
    mutate(changes, {
      onSuccess: () => {
        onClose();
        toast({
          title: t('diary.mealTimes.updated', 'Updated {{count}} times', {
            count: changes.length,
          }),
          action: (
            <ToastAction
              altText={t('plannedMeals.undo', 'Undo')}
              onClick={() => mutate(undo)}
            >
              {t('plannedMeals.undo', 'Undo')}
            </ToastAction>
          ),
        });
      },
    });
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        handleSave();
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {t('diary.mealTimes.title', 'Times for {{mealName}}', { mealName })}
        </DialogTitle>
        <DialogDescription>
          {t(
            'diary.mealTimes.description',
            'Changing a time does not move an item. Leave a time empty to clear it.'
          )}
        </DialogDescription>
      </DialogHeader>
      <ol className="my-4 max-h-[50vh] space-y-2 overflow-y-auto pr-1">
        {rows.map((row, index) => {
          const labelId = `${baseId}-row-${index}`;
          const time = times[index] ?? '';
          const changed = time !== (row.time ?? '');
          return (
            <li
              key={`${row.kind}:${row.id}`}
              className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border p-2"
            >
              <div className="min-w-[10rem] flex-1">
                <span id={labelId} className="block truncate font-medium">
                  {row.name}
                </span>
                {changed && (
                  <p className="text-xs text-muted-foreground">
                    {row.time
                      ? t('diary.mealTimes.was', 'Was {{time}}', {
                          time: format(row.time),
                        })
                      : t('diary.mealTimes.hadNoTime', 'Had no time')}
                  </p>
                )}
              </div>
              <div className="w-36 max-w-full shrink-0">
                <TimeInput
                  value={time}
                  onChange={(value) => setTimeAt(index, value)}
                  aria-labelledby={labelId}
                />
              </div>
            </li>
          );
        })}
      </ol>
      {rows.length > 1 && (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          <span id={`${baseId}-spacing`} className="text-muted-foreground">
            {t(
              'diary.mealTimes.spaceFromFirst',
              'Space out from the first time'
            )}
          </span>
          <Select value={spacing} onValueChange={setSpacing}>
            <SelectTrigger
              className="h-9 w-28"
              aria-labelledby={`${baseId}-spacing`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SPACING_OPTIONS.map((minutes) => (
                <SelectItem key={minutes} value={String(minutes)}>
                  {t('diary.mealTimes.everyMinutes', 'Every {{count}} min', {
                    count: minutes,
                  })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!times[0]}
            onClick={() =>
              times[0] &&
              setTimes(spaceTimes(times[0], rows.length, Number(spacing)))
            }
          >
            {t('diary.mealTimes.applySpacing', 'Apply')}
          </Button>
        </div>
      )}
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={isPending}
        >
          {t('common.cancel', 'Cancel')}
        </Button>
        <Button type="submit" disabled={isPending || changes.length === 0}>
          {changes.length > 0
            ? t('diary.mealTimes.saveCount', 'Save {{count}} times', {
                count: changes.length,
              })
            : t('diary.mealTimes.saveNone', 'No changes')}
        </Button>
      </DialogFooter>
    </form>
  );
};

export default MealTimesDialog;
