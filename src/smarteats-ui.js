(() => {
  "use strict";

  const BRIDGE_VERSION = 1;
  const REQUEST_TIMEOUT = 30000;
  const PAGE_SIZE = 8;
  const assetStatus = window.smartEatsAssets || {
    cssLoaded: true,
    cssFailed: false,
  };
  const state = {
    ready: false,
    offlineLimited: false,
    pending: new Map(),
    sequence: 0,
    menu: [],
    customers: [],
    orderItems: [],
    history: [],
    selectedMenuId: null,
    selectedOrderId: null,
    menuPage: 0,
    historyPage: 0,
    vatRate: 0.15,
    dashboardDateIso: "",
    midnightTimer: null,
    restoreFocus: null,
    confirmCallback: null,
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [
    ...root.querySelectorAll(selector),
  ];
  const money = (value) =>
    new Intl.NumberFormat("af-ZA", {
      style: "currency",
      currency: "ZAR",
    })
      .format(Number(value || 0))
      .replace("ZAR", "R");
  const integer = (value) =>
    new Intl.NumberFormat("af-ZA").format(Number(value || 0));

  function textElement(tag, text, className) {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  const fieldRules = {
    itemName: {
      valid: (field) =>
        field.value.trim().length > 0 && field.value.trim().length <= 60,
      message: "Vul ’n itemnaam van hoogstens 60 karakters in.",
    },
    itemCategory: {
      valid: (field) =>
        ["Voorgereg", "Hoofgereg", "Nagereg", "Drankie"].includes(
          field.value,
        ),
      message: "Kies ’n geldige kategorie.",
    },
    itemPrice: {
      valid: (field) => {
        const value = Number(field.value.trim().replace(",", "."));
        return Number.isFinite(value) && value > 0 && value <= 1000000;
      },
      message: "Voer ’n geldige prys groter as R0,00 in.",
    },
    itemStock: {
      valid: (field) =>
        Number.isInteger(Number(field.value)) &&
        Number(field.value) >= 0 &&
        Number(field.value) <= 100000,
      message: "Voorraad moet tussen 0 en 100 000 wees.",
    },
    itemReorder: {
      valid: (field) =>
        Number.isInteger(Number(field.value)) &&
        Number(field.value) >= 0 &&
        Number(field.value) <= 100000,
      message: "Herbestelvlak moet tussen 0 en 100 000 wees.",
    },
    addItemName: {
      valid: (field) =>
        field.value.trim().length > 0 && field.value.trim().length <= 60,
      message: "Vul ’n itemnaam van hoogstens 60 karakters in.",
    },
    addItemCategory: {
      valid: (field) =>
        ["Voorgereg", "Hoofgereg", "Nagereg", "Drankie"].includes(
          field.value,
        ),
      message: "Kies ’n geldige kategorie.",
    },
    addItemPrice: {
      valid: (field) => {
        const value = Number(field.value.trim().replace(",", "."));
        return Number.isFinite(value) && value > 0 && value <= 1000000;
      },
      message: "Voer ’n geldige prys groter as R0,00 in.",
    },
    addItemStock: {
      valid: (field) =>
        Number.isInteger(Number(field.value)) &&
        Number(field.value) >= 0 &&
        Number(field.value) <= 100000,
      message: "Voorraad moet tussen 0 en 100 000 wees.",
    },
    addItemReorder: {
      valid: (field) =>
        Number.isInteger(Number(field.value)) &&
        Number(field.value) >= 0 &&
        Number(field.value) <= 100000,
      message: "Herbestelvlak moet tussen 0 en 100 000 wees.",
    },
    clientName: {
      valid: (field) =>
        field.value.trim().length >= 2 && field.value.trim().length <= 50,
      message: "Die kliëntnaam moet 2 tot 50 karakters bevat.",
    },
    clientPhone: {
      valid: (field) => /^0[6-8][0-9]{8}$/.test(field.value.trim()),
      message:
        "Voer ’n geldige Suid-Afrikaanse selfoonnommer met tien syfers in.",
    },
    clientEmail: {
      valid: (field) => !field.value.trim() || field.checkValidity(),
      message: "Voer ’n geldige e-posadres in of laat die veld leeg.",
    },
    customerSelect: {
      valid: (field) => Number(field.value) > 0,
      message: "Kies ’n aktiewe kliënt uit die lys.",
    },
    orderType: {
      valid: (field) => ["Eet-in", "Wegneem"].includes(field.value),
      message: "Kies Eet-in of Wegneem.",
    },
    tableNumber: {
      valid: (field) =>
        field.disabled ||
        (Number.isInteger(Number(field.value)) &&
          Number(field.value) >= 1 &&
          Number(field.value) <= 40),
      message: "Voer ’n tafelnommer van 1 tot 40 in.",
    },
  };

  const payloadFieldIds = {
    menuForm: {
      name: "itemName",
      category: "itemCategory",
      price: "itemPrice",
      stock: "itemStock",
      reorderLevel: "itemReorder",
    },
    addItemForm: {
      name: "addItemName",
      category: "addItemCategory",
      price: "addItemPrice",
      stock: "addItemStock",
      reorderLevel: "addItemReorder",
    },
    clientForm: {
      name: "clientName",
      phone: "clientPhone",
      email: "clientEmail",
    },
  };

  function ensureFieldError(field, message) {
    const errorId = `${field.id}Error`;
    let error = document.getElementById(errorId);
    if (!error) {
      error = textElement("span", message, "field-error");
      error.id = errorId;
      error.hidden = true;
      field.insertAdjacentElement("afterend", error);
    }
    const describedBy = new Set(
      (field.getAttribute("aria-describedby") || "")
        .split(/\s+/)
        .filter(Boolean),
    );
    describedBy.add(errorId);
    field.setAttribute("aria-describedby", [...describedBy].join(" "));
    return error;
  }

  function updateFieldValidation(field, showMessage = false) {
    const rule = fieldRules[field.id];
    if (!rule) return true;
    const valid = rule.valid(field);
    field.setAttribute("aria-invalid", String(!valid));
    const label = document.querySelector(
      `label[for="${CSS.escape(field.id)}"]`,
    );
    const star = $(".required", label || undefined);
    if (star) {
      star.hidden = valid;
      star.setAttribute("aria-hidden", "true");
    }
    const error = ensureFieldError(field, rule.message);
    error.textContent = rule.message;
    error.hidden = valid || !showMessage;
    return valid;
  }

  function resetFormValidation(form) {
    if (!form) return;
    const summary = $("[data-error-summary]", form);
    if (summary) {
      summary.hidden = true;
      summary.textContent = "";
    }
    $$("input, select, textarea", form).forEach((field) => {
      delete field.dataset.validationTouched;
      updateFieldValidation(field, false);
    });
  }

  function validateForm(form) {
    const invalid = $$("input, select, textarea", form).filter(
      (field) => {
        field.dataset.validationTouched = "true";
        return !updateFieldValidation(field, true);
      },
    );
    invalid[0]?.focus();
    return invalid.length === 0;
  }

  function focusPayloadField(form, payloadField) {
    const fieldId = payloadFieldIds[form?.id]?.[payloadField];
    const field = fieldId ? document.getElementById(fieldId) : null;
    if (!field) return false;
    field.dataset.validationTouched = "true";
    updateFieldValidation(field, true);
    field.focus();
    return true;
  }

  function localDateIso(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function requestId() {
    state.sequence += 1;
    return `ui-${Date.now().toString(36)}-${state.sequence.toString(36)}`;
  }

  function bridgeRequest(action, payload = {}) {
    if (!window.chrome?.webview) {
      return Promise.reject({
        code: "BRUG_ONBESKIKBAAR",
        message: "Die Delphi-brug is nie beskikbaar nie.",
      });
    }
    const id = requestId();
    const message = {
      version: BRIDGE_VERSION,
      requestId: id,
      action,
      payload,
    };
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        state.pending.delete(id);
        reject({
          code: "TYD_VERSTREKE",
          message:
            "Die aksie het te lank geneem. Kontroleer die verbinding en probeer weer.",
        });
      }, REQUEST_TIMEOUT);
      state.pending.set(id, { resolve, reject, timer });
      window.chrome.webview.postMessage(message);
    });
  }

  function onBridgeMessage(event) {
    let response = event.data;
    if (typeof response === "string") {
      try {
        response = JSON.parse(response);
      } catch (error) {
        console.error(
          "[SmartEats UI] Die Delphi-antwoord was nie geldige JSON nie.",
          error,
        );
        return;
      }
    }
    if (
      !response ||
      typeof response.requestId !== "string" ||
      typeof response.ok !== "boolean"
    ) {
      console.error(
        "[SmartEats UI] Die Delphi-antwoord het nie die verwagte kontrak nie.",
      );
      return;
    }
    const pending = state.pending.get(response.requestId);
    if (!pending) return;
    window.clearTimeout(pending.timer);
    state.pending.delete(response.requestId);
    if (response.ok) pending.resolve(response.data || {});
    else
      pending.reject(
        response.error || {
          code: "ONBEKENDE_FOUT",
          message: "Die aksie kon nie voltooi word nie.",
        },
      );
  }

  function showToast(message) {
    const region = $("#toastRegion");
    $("#toastText").textContent = message;
    region.hidden = false;
    window.clearTimeout(showToast.timer);
    showToast.timer = window.setTimeout(() => {
      region.hidden = true;
    }, 4200);
  }

  function openDialog(id, trigger = document.activeElement) {
    const dialog = document.getElementById(id);
    if (!dialog) return;
    state.restoreFocus = trigger instanceof HTMLElement ? trigger : null;
    const form = $("form", dialog);
    if (form && ["addItemDialog", "clientDialog"].includes(id)) {
      form.reset();
      if (id === "addItemDialog") $("#addItemAvailable").checked = true;
      if (id === "clientDialog") $("#clientActive").checked = true;
      resetFormValidation(form);
    }
    dialog.showModal();
    window.setTimeout(() => {
      const focusable = $(
        'input:not([disabled]),select:not([disabled]),button:not([disabled]),[tabindex="0"]',
        dialog,
      );
      focusable?.focus();
    }, 0);
  }

  function closeDialog(dialog) {
    if (!dialog?.open) return;
    const form = $("form", dialog);
    dialog.close();
    if (form && ["addItemDialog", "clientDialog"].includes(dialog.id)) {
      form.reset();
      resetFormValidation(form);
    }
    const target = state.restoreFocus;
    state.restoreFocus = null;
    target?.focus();
  }

  function showMessage(title, message) {
    $("#messageTitle").textContent = title;
    $("#messageText").textContent = message;
    openDialog("messageDialog");
  }

  function showError(error, form = null) {
    const message =
      error?.message || "Die aksie kon nie voltooi word nie.";
    if (form) {
      const summary = $("[data-error-summary]", form);
      if (summary) {
        summary.textContent = message;
        summary.hidden = false;
        summary.focus();
      }
      if (error?.field) {
        focusPayloadField(form, error.field);
      }
    } else {
      showMessage("Aksie kon nie voltooi word nie", message);
    }
  }

  function setBusy(button, busy, busyText = "Werk veilig…") {
    if (!button) return;
    if (busy) {
      button.dataset.originalText = button.textContent;
      button.disabled = true;
      button.textContent = busyText;
    } else {
      button.disabled =
        state.offlineLimited && button.hasAttribute("data-write-action");
      button.textContent =
        button.dataset.originalText || button.textContent;
      delete button.dataset.originalText;
    }
  }

  function setOfflineLimited(
    reason = "Die afgeleë koppelvlakbates kon nie volledig laai nie.",
  ) {
    state.offlineLimited = true;
    document.body.classList.add("offline-limited");
    const banner = $("#offlineBanner");
    banner.textContent =
      `${reason} Skryfaksies is gedeaktiveer om u data te beskerm. ` +
      "Kontroleer die internetverbinding en begin SmartEats weer.";
    banner.hidden = false;
    $$("[data-write-action]").forEach((button) => {
      button.disabled = true;
      button.title = "Nie beskikbaar in veilige noodmodus nie";
    });
  }

  function showView(name) {
    $$("[data-view]").forEach((view) => {
      view.hidden = view.dataset.view !== name;
    });
    $$("[data-view-button]").forEach((button) => {
      if (button.dataset.viewButton === name)
        button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    $(`[data-view="${name}"] h1`)?.focus();
    if (name === "dashboard" && state.ready) refreshDashboard();
    if (name === "orders" && state.ready) loadOrderOptions();
    if (name === "history" && state.ready) loadHistory();
  }

  function renderDashboard(data) {
    if (!data) return;
    state.dashboardDateIso = String(data.dateIso || "");
    const isoParts = String(data.dateIso || "").split("-");
    const monthNames = [
      "JAN",
      "FEB",
      "MRT",
      "APR",
      "MEI",
      "JUN",
      "JUL",
      "AUG",
      "SEP",
      "OKT",
      "NOV",
      "DES",
    ];
    const displayParts = String(data.dateDisplay || "").split(",");
    $("#todayWeekday").textContent = displayParts[0] || "";
    $("#todayDisplay").textContent =
      isoParts.length === 3
        ? `${isoParts[2]} ${monthNames[Number(isoParts[1]) - 1] || ""} ${isoParts[0]}`
        : data.dateDisplay || data.dateIso || "";
    $("#ordersToday").textContent = integer(data.ordersToday);
    $("#revenueToday").textContent = money(data.revenueToday);
    $("#lowStockCount").textContent = integer(data.lowStockCount);
    const list = $("#lowStockItems");
    list.replaceChildren();
    const items = Array.isArray(data.lowStockItems)
      ? data.lowStockItems
      : [];
    if (!items.length) {
      const empty = textElement(
        "div",
        "Geen beskikbare items is tans op of onder die herbestelvlak nie.",
        "empty-state centered-empty-state",
      );
      list.append(empty);
      return;
    }
    items.forEach((item) => {
      const row = document.createElement("div");
      row.className = "stock-row";
      const copy = document.createElement("span");
      copy.append(textElement("strong", item.name));
      copy.append(
        textElement(
          "small",
          `${item.category} · herbestel by ${item.reorderLevel}`,
        ),
      );
      row.append(
        copy,
        textElement("span", `${item.stock} oor`, "stock-level"),
      );
      list.append(row);
    });
  }

  function renderPager(kind, count) {
    const container = $(`[data-pager="${kind}"]`);
    if (!container) return;
    const deleteButton = kind === "history" ? $("#deleteOrder") : null;
    container.replaceChildren();
    const pageKey = kind === "menu" ? "menuPage" : "historyPage";
    const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
    state[pageKey] = Math.min(state[pageKey], pages - 1);
    [
      ["first", "|‹ Eerste"],
      ["previous", "‹ Vorige"],
      ["next", "Volgende ›"],
      ["last", "Laaste ›|"],
    ].forEach(([direction, label]) => {
      const button = textElement("button", label, "button small");
      button.type = "button";
      button.disabled = pages <= 1;
      button.addEventListener("click", () => {
        if (direction === "first") state[pageKey] = 0;
        if (direction === "previous")
          state[pageKey] = Math.max(0, state[pageKey] - 1);
        if (direction === "next")
          state[pageKey] = Math.min(pages - 1, state[pageKey] + 1);
        if (direction === "last") state[pageKey] = pages - 1;
        kind === "menu" ? renderMenu() : renderHistory();
      });
      container.append(button);
    });
    if (deleteButton) container.append(deleteButton);
  }

  function renderMenu() {
    const rows = $("#menuRows");
    rows.replaceChildren();
    const start = state.menuPage * PAGE_SIZE;
    state.menu.slice(start, start + PAGE_SIZE).forEach((item) => {
      const row = document.createElement("tr");
      row.tabIndex = 0;
      row.dataset.id = String(item.id);
      row.setAttribute(
        "aria-selected",
        String(item.id === state.selectedMenuId),
      );
      [
        item.id,
        item.name,
        item.category,
        money(item.price),
        item.stock,
        item.reorderLevel,
        item.available ? "Ja" : "Nee",
      ].forEach((value, index) => {
        const cell = textElement(
          "td",
          String(value),
          [0, 3, 4, 5].includes(index) ? "data" : "",
        );
        row.append(cell);
      });
      const select = () => selectMenuItem(item.id);
      row.addEventListener("click", select);
      row.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          select();
        }
      });
      rows.append(row);
    });
    $("#menuEmpty").hidden = state.menu.length !== 0;
    $("#menuStatus").textContent =
      `${state.menu.length} item${state.menu.length === 1 ? "" : "s"} · bladsy ${state.menuPage + 1} van ${Math.max(1, Math.ceil(state.menu.length / PAGE_SIZE))}`;
    renderPager("menu", state.menu.length);
  }

  function selectMenuItem(id) {
    const item = state.menu.find((candidate) => candidate.id === id);
    if (!item) return;
    state.selectedMenuId = id;
    $("#itemId").value = String(item.id);
    $("#itemName").value = item.name;
    $("#itemCategory").value = item.category;
    $("#itemPrice").value = Number(item.price)
      .toFixed(2)
      .replace(".", ",");
    $("#itemStock").value = String(item.stock);
    $("#itemReorder").value = String(item.reorderLevel);
    $("#itemAvailable").checked = Boolean(item.available);
    $("#editMenuTitle").textContent = `Wysig ${item.name}`;
    resetFormValidation($("#menuForm"));
    renderMenu();
  }

  function renderCustomers(selectedId = null) {
    const select = $("#customerSelect");
    select.replaceChildren(new Option("Kies ’n aktiewe kliënt", ""));
    state.customers.forEach((customer) => {
      select.add(
        new Option(
          `${customer.name} · ${integer(customer.loyaltyPoints)} punte`,
          String(customer.id),
        ),
      );
    });
    if (selectedId) select.value = String(selectedId);
  }

  function renderOrderItems() {
    const list = $("#orderItems");
    list.replaceChildren();
    state.orderItems.forEach((item) => {
      const line = document.createElement("label");
      line.className = "item-line";
      line.dataset.itemId = String(item.id);
      const box = document.createElement("input");
      box.type = "checkbox";
      box.dataset.price = String(item.price);
      const copy = document.createElement("span");
      copy.append(textElement("span", item.name, "item-name"));
      copy.append(
        textElement(
          "span",
          `${money(item.price)} · ${item.stock} beskikbaar`,
          "item-meta",
        ),
      );
      const quantity = document.createElement("input");
      quantity.className = "qty";
      quantity.type = "number";
      quantity.min = "1";
      quantity.max = String(item.stock);
      quantity.value = "1";
      quantity.disabled = true;
      quantity.setAttribute("aria-label", `Hoeveelheid ${item.name}`);
      box.addEventListener("change", () => {
        quantity.disabled = !box.checked;
        updateOrderTotals();
      });
      quantity.addEventListener("input", updateOrderTotals);
      line.append(box, copy, quantity);
      list.append(line);
    });
    $("#orderItemCount").textContent =
      `${state.orderItems.length} verkoopbaar`;
    $("#orderItemsEmpty").hidden = state.orderItems.length !== 0;
    list.hidden = state.orderItems.length === 0;
    updateOrderTotals();
  }

  function orderLines() {
    return $$("#orderItems .item-line")
      .filter((line) => $('input[type="checkbox"]', line).checked)
      .map((line) => ({
        itemId: Number(line.dataset.itemId),
        quantity: Number($(".qty", line).value),
      }));
  }

  function updateOrderTotals() {
    let subtotal = 0;
    $$("#orderItems .item-line").forEach((line) => {
      const box = $('input[type="checkbox"]', line);
      if (box.checked)
        subtotal +=
          Number(box.dataset.price) * Number($(".qty", line).value || 0);
    });
    const vat = Math.round(subtotal * state.vatRate * 100) / 100;
    $("#subtotal").textContent = money(subtotal);
    $("#vat").textContent = money(vat);
    $("#total").textContent = money(subtotal + vat);
  }

  function clearOrder() {
    $("#customerSelect").value = "";
    $("#orderType").value = "";
    $("#tableNumber").disabled = true;
    $("#tableNumber").value = "1";
    $$("#orderItems .item-line").forEach((line) => {
      $('input[type="checkbox"]', line).checked = false;
      $(".qty", line).value = "1";
      $(".qty", line).disabled = true;
    });
    updateFieldValidation($("#customerSelect"), false);
    updateFieldValidation($("#orderType"), false);
    updateFieldValidation($("#tableNumber"), false);
    updateOrderTotals();
  }

  function renderHistory() {
    const rows = $("#historyRows");
    rows.replaceChildren();
    const start = state.historyPage * PAGE_SIZE;
    state.history.slice(start, start + PAGE_SIZE).forEach((order) => {
      const row = document.createElement("tr");
      row.tabIndex = 0;
      row.dataset.id = String(order.id);
      row.setAttribute(
        "aria-selected",
        String(order.id === state.selectedOrderId),
      );
      [
        order.id,
        order.dateTime,
        order.customer,
        order.type,
        order.tableNumber ?? "—",
        money(order.subtotal),
        money(order.vat),
        money(order.total),
        order.status,
      ].forEach((value, index) => {
        row.append(
          textElement(
            "td",
            String(value),
            [0, 4, 5, 6, 7].includes(index) ? "data" : "",
          ),
        );
      });
      const select = () => {
        state.selectedOrderId = order.id;
        renderHistory();
      };
      row.addEventListener("click", select);
      row.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          select();
        }
      });
      rows.append(row);
    });
    $("#historyEmpty").hidden = state.history.length !== 0;
    $("#historyStatus").textContent =
      `${state.history.length} bestelling${state.history.length === 1 ? "" : "s"} · bladsy ${state.historyPage + 1} van ${Math.max(1, Math.ceil(state.history.length / PAGE_SIZE))}`;
    renderPager("history", state.history.length);
  }

  function renderReport(data) {
    const hasData = Boolean(data.hasData);
    $("#reportData").hidden = !hasData;
    $("#reportEmpty").hidden = hasData;
    if (!hasData) {
      $("#reportEmpty").replaceChildren(
        textElement(
          "strong",
          data.message || "Geen verkope is vir hierdie datum gevind nie.",
        ),
        textElement(
          "span",
          "Neem eers ’n bestelling of kies ’n ander datum.",
        ),
      );
      return;
    }
    $("#reportDateDisplay").textContent =
      `DAAGLIKSE VERKOOPSVERSLAG · ${data.dateDisplay}`;
    $("#reportFile").textContent = data.fileName
      ? `Geskryf as ${data.fileName}`
      : "";
    const rows = $("#reportRows");
    rows.replaceChildren();
    data.items.forEach((item) => {
      const row = document.createElement("tr");
      row.append(
        textElement("td", item.name),
        textElement("td", integer(item.quantity), "data"),
        textElement("td", money(item.revenue), "data"),
      );
      rows.append(row);
    });
    $("#reportTotal").replaceChildren(
      textElement("strong", "Totale itemomset"),
      textElement("span", money(data.totalRevenue), "data"),
    );
  }

  function applyData(data) {
    if (data.dashboard) renderDashboard(data.dashboard);
    if (Array.isArray(data.menu)) {
      state.menu = data.menu;
      renderMenu();
    }
    if (Array.isArray(data.customers)) {
      state.customers = data.customers;
      renderCustomers(data.customerId);
    }
    if (Array.isArray(data.orderItems)) {
      state.orderItems = data.orderItems;
      renderOrderItems();
    }
    if (Array.isArray(data.history)) {
      state.history = data.history;
      renderHistory();
    }
  }

  async function refreshDashboard() {
    const button = $("#refreshDashboard");
    setBusy(button, true, "…");
    try {
      applyData(await bridgeRequest("dashboard.refresh"));
    } catch (error) {
      showError(error);
    } finally {
      setBusy(button, false);
    }
  }

  function scheduleDashboardDayBoundary() {
    window.clearTimeout(state.midnightTimer);
    const now = new Date();
    const nextDay = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
      0,
      0,
      1,
    );
    state.midnightTimer = window.setTimeout(
      async () => {
        $("#reportDate").value = localDateIso();
        if (state.ready) await refreshDashboard();
        scheduleDashboardDayBoundary();
      },
      Math.max(1000, nextDay.getTime() - now.getTime()),
    );
  }

  function refreshAfterDayChange() {
    if (
      state.ready &&
      state.dashboardDateIso &&
      state.dashboardDateIso !== localDateIso()
    ) {
      refreshDashboard();
    }
  }

  async function loadMenu() {
    try {
      const data = await bridgeRequest("menu.load", {
        search: $("#menuSearch").value,
        sort: $("#menuSort").value,
      });
      state.menuPage = 0;
      applyData(data);
    } catch (error) {
      showError(error);
    }
  }

  async function loadOrderOptions() {
    try {
      applyData(await bridgeRequest("orders.load"));
    } catch (error) {
      showError(error);
    }
  }

  async function loadHistory() {
    try {
      const data = await bridgeRequest("history.load", {
        search: $("#historySearch").value,
        sort: $("#historySort").value,
      });
      state.historyPage = 0;
      applyData(data);
    } catch (error) {
      showError(error);
    }
  }

  function menuPayload(prefix = "") {
    const ids =
      prefix === "add"
        ? {
            name: "addItemName",
            category: "addItemCategory",
            price: "addItemPrice",
            stock: "addItemStock",
            reorder: "addItemReorder",
            available: "addItemAvailable",
          }
        : {
            name: "itemName",
            category: "itemCategory",
            price: "itemPrice",
            stock: "itemStock",
            reorder: "itemReorder",
            available: "itemAvailable",
          };
    return {
      name: document.getElementById(ids.name).value.trim(),
      category: document.getElementById(ids.category).value,
      price: Number(
        document.getElementById(ids.price).value.trim().replace(",", "."),
      ),
      stock: Number(document.getElementById(ids.stock).value),
      reorderLevel: Number(document.getElementById(ids.reorder).value),
      available: document.getElementById(ids.available).checked,
    };
  }

  function validateMenuPayload(form) {
    if (validateForm(form)) return true;
    showError(
      { message: "Vul al die verpligte velde met geldige waardes in." },
      form,
    );
    return false;
  }

  function confirmAction(title, message, callback, trigger) {
    $("#confirmTitle").textContent = title;
    $("#confirmMessage").textContent = message;
    state.confirmCallback = callback;
    openDialog("confirmDialog", trigger);
  }

  function debounce(callback, delay = 300) {
    let timer;
    return (...args) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => callback(...args), delay);
    };
  }

  function bindEvents() {
    if (document.documentElement.dataset.smarteatsUiBound === "true") {
      console.warn("[SmartEats UI] Dubbele gebeurtenisregistrasie is verhoed.");
      return false;
    }
    document.documentElement.dataset.smarteatsUiBound = "true";
    window.chrome?.webview?.addEventListener("message", onBridgeMessage);
    $$("[data-view-button]").forEach((button) =>
      button.addEventListener("click", () =>
        showView(button.dataset.viewButton),
      ),
    );
    $$("[data-go-view]").forEach((button) =>
      button.addEventListener("click", () =>
        showView(button.dataset.goView),
      ),
    );
    $$("[data-open-dialog]").forEach((button) =>
      button.addEventListener("click", () =>
        openDialog(button.dataset.openDialog, button),
      ),
    );
    $$("[data-close-dialog]").forEach((button) =>
      button.addEventListener("click", () =>
        closeDialog(button.closest("dialog")),
      ),
    );
    $$("dialog").forEach((dialog) =>
      dialog.addEventListener("cancel", (event) => {
        event.preventDefault();
        closeDialog(dialog);
      }),
    );
    Object.keys(fieldRules).forEach((id) => {
      const field = document.getElementById(id);
      if (!field) return;
      if (field.required) field.setAttribute("aria-required", "true");
      const revalidate = () => {
        field.dataset.validationTouched = "true";
        updateFieldValidation(field, true);
      };
      field.addEventListener("input", revalidate);
      field.addEventListener("change", revalidate);
    });
    $("#refreshDashboard").addEventListener("click", refreshDashboard);
    $("#menuSearch").addEventListener("input", debounce(loadMenu));
    $("#menuSort").addEventListener("change", loadMenu);
    $("#historySearch").addEventListener("input", debounce(loadHistory));
    $("#historySort").addEventListener("change", loadHistory);
    $("#clearHistorySearch").addEventListener("click", () => {
      $("#historySearch").value = "";
      loadHistory();
    });
    $("#orderType").addEventListener("change", () => {
      $("#tableNumber").disabled = $("#orderType").value !== "Eet-in";
      updateFieldValidation($("#tableNumber"), true);
    });
    $("#clearOrder").addEventListener("click", () => {
      clearOrder();
      showToast("Die ongestoorde bestelling is skoongemaak.");
    });

    $("#menuForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const payload = menuPayload("");
      payload.itemId = Number($("#itemId").value);
      if (!payload.itemId)
        return showError(
          { message: "Kies eers die item wat jy wil wysig." },
          form,
        );
      if (!validateMenuPayload(form)) return;
      const button = event.submitter;
      setBusy(button, true);
      try {
        const data = await bridgeRequest("menu.update", payload);
        applyData(data);
        showToast(data.message);
      } catch (error) {
        showError(error, form);
      } finally {
        setBusy(button, false);
      }
    });

    $("#addItemForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const payload = menuPayload("add");
      if (!validateMenuPayload(form)) return;
      const button = event.submitter;
      setBusy(button, true);
      try {
        const data = await bridgeRequest("menu.create", payload);
        applyData(data);
        closeDialog($("#addItemDialog"));
        selectMenuItem(data.itemId);
        showToast(data.message);
      } catch (error) {
        showError(error, form);
      } finally {
        setBusy(button, false);
      }
    });

    $("#deleteItem").addEventListener("click", (event) => {
      const item = state.menu.find(
        (candidate) => candidate.id === state.selectedMenuId,
      );
      if (!item)
        return showError({ message: "Kies eers ’n spyskaartitem." });
      confirmAction(
        "Verwyder spyskaartitem?",
        `“${item.name}” sal permanent verwyder word.`,
        async () => {
          const data = await bridgeRequest("menu.confirmDelete", {
            itemId: item.id,
            confirmed: true,
          });
          state.selectedMenuId = null;
          applyData(data);
          showToast(data.message);
        },
        event.currentTarget,
      );
    });

    $("#clientForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const payload = {
        name: $("#clientName").value.trim(),
        phone: $("#clientPhone").value.trim(),
        email: $("#clientEmail").value.trim(),
        active: $("#clientActive").checked,
      };
      if (!validateForm(form)) {
        return showError(
          {
            message:
              "Vul ’n naam, geldige Suid-Afrikaanse selfoonnommer en opsionele geldige e-posadres in.",
          },
          form,
        );
      }
      const button = event.submitter;
      setBusy(button, true);
      try {
        const data = await bridgeRequest("clients.create", payload);
        applyData(data);
        renderCustomers(data.customerId);
        closeDialog($("#clientDialog"));
        showToast(data.message);
      } catch (error) {
        showError(error, form);
      } finally {
        setBusy(button, false);
      }
    });

    $("#saveOrder").addEventListener("click", async (event) => {
      const button = event.currentTarget;
      const customerId = Number($("#customerSelect").value);
      const type = $("#orderType").value;
      const tableNumber = Number($("#tableNumber").value);
      const lines = orderLines();
      if (!customerId) {
        updateFieldValidation($("#customerSelect"), true);
        $("#customerSelect").focus();
        return showError({
          message: "Kies ’n aktiewe kliënt uit die lys.",
        });
      }
      if (!type) {
        updateFieldValidation($("#orderType"), true);
        $("#orderType").focus();
        return showError({ message: "Kies Eet-in of Wegneem." });
      }
      if (
        type === "Eet-in" &&
        (!Number.isInteger(tableNumber) ||
          tableNumber < 1 ||
          tableNumber > 40)
      ) {
        updateFieldValidation($("#tableNumber"), true);
        $("#tableNumber").focus();
        return showError({
          message: "Voer ’n tafelnommer van 1 tot 40 in.",
        });
      }
      if (!lines.length)
        return showError({
          message: "Kies minstens een beskikbare item.",
        });
      if (
        lines.some(
          (line) => !Number.isInteger(line.quantity) || line.quantity < 1,
        )
      )
        return showError({
          message: "Elke gekose hoeveelheid moet minstens 1 wees.",
        });
      setBusy(button, true, "Stoor veilig…");
      try {
        const data = await bridgeRequest("orders.create", {
          customerId,
          orderType: type,
          tableNumber: type === "Eet-in" ? tableNumber : 0,
          lines,
        });
        applyData(data);
        clearOrder();
        showToast(data.warning || data.message);
      } catch (error) {
        showError(error);
      } finally {
        setBusy(button, false);
      }
    });

    $("#deleteOrder").addEventListener("click", (event) => {
      const order = state.history.find(
        (candidate) => candidate.id === state.selectedOrderId,
      );
      if (!order)
        return showError({
          message: "Kies eers ’n bestelling in die geskiedenis.",
        });
      confirmAction(
        `Verwyder bestelling #${order.id}?`,
        "Die bestelling en lyne word verwyder; voorraad en lojaliteitspunte word in dieselfde transaksie herstel.",
        async () => {
          const data = await bridgeRequest("history.confirmDelete", {
            orderId: order.id,
            confirmed: true,
          });
          state.selectedOrderId = null;
          applyData(data);
          showToast(data.message);
        },
        event.currentTarget,
      );
    });

    $("#confirmAction").addEventListener("click", async (event) => {
      const button = event.currentTarget;
      const callback = state.confirmCallback;
      if (!callback) return closeDialog($("#confirmDialog"));
      setBusy(button, true);
      try {
        await callback();
        closeDialog($("#confirmDialog"));
      } catch (error) {
        closeDialog($("#confirmDialog"));
        showError(error);
      } finally {
        state.confirmCallback = null;
        setBusy(button, false);
      }
    });

    $("#generateReport").addEventListener("click", async (event) => {
      const button = event.currentTarget;
      const date = $("#reportDate").value;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
        return showError({ message: "Kies ’n geldige verslagdatum." });
      setBusy(button, true, "Genereer…");
      try {
        const data = await bridgeRequest("reports.generateDaily", {
          date,
        });
        renderReport(data);
        showToast(data.message);
      } catch (error) {
        showError(error);
      } finally {
        setBusy(button, false);
      }
    });

    $("#confirmExit").addEventListener("click", async (event) => {
      const button = event.currentTarget;
      setBusy(button, true, "Sluit…");
      try {
        await bridgeRequest("app.requestExit", { confirmed: true });
      } catch (error) {
        setBusy(button, false);
        showError(error);
      }
    });

    document.addEventListener("keydown", (event) => {
      if (!event.altKey) return;
      const key = event.key.toLocaleLowerCase("af-ZA");
      const views = { s: "menu", b: "orders", d: "report" };
      if (views[key]) {
        event.preventDefault();
        showView(views[key]);
      }
      if (key === "v") {
        event.preventDefault();
        openDialog("exitDialog", document.activeElement);
      }
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") refreshAfterDayChange();
    });
    window.addEventListener("focus", refreshAfterDayChange);
    return true;
  }

  async function initialize() {
    if (!bindEvents()) return;
    $("#reportDate").value = localDateIso();
    Object.keys(fieldRules).forEach((id) =>
      updateFieldValidation(document.getElementById(id), false),
    );
    if (!assetStatus.cssLoaded && !assetStatus.cssFailed) {
      await new Promise((resolve) => {
        const started = Date.now();
        const check = () => {
          if (
            assetStatus.cssLoaded ||
            assetStatus.cssFailed ||
            Date.now() - started >= 5000
          )
            resolve();
          else window.setTimeout(check, 50);
        };
        check();
      });
    }
    if (!assetStatus.cssLoaded) {
      setOfflineLimited("Die produksie-stylblad kon nie afgelaai word nie.");
    }
    try {
      const data = await bridgeRequest("app.initialize", {});
      state.ready = true;
      state.vatRate = Number(data.vatRate || 0.15);
      $("#connectionText").textContent = data.databaseConnected
        ? "Access gekoppel · brug v1"
        : "Access nie gekoppel nie";
      applyData(data);
      scheduleDashboardDayBoundary();
    } catch (error) {
      $("#connectionText").textContent = "Brugfout";
      showError(error);
    }
  }

  function start() {
    initialize().catch((error) => {
      console.error("[SmartEats UI] Die koppelvlak kon nie begin nie.", error);
      const failure = document.getElementById("assetFailure");
      if (failure) {
        failure.hidden = false;
        failure.querySelector("strong").textContent =
          "Die SmartEats-koppelvlak kon nie begin nie";
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
