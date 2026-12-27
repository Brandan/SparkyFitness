import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCSSVariable } from 'uniwind';
import type { ScreenHeaderConfig } from '../hooks/useScreenHeader';
import Icon, { type IconName } from './Icon';

interface DiaryEntrySelectionBarProps {
  selectedCount: number;
  isPending: boolean;
  cancelSelection: () => void;
  confirmDelete: () => void;
  openMove: () => void;
  /** Changes the selected rows back to planned; left out where it can't. */
  changeToPlanned?: () => void;
  /** Reorders the meal the selected rows are in; left out where it can't. */
  reorder?: () => void;
  /** True when the selected rows are not all in one meal that can reorder. */
  reorderDisabled?: boolean;
}

type SelectionAction = {
  kind: 'icon';
  sfSymbol: string;
  ionicon: string;
  accessibilityLabel: string;
  identifier: string;
  onPress: () => void;
  disabled: boolean;
};

export function createDiaryEntrySelectionHeader(
  t: TFunction,
  {
    selectedCount,
    isPending,
    cancelSelection,
    confirmDelete,
    openMove,
    changeToPlanned,
    reorder,
    reorderDisabled = false,
  }: DiaryEntrySelectionBarProps
) {
  const disabled = selectedCount === 0 || isPending;
  const right: SelectionAction[] = [];
  if (changeToPlanned) {
    right.push({
      kind: 'icon',
      sfSymbol: 'calendar.badge.clock',
      ionicon: 'calendar-outline',
      accessibilityLabel: t('diarySelection.changeToPlanned', {
        defaultValue: 'Change to planned',
      }),
      identifier: 'diary-selection-planned',
      onPress: () => changeToPlanned(),
      disabled,
    });
  }
  if (reorder) {
    right.push({
      kind: 'icon',
      sfSymbol: 'arrow.up.arrow.down',
      ionicon: 'swap-vertical-outline',
      accessibilityLabel: t('diarySelection.reorder', {
        defaultValue: 'Reorder',
      }),
      identifier: 'diary-selection-reorder',
      onPress: () => reorder(),
      disabled: disabled || reorderDisabled,
    });
  }
  right.push(
    {
      kind: 'icon',
      sfSymbol: 'arrow.left.arrow.right',
      ionicon: 'swap-horizontal-outline',
      accessibilityLabel: t('diarySelection.move', { defaultValue: 'Move' }),
      identifier: 'diary-selection-move',
      onPress: () => openMove(),
      disabled,
    },
    {
      kind: 'icon',
      sfSymbol: 'trash',
      ionicon: 'trash-outline',
      accessibilityLabel: t('common.delete', { defaultValue: 'Delete' }),
      identifier: 'diary-selection-delete',
      onPress: confirmDelete,
      disabled,
    }
  );
  return {
    title: t('diarySelection.count', {
      count: selectedCount,
      defaultValue: '{{count}} selected',
    }),
    left: {
      kind: 'dismiss',
      accessibilityLabel: t('common.cancel', { defaultValue: 'Cancel' }),
      identifier: 'diary-selection-cancel',
      onPress: cancelSelection,
      disabled: isPending,
    },
    right,
  } satisfies ScreenHeaderConfig;
}

// The custom bar's own icon and short caption for each action.
const barItem = (
  t: TFunction,
  identifier: string
): { icon: IconName; caption: string } => {
  switch (identifier) {
    case 'diary-selection-planned':
      return {
        icon: 'change-to-planned',
        caption: t('diarySelection.planned', { defaultValue: 'Planned' }),
      };
    case 'diary-selection-reorder':
      return {
        icon: 'swap-vertical',
        caption: t('diarySelection.reorder', { defaultValue: 'Reorder' }),
      };
    case 'diary-selection-move':
      return {
        icon: 'swap-horizontal',
        caption: t('diarySelection.move', { defaultValue: 'Move' }),
      };
    default:
      return {
        icon: 'trash',
        caption: t('common.delete', { defaultValue: 'Delete' }),
      };
  }
};

export default function DiaryEntrySelectionBar(
  props: DiaryEntrySelectionBarProps
) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const textColor = useCSSVariable('--color-text-primary') as string;
  const accentColor = useCSSVariable('--color-accent-primary') as string;
  const { title, left, right } = createDiaryEntrySelectionHeader(t, props);
  return (
    <View style={{ paddingTop: insets.top }}>
      <View className="flex-row items-center gap-1 border-b border-border px-2 py-1">
        <Pressable
          className="h-11 w-11 items-center justify-center"
          accessibilityRole="button"
          accessibilityLabel={left.accessibilityLabel}
          onPress={left.onPress}
          disabled={left.disabled}
        >
          <Icon name="close" color={textColor} size={24} />
        </Pressable>
        <Text
          className="flex-1 text-sm font-semibold text-text-primary"
          numberOfLines={1}
        >
          {title}
        </Text>
        {/* Icon over a short caption, like a toolbar, so four actions fit a
            phone's width with their names still showing. */}
        {right.map((action) => {
          const item = barItem(t, action.identifier);
          return (
            <Pressable
              key={action.identifier}
              accessibilityRole="button"
              accessibilityLabel={action.accessibilityLabel}
              accessibilityState={{ disabled: action.disabled }}
              onPress={() => action.onPress()}
              disabled={action.disabled}
              className={`min-w-[52px] items-center justify-center px-1 py-1 ${action.disabled ? 'opacity-40' : ''}`}
            >
              <Icon name={item.icon} color={accentColor} size={20} />
              <Text
                className="mt-0.5 text-[11px] font-medium text-accent-primary"
                numberOfLines={1}
              >
                {item.caption}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
