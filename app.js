/**
 * ============================================================================
 * Vendor Record Storage — Application Logic (app.js)
 * Vanilla JavaScript ES6+ | Offline file:// Compatible | Zero Dependencies
 * ============================================================================
 */

(function () {
  "use strict";

  const STORAGE_KEY = "fiscal_records_local_v2";
  const AUDIT_STORAGE_KEY = "audit_records_local_v1";
  const SETTINGS_PATH_KEY = "vendor_storage_data_path";
  const AUTO_DOWNLOAD_KEY = "vendor_storage_auto_download_datajs";
  const SIDEBAR_STORAGE_KEY = "vendor_storage_sidebar_collapsed";
  const LAST_RECORD_DEFAULTS_KEY = "vendor_storage_last_record_defaults";
  const INVOICE_DB_NAME = "vendor_record_invoices_db";
  const INVOICE_STORE_NAME = "invoices";
  const HANDLE_STORE_NAME = "handles";

  // ==========================================================================
  // IndexedDB Helper for Offline PDF / Image Invoices & Sync Handles
  // ==========================================================================

  function openInvoiceDb() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) {
        reject(new Error("IndexedDB unavailable"));
        return;
      }
      const req = indexedDB.open(INVOICE_DB_NAME, 2);
      req.onupgradeneeded = function (e) {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(INVOICE_STORE_NAME)) {
          db.createObjectStore(INVOICE_STORE_NAME, { keyPath: "key" });
        }
        if (!db.objectStoreNames.contains(HANDLE_STORE_NAME)) {
          db.createObjectStore(HANDLE_STORE_NAME, { keyPath: "key" });
        }
      };
      req.onsuccess = function (e) {
        resolve(e.target.result);
      };
      req.onerror = function (e) {
        reject(e.target.error);
      };
    });
  }

  function putSavedHandle(key, handle) {
    if (!key || !handle) return Promise.resolve();
    return openInvoiceDb()
      .then(function (db) {
        return new Promise(function (resolve) {
          const tx = db.transaction(HANDLE_STORE_NAME, "readwrite");
          tx.objectStore(HANDLE_STORE_NAME).put({ key: key, handle: handle });
          tx.oncomplete = function () {
            db.close();
            resolve();
          };
          tx.onerror = function () {
            db.close();
            resolve();
          };
        });
      })
      .catch(function () {});
  }

  function getSavedHandle(key) {
    if (!key) return Promise.resolve(null);
    return openInvoiceDb()
      .then(function (db) {
        return new Promise(function (resolve) {
          if (!db.objectStoreNames.contains(HANDLE_STORE_NAME)) {
            db.close();
            resolve(null);
            return;
          }
          const tx = db.transaction(HANDLE_STORE_NAME, "readonly");
          const req = tx.objectStore(HANDLE_STORE_NAME).get(key);
          req.onsuccess = function () {
            db.close();
            resolve(req.result ? req.result.handle : null);
          };
          req.onerror = function () {
            db.close();
            resolve(null);
          };
        });
      })
      .catch(function () {
        return null;
      });
  }

  function deleteSavedHandle(key) {
    if (!key) return Promise.resolve();
    return openInvoiceDb()
      .then(function (db) {
        return new Promise(function (resolve) {
          if (!db.objectStoreNames.contains(HANDLE_STORE_NAME)) {
            db.close();
            resolve();
            return;
          }
          const tx = db.transaction(HANDLE_STORE_NAME, "readwrite");
          tx.objectStore(HANDLE_STORE_NAME).delete(key);
          tx.oncomplete = function () {
            db.close();
            resolve();
          };
          tx.onerror = function () {
            db.close();
            resolve();
          };
        });
      })
      .catch(function () {});
  }

  function putStoredFile(key, file, overrideName) {
    return openInvoiceDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(INVOICE_STORE_NAME, "readwrite");
        tx.objectStore(INVOICE_STORE_NAME).put({
          key: key,
          name: overrideName || file.name,
          type: file.type || "application/octet-stream",
          blob: file
        });
        tx.oncomplete = function () {
          db.close();
          resolve();
        };
        tx.onerror = function (e) {
          db.close();
          reject(e.target.error);
        };
      });
    });
  }

  function getStoredFile(key) {
    return openInvoiceDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(INVOICE_STORE_NAME, "readonly");
        const req = tx.objectStore(INVOICE_STORE_NAME).get(key);
        req.onsuccess = function () {
          db.close();
          resolve(req.result || null);
        };
        req.onerror = function (e) {
          db.close();
          reject(e.target.error);
        };
      });
    });
  }

  function deleteStoredFile(key) {
    if (!key) return Promise.resolve();
    return openInvoiceDb()
      .then(function (db) {
        return new Promise(function (resolve) {
          const tx = db.transaction(INVOICE_STORE_NAME, "readwrite");
          tx.objectStore(INVOICE_STORE_NAME).delete(key);
          tx.oncomplete = function () {
            db.close();
            resolve();
          };
          tx.onerror = function () {
            db.close();
            resolve();
          };
        });
      })
      .catch(function () {});
  }

  // ==========================================================================
  // Natural / Locale-Aware Comparators
  // ==========================================================================

  const naturalCollator = new Intl.Collator(undefined, {
    numeric: true,
    sensitivity: "base"
  });

  function compareStringsNatural(a, b) {
    return naturalCollator.compare(a, b);
  }

  function compareBox(a, b, direction) {
    const aEmpty = !a;
    const bEmpty = !b;
    if (aEmpty && bEmpty) return 0;
    if (aEmpty) return 1;
    if (bEmpty) return -1;
    const cmp = naturalCollator.compare(a, b);
    return direction === "asc" ? cmp : -cmp;
  }

  function compareVendorId(a, b) {
    const cmp = naturalCollator.compare(a, b);
    if (cmp !== 0) return cmp;
    return a < b ? -1 : a > b ? 1 : 0;
  }

  function formatNumber(n) {
    return n.toLocaleString();
  }

  // ==========================================================================
  // Application State
  // ==========================================================================

  const state = {
    activeView: "search",

    // Vendor Records
    allRecords: [],
    filteredRecords: [],
    query: "",
    tokens: [],
    fiscalYear: "",
    box: "",
    subject: "",
    sortKey: "box",
    sortDir: "asc",
    useDefaultOrder: true,
    page: 1,
    pageSize: 25,
    activeRecord: null,
    editingRecordId: null,
    pendingRemoveInvoice: false,

    // Audit Records
    auditRecords: [],
    filteredAuditRecords: [],
    auditQuery: "",
    auditTokens: [],
    activeAuditRecord: null,
    editingAuditId: null,
    pendingRemoveAuditFile: false,

    // Shared Delete Target: { type: "vendor" | "audit", id: number }
    deleteTarget: null,

    // Preview Modal & Settings
    activePreviewObjectUrl: null,
    linkedDirHandle: null,
    linkedFileHandle: null,
    baseDataJsSignature: "",
    autoDownloadDataJs: false,
    lastFocusedElement: null,
    toastTimer: null
  };

  // ==========================================================================
  // DOM References
  // ==========================================================================

  const dom = {
    // Sidebar & Views
    appShell: document.getElementById("appShell"),
    sidebarToggleBtn: document.getElementById("sidebarToggleBtn"),
    navSearchBtn: document.getElementById("navSearchBtn"),
    navAuditBtn: document.getElementById("navAuditBtn"),
    navOcrBtn: document.getElementById("navOcrBtn"),
    navLabelsBtn: document.getElementById("navLabelsBtn"),
    navChartAccountsBtn: document.getElementById("navChartAccountsBtn"),
    navSettingsBtn: document.getElementById("navSettingsBtn"),
    searchView: document.getElementById("searchView"),
    auditView: document.getElementById("auditView"),
    ocrView: document.getElementById("ocrView"),
    labelsView: document.getElementById("labelsView"),
    chartAccountsView: document.getElementById("chartAccountsView"),
    settingsView: document.getElementById("settingsView"),

    // Search Vendor View
    searchField: document.getElementById("searchField"),
    searchInput: document.getElementById("searchInput"),
    clearSearchBtn: document.getElementById("clearSearchBtn"),
    matchCount: document.getElementById("matchCount"),
    matchSummary: document.getElementById("matchSummary"),
    addRecordBtn: document.getElementById("addRecordBtn"),

    fiscalYearFilter: document.getElementById("fiscalYearFilter"),
    boxFilterGroup: document.getElementById("boxFilterGroup"),
    boxFilter: document.getElementById("boxFilter"),
    subjectFilter: document.getElementById("subjectFilter"),
    clearFiltersBtn: document.getElementById("clearFiltersBtn"),
    exportFilteredBtn: document.getElementById("exportFilteredBtn"),

    tableScroll: document.getElementById("tableScroll"),
    recordsTbody: document.getElementById("recordsTbody"),
    sortButtons: Array.from(document.querySelectorAll(".sort-btn")),

    emptyState: document.getElementById("emptyState"),
    emptyTitle: document.getElementById("emptyTitle"),
    emptyMessage: document.getElementById("emptyMessage"),
    emptyActions: document.getElementById("emptyActions"),
    emptyClearBtn: document.getElementById("emptyClearBtn"),

    paginationBar: document.getElementById("paginationBar"),
    rangeText: document.getElementById("rangeText"),
    pageSizeSelect: document.getElementById("pageSizeSelect"),
    pageIndicator: document.getElementById("pageIndicator"),
    pageNav: document.getElementById("pageNav"),

    // Audit View
    auditSearchField: document.getElementById("auditSearchField"),
    auditSearchInput: document.getElementById("auditSearchInput"),
    clearAuditSearchBtn: document.getElementById("clearAuditSearchBtn"),
    auditMatchCount: document.getElementById("auditMatchCount"),
    auditMatchSummary: document.getElementById("auditMatchSummary"),
    exportAuditExcelBtn: document.getElementById("exportAuditExcelBtn"),
    addAuditBtn: document.getElementById("addAuditBtn"),
    auditTable: document.getElementById("auditTable"),
    auditTbody: document.getElementById("auditTbody"),
    auditEmptyState: document.getElementById("auditEmptyState"),
    auditEmptyTitle: document.getElementById("auditEmptyTitle"),
    auditEmptyMessage: document.getElementById("auditEmptyMessage"),

    // Settings View
    settingsDataPathInput: document.getElementById("settingsDataPathInput"),
    saveDataPathBtn: document.getElementById("saveDataPathBtn"),
    linkedFolderStatus: document.getElementById("linkedFolderStatus"),
    selectDataFolderBtn: document.getElementById("selectDataFolderBtn"),
    linkDataFileBtn: document.getElementById("linkDataFileBtn"),
    clearLinkBtn: document.getElementById("clearLinkBtn"),
    loadDataFileBtn: document.getElementById("loadDataFileBtn"),
    loadDataFileInput: document.getElementById("loadDataFileInput"),
    downloadDataJsBtn: document.getElementById("downloadDataJsBtn"),
    downloadBackupJsonBtn: document.getElementById("downloadBackupJsonBtn"),
    autoDownloadDataJsCheckbox: document.getElementById("autoDownloadDataJsCheckbox"),

    // Vendor Detail Modal
    modalBackdrop: document.getElementById("detailModalBackdrop"),
    detailCloseBtn: document.getElementById("detailCloseBtn"),
    detailFooterCloseBtn: document.getElementById("detailFooterCloseBtn"),
    detailViewInvoiceBtn: document.getElementById("detailViewInvoiceBtn"),
    detailLocationCallout: document.getElementById("detailLocationCallout"),
    detailBoxValue: document.getElementById("detailBoxValue"),
    detailYearBadge: document.getElementById("detailYearBadge"),
    detailVendorName: document.getElementById("detailVendorName"),
    detailVendorId: document.getElementById("detailVendorId"),
    copyVendorIdBtn: document.getElementById("copyVendorIdBtn"),
    detailFiscalYear: document.getElementById("detailFiscalYear"),
    detailBoxText: document.getElementById("detailBoxText"),
    detailSubject: document.getElementById("detailSubject"),
    detailCheckNumber: document.getElementById("detailCheckNumber"),
    detailInvoiceId: document.getElementById("detailInvoiceId"),
    detailInvoiceDate: document.getElementById("detailInvoiceDate"),
    detailFilePathItem: document.getElementById("detailFilePathItem"),
    detailFilePath: document.getElementById("detailFilePath"),
    relatedRecordsSection: document.getElementById("relatedRecordsSection"),
    relatedRecordsTitle: document.getElementById("relatedRecordsTitle"),
    relatedRecordsList: document.getElementById("relatedRecordsList"),

    // Vendor Editor Modal
    editorModalBackdrop: document.getElementById("editorModalBackdrop"),
    editorModalTitle: document.getElementById("editorModalTitle"),
    editorCloseBtn: document.getElementById("editorCloseBtn"),
    editorCancelBtn: document.getElementById("editorCancelBtn"),
    recordForm: document.getElementById("recordForm"),
    formErrorBanner: document.getElementById("formErrorBanner"),
    fieldFiscalYear: document.getElementById("fieldFiscalYear"),
    fieldBox: document.getElementById("fieldBox"),
    fieldSubject: document.getElementById("fieldSubject"),
    fieldSubjectReq: document.getElementById("fieldSubjectReq"),
    fieldSubjectOpt: document.getElementById("fieldSubjectOpt"),
    fieldCheckNumber: document.getElementById("fieldCheckNumber"),
    fieldInvoiceId: document.getElementById("fieldInvoiceId"),
    fieldInvoiceDate: document.getElementById("fieldInvoiceDate"),
    fieldVendorId: document.getElementById("fieldVendorId"),
    fieldVendorName: document.getElementById("fieldVendorName"),
    fieldInvoiceFile: document.getElementById("fieldInvoiceFile"),
    fieldCheckPages: document.getElementById("fieldCheckPages"),
    rescanCheckPdfBtn: document.getElementById("rescanCheckPdfBtn"),
    checkOcrStatus: document.getElementById("checkOcrStatus"),
    invoiceArchivePreview: document.getElementById("invoiceArchivePreview"),
    invoiceFileStatus: document.getElementById("invoiceFileStatus"),
    invoiceFileName: document.getElementById("invoiceFileName"),
    removeInvoiceFileBtn: document.getElementById("removeInvoiceFileBtn"),
    fiscalYearSuggestions: document.getElementById("fiscalYearSuggestions"),
    boxSuggestions: document.getElementById("boxSuggestions"),
    subjectSuggestions: document.getElementById("subjectSuggestions"),

    // Audit Editor Modal
    auditEditorModalBackdrop: document.getElementById("auditEditorModalBackdrop"),
    auditEditorModalTitle: document.getElementById("auditEditorModalTitle"),
    auditEditorCloseBtn: document.getElementById("auditEditorCloseBtn"),
    auditEditorCancelBtn: document.getElementById("auditEditorCancelBtn"),
    auditForm: document.getElementById("auditForm"),
    auditFormErrorBanner: document.getElementById("auditFormErrorBanner"),
    auditFieldVendorName: document.getElementById("auditFieldVendorName"),
    auditVendorSuggestions: document.getElementById("auditVendorSuggestions"),
    auditFieldDate: document.getElementById("auditFieldDate"),
    auditFieldFundNumber: document.getElementById("auditFieldFundNumber"),
    auditFieldDetails: document.getElementById("auditFieldDetails"),
    auditFieldFile: document.getElementById("auditFieldFile"),
    auditFileStatus: document.getElementById("auditFileStatus"),
    auditFileName: document.getElementById("auditFileName"),
    removeAuditFileBtn: document.getElementById("removeAuditFileBtn"),

    // Audit Detail Modal
    auditDetailModalBackdrop: document.getElementById("auditDetailModalBackdrop"),
    auditDetailCloseBtn: document.getElementById("auditDetailCloseBtn"),
    auditDetailFooterCloseBtn: document.getElementById("auditDetailFooterCloseBtn"),
    auditDetailVendorName: document.getElementById("auditDetailVendorName"),
    auditDetailDate: document.getElementById("auditDetailDate"),
    auditDetailFundNumber: document.getElementById("auditDetailFundNumber"),
    auditDetailNotes: document.getElementById("auditDetailNotes"),
    auditDetailViewDocBtn: document.getElementById("auditDetailViewDocBtn"),

    // Document / Invoice Preview Modal
    invoiceModalBackdrop: document.getElementById("invoiceModalBackdrop"),
    invoiceModalTitle: document.getElementById("invoiceModalTitle"),
    invoiceModalSubtitle: document.getElementById("invoiceModalSubtitle"),
    invoiceCloseBtn: document.getElementById("invoiceCloseBtn"),
    invoiceFooterCloseBtn: document.getElementById("invoiceFooterCloseBtn"),
    invoicePreviewStage: document.getElementById("invoicePreviewStage"),
    invoiceDownloadLink: document.getElementById("invoiceDownloadLink"),

    // Delete Confirmation Modal
    deleteModalBackdrop: document.getElementById("deleteModalBackdrop"),
    deleteCloseBtn: document.getElementById("deleteCloseBtn"),
    deleteCancelBtn: document.getElementById("deleteCancelBtn"),
    deleteConfirmBtn: document.getElementById("deleteConfirmBtn"),
    deleteSummaryText: document.getElementById("deleteSummaryText"),

    appToast: document.getElementById("appToast")
  };

  // ==========================================================================
  // SVG Icon Templates
  // ==========================================================================

  const SVG_NS = "http://www.w3.org/2000/svg";

  function createBoxIconSvg() {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    const p1 = document.createElementNS(SVG_NS, "path");
    p1.setAttribute("d", "M21 8v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8");
    const r1 = document.createElementNS(SVG_NS, "rect");
    r1.setAttribute("x", "1");
    r1.setAttribute("y", "3");
    r1.setAttribute("width", "22");
    r1.setAttribute("height", "5");
    r1.setAttribute("rx", "1");
    const l1 = document.createElementNS(SVG_NS, "line");
    l1.setAttribute("x1", "10");
    l1.setAttribute("y1", "12");
    l1.setAttribute("x2", "14");
    l1.setAttribute("y2", "12");

    svg.appendChild(p1);
    svg.appendChild(r1);
    svg.appendChild(l1);
    return svg;
  }

  function createInvoiceIconSvg() {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    const p1 = document.createElementNS(SVG_NS, "path");
    p1.setAttribute("d", "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z");
    const pl = document.createElementNS(SVG_NS, "polyline");
    pl.setAttribute("points", "14 2 14 8 20 8");
    const l1 = document.createElementNS(SVG_NS, "line");
    l1.setAttribute("x1", "8");
    l1.setAttribute("y1", "13");
    l1.setAttribute("x2", "16");
    l1.setAttribute("y2", "13");
    const l2 = document.createElementNS(SVG_NS, "line");
    l2.setAttribute("x1", "8");
    l2.setAttribute("y1", "17");
    l2.setAttribute("x2", "13");
    l2.setAttribute("y2", "17");

    svg.appendChild(p1);
    svg.appendChild(pl);
    svg.appendChild(l1);
    svg.appendChild(l2);
    return svg;
  }

  function getSortIconMarkup(active, dir) {
    if (!active) {
      return (
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
        'stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M8 9l4-4 4 4"/><path d="M16 15l-4 4-4-4"/></svg>'
      );
    }
    if (dir === "asc") {
      return (
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" ' +
        'stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M12 19V5"/><path d="M6 11l6-6 6 6"/></svg>'
      );
    }
    return (
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" ' +
      'stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M12 5v14"/><path d="M18 13l-6 6-6-6"/></svg>'
    );
  }

  // ==========================================================================
  // Toast Notification
  // ==========================================================================

  function showToast(message) {
    if (!dom.appToast) return;
    dom.appToast.textContent = message;
    dom.appToast.hidden = false;
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      dom.appToast.hidden = true;
    }, 3200);
  }

  // ==========================================================================
  // Sidebar & Navigation
  // ==========================================================================

  function setView(viewName) {
    state.activeView =
      viewName === "audit" ||
      viewName === "settings" ||
      viewName === "ocr" ||
      viewName === "labels" ||
      viewName === "chartAccounts"
        ? viewName
        : "search";

    dom.searchView.hidden = state.activeView !== "search";
    dom.auditView.hidden = state.activeView !== "audit";
    if (dom.ocrView) {
      dom.ocrView.hidden = state.activeView !== "ocr";
    }
    if (dom.labelsView) {
      dom.labelsView.hidden = state.activeView !== "labels";
    }
    if (dom.chartAccountsView) {
      dom.chartAccountsView.hidden = state.activeView !== "chartAccounts";
    }
    dom.settingsView.hidden = state.activeView !== "settings";

    dom.navSearchBtn.classList.toggle("is-active", state.activeView === "search");
    dom.navAuditBtn.classList.toggle("is-active", state.activeView === "audit");
    if (dom.navOcrBtn) {
      dom.navOcrBtn.classList.toggle("is-active", state.activeView === "ocr");
    }
    if (dom.navLabelsBtn) {
      dom.navLabelsBtn.classList.toggle("is-active", state.activeView === "labels");
    }
    if (dom.navChartAccountsBtn) {
      dom.navChartAccountsBtn.classList.toggle("is-active", state.activeView === "chartAccounts");
    }
    dom.navSettingsBtn.classList.toggle("is-active", state.activeView === "settings");

    dom.navSearchBtn.setAttribute(
      "aria-current",
      state.activeView === "search" ? "page" : "false"
    );
    dom.navAuditBtn.setAttribute(
      "aria-current",
      state.activeView === "audit" ? "page" : "false"
    );
    if (dom.navOcrBtn) {
      dom.navOcrBtn.setAttribute(
        "aria-current",
        state.activeView === "ocr" ? "page" : "false"
      );
    }
    if (dom.navLabelsBtn) {
      dom.navLabelsBtn.setAttribute(
        "aria-current",
        state.activeView === "labels" ? "page" : "false"
      );
    }
    if (dom.navChartAccountsBtn) {
      dom.navChartAccountsBtn.setAttribute(
        "aria-current",
        state.activeView === "chartAccounts" ? "page" : "false"
      );
    }
    dom.navSettingsBtn.setAttribute(
      "aria-current",
      state.activeView === "settings" ? "page" : "false"
    );

    if (state.activeView === "audit") {
      applyAuditFilterAndRender();
    } else if (
      state.activeView === "labels" &&
      window.LabelDesigner &&
      typeof window.LabelDesigner.onActivate === "function"
    ) {
      window.LabelDesigner.onActivate();
    } else if (
      state.activeView === "chartAccounts" &&
      window.ChartOfAccountsModule &&
      typeof window.ChartOfAccountsModule.onActivate === "function"
    ) {
      window.ChartOfAccountsModule.onActivate();
    }
  }

  function toggleSidebar() {
    const collapsed = dom.appShell.classList.toggle("is-sidebar-collapsed");
    dom.sidebarToggleBtn.setAttribute("aria-expanded", collapsed ? "false" : "true");
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? "1" : "0");
    } catch (_err) {
      // Ignore
    }
  }

  function restoreSidebarState() {
    try {
      if (localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1") {
        dom.appShell.classList.add("is-sidebar-collapsed");
        dom.sidebarToggleBtn.setAttribute("aria-expanded", "false");
      }
    } catch (_err) {
      // Ignore
    }
  }

  // ==========================================================================
  // Data Loading, Normalization & Persistence (Vendors + Audit)
  // ==========================================================================

  function makeRecordObject(fields, id) {
    const fiscalYear = String(fields.fiscalYear ?? "").trim();
    const box = String(fields.box ?? "").trim();
    const subject = String(fields.subject ?? "").trim();
    const checkNumber = String(fields.checkNumber ?? "").trim();
    const invoiceId = String(fields.invoiceId ?? "").trim();
    const invoiceDate = String(fields.invoiceDate ?? "").trim();
    const vendorId = String(fields.vendorId ?? "").trim();
    const vendorName = String(fields.vendorName ?? "").trim();
    const invoiceKey = String(fields.invoiceKey ?? "").trim();
    const invoiceFileName = String(fields.invoiceFileName ?? "").trim();
    const invoiceFileType = String(fields.invoiceFileType ?? "").trim();
    const invoiceFolderPath = String(fields.invoiceFolderPath ?? "").trim();

    return {
      _id: id,
      fiscalYear,
      box,
      subject,
      checkNumber,
      invoiceId,
      invoiceDate,
      vendorId,
      vendorName,
      invoiceKey,
      invoiceFileName,
      invoiceFileType,
      invoiceFolderPath,
      _searchText: `${fiscalYear} ${box} ${subject} ${checkNumber} ${invoiceId} ${invoiceDate} ${vendorId} ${vendorName} ${invoiceFileName}`.toLowerCase()
    };
  }

  function normalizeRecordList(rawList) {
    const seen = new Set();
    const normalized = [];

    for (let i = 0; i < rawList.length; i++) {
      const item = rawList[i];
      if (!item || typeof item !== "object") continue;

      const rec = makeRecordObject(item, normalized.length);
      const dedupeKey = `${rec.fiscalYear}\u0000${rec.box}\u0000${rec.subject}\u0000${rec.checkNumber}\u0000${rec.invoiceId}\u0000${rec.invoiceDate}\u0000${rec.vendorId}\u0000${rec.vendorName}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      normalized.push(rec);
    }

    return normalized;
  }

  function makeAuditObject(fields, id) {
    const vendorName = String(fields.vendorName ?? "").trim();
    const auditDate = String(fields.auditDate ?? "").trim();
    const fundNumber = String(fields.fundNumber ?? "").trim();
    const details = String(fields.details ?? "").trim();
    const docKey = String(fields.docKey ?? "").trim();
    const docFileName = String(fields.docFileName ?? "").trim();
    const docFileType = String(fields.docFileType ?? "").trim();

    return {
      _id: id,
      vendorName,
      auditDate,
      fundNumber,
      details,
      docKey,
      docFileName,
      docFileType,
      _searchText: `${vendorName} ${auditDate} ${fundNumber} ${details} ${docFileName}`.toLowerCase()
    };
  }

  function normalizeAuditList(rawList) {
    const normalized = [];
    for (let i = 0; i < rawList.length; i++) {
      const item = rawList[i];
      if (!item || typeof item !== "object") continue;
      normalized.push(makeAuditObject(item, normalized.length));
    }
    return normalized;
  }

  function getBaseDataSignature(rawList) {
    if (!Array.isArray(rawList) || rawList.length === 0) return "0";
    const canonical = rawList.map(function (r) {
      if (!r || typeof r !== "object") return "";
      return [
        r.fiscalYear || "",
        r.box || "",
        r.subject || "",
        r.checkNumber || "",
        r.invoiceId || "",
        r.invoiceDate || "",
        r.vendorId || "",
        r.vendorName || "",
        r.invoiceKey || "",
        r.invoiceFileName || "",
        r.invoiceFileType || "",
        r.invoiceFolderPath || ""
      ].join("\u0001");
    });
    const str = JSON.stringify(canonical);
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return rawList.length + ":" + (h >>> 0).toString(16);
  }

  function loadRecords() {
    const baseRaw = Array.isArray(window.FISCAL_RECORDS) ? window.FISCAL_RECORDS : [];
    const baseSig = getBaseDataSignature(baseRaw);
    state.baseDataJsSignature = baseSig;
    let raw = baseRaw;

    try {
      const savedSig = localStorage.getItem(STORAGE_KEY + "_sig");
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved && (!savedSig || savedSig === baseSig)) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) raw = parsed;
      } else if (saved && savedSig !== baseSig) {
        // data.js on disk was updated externally; adopt new data.js
        localStorage.removeItem(STORAGE_KEY);
        localStorage.setItem(STORAGE_KEY + "_sig", baseSig);
      } else if (!savedSig) {
        localStorage.setItem(STORAGE_KEY + "_sig", baseSig);
      }
    } catch (_err) {
      // Fallback to data.js
    }

    state.allRecords = normalizeRecordList(raw);

    // Load Audit Records
    let rawAudit = Array.isArray(window.AUDIT_RECORDS) ? window.AUDIT_RECORDS : [];
    try {
      const savedAudit = localStorage.getItem(AUDIT_STORAGE_KEY);
      if (savedAudit) {
        const parsedAudit = JSON.parse(savedAudit);
        if (Array.isArray(parsedAudit)) rawAudit = parsedAudit;
      }
    } catch (_err) {
      // Fallback
    }
    state.auditRecords = normalizeAuditList(rawAudit);

    // Load saved path reference
    try {
      const savedPath = localStorage.getItem(SETTINGS_PATH_KEY);
      if (savedPath && dom.settingsDataPathInput) {
        dom.settingsDataPathInput.value = savedPath;
      }
    } catch (_err) {
      // Ignore
    }
  }

  function serializeVendorRecords() {
    return state.allRecords.map((r) => ({
      fiscalYear: r.fiscalYear,
      box: r.box,
      subject: r.subject,
      checkNumber: r.checkNumber,
      invoiceId: r.invoiceId,
      invoiceDate: r.invoiceDate,
      vendorId: r.vendorId,
      vendorName: r.vendorName,
      invoiceKey: r.invoiceKey,
      invoiceFileName: r.invoiceFileName,
      invoiceFileType: r.invoiceFileType,
      invoiceFolderPath: r.invoiceFolderPath
    }));
  }

  function serializeAuditRecords() {
    return state.auditRecords.map((a) => ({
      vendorName: a.vendorName,
      auditDate: a.auditDate,
      fundNumber: a.fundNumber,
      details: a.details,
      docKey: a.docKey,
      docFileName: a.docFileName,
      docFileType: a.docFileType
    }));
  }

  function syncDataJsToDisk(actionToastPrefix) {
    const vendors = serializeVendorRecords();
    const audits = serializeAuditRecords();
    window.FISCAL_RECORDS = vendors;
    window.AUDIT_RECORDS = audits;

    const newSig = getBaseDataSignature(vendors);
    try {
      // Keep STORAGE_KEY + "_sig" pointing at the current on-disk data.js signature
      // until disk write actually succeeds, so reloading never wipes unsynced records.
      if (state.baseDataJsSignature) {
        localStorage.setItem(STORAGE_KEY + "_sig", state.baseDataJsSignature);
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(vendors));
      localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(audits));
    } catch (_err) {
      showToast("Warning: Browser storage is full.");
    }

    const allowPrompt = Boolean(actionToastPrefix);
    const writers = [];
    if (state.linkedFileHandle) {
      writers.push(writeDataJsToLinkedFile(true, allowPrompt));
    }
    if (state.linkedDirHandle) {
      writers.push(writeDataJsToLinkedFolder(true, allowPrompt));
    }

    Promise.all(writers).then(function (results) {
      const syncedToDisk = results.some(Boolean);
      if (syncedToDisk) {
        state.baseDataJsSignature = newSig;
        try {
          localStorage.setItem(STORAGE_KEY + "_sig", newSig);
        } catch (_err) {}

        const timeStr = new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit"
        });
        if (dom.linkedFolderStatus) {
          dom.linkedFolderStatus.classList.add("is-linked");
          const suffix = " · Last auto-saved to <code>data.js</code> at " + timeStr + ".";
          if (state.linkedFileHandle) {
            dom.linkedFolderStatus.innerHTML =
              "Linked file: <strong>" + state.linkedFileHandle.name + "</strong>" + suffix;
          } else if (state.linkedDirHandle) {
            dom.linkedFolderStatus.innerHTML =
              "Linked folder: <strong>" + state.linkedDirHandle.name + "/data.js</strong>" + suffix;
          }
        }
        if (actionToastPrefix) {
          showToast(actionToastPrefix + " · data.js updated automatically.");
        }
      } else if (state.autoDownloadDataJs) {
        triggerFileDownload(
          buildDataJsContent(),
          "data.js",
          "application/javascript;charset=utf-8;"
        );
        if (actionToastPrefix) {
          showToast(actionToastPrefix + " · Downloaded updated data.js.");
        }
      } else if (actionToastPrefix) {
        showToast(
          actionToastPrefix +
            " (saved in browser — link your data.js folder/file in Settings or use Download data.js)."
        );
      }
    });
  }

  function persistRecordsToStorage(actionToastPrefix) {
    syncDataJsToDisk(actionToastPrefix);
  }

  function persistAuditToStorage(actionToastPrefix) {
    syncDataJsToDisk(actionToastPrefix);
  }

  // ==========================================================================
  // Dynamic Filter Population (Search Vendor)
  // ==========================================================================

  function populateSelect(selectEl, defaultLabel, values, currentValue) {
    const frag = document.createDocumentFragment();

    const defaultOpt = document.createElement("option");
    defaultOpt.value = "";
    defaultOpt.textContent = defaultLabel;
    frag.appendChild(defaultOpt);

    for (let i = 0; i < values.length; i++) {
      const val = values[i];
      const opt = document.createElement("option");
      opt.value = val;
      opt.textContent = val;
      frag.appendChild(opt);
    }

    selectEl.textContent = "";
    selectEl.appendChild(frag);

    if (currentValue && values.includes(currentValue)) {
      selectEl.value = currentValue;
      return currentValue;
    }
    selectEl.value = "";
    return "";
  }

  function populateFiscalYearFilter() {
    const yearsSet = new Set();
    for (let i = 0; i < state.allRecords.length; i++) {
      const fy = state.allRecords[i].fiscalYear;
      if (fy) yearsSet.add(fy);
    }

    const years = Array.from(yearsSet).sort((a, b) => compareStringsNatural(b, a));
    state.fiscalYear = populateSelect(
      dom.fiscalYearFilter,
      "All Fiscal Years",
      years,
      state.fiscalYear
    );
  }

  function syncDependentFilters() {
    const recordsInYear = state.fiscalYear
      ? state.allRecords.filter((r) => r.fiscalYear === state.fiscalYear)
      : state.allRecords;

    const boxSet = new Set();
    for (let i = 0; i < recordsInYear.length; i++) {
      if (recordsInYear[i].box) boxSet.add(recordsInYear[i].box);
    }

    const hasBoxes = boxSet.size > 0;
    if (hasBoxes) {
      dom.boxFilterGroup.hidden = false;
      const sortedBoxes = Array.from(boxSet).sort(compareStringsNatural);
      state.box = populateSelect(dom.boxFilter, "All Boxes", sortedBoxes, state.box);
    } else {
      dom.boxFilterGroup.hidden = true;
      state.box = "";
      dom.boxFilter.value = "";
    }

    const subjectSet = new Set();
    for (let i = 0; i < recordsInYear.length; i++) {
      const rec = recordsInYear[i];
      if (state.box && rec.box !== state.box) continue;
      if (rec.subject) subjectSet.add(rec.subject);
    }

    const sortedSubjects = Array.from(subjectSet).sort(compareStringsNatural);
    state.subject = populateSelect(
      dom.subjectFilter,
      "All Subjects",
      sortedSubjects,
      state.subject
    );

    updateFilterVisualStates();
  }

  function updateFilterVisualStates() {
    dom.fiscalYearFilter.classList.toggle("is-active", Boolean(state.fiscalYear));
    dom.boxFilter.classList.toggle("is-active", Boolean(state.box));
    dom.subjectFilter.classList.toggle("is-active", Boolean(state.subject));

    const hasAnyActive =
      Boolean(state.query.trim()) ||
      Boolean(state.fiscalYear) ||
      Boolean(state.box) ||
      Boolean(state.subject);

    dom.clearFiltersBtn.disabled = !hasAnyActive;
    dom.searchField.classList.toggle("has-value", state.query.length > 0);
  }

  // ==========================================================================
  // Search, Filter & Sort Pipeline (Search Vendor)
  // ==========================================================================

  function tokenizeQuery(rawQuery) {
    const trimmed = rawQuery.trim().toLowerCase();
    if (!trimmed) return [];

    const tokens = [];
    const remainder = trimmed.replace(/\bbox\s+\d+\b/g, function (match) {
      tokens.push(match.replace(/\s+/g, " "));
      return " ";
    });

    const parts = remainder.trim().split(/\s+/).filter(Boolean);
    for (let i = 0; i < parts.length; i++) {
      tokens.push(parts[i]);
    }
    return tokens;
  }

  function compareRecords(a, b) {
    if (state.useDefaultOrder) {
      const fyCmp = compareStringsNatural(b.fiscalYear, a.fiscalYear);
      if (fyCmp !== 0) return fyCmp;
      const boxCmp = compareBox(a.box, b.box, "asc");
      if (boxCmp !== 0) return boxCmp;
      const subjCmp = compareStringsNatural(a.subject, b.subject);
      if (subjCmp !== 0) return subjCmp;
      return compareStringsNatural(a.vendorName, b.vendorName);
    }

    const key = state.sortKey;
    const dir = state.sortDir;
    let cmp = 0;

    if (key === "box") {
      cmp = compareBox(a.box, b.box, dir);
      if (cmp !== 0) return cmp;
    } else if (key === "vendorId") {
      cmp = compareVendorId(a.vendorId, b.vendorId);
      cmp = dir === "asc" ? cmp : -cmp;
      if (cmp !== 0) return cmp;
    } else {
      cmp = compareStringsNatural(a[key] || "", b[key] || "");
      cmp = dir === "asc" ? cmp : -cmp;
      if (cmp !== 0) return cmp;
    }

    const fyTie = compareStringsNatural(b.fiscalYear, a.fiscalYear);
    if (fyTie !== 0) return fyTie;
    const boxTie = compareBox(a.box, b.box, "asc");
    if (boxTie !== 0) return boxTie;
    return compareVendorId(a.vendorId, b.vendorId);
  }

  function applyQueryFiltersAndSort(resetPage) {
    state.tokens = tokenizeQuery(state.query);

    const results = [];
    const tokens = state.tokens;
    const tokenCount = tokens.length;
    const fy = state.fiscalYear;
    const box = state.box;
    const subject = state.subject;

    for (let i = 0; i < state.allRecords.length; i++) {
      const rec = state.allRecords[i];

      if (fy && rec.fiscalYear !== fy) continue;
      if (box && rec.box !== box) continue;
      if (subject && rec.subject !== subject) continue;

      if (tokenCount > 0) {
        let matchedAll = true;
        for (let t = 0; t < tokenCount; t++) {
          if (rec._searchText.indexOf(tokens[t]) === -1) {
            matchedAll = false;
            break;
          }
        }
        if (!matchedAll) continue;
      }

      results.push(rec);
    }

    results.sort(compareRecords);
    state.filteredRecords = results;
    dom.exportFilteredBtn.disabled = results.length === 0;

    if (resetPage) {
      state.page = 1;
    } else {
      const totalPages = Math.max(1, Math.ceil(results.length / state.pageSize));
      if (state.page > totalPages) state.page = totalPages;
    }

    updateFilterVisualStates();
    renderAll();
  }

  // ==========================================================================
  // Safe Search Highlighting
  // ==========================================================================

  function appendHighlightedText(container, text, tokens) {
    if (!text) return;
    if (!tokens || tokens.length === 0) {
      container.appendChild(document.createTextNode(text));
      return;
    }

    const lowerText = text.toLowerCase();
    const ranges = [];

    for (let t = 0; t < tokens.length; t++) {
      const token = tokens[t];
      if (!token) continue;
      let startIdx = 0;
      let foundIdx = lowerText.indexOf(token, startIdx);
      while (foundIdx !== -1) {
        ranges.push([foundIdx, foundIdx + token.length]);
        startIdx = foundIdx + token.length;
        foundIdx = lowerText.indexOf(token, startIdx);
      }
    }

    if (ranges.length === 0) {
      container.appendChild(document.createTextNode(text));
      return;
    }

    ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    const merged = [ranges[0]];
    for (let i = 1; i < ranges.length; i++) {
      const prev = merged[merged.length - 1];
      const curr = ranges[i];
      if (curr[0] <= prev[1]) {
        if (curr[1] > prev[1]) prev[1] = curr[1];
      } else {
        merged.push(curr);
      }
    }

    let cursor = 0;
    for (let i = 0; i < merged.length; i++) {
      const [start, end] = merged[i];
      if (start > cursor) {
        container.appendChild(document.createTextNode(text.slice(cursor, start)));
      }
      const mark = document.createElement("mark");
      mark.className = "search-mark";
      mark.textContent = text.slice(start, end);
      container.appendChild(mark);
      cursor = end;
    }

    if (cursor < text.length) {
      container.appendChild(document.createTextNode(text.slice(cursor)));
    }
  }

  // ==========================================================================
  // Rendering: Search Vendor Table & Pagination
  // ==========================================================================

  function renderSortHeaders() {
    for (let i = 0; i < dom.sortButtons.length; i++) {
      const btn = dom.sortButtons[i];
      const key = btn.dataset.sort;
      const th = btn.closest("th");
      const isActive = !state.useDefaultOrder && state.sortKey === key;

      btn.dataset.active = isActive ? "true" : "false";
      if (th) {
        th.setAttribute(
          "aria-sort",
          isActive ? (state.sortDir === "asc" ? "ascending" : "descending") : "none"
        );
      }

      const indicator = btn.querySelector(".sort-indicator");
      if (indicator) {
        indicator.innerHTML = getSortIconMarkup(isActive, state.sortDir);
      }
    }
  }

  function renderEmptyState() {
    dom.recordsTbody.textContent = "";
    dom.emptyState.hidden = false;
    dom.paginationBar.hidden = true;

    if (state.allRecords.length === 0) {
      dom.emptyTitle.textContent = "No records available.";
      dom.emptyMessage.textContent =
        'Click "+ Add Record" to create a new entry, or load data in Settings.';
      dom.emptyActions.hidden = true;
      return;
    }

    dom.emptyActions.hidden = false;

    const queryText = state.query.trim();
    if (queryText) {
      dom.emptyTitle.textContent = "No records found.";
      dom.emptyMessage.textContent =
        'No records match "' +
        queryText +
        '"' +
        (state.fiscalYear || state.box || state.subject
          ? " with the current filters. Try another Vendor ID, Vendor Name, BOX, or clear filters."
          : ". Try another Vendor ID, Vendor Name, BOX, or search term.");
    } else if (state.box) {
      dom.emptyTitle.textContent = "No records found in " + state.box + ".";
      dom.emptyMessage.textContent =
        "No matching records exist for the selected BOX and filter combination.";
    } else if (state.subject) {
      dom.emptyTitle.textContent = "No records found for this subject.";
      dom.emptyMessage.textContent =
        'No records match Subject "' + state.subject + '" under the current filters.';
    } else if (state.fiscalYear) {
      dom.emptyTitle.textContent = "No records found for " + state.fiscalYear + ".";
      dom.emptyMessage.textContent =
        "Select another fiscal year or clear filters to view all archived records.";
    } else {
      dom.emptyTitle.textContent = "No records found.";
      dom.emptyMessage.textContent =
        "Try another Vendor ID, Vendor Name, BOX, or search term.";
    }
  }

  function renderTable() {
    const total = state.filteredRecords.length;

    dom.matchCount.textContent = formatNumber(total);
    dom.matchSummary.lastChild.textContent =
      total === 1 ? " matching record" : " matching records";

    if (total === 0) {
      renderEmptyState();
      return;
    }

    dom.emptyState.hidden = true;
    dom.paginationBar.hidden = false;

    const startIndex = (state.page - 1) * state.pageSize;
    const endIndex = Math.min(startIndex + state.pageSize, total);
    const tokens = state.tokens;

    const frag = document.createDocumentFragment();

    for (let i = startIndex; i < endIndex; i++) {
      const rec = state.filteredRecords[i];
      const tr = document.createElement("tr");
      tr.tabIndex = 0;
      tr.dataset.recordId = String(rec._id);

      const tdYear = document.createElement("td");
      tdYear.className = "cell-year";
      appendHighlightedText(tdYear, rec.fiscalYear, tokens);
      tr.appendChild(tdYear);

      const tdBox = document.createElement("td");
      if (rec.box) {
        const badge = document.createElement("span");
        badge.className = "box-badge";
        badge.title = "Physical storage location: " + rec.box;
        badge.appendChild(createBoxIconSvg());
        const badgeText = document.createElement("span");
        appendHighlightedText(badgeText, rec.box, tokens);
        badge.appendChild(badgeText);
        tdBox.appendChild(badge);
      } else {
        const none = document.createElement("span");
        none.className = "box-none";
        none.textContent = "—";
        tdBox.appendChild(none);
      }
      tr.appendChild(tdBox);

      const tdSubject = document.createElement("td");
      tdSubject.className = "cell-subject";
      if (rec.subject) {
        appendHighlightedText(tdSubject, rec.subject, tokens);
      } else {
        const dash = document.createElement("span");
        dash.className = "box-none";
        dash.textContent = "—";
        tdSubject.appendChild(dash);
      }
      tr.appendChild(tdSubject);

      const tdCheckNum = document.createElement("td");
      tdCheckNum.className = "cell-check-number";
      if (rec.checkNumber) {
        appendHighlightedText(tdCheckNum, rec.checkNumber, tokens);
      } else {
        const dash = document.createElement("span");
        dash.className = "box-none";
        dash.textContent = "—";
        tdCheckNum.appendChild(dash);
      }
      tr.appendChild(tdCheckNum);

      const tdInvId = document.createElement("td");
      tdInvId.className = "cell-invoice-id";
      if (rec.invoiceId) {
        tdInvId.title = rec.invoiceId;
        appendHighlightedText(tdInvId, rec.invoiceId, tokens);
      } else {
        const dash = document.createElement("span");
        dash.className = "box-none";
        dash.textContent = "—";
        tdInvId.appendChild(dash);
      }
      tr.appendChild(tdInvId);

      const tdInvDate = document.createElement("td");
      tdInvDate.className = "cell-invoice-date";
      if (rec.invoiceDate) {
        appendHighlightedText(tdInvDate, rec.invoiceDate, tokens);
      } else {
        const dash = document.createElement("span");
        dash.className = "box-none";
        dash.textContent = "—";
        tdInvDate.appendChild(dash);
      }
      tr.appendChild(tdInvDate);

      const tdVendorId = document.createElement("td");
      const idSpan = document.createElement("span");
      idSpan.className = "vendor-id-code";
      appendHighlightedText(idSpan, rec.vendorId, tokens);
      tdVendorId.appendChild(idSpan);
      tr.appendChild(tdVendorId);

      const tdVendorName = document.createElement("td");
      tdVendorName.className = "cell-vendor-name";
      appendHighlightedText(tdVendorName, rec.vendorName, tokens);
      tr.appendChild(tdVendorName);

      const tdInvoiceView = document.createElement("td");
      tdInvoiceView.className = "cell-invoice-view";
      const hasInvoice = Boolean(rec.invoiceKey || rec.invoiceFolderPath);
      const viewInvBtn = document.createElement("button");
      viewInvBtn.type = "button";
      viewInvBtn.className = "invoice-icon-btn";
      viewInvBtn.dataset.action = "view-invoice";
      viewInvBtn.dataset.recordId = String(rec._id);
      viewInvBtn.disabled = !hasInvoice;
      viewInvBtn.title = hasInvoice
        ? "View Invoice (" + (rec.invoiceFolderPath || rec.invoiceFileName || "Attachment") + ")"
        : "No invoice uploaded (click Edit to attach PDF or image)";
      viewInvBtn.appendChild(createInvoiceIconSvg());
      tdInvoiceView.appendChild(viewInvBtn);
      tr.appendChild(tdInvoiceView);

      const tdActions = document.createElement("td");
      tdActions.className = "cell-actions";

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "row-action-btn";
      editBtn.dataset.action = "edit";
      editBtn.dataset.recordId = String(rec._id);
      editBtn.textContent = "Edit";

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "row-action-btn row-action-btn--delete";
      delBtn.dataset.action = "delete";
      delBtn.dataset.recordId = String(rec._id);
      delBtn.textContent = "Delete";

      tdActions.appendChild(editBtn);
      tdActions.appendChild(delBtn);
      tr.appendChild(tdActions);

      frag.appendChild(tr);
    }

    dom.recordsTbody.textContent = "";
    dom.recordsTbody.appendChild(frag);
  }

  function buildPageList(currentPage, totalPages) {
    if (totalPages <= 7) {
      const pages = [];
      for (let p = 1; p <= totalPages; p++) pages.push(p);
      return pages;
    }

    const pages = [1];
    const start = Math.max(2, currentPage - 1);
    const end = Math.min(totalPages - 1, currentPage + 1);

    if (start > 2) pages.push("…");
    for (let p = start; p <= end; p++) pages.push(p);
    if (end < totalPages - 1) pages.push("…");
    pages.push(totalPages);

    return pages;
  }

  function renderPagination() {
    const total = state.filteredRecords.length;
    if (total === 0) return;

    const totalPages = Math.max(1, Math.ceil(total / state.pageSize));
    const startNum = (state.page - 1) * state.pageSize + 1;
    const endNum = Math.min(state.page * state.pageSize, total);

    dom.rangeText.innerHTML =
      "Showing <strong>" +
      formatNumber(startNum) +
      "–" +
      formatNumber(endNum) +
      "</strong> of <strong>" +
      formatNumber(total) +
      "</strong> " +
      (total === 1 ? "record" : "records");

    dom.pageIndicator.textContent =
      "Page " + formatNumber(state.page) + " of " + formatNumber(totalPages);

    const frag = document.createDocumentFragment();

    function makeNavBtn(label, targetPage, disabled, ariaLabel, isCurrent) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "page-btn" + (isCurrent ? " is-current" : "");
      btn.textContent = label;
      btn.disabled = disabled;
      btn.setAttribute("aria-label", ariaLabel);
      if (isCurrent) btn.setAttribute("aria-current", "page");
      btn.addEventListener("click", function () {
        goToPage(targetPage);
      });
      return btn;
    }

    frag.appendChild(makeNavBtn("«", 1, state.page === 1, "First page", false));
    frag.appendChild(
      makeNavBtn("‹", state.page - 1, state.page === 1, "Previous page", false)
    );

    const pageItems = buildPageList(state.page, totalPages);
    for (let i = 0; i < pageItems.length; i++) {
      const item = pageItems[i];
      if (item === "…") {
        const ellipsis = document.createElement("span");
        ellipsis.className = "page-ellipsis";
        ellipsis.setAttribute("aria-hidden", "true");
        ellipsis.textContent = "…";
        frag.appendChild(ellipsis);
      } else {
        frag.appendChild(
          makeNavBtn(String(item), item, false, "Page " + item, item === state.page)
        );
      }
    }

    frag.appendChild(
      makeNavBtn("›", state.page + 1, state.page === totalPages, "Next page", false)
    );
    frag.appendChild(
      makeNavBtn("»", totalPages, state.page === totalPages, "Last page", false)
    );

    dom.pageNav.textContent = "";
    dom.pageNav.appendChild(frag);
  }

  function renderAll() {
    renderSortHeaders();
    renderTable();
    renderPagination();
  }

  function goToPage(pageNum) {
    const totalPages = Math.max(
      1,
      Math.ceil(state.filteredRecords.length / state.pageSize)
    );
    const clamped = Math.min(Math.max(1, pageNum), totalPages);
    if (clamped === state.page) return;
    state.page = clamped;
    renderTable();
    renderPagination();
    dom.tableScroll.scrollTop = 0;
  }

  // ==========================================================================
  // MODULE 2: AUDIT — Search, Render, CRUD & Details
  // ==========================================================================

  function applyAuditFilterAndRender() {
    state.auditTokens = tokenizeQuery(state.auditQuery);
    dom.auditSearchField.classList.toggle("has-value", state.auditQuery.length > 0);

    const tokens = state.auditTokens;
    const filtered = state.auditRecords
      .filter((a) => tokens.every((tok) => a._searchText.indexOf(tok) !== -1))
      .slice()
      .sort((a, b) => compareStringsNatural(b.auditDate || "", a.auditDate || ""));

    state.filteredAuditRecords = filtered;
    dom.auditMatchCount.textContent = formatNumber(filtered.length);
    dom.auditMatchSummary.lastChild.textContent =
      filtered.length === 1 ? " audit record" : " audit records";
    dom.exportAuditExcelBtn.disabled = filtered.length === 0;

    if (filtered.length === 0) {
      dom.auditTbody.textContent = "";
      dom.auditTable.hidden = true;
      dom.auditEmptyState.hidden = false;
      if (state.auditRecords.length === 0) {
        dom.auditEmptyTitle.textContent = "No audit invoices yet.";
        dom.auditEmptyMessage.innerHTML =
          'Click <strong>Add Audit</strong> to register a scanned invoice with Vendor Name, Date, Fund Number, and Details.';
      } else {
        dom.auditEmptyTitle.textContent = "No matching audit records found.";
        dom.auditEmptyMessage.textContent =
          'Try another Vendor Name, Fund Number, Date, or search term.';
      }
      return;
    }

    dom.auditTable.hidden = false;
    dom.auditEmptyState.hidden = true;

    const frag = document.createDocumentFragment();
    for (let i = 0; i < filtered.length; i++) {
      const rec = filtered[i];
      const tr = document.createElement("tr");
      tr.tabIndex = 0;
      tr.dataset.auditId = String(rec._id);

      const tdVendor = document.createElement("td");
      tdVendor.className = "cell-vendor-name";
      appendHighlightedText(tdVendor, rec.vendorName, tokens);
      tr.appendChild(tdVendor);

      const tdDate = document.createElement("td");
      tdDate.className = "cell-invoice-date";
      appendHighlightedText(tdDate, rec.auditDate || "—", tokens);
      tr.appendChild(tdDate);

      const tdFund = document.createElement("td");
      const fundSpan = document.createElement("span");
      fundSpan.className = "vendor-id-code";
      appendHighlightedText(fundSpan, rec.fundNumber, tokens);
      tdFund.appendChild(fundSpan);
      tr.appendChild(tdFund);

      const tdDetails = document.createElement("td");
      tdDetails.className = "cell-audit-details";
      tdDetails.title = rec.details || "";
      if (rec.details) {
        appendHighlightedText(tdDetails, rec.details, tokens);
      } else {
        const dash = document.createElement("span");
        dash.className = "box-none";
        dash.textContent = "—";
        tdDetails.appendChild(dash);
      }
      tr.appendChild(tdDetails);

      const tdDoc = document.createElement("td");
      tdDoc.className = "cell-invoice-view";
      const hasDoc = Boolean(rec.docKey);
      const docBtn = document.createElement("button");
      docBtn.type = "button";
      docBtn.className = "invoice-icon-btn";
      docBtn.dataset.action = "view-audit-doc";
      docBtn.dataset.auditId = String(rec._id);
      docBtn.disabled = !hasDoc;
      docBtn.title = hasDoc
        ? "View Scanned Document (" + (rec.docFileName || "Audit Invoice") + ")"
        : "No scanned document uploaded (click Edit to attach PDF or image)";
      docBtn.appendChild(createInvoiceIconSvg());
      tdDoc.appendChild(docBtn);
      tr.appendChild(tdDoc);

      const tdAct = document.createElement("td");
      tdAct.className = "cell-actions";

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "row-action-btn";
      editBtn.dataset.action = "edit-audit";
      editBtn.dataset.auditId = String(rec._id);
      editBtn.textContent = "Edit";

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "row-action-btn row-action-btn--delete";
      delBtn.dataset.action = "delete-audit";
      delBtn.dataset.auditId = String(rec._id);
      delBtn.textContent = "Delete";

      tdAct.appendChild(editBtn);
      tdAct.appendChild(delBtn);
      tr.appendChild(tdAct);

      frag.appendChild(tr);
    }

    dom.auditTbody.textContent = "";
    dom.auditTbody.appendChild(frag);
  }

  function populateAuditVendorSuggestions() {
    const names = new Set();
    for (let i = 0; i < state.allRecords.length; i++) {
      if (state.allRecords[i].vendorName) names.add(state.allRecords[i].vendorName);
    }
    for (let i = 0; i < state.auditRecords.length; i++) {
      if (state.auditRecords[i].vendorName) names.add(state.auditRecords[i].vendorName);
    }
    const sorted = Array.from(names).sort(compareStringsNatural);
    const frag = document.createDocumentFragment();
    for (let i = 0; i < sorted.length; i++) {
      const opt = document.createElement("option");
      opt.value = sorted[i];
      frag.appendChild(opt);
    }
    dom.auditVendorSuggestions.textContent = "";
    dom.auditVendorSuggestions.appendChild(frag);
  }

  function openAuditEditorModal(auditId) {
    state.lastFocusedElement = document.activeElement;
    state.editingAuditId = typeof auditId === "number" ? auditId : null;
    state.pendingRemoveAuditFile = false;
    dom.auditFormErrorBanner.hidden = true;
    dom.auditFormErrorBanner.textContent = "";
    dom.auditFieldFile.value = "";

    populateAuditVendorSuggestions();

    if (state.editingAuditId !== null) {
      const rec = state.auditRecords.find((a) => a._id === state.editingAuditId);
      if (!rec) return;
      dom.auditEditorModalTitle.textContent = "Edit Audit Invoice";
      dom.auditFieldVendorName.value = rec.vendorName;
      dom.auditFieldDate.value = rec.auditDate;
      dom.auditFieldFundNumber.value = rec.fundNumber;
      dom.auditFieldDetails.value = rec.details;

      if (rec.docKey) {
        dom.auditFileName.textContent =
          "Attached: " + (rec.docFileName || "Scanned document");
        dom.auditFileStatus.hidden = false;
      } else {
        dom.auditFileStatus.hidden = true;
      }
    } else {
      dom.auditEditorModalTitle.textContent = "Add Audit Invoice";
      dom.auditFieldVendorName.value = "";
      dom.auditFieldDate.value = "";
      dom.auditFieldFundNumber.value = "";
      dom.auditFieldDetails.value = "";
      dom.auditFileStatus.hidden = true;
    }

    dom.auditEditorModalBackdrop.classList.add("is-open");
    dom.auditEditorModalBackdrop.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    dom.auditFieldVendorName.focus();
  }

  function closeAuditEditorModal() {
    dom.auditEditorModalBackdrop.classList.remove("is-open");
    dom.auditEditorModalBackdrop.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    state.editingAuditId = null;
    state.pendingRemoveAuditFile = false;
    if (state.lastFocusedElement && typeof state.lastFocusedElement.focus === "function") {
      state.lastFocusedElement.focus();
    }
    state.lastFocusedElement = null;
  }

  function handleAuditFormSubmit(e) {
    e.preventDefault();

    const vendorName = dom.auditFieldVendorName.value.trim();
    const auditDate = dom.auditFieldDate.value.trim();
    const fundNumber = dom.auditFieldFundNumber.value.trim();
    const details = dom.auditFieldDetails.value.trim();
    const selectedFile =
      dom.auditFieldFile.files && dom.auditFieldFile.files[0]
        ? dom.auditFieldFile.files[0]
        : null;

    if (!vendorName || !auditDate || !fundNumber) {
      dom.auditFormErrorBanner.textContent =
        "Please fill in Vendor Name, Date, and Fund Number.";
      dom.auditFormErrorBanner.hidden = false;
      return;
    }

    const existing =
      state.editingAuditId !== null
        ? state.auditRecords.find((a) => a._id === state.editingAuditId)
        : null;

    let docKey = existing ? existing.docKey : "";
    let docFileName = existing ? existing.docFileName : "";
    let docFileType = existing ? existing.docFileType : "";
    let oldKeyToDelete = "";

    Promise.resolve()
      .then(function () {
        if (selectedFile) {
          if (docKey) oldKeyToDelete = docKey;
          docKey =
            "aud_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8);
          docFileName = selectedFile.name;
          docFileType = selectedFile.type || "";
          return putStoredFile(docKey, selectedFile).then(function () {
            if (state.linkedDirHandle) {
              return writeAttachmentToLinkedFolder("audit", selectedFile);
            }
          });
        } else if (state.pendingRemoveAuditFile && docKey) {
          oldKeyToDelete = docKey;
          docKey = "";
          docFileName = "";
          docFileType = "";
        }
      })
      .then(function () {
        if (oldKeyToDelete) deleteStoredFile(oldKeyToDelete);

        let toastPrefix = "";
        if (state.editingAuditId !== null) {
          const idx = state.auditRecords.findIndex(
            (a) => a._id === state.editingAuditId
          );
          if (idx !== -1) {
            state.auditRecords[idx] = makeAuditObject(
              {
                vendorName,
                auditDate,
                fundNumber,
                details,
                docKey,
                docFileName,
                docFileType
              },
              state.editingAuditId
            );
          }
          toastPrefix = "Audit record updated";
        } else {
          const nextId =
            state.auditRecords.reduce((max, a) => (a._id > max ? a._id : max), -1) +
            1;
          state.auditRecords.unshift(
            makeAuditObject(
              {
                vendorName,
                auditDate,
                fundNumber,
                details,
                docKey,
                docFileName,
                docFileType
              },
              nextId
            )
          );
          toastPrefix = "New audit record added";
        }

        applyAuditFilterAndRender();
        persistAuditToStorage(toastPrefix);
        closeAuditEditorModal();
      })
      .catch(function () {
        dom.auditFormErrorBanner.textContent =
          "Could not save the scanned document in browser storage.";
        dom.auditFormErrorBanner.hidden = false;
      });
  }

  function openAuditDetails(rec) {
    if (!rec) return;
    state.lastFocusedElement = document.activeElement;
    state.activeAuditRecord = rec;

    dom.auditDetailVendorName.textContent = rec.vendorName;
    dom.auditDetailDate.textContent = rec.auditDate || "—";
    dom.auditDetailFundNumber.textContent = rec.fundNumber || "—";
    dom.auditDetailNotes.textContent = rec.details || "No additional details.";
    dom.auditDetailViewDocBtn.hidden = !rec.docKey;

    dom.auditDetailModalBackdrop.classList.add("is-open");
    dom.auditDetailModalBackdrop.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    dom.auditDetailCloseBtn.focus();
  }

  function closeAuditDetails() {
    if (!state.activeAuditRecord) return;
    state.activeAuditRecord = null;
    dom.auditDetailModalBackdrop.classList.remove("is-open");
    dom.auditDetailModalBackdrop.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    if (state.lastFocusedElement && typeof state.lastFocusedElement.focus === "function") {
      state.lastFocusedElement.focus();
    }
    state.lastFocusedElement = null;
  }

  // ==========================================================================
  // MODULE 3: SETTINGS — Dynamic Database Folder / Load / Save
  // ==========================================================================

  function buildDataJsContent() {
    const today = new Date().toISOString().slice(0, 10);
    const vendors = serializeVendorRecords();
    const audits = serializeAuditRecords();
    const labelConfig =
      window.LabelDesignerStorage && typeof window.LabelDesignerStorage.exportConfig === "function"
        ? window.LabelDesignerStorage.exportConfig()
        : null;
    const chartAccounts =
      window.ChartOfAccountsStorage && typeof window.ChartOfAccountsStorage.exportRecords === "function"
        ? window.ChartOfAccountsStorage.exportRecords()
        : Array.isArray(window.CHART_OF_ACCOUNTS)
          ? window.CHART_OF_ACCOUNTS
          : null;
    const lines = [
      "/**",
      " * ============================================================================",
      " * VENDOR, AUDIT & CHART OF ACCOUNTS DATA SOURCE (data.js)",
      " * Saved on " + today + " | Vendors: " + vendors.length + " | Audit: " + audits.length + (chartAccounts ? " | Chart Accounts: " + chartAccounts.length : ""),
      " * ============================================================================",
      " */",
      "",
      "window.FISCAL_RECORDS_META = " +
        JSON.stringify({ lastUpdated: today, datasetLabel: "Local Archive Index" }, null, 2) +
        ";",
      "",
      "window.FISCAL_RECORDS = " + JSON.stringify(vendors, null, 2) + ";",
      "",
      "window.AUDIT_RECORDS = " + JSON.stringify(audits, null, 2) + ";"
    ];
    if (labelConfig) {
      lines.push("");
      lines.push("window.LABEL_DESIGNER_CONFIG = " + JSON.stringify(labelConfig, null, 2) + ";");
    }
    if (Array.isArray(chartAccounts)) {
      lines.push("");
      lines.push("window.CHART_OF_ACCOUNTS = " + JSON.stringify(chartAccounts, null, 2) + ";");
    }
    lines.push("");
    return lines.join("\n");
  }

  function writeAttachmentToLinkedFolder(subfolder, file) {
    if (!state.linkedDirHandle || !file) return Promise.resolve();
    return state.linkedDirHandle
      .getDirectoryHandle(subfolder, { create: true })
      .then((subDir) => subDir.getFileHandle(file.name, { create: true }))
      .then((fileHandle) => fileHandle.createWritable())
      .then((writable) => writable.write(file).then(() => writable.close()))
      .catch(() => {});
  }

  function isCheckArchiveFiscalYear(fiscalYear) {
    const match = String(fiscalYear || "")
      .trim()
      .match(/^FY\s*(\d{2})\/(\d{2})$/i);
    if (!match) return false;
    return parseInt(match[1], 10) >= 26;
  }

  function sanitizePathSegment(value, maxLen) {
    let cleaned = String(value || "")
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/[. ]+$/g, "");
    if (maxLen && cleaned.length > maxLen) {
      cleaned = cleaned.slice(0, maxLen).trim().replace(/[. ]+$/g, "");
    }
    return cleaned;
  }

  function formatFiscalYearFolderName(fiscalYear) {
    const match = String(fiscalYear || "")
      .trim()
      .match(/^FY\s*(\d{2})\/(\d{2})$/i);
    if (!match) return sanitizePathSegment(fiscalYear || "FY", 24) || "FY";
    return "FY" + match[1] + "-" + match[2];
  }

  function formatCheckDateMmDdYyyy(dateStr) {
    const raw = String(dateStr || "").trim();
    const isoMatch = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (isoMatch) {
      return (
        isoMatch[2].padStart(2, "0") +
        "-" +
        isoMatch[3].padStart(2, "0") +
        "-" +
        isoMatch[1]
      );
    }
    const usMatch = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (usMatch) {
      return (
        usMatch[1].padStart(2, "0") +
        "-" +
        usMatch[2].padStart(2, "0") +
        "-" +
        usMatch[3]
      );
    }
    const now = new Date();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    const yyyy = String(now.getFullYear());
    return mm + "-" + dd + "-" + yyyy;
  }

  function normalizeRawCheckNumber(token) {
    return sanitizePathSegment(token, 32)
      .replace(/^CHK[\s\-_#]*/i, "")
      .replace(/^#+\s*/, "")
      .replace(/\s+/g, "");
  }

  function parseCheckNumberList(checkNumber) {
    const parts = String(checkNumber || "")
      .split(/[,;]+/)
      .map(normalizeRawCheckNumber)
      .filter(Boolean);
    const seen = new Set();
    const unique = [];
    for (let i = 0; i < parts.length; i++) {
      const key = parts[i].toUpperCase();
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(parts[i]);
      }
    }
    return unique;
  }

  function normalizeCheckCode(checkNumber) {
    const list = parseCheckNumberList(checkNumber);
    if (list.length === 0) return "";
    if (list.length === 1) return "CHK" + list[0];
    if (list.length === 2) return "CHK" + list[0] + "_" + list[1];
    return "CHK" + list[0] + "_" + list.length + "CHK";
  }

  function extractFileExtension(fileName) {
    const str = String(fileName || "").trim();
    const dotIdx = str.lastIndexOf(".");
    if (dotIdx > 0 && dotIdx < str.length - 1) {
      const ext = str.slice(dotIdx).toLowerCase().replace(/[^.a-z0-9]/g, "");
      if (ext.length >= 2 && ext.length <= 8) return ext;
    }
    return ".pdf";
  }

  function buildCheckArchiveTarget(meta, originalFileName) {
    const fyFolder = formatFiscalYearFolderName(meta.fiscalYear);
    const safeVendorId = sanitizePathSegment(meta.vendorId, 32) || "UNKNOWN";
    const safeVendorName = sanitizePathSegment(meta.vendorName, 70);
    const vendorFolder = safeVendorName
      ? safeVendorId + " - " + safeVendorName
      : safeVendorId;

    const checkCode = normalizeCheckCode(meta.checkNumber);
    const firstInvoice = sanitizePathSegment(
      String(meta.invoiceId || "").split(",")[0],
      32
    ).replace(/\s+/g, "");
    const primaryToken =
      checkCode || (firstInvoice ? "INV" + firstInvoice : "DOC");
    const dateToken = formatCheckDateMmDdYyyy(meta.invoiceDate);
    const baseName = primaryToken + "_" + dateToken;
    const ext = extractFileExtension(originalFileName);
    const fileName = baseName + ext;

    return {
      fyFolder: fyFolder,
      vendorIdPrefix: safeVendorId,
      vendorFolder: vendorFolder,
      baseName: baseName,
      ext: ext,
      fileName: fileName,
      relativePath: "invoices/" + fyFolder + "/" + vendorFolder + "/" + fileName
    };
  }

  async function findOrCreateVendorArchiveDir(fyDir, vendorIdPrefix, defaultFolderName) {
    const idLower = String(vendorIdPrefix || "").toLowerCase();
    if (idLower && typeof fyDir.entries === "function") {
      try {
        for await (const pair of fyDir.entries()) {
          const entryName = pair[0];
          const handle = pair[1];
          if (!handle || handle.kind !== "directory") continue;
          const lower = entryName.toLowerCase();
          if (
            lower === idLower ||
            lower.startsWith(idLower + " - ") ||
            lower.startsWith(idLower + "-")
          ) {
            return { dirHandle: handle, folderName: entryName };
          }
        }
      } catch (_err) {
        // Fallback to creating default folder name
      }
    }
    const created = await fyDir.getDirectoryHandle(defaultFolderName, { create: true });
    return { dirHandle: created, folderName: defaultFolderName };
  }

  async function resolveUniqueArchiveFileName(dirHandle, baseName, ext) {
    let candidate = baseName + ext;
    for (let attempt = 1; attempt <= 99; attempt++) {
      if (attempt > 1) candidate = baseName + "_" + attempt + ext;
      try {
        await dirHandle.getFileHandle(candidate, { create: false });
      } catch (err) {
        if (err && (err.name === "NotFoundError" || err.name === "TypeMismatchError")) {
          return candidate;
        }
        return candidate;
      }
    }
    return baseName + "_" + Date.now() + ext;
  }

  async function ensureHandleWritePermission(handle, allowPrompt) {
    if (!handle) return false;
    try {
      if (typeof handle.queryPermission === "function") {
        const current = await handle.queryPermission({ mode: "readwrite" });
        if (current === "granted") return true;
        if (allowPrompt && typeof handle.requestPermission === "function") {
          const requested = await handle.requestPermission({ mode: "readwrite" });
          return requested === "granted";
        }
        return false;
      }
      return true;
    } catch (_err) {
      return false;
    }
  }

  async function writeStructuredInvoiceToLinkedFolder(file, meta) {
    const target = buildCheckArchiveTarget(meta, file ? file.name : "");
    if (!state.linkedDirHandle || !file) {
      return {
        fileName: target.fileName,
        relativePath: target.relativePath,
        savedToDisk: false
      };
    }

    try {
      const granted = await ensureHandleWritePermission(state.linkedDirHandle, true);
      if (!granted) {
        return {
          fileName: target.fileName,
          relativePath: target.relativePath,
          savedToDisk: false
        };
      }
      const invoicesDir = await state.linkedDirHandle.getDirectoryHandle("invoices", {
        create: true
      });
      const fyDir = await invoicesDir.getDirectoryHandle(target.fyFolder, {
        create: true
      });
      const vendorResult = await findOrCreateVendorArchiveDir(
        fyDir,
        target.vendorIdPrefix,
        target.vendorFolder
      );
      const uniqueFileName = await resolveUniqueArchiveFileName(
        vendorResult.dirHandle,
        target.baseName,
        target.ext
      );
      const fileHandle = await vendorResult.dirHandle.getFileHandle(uniqueFileName, {
        create: true
      });
      const writable = await fileHandle.createWritable();
      await writable.write(file);
      await writable.close();

      return {
        fileName: uniqueFileName,
        relativePath:
          "invoices/" +
          target.fyFolder +
          "/" +
          vendorResult.folderName +
          "/" +
          uniqueFileName,
        savedToDisk: true
      };
    } catch (_err) {
      return {
        fileName: target.fileName,
        relativePath: target.relativePath,
        savedToDisk: false
      };
    }
  }

  async function readFileFromLinkedFolderPath(relativePath) {
    if (!state.linkedDirHandle || !relativePath) return null;
    const segments = String(relativePath)
      .split("/")
      .map((s) => s.trim())
      .filter(Boolean);
    if (segments.length === 0) return null;

    try {
      let currentDir = state.linkedDirHandle;
      for (let i = 0; i < segments.length - 1; i++) {
        currentDir = await currentDir.getDirectoryHandle(segments[i], { create: false });
      }
      const fileHandle = await currentDir.getFileHandle(segments[segments.length - 1], {
        create: false
      });
      const file = await fileHandle.getFile();
      return {
        name: file.name,
        type: file.type || "application/pdf",
        blob: file
      };
    } catch (_err) {
      return null;
    }
  }

  function updateLinkedStatusBanner(htmlMsg, isLinked) {
    if (!dom.linkedFolderStatus) return;
    dom.linkedFolderStatus.classList.toggle("is-linked", Boolean(isLinked));
    dom.linkedFolderStatus.innerHTML = htmlMsg;
  }

  function writeDataJsToLinkedFolder(silent, allowPrompt) {
    if (!state.linkedDirHandle) {
      if (!silent) showToast("Select a Data Folder first.");
      return Promise.resolve(false);
    }
    const content = buildDataJsContent();
    return ensureHandleWritePermission(state.linkedDirHandle, Boolean(allowPrompt))
      .then(function (granted) {
        if (!granted) return false;
        return state.linkedDirHandle
          .getFileHandle("data.js", { create: true })
          .then((fh) => fh.createWritable())
          .then((writable) => writable.write(content).then(() => writable.close()))
          .then(function () {
            const sig = getBaseDataSignature(serializeVendorRecords());
            state.baseDataJsSignature = sig;
            try {
              localStorage.setItem(STORAGE_KEY + "_sig", sig);
            } catch (_err) {}
            if (!silent) showToast("Saved data.js directly to linked folder.");
            return true;
          });
      })
      .catch(function () {
        if (!silent) {
          showToast("Could not write to folder. Use Download data.js instead.");
        }
        return false;
      });
  }

  function writeDataJsToLinkedFile(silent, allowPrompt) {
    if (!state.linkedFileHandle) {
      if (!silent) showToast("Link data.js first.");
      return Promise.resolve(false);
    }
    const content = buildDataJsContent();
    return ensureHandleWritePermission(state.linkedFileHandle, Boolean(allowPrompt))
      .then(function (granted) {
        if (!granted) return false;
        return state.linkedFileHandle
          .createWritable()
          .then((writable) => writable.write(content).then(() => writable.close()))
          .then(function () {
            const sig = getBaseDataSignature(serializeVendorRecords());
            state.baseDataJsSignature = sig;
            try {
              localStorage.setItem(STORAGE_KEY + "_sig", sig);
            } catch (_err) {}
            if (!silent) {
              showToast("Saved data.js directly to linked file.");
            }
            return true;
          });
      })
      .catch(function () {
        if (!silent) {
          showToast("Could not write to linked file. Use Download data.js instead.");
        }
        return false;
      });
  }

  function linkDataJsFile() {
    if (typeof window.showOpenFilePicker !== "function") {
      showToast(
        'Direct file linking requires Chrome/Edge. Use "Load data.js / .json" or "Download data.js".'
      );
      return;
    }

    window
      .showOpenFilePicker({
        types: [
          {
            description: "JavaScript Database (data.js)",
            accept: { "application/javascript": [".js"] }
          }
        ],
        multiple: false
      })
      .then(function (handles) {
        const fh = handles && handles[0];
        if (!fh) return;
        state.linkedFileHandle = fh;
        putSavedHandle("data_js_file", fh);
        if (dom.clearLinkBtn) dom.clearLinkBtn.disabled = false;

        return ensureHandleWritePermission(fh, true).then(function (granted) {
          updateLinkedStatusBanner(
            "Linked file: <strong>" +
              fh.name +
              "</strong>. " +
              (granted
                ? "Auto-sync active on Add / Edit / Delete."
                : "Read-only until write permission is granted on your next Save."),
            granted
          );

          // Always read and load the existing database file; never overwrite it when linking
          return fh.getFile().then(function (file) {
            return file.text().then(function (text) {
              if (/window\.(?:FISCAL_RECORDS|AUDIT_RECORDS|CHART_OF_ACCOUNTS)\s*=/.test(text)) {
                importDataFromText(text, fh.name);
              } else {
                showToast("Linked file: " + fh.name);
              }
            });
          });
        });
      })
      .catch(function (err) {
        if (err && err.name === "AbortError") return;
        showToast("Could not link data.js file. Use Select Data Folder or Load data.js / .json.");
      });
  }

  function clearLinkedDatabase() {
    state.linkedFileHandle = null;
    state.linkedDirHandle = null;
    deleteSavedHandle("data_js_file");
    deleteSavedHandle("data_folder");
    if (dom.clearLinkBtn) dom.clearLinkBtn.disabled = true;
    updateLinkedStatusBanner(
      "No database folder or file linked yet. Click <strong>Select Data Folder</strong> or <strong>Link data.js File</strong> to connect your existing <code>data.js</code> database, or use <strong>Clear Link</strong> to unlink.",
      false
    );
    showToast("Database link cleared.");
  }

  function restoreDiskSyncState() {
    try {
      state.autoDownloadDataJs = localStorage.getItem(AUTO_DOWNLOAD_KEY) === "1";
    } catch (_err) {
      state.autoDownloadDataJs = false;
    }
    if (dom.autoDownloadDataJsCheckbox) {
      dom.autoDownloadDataJsCheckbox.checked = state.autoDownloadDataJs;
    }

    Promise.all([
      getSavedHandle("data_js_file"),
      getSavedHandle("data_folder")
    ]).then(function (results) {
      const fh = results[0];
      const dh = results[1];

      if (fh && typeof fh.queryPermission === "function") {
        state.linkedFileHandle = fh;
        fh.queryPermission({ mode: "readwrite" }).then(function (perm) {
          if (dom.clearLinkBtn) dom.clearLinkBtn.disabled = false;
          if (perm === "granted") {
            updateLinkedStatusBanner(
              "Linked file: <strong>" +
                fh.name +
                "</strong>. Auto-sync active.",
              true
            );
          } else {
            updateLinkedStatusBanner(
              'Previously linked file: <strong>' +
                fh.name +
                '</strong>. Click <strong>Link data.js File</strong> to reload it, or <strong>Clear Link</strong> to unlink.',
              false
            );
          }
        });
      }

      if (dh && typeof dh.queryPermission === "function") {
        state.linkedDirHandle = dh;
        dh.queryPermission({ mode: "readwrite" }).then(function (perm) {
          if (dom.clearLinkBtn) dom.clearLinkBtn.disabled = false;
          if (!state.linkedFileHandle) {
            if (perm === "granted") {
              updateLinkedStatusBanner(
                "Linked folder: <strong>" +
                  dh.name +
                  "</strong>. Auto-sync active.",
                true
              );
            } else {
              updateLinkedStatusBanner(
                'Previously linked folder: <strong>' +
                  dh.name +
                  '</strong>. Click <strong>Select Data Folder</strong> to reload it, or <strong>Clear Link</strong> to unlink.',
                false
              );
            }
          }
        });
      }
    });
  }

  function selectDataFolder() {
    if (typeof window.showDirectoryPicker !== "function") {
      showToast(
        'Direct folder linking requires Chrome/Edge. Use "Load data.js / .json" or "Download data.js".'
      );
      return;
    }

    window
      .showDirectoryPicker({ mode: "readwrite" })
      .then(function (dirHandle) {
        // Prefer the newly selected folder so a stale linked file handle cannot shadow it
        state.linkedFileHandle = null;
        deleteSavedHandle("data_js_file");
        state.linkedDirHandle = dirHandle;
        putSavedHandle("data_folder", dirHandle);
        if (dom.clearLinkBtn) dom.clearLinkBtn.disabled = false;
        updateLinkedStatusBanner(
          "Linked folder: <strong>" +
            dirHandle.name +
            "</strong>. Edits will save automatically to <code>" +
            dirHandle.name +
            "/data.js</code> and scanned documents to subfolders.",
          true
        );

        // Always load existing data.js from the selected folder without overwriting it
        return dirHandle
          .getFileHandle("data.js")
          .then((fh) => fh.getFile())
          .then((file) => file.text())
          .then(function (text) {
            importDataFromText(text, dirHandle.name + "/data.js");
          })
          .catch(function () {
            showToast("Folder linked: " + dirHandle.name);
          });
      })
      .catch(function (err) {
        if (err && err.name === "AbortError") return;
        showToast("Folder access was blocked by the browser. Use Load / Download buttons.");
      });
  }

  function importDataFromText(text, sourceLabel) {
    let vendors = null;
    let audits = null;
    let chartAccounts = null;

    const trimmed = text.trim();
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      // JSON format
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        vendors = parsed;
      } else if (parsed && typeof parsed === "object") {
        if (Array.isArray(parsed.records)) vendors = parsed.records;
        else if (Array.isArray(parsed.FISCAL_RECORDS)) vendors = parsed.FISCAL_RECORDS;
        if (Array.isArray(parsed.auditRecords)) audits = parsed.auditRecords;
        else if (Array.isArray(parsed.AUDIT_RECORDS)) audits = parsed.AUDIT_RECORDS;
        if (Array.isArray(parsed.chartOfAccounts)) chartAccounts = parsed.chartOfAccounts;
        else if (Array.isArray(parsed.CHART_OF_ACCOUNTS)) chartAccounts = parsed.CHART_OF_ACCOUNTS;
      }
    } else {
      // data.js format: safely extract arrays
      const vMatch = text.match(/window\.FISCAL_RECORDS\s*=\s*(\[[\s\S]*?\]);/);
      if (vMatch) vendors = JSON.parse(vMatch[1]);
      const aMatch = text.match(/window\.AUDIT_RECORDS\s*=\s*(\[[\s\S]*?\]);/);
      if (aMatch) audits = JSON.parse(aMatch[1]);
      const lMatch = text.match(/window\.LABEL_DESIGNER_CONFIG\s*=\s*(\{[\s\S]*?\});/);
      if (lMatch && window.LabelDesignerStorage && typeof window.LabelDesignerStorage.importConfig === "function") {
        try {
          window.LabelDesignerStorage.importConfig(JSON.parse(lMatch[1]));
        } catch (_err) {}
      }
      const cMatch = text.match(/window\.CHART_OF_ACCOUNTS\s*=\s*(\[[\s\S]*?\]);/);
      if (cMatch) {
        try {
          chartAccounts = JSON.parse(cMatch[1]);
        } catch (_err) {}
      }
    }

    if (!Array.isArray(vendors) && !Array.isArray(audits) && !Array.isArray(chartAccounts)) {
      throw new Error("Invalid data format");
    }

    if (Array.isArray(vendors)) {
      state.allRecords = normalizeRecordList(vendors);
      const serializedVendors = serializeVendorRecords();
      window.FISCAL_RECORDS = serializedVendors;
      const sig = getBaseDataSignature(serializedVendors);
      state.baseDataJsSignature = sig;
      try {
        localStorage.setItem(STORAGE_KEY + "_sig", sig);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(serializedVendors));
      } catch (_err) {}
      populateFiscalYearFilter();
      syncDependentFilters();
      applyQueryFiltersAndSort(true);
    }

    if (Array.isArray(audits)) {
      state.auditRecords = normalizeAuditList(audits);
      const serializedAudits = serializeAuditRecords();
      window.AUDIT_RECORDS = serializedAudits;
      try {
        localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(serializedAudits));
      } catch (_err) {}
      applyAuditFilterAndRender();
    }

    if (
      Array.isArray(chartAccounts) &&
      window.ChartOfAccountsStorage &&
      typeof window.ChartOfAccountsStorage.importRecords === "function"
    ) {
      window.ChartOfAccountsStorage.importRecords(chartAccounts);
    }

    showToast("Loaded data from " + sourceLabel + ".");
  }

  // ==========================================================================
  // Vendor Editor (Add / Edit) & Shared Delete Confirmation
  // ==========================================================================

  function populateEditorDatalists() {
    const years = new Set(["FY 26/27", "FY 25/26", "FY 24/25"]);
    const boxes = new Set();
    const subjects = new Set(["Rent", "Childcare", "Insurance", "A/P Vendors"]);

    for (let i = 0; i < state.allRecords.length; i++) {
      const r = state.allRecords[i];
      if (r.fiscalYear) years.add(r.fiscalYear);
      if (r.box) boxes.add(r.box);
      if (r.subject) subjects.add(r.subject);
    }

    function fillDatalist(el, list) {
      const frag = document.createDocumentFragment();
      for (let i = 0; i < list.length; i++) {
        const opt = document.createElement("option");
        opt.value = list[i];
        frag.appendChild(opt);
      }
      el.textContent = "";
      el.appendChild(frag);
    }

    fillDatalist(
      dom.fiscalYearSuggestions,
      Array.from(years).sort((a, b) => compareStringsNatural(b, a))
    );
    fillDatalist(dom.boxSuggestions, Array.from(boxes).sort(compareStringsNatural));
    fillDatalist(
      dom.subjectSuggestions,
      Array.from(subjects).sort(compareStringsNatural)
    );
  }

  function updateEditorArchiveUI() {
    const rawFy = dom.fieldFiscalYear.value
      .trim()
      .toUpperCase()
      .replace(/^FY\s*(\d{2}\/\d{2})$/, "FY $1");
    const isStructuredFy = isCheckArchiveFiscalYear(rawFy);

    if (dom.fieldSubjectReq) dom.fieldSubjectReq.hidden = isStructuredFy;
    if (dom.fieldSubjectOpt) dom.fieldSubjectOpt.hidden = !isStructuredFy;

    if (!dom.invoiceArchivePreview) return;
    const selectedFile =
      dom.fieldInvoiceFile.files && dom.fieldInvoiceFile.files[0]
        ? dom.fieldInvoiceFile.files[0]
        : null;

    if (isStructuredFy && (selectedFile || dom.fieldVendorId.value.trim() || dom.fieldCheckNumber.value.trim())) {
      const preview = buildCheckArchiveTarget(
        {
          fiscalYear: rawFy,
          vendorId: dom.fieldVendorId.value.trim(),
          vendorName: dom.fieldVendorName.value.trim(),
          checkNumber: dom.fieldCheckNumber.value.trim(),
          invoiceId: dom.fieldInvoiceId.value.trim(),
          invoiceDate: dom.fieldInvoiceDate.value.trim()
        },
        selectedFile ? selectedFile.name : "packet.pdf"
      );
      dom.invoiceArchivePreview.textContent =
        "Auto-save path: " + preview.relativePath;
      dom.invoiceArchivePreview.hidden = false;
    } else {
      dom.invoiceArchivePreview.hidden = true;
      dom.invoiceArchivePreview.textContent = "";
    }
  }

  function setCheckOcrStatus(message, tone) {
    if (!dom.checkOcrStatus) return;
    if (!message) {
      dom.checkOcrStatus.hidden = true;
      dom.checkOcrStatus.textContent = "";
      dom.checkOcrStatus.classList.remove("is-warning", "is-error");
      return;
    }
    dom.checkOcrStatus.textContent = message;
    dom.checkOcrStatus.classList.toggle("is-warning", tone === "warning");
    dom.checkOcrStatus.classList.toggle("is-error", tone === "error");
    dom.checkOcrStatus.hidden = false;
  }

  async function runCheckStubAutofill(file) {
    if (!file) return;
    if (
      !window.OCRModule ||
      typeof window.OCRModule.extractCheckStubFromFile !== "function"
    ) {
      setCheckOcrStatus(
        "Auto-fill OCR module is not available. Please enter fields manually.",
        "warning"
      );
      return;
    }

    const pageSpec = dom.fieldCheckPages ? dom.fieldCheckPages.value.trim() || "1" : "1";
    if (dom.rescanCheckPdfBtn) dom.rescanCheckPdfBtn.disabled = true;
    setCheckOcrStatus("Reading check page(s) " + pageSpec + "...", "");

    try {
      const result = await window.OCRModule.extractCheckStubFromFile(
        file,
        pageSpec,
        function (progressMsg) {
          setCheckOcrStatus(progressMsg, "");
        }
      );

      let filledCount = 0;
      if (result.fiscalYear) {
        dom.fieldFiscalYear.value = result.fiscalYear;
        filledCount++;
      }
      if (result.vendorId) {
        dom.fieldVendorId.value = result.vendorId;
        filledCount++;
      }
      if (result.vendorName) {
        dom.fieldVendorName.value = result.vendorName;
        filledCount++;
      }
      if (result.checkNumber) {
        dom.fieldCheckNumber.value = result.checkNumber;
        filledCount++;
      }
      if (result.invoiceDate) {
        dom.fieldInvoiceDate.value = result.invoiceDate;
        filledCount++;
      }
      if (result.invoiceId) {
        dom.fieldInvoiceId.value = result.invoiceId;
        filledCount++;
      }
      if (result.description) {
        dom.fieldSubject.value = result.description;
        filledCount++;
      }

      updateEditorArchiveUI();

      if (filledCount === 0) {
        setCheckOcrStatus(
          "No check stub fields detected on page(s) " +
            result.pagesScanned.join(", ") +
            " (of " +
            result.totalPages +
            "). Try changing Check page(s) and click Auto-fill / Re-scan.",
          "warning"
        );
      } else {
        const summaryParts = [];
        if (result.checkNumbers && result.checkNumbers.length > 0) {
          summaryParts.push(
            result.checkNumbers.length === 1
              ? "Check #" + result.checkNumbers[0]
              : result.checkNumbers.length + " checks"
          );
        }
        if (result.invoices && result.invoices.length > 0) {
          summaryParts.push(
            result.invoices.length +
              (result.invoices.length === 1 ? " invoice" : " invoices")
          );
        }
        if (result.invoiceDate) {
          summaryParts.push(formatCheckDateMmDdYyyy(result.invoiceDate));
        }
        setCheckOcrStatus(
          "Auto-filled from page(s) " +
            result.pagesScanned.join(", ") +
            " (" +
            result.method +
            ")" +
            (summaryParts.length ? ": " + summaryParts.join(" · ") : "") +
            ". Please verify before saving.",
          ""
        );
      }
    } catch (err) {
      setCheckOcrStatus(
        "Could not auto-read check page(s): " +
          (err && err.message ? err.message : "Enter fields manually."),
        "error"
      );
    } finally {
      if (dom.rescanCheckPdfBtn) {
        dom.rescanCheckPdfBtn.disabled = !(
          dom.fieldInvoiceFile.files && dom.fieldInvoiceFile.files[0]
        );
      }
    }
  }

  function openEditorModal(recordId) {
    state.lastFocusedElement = document.activeElement;
    state.editingRecordId = typeof recordId === "number" ? recordId : null;
    state.pendingRemoveInvoice = false;
    dom.formErrorBanner.hidden = true;
    dom.formErrorBanner.textContent = "";
    dom.fieldInvoiceFile.value = "";
    if (dom.fieldCheckPages) dom.fieldCheckPages.value = "1";
    if (dom.rescanCheckPdfBtn) dom.rescanCheckPdfBtn.disabled = true;
    setCheckOcrStatus("", "");

    populateEditorDatalists();

    if (state.editingRecordId !== null) {
      const rec = state.allRecords.find((r) => r._id === state.editingRecordId);
      if (!rec) return;
      dom.editorModalTitle.textContent = "Edit Fiscal Record";
      dom.fieldFiscalYear.value = rec.fiscalYear;
      dom.fieldBox.value = rec.box;
      dom.fieldSubject.value = rec.subject;
      dom.fieldCheckNumber.value = rec.checkNumber || "";
      dom.fieldInvoiceId.value = rec.invoiceId || "";
      dom.fieldInvoiceDate.value = rec.invoiceDate || "";
      dom.fieldVendorId.value = rec.vendorId;
      dom.fieldVendorName.value = rec.vendorName;

      if (rec.invoiceKey || rec.invoiceFolderPath) {
        dom.invoiceFileName.textContent =
          "Attached: " + (rec.invoiceFolderPath || rec.invoiceFileName || "Invoice file");
        dom.invoiceFileStatus.hidden = false;
      } else {
        dom.invoiceFileStatus.hidden = true;
      }
    } else {
      dom.editorModalTitle.textContent = "Add Fiscal Record";
      let lastDefaults = { fiscalYear: "", box: "", subject: "" };
      try {
        const rawDefaults = localStorage.getItem(LAST_RECORD_DEFAULTS_KEY);
        if (rawDefaults) {
          const parsed = JSON.parse(rawDefaults);
          if (parsed && typeof parsed === "object") {
            lastDefaults = parsed;
          }
        }
      } catch (_err) {}
      dom.fieldFiscalYear.value = lastDefaults.fiscalYear || "";
      dom.fieldBox.value = lastDefaults.box || "";
      dom.fieldSubject.value = lastDefaults.subject || "";
      dom.fieldCheckNumber.value = "";
      dom.fieldInvoiceId.value = "";
      dom.fieldInvoiceDate.value = "";
      dom.fieldVendorId.value = "";
      dom.fieldVendorName.value = "";
      dom.invoiceFileStatus.hidden = true;
    }

    updateEditorArchiveUI();
    dom.editorModalBackdrop.classList.add("is-open");
    dom.editorModalBackdrop.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    dom.fieldFiscalYear.focus();
  }

  function closeEditorModal() {
    dom.editorModalBackdrop.classList.remove("is-open");
    dom.editorModalBackdrop.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    state.editingRecordId = null;
    state.pendingRemoveInvoice = false;
    if (state.lastFocusedElement && typeof state.lastFocusedElement.focus === "function") {
      state.lastFocusedElement.focus();
    }
    state.lastFocusedElement = null;
  }

  function handleFormSubmit(e) {
    e.preventDefault();

    const fiscalYear = dom.fieldFiscalYear.value
      .trim()
      .toUpperCase()
      .replace(/^FY\s*(\d{2}\/\d{2})$/, "FY $1");
    const box = dom.fieldBox.value.trim();
    const subject = dom.fieldSubject.value.trim();
    const checkNumber = dom.fieldCheckNumber.value.trim();
    const invoiceId = dom.fieldInvoiceId.value.trim();
    const invoiceDate = dom.fieldInvoiceDate.value.trim();
    const vendorId = dom.fieldVendorId.value.trim();
    const vendorName = dom.fieldVendorName.value.trim();
    const selectedFile =
      dom.fieldInvoiceFile.files && dom.fieldInvoiceFile.files[0]
        ? dom.fieldInvoiceFile.files[0]
        : null;

    if (!fiscalYear || !vendorId || !vendorName) {
      dom.formErrorBanner.textContent =
        "Please fill in Fiscal Year, Vendor ID, and Vendor Name.";
      dom.formErrorBanner.hidden = false;
      return;
    }

    if (!/^FY \d{2}\/\d{2}$/.test(fiscalYear)) {
      dom.formErrorBanner.textContent =
        "Fiscal Year must follow the format FY AA/AA (for example: FY 25/26 or FY 26/27).";
      dom.formErrorBanner.hidden = false;
      dom.fieldFiscalYear.focus();
      return;
    }

    const isStructuredFy = isCheckArchiveFiscalYear(fiscalYear);

    if (!isStructuredFy && !subject) {
      dom.formErrorBanner.textContent =
        "Please fill in Fiscal Year, Subject, Vendor ID, and Vendor Name.";
      dom.formErrorBanner.hidden = false;
      dom.fieldSubject.focus();
      return;
    }

    const normalizedVendorId = vendorId.toUpperCase();
    if (!isStructuredFy) {
      const duplicateVendor = state.allRecords.find(
        (r) =>
          r._id !== state.editingRecordId &&
          !isCheckArchiveFiscalYear(r.fiscalYear) &&
          String(r.vendorId || "").trim().toUpperCase() === normalizedVendorId
      );
      if (duplicateVendor) {
        dom.formErrorBanner.textContent =
          'Duplicate Vendor ID: "' +
          vendorId +
          '" already exists (' +
          (duplicateVendor.vendorName || "Existing record") +
          ").";
        dom.formErrorBanner.hidden = false;
        dom.fieldVendorId.focus();
        return;
      }
    } else if (checkNumber) {
      const incomingChecks = parseCheckNumberList(checkNumber).map((c) =>
        c.toUpperCase()
      );
      const duplicateCheck = state.allRecords.find(function (r) {
        if (r._id === state.editingRecordId) return false;
        if (r.fiscalYear !== fiscalYear) return false;
        if (String(r.vendorId || "").trim().toUpperCase() !== normalizedVendorId) {
          return false;
        }
        const existingChecks = parseCheckNumberList(r.checkNumber).map((c) =>
          c.toUpperCase()
        );
        return incomingChecks.some((chk) => existingChecks.includes(chk));
      });
      if (duplicateCheck) {
        dom.formErrorBanner.textContent =
          'Duplicate Check #: "' +
          checkNumber +
          '" overlaps an existing check for Vendor ID "' +
          vendorId +
          '" in ' +
          fiscalYear +
          ".";
        dom.formErrorBanner.hidden = false;
        dom.fieldCheckNumber.focus();
        return;
      }
    }

    try {
      localStorage.setItem(
        LAST_RECORD_DEFAULTS_KEY,
        JSON.stringify({ fiscalYear: fiscalYear, box: box, subject: subject })
      );
    } catch (_err) {}

    const existing =
      state.editingRecordId !== null
        ? state.allRecords.find((r) => r._id === state.editingRecordId)
        : null;

    let invoiceKey = existing ? existing.invoiceKey : "";
    let invoiceFileName = existing ? existing.invoiceFileName : "";
    let invoiceFileType = existing ? existing.invoiceFileType : "";
    let invoiceFolderPath = existing ? existing.invoiceFolderPath : "";
    let oldKeyToDelete = "";

    Promise.resolve()
      .then(function () {
        if (selectedFile) {
          if (invoiceKey) oldKeyToDelete = invoiceKey;
          invoiceKey =
            "inv_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8);
          invoiceFileType = selectedFile.type || "";

          if (isStructuredFy) {
            return writeStructuredInvoiceToLinkedFolder(selectedFile, {
              fiscalYear: fiscalYear,
              vendorId: vendorId,
              vendorName: vendorName,
              checkNumber: checkNumber,
              invoiceId: invoiceId,
              invoiceDate: invoiceDate
            }).then(function (archiveResult) {
              invoiceFileName = archiveResult.fileName;
              invoiceFolderPath = archiveResult.relativePath;
              return putStoredFile(invoiceKey, selectedFile, invoiceFileName);
            });
          }

          invoiceFileName = selectedFile.name;
          invoiceFolderPath = state.linkedDirHandle ? "invoices/" + selectedFile.name : "";
          return putStoredFile(invoiceKey, selectedFile, invoiceFileName).then(function () {
            if (state.linkedDirHandle) {
              return writeAttachmentToLinkedFolder("invoices", selectedFile);
            }
          });
        } else if (state.pendingRemoveInvoice && (invoiceKey || invoiceFolderPath)) {
          oldKeyToDelete = invoiceKey;
          invoiceKey = "";
          invoiceFileName = "";
          invoiceFileType = "";
          invoiceFolderPath = "";
        }
      })
      .then(function () {
        if (oldKeyToDelete) deleteStoredFile(oldKeyToDelete);

        let toastPrefix = "";
        if (state.editingRecordId !== null) {
          const idx = state.allRecords.findIndex(
            (r) => r._id === state.editingRecordId
          );
          if (idx !== -1) {
            state.allRecords[idx] = makeRecordObject(
              {
                fiscalYear,
                box,
                subject,
                checkNumber,
                invoiceId,
                invoiceDate,
                vendorId,
                vendorName,
                invoiceKey,
                invoiceFileName,
                invoiceFileType,
                invoiceFolderPath
              },
              state.editingRecordId
            );
          }
          toastPrefix = "Record updated";
        } else {
          const nextId =
            state.allRecords.reduce((max, r) => (r._id > max ? r._id : max), -1) +
            1;
          state.allRecords.unshift(
            makeRecordObject(
              {
                fiscalYear,
                box,
                subject,
                checkNumber,
                invoiceId,
                invoiceDate,
                vendorId,
                vendorName,
                invoiceKey,
                invoiceFileName,
                invoiceFileType,
                invoiceFolderPath
              },
              nextId
            )
          );
          toastPrefix = "New record added";
        }

        populateFiscalYearFilter();
        syncDependentFilters();
        applyQueryFiltersAndSort(false);
        closeEditorModal();
        persistRecordsToStorage(toastPrefix);
      })
      .catch(function () {
        dom.formErrorBanner.textContent =
          "Could not save the uploaded invoice file in browser storage.";
        dom.formErrorBanner.hidden = false;
      });
  }

  function openDeleteModal(type, id) {
    state.lastFocusedElement = document.activeElement;
    state.deleteTarget = { type: type, id: id };

    if (type === "audit") {
      const rec = state.auditRecords.find((a) => a._id === id);
      if (!rec) return;
      dom.deleteSummaryText.textContent = `Are you sure you want to delete the audit record for "${rec.vendorName}" (Fund: ${rec.fundNumber}, Date: ${rec.auditDate})?`;
    } else {
      const rec = state.allRecords.find((r) => r._id === id);
      if (!rec) return;
      dom.deleteSummaryText.textContent = `Are you sure you want to delete "${rec.vendorName}" (Vendor ID: ${rec.vendorId}, ${rec.fiscalYear}${rec.box ? ", " + rec.box : ""}, ${rec.subject})?`;
    }

    dom.deleteModalBackdrop.classList.add("is-open");
    dom.deleteModalBackdrop.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    dom.deleteConfirmBtn.focus();
  }

  function closeDeleteModal() {
    dom.deleteModalBackdrop.classList.remove("is-open");
    dom.deleteModalBackdrop.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    state.deleteTarget = null;
    if (state.lastFocusedElement && typeof state.lastFocusedElement.focus === "function") {
      state.lastFocusedElement.focus();
    }
    state.lastFocusedElement = null;
  }

  function confirmDeleteRecord() {
    if (!state.deleteTarget) return;
    const { type, id } = state.deleteTarget;

    if (type === "audit") {
      const rec = state.auditRecords.find((a) => a._id === id);
      if (rec && rec.docKey) deleteStoredFile(rec.docKey);
      state.auditRecords = state.auditRecords.filter((a) => a._id !== id);
      applyAuditFilterAndRender();
      closeDeleteModal();
      persistAuditToStorage("Audit record deleted");
    } else {
      const rec = state.allRecords.find((r) => r._id === id);
      if (rec && rec.invoiceKey) deleteStoredFile(rec.invoiceKey);
      state.allRecords = state.allRecords.filter((r) => r._id !== id);
      populateFiscalYearFilter();
      syncDependentFilters();
      applyQueryFiltersAndSort(false);
      closeDeleteModal();
      persistRecordsToStorage("Record deleted");
    }
  }

  // ==========================================================================
  // Shared Document / Invoice Preview Modal (Image / PDF)
  // ==========================================================================

  function openDocumentPreview(title, subtitle, fileKey, fallbackRelativePath) {
    if (!fileKey && !fallbackRelativePath) return;

    state.lastFocusedElement = document.activeElement;
    dom.invoiceModalTitle.textContent = title;
    dom.invoiceModalSubtitle.textContent = subtitle;
    dom.invoicePreviewStage.textContent = "Loading document...";
    dom.invoiceDownloadLink.hidden = true;

    dom.invoiceModalBackdrop.classList.add("is-open");
    dom.invoiceModalBackdrop.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    dom.invoiceCloseBtn.focus();

    (fileKey ? getStoredFile(fileKey) : Promise.resolve(null))
      .then(function (entry) {
        if (entry && entry.blob) return entry;
        if (fallbackRelativePath) {
          return readFileFromLinkedFolderPath(fallbackRelativePath);
        }
        return null;
      })
      .then(function (entry) {
        if (!entry || !entry.blob) {
          dom.invoicePreviewStage.textContent = "";
          const msg = document.createElement("p");
          msg.className = "invoice-preview-fallback";
          msg.textContent =
            "Document not found in this browser's local storage. Link the Data Folder or re-upload it via Edit.";
          dom.invoicePreviewStage.appendChild(msg);
          return;
        }

        if (state.activePreviewObjectUrl) {
          URL.revokeObjectURL(state.activePreviewObjectUrl);
        }
        const url = URL.createObjectURL(entry.blob);
        state.activePreviewObjectUrl = url;

        dom.invoiceDownloadLink.href = url;
        dom.invoiceDownloadLink.download = entry.name || "document";
        dom.invoiceDownloadLink.hidden = false;

        dom.invoicePreviewStage.textContent = "";
        const mime = (entry.type || "").toLowerCase();
        const nameLower = (entry.name || "").toLowerCase();

        if (mime.startsWith("image/") || /\.(png|jpe?g|gif|webp|bmp)$/.test(nameLower)) {
          const img = document.createElement("img");
          img.src = url;
          img.alt = entry.name || "Document image";
          img.className = "invoice-preview-img";
          dom.invoicePreviewStage.appendChild(img);
        } else if (mime === "application/pdf" || nameLower.endsWith(".pdf")) {
          const iframe = document.createElement("iframe");
          iframe.src = url;
          iframe.title = entry.name || "Document PDF";
          iframe.className = "invoice-preview-pdf";
          dom.invoicePreviewStage.appendChild(iframe);
        } else {
          const msg = document.createElement("p");
          msg.className = "invoice-preview-fallback";
          msg.textContent =
            'Preview unavailable for "' +
            (entry.name || "this file") +
            '". Click "Download File" below to open it.';
          dom.invoicePreviewStage.appendChild(msg);
        }
      })
      .catch(function () {
        dom.invoicePreviewStage.textContent = "";
        const msg = document.createElement("p");
        msg.className = "invoice-preview-fallback";
        msg.textContent = "Unable to load document from local browser storage.";
        dom.invoicePreviewStage.appendChild(msg);
      });
  }

  function closeInvoiceViewer() {
    dom.invoiceModalBackdrop.classList.remove("is-open");
    dom.invoiceModalBackdrop.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    dom.invoicePreviewStage.textContent = "";

    if (state.activePreviewObjectUrl) {
      URL.revokeObjectURL(state.activePreviewObjectUrl);
      state.activePreviewObjectUrl = null;
    }

    if (state.lastFocusedElement && typeof state.lastFocusedElement.focus === "function") {
      state.lastFocusedElement.focus();
    }
    state.lastFocusedElement = null;
  }

  // ==========================================================================
  // Export Helpers (Native Multi-Tab Excel .xlsx per BOX, CSV, data.js, JSON)
  // ==========================================================================

  const textEncoder = new TextEncoder();

  const CRC32_TABLE = (function () {
    const tbl = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      tbl[i] = c >>> 0;
    }
    return tbl;
  })();

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function buildStoreZip(files) {
    const now = new Date();
    const dosTime =
      ((now.getHours() & 0x1f) << 11) |
      ((now.getMinutes() & 0x3f) << 5) |
      ((now.getSeconds() >> 1) & 0x1f);
    const year = Math.max(1980, now.getFullYear());
    const dosDate =
      (((year - 1980) & 0x7f) << 9) |
      (((now.getMonth() + 1) & 0x0f) << 5) |
      (now.getDate() & 0x1f);

    const localChunks = [];
    const centralChunks = [];
    let offset = 0;

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const nameBytes = textEncoder.encode(f.name);
      const data = f.data instanceof Uint8Array ? f.data : textEncoder.encode(String(f.data));
      const crc = crc32(data);

      // Local file header (30 bytes + name)
      const localHdr = new Uint8Array(30 + nameBytes.length);
      const ldv = new DataView(localHdr.buffer);
      ldv.setUint32(0, 0x04034b50, true);
      ldv.setUint16(4, 20, true);
      ldv.setUint16(6, 0x0800, true); // UTF-8 filename flag
      ldv.setUint16(8, 0, true); // STORE
      ldv.setUint16(10, dosTime, true);
      ldv.setUint16(12, dosDate, true);
      ldv.setUint32(14, crc, true);
      ldv.setUint32(18, data.length >>> 0, true);
      ldv.setUint32(22, data.length >>> 0, true);
      ldv.setUint16(26, nameBytes.length, true);
      ldv.setUint16(28, 0, true);
      localHdr.set(nameBytes, 30);

      localChunks.push(localHdr, data);

      // Central directory header (46 bytes + name)
      const cdHdr = new Uint8Array(46 + nameBytes.length);
      const cdv = new DataView(cdHdr.buffer);
      cdv.setUint32(0, 0x02014b50, true);
      cdv.setUint16(4, 20, true);
      cdv.setUint16(6, 20, true);
      cdv.setUint16(8, 0x0800, true); // UTF-8
      cdv.setUint16(10, 0, true); // STORE
      cdv.setUint16(12, dosTime, true);
      cdv.setUint16(14, dosDate, true);
      cdv.setUint32(16, crc, true);
      cdv.setUint32(20, data.length >>> 0, true);
      cdv.setUint32(24, data.length >>> 0, true);
      cdv.setUint16(28, nameBytes.length, true);
      cdv.setUint16(30, 0, true);
      cdv.setUint16(32, 0, true);
      cdv.setUint16(34, 0, true);
      cdv.setUint16(36, 0, true);
      cdv.setUint32(38, 0, true);
      cdv.setUint32(42, offset >>> 0, true);
      cdHdr.set(nameBytes, 46);

      centralChunks.push(cdHdr);
      offset += localHdr.length + data.length;
    }

    let cdSize = 0;
    for (let i = 0; i < centralChunks.length; i++) {
      cdSize += centralChunks[i].length;
    }

    const eocd = new Uint8Array(22);
    const edv = new DataView(eocd.buffer);
    edv.setUint32(0, 0x06054b50, true);
    edv.setUint16(4, 0, true);
    edv.setUint16(6, 0, true);
    edv.setUint16(8, files.length, true);
    edv.setUint16(10, files.length, true);
    edv.setUint32(12, cdSize >>> 0, true);
    edv.setUint32(16, offset >>> 0, true);
    edv.setUint16(20, 0, true);

    const totalLen = offset + cdSize + eocd.length;
    const out = new Uint8Array(totalLen);
    let cursor = 0;
    for (let i = 0; i < localChunks.length; i++) {
      out.set(localChunks[i], cursor);
      cursor += localChunks[i].length;
    }
    for (let i = 0; i < centralChunks.length; i++) {
      out.set(centralChunks[i], cursor);
      cursor += centralChunks[i].length;
    }
    out.set(eocd, cursor);
    return out;
  }

  function escapeXml(str) {
    return String(str ?? "")
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function colIndexToLetters(idx) {
    let n = idx + 1;
    let res = "";
    while (n > 0) {
      const rem = (n - 1) % 26;
      res = String.fromCharCode(65 + rem) + res;
      n = Math.floor((n - 1) / 26);
    }
    return res;
  }

  function formatBoxTabLabel(rawBox) {
    const trimmed = String(rawBox || "").trim();
    if (!trimmed) return "";
    const m = trimmed.match(/^box\s*(\d+)$/i);
    if (m) return "BOX " + m[1];
    return trimmed;
  }

  function sanitizeExcelSheetName(rawName, usedLowerSet) {
    let base = String(rawName || "Sheet")
      .replace(/[:\\/?*\[\]]/g, "-")
      .replace(/^'+|'+$/g, "")
      .trim();
    if (!base) base = "Sheet";
    if (base.length > 31) base = base.slice(0, 31).trim();

    let candidate = base;
    let suffix = 2;
    while (usedLowerSet.has(candidate.toLowerCase())) {
      const tag = " (" + suffix + ")";
      candidate = base.slice(0, 31 - tag.length).trim() + tag;
      suffix += 1;
    }
    usedLowerSet.add(candidate.toLowerCase());
    return candidate;
  }

  function groupRecordsByBoxForSheets(records) {
    const boxMap = new Map();
    const unassigned = [];

    for (let i = 0; i < records.length; i++) {
      const r = records[i];
      const normLabel = formatBoxTabLabel(r.box);
      if (!normLabel) {
        unassigned.push(r);
      } else {
        const key = normLabel.toUpperCase();
        if (!boxMap.has(key)) {
          boxMap.set(key, { label: normLabel, rows: [] });
        }
        boxMap.get(key).rows.push(r);
      }
    }

    const groups = Array.from(boxMap.values()).sort(function (a, b) {
      return naturalCollator.compare(a.label, b.label);
    });

    if (unassigned.length > 0) {
      groups.push({ label: "Oficina", rows: unassigned });
    }

    const usedNames = new Set();
    return groups.map(function (g) {
      return {
        label: g.label,
        sheetName: sanitizeExcelSheetName(g.label, usedNames),
        rows: g.rows
      };
    });
  }

  function buildWorksheetXml(rows, isFirstSheet) {
    const headers = [
      "Fiscal Year",
      "BOX",
      "Subject",
      "Check #",
      "Invoice ID",
      "Date",
      "Vendor ID",
      "Vendor Name"
    ];
    const widths = [14, 14, 22, 16, 22, 14, 20, 42];
    const parts = [
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
      "<sheetViews>",
      '<sheetView workbookViewId="0"' + (isFirstSheet ? ' tabSelected="1"' : "") + ">",
      '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>',
      "</sheetView>",
      "</sheetViews>",
      '<sheetFormatPr defaultRowHeight="18"/>',
      "<cols>"
    ];

    for (let c = 0; c < widths.length; c++) {
      parts.push(
        '<col min="' +
          (c + 1) +
          '" max="' +
          (c + 1) +
          '" width="' +
          widths[c] +
          '" customWidth="1"/>'
      );
    }
    parts.push("</cols>");
    parts.push("<sheetData>");

    // Header row (row 1)
    parts.push('<row r="1" ht="22" customHeight="1">');
    for (let c = 0; c < headers.length; c++) {
      const ref = colIndexToLetters(c) + "1";
      parts.push(
        '<c r="' +
          ref +
          '" t="inlineStr" s="1"><is><t>' +
          escapeXml(headers[c]) +
          "</t></is></c>"
      );
    }
    parts.push("</row>");

    // Data rows
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const rowNum = i + 2;
      const vals = [
        r.fiscalYear,
        r.box,
        r.subject,
        r.checkNumber,
        r.invoiceId,
        r.invoiceDate,
        r.vendorId,
        r.vendorName
      ];
      parts.push('<row r="' + rowNum + '">');
      for (let c = 0; c < vals.length; c++) {
        const ref = colIndexToLetters(c) + rowNum;
        parts.push(
          '<c r="' +
            ref +
            '" t="inlineStr" s="0"><is><t xml:space="preserve">' +
            escapeXml(vals[c] || "") +
            "</t></is></c>"
        );
      }
      parts.push("</row>");
    }

    parts.push("</sheetData>");
    parts.push('<autoFilter ref="A1:H' + (rows.length + 1) + '"/>');
    parts.push("</worksheet>");
    return parts.join("");
  }

  function buildXlsxWorkbookBytes(sheets) {
    const contentTypesParts = [
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
      '<Default Extension="xml" ContentType="application/xml"/>',
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
    ];

    const workbookSheetsXml = [];
    const workbookRelsXml = [];
    const zipEntries = [
      {
        name: "_rels/.rels",
        data: textEncoder.encode(
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
            "</Relationships>"
        )
      }
    ];

    for (let i = 0; i < sheets.length; i++) {
      const idx = i + 1;
      const sh = sheets[i];
      contentTypesParts.push(
        '<Override PartName="/xl/worksheets/sheet' +
          idx +
          '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
      );
      workbookSheetsXml.push(
        '<sheet name="' +
          escapeXml(sh.sheetName) +
          '" sheetId="' +
          idx +
          '" r:id="rId' +
          idx +
          '"/>'
      );
      workbookRelsXml.push(
        '<Relationship Id="rId' +
          idx +
          '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' +
          idx +
          '.xml"/>'
      );
      zipEntries.push({
        name: "xl/worksheets/sheet" + idx + ".xml",
        data: textEncoder.encode(buildWorksheetXml(sh.rows, i === 0))
      });
    }

    const stylesRelId = "rId" + (sheets.length + 1);
    workbookRelsXml.push(
      '<Relationship Id="' +
        stylesRelId +
        '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
    );
    contentTypesParts.push("</Types>");

    zipEntries.unshift({
      name: "[Content_Types].xml",
      data: textEncoder.encode(contentTypesParts.join(""))
    });

    zipEntries.push({
      name: "xl/workbook.xml",
      data: textEncoder.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
          "<sheets>" +
          workbookSheetsXml.join("") +
          "</sheets></workbook>"
      )
    });

    zipEntries.push({
      name: "xl/_rels/workbook.xml.rels",
      data: textEncoder.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          workbookRelsXml.join("") +
          "</Relationships>"
      )
    });

    zipEntries.push({
      name: "xl/styles.xml",
      data: textEncoder.encode(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
          '<fonts count="2">' +
          '<font><sz val="11"/><name val="Calibri"/></font>' +
          '<font><b/><sz val="11"/><color rgb="FF1E3A8A"/><name val="Calibri"/></font>' +
          "</fonts>" +
          '<fills count="3">' +
          '<fill><patternFill patternType="none"/></fill>' +
          '<fill><patternFill patternType="gray125"/></fill>' +
          '<fill><patternFill patternType="solid"><fgColor rgb="FFEFF6FF"/><bgColor indexed="64"/></patternFill></fill>' +
          "</fills>" +
          '<borders count="2">' +
          "<border><left/><right/><top/><bottom/><diagonal/></border>" +
          '<border><left/><right/><top/><bottom style="thin"><color rgb="FFBFDBFE"/></bottom><diagonal/></border>' +
          "</borders>" +
          '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
          '<cellXfs count="2">' +
          '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
          '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>' +
          "</cellXfs>" +
          "</styleSheet>"
      )
    });

    return buildStoreZip(zipEntries);
  }

  function escapeCsvCell(value) {
    const str = String(value ?? "");
    if (/[",\r\n]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function formatExcelId(val) {
    const str = String(val ?? "");
    if (/^0\d+$/.test(str)) {
      return '="' + str.replace(/"/g, '""') + '"';
    }
    return escapeCsvCell(str);
  }

  function triggerFileDownload(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function exportToExcelXlsx(records, filenamePrefix) {
    if (!records || records.length === 0) {
      showToast("No records to export.");
      return;
    }

    const sheets = groupRecordsByBoxForSheets(records);
    const xlsxBytes = buildXlsxWorkbookBytes(sheets);
    const today = new Date().toISOString().slice(0, 10);

    triggerFileDownload(
      xlsxBytes,
      `${filenamePrefix}-${today}.xlsx`,
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    showToast(
      `Exported ${formatNumber(records.length)} records across ${sheets.length} BOX tab(s) (.xlsx).`
    );
  }

  function exportAuditToExcelCsv(records) {
    if (!records || records.length === 0) {
      showToast("No audit records to export.");
      return;
    }

    const lines = ["Vendor Name,Date,Fund Number,Details,Document File"];
    for (let i = 0; i < records.length; i++) {
      const r = records[i];
      lines.push(
        [
          escapeCsvCell(r.vendorName),
          escapeCsvCell(r.auditDate),
          formatExcelId(r.fundNumber),
          escapeCsvCell(r.details),
          escapeCsvCell(r.docFileName)
        ].join(",")
      );
    }

    const today = new Date().toISOString().slice(0, 10);
    triggerFileDownload(
      "\uFEFF" + lines.join("\r\n"),
      `audit-invoices-${today}.csv`,
      "text/csv;charset=utf-8;"
    );
    showToast(`Exported ${formatNumber(records.length)} audit records to Excel (.csv).`);
  }

  // ==========================================================================
  // Vendor Record Details Modal
  // ==========================================================================

  function openRecordDetails(record) {
    if (!record) return;

    state.lastFocusedElement = document.activeElement;
    state.activeRecord = record;

    const hasBox = Boolean(record.box);
    dom.detailLocationCallout.classList.toggle("is-unboxed", !hasBox);
    dom.detailBoxValue.textContent = hasBox
      ? record.box
      : "Not Box-Indexed (" + record.fiscalYear + ")";
    dom.detailYearBadge.textContent = record.fiscalYear;

    dom.detailVendorName.textContent = record.vendorName;
    dom.detailVendorId.textContent = record.vendorId;
    dom.detailFiscalYear.textContent = record.fiscalYear;
    dom.detailBoxText.textContent = hasBox ? record.box : "Not assigned";
    dom.detailSubject.textContent = record.subject || "—";
    if (dom.detailCheckNumber) {
      dom.detailCheckNumber.textContent = record.checkNumber || "—";
    }
    dom.detailInvoiceId.textContent = record.invoiceId || "—";
    dom.detailInvoiceDate.textContent = record.invoiceDate || "—";
    if (dom.detailFilePathItem && dom.detailFilePath) {
      const displayPath = record.invoiceFolderPath || record.invoiceFileName || "";
      dom.detailFilePath.textContent = displayPath || "—";
      dom.detailFilePathItem.hidden = !displayPath;
    }
    dom.copyVendorIdBtn.textContent = "Copy ID";
    dom.detailViewInvoiceBtn.hidden = !(record.invoiceKey || record.invoiceFolderPath);

    const related = state.allRecords.filter(
      (r) => r._id !== record._id && r.vendorId === record.vendorId
    );

    if (related.length > 0) {
      dom.relatedRecordsSection.hidden = false;
      dom.relatedRecordsTitle.textContent =
        "Other Records for Vendor ID " +
        record.vendorId +
        " (" +
        related.length +
        ")";

      const frag = document.createDocumentFragment();
      for (let i = 0; i < related.length; i++) {
        const rel = related[i];
        const li = document.createElement("li");
        li.className = "related-item";

        const loc = document.createElement("span");
        loc.className = "related-item-loc";
        loc.textContent =
          rel.fiscalYear + (rel.box ? " · " + rel.box : " · No BOX");

        const subj = document.createElement("span");
        subj.textContent = rel.subject;

        li.appendChild(loc);
        li.appendChild(subj);
        frag.appendChild(li);
      }

      dom.relatedRecordsList.textContent = "";
      dom.relatedRecordsList.appendChild(frag);
    } else {
      dom.relatedRecordsSection.hidden = true;
      dom.relatedRecordsList.textContent = "";
    }

    dom.modalBackdrop.classList.add("is-open");
    dom.modalBackdrop.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    dom.detailCloseBtn.focus();
  }

  function closeRecordDetails() {
    if (!state.activeRecord) return;
    state.activeRecord = null;
    dom.modalBackdrop.classList.remove("is-open");
    dom.modalBackdrop.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";

    if (
      state.lastFocusedElement &&
      typeof state.lastFocusedElement.focus === "function"
    ) {
      state.lastFocusedElement.focus();
    }
    state.lastFocusedElement = null;
  }

  function copyVendorId() {
    if (!state.activeRecord) return;
    const text = state.activeRecord.vendorId;

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        function () {
          dom.copyVendorIdBtn.textContent = "Copied";
          setTimeout(function () {
            dom.copyVendorIdBtn.textContent = "Copy ID";
          }, 1500);
        },
        function () {
          fallbackCopy(text);
        }
      );
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      dom.copyVendorIdBtn.textContent = "Copied";
      setTimeout(function () {
        dom.copyVendorIdBtn.textContent = "Copy ID";
      }, 1500);
    } catch (_err) {}
    document.body.removeChild(ta);
  }

  // ==========================================================================
  // Clear All Filters & Search
  // ==========================================================================

  function clearAllFilters() {
    state.query = "";
    state.fiscalYear = "";
    state.box = "";
    state.subject = "";

    dom.searchInput.value = "";
    dom.fiscalYearFilter.value = "";

    syncDependentFilters();
    applyQueryFiltersAndSort(true);
    dom.searchInput.focus();
  }

  // ==========================================================================
  // Event Listeners
  // ==========================================================================

  function bindEvents() {
    // Sidebar navigation
    dom.sidebarToggleBtn.addEventListener("click", toggleSidebar);
    dom.navSearchBtn.addEventListener("click", function () {
      setView("search");
    });
    dom.navAuditBtn.addEventListener("click", function () {
      setView("audit");
    });
    if (dom.navOcrBtn) {
      dom.navOcrBtn.addEventListener("click", function () {
        setView("ocr");
      });
    }
    if (dom.navLabelsBtn) {
      dom.navLabelsBtn.addEventListener("click", function () {
        setView("labels");
      });
    }
    if (dom.navChartAccountsBtn) {
      dom.navChartAccountsBtn.addEventListener("click", function () {
        setView("chartAccounts");
      });
    }
    dom.navSettingsBtn.addEventListener("click", function () {
      setView("settings");
    });

    // Search Vendor controls
    dom.searchInput.addEventListener("input", function (e) {
      state.query = e.target.value;
      applyQueryFiltersAndSort(true);
    });

    dom.clearSearchBtn.addEventListener("click", function () {
      state.query = "";
      dom.searchInput.value = "";
      applyQueryFiltersAndSort(true);
      dom.searchInput.focus();
    });

    dom.fiscalYearFilter.addEventListener("change", function (e) {
      state.fiscalYear = e.target.value;
      syncDependentFilters();
      applyQueryFiltersAndSort(true);
    });

    dom.boxFilter.addEventListener("change", function (e) {
      state.box = e.target.value;
      syncDependentFilters();
      applyQueryFiltersAndSort(true);
    });

    dom.subjectFilter.addEventListener("change", function (e) {
      state.subject = e.target.value;
      applyQueryFiltersAndSort(true);
    });

    dom.clearFiltersBtn.addEventListener("click", clearAllFilters);
    dom.emptyClearBtn.addEventListener("click", clearAllFilters);

    dom.exportFilteredBtn.addEventListener("click", function () {
      exportToExcelXlsx(state.filteredRecords, "vendor-records-by-box");
    });

    dom.addRecordBtn.addEventListener("click", function () {
      openEditorModal(null);
    });

    // Audit controls
    dom.auditSearchInput.addEventListener("input", function (e) {
      state.auditQuery = e.target.value;
      applyAuditFilterAndRender();
    });

    dom.clearAuditSearchBtn.addEventListener("click", function () {
      state.auditQuery = "";
      dom.auditSearchInput.value = "";
      applyAuditFilterAndRender();
      dom.auditSearchInput.focus();
    });

    dom.addAuditBtn.addEventListener("click", function () {
      openAuditEditorModal(null);
    });

    dom.exportAuditExcelBtn.addEventListener("click", function () {
      exportAuditToExcelCsv(state.filteredAuditRecords);
    });

    dom.auditTbody.addEventListener("click", function (e) {
      const btn = e.target.closest("button[data-action]");
      if (btn) {
        e.stopPropagation();
        const id = parseInt(btn.dataset.auditId, 10);
        const rec = state.auditRecords.find((a) => a._id === id);
        if (!rec) return;
        if (btn.dataset.action === "view-audit-doc") {
          openDocumentPreview(
            "Audit Document — " + rec.vendorName,
            "Fund: " +
              rec.fundNumber +
              (rec.auditDate ? " · " + rec.auditDate : "") +
              (rec.docFileName ? " · " + rec.docFileName : ""),
            rec.docKey
          );
        } else if (btn.dataset.action === "edit-audit") {
          openAuditEditorModal(id);
        } else if (btn.dataset.action === "delete-audit") {
          openDeleteModal("audit", id);
        }
        return;
      }

      const tr = e.target.closest("tr[data-audit-id]");
      if (!tr) return;
      const id = parseInt(tr.dataset.auditId, 10);
      const rec = state.auditRecords.find((a) => a._id === id);
      if (rec) openAuditDetails(rec);
    });

    // Audit Editor Modal
    dom.auditForm.addEventListener("submit", handleAuditFormSubmit);
    dom.auditEditorCloseBtn.addEventListener("click", closeAuditEditorModal);
    dom.auditEditorCancelBtn.addEventListener("click", closeAuditEditorModal);
    dom.auditEditorModalBackdrop.addEventListener("click", function (e) {
      if (e.target === dom.auditEditorModalBackdrop) closeAuditEditorModal();
    });

    dom.removeAuditFileBtn.addEventListener("click", function () {
      state.pendingRemoveAuditFile = true;
      dom.auditFieldFile.value = "";
      dom.auditFileStatus.hidden = true;
    });

    dom.auditFieldFile.addEventListener("change", function () {
      if (dom.auditFieldFile.files && dom.auditFieldFile.files[0]) {
        state.pendingRemoveAuditFile = false;
        dom.auditFileName.textContent =
          "Selected: " + dom.auditFieldFile.files[0].name;
        dom.auditFileStatus.hidden = false;
      }
    });

    // Audit Detail Modal
    dom.auditDetailCloseBtn.addEventListener("click", closeAuditDetails);
    dom.auditDetailFooterCloseBtn.addEventListener("click", closeAuditDetails);
    dom.auditDetailModalBackdrop.addEventListener("click", function (e) {
      if (e.target === dom.auditDetailModalBackdrop) closeAuditDetails();
    });
    dom.auditDetailViewDocBtn.addEventListener("click", function () {
      const rec = state.activeAuditRecord;
      closeAuditDetails();
      if (rec && rec.docKey) {
        openDocumentPreview(
          "Audit Document — " + rec.vendorName,
          "Fund: " +
            rec.fundNumber +
            (rec.auditDate ? " · " + rec.auditDate : "") +
            (rec.docFileName ? " · " + rec.docFileName : ""),
          rec.docKey
        );
      }
    });

    // Settings controls
    dom.selectDataFolderBtn.addEventListener("click", selectDataFolder);
    if (dom.linkDataFileBtn) {
      dom.linkDataFileBtn.addEventListener("click", linkDataJsFile);
    }
    if (dom.clearLinkBtn) {
      dom.clearLinkBtn.addEventListener("click", function () {
        clearLinkedDatabase();
      });
    }
    if (dom.autoDownloadDataJsCheckbox) {
      dom.autoDownloadDataJsCheckbox.addEventListener("change", function (e) {
        state.autoDownloadDataJs = Boolean(e.target.checked);
        try {
          localStorage.setItem(
            AUTO_DOWNLOAD_KEY,
            state.autoDownloadDataJs ? "1" : "0"
          );
        } catch (_err) {}
        showToast(
          state.autoDownloadDataJs
            ? "Auto-download of data.js enabled after every change."
            : "Auto-download of data.js disabled."
        );
      });
    }

    dom.loadDataFileBtn.addEventListener("click", function () {
      dom.loadDataFileInput.value = "";
      dom.loadDataFileInput.click();
    });

    dom.loadDataFileInput.addEventListener("change", function () {
      const file =
        dom.loadDataFileInput.files && dom.loadDataFileInput.files[0];
      if (!file) return;
      file
        .text()
        .then(function (text) {
          importDataFromText(text, file.name);
        })
        .catch(function () {
          showToast("Invalid file format. Please select a valid data.js or .json file.");
        });
    });

    dom.downloadDataJsBtn.addEventListener("click", function () {
      triggerFileDownload(
        buildDataJsContent(),
        "data.js",
        "application/javascript;charset=utf-8;"
      );
      showToast("Downloaded data.js.");
    });

    dom.downloadBackupJsonBtn.addEventListener("click", function () {
      const today = new Date().toISOString().slice(0, 10);
      const chartAccounts =
        window.ChartOfAccountsStorage &&
        typeof window.ChartOfAccountsStorage.exportRecords === "function"
          ? window.ChartOfAccountsStorage.exportRecords()
          : Array.isArray(window.CHART_OF_ACCOUNTS)
            ? window.CHART_OF_ACCOUNTS
            : [];
      const payload = JSON.stringify(
        {
          lastUpdated: today,
          records: serializeVendorRecords(),
          auditRecords: serializeAuditRecords(),
          chartOfAccounts: chartAccounts
        },
        null,
        2
      );
      triggerFileDownload(
        payload,
        `vendor-data-backup-${today}.json`,
        "application/json;charset=utf-8;"
      );
      showToast("Downloaded JSON backup.");
    });

    // Vendor Editor Modal
    dom.recordForm.addEventListener("submit", handleFormSubmit);
    dom.editorCloseBtn.addEventListener("click", closeEditorModal);
    dom.editorCancelBtn.addEventListener("click", closeEditorModal);
    dom.editorModalBackdrop.addEventListener("click", function (e) {
      if (e.target === dom.editorModalBackdrop) closeEditorModal();
    });

    dom.removeInvoiceFileBtn.addEventListener("click", function () {
      state.pendingRemoveInvoice = true;
      dom.fieldInvoiceFile.value = "";
      dom.invoiceFileStatus.hidden = true;
      if (dom.rescanCheckPdfBtn) dom.rescanCheckPdfBtn.disabled = true;
      setCheckOcrStatus("", "");
      updateEditorArchiveUI();
    });

    dom.fieldInvoiceFile.addEventListener("change", function () {
      const file =
        dom.fieldInvoiceFile.files && dom.fieldInvoiceFile.files[0]
          ? dom.fieldInvoiceFile.files[0]
          : null;
      if (file) {
        state.pendingRemoveInvoice = false;
        dom.invoiceFileName.textContent = "Selected: " + file.name;
        dom.invoiceFileStatus.hidden = false;
        if (dom.rescanCheckPdfBtn) dom.rescanCheckPdfBtn.disabled = false;
        runCheckStubAutofill(file);
      } else {
        if (dom.rescanCheckPdfBtn) dom.rescanCheckPdfBtn.disabled = true;
        setCheckOcrStatus("", "");
      }
      updateEditorArchiveUI();
    });

    if (dom.rescanCheckPdfBtn) {
      dom.rescanCheckPdfBtn.addEventListener("click", function () {
        const file =
          dom.fieldInvoiceFile.files && dom.fieldInvoiceFile.files[0]
            ? dom.fieldInvoiceFile.files[0]
            : null;
        if (file) runCheckStubAutofill(file);
      });
    }

    if (dom.fieldCheckPages) {
      dom.fieldCheckPages.addEventListener("keydown", function (e) {
        if (e.key === "Enter") {
          e.preventDefault();
          const file =
            dom.fieldInvoiceFile.files && dom.fieldInvoiceFile.files[0]
              ? dom.fieldInvoiceFile.files[0]
              : null;
          if (file) runCheckStubAutofill(file);
        }
      });
    }

    [
      dom.fieldFiscalYear,
      dom.fieldVendorId,
      dom.fieldVendorName,
      dom.fieldCheckNumber,
      dom.fieldInvoiceId,
      dom.fieldInvoiceDate
    ].forEach(function (el) {
      if (!el) return;
      el.addEventListener("input", updateEditorArchiveUI);
      el.addEventListener("change", updateEditorArchiveUI);
    });

    dom.fieldVendorId.addEventListener("blur", function () {
      const idNorm = dom.fieldVendorId.value.trim().toUpperCase();
      if (!idNorm || dom.fieldVendorName.value.trim()) return;
      const match = state.allRecords.find(
        (r) => String(r.vendorId || "").trim().toUpperCase() === idNorm && r.vendorName
      );
      if (match) {
        dom.fieldVendorName.value = match.vendorName;
        updateEditorArchiveUI();
      }
    });

    // Document / Invoice Preview Modal
    dom.invoiceCloseBtn.addEventListener("click", closeInvoiceViewer);
    dom.invoiceFooterCloseBtn.addEventListener("click", closeInvoiceViewer);
    dom.invoiceModalBackdrop.addEventListener("click", function (e) {
      if (e.target === dom.invoiceModalBackdrop) closeInvoiceViewer();
    });

    // Delete Modal
    dom.deleteCloseBtn.addEventListener("click", closeDeleteModal);
    dom.deleteCancelBtn.addEventListener("click", closeDeleteModal);
    dom.deleteConfirmBtn.addEventListener("click", confirmDeleteRecord);
    dom.deleteModalBackdrop.addEventListener("click", function (e) {
      if (e.target === dom.deleteModalBackdrop) closeDeleteModal();
    });

    // Column sorting
    for (let i = 0; i < dom.sortButtons.length; i++) {
      dom.sortButtons[i].addEventListener("click", function () {
        const key = this.dataset.sort;
        if (state.useDefaultOrder || state.sortKey !== key) {
          state.useDefaultOrder = false;
          state.sortKey = key;
          state.sortDir = "asc";
        } else {
          state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
        }
        applyQueryFiltersAndSort(false);
      });
    }

    // Page size dropdown
    dom.pageSizeSelect.addEventListener("change", function (e) {
      const parsed = parseInt(e.target.value, 10);
      state.pageSize = Number.isFinite(parsed) && parsed > 0 ? parsed : 25;
      state.page = 1;
      renderTable();
      renderPagination();
      dom.tableScroll.scrollTop = 0;
    });

    // Vendor table row click & action buttons
    dom.recordsTbody.addEventListener("click", function (e) {
      const actionBtn = e.target.closest("button[data-action]");
      if (actionBtn) {
        e.stopPropagation();
        const id = parseInt(actionBtn.dataset.recordId, 10);
        const rec = state.allRecords.find((r) => r._id === id);
        if (!rec) return;

        if (actionBtn.dataset.action === "view-invoice") {
          openDocumentPreview(
            "Invoice — " + (rec.checkNumber || rec.invoiceId || rec.vendorName),
            rec.vendorName +
              (rec.invoiceDate ? " · " + rec.invoiceDate : "") +
              (rec.invoiceFolderPath
                ? " · " + rec.invoiceFolderPath
                : rec.invoiceFileName
                  ? " · " + rec.invoiceFileName
                  : ""),
            rec.invoiceKey,
            rec.invoiceFolderPath
          );
        } else if (actionBtn.dataset.action === "edit") {
          openEditorModal(id);
        } else if (actionBtn.dataset.action === "delete") {
          openDeleteModal("vendor", id);
        }
        return;
      }

      const tr = e.target.closest("tr[data-record-id]");
      if (!tr) return;
      const id = parseInt(tr.dataset.recordId, 10);
      const record = state.allRecords.find((r) => r._id === id);
      if (record) openRecordDetails(record);
    });

    dom.recordsTbody.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " ") return;
      if (e.target.closest("button")) return;
      const tr = e.target.closest("tr[data-record-id]");
      if (!tr) return;
      e.preventDefault();
      const id = parseInt(tr.dataset.recordId, 10);
      const record = state.allRecords.find((r) => r._id === id);
      if (record) openRecordDetails(record);
    });

    // Vendor Detail Modal actions
    dom.detailCloseBtn.addEventListener("click", closeRecordDetails);
    dom.detailFooterCloseBtn.addEventListener("click", closeRecordDetails);
    dom.copyVendorIdBtn.addEventListener("click", copyVendorId);
    dom.detailViewInvoiceBtn.addEventListener("click", function () {
      const rec = state.activeRecord;
      closeRecordDetails();
      if (rec && (rec.invoiceKey || rec.invoiceFolderPath)) {
        openDocumentPreview(
          "Invoice — " + (rec.checkNumber || rec.invoiceId || rec.vendorName),
          rec.vendorName +
            (rec.invoiceDate ? " · " + rec.invoiceDate : "") +
            (rec.invoiceFolderPath
              ? " · " + rec.invoiceFolderPath
              : rec.invoiceFileName
                ? " · " + rec.invoiceFileName
                : ""),
          rec.invoiceKey,
          rec.invoiceFolderPath
        );
      }
    });
    dom.modalBackdrop.addEventListener("click", function (e) {
      if (e.target === dom.modalBackdrop) closeRecordDetails();
    });

    // Global keyboard shortcuts
    document.addEventListener("keydown", function (e) {
      const ocrModal = document.getElementById("ocrDocModalBackdrop");
      if (e.key === "Escape") {
        if (ocrModal && ocrModal.classList.contains("is-open")) {
          e.preventDefault();
          if (window.OCRModule && typeof window.OCRModule.closeDocViewer === "function") {
            window.OCRModule.closeDocViewer();
          }
          return;
        }
        if (dom.invoiceModalBackdrop.classList.contains("is-open")) {
          e.preventDefault();
          closeInvoiceViewer();
          return;
        }
        if (dom.deleteModalBackdrop.classList.contains("is-open")) {
          e.preventDefault();
          closeDeleteModal();
          return;
        }
        if (dom.auditEditorModalBackdrop.classList.contains("is-open")) {
          e.preventDefault();
          closeAuditEditorModal();
          return;
        }
        if (dom.auditDetailModalBackdrop.classList.contains("is-open")) {
          e.preventDefault();
          closeAuditDetails();
          return;
        }
        if (dom.editorModalBackdrop.classList.contains("is-open")) {
          e.preventDefault();
          closeEditorModal();
          return;
        }
        if (state.activeRecord) {
          e.preventDefault();
          closeRecordDetails();
          return;
        }
        if (document.activeElement === dom.searchInput && state.query) {
          e.preventDefault();
          state.query = "";
          dom.searchInput.value = "";
          applyQueryFiltersAndSort(true);
        }
        return;
      }

      if (
        e.key === "/" &&
        state.activeView === "search" &&
        !state.activeRecord &&
        !(ocrModal && ocrModal.classList.contains("is-open")) &&
        !dom.invoiceModalBackdrop.classList.contains("is-open") &&
        !dom.editorModalBackdrop.classList.contains("is-open") &&
        !dom.deleteModalBackdrop.classList.contains("is-open") &&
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
  // Initialization
  // ==========================================================================

  function init() {
    restoreSidebarState();
    loadRecords();
    populateFiscalYearFilter();
    syncDependentFilters();
    bindEvents();
    restoreDiskSyncState();
    applyQueryFiltersAndSort(true);
    applyAuditFilterAndRender();
  }

  window.AppDataSync = {
    sync: function (toastPrefix) {
      syncDataJsToDisk(toastPrefix);
    }
  };

  window.VendorStorageExport = {
    formatBoxTabLabel: formatBoxTabLabel,
    sanitizeExcelSheetName: sanitizeExcelSheetName,
    groupRecordsByBoxForSheets: groupRecordsByBoxForSheets,
    buildXlsxWorkbookBytes: buildXlsxWorkbookBytes
  };

  window.VendorRecordsAPI = {
    lookupVendorIdByName: function (vendorName) {
      const target = String(vendorName || "")
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, " ")
        .trim();
      if (!target) return "";
      const exact = state.allRecords.find(function (r) {
        if (!r.vendorId || !r.vendorName) return false;
        const cand = String(r.vendorName)
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, " ")
          .trim();
        return cand === target;
      });
      if (exact) return exact.vendorId;
      const partial = state.allRecords.find(function (r) {
        if (!r.vendorId || !r.vendorName) return false;
        const cand = String(r.vendorName)
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, " ")
          .trim();
        return cand.length >= 4 && (cand.includes(target) || target.includes(cand));
      });
      return partial ? partial.vendorId : "";
    },

    previewCheckArchivePath: function (meta, fileName) {
      const fy = String((meta && meta.fiscalYear) || "")
        .trim()
        .toUpperCase()
        .replace(/^FY\s*(\d{2}\/\d{2})$/, "FY $1");
      if (!isCheckArchiveFiscalYear(fy)) {
        return "invoices/" + (fileName || "check.pdf");
      }
      return buildCheckArchiveTarget(
        {
          fiscalYear: fy,
          vendorId: (meta && meta.vendorId) || "",
          vendorName: (meta && meta.vendorName) || "",
          checkNumber: (meta && meta.checkNumber) || "",
          invoiceId: (meta && meta.invoiceId) || "",
          invoiceDate: (meta && meta.invoiceDate) || ""
        },
        fileName || "check.pdf"
      ).relativePath;
    },

    saveCheckPacketRecord: async function (fields, file) {
      const fiscalYear = String((fields && fields.fiscalYear) || "")
        .trim()
        .toUpperCase()
        .replace(/^FY\s*(\d{2}\/\d{2})$/, "FY $1");
      const box = String((fields && fields.box) || "").trim();
      const subject = String((fields && fields.subject) || "").trim();
      const checkNumber = String((fields && fields.checkNumber) || "").trim();
      const invoiceId = String((fields && fields.invoiceId) || "").trim();
      const invoiceDate = String((fields && fields.invoiceDate) || "").trim();
      const vendorId = String((fields && fields.vendorId) || "").trim();
      const vendorName = String((fields && fields.vendorName) || "").trim();

      if (!fiscalYear || !/^FY \d{2}\/\d{2}$/.test(fiscalYear)) {
        throw new Error("Fiscal Year must follow FY AA/AA (e.g. FY 26/27).");
      }
      if (!vendorId || !vendorName) {
        throw new Error("Vendor ID and Vendor Name are required.");
      }

      const isStructuredFy = isCheckArchiveFiscalYear(fiscalYear);
      const normalizedVendorId = vendorId.toUpperCase();

      if (isStructuredFy && checkNumber) {
        const incomingChecks = parseCheckNumberList(checkNumber).map((c) => c.toUpperCase());
        const dup = state.allRecords.find(function (r) {
          if (r.fiscalYear !== fiscalYear) return false;
          if (String(r.vendorId || "").trim().toUpperCase() !== normalizedVendorId) return false;
          const existingChecks = parseCheckNumberList(r.checkNumber).map((c) => c.toUpperCase());
          return incomingChecks.some((chk) => existingChecks.includes(chk));
        });
        if (dup) {
          throw new Error(
            'Duplicate Check # "' + checkNumber + '" already exists for ' + vendorId + " in " + fiscalYear + "."
          );
        }
      }

      let invoiceKey = "";
      let invoiceFileName = "";
      let invoiceFileType = "";
      let invoiceFolderPath = "";

      if (file) {
        invoiceKey = "inv_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8);
        invoiceFileType = file.type || "";
        if (isStructuredFy) {
          const archiveResult = await writeStructuredInvoiceToLinkedFolder(file, {
            fiscalYear: fiscalYear,
            vendorId: vendorId,
            vendorName: vendorName,
            checkNumber: checkNumber,
            invoiceId: invoiceId,
            invoiceDate: invoiceDate
          });
          invoiceFileName = archiveResult.fileName;
          invoiceFolderPath = archiveResult.relativePath;
          await putStoredFile(invoiceKey, file, invoiceFileName);
        } else {
          invoiceFileName = file.name;
          invoiceFolderPath = state.linkedDirHandle ? "invoices/" + file.name : "";
          await putStoredFile(invoiceKey, file, invoiceFileName);
          if (state.linkedDirHandle) {
            await writeAttachmentToLinkedFolder("invoices", file);
          }
        }
      }

      const nextId =
        state.allRecords.reduce((max, r) => (r._id > max ? r._id : max), -1) + 1;
      const newRec = makeRecordObject(
        {
          fiscalYear: fiscalYear,
          box: box,
          subject: subject,
          checkNumber: checkNumber,
          invoiceId: invoiceId,
          invoiceDate: invoiceDate,
          vendorId: vendorId,
          vendorName: vendorName,
          invoiceKey: invoiceKey,
          invoiceFileName: invoiceFileName,
          invoiceFileType: invoiceFileType,
          invoiceFolderPath: invoiceFolderPath
        },
        nextId
      );
      state.allRecords.unshift(newRec);

      populateFiscalYearFilter();
      syncDependentFilters();
      applyQueryFiltersAndSort(false);
      persistRecordsToStorage("Check record saved");

      return {
        record: newRec,
        savedPath: invoiceFolderPath || invoiceFileName
      };
    }
  };

  init();
})();
