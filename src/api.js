import { normalizeServerUrl } from './storage.js';

export class ApiError extends Error {
  constructor(message, { status = 0, timestamp = null, isNetworkError = false } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.timestamp = timestamp;
    this.isNetworkError = isNetworkError;
  }
}

function encodeId(id, label = 'идентификатор') {
  if (id === null || id === undefined || id === '') {
    throw new Error(`Не указан ${label}`);
  }
  return encodeURIComponent(String(id));
}

async function parseResponseBody(response) {
  if (response.status === 204) {
    return { data: null, rawText: '' };
  }

  if (typeof response.text === 'function') {
    const rawText = await response.text();
    if (!rawText || !rawText.trim()) {
      return { data: null, rawText: '' };
    }
    try {
      return { data: JSON.parse(rawText), rawText };
    } catch {
      return { data: null, rawText, invalidJson: true };
    }
  }

  if (typeof response.json === 'function') {
    try {
      const data = await response.json();
      return { data, rawText: '' };
    } catch {
      return { data: null, rawText: '', invalidJson: true };
    }
  }

  return { data: null, rawText: '' };
}

/**
 * Creates a fetch-based REST client for the Expense Splitter backend API.
 */
export function createApiClient(serverUrl, fetchImpl) {
  const baseUrl = normalizeServerUrl(serverUrl);

  async function request(path, options = {}) {
    const fetchFn = fetchImpl ?? globalThis.fetch;
    if (typeof fetchFn !== 'function') {
      throw new ApiError('Fetch API недоступен в текущем окружении', {
        status: 0,
        isNetworkError: true,
      });
    }

    const url = `${baseUrl}${path}`;
    const fetchOptions = {
      method: options.method ?? 'GET',
    };

    if (options.body !== undefined) {
      fetchOptions.body = options.body;
      fetchOptions.headers = {
        'Content-Type': 'application/json',
        ...options.headers,
      };
    } else if (options.headers) {
      fetchOptions.headers = options.headers;
    }

    let response;
    try {
      response = await fetchFn(url, fetchOptions);
    } catch {
      throw new ApiError(
        `Не удалось подключиться к серверу (${baseUrl}). Проверьте, что сервер запущен и доступен.`,
        { status: 0, isNetworkError: true },
      );
    }

    const { data, rawText, invalidJson } = await parseResponseBody(response);

    if (!response.ok) {
      const apiMessage =
        (data && typeof data.error === 'string' && data.error.trim()) ||
        (data && typeof data.message === 'string' && data.message.trim()) ||
        (rawText && rawText.trim()) ||
        `Ошибка сервера (HTTP ${response.status})`;

      throw new ApiError(apiMessage, {
        status: response.status,
        timestamp: data && typeof data.timestamp === 'string' ? data.timestamp : null,
      });
    }

    if (invalidJson) {
      throw new ApiError('Сервер вернул некорректный JSON-ответ', {
        status: response.status,
      });
    }

    return data;
  }

  return {
    baseUrl,

    checkHealth() {
      return request('/api/health');
    },

    listGroups() {
      return request('/api/groups');
    },

    createGroup({ name, currency = 'RUB', participants }) {
      return request('/api/groups', {
        method: 'POST',
        body: JSON.stringify({ name, currency, participants }),
      });
    },

    getGroup(groupId) {
      return request(`/api/groups/${encodeId(groupId, 'ID группы')}`);
    },

    deleteGroup(groupId) {
      return request(`/api/groups/${encodeId(groupId, 'ID группы')}`, {
        method: 'DELETE',
      });
    },

    addParticipant(groupId, name) {
      return request(`/api/groups/${encodeId(groupId, 'ID группы')}/participants`, {
        method: 'POST',
        body: JSON.stringify({ name }),
      });
    },

    addExpense(groupId, { title, amount, payerId, participantIds }) {
      return request(`/api/groups/${encodeId(groupId, 'ID группы')}/expenses`, {
        method: 'POST',
        body: JSON.stringify({ title, amount, payerId, participantIds }),
      });
    },

    deleteExpense(groupId, expenseId) {
      return request(
        `/api/groups/${encodeId(groupId, 'ID группы')}/expenses/${encodeId(expenseId, 'ID траты')}`,
        {
          method: 'DELETE',
        },
      );
    },

    addSettlement(groupId, { fromParticipantId, toParticipantId, amount }) {
      return request(`/api/groups/${encodeId(groupId, 'ID группы')}/settlements`, {
        method: 'POST',
        body: JSON.stringify({ fromParticipantId, toParticipantId, amount }),
      });
    },

    getGroupBalances(groupId) {
      return request(`/api/groups/${encodeId(groupId, 'ID группы')}/balances`);
    },
  };
}
