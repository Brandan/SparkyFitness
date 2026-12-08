import { vi, afterEach, beforeEach, describe, expect, it } from 'vitest';
import express from 'express';
// @ts-expect-error TS7016 supertest typing
import request from 'supertest';
import mealTypeRepository, {
  MEAL_TYPE_ORDER_UNKNOWN_MESSAGE,
} from '../models/mealType.js';
import { getClient } from '../db/poolManager.js';

vi.mock('../db/poolManager', () => ({
  getClient: vi.fn(),
}));
vi.mock('../middleware/authMiddleware.js', () => ({
  authenticate: (
    req: express.Request,
    _res: express.Response,
    next: express.NextFunction
  ) => {
    req.userId = USER;
    next();
  },
}));
vi.mock('../middleware/checkPermissionMiddleware.js', () => ({
  default:
    () =>
    (
      _req: express.Request,
      _res: express.Response,
      next: express.NextFunction
    ) =>
      next(),
}));

const USER = '00000000-0000-4000-8000-000000000001';
const BREAKFAST = '10000000-0000-4000-8000-000000000001';
const LUNCH = '10000000-0000-4000-8000-000000000002';
const SNACKS = '10000000-0000-4000-8000-000000000003';
const DINNER = '10000000-0000-4000-8000-000000000004';
const OWN = '20000000-0000-4000-8000-000000000001';

interface QueryCall {
  sql: string;
  params: unknown[];
}

function mockClient(handler: (sql: string, params: unknown[]) => unknown) {
  const calls: QueryCall[] = [];
  const client = {
    query: vi.fn((sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      return Promise.resolve(handler(sql, params) ?? { rows: [] });
    }),
    release: vi.fn(),
  };
  vi.mocked(getClient).mockResolvedValue(
    client as unknown as Awaited<ReturnType<typeof getClient>>
  );
  return calls;
}

const currentOrder = [BREAKFAST, LUNCH, SNACKS, DINNER, OWN];

function orderHandler(sql: string) {
  if (sql.includes('SELECT mt.id') && sql.includes('ORDER BY')) {
    return { rows: currentOrder.map((id) => ({ id })) };
  }
  return { rows: [] };
}

describe('setMealTypeOrder', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('writes a personal position for every meal, defaults included', async () => {
    const calls = mockClient(orderHandler);

    await mealTypeRepository.setMealTypeOrder(
      [BREAKFAST, LUNCH, DINNER, SNACKS, OWN],
      USER
    );

    const write = calls.find((c) =>
      c.sql.includes('INSERT INTO user_meal_visibilities')
    );
    expect(write).toBeDefined();
    expect(write!.params[0]).toBe(USER);
    expect(write!.params[1]).toEqual([BREAKFAST, LUNCH, DINNER, SNACKS, OWN]);
    expect(write!.params[2]).toEqual([10, 20, 30, 40, 50]);
    // The shared default rows are never touched.
    expect(calls.some((c) => c.sql.includes('UPDATE meal_types'))).toBe(false);
    expect(calls.some((c) => c.sql === 'COMMIT')).toBe(true);
  });

  it('keeps meals left out of the list after the ones sent, in their order', async () => {
    const calls = mockClient(orderHandler);

    await mealTypeRepository.setMealTypeOrder([DINNER, BREAKFAST], USER);

    const write = calls.find((c) =>
      c.sql.includes('INSERT INTO user_meal_visibilities')
    );
    expect(write!.params[1]).toEqual([DINNER, BREAKFAST, LUNCH, SNACKS, OWN]);
  });

  it('refuses an id that is not one of the person’s meals and writes nothing', async () => {
    const calls = mockClient(orderHandler);

    await expect(
      mealTypeRepository.setMealTypeOrder(
        [BREAKFAST, '30000000-0000-4000-8000-000000000009'],
        USER
      )
    ).rejects.toThrow(MEAL_TYPE_ORDER_UNKNOWN_MESSAGE);

    expect(
      calls.some((c) => c.sql.includes('INSERT INTO user_meal_visibilities'))
    ).toBe(false);
    expect(calls.some((c) => c.sql === 'ROLLBACK')).toBe(true);
  });
});

describe('updateMealType on a default meal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('stores a sort_order as the person’s own position instead of refusing', async () => {
    const calls = mockClient((sql) => {
      if (sql.startsWith('SELECT user_id, name FROM meal_types')) {
        return { rows: [{ user_id: null, name: 'snacks' }] };
      }
      return { rows: [{ id: SNACKS }] };
    });

    await mealTypeRepository.updateMealType(SNACKS, { sort_order: 45 }, USER);

    const upsert = calls.find((c) =>
      c.sql.includes('INSERT INTO user_meal_visibilities')
    );
    expect(upsert).toBeDefined();
    expect(upsert!.params[6]).toBe(true);
    expect(upsert!.params[7]).toBe(45);
    expect(calls.some((c) => c.sql.includes('UPDATE meal_types'))).toBe(false);
  });

  it('accepts its own name sent back with other settings', async () => {
    mockClient((sql) => {
      if (sql.startsWith('SELECT user_id, name FROM meal_types')) {
        return { rows: [{ user_id: null, name: 'snacks' }] };
      }
      return { rows: [{ id: SNACKS }] };
    });

    await expect(
      mealTypeRepository.updateMealType(
        SNACKS,
        { name: 'snacks', default_time: '15:00' },
        USER
      )
    ).resolves.toBeDefined();
  });

  it('still refuses a rename', async () => {
    mockClient((sql) => {
      if (sql.startsWith('SELECT user_id, name FROM meal_types')) {
        return { rows: [{ user_id: null, name: 'snacks' }] };
      }
      return { rows: [] };
    });

    await expect(
      mealTypeRepository.updateMealType(SNACKS, { name: 'Treats' }, USER)
    ).rejects.toThrow('system default');
  });
});

describe('createMealType without a position', () => {
  it('puts the new meal after every meal the person has', async () => {
    const calls = mockClient((sql) => {
      if (sql.includes('MAX(')) return { rows: [{ last: 50 }] };
      return { rows: [{ id: OWN }] };
    });

    await mealTypeRepository.createMealType({ name: 'Late snack' }, USER);

    const insert = calls.find((c) => c.sql.includes('INSERT INTO meal_types'));
    expect(insert!.params[2]).toBe(60);
  });
});

describe('PUT /meal-types/order', () => {
  async function app() {
    const { default: router } = await import('../routes/mealTypeRoutes.js');
    const server = express();
    server.use(express.json());
    server.use('/meal-types', router);
    return server;
  }

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('saves the order and answers every meal type', async () => {
    mockClient((sql) => {
      if (sql.includes('SELECT mt.id') && sql.includes('ORDER BY')) {
        return { rows: currentOrder.map((id) => ({ id })) };
      }
      if (sql.includes('AS show_in_quick_log')) {
        return { rows: [{ id: BREAKFAST }, { id: DINNER }] };
      }
      return { rows: [] };
    });

    const res = await request(await app())
      .put('/meal-types/order')
      .send({ ids: [BREAKFAST, DINNER] });

    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ id: BREAKFAST }, { id: DINNER }]);
  });

  it('answers 400 for a repeated id without touching the database', async () => {
    const res = await request(await app())
      .put('/meal-types/order')
      .send({ ids: [BREAKFAST, BREAKFAST] });

    expect(res.status).toBe(400);
    expect(getClient).not.toHaveBeenCalled();
  });

  it('answers 400 for an id the person does not have', async () => {
    mockClient(orderHandler);

    const res = await request(await app())
      .put('/meal-types/order')
      .send({ ids: ['30000000-0000-4000-8000-000000000009'] });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe(MEAL_TYPE_ORDER_UNKNOWN_MESSAGE);
  });
});
