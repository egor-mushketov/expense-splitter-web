import { describe, expect, it } from 'vitest';
import {
  escapeHtml,
  formatDateTime,
  formatMoney,
  formatSignedBalance,
  getBalanceTone,
  parseParticipantsInput,
  parsePositiveAmount,
  validateExpenseInput,
  validateGroupInput,
  validateParticipantName,
  validateSettlementInput,
} from '../src/formatters.js';

function normalizeSpaces(str) {
  return str.replace(/[\u00A0\u202F]/g, ' ');
}

describe('formatters: display helpers', () => {
  it('escapes HTML special characters to prevent XSS', () => {
    expect(escapeHtml('<script>alert("xss")</script> & \'test\'')).toBe(
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;test&#39;',
    );
    expect(escapeHtml(null)).toBe('');
  });

  it('formats money amounts with currencies', () => {
    const rub = normalizeSpaces(formatMoney(1500, 'RUB'));
    expect(rub).toContain('1 500,00');
    expect(rub).toMatch(/₽|RUB/);

    const usd = normalizeSpaces(formatMoney(25.5, 'USD'));
    expect(usd).toContain('25,50');
    expect(usd).toMatch(/\$|USD/);

    expect(formatMoney(10, 'CUSTOM')).toBe('10.00 CUSTOM');
  });

  it('formats signed balances and detects tone', () => {
    expect(getBalanceTone(500)).toBe('positive');
    expect(getBalanceTone(-150)).toBe('negative');
    expect(getBalanceTone(0)).toBe('zero');
    expect(getBalanceTone(-0.001)).toBe('zero');

    expect(normalizeSpaces(formatSignedBalance(500, 'RUB'))).toMatch(/^\+500,00/);
    expect(normalizeSpaces(formatSignedBalance(-150, 'RUB'))).toMatch(/^-150,00/);
    expect(normalizeSpaces(formatSignedBalance(0, 'RUB'))).toMatch(/^0,00/);
  });

  it('formats valid ISO date-time strings and handles invalid dates', () => {
    expect(formatDateTime('2026-12-02T15:00:00Z')).not.toBe('—');
    expect(formatDateTime('')).toBe('—');
    expect(formatDateTime('not-a-date')).toBe('—');
  });
});

describe('formatters: participants parsing and validation', () => {
  it('parses comma- and newline-separated participant names and deduplicates case-insensitively', () => {
    const parsed = parseParticipantsInput(' Анна, Иван \n Дмитрий ; анна ,  Иван  \n\n Елена ');
    expect(parsed).toEqual(['Анна', 'Иван', 'Дмитрий', 'Елена']);
  });

  it('validates group input', () => {
    expect(
      validateGroupInput({
        name: '  Поездка в горы  ',
        currency: 'eur',
        participantsText: 'Анна, Иван, анна',
      }),
    ).toEqual({
      valid: true,
      data: {
        name: 'Поездка в горы',
        currency: 'EUR',
        participants: ['Анна', 'Иван'],
      },
    });

    expect(
      validateGroupInput({ name: '', currency: 'RUB', participantsText: 'Анна' }).valid,
    ).toBe(false);
    expect(
      validateGroupInput({ name: 'Группа', currency: 'RUB', participantsText: ' , \n ' }).valid,
    ).toBe(false);
  });

  it('rejects duplicate or empty participant names', () => {
    expect(validateParticipantName('  Елена  ', [{ id: 1, name: 'Анна' }])).toEqual({
      valid: true,
      data: 'Елена',
    });
    expect(validateParticipantName('анна', [{ id: 1, name: 'Анна' }]).valid).toBe(false);
    expect(validateParticipantName('   ', []).valid).toBe(false);
  });
});

describe('formatters: expense and settlement validation', () => {
  it('parses positive decimal amounts and rejects zero or negative values', () => {
    expect(parsePositiveAmount('1500,50')).toBe(1500.5);
    expect(parsePositiveAmount(99.99)).toBe(99.99);
    expect(parsePositiveAmount(0)).toBeNull();
    expect(parsePositiveAmount(-50)).toBeNull();
    expect(parsePositiveAmount('0.001')).toBeNull();
    expect(parsePositiveAmount('abc')).toBeNull();
  });

  it('validates expense payload', () => {
    expect(
      validateExpenseInput({
        title: ' Ужин в кафе ',
        amount: '1500,50',
        payerId: '1',
        participantIds: [1, 2, 2, 3],
      }),
    ).toEqual({
      valid: true,
      data: {
        title: 'Ужин в кафе',
        amount: 1500.5,
        payerId: 1,
        participantIds: [1, 2, 3],
      },
    });

    expect(
      validateExpenseInput({ title: '', amount: 100, payerId: 1, participantIds: [1] }).valid,
    ).toBe(false);
    expect(
      validateExpenseInput({ title: 'Такси', amount: 0, payerId: 1, participantIds: [1] }).valid,
    ).toBe(false);
    expect(
      validateExpenseInput({ title: 'Такси', amount: -10, payerId: 1, participantIds: [1] }).valid,
    ).toBe(false);
    expect(
      validateExpenseInput({ title: 'Такси', amount: 500, payerId: 1, participantIds: [] }).valid,
    ).toBe(false);
  });

  it('validates settlement payload and blocks self-transfer', () => {
    expect(
      validateSettlementInput({
        fromParticipantId: 2,
        toParticipantId: 1,
        amount: '500',
      }),
    ).toEqual({
      valid: true,
      data: {
        fromParticipantId: 2,
        toParticipantId: 1,
        amount: 500,
      },
    });

    expect(
      validateSettlementInput({
        fromParticipantId: 1,
        toParticipantId: 1,
        amount: 500,
      }),
    ).toEqual({
      valid: false,
      error: 'Нельзя оформить погашение долга самому себе',
    });

    expect(
      validateSettlementInput({
        fromParticipantId: 2,
        toParticipantId: 1,
        amount: 0,
      }).valid,
    ).toBe(false);
  });
});
