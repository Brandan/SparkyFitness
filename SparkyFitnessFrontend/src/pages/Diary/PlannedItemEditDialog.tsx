import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { format, parse } from 'date-fns';
import { CalendarIcon } from 'lucide-react';
import type { PlannedItemChanges, PlannedMealItem } from '@workspace/shared';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { TimeInput } from '@/components/ui/TimeInput';
import { toast } from '@/hooks/use-toast';
import { useMealTypes } from '@/hooks/Diary/useMealTypes';
import { useFoodVariants } from '@/hooks/Foods/useFoodVariants';
import { useEditPlannedItemMutation } from '@/hooks/Foods/usePlannedMeals';
import { formatServingLabel } from '@/utils/foodServing';

interface PlannedItemEditDialogProps {
  /** The planned item being edited; null when closed. */
  item: PlannedMealItem | null;
  /** The day the item is planned on. */
  date: string;
  onClose: () => void;
}

const toDate = (day: string) => parse(day, 'yyyy-MM-dd', new Date());

const formatAmount = (quantity: number) =>
  String(Number.isInteger(quantity) ? quantity : Number(quantity.toFixed(2)));

const EditForm = ({
  item,
  date,
  onClose,
}: {
  item: PlannedMealItem;
  date: string;
  onClose: () => void;
}) => {
  const { t } = useTranslation();
  const edit = useEditPlannedItemMutation();
  const { data: mealTypes } = useMealTypes();
  const isFood = item.item_type === 'food' && item.food_id !== null;
  const { data: variants } = useFoodVariants(item.food_id ?? '', isFood);

  const [quantity, setQuantity] = useState(formatAmount(item.quantity));
  const [variantId, setVariantId] = useState(item.variant_id ?? '');
  const [unit, setUnit] = useState(item.unit);
  const [mealTypeId, setMealTypeId] = useState(item.meal_type_id);
  const [day, setDay] = useState(date);
  const [time, setTime] = useState(item.entry_time ?? '');
  const [calendarOpen, setCalendarOpen] = useState(false);

  const parsed = Number(quantity);
  const valid = quantity.trim() !== '' && Number.isFinite(parsed) && parsed > 0;
  const servingChoices = (variants ?? []).filter(
    (variant): variant is typeof variant & { id: string } => !!variant.id
  );

  const mealName = (id: string) => {
    const name = mealTypes?.find((type) => type.id === id)?.name ?? '';
    return t(`common.${name.toLowerCase()}`, name);
  };

  const changes = (): PlannedItemChanges => {
    const result: PlannedItemChanges = {};
    if (parsed !== item.quantity) result.quantity = parsed;
    if (isFood && variantId && variantId !== item.variant_id) {
      result.variant_id = variantId;
    }
    if (unit !== item.unit) result.unit = unit;
    if (mealTypeId !== item.meal_type_id) result.meal_type_id = mealTypeId;
    if (day !== date) result.date = day;
    const newTime = time || null;
    if (newTime !== (item.entry_time ?? null)) result.entry_time = newTime;
    return result;
  };

  const handleSave = () => {
    if (!valid) return;
    const changed = changes();
    if (Object.keys(changed).length === 0) {
      onClose();
      return;
    }
    edit.mutate(
      { item, date, changes: changed },
      {
        onSuccess: () => {
          // A moved item leaves this meal, so say where it went.
          if (changed.date || changed.meal_type_id) {
            toast({
              title: t(
                'plannedMeals.movedTo',
                'Moved {{name}} to {{mealName}}, {{date}}',
                {
                  name: item.name,
                  mealName: mealName(mealTypeId),
                  date: format(toDate(day), 'PPP'),
                }
              ),
            });
          }
          onClose();
        },
      }
    );
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        handleSave();
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="plannedItemQuantity">
            {t('plannedMeals.amountLabel', 'Amount')}
          </Label>
          <Input
            id="plannedItemQuantity"
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            autoFocus
            className="min-h-11"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
            aria-invalid={!valid}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="plannedItemServing">
            {t('plannedMeals.servingLabel', 'Unit')}
          </Label>
          {isFood && servingChoices.length > 1 ? (
            <Select
              value={variantId}
              onValueChange={(id) => {
                const variant = servingChoices.find((v) => v.id === id);
                setVariantId(id);
                if (variant) {
                  // A new serving starts at one serving of it.
                  setUnit(variant.serving_unit);
                  setQuantity(formatAmount(Number(variant.serving_size)));
                }
              }}
            >
              <SelectTrigger id="plannedItemServing" className="min-h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {servingChoices.map((variant) => (
                  <SelectItem
                    key={variant.id}
                    value={variant.id}
                    hint={t('foodUnitSelector.servingHint', {
                      serving: formatServingLabel(variant),
                      defaultValue: 'serving {{serving}}',
                    })}
                  >
                    {variant.serving_unit || formatServingLabel(variant)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <div
              id="plannedItemServing"
              className="flex min-h-11 items-center text-sm text-muted-foreground"
            >
              {unit}
            </div>
          )}
        </div>
      </div>
      {!valid && (
        <p className="text-sm text-destructive">
          {t('plannedMeals.amountInvalid', 'Enter an amount above 0.')}
        </p>
      )}

      <div className="space-y-1">
        <Label htmlFor="plannedItemMeal">
          {t('plannedMeals.mealLabel', 'Meal')}
        </Label>
        <Select value={mealTypeId} onValueChange={setMealTypeId}>
          <SelectTrigger id="plannedItemMeal" className="min-h-11">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(mealTypes ?? []).map((type) => (
              <SelectItem key={type.id} value={type.id}>
                {t(`common.${type.name.toLowerCase()}`, type.name)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="plannedItemDay">
            {t('plannedMeals.dayLabel', 'Day')}
          </Label>
          <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
            <PopoverTrigger asChild>
              <Button
                id="plannedItemDay"
                type="button"
                variant="outline"
                className="min-h-11 w-full justify-start text-left font-normal"
              >
                <CalendarIcon className="mr-2 h-4 w-4" aria-hidden="true" />
                {format(toDate(day), 'PP')}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0">
              <Calendar
                mode="single"
                selected={toDate(day)}
                onSelect={(picked) => {
                  if (picked) setDay(format(picked, 'yyyy-MM-dd'));
                  setCalendarOpen(false);
                }}
              />
            </PopoverContent>
          </Popover>
        </div>
        <div className="space-y-1">
          <Label id="plannedItemTimeLabel">
            {t('plannedMeals.timeLabel', 'Time (optional)')}
          </Label>
          <div className="flex items-center gap-1">
            <TimeInput
              aria-labelledby="plannedItemTimeLabel"
              value={time}
              onChange={setTime}
              className="min-h-11 flex-1"
            />
            {time && (
              <Button
                type="button"
                variant="ghost"
                className="min-h-11 px-2"
                onClick={() => setTime('')}
              >
                {t('plannedMeals.clearTime', 'Clear')}
              </Button>
            )}
          </div>
        </div>
      </div>

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={onClose}
        >
          {t('common.cancel', 'Cancel')}
        </Button>
        <Button
          type="submit"
          className="min-h-11"
          disabled={!valid || edit.isPending}
        >
          {t('common.save', 'Save')}
        </Button>
      </DialogFooter>
    </form>
  );
};

/** Changes a planned item: amount, serving, meal, day and time. */
const PlannedItemEditDialog = ({
  item,
  date,
  onClose,
}: PlannedItemEditDialogProps) => {
  const { t } = useTranslation();
  return (
    <Dialog open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t('plannedMeals.editTitle', 'Edit {{name}}', {
              name: item?.name ?? '',
            })}
          </DialogTitle>
          {item?.template_id && (
            <DialogDescription>
              {t(
                'plannedMeals.editPlanItemNote',
                'Changes apply to this day only. Your meal plan stays the same.'
              )}
            </DialogDescription>
          )}
        </DialogHeader>
        {item && (
          <EditForm
            key={`${item.template_id}-${item.item_key}`}
            item={item}
            date={date}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
};

export default PlannedItemEditDialog;
