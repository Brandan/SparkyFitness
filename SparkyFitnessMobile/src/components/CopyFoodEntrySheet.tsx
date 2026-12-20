import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { clockInZone } from '@workspace/shared';
import CopyMealSheet, { type CopyMealSheetRef } from './CopyMealSheet';
import { useCopyFoodEntry } from '../hooks/useCopyFoodEntry';
import type { FoodEntry } from '../types/foodEntries';
import { getDeviceTimezone, normalizeDate } from '../utils/dateUtils';

export interface CopyFoodEntrySheetRef {
  present: (entry: FoodEntry) => void;
}

/**
 * The copy sheet for one diary row, opened from the row's Copy swipe action
 * or long-press menu. It is the same sheet and copy as the entry screen's
 * **Copy Food**; a food inside a logged meal is copied on its own, which is
 * what the row shows.
 */
const CopyFoodEntrySheet = forwardRef<CopyFoodEntrySheetRef>((_props, ref) => {
  const { t } = useTranslation();
  const sheetRef = useRef<CopyMealSheetRef>(null);
  const [entry, setEntry] = useState<FoodEntry | null>(null);
  const { copyFood, isPending } = useCopyFoodEntry({
    onSuccess: () => sheetRef.current?.dismiss(),
  });

  useImperativeHandle(ref, () => ({
    present: (next: FoodEntry) => {
      setEntry(next);
      sheetRef.current?.present(
        normalizeDate(next.entry_date),
        next.meal_type_id ?? null,
        next.meal_type ?? '',
        {
          foodName:
            next.food_name ||
            t('foodRow.unknownFood', { defaultValue: 'Unknown food' }),
        }
      );
    },
  }));

  return (
    <CopyMealSheet
      ref={sheetRef}
      isPending={isPending}
      onCopy={(payload, { targetMealTypeId, quickTarget }) => {
        if (!entry) return;
        copyFood({
          entry,
          targetDate: payload.targetDate,
          targetMealTypeId,
          // "Now" logs the copy at the current time; any other target keeps
          // the time of day the food was first logged at.
          ...(quickTarget === 'now'
            ? { entryTime: clockInZone(getDeviceTimezone()) }
            : {}),
        });
      }}
    />
  );
});

CopyFoodEntrySheet.displayName = 'CopyFoodEntrySheet';

export default CopyFoodEntrySheet;
