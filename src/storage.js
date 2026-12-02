export const SERVER_URL_STORAGE_KEY = 'expense_splitter_server_url';
export const DEFAULT_SERVER_URL = 'http://localhost:8080';

function getDefaultStorage() {
  try {
    return typeof globalThis !== 'undefined' && globalThis.localStorage
      ? globalThis.localStorage
      : null;
  } catch {
    return null;
  }
}

/**
 * Normalizes and validates a backend server base URL.
 * Adds `http://` when no scheme is provided and removes trailing slashes.
 */
export function normalizeServerUrl(rawUrl) {
  if (typeof rawUrl !== 'string') {
    throw new Error('Укажите корректный адрес сервера (например, http://localhost:8080)');
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('Адрес сервера не может быть пустым');
  }

  if (/\s/.test(trimmed)) {
    throw new Error('Адрес сервера не должен содержать пробелы');
  }

  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed);
  if (!hasExplicitScheme && /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed)) {
    const afterColon = trimmed.slice(trimmed.indexOf(':') + 1);
    if (!/^\d{1,5}(\/.*)?$/.test(afterColon)) {
      throw new Error('Некорректный адрес сервера. Используйте протокол http:// или https://');
    }
  }

  const candidate = hasExplicitScheme ? trimmed : `http://${trimmed}`;

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('Некорректный формат URL сервера (пример: http://localhost:8080)');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Поддерживаются только протоколы http:// и https://');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Адрес сервера не должен содержать логин и пароль');
  }

  if (!parsed.hostname || parsed.hostname === '.' || parsed.hostname === '..') {
    throw new Error('Укажите корректное имя хоста сервера');
  }

  if (parsed.search || parsed.hash) {
    throw new Error('Базовый адрес сервера не должен содержать параметры запроса или фрагмент #');
  }

  const normalizedPath = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.protocol}//${parsed.host}${normalizedPath}`;
}

/**
 * Checks whether a raw server URL string is valid after normalization.
 */
export function isValidServerUrl(rawUrl) {
  try {
    normalizeServerUrl(rawUrl);
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads and normalizes the saved server URL from localStorage.
 * Returns an empty string if missing or invalid.
 */
export function getSavedServerUrl(storage = getDefaultStorage()) {
  if (!storage || typeof storage.getItem !== 'function') {
    return '';
  }

  try {
    const rawValue = storage.getItem(SERVER_URL_STORAGE_KEY);
    if (!rawValue) {
      return '';
    }
    return normalizeServerUrl(rawValue);
  } catch {
    return '';
  }
}

/**
 * Normalizes and persists the server URL in localStorage.
 */
export function saveServerUrl(rawUrl, storage = getDefaultStorage()) {
  const normalized = normalizeServerUrl(rawUrl);
  if (storage && typeof storage.setItem === 'function') {
    storage.setItem(SERVER_URL_STORAGE_KEY, normalized);
  }
  return normalized;
}

/**
 * Removes the saved server URL from localStorage.
 */
export function clearSavedServerUrl(storage = getDefaultStorage()) {
  if (storage && typeof storage.removeItem === 'function') {
    storage.removeItem(SERVER_URL_STORAGE_KEY);
  }
}
