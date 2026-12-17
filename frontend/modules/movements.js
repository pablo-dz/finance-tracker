import {
  monthInput, movementStatus, expenseForm, formMessage,
  saveButton, incomeFormMessage,
  transferFormMessage, balanceColorClass, displayName, todayText, formatMoney,
  state,
} from "./common.js?v=32";
import { deleteExpense, editExpense, loadExpenses } from "./expenses.js?v=32";
import { selectMovementMonth } from "./planning.js?v=32";
import { refreshDashboard } from "./analytics.js?v=32";

const incomeForm = document.querySelector("#income-form");
const saveIncomeButton = document.querySelector("#save-income");
const cancelIncomeEditButton = document.querySelector("#cancel-income-edit");
const transferForm = document.querySelector("#transfer-form");
const saveTransferButton = document.querySelector("#save-transfer");
const cancelTransferEditButton = document.querySelector("#cancel-transfer-edit");
const openingBalanceForm = document.querySelector("#opening-balance-form");
const accountForm = document.querySelector("#account-form");
const accountFormMessage = document.querySelector("#account-form-message");
const openingBalanceMessage = document.querySelector("#opening-balance-message");
const saveOpeningBalanceButton = document.querySelector("#save-opening-balance");
const adjustmentForm = document.querySelector("#balance-adjustment-form");
const adjustmentMessage = document.querySelector("#balance-adjustment-message");
const saveAdjustmentButton = document.querySelector("#save-balance-adjustment");
const adjustmentList = document.querySelector("#balance-adjustments");
const adjustmentStatus = document.querySelector("#adjustments-status");
const accountList = document.querySelector("#accounts");
const accountStatus = document.querySelector("#accounts-status");
const movements = document.querySelector("#movements");
const movementsEmpty = document.querySelector("#movements-empty");
const transferMovements = document.querySelector("#transfer-movements");
const transferMovementsEmpty = document.querySelector("#transfer-movements-empty");
const filterForm = document.querySelector("#movement-filter-form");
const filterStatus = document.querySelector("#movement-filter-status");

let accounts = [];
let savingIncome = false;
let savingTransfer = false;
let editingIncomeId = null;
let editingTransferId = null;
let savingOpeningBalance = false;
let savingAccount = false;
let savingAdjustment = false;
let incomeOptionsAvailable = false;
let historyRequest = 0;
let historyRows = null;

export function clearMovementHistory() {
  ++historyRequest;
  historyRows = null;
  filterForm.reset();
  filterForm.elements.category.replaceChildren(new Option("Todas las categorías", ""));
  filterForm.elements.account.replaceChildren(new Option("Todas las cuentas", ""));
  movements.replaceChildren();
  transferMovements.replaceChildren();
  movementsEmpty.hidden = true;
  transferMovementsEmpty.hidden = true;
  movementStatus.textContent = "";
  filterStatus.textContent = "";
}

function updateFilterOptions(select, entries, placeholder) {
  const selected = select.value;
  const selectedLabel = select.selectedOptions[0]?.textContent;
  if (selected && !entries.has(selected)) entries.set(selected, selectedLabel);
  select.replaceChildren(new Option(placeholder, ""));
  for (const [value, label] of [...entries].sort((a, b) => a[1].localeCompare(b[1], "es"))) {
    select.append(new Option(label, value));
  }
  select.value = selected;
}

function updateMovementFilters(rows) {
  const categories = new Map();
  const accounts = new Map();
  for (const row of rows) {
    if (row.type !== "transfer") {
      categories.set(row.categoryId == null ? "uncategorized" : String(row.categoryId),
        row.category ? displayName(row.category) : "Sin categoría");
      if (row.accountId != null) accounts.set(String(row.accountId), row.account);
    } else {
      if (row.sourceAccountId != null) accounts.set(String(row.sourceAccountId), row.account);
      if (row.destinationAccountId != null) accounts.set(String(row.destinationAccountId), row.destinationAccount);
    }
  }
  updateFilterOptions(filterForm.elements.category, categories, "Todas las categorías");
  updateFilterOptions(filterForm.elements.account, accounts, "Todas las cuentas");
}

function searchText(value) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("es");
}

function matchesFilters(movement) {
  const { from, to, type, category, description, account } = filterForm.elements;
  if ((from.value && movement.date < from.value) || (to.value && movement.date > to.value)) return false;
  if (type.value && movement.type !== type.value) return false;
  if (category.value && (movement.type === "transfer"
      || (movement.categoryId == null ? "uncategorized" : String(movement.categoryId)) !== category.value)) return false;
  if (description.value.trim() && !searchText(movement.description).includes(searchText(description.value.trim()))) return false;
  if (account.value && ![movement.accountId, movement.sourceAccountId, movement.destinationAccountId]
    .some((id) => id != null && String(id) === account.value)) return false;
  return true;
}

filterForm.addEventListener("submit", (event) => event.preventDefault());
filterForm.addEventListener("input", renderMovementHistory);
document.querySelector("#clear-movement-filters").addEventListener("click", () => {
  filterForm.reset();
  renderMovementHistory();
});

export function resetIncomeForm() {
  editingIncomeId = null;
  incomeForm.reset();
  incomeForm.elements.date.value = todayText;
  document.querySelector("#income-form-title").textContent = "Registrar ingreso";
  saveIncomeButton.textContent = "Guardar ingreso";
  cancelIncomeEditButton.hidden = true;
}

export function resetTransferForm() {
  editingTransferId = null;
  transferForm.reset();
  transferForm.elements.date.value = todayText;
  document.querySelector("#transfer-form-title").textContent = "Transferir entre cuentas";
  saveTransferButton.textContent = "Guardar transferencia";
  cancelTransferEditButton.hidden = true;
}

function renderAccounts(values) {
  accounts = values;
  accountList.replaceChildren();
  for (const account of accounts) {
    const item = document.createElement("li");
    const name = document.createElement("span");
    const balance = document.createElement("strong");
    item.className = "account-item";
    name.textContent = account.name;
    balance.textContent = account.openingConfigured ? formatMoney(account.balance) : "Saldo inicial pendiente";
    if (account.openingConfigured) balance.className = balanceColorClass(account.balance);
    item.append(name, balance);
    accountList.append(item);
  }

  for (const [form, available] of [
    [openingBalanceForm, accounts.filter((account) => !account.openingConfigured)],
    [adjustmentForm, accounts.filter((account) => account.openingConfigured)],
  ]) {
    const select = form.elements.accountId;
    const selected = select.value;
    select.replaceChildren(new Option("Selecciona una cuenta", ""));
    for (const account of available) select.append(new Option(account.name, String(account.id)));
    if (available.some((account) => String(account.id) === selected)) select.value = selected;
    else if (available.length === 1) select.value = String(available[0].id);
  }
  openingBalanceForm.hidden = !accounts.some((account) => !account.openingConfigured);
  saveOpeningBalanceButton.disabled = openingBalanceForm.hidden || savingOpeningBalance;
  saveAdjustmentButton.disabled = !accounts.some((account) => account.openingConfigured) || savingAdjustment;
  saveTransferButton.disabled = accounts.length < 2 || savingTransfer;
}

export async function refreshAccounts() {
  try {
    const response = await fetch("/api/opciones");
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "No fue posible consultar las cuentas.");
    renderAccounts(data.accounts);
    accountStatus.textContent = "";
  } catch (error) {
    accountStatus.textContent = error instanceof Error ? error.message : "No fue posible consultar las cuentas.";
  }
}

export async function loadMovementHistory() {
  const requestId = ++historyRequest;
  historyRows = null;
  movements.replaceChildren();
  transferMovements.replaceChildren();
  movementsEmpty.hidden = true;
  transferMovementsEmpty.hidden = true;
  movementStatus.textContent = "Cargando movimientos...";
  try {
    const response = await fetch("/api/movimientos?todos=1");
    const data = await response.json();
    if (requestId !== historyRequest) return false;
    if (!response.ok) throw new Error(data.error || "No fue posible consultar el historial de movimientos.");
    historyRows = data.movements;
    updateMovementFilters(historyRows);
    renderMovementHistory();
    movementStatus.textContent = "";
    return true;
  } catch (error) {
    if (requestId !== historyRequest) return false;
    movementStatus.textContent = error instanceof Error ? error.message : "No fue posible consultar el historial de movimientos.";
    return false;
  }
}

function renderMovementHistory() {
  movements.replaceChildren();
  transferMovements.replaceChildren();
  movementsEmpty.hidden = true;
  transferMovementsEmpty.hidden = true;
  const { from, to } = filterForm.elements;
  if (from.value && to.value && from.value > to.value) {
    filterStatus.textContent = "La fecha inicial no puede ser posterior a la fecha final.";
    return;
  }
  filterStatus.textContent = "";
  if (historyRows === null) return;
  let transactionCount = 0;
  let transferCount = 0;
  for (const movement of historyRows.filter(matchesFilters)) {
    const isExpense = movement.type === "expense";
    const isTransfer = movement.type === "transfer";
    const item = document.createElement("li");
    const detail = document.createElement("div");
    const description = document.createElement("strong");
    const metadata = document.createElement("div");
    const amount = document.createElement("strong");
    const actions = document.createElement("div");
    item.className = "movement";
    detail.className = "movement-detail";
    description.textContent = movement.description;
    metadata.className = "movement-meta";
    const date = movement.date.split("-").reverse().join("/");
    const type = isTransfer ? movement.savingsContribution ? "Aporte a meta" : "Transferencia" : isExpense ? "Egreso" : "Ingreso";
    const account = movement.destinationAccount
      ? `${movement.account} → ${movement.destinationAccount}`
      : movement.account;
    const category = movement.category ? ` · ${displayName(movement.category)}` : "";
    metadata.textContent = `${date} · ${type} · ${account}${category}`;
    detail.append(description, metadata);
    if (!isTransfer) {
      const direction = document.createElement("span");
      direction.className = "movement-direction";
      direction.textContent = isExpense ? "▼" : "▲";
      direction.setAttribute("aria-hidden", "true");
      amount.append(direction, document.createTextNode(` ${isExpense ? "−" : "+"}${formatMoney(movement.amount)}`));
      amount.className = isExpense ? "movement-amount expense" : "movement-amount income";
    } else {
      amount.textContent = formatMoney(movement.amount);
      amount.className = "movement-amount";
    }
    actions.className = "movement-actions";
    actions.append(amount);
    if ((isTransfer && !movement.savingsContribution) || (!isTransfer && movement.editable)) {
      const edit = document.createElement("button");
      const remove = document.createElement("button");
      edit.type = "button";
      edit.className = "edit-button";
      edit.textContent = "Editar";
      edit.setAttribute("aria-label", isExpense ? `Editar ${movement.description}` : `Editar ${type.toLowerCase()} ${movement.description}`);
      const expense = { ...movement, id: movement.id.slice("transaction-".length), category: movement.category ?? "Sin categoría" };
      edit.addEventListener("click", () => isExpense ? editExpense(expense) : editOtherMovement(movement));
      actions.append(edit);
      remove.type = "button";
      remove.className = "delete-button";
      remove.textContent = "Eliminar";
      remove.setAttribute("aria-label", isExpense
        ? `Eliminar ${movement.description} del ${date} por ${formatMoney(movement.amount)}`
        : `Eliminar ${type.toLowerCase()} ${movement.description}`);
      remove.addEventListener("click", () => isExpense ? deleteExpense(expense, remove) : deleteOtherMovement(movement));
      actions.append(remove);
    }
    item.append(detail, actions);
    if (isTransfer) {
      transferMovements.append(item);
      transferCount++;
    } else {
      movements.append(item);
      transactionCount++;
    }
  }
  movementsEmpty.hidden = transactionCount !== 0;
  transferMovementsEmpty.hidden = transferCount !== 0;
  const filtered = [...filterForm.elements].some((element) => element.name && element.value.trim());
  movementsEmpty.textContent = filtered ? "No hay ingresos ni egresos que coincidan con los filtros."
    : "No hay ingresos ni egresos registrados.";
  transferMovementsEmpty.textContent = filtered ? "No hay transferencias que coincidan con los filtros."
    : "No hay transferencias registradas.";
}

function editOtherMovement(movement) {
  const isIncome = movement.type === "income";
  const registration = document.querySelector(isIncome ? "#income-registration" : "#transfer-registration");
  registration.open = true;
  const formElement = isIncome ? incomeForm : transferForm;
  const formStatus = isIncome ? incomeFormMessage : transferFormMessage;
  if ((isIncome ? saveIncomeButton : saveTransferButton).disabled) {
    formStatus.textContent = "Espera a que el formulario esté disponible para editar.";
    return;
  }
  const [whole, fraction = ""] = movement.amount.split(".");
  if (isIncome && /[^0]/.test(fraction)) {
    formStatus.textContent = "Este ingreso tiene centavos; la edición solo admite pesos enteros.";
    document.querySelector("#income-registration").scrollIntoView({ behavior: "smooth" });
    return;
  }
  if ((isIncome ? editingIncomeId : editingTransferId) !== null
    && !confirm("Hay una edición en curso. ¿Descartar esos cambios?")) return;
  const id = movement.id.slice(movement.id.indexOf("-") + 1);
  formElement.elements.date.value = movement.date;
  formElement.elements.amount.value = isIncome ? whole : movement.amount;
  if (isIncome) {
    editingIncomeId = id;
    formElement.elements.merchant.value = movement.merchant ?? "";
    formElement.elements.accountId.value = String(movement.accountId ?? "");
    formElement.elements.categoryId.value = String(movement.categoryId ?? "");
    document.querySelector("#income-form-title").textContent = "Editar ingreso";
    saveIncomeButton.textContent = "Guardar cambios";
    cancelIncomeEditButton.hidden = false;
    formStatus.textContent = formElement.elements.merchant.value && formElement.elements.accountId.value && formElement.elements.categoryId.value
      ? "Editando un ingreso personal."
      : "Completa la descripción y selecciona una cuenta y categoría disponibles.";
  } else {
    editingTransferId = id;
    formElement.elements.sourceAccountId.value = String(movement.sourceAccountId ?? "");
    formElement.elements.destinationAccountId.value = String(movement.destinationAccountId ?? "");
    formElement.elements.note.value = movement.note ?? "";
    document.querySelector("#transfer-form-title").textContent = "Editar transferencia";
    saveTransferButton.textContent = "Guardar cambios";
    cancelTransferEditButton.hidden = false;
    formStatus.textContent = formElement.elements.sourceAccountId.value && formElement.elements.destinationAccountId.value
      ? "Editando una transferencia."
      : "Selecciona cuentas de origen y destino disponibles.";
  }
  registration.scrollIntoView({ behavior: "smooth" });
  formElement.elements[isIncome ? "merchant" : "amount"].focus();
}

async function deleteOtherMovement(movement) {
  const type = movement.type === "income" ? "ingreso" : "transferencia";
  const isIncome = movement.type === "income";
  const id = movement.id.slice(movement.id.indexOf("-") + 1);
  if (isIncome ? savingIncome : savingTransfer) {
    movementStatus.textContent = "Espera a que termine la operación en curso.";
    return;
  }
  const isEditing = id === (isIncome ? editingIncomeId : editingTransferId);
  const warning = isEditing ? " También se descartará la edición en curso." : "";
  if (!confirm(`¿Eliminar este ${type} de ${formatMoney(movement.amount)}? Esta acción no se puede deshacer.${warning}`)) return;
  const path = isIncome ? "/api/ingresos" : "/api/transferencias";
  try {
    const response = await fetch(path, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || `No fue posible eliminar el ${type}.`);
    if (isEditing) {
      if (isIncome) resetIncomeForm();
      else resetTransferForm();
      (isIncome ? incomeFormMessage : transferFormMessage).textContent = "La edición se canceló porque el movimiento fue eliminado.";
    }
    movementStatus.textContent = `${type[0].toUpperCase()}${type.slice(1)} eliminado correctamente.`;
    await loadExpenses();
    await refreshAccounts();
  } catch (error) {
    movementStatus.textContent = error instanceof Error ? error.message : `No fue posible eliminar el ${type}.`;
  }
}

export async function loadOptions() {
  try {
    adjustmentList.replaceChildren();
    adjustmentStatus.textContent = "Cargando ajustes...";
    const response = await fetch("/api/opciones");
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "No fue posible cargar el formulario.");
    for (const [select, values] of [
      [expenseForm.elements.accountId, data.accounts],
      [expenseForm.elements.categoryId, data.categories],
      [incomeForm.elements.accountId, data.accounts],
      [incomeForm.elements.categoryId, data.incomeCategories],
      [transferForm.elements.sourceAccountId, data.accounts],
      [transferForm.elements.destinationAccountId, data.accounts],
    ]) {
      const selectedValue = select.value;
      const placeholder = select.options[0]?.textContent ?? "Selecciona una opción";
      select.replaceChildren(new Option(placeholder, ""));
      for (const value of values) {
        const option = document.createElement("option");
        option.value = value.id;
        option.textContent = value.name ? displayName(value.name) : "";
        select.append(option);
      }
      if (values.some((value) => String(value.id) === selectedValue)) select.value = selectedValue;
    }
    renderAccounts(data.accounts);
    await loadAdjustments();
    incomeOptionsAvailable = data.incomeCategories.length > 0;
    saveButton.disabled = state.saving || !data.accounts.length || !data.categories.length;
    saveIncomeButton.disabled = savingIncome || !data.accounts.length || !incomeOptionsAvailable;
    if (!data.accounts.length || !data.categories.length) {
      formMessage.textContent = "Para registrar gastos, agrega una cuenta activa en CLP y una categoría de gasto.";
    }
    if (!data.accounts.length || !data.incomeCategories.length) {
      incomeFormMessage.textContent = "Para registrar ingresos, agrega una cuenta activa en CLP y una categoría de ingreso.";
    }
    if (data.accounts.length < 2) {
      transferFormMessage.textContent = "Necesitas al menos dos cuentas activas en CLP para transferir dinero.";
    } else if (transferFormMessage.textContent === "Necesitas al menos dos cuentas activas en CLP para transferir dinero.") {
      transferFormMessage.textContent = "";
    }
    return true;
  } catch (error) {
    formMessage.textContent = error instanceof Error ? error.message : "No fue posible cargar el formulario.";
    return false;
  }
}

accountForm.elements.date.value = todayText;
accountForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (savingAccount) return;
  savingAccount = true;
  const button = accountForm.querySelector("button");
  button.disabled = true;
  accountFormMessage.textContent = "Creando cuenta...";
  try {
    const values = new FormData(accountForm);
    const response = await fetch("/api/cuentas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: values.get("name"), type: values.get("type"),
        amount: values.get("amount"), date: values.get("date") }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "No fue posible crear la cuenta.");
    accountForm.reset();
    accountForm.elements.date.value = todayText;
    const loaded = await loadOptions();
    await refreshDashboard();
    accountFormMessage.textContent = loaded ? "Cuenta creada correctamente."
      : "Cuenta creada, pero no se pudo actualizar la lista. Recarga la página.";
  } catch (error) {
    accountFormMessage.textContent = error instanceof Error ? error.message : "No fue posible crear la cuenta.";
  } finally {
    savingAccount = false;
    button.disabled = false;
  }
});

openingBalanceForm.elements.date.value = todayText;
openingBalanceForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (savingOpeningBalance || !openingBalanceForm.elements.accountId.value) return;
  savingOpeningBalance = true;
  saveOpeningBalanceButton.disabled = true;
  openingBalanceMessage.textContent = "Guardando saldo inicial...";
  try {
    const response = await fetch("/api/cuentas/saldo-inicial", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        accountId: Number(openingBalanceForm.elements.accountId.value),
        amount: openingBalanceForm.elements.amount.value,
        date: openingBalanceForm.elements.date.value,
      }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "No fue posible guardar el saldo inicial.");
    openingBalanceMessage.textContent = "Saldo inicial configurado correctamente.";
    await refreshAccounts();
    await refreshDashboard();
  } catch (error) {
    openingBalanceMessage.textContent = error instanceof Error ? error.message : "No fue posible guardar el saldo inicial.";
  } finally {
    savingOpeningBalance = false;
    saveOpeningBalanceButton.disabled = !accounts.some((account) => !account.openingConfigured);
  }
});

async function loadAdjustments() {
  try {
    const response = await fetch("/api/cuentas/ajustes");
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "No fue posible consultar los ajustes.");
    adjustmentList.replaceChildren();
    for (const adjustment of data.adjustments) {
      const item = document.createElement("li");
      const description = document.createElement("span");
      const remove = document.createElement("button");
      description.textContent = `${adjustment.date.split("-").reverse().join("/")} · ${adjustment.account} · ${formatMoney(adjustment.amount)} · ${adjustment.reason}`;
      remove.type = "button";
      remove.className = "delete-button";
      remove.textContent = "Eliminar";
      remove.setAttribute("aria-label", `Eliminar ajuste ${adjustment.reason} de ${adjustment.account} del ${adjustment.date}`);
      remove.addEventListener("click", async () => {
        if (!confirm("¿Eliminar este ajuste de saldo? Esta acción no se puede deshacer.")) return;
        remove.disabled = true;
        try {
          const result = await fetch("/api/cuentas/ajustes", {
            method: "DELETE", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: adjustment.id }),
          });
          const body = await result.json();
          if (!result.ok) throw new Error(body.error || "No fue posible eliminar el ajuste.");
          await refreshAccounts();
          await refreshDashboard();
          await loadAdjustments();
          adjustmentMessage.textContent = body.message;
        } catch (error) {
          adjustmentStatus.textContent = error instanceof Error ? error.message : "No fue posible eliminar el ajuste.";
          remove.disabled = false;
        }
      });
      item.append(description, remove);
      adjustmentList.append(item);
    }
    adjustmentStatus.textContent = data.adjustments.length ? "" : "No hay ajustes registrados.";
  } catch (error) {
    adjustmentStatus.textContent = error instanceof Error ? error.message : "No fue posible consultar los ajustes.";
  }
}

adjustmentForm.elements.date.value = todayText;
adjustmentForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (savingAdjustment) return;
  savingAdjustment = true;
  saveAdjustmentButton.disabled = true;
  adjustmentMessage.textContent = "Guardando ajuste...";
  try {
    const response = await fetch("/api/cuentas/ajustes", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        accountId: Number(adjustmentForm.elements.accountId.value),
        amount: adjustmentForm.elements.amount.value,
        date: adjustmentForm.elements.date.value,
        reason: adjustmentForm.elements.reason.value,
      }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "No fue posible guardar el ajuste.");
    adjustmentForm.elements.amount.value = "";
    adjustmentForm.elements.reason.value = "";
    await refreshAccounts();
    await refreshDashboard();
    await loadAdjustments();
    adjustmentMessage.textContent = data.message;
  } catch (error) {
    adjustmentMessage.textContent = error instanceof Error ? error.message : "No fue posible guardar el ajuste.";
  } finally {
    savingAdjustment = false;
    saveAdjustmentButton.disabled = !accounts.some((account) => account.openingConfigured);
  }
});

incomeForm.elements.date.value = todayText;
incomeForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (savingIncome) return;
  const values = new FormData(incomeForm);
  const isEditing = editingIncomeId !== null;
  savingIncome = true;
  saveIncomeButton.disabled = true;
  cancelIncomeEditButton.disabled = true;
  incomeFormMessage.textContent = "Guardando ingreso...";
  try {
    let response;
    let data;
    try {
      response = await fetch("/api/ingresos", {
        method: isEditing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          merchant: values.get("merchant"),
          amount: values.get("amount"),
          date: values.get("date"),
          categoryId: Number(values.get("categoryId")),
          accountId: Number(values.get("accountId")),
          ...(isEditing ? { id: editingIncomeId } : {}),
        }),
      });
      data = await response.json();
    } catch {
      throw new Error("No se pudo confirmar el cambio. Consulta los movimientos antes de intentarlo de nuevo.");
    }
    if (!response.ok) throw new Error(data.error || "No fue posible guardar el ingreso.");
    const date = values.get("date");
    resetIncomeForm();
    incomeFormMessage.textContent = isEditing ? "Ingreso actualizado correctamente." : "Ingreso registrado correctamente.";
    selectMovementMonth(date.slice(0, 7));
    await loadExpenses(monthInput.value);
    await refreshAccounts();
  } catch (error) {
    incomeFormMessage.textContent = error instanceof Error ? error.message : "No fue posible guardar el ingreso.";
  } finally {
    savingIncome = false;
    saveIncomeButton.disabled = !accounts.length || !incomeOptionsAvailable;
    cancelIncomeEditButton.disabled = false;
  }
});

cancelIncomeEditButton.addEventListener("click", () => {
  resetIncomeForm();
  incomeFormMessage.textContent = "Edición cancelada.";
});

transferForm.elements.date.value = todayText;
transferForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (savingTransfer) return;
  const values = new FormData(transferForm);
  const isEditing = editingTransferId !== null;
  savingTransfer = true;
  saveTransferButton.disabled = true;
  cancelTransferEditButton.disabled = true;
  transferFormMessage.textContent = "Guardando transferencia...";
  try {
    let response;
    let data;
    try {
      response = await fetch("/api/transferencias", {
        method: isEditing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: values.get("amount"),
          date: values.get("date"),
          sourceAccountId: Number(values.get("sourceAccountId")),
          destinationAccountId: Number(values.get("destinationAccountId")),
          note: values.get("note"),
          ...(isEditing ? { id: editingTransferId } : {}),
        }),
      });
      data = await response.json();
    } catch {
      throw new Error("No se pudo confirmar el cambio. Consulta los movimientos antes de intentarlo de nuevo.");
    }
    if (!response.ok) throw new Error(data.error || "No fue posible guardar la transferencia.");
    const date = values.get("date");
    resetTransferForm();
    transferFormMessage.textContent = isEditing ? "Transferencia actualizada correctamente." : "Transferencia registrada correctamente.";
    selectMovementMonth(date.slice(0, 7));
    await loadExpenses(monthInput.value);
    await refreshAccounts();
  } catch (error) {
    transferFormMessage.textContent = error instanceof Error ? error.message : "No fue posible guardar la transferencia.";
  } finally {
    savingTransfer = false;
    saveTransferButton.disabled = accounts.length < 2;
    cancelTransferEditButton.disabled = false;
  }
});

cancelTransferEditButton.addEventListener("click", () => {
  resetTransferForm();
  transferFormMessage.textContent = "Edición cancelada.";
});
