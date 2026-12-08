import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  View,
  Text,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Alert,
  type AccessibilityActionEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCSSVariable } from 'uniwind';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import Toast from 'react-native-toast-message';
import { toHourMinute } from '@workspace/shared';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useDerivedValue,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';

import { useActiveWorkoutBarPadding } from '../components/ActiveWorkoutBar';
import { useNativeIOSHeadersActive } from '../services/nativeTabBarPreference';
import { useScreenHeader } from '../hooks/useScreenHeader';
import { mealTypesQueryKey } from '../hooks/queryKeys';
import {
  fetchMealTypes,
  createMealType,
  updateMealType,
  deleteMealType,
  setMealTypeOrder,
} from '../services/api/mealTypesApi';
import { serverOnScreen } from '../hooks/serverOnScreen';
import type { ServerConfig } from '../services/storage';
import { addLog } from '../services/LogService';
import Icon from '../components/Icon';
import Switch from '../components/ui/Switch';
import MealTypeFormSheet, {
  type MealTypeFormSheetRef,
} from '../components/MealTypeFormSheet';
import MealTypeTimePickerSheet, {
  type MealTypeTimePickerSheetRef,
} from '../components/MealTypeTimePickerSheet';
import { MEAL_CONFIG } from '../constants/meals';
import { getMealTypeDisplayLabel } from '../utils/mealNutrition';
import {
  computeReorderTargetIndex,
  createReorderRowPanGesture,
  REORDER_ROW_HEIGHT,
  resetReorderDragPreview,
  useReorderRowGeometry,
  useReorderRowPreviewStyle,
} from '../components/WorkoutReorderList';
import type { IconName } from '../components/Icon';
import type { MealType } from '../types/mealTypes';
import type { RootStackScreenProps } from '../types/navigation';

type MealTypeSettingsScreenProps = RootStackScreenProps<'MealTypeSettings'>;

// The final settings mockup is a CONTINUOUS list of rows (border-b separators, no margin
// between them), so the drag geometry uses the real rendered stride: exactly the shared
// row height. WorkoutReorderList's own 8px item gap does not apply here.
const ROW_HEIGHT = REORDER_ROW_HEIGHT;

/** Canonical FILLED system icon for a system meal-type name (MEAL_CONFIG). */
function getSystemMealTypeIcon(name: string): IconName {
  const lower = name.toLowerCase();
  const key = lower === 'snack' ? 'snacks' : lower;
  return (MEAL_CONFIG[key]?.icon as IconName | undefined) ?? 'meal-snack';
}

/**
 * One meal type row. Every row, the default meals included, has a drag
 * handle: the order is the person's own (stored per person on the server), so
 * moving Snacks below Dinner changes nothing for anyone else. Default meals
 * keep their icon beside the handle so they still read as the built-in ones.
 */
const MealTypeRow: React.FC<{
  mt: MealType;
  index: number;
  totalRows: number;
  t: ReturnType<typeof useTranslation>['t'];
  onEdit: (mt: MealType) => void;
  onTime: (mt: MealType) => void;
  onMove: (fromIndex: number, toIndex: number) => void;
  onToggleVisibility: (mt: MealType, value: boolean) => void;
  accentColor: string;
  textMuted: string;
  textSecondary: string;
  activeDragIndex: SharedValue<number>;
  panY: SharedValue<number>;
  committingTranslate: SharedValue<number>;
  targetIndex: SharedValue<number>;
  strides: number[];
}> = ({
  mt,
  index,
  totalRows,
  t,
  onEdit,
  onTime,
  onMove,
  onToggleVisibility,
  accentColor,
  textMuted,
  textSecondary,
  activeDragIndex,
  panY,
  committingTranslate,
  targetIndex,
  strides,
}) => {
  const isSystem = mt.user_id === null;
  // Default meals show their translated label; a custom name stays literal.
  const label = isSystem ? getMealTypeDisplayLabel(mt, t) : mt.name;
  const kind = isSystem ? 'system' : 'custom';

  const dragGesture = createReorderRowPanGesture({
    index,
    activeDragIndex,
    panY,
    committingTranslate,
    targetIndex,
    onMove,
  });

  const previewStyle = useReorderRowPreviewStyle(
    index,
    activeDragIndex,
    panY,
    committingTranslate,
    targetIndex,
    strides
  );

  const handleAccessibilityAction = (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === 'increment') {
      onMove(index, Math.min(index + 1, totalRows - 1));
    } else if (event.nativeEvent.actionName === 'decrement') {
      onMove(index, Math.max(index - 1, 0));
    }
  };

  return (
    <Animated.View
      key={mt.id}
      testID={`meal-type-${kind}-${mt.id}`}
      className="flex-row items-center bg-surface border-b border-border/40"
      style={[previewStyle, { height: ROW_HEIGHT }]}
    >
      <GestureDetector gesture={dragGesture}>
        <View
          testID={`drag-handle-${mt.id}`}
          className="px-4 py-3"
          accessibilityRole="adjustable"
          accessibilityLabel={t('mealTypeSettings.reorder', {
            defaultValue: 'Reorder {{name}}',
            name: label,
          })}
          accessibilityActions={[
            {
              name: 'decrement',
              label: t('mealTypeSettings.moveUp', { defaultValue: 'Move up' }),
            },
            {
              name: 'increment',
              label: t('mealTypeSettings.moveDown', {
                defaultValue: 'Move down',
              }),
            },
          ]}
          onAccessibilityAction={handleAccessibilityAction}
        >
          <Icon name="reorder-handle" size={22} color={textMuted} />
        </View>
      </GestureDetector>
      {isSystem ? (
        <View className="pr-3">
          <Icon
            name={getSystemMealTypeIcon(mt.name)}
            size={22}
            color={accentColor}
          />
        </View>
      ) : null}
      <TouchableOpacity
        className="flex-1 py-3 flex-shrink"
        onPress={() => onEdit(mt)}
        activeOpacity={0.6}
        accessibilityLabel={t('mealTypeSettings.edit', {
          defaultValue: 'Edit {{name}}',
          name: label,
        })}
        testID={`edit-${kind}-${mt.id}`}
      >
        <Text
          className="text-base text-text-primary font-medium"
          numberOfLines={1}
        >
          {label}
        </Text>
      </TouchableOpacity>
      <MealTypeTimeCell
        mealType={mt}
        onPress={() => onTime(mt)}
        textSecondary={textSecondary}
        t={t}
      />
      <View className="pr-4 pl-1">
        <Switch
          value={mt.is_visible}
          onValueChange={(val) => onToggleVisibility(mt, val)}
          accessibilityLabel={t('mealTypeSettings.visible', {
            defaultValue: 'Visible {{name}}',
            name: label,
          })}
        />
      </View>
    </Animated.View>
  );
};

const MealTypeSettingsScreen: React.FC<MealTypeSettingsScreenProps> = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const usesNativeHeader = useNativeIOSHeadersActive();
  const activeWorkoutBarPadding = useActiveWorkoutBarPadding('stack');
  const accentColor = useCSSVariable('--color-accent-primary') as string;
  const textMuted = useCSSVariable('--color-text-muted') as string;
  const textSecondary = useCSSVariable('--color-text-secondary') as string;

  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const [editingType, setEditingType] = useState<MealType | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const formSheetRef = useRef<MealTypeFormSheetRef>(null);
  const timePickerRef = useRef<MealTypeTimePickerSheetRef>(null);

  const {
    data: mealTypes,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: mealTypesQueryKey,
    queryFn: fetchMealTypes,
    staleTime: 0,
  });

  const invalidate = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: mealTypesQueryKey });
  }, [queryClient]);

  /**
   * Per-field mutation ownership (CodeRabbit P1) + SERIALIZED network writes
   * with SYNCHRONOUS per-record slot reservation (CodeRabbit P1 5231725071).
   *
   * Three layers, deliberately distinct:
   *
   * 1. Optimistic ownership: every mutation gets a unique token allocated at
   *    the SYNCHRONOUS user-action boundary (before any await), and field
   *    ownership is recorded in `fieldOwnerRef: Map<'<id>:<field>', token>`
   *    at that same boundary. A mutation may roll back/merge a field ONLY
   *    while it still owns that field — a newer user action that took the
   *    field over is never touched by an older completion. The optimistic
   *    cache write after `cancelQueries` is ALSO ownership-guarded, so a
   *    delayed older onMutate cannot overwrite a newer optimistic value.
   *
   * 2. Network execution ordering: `updateRequestQueueRef` reserves a queue
   *    SLOT per record SYNCHRONOUSLY at the user-action boundary (before
   *    `cancelQueries`). The slot is a `done` promise; `mutationFn` waits for
   *    the predecessor slot, performs the PUT, and resolves its own slot in
   *    a `finally`. The newest user intent is therefore always the last
   *    server write regardless of cancellation/network timing. Different
   *    record IDs may still run concurrently.
   */
  interface UpdateReservation {
    predecessor: Promise<void>;
    done: Promise<void>;
    resolveDone: () => void;
  }

  interface GenericUpdateVars {
    id: string;
    data: Partial<Omit<MealType, 'id'>>;
    token: number;
    previousFields: Record<string, unknown>;
    optimisticFields: Record<string, unknown>;
    reservation: UpdateReservation;
  }

  const mutationTokenRef = useRef(0);
  const fieldOwnerRef = useRef<Map<string, number>>(new Map());
  const updateRequestQueueRef = useRef<Map<string, Promise<void>>>(new Map());
  // Per-record count of in-flight generic updates, used to gate the
  // authoritative invalidate until the queue for that record drains.
  const pendingUpdatesRef = useRef<Map<string, number>>(new Map());

  const updateMutation = useMutation<
    MealType,
    Error,
    GenericUpdateVars,
    {
      id: string;
      token: number;
      previousFields: Record<string, unknown>;
      optimisticFields: Record<string, unknown>;
    }
  >({
    mutationFn: ({ id, data, reservation }: GenericUpdateVars) => {
      // Wait for the reserved predecessor slot, then PUT. The slot is
      // released in `finally` so a failed PUT never blocks the next one.
      return reservation.predecessor
        .then(async () => updateMealType(id, data))
        .finally(() => {
          reservation.resolveDone();
        });
    },
    onMutate: ({
      id,
      data,
      token,
      previousFields,
      optimisticFields,
    }: GenericUpdateVars) => {
      // The slot + ownership were already reserved synchronously by
      // `mutateMealType`. Here we only cancel in-flight fetches and then apply
      // the guarded optimistic cache write: a field is written ONLY if this
      // mutation still owns it (a newer mutation may have taken it over while
      // cancelQueries was pending).
      return queryClient
        .cancelQueries({ queryKey: mealTypesQueryKey })
        .then(() => {
          queryClient.setQueryData<MealType[]>(mealTypesQueryKey, (old) =>
            (old ?? []).map((mt) => {
              if (mt.id !== id) return mt;
              const next = { ...mt };
              for (const [field, value] of Object.entries(data)) {
                const key = `${id}:${field}`;
                if (fieldOwnerRef.current.get(key) !== token) continue;
                (next as unknown as Record<string, unknown>)[field] = value;
              }
              return next;
            })
          );
          return { id, token, previousFields, optimisticFields };
        });
    },
    onSuccess: (updated, _vars, ctx) => {
      const context = ctx as {
        id: string;
        token: number;
        optimisticFields: Record<string, unknown>;
      };
      // Apply the server result ONLY for the fields this mutation touched, and
      // only while this mutation still owns each field (a newer mutation that
      // took the field over is never overwritten).
      queryClient.setQueryData<MealType[]>(mealTypesQueryKey, (old) =>
        (old ?? []).map((mt) => {
          if (mt.id !== context.id) return mt;
          const next = { ...mt };
          for (const field of Object.keys(context.optimisticFields)) {
            const key = `${context.id}:${field}`;
            if (fieldOwnerRef.current.get(key) !== context.token) continue;
            (next as unknown as Record<string, unknown>)[field] = (
              updated as unknown as Record<string, unknown>
            )[field];
            // Clear ownership only if we still own it (a newer mutation would
            // have replaced the token and must keep it).
            if (fieldOwnerRef.current.get(key) === context.token) {
              fieldOwnerRef.current.delete(key);
            }
          }
          return next;
        })
      );
    },
    onError: (err: Error, _vars, context) => {
      if (context) {
        // Roll back ONLY the fields this mutation still owns (token match) and
        // restore their previous values; a newer owner is left untouched.
        queryClient.setQueryData<MealType[]>(mealTypesQueryKey, (old) =>
          (old ?? []).map((mt) => {
            if (mt.id !== context.id) return mt;
            const next = { ...mt };
            for (const field of Object.keys(context.optimisticFields)) {
              const key = `${context.id}:${field}`;
              if (fieldOwnerRef.current.get(key) !== context.token) continue;
              (next as Record<string, unknown>)[field] =
                context.previousFields[field];
              if (fieldOwnerRef.current.get(key) === context.token) {
                fieldOwnerRef.current.delete(key);
              }
            }
            return next;
          })
        );
      }
      addLog(`Failed to update meal type: ${err.message}`, 'ERROR');
      Toast.show({
        type: 'error',
        text1: t('mealTypeSettings.failedUpdate', {
          defaultValue: 'Failed to update',
        }),
      });
    },
    onSettled: (_data, _err, vars, context) => {
      // Authoritative reconciliation ONLY after this record's update queue
      // drains — never while a newer mutation for the same record is still
      // pending (an intermediate refetch would overwrite its optimistic cache
      // with older server state). The reorder path uses DIRECT updateMealType()
      // calls and never goes through this mutation.
      const id = context?.id ?? vars.id;
      const pending = pendingUpdatesRef.current.get(id) ?? 0;
      if (pending <= 1) {
        pendingUpdatesRef.current.delete(id);
        queryClient.invalidateQueries({ queryKey: mealTypesQueryKey });
      } else {
        pendingUpdatesRef.current.set(id, pending - 1);
      }
      // Release the reserved slot on EVERY settling path (including an
      // onMutate failure where mutationFn never ran) so the per-record queue
      // can never deadlock. Idempotent for the normal mutationFn path.
      vars.reservation.resolveDone();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteMealType(id),
    onSuccess: () => {
      invalidate();
      Toast.show({
        type: 'success',
        text1: t('mealTypeSettings.deleted', {
          defaultValue: 'Meal type deleted',
        }),
      });
    },
    onError: (err: Error) => {
      addLog(`Failed to delete meal type: ${err.message}`, 'ERROR');
      Toast.show({
        type: 'error',
        text1: t('mealTypeSettings.failedDelete', {
          defaultValue: 'Failed to delete',
        }),
      });
    },
  });

  /**
   * Single generic-update wrapper — the ONLY entry point for row Visibility,
   * row default time, and Edit Save.
   *
   * At this SYNCHRONOUS user-action boundary (before any await) we:
   *   1. allocate the mutation token (user-intent order);
   *   2. reserve a per-record queue SLOT (B sees A's `done` immediately, so
   *      PUT order equals user-initiation order regardless of cancelQueries /
   *      network timing);
   *   3. increment the per-record pending counter;
   *   4. reserve field ownership for every modified field;
   *   5. capture rollback metadata (previous values) from the CURRENT cache
   *      at reservation time;
   *   6. invoke the TanStack mutation carrying those internal values.
   *
   * The actual PUT does NOT start here — `mutationFn` waits for the reserved
   * predecessor slot and performs the request. Internal metadata never reaches
   * `updateMealType()`.
   */
  const mutateMealType = useCallback(
    (
      id: string,
      data: Partial<Omit<MealType, 'id'>>,
      options?: { onSuccess?: () => void }
    ) => {
      const token = ++mutationTokenRef.current;

      // 2. Reserve the per-record queue slot synchronously.
      const predecessor =
        updateRequestQueueRef.current.get(id) ?? Promise.resolve();
      let resolveDone!: () => void;
      const done = new Promise<void>((resolve) => {
        resolveDone = resolve;
      });
      updateRequestQueueRef.current.set(id, done);
      const reservation: UpdateReservation = { predecessor, done, resolveDone };

      // 3. Pending counter for drain-gated invalidation.
      pendingUpdatesRef.current.set(
        id,
        (pendingUpdatesRef.current.get(id) ?? 0) + 1
      );

      // 4 + 5. Reserve ownership + capture rollback metadata from the CURRENT
      // cache (synchronously, before any async work).
      const previousFields: Record<string, unknown> = {};
      const optimisticFields: Record<string, unknown> = {};
      const current = queryClient.getQueryData<MealType[]>(mealTypesQueryKey);
      for (const field of Object.keys(data)) {
        fieldOwnerRef.current.set(`${id}:${field}`, token);
        optimisticFields[field] = (data as unknown as Record<string, unknown>)[
          field
        ];
        const existing = current?.find((mt) => mt.id === id);
        previousFields[field] = existing
          ? (existing as unknown as Record<string, unknown>)[field]
          : undefined;
      }

      updateMutation.mutate(
        { id, data, token, previousFields, optimisticFields, reservation },
        options
      );
    },
    [updateMutation, queryClient]
  );

  /**
   * The order shown while a reorder is being saved (ids top to bottom). null
   * follows the server, which answers each person's own order as sort_order.
   * Cleared once the newest order is saved (or failed and was reconciled).
   */
  const [orderOverride, setOrderOverride] = useState<string[] | null>(null);

  const rows = useMemo(() => {
    const types = [...(mealTypes ?? [])].sort(
      (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)
    );
    if (!orderOverride) return types;
    const byId = new Map(types.map((mt) => [mt.id, mt]));
    const placed = new Set(orderOverride);
    return [
      ...orderOverride
        .map((id) => byId.get(id))
        .filter((mt): mt is MealType => mt != null),
      // A meal that arrived after the drag (created meanwhile) goes last.
      ...types.filter((mt) => !placed.has(mt.id)),
    ];
  }, [mealTypes, orderOverride]);

  // Drag geometry over the rows. Every row has the same height, so every row
  // has the same stride.
  const { strides, offsets } = useReorderRowGeometry(rows.length);
  const activeDragIndex = useSharedValue(-1);
  const panY = useSharedValue(0);
  // Commit handoff: holds the active row's final translate until the new
  // order has rendered (see the post-render effect below).
  const committingTranslate = useSharedValue(0);

  // LIVE UI-thread drop target (WorkoutReorderList pattern): recomputed on
  // every pan frame from the shared values, never via JS state, so each row's
  // preview-shift animation can follow the finger in real time. The same value
  // is read by the gesture's onEnd so the committed destination always matches
  // the gap the preview opened.
  const targetIndex = useDerivedValue(() =>
    activeDragIndex.value < 0
      ? -1
      : computeReorderTargetIndex(
          strides,
          offsets,
          activeDragIndex.value,
          panY.value
        )
  );

  /** Generation of the order on screen (incremented on every accepted move).
   * A save carries the generation it was made from; a stale completion never
   * clears a NEWER override. */
  const orderGenerationRef = useRef(0);
  const latestOrderRef = useRef<{
    generation: number;
    ids: string[];
    server: ServerConfig | null;
  } | null>(null);
  const workerRunningRef = useRef(false);
  // Post-render commit handoff: set by a move, consumed by an effect AFTER
  // the new rows have rendered.
  const pendingDragResetRef = useRef(false);

  /** Saves one whole order with a single request. Success copies the saved
   * positions into the cache; failure logs once, shows one reorder error and
   * reconciles. Never retried automatically: a newer order supersedes it. */
  const doPersist = useCallback(
    async (ids: string[], generation: number, server: ServerConfig | null) => {
      const isNewest = () =>
        generation === orderGenerationRef.current &&
        latestOrderRef.current === null;
      try {
        if (!server) {
          // The account this order belongs to is not known any more (a
          // server switch); never send it to whichever server is active now.
          throw new Error('No server for this meal order');
        }
        const saved = await setMealTypeOrder(ids, server);
        const positions = new Map(saved.map((mt) => [mt.id, mt.sort_order]));
        if (isNewest()) {
          queryClient.setQueryData<MealType[]>(mealTypesQueryKey, (old) =>
            (old ?? []).map((mt) =>
              positions.has(mt.id)
                ? { ...mt, sort_order: positions.get(mt.id)! }
                : mt
            )
          );
          setOrderOverride(null);
        }
        invalidate();
      } catch (err) {
        addLog(
          `Failed to persist meal type order: ${(err as Error).message}`,
          'ERROR'
        );
        Toast.show({
          type: 'error',
          text1: t('mealTypeSettings.failedReorder', {
            defaultValue: 'Failed to reorder meal types',
          }),
        });
        if (isNewest()) {
          setOrderOverride(null);
        }
        invalidate();
      }
    },
    [invalidate, queryClient, t]
  );

  /**
   * ONE active persistence worker. `latestOrderRef` holds the newest accepted
   * order; moves while a save runs only replace it, and the running worker
   * drains it in a loop, so the newest order is the last one sent and an older
   * save can never finish after a newer one.
   */
  const persistWorker = useCallback(async () => {
    workerRunningRef.current = true;
    try {
      while (latestOrderRef.current) {
        const { generation, ids, server } = latestOrderRef.current;
        latestOrderRef.current = null; // consume the snapshot
        await doPersist(ids, generation, server);
      }
    } finally {
      workerRunningRef.current = false;
      // A move that arrived exactly while we were finishing may have set the
      // ref after the while-condition; drain it if so.
      if (latestOrderRef.current) {
        void persistWorker();
      }
    }
  }, [doPersist]);

  /** Shows an order at once and queues it to be saved. */
  const applyOrder = useCallback(
    (ids: string[]) => {
      const generation = ++orderGenerationRef.current;
      latestOrderRef.current = {
        generation,
        ids,
        // Taken now: the order belongs to the account on screen.
        server: serverOnScreen(queryClient),
      };
      setOrderOverride(ids);
      if (!workerRunningRef.current) {
        void persistWorker();
      }
    },
    [persistWorker, queryClient]
  );

  const moveMealType = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (fromIndex === toIndex) return;
      if (
        fromIndex < 0 ||
        fromIndex >= rows.length ||
        toIndex < 0 ||
        toIndex >= rows.length
      ) {
        resetReorderDragPreview(activeDragIndex, panY, committingTranslate);
        return;
      }
      const before = rows.map((mt) => mt.id);
      const next = [...before];
      const [movedId] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, movedId);
      const moved = rows[fromIndex];
      // Commit handoff: do NOT reset the drag shared values here, the new
      // rows have not rendered yet. A post-render effect consumes
      // pendingDragResetRef after the new order is on screen.
      pendingDragResetRef.current = true;
      applyOrder(next);
      Toast.show({
        type: 'info',
        text1: t('mealTypeSettings.moved', {
          defaultValue: 'Moved {{name}}',
          name:
            moved.user_id === null
              ? getMealTypeDisplayLabel(moved, t)
              : moved.name,
        }),
        visibilityTime: 5000,
        props: {
          action: {
            label: t('common.undo', { defaultValue: 'Undo' }),
            onPress: () => {
              Toast.hide();
              applyOrder(before);
            },
          },
        },
      });
    },
    [rows, applyOrder, activeDragIndex, panY, committingTranslate, t]
  );

  // Post-render commit handoff: after the new rows render, release the
  // floating transform. The row's array position has changed, so resetting
  // translate is a visual no-op. This prevents a one-frame snap-back between
  // drop and React re-render.
  useEffect(() => {
    if (!pendingDragResetRef.current) return;
    pendingDragResetRef.current = false;
    resetReorderDragPreview(activeDragIndex, panY, committingTranslate);
  }, [rows, committingTranslate, activeDragIndex, panY]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  }, [refetch]);

  const header = useScreenHeader({
    title: t('navigation.mealTypes', { defaultValue: 'Meal Types' }),
    left: { kind: 'back' },
    right: {
      kind: 'icon',
      sfSymbol: 'plus',
      ionicon: 'add-outline',
      role: 'primary',
      onPress: () => {
        setEditingType(null);
        setIsCreating(false);
        formSheetRef.current?.presentCreate();
      },
      accessibilityLabel: t('mealTypeSettings.add', {
        defaultValue: 'Add meal type',
      }),
      identifier: 'meal-types-add',
    },
  });

  /**
   * Create: ONE logical operation. The initial POST sends name + default_time
   * and no position, so the server puts the new meal last; it can then be
   * dragged anywhere (backend hardcodes is_visible = TRUE and show_in_quick_log
   * defaults true); the requested per-user settings (visibility, quick log)
   * are applied with follow-up updates and the cache is reconciled once.
   */
  const handleCreate = useCallback(
    async (values: {
      name: string;
      defaultTime: string;
      showInQuickLog: boolean;
    }) => {
      setIsCreating(true);
      try {
        const created = await createMealType({
          name: values.name,
          default_time: values.defaultTime || null,
        });
        const followUps: { id: string; data: Partial<Omit<MealType, 'id'>> }[] =
          [];
        // Visibility is owned by the main-list Switch (backend defaults TRUE);
        // only the Quick log choice needs a follow-up update.
        if (!values.showInQuickLog) {
          followUps.push({
            id: created.id,
            data: { show_in_quick_log: false },
          });
        }
        try {
          for (const up of followUps) {
            await updateMealType(up.id, up.data);
          }
        } catch (err) {
          // Partially configured: report accurately and reconcile with server.
          addLog(
            `Failed to apply meal type settings: ${(err as Error).message}`,
            'ERROR'
          );
          Toast.show({
            type: 'error',
            text1: t('mealTypeSettings.createdPartial', {
              defaultValue: 'Created, but some settings failed to save.',
            }),
          });
          formSheetRef.current?.dismiss();
          setEditingType(null);
          setIsCreating(false);
          invalidate();
          return;
        }
        Toast.show({
          type: 'success',
          text1: t('mealTypeSettings.created', {
            defaultValue: 'Meal type created',
          }),
        });
        formSheetRef.current?.dismiss();
        setEditingType(null);
        setIsCreating(false);
        invalidate();
      } catch (err) {
        addLog(
          `Failed to create meal type: ${(err as Error).message}`,
          'ERROR'
        );
        Toast.show({
          type: 'error',
          text1: t('mealTypeSettings.failedCreate', {
            defaultValue: 'Failed to create meal type',
          }),
        });
        setIsCreating(false);
      }
    },
    [invalidate, t]
  );

  /** Edit: name/default_time/quick log/visibility only — sort_order untouched. */
  const handleEditSave = useCallback(
    (values: {
      name: string;
      defaultTime: string;
      showInQuickLog: boolean;
    }) => {
      if (!editingType) return;
      mutateMealType(
        editingType.id,
        {
          name: editingType.user_id !== null ? values.name : editingType.name,
          default_time: values.defaultTime || null,
          // is_visible intentionally omitted: Visibility is owned by the
          // main-list Switch, so a plain edit never overwrites server state.
          show_in_quick_log: values.showInQuickLog,
        },
        {
          onSuccess: () => {
            formSheetRef.current?.dismiss();
            setEditingType(null);
            setIsCreating(false);
            // No explicit invalidate here — the generic updateMutation's
            // onSettled already reconciles the query once.
          },
        }
      );
    },
    [editingType, mutateMealType]
  );

  const handleDelete = useCallback(
    (mt: MealType) => {
      Alert.alert(
        t('mealTypeSettings.deleteTitle', { defaultValue: 'Delete Meal Type' }),
        t('mealTypeSettings.deleteMessage', {
          defaultValue: "Delete '{{name}}'?",
          name: mt.name,
        }),
        [
          {
            text: t('common.cancel', { defaultValue: 'Cancel' }),
            style: 'cancel',
          },
          {
            text: t('common.delete', { defaultValue: 'Delete' }),
            style: 'destructive',
            onPress: () => deleteMutation.mutate(mt.id),
          },
        ]
      );
    },
    [deleteMutation, t]
  );

  const openEdit = useCallback((mt: MealType) => {
    setEditingType(mt);
    setIsCreating(false);
    formSheetRef.current?.presentEdit(mt);
  }, []);

  const openTimePicker = useCallback(
    (mt: MealType) => {
      timePickerRef.current?.present(
        toHourMinute(mt.default_time) || null,
        (time) => {
          mutateMealType(mt.id, { default_time: time });
        }
      );
    },
    [mutateMealType]
  );

  /** Row-level Visibility switch (mockup placement: main list owns it). */
  const toggleVisibility = useCallback(
    (mt: MealType, value: boolean) => {
      mutateMealType(mt.id, { is_visible: value });
    },
    [mutateMealType]
  );

  return (
    <View className="flex-1 bg-background">
      {header}
      {isLoading ? (
        <View className="flex-1 items-center justify-center">
          <Text className="text-text-muted text-base">
            {t('mealTypeSettings.loading', {
              defaultValue: 'Loading meal types...',
            })}
          </Text>
        </View>
      ) : isError ? (
        <View className="flex-1 items-center justify-center p-8">
          <Text className="text-text-muted text-base text-center">
            {t('mealTypeSettings.loadFailed', {
              defaultValue: 'Failed to load meal types.',
            })}
          </Text>
          <TouchableOpacity onPress={() => void refetch()} className="mt-4">
            <Text className="text-accent-primary text-base font-medium">
              {t('common.retry', { defaultValue: 'Retry' })}
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{
            paddingBottom: insets.bottom + 80 + activeWorkoutBarPadding,
          }}
          contentInsetAdjustmentBehavior={
            usesNativeHeader ? 'automatic' : 'never'
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={accentColor}
            />
          }
        >
          {rows.length > 0 ? (
            <View className="bg-surface rounded-xl mx-4 overflow-hidden shadow-sm">
              {rows.map((mt, index) => (
                <MealTypeRow
                  key={mt.id}
                  mt={mt}
                  index={index}
                  totalRows={rows.length}
                  onEdit={openEdit}
                  onTime={openTimePicker}
                  onMove={moveMealType}
                  onToggleVisibility={toggleVisibility}
                  accentColor={accentColor}
                  textMuted={textMuted}
                  textSecondary={textSecondary}
                  activeDragIndex={activeDragIndex}
                  panY={panY}
                  committingTranslate={committingTranslate}
                  targetIndex={targetIndex}
                  strides={strides}
                  t={t}
                />
              ))}
            </View>
          ) : (
            <View className="items-center justify-center py-16 px-8">
              <Text className="text-text-muted text-lg text-center">
                {t('mealTypeSettings.empty', {
                  defaultValue: 'No meal types found',
                })}
              </Text>
            </View>
          )}
        </ScrollView>
      )}

      <MealTypeFormSheet
        ref={formSheetRef}
        isSystem={editingType != null && editingType.user_id === null}
        isSaving={isCreating || updateMutation.isPending}
        onCreate={handleCreate}
        onEditSave={handleEditSave}
        onDelete={
          editingType && editingType.user_id !== null
            ? () => handleDelete(editingType)
            : undefined
        }
        timePickerRef={timePickerRef}
      />
      <MealTypeTimePickerSheet ref={timePickerRef} />
    </View>
  );
};

/** Right-side Default time: plain settings-row text with a large invisible hit
 * target (full row height via py-3). No nested card/pill, no timer icon, no
 * chevron — the row stays one clean settings row (mockup). */
const MealTypeTimeCell: React.FC<{
  mealType: MealType;
  onPress: () => void;
  textSecondary: string;
  t: ReturnType<typeof useTranslation>['t'];
}> = ({ mealType, onPress, textSecondary, t }) => {
  const time = toHourMinute(mealType.default_time);
  return (
    <TouchableOpacity
      onPress={onPress}
      className="px-3 py-3"
      accessibilityRole="button"
      accessibilityLabel={t('mealTypeSettings.defaultTime', {
        defaultValue: 'Default time for {{name}}{{time}}',
        name: getMealTypeDisplayLabel(mealType, t),
        time: time
          ? `, ${time}`
          : `, ${t('mealTypeSettings.notSet', { defaultValue: 'Not set' })}`,
      })}
      testID={`time-cell-${mealType.id}`}
    >
      <Text
        className="text-sm text-text-secondary"
        style={{ minWidth: 44, textAlign: 'right' }}
      >
        {time || t('mealTypeSettings.notSet', { defaultValue: 'Not set' })}
      </Text>
    </TouchableOpacity>
  );
};

export default MealTypeSettingsScreen;
