import type { SetMealOrderBody, SetMealOrderResponse } from '@workspace/shared';
import { apiFetch } from './apiClient';

/**
 * Stores the order of one diary meal: logged and planned rows together. Only
 * positions change, never anyone's time.
 */
export async function setMealOrder(
  body: SetMealOrderBody
): Promise<SetMealOrderResponse> {
  return apiFetch<SetMealOrderResponse>({
    endpoint: '/api/food-entries/order',
    serviceName: 'Meal Order API',
    operation: 'set meal order',
    method: 'PUT',
    body,
  });
}
