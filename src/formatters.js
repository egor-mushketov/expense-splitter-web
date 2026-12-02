export const SUPPORTED_CURRENCIES = ['RUB', 'USD', 'EUR'];

const HTML_ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/**
 * Escapes untrusted text before inserting into HTML markup.
 */
export function escapeHtml(value) {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value).replace(/[&<>"']/g, (char) => HTML_ESCAPE_MAP[char]);
}

function toFiniteNumber(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return 0;
  }
  return Math.abs(num) < 0.005 ? 0 : num;
}

/**
 * Formats a numeric amount using the specified currency code.
 */
export function formatMoney(amount, currency = 'RUB') {
  const num = toFiniteNumber(amount);
  const code = typeof currency === 'string' && currency.trim() ? currency.trim().toUpperCase() : 'RUB';

  try {
    return new Intl.NumberFormat('ru-RU', {
      style: 'currency',
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${num.toFixed(2)} ${code}`;
  }
}

/**
 * Returns the visual sign tone ('positive', 'negative', or 'zero') for a balance.
 */
export function getBalanceTone(amount) {
  const cents = Math.round(toFiniteNumber(amount) * 100);
  if (cents > 0) {
    return 'positive';
  }
  if (cents < 0) {
    return 'negative';
  }
  return 'zero';
}

/**
 * Formats a participant balance with explicit '+' or '-' sign.
 */
export function formatSignedBalance(amount, currency = 'RUB') {
  const num = toFiniteNumber(amount);
  const tone = getBalanceTone(num);
  if (tone === 'positive') {
    return `+${formatMoney(num, currency)}`;
  }
  if (tone === 'negative') {
    return `-${formatMoney(Math.abs(num), currency)}`;
  }
  return formatMoney(0, currency);
}

/**
 * Formats an ISO date-time string in Russian locale.
 */
export function formatDateTime(isoString) {
  if (!isoString) {
    return '—';
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/**
 * Parses comma- or newline-separated participant names and deduplicates them case-insensitively.
 */
export function parseParticipantsInput(rawText) {
  if (typeof rawText !== 'string') {
    return [];
  }

  const seen = new Set();
  const result = [];

  for (const part of rawText.split(/[,;\r\n]+/)) {
    const cleaned = part.trim().replace(/\s+/g, ' ');
    if (!cleaned) {
      continue;
    }
    const key = cleaned.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(cleaned);
  }

  return result;
}

/**
 * Parses a positive decimal amount (>= 0.01). Returns null when invalid.
 */
export function parsePositiveAmount(rawAmount) {
  if (typeof rawAmount === 'number') {
    if (!Number.isFinite(rawAmount) || rawAmount < 0.01) {
      return null;
    }
    return Math.round(rawAmount * 100) / 100;
  }

  if (typeof rawAmount !== 'string') {
    return null;
  }

  const normalized = rawAmount.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(normalized)) {
    return null;
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0.01) {
    return null;
  }

  return Math.round(parsed * 100) / 100;
}

function toPositiveId(rawId) {
  const num = Number(rawId);
  if (!Number.isInteger(num) || num <= 0) {
    return null;
  }
  return num;
}

/**
 * Validates fields for creating a new group (`CreateGroupRequest`).
 */
export function validateGroupInput({ name, currency = 'RUB', participantsText }) {
  const trimmedName = typeof name === 'string' ? name.trim() : '';
  if (!trimmedName) {
    return { valid: false, error: 'Введите название группы' };
  }
  if (trimmedName.length > 120) {
    return { valid: false, error: 'Название группы не должно превышать 120 символов' };
  }

  const normalizedCurrency =
    typeof currency === 'string' && currency.trim() ? currency.trim().toUpperCase() : 'RUB';
  if (normalizedCurrency.length > 10) {
    return { valid: false, error: 'Код валюты не должен превышать 10 символов' };
  }

  const participants = parseParticipantsInput(participantsText);
  if (participants.length === 0) {
    return { valid: false, error: 'Укажите хотя бы одного участника группы' };
  }

  const tooLong = participants.find((item) => item.length > 100);
  if (tooLong) {
    return { valid: false, error: `Имя участника «${tooLong}» превышает 100 символов` };
  }

  return {
    valid: true,
    data: {
      name: trimmedName,
      currency: normalizedCurrency,
      participants,
    },
  };
}

/**
 * Validates a single participant name (`AddParticipantRequest`).
 */
export function validateParticipantName(rawName, existingParticipants = []) {
  const cleaned = typeof rawName === 'string' ? rawName.trim().replace(/\s+/g, ' ') : '';
  if (!cleaned) {
    return { valid: false, error: 'Введите имя участника' };
  }
  if (cleaned.length > 100) {
    return { valid: false, error: 'Имя участника не должно превышать 100 символов' };
  }

  const lower = cleaned.toLowerCase();
  const isDuplicate = existingParticipants.some((participant) => {
    const existingName = typeof participant === 'string' ? participant : participant?.name;
    return typeof existingName === 'string' && existingName.trim().toLowerCase() === lower;
  });

  if (isDuplicate) {
    return { valid: false, error: `Участник «${cleaned}» уже есть в группе` };
  }

  return { valid: true, data: cleaned };
}

/**
 * Validates expense creation input (`CreateExpenseRequest`).
 */
export function validateExpenseInput({ title, amount, payerId, participantIds }) {
  const trimmedTitle = typeof title === 'string' ? title.trim() : '';
  if (!trimmedTitle) {
    return { valid: false, error: 'Введите название траты' };
  }
  if (trimmedTitle.length > 200) {
    return { valid: false, error: 'Название траты не должно превышать 200 символов' };
  }

  const parsedAmount = parsePositiveAmount(amount);
  if (parsedAmount === null) {
    return { valid: false, error: 'Сумма траты должна быть больше 0 (минимум 0.01)' };
  }

  const normalizedPayerId = toPositiveId(payerId);
  if (!normalizedPayerId) {
    return { valid: false, error: 'Выберите участника, который оплатил трату' };
  }

  const normalizedIds = Array.isArray(participantIds)
    ? [...new Set(participantIds.map(toPositiveId).filter(Boolean))]
    : [];

  if (normalizedIds.length === 0) {
    return { valid: false, error: 'Выберите хотя бы одного участника, между которыми делится трата' };
  }

  return {
    valid: true,
    data: {
      title: trimmedTitle,
      amount: parsedAmount,
      payerId: normalizedPayerId,
      participantIds: normalizedIds,
    },
  };
}

/**
 * Validates debt settlement input (`CreateSettlementRequest`).
 */
export function validateSettlementInput({ fromParticipantId, toParticipantId, amount }) {
  const fromId = toPositiveId(fromParticipantId);
  if (!fromId) {
    return { valid: false, error: 'Выберите участника, который переводит средства' };
  }

  const toId = toPositiveId(toParticipantId);
  if (!toId) {
    return { valid: false, error: 'Выберите получателя перевода' };
  }

  if (fromId === toId) {
    return { valid: false, error: 'Нельзя оформить погашение долга самому себе' };
  }

  const parsedAmount = parsePositiveAmount(amount);
  if (parsedAmount === null) {
    return { valid: false, error: 'Сумма погашения должна быть больше 0 (минимум 0.01)' };
  }

  return {
    valid: true,
    data: {
      fromParticipantId: fromId,
      toParticipantId: toId,
      amount: parsedAmount,
    },
  };
}
