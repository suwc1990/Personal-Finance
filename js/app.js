/* MoneyTrail — local-only income/expense/budget tracker
   All data lives in localStorage under key "moneytrail_data".
   No build step, no server: just open index.html in a browser. */

(function () {
  "use strict";

  const STORAGE_KEY = "moneytrail_data";

  const DEFAULT_COLORS = [
    "#7c5cff", "#ff5c8a", "#22c08a", "#ffb648", "#5c8aff",
    "#ff5c6c", "#00c2d1", "#c05cff", "#ff9f5c", "#3ecf8e"
  ];

  const DEFAULT_CATEGORIES = [
    { name: "Salary", type: "income", color: "#22c08a", icon: "💰" },
    { name: "Freelance", type: "income", color: "#3ecf8e", icon: "🧑‍💻" },
    { name: "Gifts", type: "income", color: "#5c8aff", icon: "🎁" },
    { name: "Other Income", type: "income", color: "#00c2d1", icon: "➕" },

    { name: "Groceries", type: "expense", color: "#ff5c6c", icon: "🛒" },
    { name: "Dining Out", type: "expense", color: "#ff9f5c", icon: "🍔" },
    { name: "Rent", type: "expense", color: "#7c5cff", icon: "🏠" },
    { name: "Transport", type: "expense", color: "#5c8aff", icon: "🚗" },
    { name: "Utilities", type: "expense", color: "#ffb648", icon: "💡" },
    { name: "Entertainment", type: "expense", color: "#c05cff", icon: "🎬" },
    { name: "Shopping", type: "expense", color: "#ff5c8a", icon: "🛍️" },
    { name: "Health", type: "expense", color: "#00c2d1", icon: "💊" },
    { name: "Other Expense", type: "expense", color: "#767793", icon: "❓" }
  ];

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function todayISO() {
    return new Date().toISOString().slice(0, 10);
  }

  const DEFAULT_PAYMENT_METHODS = ["UOB Grab", "T1", "First Choice", "PromptPay / Cash"];

  function defaultData() {
    const cats = DEFAULT_CATEGORIES.map((c) => ({ id: uid(), ...c }));
    return {
      version: 1,
      settings: { currency: "฿", monthStart: "1", theme: "purple" },
      accounts: DEFAULT_PAYMENT_METHODS.map((name) => ({ id: uid(), name, balance: 0 })),
      categories: cats,
      budgets: [],
      transactions: []
    };
  }

  function ensureDefaultPaymentMethods(data) {
    DEFAULT_PAYMENT_METHODS.forEach((name) => {
      if (!data.accounts.some((a) => a.name === name)) {
        data.accounts.push({ id: uid(), name, balance: 0 });
      }
    });
  }

  // Older saves stored one global budget per category with no month.
  // Treat those as belonging to the current month so they aren't lost.
  function ensureBudgetMonths(data) {
    const mk = monthKey(new Date());
    data.budgets.forEach((b) => {
      if (!b.month) b.month = mk;
    });
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultData();
      const parsed = JSON.parse(raw);
      if (!parsed.categories || !parsed.transactions) return defaultData();
      ensureDefaultPaymentMethods(parsed);
      ensureBudgetMonths(parsed);
      return parsed;
    } catch (e) {
      console.error("Failed to load data, resetting.", e);
      return defaultData();
    }
  }

  function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  let state = load();

  // ---------- Helpers ----------
  function fmtMoney(n) {
    const sign = n < 0 ? "-" : "";
    return sign + state.settings.currency + Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function catById(id) {
    return state.categories.find((c) => c.id === id);
  }

  function accById(id) {
    return state.accounts.find((a) => a.id === id);
  }

  function monthLabel(d) {
    return d.toLocaleString(undefined, { month: "long", year: "numeric" });
  }

  function monthKey(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
  }

  function txnMonthKey(txn) {
    return txn.date.slice(0, 7);
  }

  // Shifts a "YYYY-MM-DD" date one calendar month forward, clamping to the
  // target month's last day (e.g. Jan 31 -> Feb 28/29).
  function addOneMonthDate(dateStr) {
    const [y, m, d] = dateStr.split("-").map(Number);
    let ny = y, nm = m + 1;
    if (nm > 12) { nm = 1; ny = y + 1; }
    const lastDay = new Date(ny, nm, 0).getDate();
    const day = Math.min(d, lastDay);
    return ny + "-" + String(nm).padStart(2, "0") + "-" + String(day).padStart(2, "0");
  }

  function showToast(msg) {
    const t = document.getElementById("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => t.classList.remove("show"), 2200);
  }

  function openModal(id) { document.getElementById(id).classList.add("active"); }
  function closeModal(id) { document.getElementById(id).classList.remove("active"); }

  // ---------- Navigation ----------
  const views = ["dashboard", "transactions", "budgets", "categories", "reports", "settings"];

  function switchView(name) {
    views.forEach((v) => {
      document.getElementById("view-" + v).classList.toggle("active", v === name);
    });
    document.querySelectorAll(".nav-item").forEach((el) => {
      el.classList.toggle("active", el.dataset.view === name);
    });
    if (name === "dashboard") renderDashboard();
    if (name === "transactions") renderTransactions();
    if (name === "budgets") renderBudgets();
    if (name === "categories") renderCategories();
    if (name === "reports") renderReports();
    if (name === "settings") renderSettings();
  }

  document.querySelectorAll(".nav-item").forEach((el) => {
    el.addEventListener("click", () => switchView(el.dataset.view));
  });
  document.querySelectorAll("[data-view-link]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      switchView(el.dataset.viewLink);
    });
  });

  document.querySelectorAll(".modal-close").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.close));
  });
  document.querySelectorAll(".modal-overlay").forEach((ov) => {
    ov.addEventListener("click", (e) => {
      if (e.target === ov) ov.classList.remove("active");
    });
  });

  // ---------- Dashboard / Reports / Budgets month state ----------
  let dashMonth = new Date();
  let repMonth = new Date();
  let budgetMonth = new Date();

  document.getElementById("dash-prev-month").addEventListener("click", () => {
    dashMonth.setMonth(dashMonth.getMonth() - 1);
    renderDashboard();
  });
  document.getElementById("dash-next-month").addEventListener("click", () => {
    dashMonth.setMonth(dashMonth.getMonth() + 1);
    renderDashboard();
  });
  document.getElementById("rep-prev-month").addEventListener("click", () => {
    repMonth.setMonth(repMonth.getMonth() - 1);
    renderReports();
  });
  document.getElementById("rep-next-month").addEventListener("click", () => {
    repMonth.setMonth(repMonth.getMonth() + 1);
    renderReports();
  });
  document.getElementById("budget-prev-month").addEventListener("click", () => {
    budgetMonth.setMonth(budgetMonth.getMonth() - 1);
    renderBudgets();
  });
  document.getElementById("budget-next-month").addEventListener("click", () => {
    budgetMonth.setMonth(budgetMonth.getMonth() + 1);
    renderBudgets();
  });

  // ============================================================
  // DASHBOARD
  // ============================================================
  function renderDashboard() {
    document.getElementById("dash-month-label").textContent = monthLabel(dashMonth);
    const mk = monthKey(dashMonth);
    const txns = state.transactions.filter((t) => txnMonthKey(t) === mk);

    const income = txns.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
    const expense = txns.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);
    const net = income - expense;
    const rate = income > 0 ? Math.round((net / income) * 100) : 0;

    document.getElementById("dash-stat-cards").innerHTML = `
      <div class="stat-card income"><div class="label">Income</div><div class="value">${fmtMoney(income)}</div></div>
      <div class="stat-card expense"><div class="label">Expense</div><div class="value">${fmtMoney(expense)}</div></div>
      <div class="stat-card net"><div class="label">Net</div><div class="value">${fmtMoney(net)}</div></div>
      <div class="stat-card rate"><div class="label">Savings Rate</div><div class="value">${rate}%</div></div>
    `;

    renderBudgetList(document.getElementById("dash-budgets"), mk, true);
    renderDonut(document.getElementById("dash-donut"), txns);

    const recent = [...txns].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)).slice(0, 6);
    const list = document.getElementById("dash-recent");
    if (recent.length === 0) {
      list.innerHTML = `<p class="empty-state">No transactions this month yet.</p>`;
    } else {
      list.innerHTML = recent.map(txnRowHtml).join("");
    }
  }

  function txnRowHtml(t) {
    const c = catById(t.categoryId) || { name: "Uncategorized", color: "#999", icon: "❓" };
    const cls = t.type === "income" ? "amount-pos" : "amount-neg";
    const sign = t.type === "income" ? "+" : "-";
    return `
      <div class="txn-row">
        <div class="txn-row-left">
          <div class="cat-swatch" style="background:${c.color}">${c.icon || ""}</div>
          <div>
            <div class="txn-row-desc">${t.carriedFrom ? '<span title="Carried forward from last month">↻</span> ' : ""}${escapeHtml(t.description || c.name)}</div>
            <div class="txn-row-date">${t.date} · ${c.name}</div>
          </div>
        </div>
        <div class="${cls}">${sign}${fmtMoney(Math.abs(t.amount))}</div>
      </div>
    `;
  }

  function renderBudgetList(container, mk, compact) {
    const monthBudgets = state.budgets.filter((b) => b.month === mk);
    if (monthBudgets.length === 0) {
      container.innerHTML = `<p class="budget-empty">No budgets set for this month. Go to Budgets to add one.</p>`;
      return;
    }
    const items = monthBudgets.map((b) => {
      const c = catById(b.categoryId);
      if (!c) return "";
      const spent = state.transactions
        .filter((t) => t.type === "expense" && t.categoryId === b.categoryId && txnMonthKey(t) === mk)
        .reduce((s, t) => s + t.amount, 0);
      const pct = b.amount > 0 ? Math.min(100, Math.round((spent / b.amount) * 100)) : 0;
      const over = spent > b.amount;
      const barColor = over ? "var(--expense)" : pct >= 80 ? "var(--warn)" : c.color;
      return `
        <div class="budget-item">
          <div class="budget-top">
            <span>${c.icon || ""} ${c.name}</span>
            <span>${fmtMoney(spent)} / ${fmtMoney(b.amount)}</span>
          </div>
          <div class="budget-bar-bg"><div class="budget-bar-fill" style="width:${pct}%;background:${barColor}"></div></div>
        </div>
      `;
    }).join("");
    container.innerHTML = items || `<p class="budget-empty">No budgets set for this month.</p>`;
  }

  // Simple SVG donut chart
  function renderDonut(container, txns) {
    const expenses = txns.filter((t) => t.type === "expense");
    const totals = {};
    expenses.forEach((t) => {
      totals[t.categoryId] = (totals[t.categoryId] || 0) + t.amount;
    });
    const entries = Object.entries(totals).sort((a, b) => b[1] - a[1]);
    const total = entries.reduce((s, [, v]) => s + v, 0);

    if (total === 0) {
      container.innerHTML = `<p class="empty-state">No expenses to show yet.</p>`;
      return;
    }

    const r = 60, cx = 70, cy = 70, circumference = 2 * Math.PI * r;
    let offset = 0;
    let paths = "";
    entries.forEach(([catId, val]) => {
      const c = catById(catId) || { color: "#999" };
      const frac = val / total;
      const dash = frac * circumference;
      paths += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${c.color}" stroke-width="20"
        stroke-dasharray="${dash} ${circumference - dash}" stroke-dashoffset="${-offset}" transform="rotate(-90 ${cx} ${cy})"/>`;
      offset += dash;
    });

    const legend = entries.slice(0, 8).map(([catId, val]) => {
      const c = catById(catId) || { name: "Unknown", color: "#999", icon: "" };
      const pct = Math.round((val / total) * 100);
      return `<div class="legend-item"><span class="legend-dot" style="background:${c.color}"></span>${c.icon || ""} ${c.name} — ${pct}%</div>`;
    }).join("");

    container.innerHTML = `
      <svg width="140" height="140" viewBox="0 0 140 140">${paths}</svg>
      <div class="donut-legend">${legend}</div>
    `;
  }

  // ============================================================
  // TRANSACTIONS
  // ============================================================
  function populateCategorySelect(sel, type) {
    const cats = state.categories.filter((c) => !type || c.type === type);
    sel.innerHTML = cats.map((c) => `<option value="${c.id}">${c.icon || ""} ${c.name}</option>`).join("");
  }

  function populateAccountSelect(sel) {
    sel.innerHTML = state.accounts.map((a) => `<option value="${a.id}">${a.name}</option>`).join("");
  }

  function populateFilterSelects() {
    const catSel = document.getElementById("filter-category");
    const prevCat = catSel.value;
    catSel.innerHTML = `<option value="">All Categories</option>` +
      state.categories.map((c) => `<option value="${c.id}">${c.icon || ""} ${c.name}</option>`).join("");
    catSel.value = prevCat;

    const accSel = document.getElementById("filter-account");
    const prevAcc = accSel.value;
    accSel.innerHTML = `<option value="">All Payment Methods</option>` +
      state.accounts.map((a) => `<option value="${a.id}">${a.name}</option>`).join("");
    accSel.value = prevAcc;
  }

  function getFilteredTransactions() {
    const search = document.getElementById("filter-search").value.trim().toLowerCase();
    const type = document.getElementById("filter-type").value;
    const catId = document.getElementById("filter-category").value;
    const accId = document.getElementById("filter-account").value;
    const month = document.getElementById("filter-month").value;

    return state.transactions.filter((t) => {
      if (type && t.type !== type) return false;
      if (catId && t.categoryId !== catId) return false;
      if (accId && t.accountId !== accId) return false;
      if (month && txnMonthKey(t) !== month) return false;
      if (search) {
        const c = catById(t.categoryId);
        const hay = ((t.description || "") + " " + (c ? c.name : "")).toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    }).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  }

  function renderTxnSummary(list) {
    const income = list.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
    const expense = list.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);
    const variance = income - expense;
    const varianceCls = variance >= 0 ? "variance-pos" : "variance-neg";
    document.getElementById("txn-summary-cards").innerHTML = `
      <div class="stat-card income"><div class="label">Total Income</div><div class="value">${fmtMoney(income)}</div></div>
      <div class="stat-card expense"><div class="label">Total Expense</div><div class="value">${fmtMoney(expense)}</div></div>
      <div class="stat-card ${varianceCls}"><div class="label">Variance (Income − Expense)</div><div class="value">${fmtMoney(variance)}</div></div>
    `;
  }

  function renderTransactions() {
    populateFilterSelects();
    const list = getFilteredTransactions();
    const body = document.getElementById("txn-table-body");
    const empty = document.getElementById("txn-empty");

    renderTxnSummary(list);

    if (list.length === 0) {
      body.innerHTML = "";
      empty.style.display = "block";
      return;
    }
    empty.style.display = "none";

    body.innerHTML = list.map((t) => {
      const c = catById(t.categoryId) || { name: "Uncategorized", color: "#999", icon: "" };
      const a = accById(t.accountId);
      const cls = t.type === "income" ? "amount-pos" : "amount-neg";
      const sign = t.type === "income" ? "+" : "-";
      return `
        <tr data-id="${t.id}">
          <td>${t.date}</td>
          <td><span class="cat-chip" style="background:${c.color}">${c.icon || ""} ${escapeHtml(c.name)}</span></td>
          <td>${t.carriedFrom ? '<span title="Carried forward from last month">↻</span> ' : ""}${escapeHtml(t.description || "")}</td>
          <td>${a ? escapeHtml(a.name) : ""}</td>
          <td class="right ${cls}">${sign}${fmtMoney(Math.abs(t.amount))}</td>
          <td></td>
        </tr>
      `;
    }).join("");

    body.querySelectorAll("tr").forEach((row) => {
      row.addEventListener("click", () => openTxnModal(row.dataset.id));
    });
  }

  ["filter-search", "filter-type", "filter-category", "filter-account", "filter-month"].forEach((id) => {
    document.getElementById(id).addEventListener("input", renderTransactions);
  });
  document.getElementById("filter-clear").addEventListener("click", () => {
    document.getElementById("filter-search").value = "";
    document.getElementById("filter-type").value = "";
    document.getElementById("filter-category").value = "";
    document.getElementById("filter-account").value = "";
    document.getElementById("filter-month").value = "";
    renderTransactions();
  });

  // ---- Transaction modal ----
  let currentTxnType = "expense";

  function setTxnType(type) {
    currentTxnType = type;
    document.getElementById("txn-type-expense").classList.toggle("active", type === "expense");
    document.getElementById("txn-type-income").classList.toggle("active", type === "income");
    populateCategorySelect(document.getElementById("txn-category"), type);
  }

  document.getElementById("txn-type-expense").addEventListener("click", () => setTxnType("expense"));
  document.getElementById("txn-type-income").addEventListener("click", () => setTxnType("income"));

  function openTxnModal(id) {
    const form = document.getElementById("txn-form");
    form.reset();
    populateAccountSelect(document.getElementById("txn-account"));

    if (id) {
      const t = state.transactions.find((x) => x.id === id);
      document.getElementById("txn-modal-title").textContent = "Edit Transaction";
      document.getElementById("txn-id").value = t.id;
      setTxnType(t.type);
      document.getElementById("txn-amount").value = t.amount;
      document.getElementById("txn-date").value = t.date;
      document.getElementById("txn-category").value = t.categoryId;
      document.getElementById("txn-account").value = t.accountId || "";
      document.getElementById("txn-desc").value = t.description || "";
      document.getElementById("txn-recurring").checked = !!t.recurring;
      document.getElementById("btn-delete-txn").style.display = "inline-block";
    } else {
      document.getElementById("txn-modal-title").textContent = "Add Transaction";
      document.getElementById("txn-id").value = "";
      setTxnType("expense");
      document.getElementById("txn-date").value = todayISO();
      document.getElementById("btn-delete-txn").style.display = "none";
    }
    openModal("modal-txn");
  }

  document.getElementById("btn-quick-add").addEventListener("click", () => openTxnModal());
  document.getElementById("btn-add-txn-2").addEventListener("click", () => openTxnModal());

  document.getElementById("txn-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const id = document.getElementById("txn-id").value;
    const amount = parseFloat(document.getElementById("txn-amount").value);
    if (isNaN(amount) || amount <= 0) return;

    const data = {
      type: currentTxnType,
      amount,
      date: document.getElementById("txn-date").value,
      categoryId: document.getElementById("txn-category").value,
      accountId: document.getElementById("txn-account").value,
      description: document.getElementById("txn-desc").value.trim(),
      recurring: document.getElementById("txn-recurring").checked
    };

    if (id) {
      const t = state.transactions.find((x) => x.id === id);
      Object.assign(t, data);
      showToast("Transaction updated");
    } else {
      const newTxn = { id: uid(), ...data };
      state.transactions.push(newTxn);
      if (data.recurring) {
        state.transactions.push({
          id: uid(),
          ...data,
          date: addOneMonthDate(data.date),
          recurring: false,
          carriedFrom: newTxn.id
        });
        showToast("Transaction added — copied to next month too");
      } else {
        showToast("Transaction added");
      }
    }
    save();
    closeModal("modal-txn");
    refreshCurrentView();
  });

  document.getElementById("btn-delete-txn").addEventListener("click", () => {
    const id = document.getElementById("txn-id").value;
    state.transactions = state.transactions.filter((t) => t.id !== id);
    save();
    closeModal("modal-txn");
    showToast("Transaction deleted");
    refreshCurrentView();
  });

  // ============================================================
  // BUDGETS
  // ============================================================
  function renderBudgets() {
    document.getElementById("budget-month-label").textContent = monthLabel(budgetMonth);
    const mk = monthKey(budgetMonth);
    const container = document.getElementById("budgets-list");
    const monthBudgets = state.budgets.filter((b) => b.month === mk);

    if (monthBudgets.length === 0) {
      container.innerHTML = `<p class="empty-state">No budgets set for ${monthLabel(budgetMonth)} yet. Click "Set Budget" to add one, or copy last month's budgets over.</p>`;
      return;
    }
    container.innerHTML = monthBudgets.map((b) => {
      const c = catById(b.categoryId);
      if (!c) return "";
      const spent = state.transactions
        .filter((t) => t.type === "expense" && t.categoryId === b.categoryId && txnMonthKey(t) === mk)
        .reduce((s, t) => s + t.amount, 0);
      const pct = b.amount > 0 ? Math.min(100, Math.round((spent / b.amount) * 100)) : 0;
      const over = spent > b.amount;
      const barColor = over ? "var(--expense)" : pct >= 80 ? "var(--warn)" : c.color;
      return `
        <div class="budget-card" data-id="${b.id}">
          <div class="budget-cat">${c.icon || ""} ${c.name}</div>
          <div class="budget-top"><span>${fmtMoney(spent)} spent</span><span>${fmtMoney(b.amount)} limit</span></div>
          <div class="budget-bar-bg"><div class="budget-bar-fill" style="width:${pct}%;background:${barColor}"></div></div>
          <div class="hint" style="margin:8px 0 0">${over ? "⚠️ Over budget" : pct + "% used"}</div>
        </div>
      `;
    }).join("");

    container.querySelectorAll(".budget-card").forEach((card) => {
      card.addEventListener("click", () => openBudgetModal(card.dataset.id));
    });
  }

  function openBudgetModal(id) {
    const form = document.getElementById("budget-form");
    form.reset();
    populateCategorySelect(document.getElementById("budget-category"), "expense");
    const mk = monthKey(budgetMonth);
    document.getElementById("budget-modal-month").textContent = "For " + monthLabel(budgetMonth);

    if (id) {
      const b = state.budgets.find((x) => x.id === id);
      document.getElementById("budget-modal-title").textContent = "Edit Budget";
      document.getElementById("budget-id").value = b.id;
      document.getElementById("budget-category").value = b.categoryId;
      document.getElementById("budget-amount").value = b.amount;
      document.getElementById("btn-delete-budget").style.display = "inline-block";
    } else {
      document.getElementById("budget-modal-title").textContent = "Set Budget";
      document.getElementById("budget-id").value = "";
      document.getElementById("btn-delete-budget").style.display = "none";
    }
    openModal("modal-budget");
  }

  document.getElementById("btn-add-budget").addEventListener("click", () => openBudgetModal());

  document.getElementById("budget-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const id = document.getElementById("budget-id").value;
    const categoryId = document.getElementById("budget-category").value;
    const amount = parseFloat(document.getElementById("budget-amount").value);
    if (isNaN(amount) || amount <= 0) return;
    const mk = monthKey(budgetMonth);

    const existing = state.budgets.find((b) => b.categoryId === categoryId && b.month === mk && b.id !== id);
    if (existing) {
      existing.amount = amount;
    } else if (id) {
      const b = state.budgets.find((x) => x.id === id);
      Object.assign(b, { categoryId, amount });
    } else {
      state.budgets.push({ id: uid(), categoryId, amount, month: mk });
    }
    save();
    closeModal("modal-budget");
    showToast("Budget saved");
    refreshCurrentView();
  });

  document.getElementById("btn-delete-budget").addEventListener("click", () => {
    const id = document.getElementById("budget-id").value;
    state.budgets = state.budgets.filter((b) => b.id !== id);
    save();
    closeModal("modal-budget");
    showToast("Budget deleted");
    refreshCurrentView();
  });

  document.getElementById("btn-copy-budget-next").addEventListener("click", () => {
    const mk = monthKey(budgetMonth);
    const nextDate = new Date(budgetMonth);
    nextDate.setMonth(nextDate.getMonth() + 1);
    const nmk = monthKey(nextDate);

    const sourceBudgets = state.budgets.filter((b) => b.month === mk);
    if (sourceBudgets.length === 0) {
      showToast("No budgets this month to copy");
      return;
    }
    let copied = 0, skipped = 0;
    sourceBudgets.forEach((b) => {
      const already = state.budgets.some((x) => x.categoryId === b.categoryId && x.month === nmk);
      if (already) { skipped++; return; }
      state.budgets.push({ id: uid(), categoryId: b.categoryId, amount: b.amount, month: nmk });
      copied++;
    });
    save();
    showToast(`Copied ${copied} budget${copied === 1 ? "" : "s"} to ${monthLabel(nextDate)}${skipped ? ` (${skipped} already existed)` : ""}`);
    refreshCurrentView();
  });

  // ============================================================
  // CATEGORIES
  // ============================================================
  function renderCategories() {
    const income = state.categories.filter((c) => c.type === "income");
    const expense = state.categories.filter((c) => c.type === "expense");

    const itemHtml = (c) => `
      <div class="cat-list-item" data-id="${c.id}">
        <div class="cat-swatch" style="background:${c.color}">${c.icon || ""}</div>
        <div class="cat-name">${escapeHtml(c.name)}</div>
      </div>
    `;

    document.getElementById("cat-list-income").innerHTML = income.map(itemHtml).join("") || `<p class="empty-state">No income categories.</p>`;
    document.getElementById("cat-list-expense").innerHTML = expense.map(itemHtml).join("") || `<p class="empty-state">No expense categories.</p>`;

    document.querySelectorAll(".cat-list-item").forEach((el) => {
      el.addEventListener("click", () => openCategoryModal(el.dataset.id));
    });
  }

  let currentCatType = "expense";
  let currentCatColor = DEFAULT_COLORS[0];

  function renderColorSwatches() {
    const wrap = document.getElementById("cat-color-swatches");
    wrap.innerHTML = DEFAULT_COLORS.map((col) =>
      `<div class="color-swatch ${col === currentCatColor ? "selected" : ""}" style="background:${col}" data-color="${col}"></div>`
    ).join("");
    wrap.querySelectorAll(".color-swatch").forEach((el) => {
      el.addEventListener("click", () => {
        currentCatColor = el.dataset.color;
        renderColorSwatches();
      });
    });
  }

  function setCatType(type) {
    currentCatType = type;
    document.getElementById("cat-type-expense").classList.toggle("active", type === "expense");
    document.getElementById("cat-type-income").classList.toggle("active", type === "income");
  }
  document.getElementById("cat-type-expense").addEventListener("click", () => setCatType("expense"));
  document.getElementById("cat-type-income").addEventListener("click", () => setCatType("income"));

  function openCategoryModal(id) {
    const form = document.getElementById("cat-form");
    form.reset();
    if (id) {
      const c = state.categories.find((x) => x.id === id);
      document.getElementById("cat-modal-title").textContent = "Edit Category";
      document.getElementById("cat-id").value = c.id;
      setCatType(c.type);
      document.getElementById("cat-name").value = c.name;
      document.getElementById("cat-icon").value = c.icon || "";
      currentCatColor = c.color;
      document.getElementById("btn-delete-cat").style.display = "inline-block";
    } else {
      document.getElementById("cat-modal-title").textContent = "New Category";
      document.getElementById("cat-id").value = "";
      setCatType("expense");
      currentCatColor = DEFAULT_COLORS[Math.floor(Math.random() * DEFAULT_COLORS.length)];
      document.getElementById("btn-delete-cat").style.display = "none";
    }
    renderColorSwatches();
    openModal("modal-category");
  }

  document.getElementById("btn-add-category").addEventListener("click", () => openCategoryModal());

  document.getElementById("cat-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const id = document.getElementById("cat-id").value;
    const data = {
      type: currentCatType,
      name: document.getElementById("cat-name").value.trim(),
      icon: document.getElementById("cat-icon").value.trim(),
      color: currentCatColor
    };
    if (!data.name) return;

    if (id) {
      Object.assign(catById(id), data);
      showToast("Category updated");
    } else {
      state.categories.push({ id: uid(), ...data });
      showToast("Category added");
    }
    save();
    closeModal("modal-category");
    refreshCurrentView();
  });

  document.getElementById("btn-delete-cat").addEventListener("click", () => {
    const id = document.getElementById("cat-id").value;
    const inUse = state.transactions.some((t) => t.categoryId === id);
    if (inUse && !confirm("This category is used by existing transactions. Delete it anyway? Those transactions will show as Uncategorized.")) {
      return;
    }
    state.categories = state.categories.filter((c) => c.id !== id);
    state.budgets = state.budgets.filter((b) => b.categoryId !== id);
    save();
    closeModal("modal-category");
    showToast("Category deleted");
    refreshCurrentView();
  });

  // ============================================================
  // REPORTS
  // ============================================================
  function renderReports() {
    document.getElementById("rep-month-label").textContent = monthLabel(repMonth);
    const mk = monthKey(repMonth);
    const txns = state.transactions.filter((t) => txnMonthKey(t) === mk);
    renderDonut(document.getElementById("rep-donut"), txns);
    renderTrend(document.getElementById("rep-trend"));
  }

  function renderTrend(container) {
    const months = [];
    const base = new Date(repMonth);
    for (let i = 5; i >= 0; i--) {
      const d = new Date(base.getFullYear(), base.getMonth() - i, 1);
      months.push(d);
    }
    const data = months.map((d) => {
      const mk = monthKey(d);
      const txns = state.transactions.filter((t) => txnMonthKey(t) === mk);
      const income = txns.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
      const expense = txns.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);
      return { label: d.toLocaleString(undefined, { month: "short" }), income, expense };
    });

    const max = Math.max(1, ...data.map((d) => Math.max(d.income, d.expense)));
    const chartH = 160, barW = 22, gap = 34, groupW = barW * 2 + 6;
    const svgW = data.length * (groupW + gap);

    let bars = "";
    data.forEach((d, i) => {
      const x = i * (groupW + gap) + gap / 2;
      const incH = (d.income / max) * chartH;
      const expH = (d.expense / max) * chartH;
      bars += `
        <rect x="${x}" y="${chartH - incH}" width="${barW}" height="${incH}" fill="#22c08a" rx="4"></rect>
        <rect x="${x + barW + 6}" y="${chartH - expH}" width="${barW}" height="${expH}" fill="#ff5c6c" rx="4"></rect>
        <text x="${x + barW}" y="${chartH + 18}" font-size="12" fill="#767793" text-anchor="middle">${d.label}</text>
      `;
    });

    container.innerHTML = `
      <svg width="${Math.max(svgW, 300)}" height="${chartH + 34}">${bars}</svg>
      <div class="donut-legend" style="flex-direction:row;gap:16px;margin-top:8px">
        <div class="legend-item"><span class="legend-dot" style="background:#22c08a"></span>Income</div>
        <div class="legend-item"><span class="legend-dot" style="background:#ff5c6c"></span>Expense</div>
      </div>
    `;
  }

  // ============================================================
  // SETTINGS
  // ============================================================
  function renderSettings() {
    document.getElementById("set-currency").value = state.settings.currency;
    document.getElementById("set-month-start").value = state.settings.monthStart;

    const themes = [
      { id: "purple", c1: "#7c5cff", c2: "#ff5c8a" },
      { id: "teal", c1: "#00c2d1", c2: "#3ecf8e" },
      { id: "sunset", c1: "#ff9f5c", c2: "#ff5c6c" },
      { id: "berry", c1: "#c05cff", c2: "#ff5c8a" }
    ];
    const swWrap = document.getElementById("set-theme-swatches");
    swWrap.innerHTML = themes.map((t) =>
      `<div class="color-swatch ${state.settings.theme === t.id ? "selected" : ""}" style="background:linear-gradient(135deg,${t.c1},${t.c2})" data-theme="${t.id}" data-c1="${t.c1}" data-c2="${t.c2}"></div>`
    ).join("");
    swWrap.querySelectorAll(".color-swatch").forEach((el) => {
      el.addEventListener("click", () => {
        state.settings.theme = el.dataset.theme;
        document.documentElement.style.setProperty("--accent", el.dataset.c1);
        document.documentElement.style.setProperty("--accent-2", el.dataset.c2);
        save();
        renderSettings();
      });
    });

    const accWrap = document.getElementById("accounts-list");
    accWrap.innerHTML = state.accounts.map((a) =>
      `<div class="account-item" data-id="${a.id}"><span>${escapeHtml(a.name)}</span><span>${fmtMoney(a.balance || 0)}</span></div>`
    ).join("");
    accWrap.querySelectorAll(".account-item").forEach((el) => {
      el.addEventListener("click", () => openAccountModal(el.dataset.id));
    });
  }

  document.getElementById("set-currency").addEventListener("change", (e) => {
    state.settings.currency = e.target.value;
    save();
    refreshCurrentView();
  });
  document.getElementById("set-month-start").addEventListener("change", (e) => {
    state.settings.monthStart = e.target.value;
    save();
  });

  function openAccountModal(id) {
    const form = document.getElementById("account-form");
    form.reset();
    if (id) {
      const a = accById(id);
      document.getElementById("account-id").value = a.id;
      document.getElementById("account-name").value = a.name;
      document.getElementById("account-balance").value = a.balance || 0;
      document.getElementById("btn-delete-account").style.display = "inline-block";
    } else {
      document.getElementById("account-id").value = "";
      document.getElementById("btn-delete-account").style.display = "none";
    }
    openModal("modal-account");
  }
  document.getElementById("btn-add-account").addEventListener("click", () => openAccountModal());

  document.getElementById("account-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const id = document.getElementById("account-id").value;
    const data = {
      name: document.getElementById("account-name").value.trim(),
      balance: parseFloat(document.getElementById("account-balance").value) || 0
    };
    if (!data.name) return;
    if (id) {
      Object.assign(accById(id), data);
    } else {
      state.accounts.push({ id: uid(), ...data });
    }
    save();
    closeModal("modal-account");
    renderSettings();
  });

  document.getElementById("btn-delete-account").addEventListener("click", () => {
    const id = document.getElementById("account-id").value;
    if (state.accounts.length <= 1) {
      alert("You need at least one account.");
      return;
    }
    state.accounts = state.accounts.filter((a) => a.id !== id);
    save();
    closeModal("modal-account");
    renderSettings();
  });

  // ---- Export / Import / Reset ----
  document.getElementById("btn-export").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `moneytrail-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Exported");
  });

  document.getElementById("btn-import").addEventListener("click", () => {
    document.getElementById("import-file").click();
  });
  document.getElementById("import-file").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!parsed.categories || !parsed.transactions) throw new Error("Invalid file");
        state = parsed;
        save();
        showToast("Data imported");
        switchView("dashboard");
      } catch (err) {
        alert("Could not import file: " + err.message);
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  });

  document.getElementById("btn-reset").addEventListener("click", () => {
    if (!confirm("This will permanently delete all transactions, categories, and budgets. Continue?")) return;
    state = defaultData();
    save();
    showToast("All data reset");
    switchView("dashboard");
  });

  // ---------- Misc ----------
  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  function refreshCurrentView() {
    const active = document.querySelector(".nav-item.active").dataset.view;
    switchView(active);
  }

  // ---------- Init ----------
  document.getElementById("filter-month").value = monthKey(new Date());
  save();
  switchView("dashboard");
})();
