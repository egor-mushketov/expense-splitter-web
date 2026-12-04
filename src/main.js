import './style.css';
import { createApiClient } from './api.js';
import {
  validateExpenseInput,
  validateGroupInput,
  validateParticipantName,
  validateSettlementInput,
} from './formatters.js';
import { renderAppHtml, renderNoticeHtml } from './render.js';
import {
  DEFAULT_SERVER_URL,
  getSavedServerUrl,
  normalizeServerUrl,
  saveServerUrl,
} from './storage.js';

const rootEl = document.querySelector('#app');

const state = {
  serverUrlInput: '',
  savedServerUrl: '',
  connectionStatus: 'idle', // 'idle' | 'checking' | 'connected' | 'error'
  api: null,
  notice: null, // { type: 'error' | 'success' | 'info', text: string }

  groups: [],
  selectedGroupId: null,
  activeGroup: null,
  activeBalances: null,

  loadingGroups: false,
  loadingGroupDetail: false,
  submitting: false,
  confirmDeleteGroupId: null,

  groupForm: {
    name: '',
    currency: 'RUB',
    participantsText: '',
  },
  participantFormName: '',
  expenseForm: {
    title: '',
    amount: '',
    payerId: '',
    participantIds: [],
  },
  settlementForm: {
    fromParticipantId: '',
    toParticipantId: '',
    amount: '',
  },
};

const SUCCESS_NOTICE_TIMEOUT_MS = 4500;
let noticeTimerId = null;

function render() {
  if (!rootEl) {
    return;
  }
  rootEl.innerHTML = renderAppHtml(state);
}

function renderToastOnly() {
  if (!rootEl) {
    return;
  }
  const toastRegion = rootEl.querySelector('[data-toast-region]');
  if (!toastRegion) {
    render();
    return;
  }
  toastRegion.innerHTML = renderNoticeHtml(state);
}

function clearNoticeTimer() {
  if (noticeTimerId !== null) {
    clearTimeout(noticeTimerId);
    noticeTimerId = null;
  }
}

function setNotice(type, text) {
  clearNoticeTimer();
  state.notice = { type, text };

  if (type === 'success') {
    noticeTimerId = setTimeout(() => {
      noticeTimerId = null;
      if (state.notice?.type === 'success') {
        state.notice = null;
        renderToastOnly();
      }
    }, SUCCESS_NOTICE_TIMEOUT_MS);
  }
}

function clearNotice() {
  clearNoticeTimer();
  state.notice = null;
}

function resetGroupScopedForms(group, { preserveDrafts = false } = {}) {
  const participants = group?.participants ?? [];
  const allParticipantIds = participants.map((p) => Number(p.id));
  const firstPayerId = participants[0] ? String(participants[0].id) : '';

  if (!preserveDrafts) {
    state.participantFormName = '';
    state.confirmDeleteGroupId = null;
    state.expenseForm = {
      title: '',
      amount: '',
      payerId: firstPayerId,
      participantIds: allParticipantIds,
    };
    state.settlementForm = {
      fromParticipantId: '',
      toParticipantId: '',
      amount: '',
    };
    return;
  }

  const validIdSet = new Set(allParticipantIds);
  const keptChecked = state.expenseForm.participantIds.filter((id) => validIdSet.has(Number(id)));
  const hasValidPayer = validIdSet.has(Number(state.expenseForm.payerId));

  state.expenseForm.payerId = hasValidPayer ? state.expenseForm.payerId : firstPayerId;
  state.expenseForm.participantIds = keptChecked.length > 0 ? keptChecked : allParticipantIds;

  if (!validIdSet.has(Number(state.settlementForm.fromParticipantId))) {
    state.settlementForm.fromParticipantId = '';
  }
  if (!validIdSet.has(Number(state.settlementForm.toParticipantId))) {
    state.settlementForm.toParticipantId = '';
  }
}

async function loadGroupDetails(groupId, { preserveDrafts = false } = {}) {
  if (!state.api || !groupId) {
    state.activeGroup = null;
    state.activeBalances = null;
    return;
  }

  state.loadingGroupDetail = true;
  render();

  try {
    const [groupDetail, balances] = await Promise.all([
      state.api.getGroup(groupId),
      state.api.getGroupBalances(groupId),
    ]);
    state.selectedGroupId = groupDetail.id;
    state.activeGroup = groupDetail;
    state.activeBalances = balances;
    resetGroupScopedForms(groupDetail, { preserveDrafts });
  } finally {
    state.loadingGroupDetail = false;
  }
}

async function loadGroups({ preferredGroupId = null, preserveDrafts = false } = {}) {
  if (!state.api) {
    return;
  }

  state.loadingGroups = true;
  render();

  try {
    const groups = await state.api.listGroups();
    state.groups = Array.isArray(groups) ? groups : [];

    const candidateIds = [preferredGroupId, state.selectedGroupId, state.groups[0]?.id];
    const nextGroupId =
      candidateIds.find((id) => id && state.groups.some((group) => group.id === id)) ?? null;

    state.selectedGroupId = nextGroupId;
    if (nextGroupId) {
      await loadGroupDetails(nextGroupId, { preserveDrafts });
    } else {
      state.activeGroup = null;
      state.activeBalances = null;
    }
  } finally {
    state.loadingGroups = false;
  }
}

async function connectToServer(rawUrl, { isAutoConnect = false } = {}) {
  let normalizedUrl;
  try {
    normalizedUrl = normalizeServerUrl(rawUrl);
  } catch (err) {
    setNotice('error', err.message);
    render();
    return;
  }

  saveServerUrl(normalizedUrl);
  state.savedServerUrl = normalizedUrl;
  state.serverUrlInput = normalizedUrl;
  state.connectionStatus = 'checking';
  clearNotice();
  render();

  try {
    const api = createApiClient(normalizedUrl);
    const health = await api.checkHealth();
    if (!health || (health.status && health.status !== 'UP')) {
      throw new Error(`Сервер вернул неожиданный статус состояния: ${health?.status ?? 'UNKNOWN'}`);
    }

    state.api = api;
    state.connectionStatus = 'connected';
    await loadGroups();

    if (!isAutoConnect) {
      setNotice('success', `Подключение к серверу ${normalizedUrl} установлено`);
    }
  } catch (err) {
    state.api = null;
    state.connectionStatus = 'error';
    state.groups = [];
    state.selectedGroupId = null;
    state.activeGroup = null;
    state.activeBalances = null;
    setNotice('error', err.message);
  } finally {
    render();
  }
}

async function handleCreateGroupSubmit() {
  const validation = validateGroupInput(state.groupForm);
  if (!validation.valid) {
    setNotice('error', validation.error);
    render();
    return;
  }

  state.submitting = true;
  clearNotice();
  render();

  try {
    const created = await state.api.createGroup(validation.data);
    state.groupForm = {
      name: '',
      currency: validation.data.currency,
      participantsText: '',
    };
    await loadGroups({ preferredGroupId: created.id });
    setNotice('success', `Группа «${created.name}» создана`);
  } catch (err) {
    setNotice('error', err.message);
  } finally {
    state.submitting = false;
    render();
  }
}

async function handleAddParticipantSubmit() {
  if (!state.activeGroup) {
    return;
  }

  const validation = validateParticipantName(
    state.participantFormName,
    state.activeGroup.participants,
  );
  if (!validation.valid) {
    setNotice('error', validation.error);
    render();
    return;
  }

  state.submitting = true;
  clearNotice();
  render();

  try {
    const added = await state.api.addParticipant(state.activeGroup.id, validation.data);
    state.participantFormName = '';
    if (!state.expenseForm.participantIds.includes(Number(added.id))) {
      state.expenseForm.participantIds = [...state.expenseForm.participantIds, Number(added.id)];
    }
    await loadGroups({ preferredGroupId: state.activeGroup.id, preserveDrafts: true });
    setNotice('success', `Участник «${added.name}» добавлен в группу`);
  } catch (err) {
    setNotice('error', err.message);
  } finally {
    state.submitting = false;
    render();
  }
}

async function handleAddExpenseSubmit() {
  if (!state.activeGroup) {
    return;
  }

  const validation = validateExpenseInput(state.expenseForm);
  if (!validation.valid) {
    setNotice('error', validation.error);
    render();
    return;
  }

  state.submitting = true;
  clearNotice();
  render();

  try {
    const created = await state.api.addExpense(state.activeGroup.id, validation.data);
    state.expenseForm.title = '';
    state.expenseForm.amount = '';
    state.expenseForm.participantIds = state.activeGroup.participants.map((p) => Number(p.id));
    await loadGroups({ preferredGroupId: state.activeGroup.id, preserveDrafts: true });
    setNotice('success', `Трата «${created.title}» добавлена`);
  } catch (err) {
    setNotice('error', err.message);
  } finally {
    state.submitting = false;
    render();
  }
}

async function handleDeleteExpense(expenseId) {
  if (!state.activeGroup || !expenseId) {
    return;
  }

  state.submitting = true;
  clearNotice();
  render();

  try {
    await state.api.deleteExpense(state.activeGroup.id, expenseId);
    await loadGroups({ preferredGroupId: state.activeGroup.id, preserveDrafts: true });
    setNotice('success', 'Трата удалена');
  } catch (err) {
    setNotice('error', err.message);
  } finally {
    state.submitting = false;
    render();
  }
}

async function submitSettlement(rawPayload, { clearManualForm = false } = {}) {
  if (!state.activeGroup) {
    return;
  }

  const validation = validateSettlementInput(rawPayload);
  if (!validation.valid) {
    setNotice('error', validation.error);
    render();
    return;
  }

  state.submitting = true;
  clearNotice();
  render();

  try {
    const created = await state.api.addSettlement(state.activeGroup.id, validation.data);
    if (clearManualForm) {
      state.settlementForm = {
        fromParticipantId: '',
        toParticipantId: '',
        amount: '',
      };
    }
    await loadGroups({ preferredGroupId: state.activeGroup.id, preserveDrafts: true });
    setNotice(
      'success',
      `Погашение зафиксировано: ${created.fromParticipantName} → ${created.toParticipantName}`,
    );
  } catch (err) {
    setNotice('error', err.message);
  } finally {
    state.submitting = false;
    render();
  }
}

async function handleDeleteGroup() {
  if (!state.activeGroup) {
    return;
  }

  const targetId = state.activeGroup.id;
  const targetName = state.activeGroup.name;

  state.submitting = true;
  clearNotice();
  render();

  try {
    await state.api.deleteGroup(targetId);
    state.confirmDeleteGroupId = null;
    state.selectedGroupId = null;
    state.activeGroup = null;
    state.activeBalances = null;
    await loadGroups();
    setNotice('success', `Группа «${targetName}» удалена`);
  } catch (err) {
    setNotice('error', err.message);
  } finally {
    state.submitting = false;
    render();
  }
}

function syncInputState(target) {
  if (!target || !target.name) {
    return;
  }

  const formId = target.form?.id;
  if (formId === 'server-form' && target.name === 'serverUrl') {
    state.serverUrlInput = target.value;
    return;
  }

  if (formId === 'create-group-form') {
    if (target.name in state.groupForm) {
      state.groupForm[target.name] = target.value;
    }
    return;
  }

  if (formId === 'add-participant-form' && target.name === 'participantName') {
    state.participantFormName = target.value;
    return;
  }

  if (formId === 'add-expense-form') {
    if (target.name === 'expenseParticipantIds') {
      const checkboxes = target.form.querySelectorAll('input[name="expenseParticipantIds"]');
      state.expenseForm.participantIds = [...checkboxes]
        .filter((checkbox) => checkbox.checked)
        .map((checkbox) => Number(checkbox.value));
      return;
    }
    if (target.name === 'title' || target.name === 'amount' || target.name === 'payerId') {
      state.expenseForm[target.name] = target.value;
    }
    return;
  }

  if (formId === 'add-settlement-form') {
    if (
      target.name === 'fromParticipantId' ||
      target.name === 'toParticipantId' ||
      target.name === 'amount'
    ) {
      state.settlementForm[target.name] = target.value;
    }
  }
}

function attachEventListeners() {
  if (!rootEl) {
    return;
  }

  rootEl.addEventListener('input', (event) => {
    syncInputState(event.target);
  });

  rootEl.addEventListener('change', (event) => {
    syncInputState(event.target);
  });

  rootEl.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.target;

    switch (form.id) {
      case 'server-form':
        await connectToServer(state.serverUrlInput);
        break;
      case 'create-group-form':
        await handleCreateGroupSubmit();
        break;
      case 'add-participant-form':
        await handleAddParticipantSubmit();
        break;
      case 'add-expense-form':
        await handleAddExpenseSubmit();
        break;
      case 'add-settlement-form':
        await submitSettlement(state.settlementForm, { clearManualForm: true });
        break;
      default:
        break;
    }
  });

  rootEl.addEventListener('click', async (event) => {
    const actionBtn = event.target.closest('[data-action]');
    if (!actionBtn) {
      return;
    }

    const { action } = actionBtn.dataset;

    switch (action) {
      case 'dismiss-notice':
        clearNotice();
        renderToastOnly();
        break;

      case 'fill-default-url':
        state.serverUrlInput = DEFAULT_SERVER_URL;
        render();
        rootEl.querySelector('#server-url-input')?.focus();
        break;

      case 'refresh-groups':
        try {
          clearNotice();
          await loadGroups({ preserveDrafts: true });
        } catch (err) {
          setNotice('error', err.message);
        } finally {
          render();
        }
        break;

      case 'select-group': {
        const groupId = Number(actionBtn.dataset.groupId);
        if (!groupId || groupId === state.selectedGroupId) {
          return;
        }
        clearNotice();
        try {
          await loadGroupDetails(groupId);
        } catch (err) {
          setNotice('error', err.message);
        } finally {
          render();
        }
        break;
      }

      case 'refresh-group':
        if (!state.activeGroup) {
          return;
        }
        clearNotice();
        try {
          await loadGroups({ preferredGroupId: state.activeGroup.id, preserveDrafts: true });
        } catch (err) {
          setNotice('error', err.message);
        } finally {
          render();
        }
        break;

      case 'request-delete-group':
        if (!state.activeGroup) {
          return;
        }
        state.confirmDeleteGroupId = state.activeGroup.id;
        render();
        break;

      case 'cancel-delete-group':
        state.confirmDeleteGroupId = null;
        render();
        break;

      case 'confirm-delete-group':
        await handleDeleteGroup();
        break;

      case 'select-all-participants': {
        if (!state.activeGroup) {
          return;
        }
        state.expenseForm.participantIds = state.activeGroup.participants.map((p) => Number(p.id));
        const checkboxes = rootEl.querySelectorAll('input[name="expenseParticipantIds"]');
        for (const checkbox of checkboxes) {
          checkbox.checked = true;
        }
        break;
      }

      case 'delete-expense':
        await handleDeleteExpense(Number(actionBtn.dataset.expenseId));
        break;

      case 'settle-transfer':
        await submitSettlement({
          fromParticipantId: Number(actionBtn.dataset.fromId),
          toParticipantId: Number(actionBtn.dataset.toId),
          amount: Number(actionBtn.dataset.amount),
        });
        break;

      default:
        break;
    }
  });
}

function initApp() {
  attachEventListeners();

  const savedUrl = getSavedServerUrl();
  if (savedUrl) {
    state.savedServerUrl = savedUrl;
    state.serverUrlInput = savedUrl;
    render();
    void connectToServer(savedUrl, { isAutoConnect: true });
    return;
  }

  state.connectionStatus = 'idle';
  render();
}

initApp();
