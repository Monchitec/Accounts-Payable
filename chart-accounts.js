/**
 * ============================================================================
 * CHART ACCOUNT MODULE (chart-accounts.js)
 * ============================================================================
 * Pure Vanilla JS (ES6+) | Offline-first | Instant Search, Segment Filtering,
 * Full CRUD (Add / Edit / Delete), CSV Export, and Automatic data.js Sync.
 * ============================================================================
 */
(function () {
  "use strict";

  const STORAGE_KEY = "maof_chart_of_accounts_v1";
  const STORAGE_SIG_KEY = STORAGE_KEY + "_sig";

  const SEGMENTS = [
    { key: "Fund - 1", label: "Fund - 1", badgeClass: "coa-seg-badge--fund", order: 1 },
    { key: "Activity - 2", label: "Activity - 2", badgeClass: "coa-seg-badge--activity", order: 2 },
    { key: "Location - 3", label: "Location - 3", badgeClass: "coa-seg-badge--location", order: 3 },
    { key: "GL - 4", label: "GL - 4", badgeClass: "coa-seg-badge--gl", order: 4 },
    { key: "990 - 5", label: "990 - 5", badgeClass: "coa-seg-badge--990", order: 5 },
    { key: "Restriction - 6", label: "Restriction - 6", badgeClass: "coa-seg-badge--restriction", order: 6 },
    { key: "Default - 7", label: "Default - 7", badgeClass: "coa-seg-badge--default", order: 7 }
  ];

  const SEGMENT_MAP = {};
  SEGMENTS.forEach(function (s) {
    SEGMENT_MAP[s.key] = s;
  });

  const ACCOUNT_TYPE_LABELS = {
    CSH: "Cash",
    ARO: "Accounts Receivable Other",
    OA: "Other Asset",
    FAO: "Fixed Asset / Accum. Depr.",
    AP: "Accounts Payable",
    APO: "Accounts Payable Other",
    OL: "Other Liability",
    NAE: "Net Assets / Equity",
    REV: "Revenue",
    EXP: "Expense"
  };

  let nextUid = 1;

  const state = {
    allAccounts: [],
    filteredAccounts: [],
    query: "",
    segment: "",
    status: "",
    accountType: "",
    sortKey: "segment",
    sortDir: "asc",
    page: 1,
    pageSize: 25,
    editingId: null,
    deletingId: null,
    lastFocusedElement: null
  };

  const dom = {
    view: document.getElementById("chartAccountsView"),
    segmentPills: document.getElementById("coaSegmentPills"),
    searchField: document.getElementById("coaSearchField"),
    searchInput: document.getElementById("coaSearchInput"),
    clearSearchBtn: document.getElementById("coaClearSearchBtn"),
    matchCount: document.getElementById("coaMatchCount"),
    addBtn: document.getElementById("coaAddBtn"),
    segmentFilter: document.getElementById("coaSegmentFilter"),
    statusFilter: document.getElementById("coaStatusFilter"),
    typeFilter: document.getElementById("coaTypeFilter"),
    clearFiltersBtn: document.getElementById("coaClearFiltersBtn"),
    exportCsvBtn: document.getElementById("coaExportCsvBtn"),
    table: document.getElementById("coaTable"),
    tbody: document.getElementById("coaTbody"),
    emptyState: document.getElementById("coaEmptyState"),
    emptyClearBtn: document.getElementById("coaEmptyClearBtn"),
    paginationBar: document.getElementById("coaPaginationBar"),
    rangeText: document.getElementById("coaRangeText"),
    pageSizeSelect: document.getElementById("coaPageSizeSelect"),
    pageIndicator: document.getElementById("coaPageIndicator"),
    pageNav: document.getElementById("coaPageNav"),
    // Editor modal
    editorBackdrop: document.getElementById("coaEditorModalBackdrop"),
    editorTitle: document.getElementById("coaEditorModalTitle"),
    editorCloseBtn: document.getElementById("coaEditorCloseBtn"),
    editorCancelBtn: document.getElementById("coaEditorCancelBtn"),
    editorSaveBtn: document.getElementById("coaEditorSaveBtn"),
    form: document.getElementById("coaForm"),
    formErrorBanner: document.getElementById("coaFormErrorBanner"),
    fieldSegment: document.getElementById("coaFieldSegment"),
    fieldCode: document.getElementById("coaFieldCode"),
    fieldTitle: document.getElementById("coaFieldTitle"),
    fieldStatus: document.getElementById("coaFieldStatus"),
    fieldType: document.getElementById("coaFieldType"),
    // Delete modal
    deleteBackdrop: document.getElementById("coaDeleteModalBackdrop"),
    deleteCloseBtn: document.getElementById("coaDeleteCloseBtn"),
    deleteCancelBtn: document.getElementById("coaDeleteCancelBtn"),
    deleteConfirmBtn: document.getElementById("coaDeleteConfirmBtn"),
    deleteSummaryText: document.getElementById("coaDeleteSummaryText")
  };

  if (!dom.view) return;

  // ==========================================================================
  // Helpers
  // ==========================================================================

  function normalizeSegment(raw) {
    const val = String(raw || "").trim();
    if (SEGMENT_MAP[val]) return val;
    const lower = val.toLowerCase();
    for (let i = 0; i < SEGMENTS.length; i++) {
      if (SEGMENTS[i].key.toLowerCase() === lower || SEGMENTS[i].key.split(" - ")[0].toLowerCase() === lower) {
        return SEGMENTS[i].key;
      }
    }
    return val || "Fund - 1";
  }

  function normalizeAccount(raw) {
    const segment = normalizeSegment(raw && raw.segment);
    const accountCode = String((raw && raw.accountCode) || "").trim();
    const accountTitle = String((raw && raw.accountTitle) || "").trim();
    const status = String((raw && raw.status) || "A").trim().toUpperCase() || "A";
    const accountType = String((raw && raw.accountType) || "").trim().toUpperCase();
    return {
      _uid: "coa_" + nextUid++,
      segment: segment,
      accountCode: accountCode,
      accountTitle: accountTitle,
      status: status,
      accountType: accountType,
      _searchText: (
        segment +
        " " +
        accountCode +
        " " +
        accountTitle +
        " " +
        status +
        " " +
        (status === "A" ? "active" : status === "I" ? "inactive" : "") +
        " " +
        accountType +
        " " +
        (ACCOUNT_TYPE_LABELS[accountType] || "")
      ).toLowerCase()
    };
  }

  function serializeAccounts(list) {
    return (list || state.allAccounts).map(function (a) {
      return {
        segment: a.segment,
        accountCode: a.accountCode,
        accountTitle: a.accountTitle,
        status: a.status,
        accountType: a.accountType
      };
    });
  }

  function computeSignature(list) {
    const str = JSON.stringify(list || []);
    let hash = 5381;
    for (let i = 0; i < str.length; i++) {
      hash = ((hash << 5) + hash + str.charCodeAt(i)) >>> 0;
    }
    return list.length + ":" + hash.toString(16);
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function highlightText(text, tokens) {
    const safe = escapeHtml(text);
    if (!tokens || !tokens.length || !safe) return safe;
    const pattern = tokens
      .filter(Boolean)
      .map(escapeRegExp)
      .join("|");
    if (!pattern) return safe;
    const regex = new RegExp("(" + pattern + ")", "gi");
    return safe.replace(regex, "<mark>$1</mark>");
  }

  function naturalCompare(a, b) {
    return String(a || "").localeCompare(String(b || ""), undefined, {
      numeric: true,
      sensitivity: "base"
    });
  }

  function getSegmentOrder(seg) {
    return SEGMENT_MAP[seg] ? SEGMENT_MAP[seg].order : 99;
  }

  function getSegmentBadgeClass(seg) {
    return SEGMENT_MAP[seg] ? SEGMENT_MAP[seg].badgeClass : "coa-seg-badge--default";
  }

  function getTypeBadgeClass(type) {
    const t = String(type || "").toLowerCase();
    if (!t) return "";
    return "coa-type-badge--" + t;
  }

  // ==========================================================================
  // Load & Persist
  // ==========================================================================

  function loadAccounts() {
    const baseRaw = Array.isArray(window.CHART_OF_ACCOUNTS)
      ? window.CHART_OF_ACCOUNTS
      : [];
    const baseSig = computeSignature(baseRaw);

    let chosen = baseRaw;
    try {
      const savedSig = localStorage.getItem(STORAGE_SIG_KEY);
      const savedJson = localStorage.getItem(STORAGE_KEY);
      if (savedJson && savedSig === baseSig) {
        const parsed = JSON.parse(savedJson);
        if (Array.isArray(parsed)) {
          chosen = parsed;
        }
      } else {
        localStorage.setItem(STORAGE_SIG_KEY, baseSig);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(baseRaw));
      }
    } catch (_err) {
      chosen = baseRaw;
    }

    state.allAccounts = chosen.map(normalizeAccount);
    window.CHART_OF_ACCOUNTS = serializeAccounts();
  }

  function persistAccounts(toastPrefix) {
    const serialized = serializeAccounts();
    window.CHART_OF_ACCOUNTS = serialized;
    const newSig = computeSignature(serialized);
    try {
      localStorage.setItem(STORAGE_SIG_KEY, newSig);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(serialized));
    } catch (_err) {
      // Ignore storage quota errors
    }

    if (window.AppDataSync && typeof window.AppDataSync.sync === "function") {
      window.AppDataSync.sync(toastPrefix || "");
    }
  }

  // ==========================================================================
  // Dynamic Segment Pills & Filter Dropdowns
  // ==========================================================================

  function renderSegmentPills() {
    if (!dom.segmentPills) return;
    const counts = {};
    for (let i = 0; i < state.allAccounts.length; i++) {
      const seg = state.allAccounts[i].segment;
      counts[seg] = (counts[seg] || 0) + 1;
    }

    const frag = document.createDocumentFragment();

    // "All" pill
    const allBtn = document.createElement("button");
    allBtn.type = "button";
    allBtn.className = "coa-seg-pill" + (state.segment === "" ? " is-active" : "");
    allBtn.setAttribute("role", "tab");
    allBtn.setAttribute("aria-selected", state.segment === "" ? "true" : "false");
    allBtn.dataset.segment = "";
    allBtn.innerHTML =
      '<span>All</span><span class="coa-seg-pill-count">' +
      state.allAccounts.length +
      "</span>";
    frag.appendChild(allBtn);

    SEGMENTS.forEach(function (seg) {
      const btn = document.createElement("button");
      btn.type = "button";
      const isActive = state.segment === seg.key;
      btn.className = "coa-seg-pill" + (isActive ? " is-active" : "");
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", isActive ? "true" : "false");
      btn.dataset.segment = seg.key;
      btn.innerHTML =
        "<span>" +
        escapeHtml(seg.label) +
        '</span><span class="coa-seg-pill-count">' +
        (counts[seg.key] || 0) +
        "</span>";
      frag.appendChild(btn);
    });

    dom.segmentPills.innerHTML = "";
    dom.segmentPills.appendChild(frag);
  }

  function populateFilterDropdowns() {
    // Status dropdown
    const statuses = new Set(["A", "I"]);
    const types = new Set();
    let hasBlankType = false;

    for (let i = 0; i < state.allAccounts.length; i++) {
      const acc = state.allAccounts[i];
      if (state.segment && acc.segment !== state.segment) continue;
      if (acc.status) statuses.add(acc.status);
      if (acc.accountType) {
        types.add(acc.accountType);
      } else {
        hasBlankType = true;
      }
    }

    // Fill status select
    const statusFrag = document.createDocumentFragment();
    const statusDefault = document.createElement("option");
    statusDefault.value = "";
    statusDefault.textContent = "All Statuses";
    statusFrag.appendChild(statusDefault);

    Array.from(statuses)
      .sort()
      .forEach(function (st) {
        const opt = document.createElement("option");
        opt.value = st;
        opt.textContent =
          st === "A" ? "A — Active" : st === "I" ? "I — Inactive" : st;
        statusFrag.appendChild(opt);
      });
    dom.statusFilter.innerHTML = "";
    dom.statusFilter.appendChild(statusFrag);
    if (state.status && statuses.has(state.status)) {
      dom.statusFilter.value = state.status;
    } else {
      state.status = "";
      dom.statusFilter.value = "";
    }

    // Fill account type select
    const typeFrag = document.createDocumentFragment();
    const typeDefault = document.createElement("option");
    typeDefault.value = "";
    typeDefault.textContent = "All Account Types";
    typeFrag.appendChild(typeDefault);

    Array.from(types)
      .sort()
      .forEach(function (t) {
        const opt = document.createElement("option");
        opt.value = t;
        opt.textContent = ACCOUNT_TYPE_LABELS[t]
          ? t + " — " + ACCOUNT_TYPE_LABELS[t]
          : t;
        typeFrag.appendChild(opt);
      });

    if (hasBlankType && types.size > 0) {
      const blankOpt = document.createElement("option");
      blankOpt.value = "__BLANK__";
      blankOpt.textContent = "(No Account Type)";
      typeFrag.appendChild(blankOpt);
    }

    dom.typeFilter.innerHTML = "";
    dom.typeFilter.appendChild(typeFrag);
    if (
      state.accountType &&
      (types.has(state.accountType) ||
        (state.accountType === "__BLANK__" && hasBlankType && types.size > 0))
    ) {
      dom.typeFilter.value = state.accountType;
    } else {
      state.accountType = "";
      dom.typeFilter.value = "";
    }
  }

  // ==========================================================================
  // Filter, Sort & Render
  // ==========================================================================

  function applyFiltersAndRender(resetPage) {
    if (resetPage) state.page = 1;

    const tokens = state.query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    const results = [];
    for (let i = 0; i < state.allAccounts.length; i++) {
      const acc = state.allAccounts[i];
      if (state.segment && acc.segment !== state.segment) continue;
      if (state.status && acc.status !== state.status) continue;
      if (state.accountType === "__BLANK__") {
        if (acc.accountType !== "") continue;
      } else if (state.accountType && acc.accountType !== state.accountType) {
        continue;
      }
      if (tokens.length > 0) {
        let allMatch = true;
        for (let t = 0; t < tokens.length; t++) {
          if (acc._searchText.indexOf(tokens[t]) === -1) {
            allMatch = false;
            break;
          }
        }
        if (!allMatch) continue;
      }
      results.push(acc);
    }

    // Sort
    const dir = state.sortDir === "desc" ? -1 : 1;
    const key = state.sortKey;
    results.sort(function (a, b) {
      let cmp = 0;
      if (key === "segment") {
        cmp = getSegmentOrder(a.segment) - getSegmentOrder(b.segment);
        if (cmp === 0) cmp = naturalCompare(a.accountCode, b.accountCode);
      } else if (key === "accountCode") {
        cmp = naturalCompare(a.accountCode, b.accountCode);
        if (cmp === 0) cmp = getSegmentOrder(a.segment) - getSegmentOrder(b.segment);
      } else if (key === "accountTitle") {
        cmp = naturalCompare(a.accountTitle, b.accountTitle);
      } else if (key === "status") {
        cmp = naturalCompare(a.status, b.status);
        if (cmp === 0) cmp = naturalCompare(a.accountCode, b.accountCode);
      } else if (key === "accountType") {
        cmp = naturalCompare(a.accountType || "zzz", b.accountType || "zzz");
        if (cmp === 0) cmp = naturalCompare(a.accountCode, b.accountCode);
      }
      return cmp * dir;
    });

    state.filteredAccounts = results;

    // Update UI controls state
    dom.matchCount.textContent = results.length.toLocaleString();
    dom.searchField.classList.toggle("has-value", state.query.length > 0);
    const hasFilters = Boolean(
      state.query || state.segment || state.status || state.accountType
    );
    dom.clearFiltersBtn.disabled = !hasFilters;
    dom.segmentFilter.value = state.segment;

    updateSortHeaders();
    renderTableRows(tokens);
    renderPagination();
  }

  function updateSortHeaders() {
    const ths = dom.table.querySelectorAll("thead th[aria-sort]");
    ths.forEach(function (th) {
      const btn = th.querySelector("[data-coa-sort]");
      if (!btn) return;
      const colKey = btn.dataset.coaSort;
      if (colKey === state.sortKey) {
        th.setAttribute(
          "aria-sort",
          state.sortDir === "asc" ? "ascending" : "descending"
        );
      } else {
        th.setAttribute("aria-sort", "none");
      }
    });
  }

  function renderTableRows(tokens) {
    const total = state.filteredAccounts.length;
    if (total === 0) {
      dom.tbody.innerHTML = "";
      dom.emptyState.hidden = false;
      dom.paginationBar.hidden = true;
      return;
    }

    dom.emptyState.hidden = true;
    dom.paginationBar.hidden = false;

    const totalPages = Math.max(1, Math.ceil(total / state.pageSize));
    if (state.page > totalPages) state.page = totalPages;

    const startIdx = (state.page - 1) * state.pageSize;
    const endIdx = Math.min(startIdx + state.pageSize, total);
    const slice = state.filteredAccounts.slice(startIdx, endIdx);

    const frag = document.createDocumentFragment();
    for (let i = 0; i < slice.length; i++) {
      const acc = slice[i];
      const tr = document.createElement("tr");
      tr.dataset.uid = acc._uid;

      const statusLabel = acc.status === "A" ? "A · Active" : acc.status === "I" ? "I · Inactive" : acc.status;
      const statusClass = acc.status === "A" ? "coa-status-badge--active" : "coa-status-badge--inactive";
      const typeTitle = acc.accountType && ACCOUNT_TYPE_LABELS[acc.accountType]
        ? ' title="' + escapeHtml(ACCOUNT_TYPE_LABELS[acc.accountType]) + '"'
        : "";
      const typeHtml = acc.accountType
        ? '<span class="coa-type-badge ' +
          getTypeBadgeClass(acc.accountType) +
          '"' +
          typeTitle +
          ">" +
          highlightText(acc.accountType, tokens) +
          "</span>"
        : '<span class="coa-empty-dash">—</span>';

      tr.innerHTML =
        '<td><span class="coa-seg-badge ' +
        getSegmentBadgeClass(acc.segment) +
        '">' +
        highlightText(acc.segment, tokens) +
        "</span></td>" +
        '<td><span class="coa-code-badge">' +
        highlightText(acc.accountCode, tokens) +
        "</span></td>" +
        '<td><span class="coa-title-text">' +
        highlightText(acc.accountTitle, tokens) +
        "</span></td>" +
        '<td><span class="coa-status-badge ' +
        statusClass +
        '"><span class="coa-status-dot" aria-hidden="true"></span>' +
        highlightText(statusLabel, tokens) +
        "</span></td>" +
        "<td>" +
        typeHtml +
        "</td>" +
        '<td class="coa-actions-cell">' +
        '<div class="coa-actions-group">' +
        '<button type="button" class="row-action-btn row-action-btn--edit" data-coa-action="edit" data-uid="' +
        escapeHtml(acc._uid) +
        '" title="Edit account">' +
        "Edit</button>" +
        '<button type="button" class="row-action-btn row-action-btn--delete" data-coa-action="delete" data-uid="' +
        escapeHtml(acc._uid) +
        '" title="Delete account">' +
        "Delete</button>" +
        "</div>" +
        "</td>";

      frag.appendChild(tr);
    }

    dom.tbody.innerHTML = "";
    dom.tbody.appendChild(frag);
  }

  function renderPagination() {
    const total = state.filteredAccounts.length;
    const totalPages = Math.max(1, Math.ceil(total / state.pageSize));
    const startIdx = total === 0 ? 0 : (state.page - 1) * state.pageSize + 1;
    const endIdx = Math.min(state.page * state.pageSize, total);

    dom.rangeText.textContent =
      "Showing " +
      startIdx.toLocaleString() +
      "–" +
      endIdx.toLocaleString() +
      " of " +
      total.toLocaleString() +
      " accounts";
    dom.pageIndicator.textContent = "Page " + state.page + " of " + totalPages;

    const navFrag = document.createDocumentFragment();

    function makePageBtn(label, targetPage, disabled, isActive) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "page-btn" + (isActive ? " is-active" : "");
      btn.textContent = label;
      btn.disabled = disabled;
      if (!disabled && !isActive) {
        btn.addEventListener("click", function () {
          state.page = targetPage;
          applyFiltersAndRender(false);
        });
      }
      return btn;
    }

    navFrag.appendChild(makePageBtn("Prev", state.page - 1, state.page <= 1, false));

    const maxButtons = 5;
    let startPage = Math.max(1, state.page - Math.floor(maxButtons / 2));
    let endPage = Math.min(totalPages, startPage + maxButtons - 1);
    if (endPage - startPage + 1 < maxButtons) {
      startPage = Math.max(1, endPage - maxButtons + 1);
    }

    if (startPage > 1) {
      navFrag.appendChild(makePageBtn("1", 1, false, false));
      if (startPage > 2) {
        const dots = document.createElement("span");
        dots.className = "page-ellipsis";
        dots.textContent = "…";
        navFrag.appendChild(dots);
      }
    }

    for (let p = startPage; p <= endPage; p++) {
      navFrag.appendChild(makePageBtn(String(p), p, false, p === state.page));
    }

    if (endPage < totalPages) {
      if (endPage < totalPages - 1) {
        const dots = document.createElement("span");
        dots.className = "page-ellipsis";
        dots.textContent = "…";
        navFrag.appendChild(dots);
      }
      navFrag.appendChild(makePageBtn(String(totalPages), totalPages, false, false));
    }

    navFrag.appendChild(makePageBtn("Next", state.page + 1, state.page >= totalPages, false));

    dom.pageNav.innerHTML = "";
    dom.pageNav.appendChild(navFrag);
  }

  // ==========================================================================
  // CRUD Modals: Add / Edit / Delete
  // ==========================================================================

  function showFormError(msg) {
    dom.formErrorBanner.textContent = msg;
    dom.formErrorBanner.hidden = false;
  }

  function clearFormError() {
    dom.formErrorBanner.textContent = "";
    dom.formErrorBanner.hidden = true;
  }

  function openEditorModal(uid) {
    state.lastFocusedElement = document.activeElement;
    clearFormError();

    if (uid) {
      const existing = state.allAccounts.find(function (a) {
        return a._uid === uid;
      });
      if (!existing) return;
      state.editingId = uid;
      dom.editorTitle.textContent = "Edit Chart Account";
      dom.editorSaveBtn.textContent = "Save Changes";
      dom.fieldSegment.value = existing.segment;
      dom.fieldCode.value = existing.accountCode;
      dom.fieldTitle.value = existing.accountTitle;
      dom.fieldStatus.value = existing.status;
      dom.fieldType.value = existing.accountType;
    } else {
      state.editingId = null;
      dom.editorTitle.textContent = "Add Chart Account";
      dom.editorSaveBtn.textContent = "Add Account";
      dom.fieldSegment.value = state.segment || "Fund - 1";
      dom.fieldCode.value = "";
      dom.fieldTitle.value = "";
      dom.fieldStatus.value = "A";
      dom.fieldType.value = "";
    }

    dom.editorBackdrop.classList.add("is-open");
    dom.editorBackdrop.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    setTimeout(function () {
      dom.fieldCode.focus();
    }, 30);
  }

  function closeEditorModal() {
    dom.editorBackdrop.classList.remove("is-open");
    dom.editorBackdrop.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    state.editingId = null;
    if (state.lastFocusedElement && typeof state.lastFocusedElement.focus === "function") {
      state.lastFocusedElement.focus();
    }
    state.lastFocusedElement = null;
  }

  function handleFormSubmit(e) {
    e.preventDefault();
    clearFormError();

    const segment = normalizeSegment(dom.fieldSegment.value);
    const accountCode = dom.fieldCode.value.trim();
    const accountTitle = dom.fieldTitle.value.trim();
    const status = (dom.fieldStatus.value || "A").trim().toUpperCase();
    const accountType = dom.fieldType.value.trim().toUpperCase();

    if (!accountCode) {
      showFormError("Account Code is required.");
      dom.fieldCode.focus();
      return;
    }
    if (!accountTitle) {
      showFormError("Account Title is required.");
      dom.fieldTitle.focus();
      return;
    }

    // Prevent duplicate (segment + accountCode)
    const duplicate = state.allAccounts.find(function (a) {
      if (state.editingId && a._uid === state.editingId) return false;
      return (
        a.segment === segment &&
        a.accountCode.toLowerCase() === accountCode.toLowerCase()
      );
    });
    if (duplicate) {
      showFormError(
        'Account Code "' +
          accountCode +
          '" already exists in "' +
          segment +
          '" (' +
          duplicate.accountTitle +
          ")."
      );
      dom.fieldCode.focus();
      return;
    }

    const updatedRecord = normalizeAccount({
      segment: segment,
      accountCode: accountCode,
      accountTitle: accountTitle,
      status: status,
      accountType: accountType
    });

    let toastMsg = "";
    if (state.editingId) {
      const idx = state.allAccounts.findIndex(function (a) {
        return a._uid === state.editingId;
      });
      if (idx !== -1) {
        updatedRecord._uid = state.editingId;
        state.allAccounts[idx] = updatedRecord;
      }
      toastMsg = "Updated account " + accountCode + " (" + segment + ")";
    } else {
      state.allAccounts.push(updatedRecord);
      toastMsg = "Added account " + accountCode + " (" + segment + ")";
    }

    closeEditorModal();
    persistAccounts(toastMsg);
    renderSegmentPills();
    populateFilterDropdowns();
    applyFiltersAndRender(false);
  }

  function openDeleteModal(uid) {
    const target = state.allAccounts.find(function (a) {
      return a._uid === uid;
    });
    if (!target) return;
    state.lastFocusedElement = document.activeElement;
    state.deletingId = uid;
    dom.deleteSummaryText.innerHTML =
      "Are you sure you want to delete <strong>" +
      escapeHtml(target.accountCode) +
      " — " +
      escapeHtml(target.accountTitle) +
      "</strong> from <strong>" +
      escapeHtml(target.segment) +
      "</strong>?";

    dom.deleteBackdrop.classList.add("is-open");
    dom.deleteBackdrop.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    setTimeout(function () {
      dom.deleteConfirmBtn.focus();
    }, 30);
  }

  function closeDeleteModal() {
    dom.deleteBackdrop.classList.remove("is-open");
    dom.deleteBackdrop.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    state.deletingId = null;
    if (state.lastFocusedElement && typeof state.lastFocusedElement.focus === "function") {
      state.lastFocusedElement.focus();
    }
    state.lastFocusedElement = null;
  }

  function confirmDelete() {
    if (!state.deletingId) return;
    const idx = state.allAccounts.findIndex(function (a) {
      return a._uid === state.deletingId;
    });
    if (idx === -1) {
      closeDeleteModal();
      return;
    }
    const removed = state.allAccounts[idx];
    state.allAccounts.splice(idx, 1);
    closeDeleteModal();

    persistAccounts(
      "Deleted account " + removed.accountCode + " (" + removed.segment + ")"
    );
    renderSegmentPills();
    populateFilterDropdowns();
    applyFiltersAndRender(false);
  }

  // ==========================================================================
  // CSV Export (Excel-ready, preserves leading zeros)
  // ==========================================================================

  function exportFilteredToCsv() {
    const rows = state.filteredAccounts;
    if (!rows.length) return;

    function csvCell(val) {
      const s = String(val == null ? "" : val);
      return '"' + s.replace(/"/g, '""') + '"';
    }

    const lines = [
      ["Segment", "Account Code", "Account Title", "Status", "Account Type"]
        .map(csvCell)
        .join(",")
    ];

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      // Use ="0100" trick only if leading zero exists so Excel doesn't strip it
      const codeVal = /^0\d+$/.test(r.accountCode)
        ? '="' + r.accountCode + '"'
        : csvCell(r.accountCode);
      lines.push(
        [
          csvCell(r.segment),
          codeVal,
          csvCell(r.accountTitle),
          csvCell(r.status),
          csvCell(r.accountType)
        ].join(",")
      );
    }

    const today = new Date().toISOString().slice(0, 10);
    const segSlug = state.segment
      ? "-" + state.segment.toLowerCase().replace(/[^a-z0-9]+/g, "-")
      : "";
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
      type: "text/csv;charset=utf-8;"
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "chart-of-accounts" + segSlug + "-" + today + ".csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  // ==========================================================================
  // Event Binding
  // ==========================================================================

  function clearAllFilters() {
    state.query = "";
    state.segment = "";
    state.status = "";
    state.accountType = "";
    dom.searchInput.value = "";
    dom.segmentFilter.value = "";
    renderSegmentPills();
    populateFilterDropdowns();
    applyFiltersAndRender(true);
  }

  function bindEvents() {
    // Segment pills click
    dom.segmentPills.addEventListener("click", function (e) {
      const btn = e.target.closest(".coa-seg-pill");
      if (!btn) return;
      state.segment = btn.dataset.segment || "";
      renderSegmentPills();
      populateFilterDropdowns();
      applyFiltersAndRender(true);
    });

    // Dynamic search
    dom.searchInput.addEventListener("input", function () {
      state.query = dom.searchInput.value;
      applyFiltersAndRender(true);
    });

    dom.clearSearchBtn.addEventListener("click", function () {
      state.query = "";
      dom.searchInput.value = "";
      applyFiltersAndRender(true);
      dom.searchInput.focus();
    });

    // Dropdown filters
    dom.segmentFilter.addEventListener("change", function () {
      state.segment = dom.segmentFilter.value;
      renderSegmentPills();
      populateFilterDropdowns();
      applyFiltersAndRender(true);
    });

    dom.statusFilter.addEventListener("change", function () {
      state.status = dom.statusFilter.value;
      applyFiltersAndRender(true);
    });

    dom.typeFilter.addEventListener("change", function () {
      state.accountType = dom.typeFilter.value;
      applyFiltersAndRender(true);
    });

    dom.clearFiltersBtn.addEventListener("click", clearAllFilters);
    dom.emptyClearBtn.addEventListener("click", clearAllFilters);
    dom.exportCsvBtn.addEventListener("click", exportFilteredToCsv);

    // Page size
    dom.pageSizeSelect.addEventListener("change", function () {
      state.pageSize = parseInt(dom.pageSizeSelect.value, 10) || 25;
      applyFiltersAndRender(true);
    });

    // Table sorting
    dom.table.querySelector("thead").addEventListener("click", function (e) {
      const btn = e.target.closest("[data-coa-sort]");
      if (!btn) return;
      const col = btn.dataset.coaSort;
      if (state.sortKey === col) {
        state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
      } else {
        state.sortKey = col;
        state.sortDir = "asc";
      }
      applyFiltersAndRender(false);
    });

    // Row actions (Edit / Delete)
    dom.tbody.addEventListener("click", function (e) {
      const btn = e.target.closest("[data-coa-action]");
      if (!btn) return;
      const action = btn.dataset.coaAction;
      const uid = btn.dataset.uid;
      if (action === "edit") {
        openEditorModal(uid);
      } else if (action === "delete") {
        openDeleteModal(uid);
      }
    });

    // Add Account button
    dom.addBtn.addEventListener("click", function () {
      openEditorModal(null);
    });

    // Editor modal controls
    dom.form.addEventListener("submit", handleFormSubmit);
    dom.editorCloseBtn.addEventListener("click", closeEditorModal);
    dom.editorCancelBtn.addEventListener("click", closeEditorModal);
    dom.editorBackdrop.addEventListener("click", function (e) {
      if (e.target === dom.editorBackdrop) closeEditorModal();
    });

    // Delete modal controls
    dom.deleteCloseBtn.addEventListener("click", closeDeleteModal);
    dom.deleteCancelBtn.addEventListener("click", closeDeleteModal);
    dom.deleteConfirmBtn.addEventListener("click", confirmDelete);
    dom.deleteBackdrop.addEventListener("click", function (e) {
      if (e.target === dom.deleteBackdrop) closeDeleteModal();
    });

    // Keyboard shortcuts when Chart Account view is active
    document.addEventListener("keydown", function (e) {
      if (dom.view.hidden) return;

      if (e.key === "Escape") {
        if (dom.deleteBackdrop.classList.contains("is-open")) {
          e.preventDefault();
          closeDeleteModal();
          return;
        }
        if (dom.editorBackdrop.classList.contains("is-open")) {
          e.preventDefault();
          closeEditorModal();
          return;
        }
        if (document.activeElement === dom.searchInput && state.query) {
          e.preventDefault();
          state.query = "";
          dom.searchInput.value = "";
          applyFiltersAndRender(true);
        }
        return;
      }

      if (
        e.key === "/" &&
        !dom.editorBackdrop.classList.contains("is-open") &&
        !dom.deleteBackdrop.classList.contains("is-open") &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        const tag = document.activeElement ? document.activeElement.tagName : "";
        if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
          e.preventDefault();
          dom.searchInput.focus();
          dom.searchInput.select();
        }
      }
    });
  }

  // ==========================================================================
  // Public API for app.js integration (data.js sync & view activation)
  // ==========================================================================

  window.ChartOfAccountsStorage = {
    exportRecords: function () {
      return serializeAccounts();
    },
    importRecords: function (records) {
      if (!Array.isArray(records)) return;
      state.allAccounts = records.map(normalizeAccount);
      const serialized = serializeAccounts();
      window.CHART_OF_ACCOUNTS = serialized;
      try {
        localStorage.setItem(STORAGE_SIG_KEY, computeSignature(serialized));
        localStorage.setItem(STORAGE_KEY, JSON.stringify(serialized));
      } catch (_err) {}
      renderSegmentPills();
      populateFilterDropdowns();
      applyFiltersAndRender(true);
    }
  };

  window.ChartOfAccountsModule = {
    onActivate: function () {
      renderSegmentPills();
      populateFilterDropdowns();
      applyFiltersAndRender(false);
    },
    refresh: function () {
      renderSegmentPills();
      populateFilterDropdowns();
      applyFiltersAndRender(false);
    },
    getRecords: function () {
      return serializeAccounts();
    }
  };

  // Init
  loadAccounts();
  renderSegmentPills();
  populateFilterDropdowns();
  bindEvents();
  applyFiltersAndRender(true);
})();
