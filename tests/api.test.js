import { describe, expect, it, vi } from 'vitest';
import { ApiError, createApiClient } from '../src/api.js';

function mockJsonResponse(status, body) {
  const textBody = body === null || body === undefined ? '' : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => textBody,
  };
}

describe('api client', () => {
  it('checks backend health via GET /api/health', async () => {
    const fetchMock = vi.fn().mockResolvedValue(mockJsonResponse(200, { status: 'UP' }));
    const api = createApiClient('http://localhost:8080/', fetchMock);

    const result = await api.checkHealth();

    expect(result).toEqual({ status: 'UP' });
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:8080/api/health', {
      method: 'GET',
    });
  });

  it('creates a group via POST /api/groups with CreateGroupRequest DTO', async () => {
    const createdGroup = {
      id: 1,
      name: 'Выходные на даче',
      currency: 'RUB',
      createdAt: '2026-12-02T15:00:00Z',
      participants: [
        { id: 1, name: 'Анна' },
        { id: 2, name: 'Иван' },
      ],
      expenses: [],
      settlements: [],
    };
    const fetchMock = vi.fn().mockResolvedValue(mockJsonResponse(201, createdGroup));
    const api = createApiClient('localhost:8080', fetchMock);

    const result = await api.createGroup({
      name: 'Выходные на даче',
      currency: 'RUB',
      participants: ['Анна', 'Иван'],
    });

    expect(result).toEqual(createdGroup);
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:8080/api/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Выходные на даче',
        currency: 'RUB',
        participants: ['Анна', 'Иван'],
      }),
    });
  });

  it('adds an expense via POST /api/groups/{id}/expenses', async () => {
    const createdExpense = {
      id: 10,
      title: 'Ужин в кафе',
      amount: 1500,
      payerId: 1,
      payerName: 'Анна',
      splitAmong: [
        { id: 1, name: 'Анна' },
        { id: 2, name: 'Иван' },
      ],
      createdAt: '2026-12-02T15:01:00Z',
    };
    const fetchMock = vi.fn().mockResolvedValue(mockJsonResponse(201, createdExpense));
    const api = createApiClient('http://localhost:8080', fetchMock);

    const result = await api.addExpense(1, {
      title: 'Ужин в кафе',
      amount: 1500,
      payerId: 1,
      participantIds: [1, 2],
    });

    expect(result).toEqual(createdExpense);
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:8080/api/groups/1/expenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Ужин в кафе',
        amount: 1500,
        payerId: 1,
        participantIds: [1, 2],
      }),
    });
  });

  it('fetches group balances via GET /api/groups/{id}/balances', async () => {
    const balanceDto = {
      groupId: 1,
      currency: 'RUB',
      totalSpent: 1500,
      balances: [
        { participantId: 1, participantName: 'Анна', paid: 1500, owed: 750, balance: 750 },
        { participantId: 2, participantName: 'Иван', paid: 0, owed: 750, balance: -750 },
      ],
      transfers: [
        {
          fromParticipantId: 2,
          fromParticipantName: 'Иван',
          toParticipantId: 1,
          toParticipantName: 'Анна',
          amount: 750,
        },
      ],
    };
    const fetchMock = vi.fn().mockResolvedValue(mockJsonResponse(200, balanceDto));
    const api = createApiClient('http://localhost:8080', fetchMock);

    const result = await api.getGroupBalances(1);

    expect(result).toEqual(balanceDto);
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:8080/api/groups/1/balances', {
      method: 'GET',
    });
  });

  it('records settlement via POST /api/groups/{id}/settlements', async () => {
    const settlementDto = {
      id: 5,
      fromParticipantId: 2,
      fromParticipantName: 'Иван',
      toParticipantId: 1,
      toParticipantName: 'Анна',
      amount: 500,
      createdAt: '2026-12-02T15:05:00Z',
    };
    const fetchMock = vi.fn().mockResolvedValue(mockJsonResponse(201, settlementDto));
    const api = createApiClient('http://localhost:8080', fetchMock);

    const result = await api.addSettlement(1, {
      fromParticipantId: 2,
      toParticipantId: 1,
      amount: 500,
    });

    expect(result).toEqual(settlementDto);
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:8080/api/groups/1/settlements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fromParticipantId: 2,
        toParticipantId: 1,
        amount: 500,
      }),
    });
  });

  it('handles 204 No Content on delete operations', async () => {
    const fetchMock = vi.fn().mockResolvedValue(mockJsonResponse(204, null));
    const api = createApiClient('http://localhost:8080', fetchMock);

    await expect(api.deleteExpense(1, 10)).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:8080/api/groups/1/expenses/10', {
      method: 'DELETE',
    });
  });

  it('parses 400 and 404 JSON {"error": "..."} responses into ApiError', async () => {
    const fetch400 = vi.fn().mockResolvedValue(
      mockJsonResponse(400, {
        error: 'Cannot settle debt with yourself',
        timestamp: '2026-12-02T15:10:00Z',
      }),
    );
    const api400 = createApiClient('http://localhost:8080', fetch400);

    await expect(
      api400.addSettlement(1, { fromParticipantId: 1, toParticipantId: 1, amount: 100 }),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 400,
      message: 'Cannot settle debt with yourself',
      timestamp: '2026-12-02T15:10:00Z',
    });

    const fetch404 = vi.fn().mockResolvedValue(
      mockJsonResponse(404, {
        error: 'Group not found: 999',
        timestamp: '2026-12-02T15:11:00Z',
      }),
    );
    const api404 = createApiClient('http://localhost:8080', fetch404);

    await expect(api404.getGroup(999)).rejects.toThrowError(ApiError);
    await expect(api404.getGroup(999)).rejects.toMatchObject({
      status: 404,
      message: 'Group not found: 999',
    });
  });

  it('wraps network errors when server is unreachable', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    const api = createApiClient('http://localhost:8080', fetchMock);

    await expect(api.checkHealth()).rejects.toMatchObject({
      name: 'ApiError',
      status: 0,
      isNetworkError: true,
    });
  });
});
