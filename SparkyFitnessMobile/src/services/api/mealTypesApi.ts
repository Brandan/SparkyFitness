import { apiFetch } from './apiClient';
import { putCacheRows } from '../../offline/cacheStore';
import {
  CACHE_COLLECTIONS,
  SINGLE_DOCUMENT_KEY,
} from '../../offline/collections';
import { readSavedSingle } from '../../offline/foodLibrary';
import { withOfflineFallback } from '../../offline/withOfflineFallback';
import { MealType } from '../../types/mealTypes';
import type { ServerConfig } from '../storage';
import type { FamilyMealTypesResponse } from '@workspace/shared';

/**
 * Fetches all meal types for the current user.
 */
export const fetchMealTypes = async (): Promise<MealType[]> => {
  return withOfflineFallback<MealType[]>({
    fetch: () =>
      apiFetch<MealType[]>({
        endpoint: '/api/meal-types',
        serviceName: 'Meal Types API',
        operation: 'fetch meal types',
      }),
    store: (db, serverConfigId, mealTypes) =>
      putCacheRows(db, serverConfigId, CACHE_COLLECTIONS.mealTypes, [
        { key: SINGLE_DOCUMENT_KEY, payload: mealTypes },
      ]),
    read: (db, serverConfigId) =>
      readSavedSingle<MealType[]>(
        db,
        serverConfigId,
        CACHE_COLLECTIONS.mealTypes
      ),
  });
};

export const fetchFamilyMealTypes = async (
  familyUserId: string
): Promise<MealType[]> => {
  const mealTypes = await apiFetch<FamilyMealTypesResponse>({
    endpoint: `/api/meal-types/family/${encodeURIComponent(familyUserId)}`,
    serviceName: 'Meal Types API',
    operation: 'fetch family meal types',
  });
  return mealTypes.map((mealType) => ({
    ...mealType,
    sort_order: mealType.sort_order ?? 0,
    created_at: mealType.created_at ?? '',
  }));
};

/**
 * Updates a meal type by ID.
 */
export const updateMealType = async (
  id: string,
  data: Partial<Omit<MealType, 'id'>>
): Promise<MealType> => {
  return apiFetch<MealType>({
    endpoint: `/api/meal-types/${id}`,
    method: 'PUT',
    body: data,
    serviceName: 'Meal Types API',
    operation: 'update meal type',
  });
};

/**
 * Saves the person's own order of their meal types, the default ones
 * included (ids top to bottom; any left out keep their place after them).
 * Answers every meal type with its new position as `sort_order`.
 */
export const setMealTypeOrder = async (
  ids: string[],
  serverConfig: ServerConfig
): Promise<MealType[]> => {
  return apiFetch<MealType[]>({
    endpoint: '/api/meal-types/order',
    method: 'PUT',
    body: { ids },
    serverConfig,
    serviceName: 'Meal Types API',
    operation: 'set meal type order',
  });
};

/**
 * Creates a new custom meal type. Without a sort_order the server puts it
 * after every meal the person has.
 */
export const createMealType = async (
  data: Pick<MealType, 'name'> & Partial<Omit<MealType, 'id' | 'name'>>
): Promise<MealType> => {
  return apiFetch<MealType>({
    endpoint: '/api/meal-types',
    method: 'POST',
    body: data,
    serviceName: 'Meal Types API',
    operation: 'create meal type',
  });
};

/**
 * Deletes a custom meal type by ID.
 */
export const deleteMealType = async (id: string): Promise<void> => {
  return apiFetch<void>({
    endpoint: `/api/meal-types/${id}`,
    method: 'DELETE',
    serviceName: 'Meal Types API',
    operation: 'delete meal type',
  });
};
