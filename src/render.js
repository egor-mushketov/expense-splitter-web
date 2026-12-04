import {
  MAX_AMOUNT,
  MAX_EXPENSE_TITLE_LENGTH,
  MAX_GROUP_NAME_LENGTH,
  MAX_PARTICIPANT_NAME_LENGTH,
  MIN_AMOUNT,
  SUPPORTED_CURRENCIES,
  escapeHtml,
  formatDateTime,
  formatMoney,
  formatSignedBalance,
  getBalanceTone,
} from './formatters.js';
import { DEFAULT_SERVER_URL } from './storage.js';

function pluralizeParticipants(count) {
  const mod100 = count % 100;
  const mod10 = count % 10;
  if (mod100 >= 11 && mod100 <= 14) {
    return 'участников';
  }
  if (mod10 === 1) {
    return 'участник';
  }
  if (mod10 >= 2 && mod10 <= 4) {
    return 'участника';
  }
  return 'участников';
}

function getStatusMeta(connectionStatus) {
  switch (connectionStatus) {
    case 'connected':
      return { className: 'is-connected', label: 'Сервер доступен (UP)' };
    case 'checking':
      return { className: 'is-checking', label: 'Проверка подключения...' };
    case 'error':
      return { className: 'is-error', label: 'Сервер недоступен' };
    default:
      return { className: 'is-idle', label: 'Адрес не задан' };
  }
}

function renderServerBar(state) {
  const statusMeta = getStatusMeta(state.connectionStatus);
  const isChecking = state.connectionStatus === 'checking';
  const needsSetup = !state.savedServerUrl;

  return `
    <header class="topbar">
      <div class="topbar-inner">
        <div class="brand">
          <div class="brand-mark" aria-hidden="true">₽</div>
          <div>
            <h1 class="brand-title">Распределение общих расходов</h1>
            <p class="brand-subtitle">Веб-клиент для Expense Splitter REST API</p>
          </div>
        </div>

        <form id="server-form" class="server-form" novalidate>
          <div class="server-input-group">
            <label class="sr-only" for="server-url-input">Адрес сервера</label>
            <input
              id="server-url-input"
              name="serverUrl"
              type="url"
              inputmode="url"
              autocomplete="url"
              placeholder="${DEFAULT_SERVER_URL}"
              value="${escapeHtml(state.serverUrlInput)}"
              ${isChecking ? 'disabled' : ''}
            />
            <button type="submit" class="btn btn-primary" ${isChecking ? 'disabled' : ''}>
              ${isChecking ? 'Подключение...' : 'Подключиться'}
            </button>
          </div>

          <div class="server-meta-row">
            <span class="status-pill ${statusMeta.className}" aria-live="polite">
              <span class="status-dot" aria-hidden="true"></span>
              <span>${escapeHtml(statusMeta.label)}</span>
            </span>

            ${
              needsSetup
                ? `<span class="server-hint">
                    Первый запуск: введите адрес сервера (например, <code>${DEFAULT_SERVER_URL}</code>)
                    <button type="button" class="link-btn" data-action="fill-default-url">
                      Подставить ${DEFAULT_SERVER_URL}
                    </button>
                  </span>`
                : `<span class="server-hint">Активный сервер: <code>${escapeHtml(state.savedServerUrl)}</code></span>`
            }
          </div>
        </form>
      </div>
    </header>
  `;
}

export function renderNoticeHtml(state) {
  if (!state.notice) {
    return '';
  }

  const { type, text } = state.notice;
  const role = type === 'error' ? 'alert' : 'status';
  const toneClass =
    type === 'error' ? 'is-error' : type === 'success' ? 'is-success' : 'is-info';

  return `
    <div class="notice-banner ${toneClass}" role="${role}">
      <span class="notice-text">${escapeHtml(text)}</span>
      <button
        type="button"
        class="notice-close"
        aria-label="Закрыть уведомление"
        data-action="dismiss-notice"
      >
        ×
      </button>
    </div>
  `;
}

function renderGroupsSidebar(state) {
  const isConnected = state.connectionStatus === 'connected';
  const currencyOptions = SUPPORTED_CURRENCIES.map(
    (code) =>
      `<option value="${code}" ${state.groupForm.currency === code ? 'selected' : ''}>${code}</option>`,
  ).join('');

  let groupsBody = '';
  if (!isConnected) {
    groupsBody = `
      <p class="empty-muted">
        Подключитесь к серверу в верхней панели, чтобы загрузить список групп.
      </p>
    `;
  } else if (state.loadingGroups && state.groups.length === 0) {
    groupsBody = '<p class="empty-muted">Загрузка списка групп...</p>';
  } else if (state.groups.length === 0) {
    groupsBody = '<p class="empty-muted">Групп пока нет. Создайте первую группу ниже.</p>';
  } else {
    groupsBody = `
      <ul class="groups-list">
        ${state.groups
          .map((group) => {
            const isActive = group.id === state.selectedGroupId;
            return `
              <li>
                <button
                  type="button"
                  class="group-item ${isActive ? 'is-active' : ''}"
                  data-action="select-group"
                  data-group-id="${escapeHtml(group.id)}"
                >
                  <div class="group-item-top">
                    <span class="group-item-name">${escapeHtml(group.name)}</span>
                    <span class="badge">${escapeHtml(group.currency)}</span>
                  </div>
                  <div class="group-item-bottom">
                    <span>${escapeHtml(group.participantsCount)} ${pluralizeParticipants(Number(group.participantsCount) || 0)}</span>
                    <strong>${escapeHtml(formatMoney(group.totalSpent, group.currency))}</strong>
                  </div>
                </button>
              </li>
            `;
          })
          .join('')}
      </ul>
    `;
  }

  return `
    <aside class="sidebar">
      <section class="card">
        <div class="card-header">
          <div class="card-title-row">
            <h2>Группы</h2>
            ${isConnected ? `<span class="count-pill">${state.groups.length}</span>` : ''}
          </div>
          ${
            isConnected
              ? `<button
                  type="button"
                  class="btn btn-ghost btn-sm"
                  data-action="refresh-groups"
                  ${state.loadingGroups ? 'disabled' : ''}
                >
                  Обновить
                </button>`
              : ''
          }
        </div>
        ${groupsBody}
      </section>

      <section class="card">
        <div class="card-header">
          <h2>Создать группу</h2>
        </div>

        <form id="create-group-form" class="stack-form" novalidate>
          <div class="field">
            <label for="group-name-input">Название</label>
            <input
              id="group-name-input"
              name="name"
              type="text"
              maxlength="${MAX_GROUP_NAME_LENGTH}"
              placeholder="Например: Выходные на даче"
              value="${escapeHtml(state.groupForm.name)}"
              ${!isConnected || state.submitting ? 'disabled' : ''}
            />
          </div>

          <div class="field">
            <label for="group-currency-select">Валюта</label>
            <select
              id="group-currency-select"
              name="currency"
              ${!isConnected || state.submitting ? 'disabled' : ''}
            >
              ${currencyOptions}
            </select>
          </div>

          <div class="field">
            <label for="group-participants-input">Участники</label>
            <textarea
              id="group-participants-input"
              name="participantsText"
              rows="3"
              placeholder="Анна, Иван, Дмитрий"
              ${!isConnected || state.submitting ? 'disabled' : ''}
            >${escapeHtml(state.groupForm.participantsText)}</textarea>
            <small class="field-hint">Через запятую или с новой строки</small>
          </div>

          <button
            type="submit"
            class="btn btn-primary btn-block"
            ${!isConnected || state.submitting ? 'disabled' : ''}
          >
            Создать группу
          </button>
        </form>
      </section>
    </aside>
  `;
}

function renderOnboardingCard() {
  return `
    <section class="card onboarding-card">
      <h2>Подключение к серверу</h2>
      <p>
        Укажите адрес запущенного REST API сервера в верхней панели (например,
        <code>http://localhost:8080</code>) и нажмите <strong>«Подключиться»</strong>.
        Адрес автоматически сохранится в браузере для следующих посещений.
      </p>
      <div class="code-box">
        <div class="code-box-label">Запуск бэкенда в Docker одной командой:</div>
        <pre><code>docker run --rm -p 8080:8080 ghcr.io/egor-mushketov/expense-splitter-api:latest</code></pre>
      </div>
    </section>
  `;
}

function renderParticipantsSection(group, state) {
  const chips = group.participants
    .map((p) => `<span class="participant-chip">${escapeHtml(p.name)}</span>`)
    .join('');

  return `
    <section class="card">
      <div class="card-header">
        <div class="card-title-row">
          <h3>Участники</h3>
          <span class="count-pill">${group.participants.length}</span>
        </div>
      </div>

      <div class="participants-chips">
        ${chips || '<span class="empty-muted">Нет участников</span>'}
      </div>

      <form id="add-participant-form" class="inline-form" novalidate>
        <label class="sr-only" for="new-participant-input">Имя нового участника</label>
        <input
          id="new-participant-input"
          name="participantName"
          type="text"
          maxlength="${MAX_PARTICIPANT_NAME_LENGTH}"
          placeholder="Имя нового участника"
          value="${escapeHtml(state.participantFormName)}"
          ${state.submitting ? 'disabled' : ''}
        />
        <button type="submit" class="btn btn-secondary" ${state.submitting ? 'disabled' : ''}>
          Добавить
        </button>
      </form>
    </section>
  `;
}

function renderBalancesSection(group, balancesData, state) {
  const currency = balancesData?.currency ?? group.currency;
  const rows = balancesData?.balances ?? [];
  const transfers = balancesData?.transfers ?? [];
  const settlements = group.settlements ?? [];

  const balanceRowsHtml = rows.length
    ? rows
        .map((row) => {
          const tone = getBalanceTone(row.balance);
          return `
            <tr>
              <td><strong>${escapeHtml(row.participantName)}</strong></td>
              <td class="num-col">${escapeHtml(formatMoney(row.paid, currency))}</td>
              <td class="num-col">${escapeHtml(formatMoney(row.owed, currency))}</td>
              <td class="num-col">
                <span class="balance-badge is-${tone}">
                  ${escapeHtml(formatSignedBalance(row.balance, currency))}
                </span>
              </td>
            </tr>
          `;
        })
        .join('')
    : `
        <tr>
          <td colspan="4" class="empty-muted">Нет данных для расчёта балансов</td>
        </tr>
      `;

  const transfersHtml = transfers.length
    ? `
      <ul class="transfers-list">
        ${transfers
          .map(
            (transfer) => `
              <li class="transfer-item">
                <div class="transfer-info">
                  <span class="transfer-route">
                    <strong>${escapeHtml(transfer.fromParticipantName)}</strong>
                    <span class="arrow" aria-hidden="true">→</span>
                    <strong>${escapeHtml(transfer.toParticipantName)}</strong>
                  </span>
                  <span class="transfer-amount">${escapeHtml(formatMoney(transfer.amount, currency))}</span>
                </div>
                <button
                  type="button"
                  class="btn btn-success btn-sm"
                  data-action="settle-transfer"
                  data-from-id="${escapeHtml(transfer.fromParticipantId)}"
                  data-to-id="${escapeHtml(transfer.toParticipantId)}"
                  data-amount="${escapeHtml(transfer.amount)}"
                  ${state.submitting ? 'disabled' : ''}
                >
                  Погасить
                </button>
              </li>
            `,
          )
          .join('')}
      </ul>
    `
    : '<p class="settled-note">Все долги урегулированы — переводы не требуются.</p>';

  const participantOptions = (selectedId) =>
    [
      '<option value="">Выберите участника</option>',
      ...group.participants.map(
        (p) =>
          `<option value="${escapeHtml(p.id)}" ${String(p.id) === String(selectedId) ? 'selected' : ''}>${escapeHtml(p.name)}</option>`,
      ),
    ].join('');

  const canSettle = group.participants.length >= 2;

  const settlementsHistoryHtml = settlements.length
    ? `
      <ul class="history-list">
        ${settlements
          .map(
            (s) => `
              <li class="history-item">
                <div>
                  <strong>${escapeHtml(s.fromParticipantName)}</strong>
                  <span class="arrow" aria-hidden="true">→</span>
                  <strong>${escapeHtml(s.toParticipantName)}</strong>
                  <span class="history-date">${escapeHtml(formatDateTime(s.createdAt))}</span>
                </div>
                <span class="history-amount">${escapeHtml(formatMoney(s.amount, currency))}</span>
              </li>
            `,
          )
          .join('')}
      </ul>
    `
    : '<p class="empty-muted">Погашений пока не зафиксировано.</p>';

  return `
    <section class="card">
      <div class="card-header">
        <h3>Балансы и взаиморасчёты</h3>
      </div>

      <div class="table-wrap">
        <table class="balances-table">
          <thead>
            <tr>
              <th>Участник</th>
              <th class="num-col">Оплатил</th>
              <th class="num-col">Доля</th>
              <th class="num-col">Итоговый баланс</th>
            </tr>
          </thead>
          <tbody>
            ${balanceRowsHtml}
          </tbody>
        </table>
      </div>

      <div class="subsection">
        <h4>Оптимальные переводы</h4>
        ${transfersHtml}
      </div>

      <div class="subsection">
        <h4>Ручное погашение долга</h4>
        ${
          canSettle
            ? `
              <form id="add-settlement-form" class="settlement-form" novalidate>
                <div class="field">
                  <label for="settlement-from-select">Кто переводит</label>
                  <select
                    id="settlement-from-select"
                    name="fromParticipantId"
                    ${state.submitting ? 'disabled' : ''}
                  >
                    ${participantOptions(state.settlementForm.fromParticipantId)}
                  </select>
                </div>

                <div class="field">
                  <label for="settlement-to-select">Кому</label>
                  <select
                    id="settlement-to-select"
                    name="toParticipantId"
                    ${state.submitting ? 'disabled' : ''}
                  >
                    ${participantOptions(state.settlementForm.toParticipantId)}
                  </select>
                </div>

                <div class="field">
                  <label for="settlement-amount-input">Сумма (${escapeHtml(currency)})</label>
                  <input
                    id="settlement-amount-input"
                    name="amount"
                    type="number"
                    step="0.01"
                    min="${MIN_AMOUNT}"
                    max="${MAX_AMOUNT}"
                    placeholder="500.00"
                    value="${escapeHtml(state.settlementForm.amount)}"
                    ${state.submitting ? 'disabled' : ''}
                  />
                </div>

                <div class="settlement-submit-wrap">
                  <button
                    type="submit"
                    class="btn btn-secondary"
                    ${state.submitting ? 'disabled' : ''}
                  >
                    Зафиксировать
                  </button>
                </div>
              </form>
            `
            : '<p class="empty-muted">Для погашения долгов в группе нужно минимум 2 участника.</p>'
        }
      </div>

      <div class="subsection">
        <div class="subsection-header">
          <h4>История погашений</h4>
          <span class="count-pill">${settlements.length}</span>
        </div>
        ${settlementsHistoryHtml}
      </div>
    </section>
  `;
}

function renderExpensesSection(group, state) {
  const checkedSet = new Set((state.expenseForm.participantIds ?? []).map(Number));
  const payerOptions = group.participants
    .map(
      (p) =>
        `<option value="${escapeHtml(p.id)}" ${String(p.id) === String(state.expenseForm.payerId) ? 'selected' : ''}>${escapeHtml(p.name)}</option>`,
    )
    .join('');

  const participantCheckboxes = group.participants
    .map(
      (p) => `
        <label class="checkbox-pill">
          <input
            type="checkbox"
            name="expenseParticipantIds"
            value="${escapeHtml(p.id)}"
            ${checkedSet.has(Number(p.id)) ? 'checked' : ''}
            ${state.submitting ? 'disabled' : ''}
          />
          <span>${escapeHtml(p.name)}</span>
        </label>
      `,
    )
    .join('');

  const expensesListHtml = group.expenses.length
    ? `
      <ul class="expenses-list">
        ${group.expenses
          .map((expense) => {
            const splitNames = (expense.splitAmong ?? []).map((p) => p.name).join(', ');
            return `
              <li class="expense-item">
                <div class="expense-main">
                  <div class="expense-top">
                    <strong class="expense-title">${escapeHtml(expense.title)}</strong>
                    <span class="expense-amount">${escapeHtml(formatMoney(expense.amount, group.currency))}</span>
                  </div>
                  <div class="expense-meta">
                    <span>Оплатил: <strong>${escapeHtml(expense.payerName)}</strong></span>
                    <span>•</span>
                    <span>Между: ${escapeHtml(splitNames || '—')}</span>
                    <span>•</span>
                    <span>${escapeHtml(formatDateTime(expense.createdAt))}</span>
                  </div>
                </div>
                <button
                  type="button"
                  class="btn btn-danger-outline btn-sm"
                  data-action="delete-expense"
                  data-expense-id="${escapeHtml(expense.id)}"
                  ${state.submitting ? 'disabled' : ''}
                >
                  Удалить
                </button>
              </li>
            `;
          })
          .join('')}
      </ul>
    `
    : '<p class="empty-muted">Трат пока нет. Добавьте первую трату с помощью формы выше.</p>';

  return `
    <section class="card">
      <div class="card-header">
        <div class="card-title-row">
          <h3>Траты</h3>
          <span class="count-pill">${group.expenses.length}</span>
        </div>
      </div>

      <form id="add-expense-form" class="expense-form" novalidate>
        <div class="expense-form-row">
          <div class="field field-grow">
            <label for="expense-title-input">Название траты</label>
            <input
              id="expense-title-input"
              name="title"
              type="text"
              maxlength="${MAX_EXPENSE_TITLE_LENGTH}"
              placeholder="Ужин в кафе"
              value="${escapeHtml(state.expenseForm.title)}"
              ${state.submitting ? 'disabled' : ''}
            />
          </div>

          <div class="field field-amount">
            <label for="expense-amount-input">Сумма (${escapeHtml(group.currency)})</label>
            <input
              id="expense-amount-input"
              name="amount"
              type="number"
              step="0.01"
              min="${MIN_AMOUNT}"
              max="${MAX_AMOUNT}"
              placeholder="1500.00"
              value="${escapeHtml(state.expenseForm.amount)}"
              ${state.submitting ? 'disabled' : ''}
            />
          </div>

          <div class="field field-payer">
            <label for="expense-payer-select">Кто оплатил</label>
            <select
              id="expense-payer-select"
              name="payerId"
              ${state.submitting || group.participants.length === 0 ? 'disabled' : ''}
            >
              ${payerOptions}
            </select>
          </div>
        </div>

        <div class="field">
          <div class="split-header">
            <span>Между кем делить</span>
            <button
              type="button"
              class="link-btn"
              data-action="select-all-participants"
              ${state.submitting || group.participants.length === 0 ? 'disabled' : ''}
            >
              Выбрать всех
            </button>
          </div>
          <div class="checkboxes-grid">
            ${participantCheckboxes}
          </div>
        </div>

        <div>
          <button
            type="submit"
            class="btn btn-primary"
            ${state.submitting || group.participants.length === 0 ? 'disabled' : ''}
          >
            Добавить трату
          </button>
        </div>
      </form>

      <div class="subsection">
        <h4>Список трат</h4>
        ${expensesListHtml}
      </div>
    </section>
  `;
}

function renderGroupWorkspace(state) {
  if (state.connectionStatus !== 'connected') {
    return renderOnboardingCard();
  }

  if (state.loadingGroupDetail && !state.activeGroup) {
    return `
      <section class="card">
        <p class="empty-muted">Загрузка данных группы...</p>
      </section>
    `;
  }

  const group = state.activeGroup;
  if (!group) {
    return `
      <section class="card">
        <h2>Выберите или создайте группу</h2>
        <p class="empty-muted">
          Выберите существующую группу в списке слева или создайте новую группу расходов.
        </p>
      </section>
    `;
  }

  const totalSpent =
    state.activeBalances?.totalSpent ??
    group.expenses.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const confirmDelete = state.confirmDeleteGroupId === group.id;

  return `
    <div class="workspace-stack">
      <section class="card group-header-card">
        <div class="group-header-main">
          <div>
            <div class="group-title-line">
              <h2>${escapeHtml(group.name)}</h2>
              <span class="badge badge-accent">${escapeHtml(group.currency)}</span>
            </div>
            <p class="group-created-at">Создана: ${escapeHtml(formatDateTime(group.createdAt))}</p>
          </div>

          <div class="group-header-actions">
            <button
              type="button"
              class="btn btn-ghost btn-sm"
              data-action="refresh-group"
              ${state.loadingGroupDetail || state.submitting ? 'disabled' : ''}
            >
              Обновить
            </button>
            <button
              type="button"
              class="btn btn-danger-outline btn-sm"
              data-action="request-delete-group"
              ${state.submitting ? 'disabled' : ''}
            >
              Удалить группу
            </button>
          </div>
        </div>

        ${
          confirmDelete
            ? `
              <div class="confirm-delete-bar" role="alert">
                <span>Удалить группу «${escapeHtml(group.name)}» вместе со всеми участниками и тратами?</span>
                <div class="confirm-delete-actions">
                  <button
                    type="button"
                    class="btn btn-danger btn-sm"
                    data-action="confirm-delete-group"
                    ${state.submitting ? 'disabled' : ''}
                  >
                    Да, удалить
                  </button>
                  <button
                    type="button"
                    class="btn btn-ghost btn-sm"
                    data-action="cancel-delete-group"
                    ${state.submitting ? 'disabled' : ''}
                  >
                    Отмена
                  </button>
                </div>
              </div>
            `
            : ''
        }

        <div class="stats-grid">
          <div class="stat-box">
            <span class="stat-label">Участников</span>
            <strong class="stat-value">${group.participants.length}</strong>
          </div>
          <div class="stat-box">
            <span class="stat-label">Всего трат</span>
            <strong class="stat-value">${group.expenses.length}</strong>
          </div>
          <div class="stat-box">
            <span class="stat-label">Общие расходы</span>
            <strong class="stat-value">${escapeHtml(formatMoney(totalSpent, group.currency))}</strong>
          </div>
        </div>
      </section>

      ${renderParticipantsSection(group, state)}
      ${renderBalancesSection(group, state.activeBalances, state)}
      ${renderExpensesSection(group, state)}
    </div>
  `;
}

/**
 * Renders the full application markup for the given UI state.
 */
export function renderAppHtml(state) {
  return `
    <div class="app-shell">
      ${renderServerBar(state)}
      <div class="toast-region" data-toast-region aria-live="polite">
        ${renderNoticeHtml(state)}
      </div>
      <main class="container">
        <div class="layout-grid">
          ${renderGroupsSidebar(state)}
          <div class="workspace-col">
            ${renderGroupWorkspace(state)}
          </div>
        </div>
      </main>
    </div>
  `;
}
