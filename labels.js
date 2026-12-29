/**
 * ============================================================================
 * LABEL DESIGNER & PRINTING MODULE (labels.js)
 * Pure Vanilla JavaScript ES6+ | Offline file:// Compatible | Zero Dependencies
 *
 * Features:
 *  - Storage Box Labels (multi-subcategory with independent alpha ranges)
 *  - Employee / Record Folder Labels (single & batch from window.FISCAL_RECORDS)
 *  - Interactive Visual Editor (inline edit, pointer drag-and-drop, rulers, grid)
 *  - Built-in & Custom Reusable Templates (localStorage persisted)
 *  - Configurable US Letter Print Sheet (Portrait/Landscape, Mixed/Repeat)
 *  - Exact Physical-Dimension CSS Printing (@page + physical inches)
 *  - Offline Zero-Dependency Pure-JS Multi-Page PDF Generator (exact 72pt/in)
 * ============================================================================
 */

(function () {
  "use strict";

  const TEMPLATES_STORAGE_KEY = "label_designer_templates_v1";
  const PALETTES_STORAGE_KEY = "label_designer_palettes_v1";
  const QUEUE_STORAGE_KEY = "label_designer_queue_v1";
  const PX_PER_IN = 96;
  const CM_PER_IN = 2.54;

  // ==========================================================================
  // Discrete Professional Color Palettes (Reference-Aligned: Blue/White/Neutral)
  // ==========================================================================

  const COLOR_THEMES = {
    "corporate-blue": {
      name: "Corporate Blue & Ice",
      accent: "#1d4ed8",
      title: "#0f295c",
      text: "#0f172a",
      muted: "#475569",
      pillBg: "#e8f0fe",
      pillBorder: "#c7dbfc",
      pillText: "#0f295c",
      badgeBg: "#1e3a8a",
      badgeText: "#ffffff",
      border: "#93c5fd"
    },
    "navy-classic": {
      name: "Deep Navy & Mist",
      accent: "#1e3a8a",
      title: "#0f172a",
      text: "#1e293b",
      muted: "#475569",
      pillBg: "#eef2ff",
      pillBorder: "#c7d2fe",
      pillText: "#1e3a8a",
      badgeBg: "#0f295c",
      badgeText: "#ffffff",
      border: "#94a3b8"
    },
    "slate-neutral": {
      name: "Slate Neutral & Blue Accent",
      accent: "#2563eb",
      title: "#0f172a",
      text: "#1e293b",
      muted: "#64748b",
      pillBg: "#f1f5f9",
      pillBorder: "#cbd5e1",
      pillText: "#0f172a",
      badgeBg: "#334155",
      badgeText: "#ffffff",
      border: "#cbd5e1"
    },
    "teal-accent": {
      name: "Steel Teal & White",
      accent: "#0f766e",
      title: "#134e4a",
      text: "#0f172a",
      muted: "#475569",
      pillBg: "#f0fdfa",
      pillBorder: "#99f6e4",
      pillText: "#134e4a",
      badgeBg: "#115e59",
      badgeText: "#ffffff",
      border: "#5eead4"
    },
    "charcoal-minimal": {
      name: "Charcoal & Light Gray",
      accent: "#374151",
      title: "#111827",
      text: "#1f2937",
      muted: "#6b7280",
      pillBg: "#f3f4f6",
      pillBorder: "#d1d5db",
      pillText: "#111827",
      badgeBg: "#1f2937",
      badgeText: "#ffffff",
      border: "#9ca3af"
    },
    monochrome: {
      name: "Monochrome Print",
      accent: "#111827",
      title: "#000000",
      text: "#000000",
      muted: "#374151",
      pillBg: "#f8fafc",
      pillBorder: "#475569",
      pillText: "#000000",
      badgeBg: "#000000",
      badgeText: "#ffffff",
      border: "#111827"
    }
  };

  const FONT_STACKS = {
    sans: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
    geometric: 'Calibri, "Trebuchet MS", "Segoe UI", Arial, sans-serif',
    condensed: '"Arial Narrow", "Roboto Condensed", "Segoe UI", Arial, sans-serif',
    mono: '"SFMono-Regular", Consolas, "Liberation Mono", Menlo, "Courier New", monospace',
    serif: 'Georgia, "Times New Roman", Times, serif'
  };

  // ==========================================================================
  // Crisp Vector SVG Icons (Offline, Zero External Requests)
  // ==========================================================================

  const ICONS = {
    users: {
      label: "Employees",
      svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>'
    },
    car: {
      label: "Mileage",
      svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 17h14v-5l-2-5H7l-2 5v5z"/><circle cx="7.5" cy="17.5" r="1.5"/><circle cx="16.5" cy="17.5" r="1.5"/><path d="M5 12h14"/></svg>'
    },
    gradcap: {
      label: "Training",
      svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10L12 5 2 10l10 5 10-5z"/><path d="M6 12v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5"/></svg>'
    },
    childcare: {
      label: "Childcare",
      svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="7" r="4"/><path d="M5.5 21a6.5 6.5 0 0 1 13 0"/><path d="M12 13.5c-1.1-1-3-.5-3 1 0 1.4 3 3 3 3s3-1.6 3-3c0-1.5-1.9-2-3-1z"/></svg>'
    },
    document: {
      label: "Insurance / Docs",
      svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>'
    },
    building: {
      label: "Rent / Facilities",
      svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="9" y1="6" x2="9" y2="6.01"/><line x1="15" y1="6" x2="15" y2="6.01"/><line x1="9" y1="10" x2="9" y2="10.01"/><line x1="15" y1="10" x2="15" y2="10.01"/><line x1="9" y1="14" x2="9" y2="14.01"/><line x1="15" y1="14" x2="15" y2="14.01"/><path d="M9 22v-4h6v4"/></svg>'
    },
    folder: {
      label: "Folder",
      svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>'
    },
    box: {
      label: "Archive Box",
      svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>'
    },
    dollar: {
      label: "A/P Finance",
      svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>'
    },
    briefcase: {
      label: "HR / Admin",
      svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>'
    },
    none: {
      label: "No Icon",
      svg: ""
    }
  };

  // ==========================================================================
  // Built-in Templates (Preserved Defaults)
  // ==========================================================================

  const BUILTIN_TEMPLATES = [
    {
      id: "tpl-box-large",
      name: "BOX LABEL — LARGE",
      builtin: true,
      kind: "box",
      widthIn: 6.0,
      heightIn: 3.5,
      style: {
        fontFamily: "sans",
        titleSizePt: 26,
        bodySizePt: 15,
        align: "center",
        paddingMm: 8,
        gapPx: 10,
        borderStyle: "solid",
        borderWidthPx: 2,
        radiusPx: 10,
        theme: "corporate-blue",
        showTopBar: true,
        showIcons: true,
        uppercase: true
      },
      data: {
        title: "EMPLOYEES",
        icon: "users",
        boxNumber: "BOX 01",
        footerNote: "",
        subcategories: [
          { icon: "car", name: "MILEAGE", range: "A–L" },
          { icon: "gradcap", name: "TRAINING", range: "B–H" }
        ]
      },
      offsets: {}
    },
    {
      id: "tpl-box-medium",
      name: "BOX LABEL — MEDIUM",
      builtin: true,
      kind: "box",
      widthIn: 4.0,
      heightIn: 2.5,
      style: {
        fontFamily: "sans",
        titleSizePt: 19,
        bodySizePt: 12,
        align: "center",
        paddingMm: 6,
        gapPx: 7,
        borderStyle: "solid",
        borderWidthPx: 2,
        radiusPx: 8,
        theme: "corporate-blue",
        showTopBar: true,
        showIcons: true,
        uppercase: true
      },
      data: {
        title: "EMPLOYEES",
        icon: "users",
        boxNumber: "BOX 02",
        footerNote: "",
        subcategories: [
          { icon: "car", name: "MILEAGE", range: "M–Z" },
          { icon: "gradcap", name: "TRAINING", range: "I–Z" }
        ]
      },
      offsets: {}
    },
    {
      id: "tpl-employee-folder",
      name: "EMPLOYEE FOLDER LABEL",
      builtin: true,
      kind: "folder",
      widthIn: 3.5,
      heightIn: 1.35,
      style: {
        fontFamily: "sans",
        titleSizePt: 13,
        bodySizePt: 9,
        align: "left",
        paddingMm: 4,
        gapPx: 5,
        borderStyle: "solid",
        borderWidthPx: 1,
        radiusPx: 6,
        theme: "corporate-blue",
        showTopBar: true,
        showIcons: true,
        uppercase: true
      },
      data: {
        recordId: "EMP-001",
        fullName: "COLLAHUA, MARTIN",
        category: "EMPLOYEES",
        subcategory: "MILEAGE",
        range: "A–L",
        boxNumber: "BOX 01",
        icon: "car"
      },
      offsets: {}
    },
    {
      id: "tpl-category-label",
      name: "CATEGORY LABEL",
      builtin: true,
      kind: "box",
      widthIn: 5.0,
      heightIn: 2.8,
      style: {
        fontFamily: "sans",
        titleSizePt: 23,
        bodySizePt: 16,
        align: "center",
        paddingMm: 7,
        gapPx: 10,
        borderStyle: "solid",
        borderWidthPx: 2,
        radiusPx: 10,
        theme: "corporate-blue",
        showTopBar: true,
        showIcons: true,
        uppercase: true
      },
      data: {
        title: "CHILDCARE",
        icon: "childcare",
        boxNumber: "BOX 03",
        footerNote: "",
        subcategories: [{ icon: "none", name: "", range: "A–L" }]
      },
      offsets: {}
    },
    {
      id: "tpl-custom-label",
      name: "CUSTOM LABEL",
      builtin: true,
      kind: "box",
      widthIn: 4.0,
      heightIn: 2.0,
      style: {
        fontFamily: "sans",
        titleSizePt: 18,
        bodySizePt: 12,
        align: "center",
        paddingMm: 5,
        gapPx: 6,
        borderStyle: "solid",
        borderWidthPx: 1,
        radiusPx: 6,
        theme: "slate-neutral",
        showTopBar: false,
        showIcons: true,
        uppercase: true
      },
      data: {
        title: "A/P VENDORS",
        icon: "dollar",
        boxNumber: "BOX 01",
        footerNote: "FY 24/25",
        subcategories: [{ icon: "folder", name: "INVOICES", range: "A–Z" }]
      },
      offsets: {}
    }
  ];

  // Quick reference layout presets (explicitly labeled as Layout Presets)
  const BOX_LAYOUT_PRESETS = {
    emp1: {
      title: "EMPLOYEES",
      icon: "users",
      boxNumber: "BOX 01",
      footerNote: "",
      subcategories: [
        { icon: "car", name: "MILEAGE", range: "A–L" },
        { icon: "gradcap", name: "TRAINING", range: "B–H" }
      ]
    },
    emp2: {
      title: "EMPLOYEES",
      icon: "users",
      boxNumber: "BOX 02",
      footerNote: "",
      subcategories: [
        { icon: "car", name: "MILEAGE", range: "M–Z" },
        { icon: "gradcap", name: "TRAINING", range: "I–Z" }
      ]
    },
    childcare: {
      title: "CHILDCARE",
      icon: "childcare",
      boxNumber: "BOX 03",
      footerNote: "",
      subcategories: [{ icon: "none", name: "", range: "A–L" }]
    },
    insurance: {
      title: "INSURANCE / RENT",
      icon: "document",
      boxNumber: "BOX 04",
      footerNote: "",
      subcategories: [{ icon: "none", name: "", range: "A–Z" }]
    }
  };

  // ==========================================================================
  // Utility Helpers
  // ==========================================================================

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function uid(prefix) {
    return (prefix || "lbl") + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
  }

  function showToast(msg) {
    const toast = document.getElementById("appToast");
    if (!toast) return;
    toast.textContent = msg;
    toast.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () {
      toast.hidden = true;
    }, 3200);
  }

  function getSystemRecords() {
    return Array.isArray(window.FISCAL_RECORDS) ? window.FISCAL_RECORDS : [];
  }

  function formatDisplayUnit(inches, unit) {
    if (unit === "cm") {
      return (inches * CM_PER_IN).toFixed(2);
    }
    return Number(inches).toFixed(2);
  }

  function parseToInches(val, unit) {
    const n = parseFloat(val);
    if (!Number.isFinite(n) || n <= 0) return 1;
    return unit === "cm" ? n / CM_PER_IN : n;
  }

  function computeAlphaRangeFromNames(names) {
    const letters = names
      .map((n) => String(n || "").trim().toUpperCase())
      .filter(Boolean)
      .map((s) => {
        const m = s.match(/[A-Z]/);
        return m ? m[0] : s[0];
      })
      .sort();
    if (!letters.length) return "A–Z";
    const first = letters[0];
    const last = letters[letters.length - 1];
    return first === last ? first : first + "–" + last;
  }

  function suggestRangeForName(name, subcategory) {
    const clean = String(name || "").trim().toUpperCase();
    const m = clean.match(/[A-Z]/);
    const ch = m ? m[0] : "A";
    const sub = String(subcategory || "").trim().toUpperCase();
    if (sub === "TRAINING") {
      return ch <= "H" ? "B–H" : "I–Z";
    }
    return ch <= "L" ? "A–L" : "M–Z";
  }

  function normalizeTextCase(text, uppercase) {
    const s = String(text == null ? "" : text);
    return uppercase ? s.toUpperCase() : s;
  }

  // ==========================================================================
  // Module State
  // ==========================================================================

  const state = {
    activeTab: "box", // "box" | "folder" | "print"
    unit: "in", // "in" | "cm"
    zoom: 1,
    showRuler: true,
    showGrid: true,
    dragMode: false,

    templates: [],
    customPalettes: [],
    selectedTemplateId: "tpl-box-large",

    // Separate active designs for Box & Folder so switching tabs never loses work
    boxDesign: null,
    folderDesign: null,

    // Print Queue (array of frozen label snapshots)
    queue: [],

    // Folder batch selection indices (by record key)
    selectedRecordKeys: new Set(),
    folderRecordSearch: "",
    folderRecordSubject: "",

    // Print Sheet settings
    sheet: {
      source: "queue", // "queue" | "repeat"
      repeatCount: 4,
      paper: "letter",
      orientation: "portrait", // "portrait" | "landscape"
      cols: 1,
      rows: 3,
      gapXIn: 0.25,
      gapYIn: 0.25,
      marginTopIn: 0.35,
      marginBottomIn: 0.35,
      marginLeftIn: 0.35,
      marginRightIn: 0.35,
      cutGuides: true,
      centerGrid: true,
      currentPage: 1
    },

    initialized: false
  };

  // ==========================================================================
  // Persistence (Templates & Queue in localStorage — data.js untouched!)
  // ==========================================================================

  function loadTemplates() {
    const defaults = deepClone(BUILTIN_TEMPLATES);
    let custom = [];
    try {
      const raw = localStorage.getItem(TEMPLATES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          custom = parsed.filter((t) => t && t.id && !t.builtin);
        }
      }
    } catch (_err) {
      custom = [];
    }
    state.templates = defaults.concat(custom);
  }

  function saveCustomTemplates() {
    const custom = state.templates.filter((t) => !t.builtin);
    try {
      localStorage.setItem(TEMPLATES_STORAGE_KEY, JSON.stringify(custom));
    } catch (_err) {
      showToast("Could not save template to browser storage.");
    }
  }

  function loadPalettes() {
    try {
      const raw = localStorage.getItem(PALETTES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          state.customPalettes = parsed.filter((p) => p && p.id && p.name && p.colors);
          return;
        }
      }
    } catch (_err) {
      // Ignore
    }
    state.customPalettes = [];
  }

  function saveCustomPalettes() {
    try {
      localStorage.setItem(PALETTES_STORAGE_KEY, JSON.stringify(state.customPalettes));
    } catch (_err) {
      showToast("Could not save color palette to browser storage.");
    }
  }

  function loadQueue() {
    try {
      const raw = localStorage.getItem(QUEUE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          state.queue = parsed;
          return;
        }
      }
    } catch (_err) {
      // Ignore
    }
    state.queue = [];
  }

  function saveQueue() {
    try {
      localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(state.queue));
    } catch (_err) {
      // Ignore
    }
  }

  function getActiveDesign() {
    return state.activeTab === "folder" ? state.folderDesign : state.boxDesign;
  }

  function setActiveDesign(design) {
    if (design.kind === "folder") {
      state.folderDesign = design;
    } else {
      state.boxDesign = design;
    }
  }

  // ==========================================================================
  // DOM Cache
  // ==========================================================================

  const dom = {};

  function cacheDom() {
    const ids = [
      "labelsView",
      "lblTabBox",
      "lblTabFolder",
      "lblTabFolderSheet",
      "lblTabPrint",
      "lblTabQueuePill",
      "lblQueueCountBadge",
      "lblQuickAddQueueBtn",
      "lblHeaderPrintBtn",
      "lblHeaderPdfBtn",
      "lblDesignerWorkspace",
      "lblPrintWorkspace",
      "lblFolderSheetWorkspace",
      "lblTemplateSelect",
      "lblSaveTemplateBtn",
      "lblDuplicateDesignBtn",
      "lblResetDesignBtn",
      "lblDeleteTemplateBtn",
      "lblBoxControlsCard",
      "lblFolderControlsCard",
      "lblSyncBoxesBtn",
      "lblSystemBoxSelect",
      "lblLoadSystemBoxBtn",
      "lblQueueAllSystemBoxesBtn",
      "lblBoxTitleInput",
      "lblBoxIconSelect",
      "lblBoxNumberInput",
      "lblBoxFooterInput",
      "lblAddSubcatBtn",
      "lblSubcatList",
      "lblRefreshFolderRecordsBtn",
      "lblFolderRecordSearch",
      "lblFolderRecordSubjectFilter",
      "lblFolderSelectedCount",
      "lblSelectAllRecordsBtn",
      "lblClearRecordsBtn",
      "lblBatchQueueBtn",
      "lblFolderRecordList",
      "lblFolderIdInput",
      "lblFolderIdUpBtn",
      "lblFolderIdDownBtn",
      "lblFolderIdYInput",
      "lblFolderShowIdCheck",
      "lblFolderBoxInput",
      "lblFolderShowBoxCheck",
      "lblFolderNameInput",
      "lblFolderNameUpBtn",
      "lblFolderNameDownBtn",
      "lblFolderNameYInput",
      "lblFolderCategoryInput",
      "lblFolderShowCategoryCheck",
      "lblFolderSubcatInput",
      "lblFolderShowSubcatCheck",
      "lblFolderRangeInput",
      "lblFolderShowRangeCheck",
      "lblFolderIconSelect",
      "lblFolderShowIconCheck",
      "lblFolderFiscalYearInput",
      "lblFolderShowFiscalYearCheck",
      "lblWidthInput",
      "lblHeightInput",
      "lblFontFamilySelect",
      "lblTitleSizeInput",
      "lblBodySizeInput",
      "lblAlignSelect",
      "lblPaddingInput",
      "lblGapInput",
      "lblBorderStyleSelect",
      "lblBorderWidthInput",
      "lblRadiusInput",
      "lblThemeSelect",
      "lblDeletePaletteBtn",
      "lblCustomColorsPanel",
      "lblSavePaletteBtn",
      "lblResetCustomColorsBtn",
      "lblColorAccent",
      "lblColorTitle",
      "lblColorPillBg",
      "lblColorPillText",
      "lblColorBadgeBg",
      "lblColorBadgeText",
      "lblColorBorder",
      "lblColorLabelBg",
      "lblShowTopBarCheck",
      "lblShowIconsCheck",
      "lblUppercaseCheck",
      "lblShowRulerCheck",
      "lblShowGridCheck",
      "lblDragModeCheck",
      "lblResetOffsetsBtn",
      "lblDimReadout",
      "lblZoomSelect",
      "lblRulerFrame",
      "lblRulerCorner",
      "lblRulerTop",
      "lblRulerLeft",
      "lblCanvasSurface",
      "lblGridOverlay",
      "lblLivePreviewMount",
      "lblStageAddToQueueBtn",
      "lblStageOpenSheetBtn",
      "lblStripQueueCount",
      "lblStripClearQueueBtn",
      "lblStripQueueList",
      "lblAutoFitGridBtn",
      "lblSheetSourceSelect",
      "lblRepeatCountWrap",
      "lblRepeatCountInput",
      "lblFillPageBtn",
      "lblPaperSizeSelect",
      "lblOrientationSelect",
      "lblSheetColsInput",
      "lblSheetRowsInput",
      "lblSheetGapXInput",
      "lblSheetGapYInput",
      "lblMarginTopInput",
      "lblMarginBottomInput",
      "lblMarginLeftInput",
      "lblMarginRightInput",
      "lblCutGuidesCheck",
      "lblCenterSheetCheck",
      "lblSheetFitWarning",
      "lblPrintNowBtn",
      "lblDownloadPdfBtn",
      "lblQueueManagerCount",
      "lblClearQueueBtn",
      "lblQueueManagerList",
      "lblSheetMetaSummary",
      "lblPrevPageBtn",
      "lblPageIndicator",
      "lblNextPageBtn",
      "lblSheetPreviewMount",
      "labelPrintRoot"
    ];
    ids.forEach((id) => {
      dom[id] = document.getElementById(id);
    });
  }

  // ==========================================================================
  // Physical Label HTML Renderer (Shared by Live Editor, Sheet Preview & Print)
  // ==========================================================================

  function resolveTheme(design) {
    const style = design && design.style ? design.style : {};
    if (style.theme === "custom" && style.customColors) {
      return Object.assign({}, COLOR_THEMES["corporate-blue"], { bg: "#ffffff" }, style.customColors);
    }
    const savedPalette = state.customPalettes.find((p) => p.id === style.theme);
    if (savedPalette) {
      return Object.assign({}, COLOR_THEMES["corporate-blue"], { bg: "#ffffff" }, savedPalette.colors);
    }
    return Object.assign({ bg: "#ffffff" }, COLOR_THEMES[style.theme] || COLOR_THEMES["corporate-blue"]);
  }

  function renderLabelElement(design, options) {
    const opts = options || {};
    const interactive = Boolean(opts.interactive);
    const usePhysicalUnits = Boolean(opts.physicalUnits);
    const cutGuide = Boolean(opts.cutGuide);
    const scale = opts.scale || 1;

    const theme = resolveTheme(design);
    const fontStack = FONT_STACKS[design.style.fontFamily] || FONT_STACKS.sans;
    const align = design.style.align || "center";
    const upper = design.style.uppercase !== false;
    const showIcons = design.style.showIcons !== false;
    const showTopBar = Boolean(design.style.showTopBar);

    const el = document.createElement("div");
    el.className = "phys-label" + (cutGuide ? " phys-label--cut-guide" : "");
    if (interactive && state.dragMode) {
      el.classList.add("is-drag-enabled");
    }

    if (usePhysicalUnits) {
      el.style.width = design.widthIn + "in";
      el.style.height = design.heightIn + "in";
    } else {
      el.style.width = Math.round(design.widthIn * PX_PER_IN * scale) + "px";
      el.style.height = Math.round(design.heightIn * PX_PER_IN * scale) + "px";
    }

    el.style.fontFamily = fontStack;
    el.style.backgroundColor = theme.bg || "#ffffff";
    el.style.setProperty("--lbl-accent", theme.accent);
    el.style.setProperty("--lbl-title", theme.title);
    el.style.setProperty("--lbl-text", theme.text);
    el.style.setProperty("--lbl-muted", theme.muted);
    el.style.setProperty("--lbl-pill-bg", theme.pillBg);
    el.style.setProperty("--lbl-pill-border", theme.pillBorder);
    el.style.setProperty("--lbl-pill-text", theme.pillText);
    el.style.setProperty("--lbl-badge-bg", theme.badgeBg);
    el.style.setProperty("--lbl-badge-text", theme.badgeText);

    if (design.style.borderStyle === "none" || design.style.borderWidthPx <= 0) {
      el.style.border = "none";
    } else {
      el.style.border = `${design.style.borderWidthPx}px ${design.style.borderStyle} ${theme.border}`;
    }
    el.style.borderRadius = (design.style.radiusPx || 0) + "px";

    if (showTopBar) {
      const bar = document.createElement("div");
      bar.className = "phys-label-topbar";
      el.appendChild(bar);
    }

    const inner = document.createElement("div");
    inner.className = "phys-label-inner";
    const padPx = (design.style.paddingMm || 6) * (PX_PER_IN / 25.4) * (usePhysicalUnits ? 1 : scale);
    const topExtra = showTopBar ? Math.max(6, Math.round(design.heightIn * PX_PER_IN * 0.055 * (usePhysicalUnits ? 1 : scale))) : 0;
    if (usePhysicalUnits) {
      inner.style.padding = `${design.style.paddingMm + (showTopBar ? 2.5 : 0)}mm ${design.style.paddingMm}mm ${design.style.paddingMm}mm`;
      inner.style.gap = (design.style.gapPx || 8) + "px";
    } else {
      inner.style.padding = `${Math.round(padPx + topExtra)}px ${Math.round(padPx)}px ${Math.round(padPx)}px`;
      inner.style.gap = Math.round((design.style.gapPx || 8) * scale) + "px";
    }

    const ptToPx = (pt) => (usePhysicalUnits ? pt + "pt" : (pt * (96 / 72) * scale).toFixed(1) + "px");
    const offsets = design.offsets || {};

    function applyOffset(blockEl, key) {
      blockEl.dataset.blockKey = key;
      const off = offsets[key];
      if (off && (off.x || off.y)) {
        const ox = usePhysicalUnits ? off.x : off.x * scale;
        const oy = usePhysicalUnits ? off.y : off.y * scale;
        blockEl.style.transform = `translate(${ox}px, ${oy}px)`;
      }
    }

    if (design.kind === "folder") {
      const d = design.data;
      // 1. Top Row: Employee/Record ID + Alpha Range
      const topRow = document.createElement("div");
      topRow.className = "phys-label-block phys-folder-top";
      applyOffset(topRow, "folderTop");

      if (d.showRecordId !== false) {
        const idBadge = document.createElement("span");
        idBadge.className = "phys-folder-id-badge";
        idBadge.style.fontSize = ptToPx(Math.max(7, design.style.bodySizePt));
        idBadge.textContent = normalizeTextCase(d.recordId || "EMP-001", upper);
        if (interactive && !state.dragMode) {
          makeInlineEditable(idBadge, (val) => {
            state.folderDesign.data.recordId = val;
            dom.lblFolderIdInput.value = val;
          });
        }
        topRow.appendChild(idBadge);
      }

      const rightChips = document.createElement("div");
      rightChips.style.display = "inline-flex";
      rightChips.style.gap = "4px";
      rightChips.style.alignItems = "center";

      if (d.showRange !== false && d.range) {
        const rangeChip = document.createElement("span");
        rangeChip.className = "phys-folder-range-chip";
        rangeChip.style.fontSize = ptToPx(Math.max(7, design.style.bodySizePt));
        rangeChip.textContent = normalizeTextCase(d.range, upper);
        if (interactive && !state.dragMode) {
          makeInlineEditable(rangeChip, (val) => {
            state.folderDesign.data.range = val;
            dom.lblFolderRangeInput.value = val;
          });
        }
        rightChips.appendChild(rangeChip);
      }

      if (d.showBox !== false && d.boxNumber) {
        const boxChip = document.createElement("span");
        boxChip.className = "phys-box-note";
        boxChip.style.fontSize = ptToPx(Math.max(7, design.style.bodySizePt - 1));
        boxChip.textContent = normalizeTextCase(d.boxNumber, upper);
        if (interactive && !state.dragMode) {
          makeInlineEditable(boxChip, (val) => {
            state.folderDesign.data.boxNumber = val;
            dom.lblFolderBoxInput.value = val;
          });
        }
        rightChips.appendChild(boxChip);
      }

      if (rightChips.childNodes.length > 0) {
        topRow.appendChild(rightChips);
      }
      const hasTopRow = topRow.childNodes.length > 0;
      if (hasTopRow) {
        inner.appendChild(topRow);
      }

      // 2. Main Name Row (+ optional Fiscal Year pinned to right edge)
      const hasFiscalYear = d.showFiscalYear !== false && Boolean(d.fiscalYear);
      const nameBlock = document.createElement("div");
      nameBlock.className = "phys-label-block phys-folder-name";
      nameBlock.style.fontSize = ptToPx(design.style.titleSizePt);
      nameBlock.style.textAlign = align;
      nameBlock.textContent = normalizeTextCase(d.fullName || "EMPLOYEE NAME", upper);
      if (interactive && !state.dragMode) {
        makeInlineEditable(nameBlock, (val) => {
          state.folderDesign.data.fullName = val;
          dom.lblFolderNameInput.value = val;
        });
      }

      if (hasFiscalYear) {
        const nameRow = document.createElement("div");
        nameRow.className = "phys-label-block";
        nameRow.style.display = "flex";
        nameRow.style.alignItems = "baseline";
        nameRow.style.justifyContent = "space-between";
        nameRow.style.gap = "10px";
        nameRow.style.width = "100%";
        nameBlock.style.flex = "1";
        nameBlock.style.minWidth = "0";
        applyOffset(nameRow, "folderName");
        if (hasTopRow && design.offsets && design.offsets.folderName && design.offsets.folderName.y < 0) {
          const clampedX = (design.offsets.folderName.x || 0) * (usePhysicalUnits ? 1 : scale);
          nameRow.style.transform = `translate(${clampedX}px, 0px)`;
        }

        const fySpan = document.createElement("span");
        fySpan.className = "phys-folder-name";
        fySpan.style.fontSize = ptToPx(design.style.titleSizePt);
        fySpan.style.flexShrink = "0";
        fySpan.style.whiteSpace = "nowrap";
        fySpan.textContent = normalizeTextCase(d.fiscalYear, upper);
        if (interactive && !state.dragMode) {
          makeInlineEditable(fySpan, (val) => {
            state.folderDesign.data.fiscalYear = val;
            if (dom.lblFolderFiscalYearInput) dom.lblFolderFiscalYearInput.value = val;
          });
        }

        nameRow.appendChild(nameBlock);
        nameRow.appendChild(fySpan);
        inner.appendChild(nameRow);
      } else {
        applyOffset(nameBlock, "folderName");
        if (hasTopRow && design.offsets && design.offsets.folderName && design.offsets.folderName.y < 0) {
          const clampedX = (design.offsets.folderName.x || 0) * (usePhysicalUnits ? 1 : scale);
          nameBlock.style.transform = `translate(${clampedX}px, 0px)`;
        }
        inner.appendChild(nameBlock);
      }

      // 3. Category & Subcategory Meta Bar (Training kept inside Employees)
      const metaBar = document.createElement("div");
      metaBar.className = "phys-label-block phys-folder-meta-bar";
      metaBar.style.fontSize = ptToPx(design.style.bodySizePt);
      metaBar.style.justifyContent =
        align === "center" ? "center" : align === "right" ? "flex-end" : "flex-start";
      applyOffset(metaBar, "folderMeta");

      if (showIcons && d.showIcon !== false && d.icon && ICONS[d.icon] && ICONS[d.icon].svg) {
        const iconSpan = document.createElement("span");
        iconSpan.className = "phys-subcat-icon";
        iconSpan.innerHTML = ICONS[d.icon].svg;
        metaBar.appendChild(iconSpan);
      }

      if (d.showCategory !== false) {
        const catSpan = document.createElement("span");
        catSpan.textContent = normalizeTextCase(d.category || "EMPLOYEES", upper);
        if (interactive && !state.dragMode) {
          makeInlineEditable(catSpan, (val) => {
            state.folderDesign.data.category = val;
            dom.lblFolderCategoryInput.value = val;
          });
        }
        metaBar.appendChild(catSpan);
      }

      if (d.showSubcategory !== false && d.subcategory) {
        if (d.showCategory !== false) {
          const sep = document.createElement("span");
          sep.className = "phys-folder-meta-sep";
          sep.textContent = "·";
          metaBar.appendChild(sep);
        }

        const subSpan = document.createElement("span");
        subSpan.textContent = normalizeTextCase(d.subcategory, upper);
        if (interactive && !state.dragMode) {
          makeInlineEditable(subSpan, (val) => {
            state.folderDesign.data.subcategory = val;
            dom.lblFolderSubcatInput.value = val;
          });
        }
        metaBar.appendChild(subSpan);
      }

      if (metaBar.childNodes.length > 0) {
        inner.appendChild(metaBar);
      }
    } else {
      // STORAGE BOX LABEL (Reference Visual Layout)
      const d = design.data;

      // 1. Header: Icon + Main Title
      const header = document.createElement("div");
      header.className = `phys-label-block phys-box-header phys-box-header--${align}`;
      header.style.fontSize = ptToPx(design.style.titleSizePt);
      applyOffset(header, "boxHeader");

      if (showIcons && d.icon && ICONS[d.icon] && ICONS[d.icon].svg) {
        const iconEl = document.createElement("span");
        iconEl.className = "phys-box-icon";
        iconEl.innerHTML = ICONS[d.icon].svg;
        header.appendChild(iconEl);
      }

      const titleEl = document.createElement("span");
      titleEl.className = "phys-box-title";
      titleEl.textContent = normalizeTextCase(d.title || "EMPLOYEES", upper);
      if (interactive && !state.dragMode) {
        makeInlineEditable(titleEl, (val) => {
          state.boxDesign.data.title = val;
          dom.lblBoxTitleInput.value = val;
        });
      }
      header.appendChild(titleEl);
      inner.appendChild(header);

      // 2. Subcategories / Independent Ranges Pill Stack
      const subcats = Array.isArray(d.subcategories) ? d.subcategories : [];
      if (subcats.length > 0) {
        const stack = document.createElement("div");
        stack.className = "phys-label-block phys-box-subcats";
        stack.style.gap = Math.max(4, Math.round((design.style.gapPx || 8) * 0.65 * (usePhysicalUnits ? 1 : scale))) + "px";
        applyOffset(stack, "boxSubcats");

        subcats.forEach((sc, idx) => {
          const pill = document.createElement("div");
          pill.className = `phys-subcat-pill phys-subcat-pill--${align}`;
          pill.style.fontSize = ptToPx(design.style.bodySizePt);

          if (showIcons && sc.icon && ICONS[sc.icon] && ICONS[sc.icon].svg) {
            const ic = document.createElement("span");
            ic.className = "phys-subcat-icon";
            ic.innerHTML = ICONS[sc.icon].svg;
            pill.appendChild(ic);
          }

          const txt = document.createElement("span");
          const labelPart = sc.name ? normalizeTextCase(sc.name, upper) : "";
          const rangePart = sc.range ? normalizeTextCase(sc.range, upper) : "";
          txt.textContent =
            labelPart && rangePart
              ? `${labelPart} (${rangePart})`
              : labelPart || rangePart || "A–Z";

          if (interactive && !state.dragMode) {
            makeInlineEditable(txt, (val) => {
              const m = val.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
              if (m) {
                state.boxDesign.data.subcategories[idx].name = m[1].trim();
                state.boxDesign.data.subcategories[idx].range = m[2].trim();
              } else {
                state.boxDesign.data.subcategories[idx].name = val.trim();
              }
              renderSubcatControls();
            });
          }

          pill.appendChild(txt);
          stack.appendChild(pill);
        });

        inner.appendChild(stack);
      }

      // 3. Footer Row: Box Identifier Badge + Optional Note
      if (d.boxNumber || d.footerNote) {
        const footer = document.createElement("div");
        footer.className =
          "phys-label-block phys-box-footer-row" +
          (!d.footerNote && align === "center" ? " phys-box-footer-row--center" : "");
        applyOffset(footer, "boxFooter");

        if (d.footerNote) {
          const noteEl = document.createElement("span");
          noteEl.className = "phys-box-note";
          noteEl.style.fontSize = ptToPx(Math.max(8, design.style.bodySizePt * 0.72));
          noteEl.textContent = normalizeTextCase(d.footerNote, upper);
          if (interactive && !state.dragMode) {
            makeInlineEditable(noteEl, (val) => {
              state.boxDesign.data.footerNote = val;
              dom.lblBoxFooterInput.value = val;
            });
          }
          footer.appendChild(noteEl);
        }

        if (d.boxNumber) {
          const badge = document.createElement("span");
          badge.className = "phys-box-badge";
          badge.style.fontSize = ptToPx(Math.max(9, design.style.bodySizePt * 0.85));
          badge.textContent = normalizeTextCase(d.boxNumber, upper);
          if (interactive && !state.dragMode) {
            makeInlineEditable(badge, (val) => {
              state.boxDesign.data.boxNumber = val;
              dom.lblBoxNumberInput.value = val;
            });
          }
          footer.appendChild(badge);
        }

        inner.appendChild(footer);
      }
    }

    el.appendChild(inner);

    if (interactive && state.dragMode) {
      attachDragHandlers(el, design, scale);
    }

    return el;
  }

  function makeInlineEditable(element, onCommit) {
    element.setAttribute("contenteditable", "true");
    element.setAttribute("spellcheck", "false");
    element.title = "Click to edit text directly";
    element.addEventListener("blur", function () {
      onCommit(element.textContent.trim());
    });
    element.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        element.blur();
      }
    });
  }

  function attachDragHandlers(labelEl, design, scale) {
    const blocks = labelEl.querySelectorAll(".phys-label-block");
    blocks.forEach((block) => {
      block.addEventListener("pointerdown", function (e) {
        if (!state.dragMode) return;
        e.preventDefault();
        const key = block.dataset.blockKey;
        if (!key) return;
        if (!design.offsets) design.offsets = {};
        const startOff = design.offsets[key] || { x: 0, y: 0 };
        const startX = e.clientX;
        const startY = e.clientY;
        block.setPointerCapture(e.pointerId);

        function onMove(ev) {
          const dx = (ev.clientX - startX) / scale;
          const dy = (ev.clientY - startY) / scale;
          const snap = state.showGrid ? 4 : 1;
          const nx = Math.round((startOff.x + dx) / snap) * snap;
          const ny = Math.round((startOff.y + dy) / snap) * snap;
          design.offsets[key] = { x: nx, y: ny };
          block.style.transform = `translate(${nx * scale}px, ${ny * scale}px)`;
        }

        function onUp() {
          block.removeEventListener("pointermove", onMove);
          block.removeEventListener("pointerup", onUp);
          block.removeEventListener("pointercancel", onUp);
        }

        block.addEventListener("pointermove", onMove);
        block.addEventListener("pointerup", onUp);
        block.addEventListener("pointercancel", onUp);
      });
    });
  }

  // ==========================================================================
  // Rulers & Live Editor Rendering
  // ==========================================================================

  function renderRulers(widthIn, heightIn) {
    const frame = dom.lblRulerFrame;
    if (!frame) return;
    frame.classList.toggle("no-ruler", !state.showRuler);
    if (!state.showRuler) return;

    const unit = state.unit;
    const zoom = state.zoom;
    dom.lblRulerCorner.textContent = unit;

    const pxW = Math.round(widthIn * PX_PER_IN * zoom);
    const pxH = Math.round(heightIn * PX_PER_IN * zoom);
    dom.lblRulerTop.style.width = pxW + "px";
    dom.lblRulerLeft.style.height = pxH + "px";

    const maxX = unit === "cm" ? widthIn * CM_PER_IN : widthIn;
    const maxY = unit === "cm" ? heightIn * CM_PER_IN : heightIn;
    const step = unit === "cm" ? 0.5 : 0.25;
    const pxPerUnit = unit === "cm" ? (PX_PER_IN / CM_PER_IN) * zoom : PX_PER_IN * zoom;

    let htmlX = "";
    for (let v = 0; v <= maxX + 0.001; v += step) {
      const pos = Math.round(v * pxPerUnit);
      const isMajor = Math.abs(v - Math.round(v)) < 0.01;
      htmlX += `<div class="lbl-ruler-tick-x${isMajor ? " is-major" : ""}" style="left:${pos}px">${
        isMajor ? `<span>${Math.round(v)}</span>` : ""
      }</div>`;
    }
    dom.lblRulerTop.innerHTML = htmlX;

    let htmlY = "";
    for (let v = 0; v <= maxY + 0.001; v += step) {
      const pos = Math.round(v * pxPerUnit);
      const isMajor = Math.abs(v - Math.round(v)) < 0.01;
      htmlY += `<div class="lbl-ruler-tick-y${isMajor ? " is-major" : ""}" style="top:${pos}px">${
        isMajor ? `<span>${Math.round(v)}</span>` : ""
      }</div>`;
    }
    dom.lblRulerLeft.innerHTML = htmlY;
  }

  function renderLivePreview() {
    const design = getActiveDesign();
    if (!design || !dom.lblLivePreviewMount) return;

    dom.lblLivePreviewMount.innerHTML = "";
    const labelNode = renderLabelElement(design, {
      interactive: true,
      physicalUnits: false,
      scale: state.zoom
    });
    dom.lblLivePreviewMount.appendChild(labelNode);

    dom.lblGridOverlay.hidden = !state.showGrid;
    dom.lblDimReadout.textContent = `${formatDisplayUnit(design.widthIn, state.unit)} × ${formatDisplayUnit(
      design.heightIn,
      state.unit
    )} ${state.unit}`;

    renderRulers(design.widthIn, design.heightIn);
  }

  // ==========================================================================
  // Controls Sync & Subcategory Builder
  // ==========================================================================

  function populateIconSelect(selectEl) {
    if (!selectEl) return;
    selectEl.innerHTML = Object.keys(ICONS)
      .map((k) => `<option value="${k}">${escapeHtml(ICONS[k].label)}</option>`)
      .join("");
  }

  function renderTemplateSelect() {
    if (!dom.lblTemplateSelect) return;
    const currentKind = state.activeTab === "folder" ? "folder" : "box";
    const sorted = state.templates.slice().sort((a, b) => {
      if (a.kind === currentKind && b.kind !== currentKind) return -1;
      if (b.kind === currentKind && a.kind !== currentKind) return 1;
      return 0;
    });

    dom.lblTemplateSelect.innerHTML = sorted
      .map((t) => {
        const tag = t.builtin ? "" : " [Saved]";
        return `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name + tag)}</option>`;
      })
      .join("");

    if (sorted.some((t) => t.id === state.selectedTemplateId)) {
      dom.lblTemplateSelect.value = state.selectedTemplateId;
    } else if (sorted.length) {
      state.selectedTemplateId = sorted[0].id;
      dom.lblTemplateSelect.value = state.selectedTemplateId;
    }

    const activeTpl = state.templates.find((t) => t.id === state.selectedTemplateId);
    dom.lblDeleteTemplateBtn.hidden = !activeTpl || Boolean(activeTpl.builtin);
  }

  function renderThemeSelect() {
    if (!dom.lblThemeSelect) return;
    const builtinOpts = Object.keys(COLOR_THEMES)
      .map((k) => `<option value="${escapeHtml(k)}">${escapeHtml(COLOR_THEMES[k].name)}</option>`)
      .join("");
    const customOpts = state.customPalettes
      .map((p) => `<option value="${escapeHtml(p.id)}">★ ${escapeHtml(p.name)} [My Palette]</option>`)
      .join("");
    dom.lblThemeSelect.innerHTML =
      builtinOpts +
      customOpts +
      '<option value="custom">Custom Colors (Create / Edit)...</option>';
  }

  function renderSubcatControls() {
    const listEl = dom.lblSubcatList;
    if (!listEl || !state.boxDesign) return;
    const subcats = state.boxDesign.data.subcategories || [];

    if (!subcats.length) {
      listEl.innerHTML = '<div class="lbl-empty-note">No subcategories. Click "+ Add Row" to add one.</div>';
      return;
    }

    const iconOpts = Object.keys(ICONS)
      .map((k) => `<option value="${k}">${escapeHtml(ICONS[k].label)}</option>`)
      .join("");

    listEl.innerHTML = "";
    subcats.forEach((sc, idx) => {
      const row = document.createElement("div");
      row.className = "lbl-subcat-row";
      row.innerHTML = `
        <select class="lbl-select" data-sc-field="icon" aria-label="Subcategory icon">${iconOpts}</select>
        <input type="text" class="lbl-input" data-sc-field="name" placeholder="Subcategory (e.g. MILEAGE)" value="${escapeHtml(sc.name || "")}" />
        <input type="text" class="lbl-input" data-sc-field="range" placeholder="A–L" value="${escapeHtml(sc.range || "")}" />
        <button type="button" class="lbl-icon-del-btn" title="Remove subcategory">×</button>
      `;

      const sel = row.querySelector('[data-sc-field="icon"]');
      sel.value = sc.icon || "none";
      sel.addEventListener("change", () => {
        state.boxDesign.data.subcategories[idx].icon = sel.value;
        renderLivePreview();
      });

      const nameInp = row.querySelector('[data-sc-field="name"]');
      nameInp.addEventListener("input", () => {
        state.boxDesign.data.subcategories[idx].name = nameInp.value;
        renderLivePreview();
      });

      const rangeInp = row.querySelector('[data-sc-field="range"]');
      rangeInp.addEventListener("input", () => {
        state.boxDesign.data.subcategories[idx].range = rangeInp.value;
        renderLivePreview();
      });

      row.querySelector(".lbl-icon-del-btn").addEventListener("click", () => {
        state.boxDesign.data.subcategories.splice(idx, 1);
        renderSubcatControls();
        renderLivePreview();
      });

      listEl.appendChild(row);
    });
  }

  function syncInputsFromActiveDesign() {
    const d = getActiveDesign();
    if (!d) return;

    // Dimensions & Style
    document.querySelectorAll(".lbl-unit-text").forEach((el) => {
      el.textContent = state.unit;
    });
    document.querySelectorAll(".lbl-unit-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.unit === state.unit);
    });

    dom.lblWidthInput.value = formatDisplayUnit(d.widthIn, state.unit);
    dom.lblHeightInput.value = formatDisplayUnit(d.heightIn, state.unit);
    dom.lblFontFamilySelect.value = d.style.fontFamily || "sans";
    dom.lblTitleSizeInput.value = d.style.titleSizePt;
    dom.lblBodySizeInput.value = d.style.bodySizePt;
    dom.lblAlignSelect.value = d.style.align || "center";
    dom.lblPaddingInput.value = d.style.paddingMm;
    dom.lblGapInput.value = d.style.gapPx;
    dom.lblBorderStyleSelect.value = d.style.borderStyle || "solid";
    dom.lblBorderWidthInput.value = d.style.borderWidthPx;
    dom.lblRadiusInput.value = d.style.radiusPx;
    renderThemeSelect();
    const savedPal = state.customPalettes.find((p) => p.id === d.style.theme);
    dom.lblThemeSelect.value =
      COLOR_THEMES[d.style.theme] || savedPal || d.style.theme === "custom"
        ? d.style.theme
        : "corporate-blue";
    if (dom.lblDeletePaletteBtn) {
      dom.lblDeletePaletteBtn.hidden = !savedPal;
    }
    if (dom.lblCustomColorsPanel) {
      const showPickers = d.style.theme === "custom" || Boolean(savedPal);
      dom.lblCustomColorsPanel.hidden = !showPickers;
      if (showPickers) {
        const resolved = resolveTheme(d);
        dom.lblColorAccent.value = resolved.accent;
        dom.lblColorTitle.value = resolved.title;
        dom.lblColorPillBg.value = resolved.pillBg;
        dom.lblColorPillText.value = resolved.pillText;
        dom.lblColorBadgeBg.value = resolved.badgeBg;
        dom.lblColorBadgeText.value = resolved.badgeText;
        dom.lblColorBorder.value = resolved.border;
        dom.lblColorLabelBg.value = resolved.bg || "#ffffff";
      }
    }
    dom.lblShowTopBarCheck.checked = Boolean(d.style.showTopBar);
    dom.lblShowIconsCheck.checked = d.style.showIcons !== false;
    dom.lblUppercaseCheck.checked = d.style.uppercase !== false;

    if (d.kind === "box") {
      dom.lblBoxTitleInput.value = d.data.title || "";
      dom.lblBoxIconSelect.value = d.data.icon || "users";
      dom.lblBoxNumberInput.value = d.data.boxNumber || "";
      dom.lblBoxFooterInput.value = d.data.footerNote || "";
      renderSubcatControls();
    } else {
      dom.lblFolderIdInput.value = d.data.recordId || "";
      if (dom.lblFolderIdYInput) {
        dom.lblFolderIdYInput.value = (d.offsets && d.offsets.folderTop && d.offsets.folderTop.y) || 0;
      }
      if (dom.lblFolderShowIdCheck) {
        const showId = d.data.showRecordId !== false;
        dom.lblFolderShowIdCheck.checked = showId;
        dom.lblFolderIdInput.disabled = !showId;
      }
      dom.lblFolderBoxInput.value = d.data.boxNumber || "";
      if (dom.lblFolderShowBoxCheck) {
        const showBox = d.data.showBox !== false;
        dom.lblFolderShowBoxCheck.checked = showBox;
        dom.lblFolderBoxInput.disabled = !showBox;
      }
      dom.lblFolderNameInput.value = d.data.fullName || "";
      if (dom.lblFolderNameYInput) {
        dom.lblFolderNameYInput.value = (d.offsets && d.offsets.folderName && d.offsets.folderName.y) || 0;
      }
      dom.lblFolderCategoryInput.value = d.data.category || "EMPLOYEES";
      if (dom.lblFolderShowCategoryCheck) {
        const showCat = d.data.showCategory !== false;
        dom.lblFolderShowCategoryCheck.checked = showCat;
        dom.lblFolderCategoryInput.disabled = !showCat;
      }
      dom.lblFolderSubcatInput.value = d.data.subcategory || "";
      if (dom.lblFolderShowSubcatCheck) {
        const showSub = d.data.showSubcategory !== false;
        dom.lblFolderShowSubcatCheck.checked = showSub;
        dom.lblFolderSubcatInput.disabled = !showSub;
      }
      dom.lblFolderRangeInput.value = d.data.range || "";
      if (dom.lblFolderShowRangeCheck) {
        const showRange = d.data.showRange !== false;
        dom.lblFolderShowRangeCheck.checked = showRange;
        dom.lblFolderRangeInput.disabled = !showRange;
      }
      dom.lblFolderIconSelect.value = d.data.icon || "car";
      if (dom.lblFolderShowIconCheck) {
        const showIcon = d.data.showIcon !== false;
        dom.lblFolderShowIconCheck.checked = showIcon;
        dom.lblFolderIconSelect.disabled = !showIcon;
      }
      if (dom.lblFolderFiscalYearInput) {
        dom.lblFolderFiscalYearInput.value = d.data.fiscalYear || "";
      }
      if (dom.lblFolderShowFiscalYearCheck) {
        const showFy = d.data.showFiscalYear !== false;
        dom.lblFolderShowFiscalYearCheck.checked = showFy;
        if (dom.lblFolderFiscalYearInput) dom.lblFolderFiscalYearInput.disabled = !showFy;
      }
    }
  }

  // ==========================================================================
  // System Data Integration (Reads window.FISCAL_RECORDS cleanly, read-only)
  // ==========================================================================

  function analyzeSystemBoxes() {
    const records = getSystemRecords();
    const map = new Map();

    records.forEach((r) => {
      const box = String(r.box || "").trim() || "UNASSIGNED";
      if (!map.has(box)) {
        map.set(box, {
          box: box,
          records: [],
          subjects: new Map(),
          fiscalYears: new Set()
        });
      }
      const entry = map.get(box);
      entry.records.push(r);
      const subj = String(r.subject || "General").trim();
      if (!entry.subjects.has(subj)) entry.subjects.set(subj, []);
      entry.subjects.get(subj).push(r.vendorName || r.vendorId || "");
      if (r.fiscalYear) entry.fiscalYears.add(r.fiscalYear);
    });

    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
    return Array.from(map.values()).sort((a, b) => {
      if (a.box === "UNASSIGNED") return 1;
      if (b.box === "UNASSIGNED") return -1;
      return collator.compare(a.box, b.box);
    });
  }

  function populateSystemBoxesDropdown() {
    const sel = dom.lblSystemBoxSelect;
    if (!sel) return;
    const boxes = analyzeSystemBoxes();
    if (!boxes.length) {
      sel.innerHTML = '<option value="">No records in system yet</option>';
      return;
    }

    sel.innerHTML = boxes
      .map((b) => {
        const range = computeAlphaRangeFromNames(b.records.map((r) => r.vendorName || r.vendorId));
        const label = `${b.box} (${b.records.length} records · ${range})`;
        return `<option value="${escapeHtml(b.box)}">${escapeHtml(label)}</option>`;
      })
      .join("");
  }

  function buildBoxDesignFromSystemBox(boxEntry) {
    const base = deepClone(state.boxDesign || BUILTIN_TEMPLATES[0]);
    const subjects = Array.from(boxEntry.subjects.keys());
    const primaryTitle = subjects.length === 1 ? subjects[0].toUpperCase() : "ARCHIVE RECORDS";

    let mainIcon = "box";
    if (/employee/i.test(primaryTitle)) mainIcon = "users";
    else if (/childcare/i.test(primaryTitle)) mainIcon = "childcare";
    else if (/insurance|rent/i.test(primaryTitle)) mainIcon = "document";
    else if (/vendor|a\/p/i.test(primaryTitle)) mainIcon = "dollar";

    const subcategories = subjects.map((subj) => {
      const names = boxEntry.subjects.get(subj) || [];
      const range = computeAlphaRangeFromNames(names);
      let scIcon = "folder";
      if (/mileage/i.test(subj)) scIcon = "car";
      else if (/training/i.test(subj)) scIcon = "gradcap";
      else if (/vendor|a\/p/i.test(subj)) scIcon = "dollar";
      return {
        icon: scIcon,
        name: subjects.length === 1 ? "" : subj.toUpperCase(),
        range: range
      };
    });

    base.data = {
      title: primaryTitle,
      icon: mainIcon,
      boxNumber: boxEntry.box === "UNASSIGNED" ? "" : boxEntry.box,
      footerNote: Array.from(boxEntry.fiscalYears).slice(0, 2).join(" · "),
      subcategories: subcategories
    };
    base.offsets = {};
    return base;
  }

  function populateFolderRecordsList() {
    const records = getSystemRecords();
    const subjFilter = dom.lblFolderRecordSubjectFilter;
    if (subjFilter) {
      const prev = state.folderRecordSubject;
      const subjects = Array.from(new Set(records.map((r) => String(r.subject || "").trim()).filter(Boolean))).sort();
      subjFilter.innerHTML =
        '<option value="">All Categories / Subjects</option>' +
        subjects.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
      subjFilter.value = subjects.includes(prev) ? prev : "";
      state.folderRecordSubject = subjFilter.value;
    }

    const q = state.folderRecordSearch.trim().toLowerCase();
    const filtered = records
      .map((r, idx) => ({
        key: `${r.vendorId || idx}|${r.vendorName || ""}|${r.box || ""}|${idx}`,
        record: r
      }))
      .filter(({ record }) => {
        if (state.folderRecordSubject && String(record.subject || "").trim() !== state.folderRecordSubject) {
          return false;
        }
        if (!q) return true;
        const hay = `${record.vendorId || ""} ${record.vendorName || ""} ${record.box || ""} ${record.subject || ""}`.toLowerCase();
        return hay.includes(q);
      });

    dom.lblFolderRecordList.innerHTML = "";
    if (!filtered.length) {
      dom.lblFolderRecordList.innerHTML =
        '<div class="lbl-empty-note">No matching system records. You can enter employee details manually below.</div>';
      updateFolderSelectedCount();
      return;
    }

    filtered.forEach(({ key, record }) => {
      const item = document.createElement("div");
      const checked = state.selectedRecordKeys.has(key);
      item.className = "lbl-record-item" + (checked ? " is-selected" : "");
      item.innerHTML = `
        <input type="checkbox" ${checked ? "checked" : ""} aria-label="Select ${escapeHtml(record.vendorName || record.vendorId)}" />
        <div class="lbl-record-item-main">
          <div class="lbl-record-item-name">${escapeHtml(record.vendorName || "(Unnamed)")}</div>
          <div class="lbl-record-item-meta">
            <span>ID: ${escapeHtml(record.vendorId || "—")}</span>
            <span>${escapeHtml(record.subject || "—")}</span>
            <span>${escapeHtml(record.box || "No BOX")}</span>
          </div>
        </div>
      `;

      const cb = item.querySelector('input[type="checkbox"]');
      cb.addEventListener("click", (e) => {
        e.stopPropagation();
        if (cb.checked) state.selectedRecordKeys.add(key);
        else state.selectedRecordKeys.delete(key);
        item.classList.toggle("is-selected", cb.checked);
        updateFolderSelectedCount();
      });

      item.addEventListener("click", () => {
        loadSystemRecordIntoFolderEditor(record);
      });

      dom.lblFolderRecordList.appendChild(item);
    });

    updateFolderSelectedCount();
  }

  function updateFolderSelectedCount() {
    if (dom.lblFolderSelectedCount) {
      dom.lblFolderSelectedCount.textContent = `${state.selectedRecordKeys.size} selected`;
    }
  }

  function loadSystemRecordIntoFolderEditor(record) {
    const subcat = state.folderDesign.data.subcategory || "MILEAGE";
    const isTraining = /training/i.test(subcat);
    const subjUpper = String(record.subject || "").trim().toUpperCase();
    const category = isTraining
      ? "EMPLOYEES"
      : subjUpper && !/training/i.test(subjUpper)
      ? subjUpper
      : "EMPLOYEES";

    state.folderDesign.data.recordId = record.vendorId || "";
    state.folderDesign.data.fullName = record.vendorName || "";
    state.folderDesign.data.boxNumber = record.box || "";
    if (record.fiscalYear) {
      state.folderDesign.data.fiscalYear = record.fiscalYear;
    }
    state.folderDesign.data.category = category;
    state.folderDesign.data.range = suggestRangeForName(record.vendorName, subcat);

    syncInputsFromActiveDesign();
    renderLivePreview();
    showToast(`Loaded "${record.vendorName || record.vendorId}" into Folder Label Editor.`);
  }

  // ==========================================================================
  // Queue Management
  // ==========================================================================

  function addDesignToQueue(design) {
    const snap = deepClone(design);
    snap._qid = uid("q");
    state.queue.push(snap);
    saveQueue();
    renderQueueUI();
  }

  function getQueueLabelSummary(item) {
    if (item.kind === "folder") {
      return {
        title: `${item.data.recordId || "ID"} · ${item.data.fullName || "Folder"}`,
        sub: `${item.data.category || "EMPLOYEES"} / ${item.data.subcategory || "—"} (${item.data.range || "—"}) · ${item.widthIn}×${item.heightIn} in`
      };
    }
    const ranges = (item.data.subcategories || [])
      .map((s) => (s.name ? `${s.name} (${s.range})` : s.range))
      .filter(Boolean)
      .join(", ");
    return {
      title: `${item.data.title || "Box"}${item.data.boxNumber ? " — " + item.data.boxNumber : ""}`,
      sub: `${ranges || "Storage Box"} · ${item.widthIn}×${item.heightIn} in`
    };
  }

  function renderQueueUI() {
    const count = state.queue.length;
    if (dom.lblQueueCountBadge) dom.lblQueueCountBadge.textContent = count;
    if (dom.lblTabQueuePill) dom.lblTabQueuePill.textContent = count;
    if (dom.lblStripQueueCount) dom.lblStripQueueCount.textContent = count;
    if (dom.lblQueueManagerCount) dom.lblQueueManagerCount.textContent = count;

    // Compact Strip in Designer
    if (dom.lblStripQueueList) {
      if (!count) {
        dom.lblStripQueueList.innerHTML =
          '<span class="lbl-empty-note" style="padding:2px 0">Queue is empty. Click "+ Add Label to Print Sheet" to build a mixed sheet.</span>';
      } else {
        dom.lblStripQueueList.innerHTML = "";
        state.queue.forEach((item, idx) => {
          const info = getQueueLabelSummary(item);
          const chip = document.createElement("span");
          chip.className = "lbl-queue-chip";
          chip.innerHTML = `<span>${escapeHtml(info.title)}</span><button type="button" title="Remove">×</button>`;
          chip.querySelector("button").addEventListener("click", () => {
            state.queue.splice(idx, 1);
            saveQueue();
            renderQueueUI();
          });
          dom.lblStripQueueList.appendChild(chip);
        });
      }
    }

    // Full Queue Manager in Print Tab
    if (dom.lblQueueManagerList) {
      if (!count) {
        dom.lblQueueManagerList.innerHTML =
          '<div class="lbl-empty-note">No labels in queue yet. Add labels from Box or Folder Designer, or switch Sheet Mode to "Repeat Active Label".</div>';
      } else {
        dom.lblQueueManagerList.innerHTML = "";
        state.queue.forEach((item, idx) => {
          const info = getQueueLabelSummary(item);
          const row = document.createElement("div");
          row.className = "lbl-qm-item";
          row.innerHTML = `
            <div class="lbl-qm-info">
              <div class="lbl-qm-title">${idx + 1}. ${escapeHtml(info.title)}</div>
              <div class="lbl-qm-sub">${escapeHtml(info.sub)}</div>
            </div>
            <div class="lbl-qm-actions">
              <button type="button" class="lbl-mini-btn" data-act="edit" title="Edit in designer">Edit</button>
              <button type="button" class="lbl-mini-btn" data-act="dup" title="Duplicate">+1</button>
              <button type="button" class="lbl-mini-btn lbl-mini-btn--danger" data-act="del" title="Remove">×</button>
            </div>
          `;
          row.querySelector('[data-act="edit"]').addEventListener("click", () => {
            const clone = deepClone(item);
            delete clone._qid;
            setActiveDesign(clone);
            switchSubTab(clone.kind === "folder" ? "folder" : "box");
            showToast("Loaded queued label into visual editor.");
          });
          row.querySelector('[data-act="dup"]').addEventListener("click", () => {
            addDesignToQueue(item);
          });
          row.querySelector('[data-act="del"]').addEventListener("click", () => {
            state.queue.splice(idx, 1);
            saveQueue();
            renderQueueUI();
          });
          dom.lblQueueManagerList.appendChild(row);
        });
      }
    }

    if (state.activeTab === "print") {
      renderPrintSheetPreview();
    }
  }

  // ==========================================================================
  // Print Sheet Layout Engine (US Letter 8.5 × 11 in)
  // ==========================================================================

  function getPaperDimensionsIn() {
    return state.sheet.orientation === "landscape"
      ? { widthIn: 11.0, heightIn: 8.5 }
      : { widthIn: 8.5, heightIn: 11.0 };
  }

  function getLabelsForPrinting() {
    if (state.sheet.source === "repeat") {
      const active = getActiveDesign();
      const count = Math.max(1, Math.min(200, parseInt(state.sheet.repeatCount, 10) || 1));
      const arr = [];
      for (let i = 0; i < count; i++) arr.push(active);
      return arr;
    }
    if (state.queue.length > 0) {
      return state.queue;
    }
    // Fallback to active design if queue is empty
    return [getActiveDesign()];
  }

  function autoFitSheetGrid() {
    const labels = getLabelsForPrinting();
    const ref = labels[0] || getActiveDesign();
    const paper = getPaperDimensionsIn();
    const availW = Math.max(1, paper.widthIn - state.sheet.marginLeftIn - state.sheet.marginRightIn);
    const availH = Math.max(1, paper.heightIn - state.sheet.marginTopIn - state.sheet.marginBottomIn);

    const cols = Math.max(1, Math.floor((availW + state.sheet.gapXIn) / (ref.widthIn + state.sheet.gapXIn)));
    const rows = Math.max(1, Math.floor((availH + state.sheet.gapYIn) / (ref.heightIn + state.sheet.gapYIn)));

    state.sheet.cols = cols;
    state.sheet.rows = rows;
    dom.lblSheetColsInput.value = cols;
    dom.lblSheetRowsInput.value = rows;
    state.sheet.currentPage = 1;
    renderPrintSheetPreview();
  }

  function paginateLabels(labels) {
    const perPage = Math.max(1, state.sheet.cols * state.sheet.rows);
    const pages = [];
    for (let i = 0; i < labels.length; i += perPage) {
      pages.push(labels.slice(i, i + perPage));
    }
    return pages.length ? pages : [[]];
  }

  function buildSheetPageElement(pageLabels, options) {
    const opts = options || {};
    const physical = Boolean(opts.physical);
    const previewScale = opts.scale || 0.72;
    const paper = getPaperDimensionsIn();

    const pageEl = document.createElement("div");
    pageEl.className = physical ? "lbl-print-page" : "lbl-sheet-page";

    if (physical) {
      pageEl.style.width = paper.widthIn + "in";
      pageEl.style.height = paper.heightIn + "in";
      pageEl.style.padding = `${state.sheet.marginTopIn}in ${state.sheet.marginRightIn}in ${state.sheet.marginBottomIn}in ${state.sheet.marginLeftIn}in`;
    } else {
      pageEl.style.width = Math.round(paper.widthIn * PX_PER_IN * previewScale) + "px";
      pageEl.style.height = Math.round(paper.heightIn * PX_PER_IN * previewScale) + "px";
      pageEl.style.padding = `${Math.round(state.sheet.marginTopIn * PX_PER_IN * previewScale)}px ${Math.round(
        state.sheet.marginRightIn * PX_PER_IN * previewScale
      )}px ${Math.round(state.sheet.marginBottomIn * PX_PER_IN * previewScale)}px ${Math.round(
        state.sheet.marginLeftIn * PX_PER_IN * previewScale
      )}px`;
    }

    const grid = document.createElement("div");
    grid.className = "lbl-sheet-grid";
    grid.style.gridTemplateColumns = `repeat(${state.sheet.cols}, auto)`;
    grid.style.justifyContent = state.sheet.centerGrid ? "center" : "start";
    grid.style.alignContent = state.sheet.centerGrid ? "start" : "start";

    if (physical) {
      grid.style.columnGap = state.sheet.gapXIn + "in";
      grid.style.rowGap = state.sheet.gapYIn + "in";
    } else {
      grid.style.columnGap = Math.round(state.sheet.gapXIn * PX_PER_IN * previewScale) + "px";
      grid.style.rowGap = Math.round(state.sheet.gapYIn * PX_PER_IN * previewScale) + "px";
    }

    pageLabels.forEach((lbl) => {
      const node = renderLabelElement(lbl, {
        interactive: false,
        physicalUnits: physical,
        cutGuide: state.sheet.cutGuides,
        scale: physical ? 1 : previewScale
      });
      grid.appendChild(node);
    });

    pageEl.appendChild(grid);
    return pageEl;
  }

  function renderPrintSheetPreview() {
    if (!dom.lblSheetPreviewMount) return;
    const labels = getLabelsForPrinting();
    const pages = paginateLabels(labels);
    const totalPages = pages.length;

    if (state.sheet.currentPage > totalPages) state.sheet.currentPage = totalPages;
    if (state.sheet.currentPage < 1) state.sheet.currentPage = 1;

    const paper = getPaperDimensionsIn();
    const maxW = labels.reduce((m, l) => Math.max(m, l.widthIn), 0);
    const maxH = labels.reduce((m, l) => Math.max(m, l.heightIn), 0);
    const reqW = state.sheet.cols * maxW + Math.max(0, state.sheet.cols - 1) * state.sheet.gapXIn;
    const reqH = state.sheet.rows * maxH + Math.max(0, state.sheet.rows - 1) * state.sheet.gapYIn;
    const availW = paper.widthIn - state.sheet.marginLeftIn - state.sheet.marginRightIn;
    const availH = paper.heightIn - state.sheet.marginTopIn - state.sheet.marginBottomIn;

    if (reqW > availW + 0.01 || reqH > availH + 0.01) {
      dom.lblSheetFitWarning.hidden = false;
      dom.lblSheetFitWarning.textContent = `Grid (${reqW.toFixed(2)}×${reqH.toFixed(
        2
      )} in) exceeds printable area (${availW.toFixed(2)}×${availH.toFixed(
        2
      )} in). Click "Auto-Fit Grid" or adjust margins/columns.`;
    } else {
      dom.lblSheetFitWarning.hidden = true;
    }

    dom.lblSheetMetaSummary.textContent = `US Letter ${
      state.sheet.orientation === "landscape" ? "Landscape (11 × 8.5 in)" : "Portrait (8.5 × 11 in)"
    } · ${labels.length} label${labels.length === 1 ? "" : "s"} · ${state.sheet.cols}×${state.sheet.rows}/page`;
    dom.lblPageIndicator.textContent = `Page ${state.sheet.currentPage} of ${totalPages}`;
    dom.lblPrevPageBtn.disabled = state.sheet.currentPage <= 1;
    dom.lblNextPageBtn.disabled = state.sheet.currentPage >= totalPages;

    // Fit preview cleanly inside viewport
    const previewScale = state.sheet.orientation === "landscape" ? 0.62 : 0.72;
    dom.lblSheetPreviewMount.innerHTML = "";
    dom.lblSheetPreviewMount.appendChild(
      buildSheetPageElement(pages[state.sheet.currentPage - 1], {
        physical: false,
        scale: previewScale
      })
    );
  }

  // ==========================================================================
  // Exact-Dimension Native Print Execution
  // ==========================================================================

  function executeExactPrint() {
    const labels = getLabelsForPrinting();
    if (!labels.length) {
      showToast("No labels ready to print.");
      return;
    }

    const paper = getPaperDimensionsIn();
    let styleTag = document.getElementById("lblDynamicPageStyle");
    if (!styleTag) {
      styleTag = document.createElement("style");
      styleTag.id = "lblDynamicPageStyle";
      document.head.appendChild(styleTag);
    }
    styleTag.textContent = `@media print { @page { size: ${paper.widthIn}in ${paper.heightIn}in; margin: 0; } }`;

    const pages = paginateLabels(labels);
    dom.labelPrintRoot.innerHTML = "";
    pages.forEach((pageLabels) => {
      dom.labelPrintRoot.appendChild(
        buildSheetPageElement(pageLabels, { physical: true })
      );
    });

    // Brief frame to guarantee layout before native print dialog
    requestAnimationFrame(() => {
      window.print();
    });
  }

  // ==========================================================================
  // Pure-JS Offline High-DPI Multi-Page PDF Export (Zero External Libraries)
  // Uses Canvas 2D vector drawing at 200 DPI + native PDF 1.4 binary assembly
  // Exact physical geometry: 72 PDF points = 1 inch (Letter = 612 × 792 pt)
  // ==========================================================================

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function drawVectorIconOnCanvas(ctx, iconKey, cx, cy, size, color) {
    if (!iconKey || iconKey === "none") return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = Math.max(1.8, size * 0.09);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const s = size / 24;
    ctx.translate(cx - size / 2, cy - size / 2);

    if (iconKey === "users") {
      ctx.beginPath();
      ctx.arc(9 * s, 7 * s, 3.6 * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(16.5 * s, 7.5 * s, 2.8 * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(2.5 * s, 20 * s);
      ctx.quadraticCurveTo(9 * s, 12.5 * s, 15.5 * s, 20 * s);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(15.5 * s, 14.5 * s);
      ctx.quadraticCurveTo(19.5 * s, 14.5 * s, 21.5 * s, 20 * s);
      ctx.stroke();
    } else if (iconKey === "car") {
      ctx.beginPath();
      ctx.moveTo(4 * s, 17 * s);
      ctx.lineTo(4 * s, 12 * s);
      ctx.lineTo(7 * s, 7 * s);
      ctx.lineTo(17 * s, 7 * s);
      ctx.lineTo(20 * s, 12 * s);
      ctx.lineTo(20 * s, 17 * s);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(4 * s, 12 * s);
      ctx.lineTo(20 * s, 12 * s);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(7.5 * s, 17.5 * s, 1.8 * s, 0, Math.PI * 2);
      ctx.arc(16.5 * s, 17.5 * s, 1.8 * s, 0, Math.PI * 2);
      ctx.fill();
    } else if (iconKey === "gradcap") {
      ctx.beginPath();
      ctx.moveTo(12 * s, 5 * s);
      ctx.lineTo(22 * s, 10 * s);
      ctx.lineTo(12 * s, 15 * s);
      ctx.lineTo(2 * s, 10 * s);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(6 * s, 12.5 * s);
      ctx.lineTo(6 * s, 17.5 * s);
      ctx.quadraticCurveTo(12 * s, 21 * s, 18 * s, 17.5 * s);
      ctx.lineTo(18 * s, 12.5 * s);
      ctx.stroke();
    } else if (iconKey === "childcare") {
      ctx.beginPath();
      ctx.arc(12 * s, 7 * s, 3.8 * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(5 * s, 20.5 * s);
      ctx.quadraticCurveTo(12 * s, 13 * s, 19 * s, 20.5 * s);
      ctx.stroke();
    } else if (iconKey === "document") {
      ctx.strokeRect(5 * s, 3 * s, 14 * s, 18 * s);
      ctx.beginPath();
      ctx.moveTo(8 * s, 9 * s);
      ctx.lineTo(16 * s, 9 * s);
      ctx.moveTo(8 * s, 13 * s);
      ctx.lineTo(16 * s, 13 * s);
      ctx.moveTo(8 * s, 17 * s);
      ctx.lineTo(13 * s, 17 * s);
      ctx.stroke();
    } else if (iconKey === "folder") {
      ctx.beginPath();
      ctx.moveTo(3 * s, 6 * s);
      ctx.lineTo(9 * s, 6 * s);
      ctx.lineTo(11 * s, 9 * s);
      ctx.lineTo(21 * s, 9 * s);
      ctx.lineTo(21 * s, 19 * s);
      ctx.lineTo(3 * s, 19 * s);
      ctx.closePath();
      ctx.stroke();
    } else {
      ctx.strokeRect(4 * s, 5 * s, 16 * s, 14 * s);
      ctx.beginPath();
      ctx.moveTo(4 * s, 10 * s);
      ctx.lineTo(20 * s, 10 * s);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawLabelOnCanvas(ctx, design, x, y, dpi) {
    const w = design.widthIn * dpi;
    const h = design.heightIn * dpi;
    const pxScale = dpi / PX_PER_IN;
    const theme = resolveTheme(design);
    const fontStack = FONT_STACKS[design.style.fontFamily] || FONT_STACKS.sans;
    const align = design.style.align || "center";
    const upper = design.style.uppercase !== false;
    const showIcons = design.style.showIcons !== false;
    const radius = (design.style.radiusPx || 0) * pxScale;
    const pad = (design.style.paddingMm || 6) * (dpi / 25.4);
    const gap = (design.style.gapPx || 8) * pxScale;
    const offsets = design.offsets || {};

    ctx.save();
    ctx.translate(x, y);

    // Clip to rounded label
    drawRoundedRect(ctx, 0, 0, w, h, radius);
    ctx.fillStyle = theme.bg || "#ffffff";
    ctx.fill();
    ctx.save();
    ctx.clip();

    // Top Accent Bar
    const topBarH = design.style.showTopBar ? Math.max(5 * pxScale, Math.min(14 * pxScale, h * 0.07)) : 0;
    if (topBarH > 0) {
      ctx.fillStyle = theme.accent;
      ctx.fillRect(0, 0, w, topBarH);
    }

    const ptToDpi = (pt) => (pt / 72) * dpi;
    const innerX = pad;
    const innerW = w - pad * 2;
    const innerTop = pad + topBarH * 0.7;
    const innerH = h - innerTop - pad;

    if (design.kind === "folder") {
      const d = design.data;
      const bodyPx = ptToDpi(Math.max(7, design.style.bodySizePt));
      const titlePx = ptToDpi(design.style.titleSizePt);
      const row1H = bodyPx * 1.65;
      const row2H = titlePx * 1.25;
      const row3H = bodyPx * 1.75;
      const totalH = row1H + row2H + row3H + gap * 2;
      let curY = innerTop + Math.max(0, (innerH - totalH) / 2);

      // Row 1: ID badge + Range + Box
      const off1 = offsets.folderTop || { x: 0, y: 0 };
      ctx.save();
      ctx.translate(off1.x * pxScale, off1.y * pxScale);
      if (d.showRecordId !== false) {
        const idText = normalizeTextCase(d.recordId || "EMP-001", upper);
        ctx.font = `800 ${bodyPx}px ${FONT_STACKS.mono}`;
        const idW = ctx.measureText(idText).width + bodyPx * 1.1;
        drawRoundedRect(ctx, innerX, curY, idW, row1H, 4 * pxScale);
        ctx.fillStyle = theme.badgeBg;
        ctx.fill();
        ctx.fillStyle = theme.badgeText;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(idText, innerX + idW / 2, curY + row1H / 2);
      }

      let rightEdge = innerX + innerW;
      if (d.showBox !== false && d.boxNumber) {
        const bx = normalizeTextCase(d.boxNumber, upper);
        ctx.font = `700 ${bodyPx * 0.9}px ${fontStack}`;
        ctx.fillStyle = theme.muted;
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText(bx, rightEdge, curY + row1H / 2);
        rightEdge -= ctx.measureText(bx).width + 8 * pxScale;
      }
      if (d.showRange !== false && d.range) {
        const rg = normalizeTextCase(d.range, upper);
        ctx.font = `800 ${bodyPx}px ${fontStack}`;
        const rgW = ctx.measureText(rg).width + bodyPx * 1.0;
        drawRoundedRect(ctx, rightEdge - rgW, curY, rgW, row1H, 4 * pxScale);
        ctx.fillStyle = theme.pillBg;
        ctx.fill();
        ctx.strokeStyle = theme.pillBorder;
        ctx.lineWidth = 1 * pxScale;
        ctx.stroke();
        ctx.fillStyle = theme.pillText;
        ctx.textAlign = "center";
        ctx.fillText(rg, rightEdge - rgW / 2, curY + row1H / 2);
      }
      ctx.restore();
      curY += row1H + gap;

      // Row 2: Full Name (+ optional Fiscal Year on the right)
      const off2 = offsets.folderName || { x: 0, y: 0 };
      ctx.save();
      ctx.translate(off2.x * pxScale, off2.y * pxScale);
      ctx.font = `800 ${titlePx}px ${fontStack}`;
      ctx.fillStyle = theme.title;
      ctx.textBaseline = "middle";
      let maxNameW = innerW;
      if (d.showFiscalYear !== false && d.fiscalYear) {
        const fyText = normalizeTextCase(d.fiscalYear, upper);
        ctx.textAlign = "right";
        ctx.fillText(fyText, innerX + innerW, curY + row2H / 2);
        maxNameW = Math.max(40 * pxScale, innerW - ctx.measureText(fyText).width - 10 * pxScale);
      }
      ctx.textAlign = align;
      const nameX = align === "center" ? innerX + maxNameW / 2 : align === "right" ? innerX + maxNameW : innerX;
      ctx.fillText(normalizeTextCase(d.fullName || "EMPLOYEE NAME", upper), nameX, curY + row2H / 2, maxNameW);
      ctx.restore();
      curY += row2H + gap;

      // Row 3: Category · Subcategory pill
      const off3 = offsets.folderMeta || { x: 0, y: 0 };
      ctx.save();
      ctx.translate(off3.x * pxScale, off3.y * pxScale);
      drawRoundedRect(ctx, innerX, curY, innerW, row3H, 4 * pxScale);
      ctx.fillStyle = theme.pillBg;
      ctx.fill();
      ctx.strokeStyle = theme.pillBorder;
      ctx.lineWidth = 1 * pxScale;
      ctx.stroke();

      const metaText = [
        normalizeTextCase(d.category || "EMPLOYEES", upper),
        d.subcategory ? normalizeTextCase(d.subcategory, upper) : ""
      ]
        .filter(Boolean)
        .join("  ·  ");

      ctx.font = `700 ${bodyPx}px ${fontStack}`;
      ctx.fillStyle = theme.pillText;
      ctx.textBaseline = "middle";
      const hasIcon = showIcons && d.icon && d.icon !== "none";
      const iconSz = bodyPx * 1.15;
      const textW = ctx.measureText(metaText).width;
      const totalContentW = textW + (hasIcon ? iconSz + 6 * pxScale : 0);
      let startX =
        align === "center"
          ? innerX + (innerW - totalContentW) / 2
          : align === "right"
          ? innerX + innerW - 8 * pxScale - totalContentW
          : innerX + 8 * pxScale;
      if (hasIcon) {
        drawVectorIconOnCanvas(ctx, d.icon, startX + iconSz / 2, curY + row3H / 2, iconSz, theme.accent);
        startX += iconSz + 6 * pxScale;
      }
      ctx.textAlign = "left";
      ctx.fillText(metaText, startX, curY + row3H / 2, innerW - 16 * pxScale);
      ctx.restore();
    } else {
      // BOX LABEL ON CANVAS
      const d = design.data;
      const titlePx = ptToDpi(design.style.titleSizePt);
      const bodyPx = ptToDpi(design.style.bodySizePt);
      const subcats = Array.isArray(d.subcategories) ? d.subcategories : [];

      const headerH = titlePx * 1.3;
      const pillH = bodyPx * 1.85;
      const subGap = Math.max(4 * pxScale, gap * 0.65);
      const subStackH = subcats.length ? subcats.length * pillH + (subcats.length - 1) * subGap : 0;
      const footerH = d.boxNumber || d.footerNote ? bodyPx * 1.55 : 0;

      const blocksCount = 1 + (subcats.length ? 1 : 0) + (footerH ? 1 : 0);
      const totalH = headerH + subStackH + footerH + Math.max(0, blocksCount - 1) * gap;
      let curY = innerTop + Math.max(0, (innerH - totalH) / 2);

      // 1. Header
      const offH = offsets.boxHeader || { x: 0, y: 0 };
      ctx.save();
      ctx.translate(offH.x * pxScale, offH.y * pxScale);
      const titleText = normalizeTextCase(d.title || "EMPLOYEES", upper);
      ctx.font = `800 ${titlePx}px ${fontStack}`;
      const hasMainIcon = showIcons && d.icon && d.icon !== "none";
      const iconSz = titlePx * 1.15;
      const titleW = Math.min(ctx.measureText(titleText).width, innerW - (hasMainIcon ? iconSz + 10 * pxScale : 0));
      const groupW = titleW + (hasMainIcon ? iconSz + 10 * pxScale : 0);
      let gx =
        align === "center"
          ? innerX + (innerW - groupW) / 2
          : align === "right"
          ? innerX + innerW - groupW
          : innerX;

      if (hasMainIcon) {
        drawVectorIconOnCanvas(ctx, d.icon, gx + iconSz / 2, curY + headerH / 2, iconSz, theme.accent);
        gx += iconSz + 10 * pxScale;
      }
      ctx.fillStyle = theme.title;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(titleText, gx, curY + headerH / 2, innerW - (hasMainIcon ? iconSz + 10 * pxScale : 0));
      ctx.restore();
      curY += headerH + gap;

      // 2. Subcategory Pills
      if (subcats.length) {
        const offS = offsets.boxSubcats || { x: 0, y: 0 };
        ctx.save();
        ctx.translate(offS.x * pxScale, offS.y * pxScale);
        subcats.forEach((sc, i) => {
          const py = curY + i * (pillH + subGap);
          drawRoundedRect(ctx, innerX, py, innerW, pillH, bodyPx * 0.45);
          ctx.fillStyle = theme.pillBg;
          ctx.fill();
          ctx.strokeStyle = theme.pillBorder;
          ctx.lineWidth = 1.2 * pxScale;
          ctx.stroke();

          const namePart = sc.name ? normalizeTextCase(sc.name, upper) : "";
          const rangePart = sc.range ? normalizeTextCase(sc.range, upper) : "";
          const pillText = namePart && rangePart ? `${namePart} (${rangePart})` : namePart || rangePart || "A–Z";

          ctx.font = `700 ${bodyPx}px ${fontStack}`;
          const hasScIcon = showIcons && sc.icon && sc.icon !== "none";
          const scIconSz = bodyPx * 1.1;
          const tw = ctx.measureText(pillText).width;
          const totalW = tw + (hasScIcon ? scIconSz + 8 * pxScale : 0);
          let sx =
            align === "center"
              ? innerX + (innerW - totalW) / 2
              : align === "right"
              ? innerX + innerW - 10 * pxScale - totalW
              : innerX + 10 * pxScale;

          if (hasScIcon) {
            drawVectorIconOnCanvas(ctx, sc.icon, sx + scIconSz / 2, py + pillH / 2, scIconSz, theme.accent);
            sx += scIconSz + 8 * pxScale;
          }
          ctx.fillStyle = theme.pillText;
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillText(pillText, sx, py + pillH / 2, innerW - 20 * pxScale);
        });
        ctx.restore();
        curY += subStackH + gap;
      }

      // 3. Footer (Note + Box Badge)
      if (footerH > 0) {
        const offF = offsets.boxFooter || { x: 0, y: 0 };
        ctx.save();
        ctx.translate(offF.x * pxScale, offF.y * pxScale);
        const badgeFontPx = Math.max(ptToDpi(9), bodyPx * 0.85);

        if (d.footerNote) {
          ctx.font = `600 ${Math.max(ptToDpi(8), bodyPx * 0.72)}px ${fontStack}`;
          ctx.fillStyle = theme.muted;
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillText(normalizeTextCase(d.footerNote, upper), innerX, curY + footerH / 2);
        }

        if (d.boxNumber) {
          const bText = normalizeTextCase(d.boxNumber, upper);
          ctx.font = `800 ${badgeFontPx}px ${fontStack}`;
          const bw = ctx.measureText(bText).width + badgeFontPx * 1.3;
          const bx =
            !d.footerNote && align === "center"
              ? innerX + (innerW - bw) / 2
              : innerX + innerW - bw;
          drawRoundedRect(ctx, bx, curY, bw, footerH, 5 * pxScale);
          ctx.fillStyle = theme.badgeBg;
          ctx.fill();
          ctx.fillStyle = theme.badgeText;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(bText, bx + bw / 2, curY + footerH / 2);
        }
        ctx.restore();
      }
    }

    ctx.restore(); // End clip

    // Label Border
    if (design.style.borderStyle !== "none" && design.style.borderWidthPx > 0) {
      drawRoundedRect(ctx, 0, 0, w, h, radius);
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = design.style.borderWidthPx * pxScale;
      if (design.style.borderStyle === "dashed") {
        ctx.setLineDash([6 * pxScale, 4 * pxScale]);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Optional Cut Guide
    if (state.sheet.cutGuides) {
      ctx.save();
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 0.8 * pxScale;
      ctx.setLineDash([4 * pxScale, 4 * pxScale]);
      ctx.strokeRect(0, 0, w, h);
      ctx.restore();
    }

    ctx.restore();
  }

  function dataUrlToUint8Array(dataUrl) {
    const base64 = dataUrl.split(",")[1];
    const raw = atob(base64);
    const arr = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      arr[i] = raw.charCodeAt(i);
    }
    return arr;
  }

  function buildMultiPagePdfBlob(pageJpegs, pageWpt, pageHpt) {
    const encoder = new TextEncoder();
    const chunks = [];
    const offsets = [0];
    let byteLen = 0;

    function pushStr(str) {
      const b = encoder.encode(str);
      chunks.push(b);
      byteLen += b.length;
    }

    function pushBytes(u8) {
      chunks.push(u8);
      byteLen += u8.length;
    }

    function startObj(num) {
      offsets[num] = byteLen;
      pushStr(`${num} 0 obj\n`);
    }

    pushStr("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");

    const pageCount = pageJpegs.length;
    // Object numbering:
    // 1: Catalog
    // 2: Pages
    // For each page i (0..pageCount-1):
    //   pageObj = 3 + i*3
    //   imgObj  = 4 + i*3
    //   contObj = 5 + i*3

    startObj(1);
    pushStr("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

    const kids = [];
    for (let i = 0; i < pageCount; i++) {
      kids.push(`${3 + i * 3} 0 R`);
    }
    startObj(2);
    pushStr(`<< /Type /Pages /Kids [ ${kids.join(" ")} ] /Count ${pageCount} >>\nendobj\n`);

    for (let i = 0; i < pageCount; i++) {
      const pObj = 3 + i * 3;
      const imgObj = 4 + i * 3;
      const contObj = 5 + i * 3;
      const jpeg = pageJpegs[i];

      startObj(pObj);
      pushStr(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWpt.toFixed(2)} ${pageHpt.toFixed(
          2
        )}] /Resources << /XObject << /Im0 ${imgObj} 0 R >> >> /Contents ${contObj} 0 R >>\nendobj\n`
      );

      startObj(imgObj);
      pushStr(
        `<< /Type /XObject /Subtype /Image /Width ${jpeg.width} /Height ${jpeg.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.bytes.length} >>\nstream\n`
      );
      pushBytes(jpeg.bytes);
      pushStr("\nendstream\nendobj\n");

      const contentStream = `q\n${pageWpt.toFixed(2)} 0 0 ${pageHpt.toFixed(2)} 0 0 cm\n/Im0 Do\nQ\n`;
      startObj(contObj);
      pushStr(`<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`);
    }

    const xrefOffset = byteLen;
    const totalObjs = 2 + pageCount * 3;
    pushStr(`xref\n0 ${totalObjs + 1}\n`);
    pushStr("0000000000 65535 f \n");
    for (let i = 1; i <= totalObjs; i++) {
      pushStr(String(offsets[i]).padStart(10, "0") + " 00000 n \n");
    }
    pushStr(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);

    return new Blob(chunks, { type: "application/pdf" });
  }

  function downloadExactPdf() {
    const labels = getLabelsForPrinting();
    if (!labels.length) {
      showToast("No labels to export.");
      return;
    }

    const dpi = 200; // Crisp print quality, fast offline execution
    const paper = getPaperDimensionsIn();
    const pages = paginateLabels(labels);
    const pageJpegs = [];

    pages.forEach((pageLabels) => {
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(paper.widthIn * dpi);
      canvas.height = Math.round(paper.heightIn * dpi);
      const ctx = canvas.getContext("2d");

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const cols = state.sheet.cols;
      const gapX = state.sheet.gapXIn * dpi;
      const gapY = state.sheet.gapYIn * dpi;
      const maxLabelW = pageLabels.reduce((m, l) => Math.max(m, l.widthIn * dpi), 0);
      const maxLabelH = pageLabels.reduce((m, l) => Math.max(m, l.heightIn * dpi), 0);

      const gridW = cols * maxLabelW + Math.max(0, cols - 1) * gapX;
      const availW = (paper.widthIn - state.sheet.marginLeftIn - state.sheet.marginRightIn) * dpi;
      const startX =
        state.sheet.marginLeftIn * dpi + (state.sheet.centerGrid ? Math.max(0, (availW - gridW) / 2) : 0);
      const startY = state.sheet.marginTopIn * dpi;

      pageLabels.forEach((lbl, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const lx = startX + col * (maxLabelW + gapX);
        const ly = startY + row * (maxLabelH + gapY);
        drawLabelOnCanvas(ctx, lbl, lx, ly, dpi);
      });

      const dataUrl = canvas.toDataURL("image/jpeg", 0.94);
      pageJpegs.push({
        width: canvas.width,
        height: canvas.height,
        bytes: dataUrlToUint8Array(dataUrl)
      });
    });

    const blob = buildMultiPagePdfBlob(pageJpegs, paper.widthIn * 72, paper.heightIn * 72);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `Archive-Labels-${stamp}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast(`Downloaded exact-size PDF (${pages.length} page${pages.length === 1 ? "" : "s"}).`);
  }

  // ==========================================================================
  // Sub-Tab Switching & Event Binding
  // ==========================================================================

  function switchSubTab(tabName) {
    state.activeTab = tabName;

    dom.lblTabBox.classList.toggle("is-active", tabName === "box");
    dom.lblTabFolder.classList.toggle("is-active", tabName === "folder");
    if (dom.lblTabFolderSheet) {
      dom.lblTabFolderSheet.classList.toggle("is-active", tabName === "folder-sheet");
    }
    dom.lblTabPrint.classList.toggle("is-active", tabName === "print");

    dom.lblTabBox.setAttribute("aria-selected", tabName === "box" ? "true" : "false");
    dom.lblTabFolder.setAttribute("aria-selected", tabName === "folder" ? "true" : "false");
    if (dom.lblTabFolderSheet) {
      dom.lblTabFolderSheet.setAttribute("aria-selected", tabName === "folder-sheet" ? "true" : "false");
    }
    dom.lblTabPrint.setAttribute("aria-selected", tabName === "print" ? "true" : "false");

    const isPrint = tabName === "print";
    const isFolderSheet = tabName === "folder-sheet";
    dom.lblDesignerWorkspace.hidden = isPrint || isFolderSheet;
    dom.lblPrintWorkspace.hidden = !isPrint;
    if (dom.lblFolderSheetWorkspace) {
      dom.lblFolderSheetWorkspace.hidden = !isFolderSheet;
    }

    if (isFolderSheet) {
      if (window.LabelFolderSheet && typeof window.LabelFolderSheet.onActivate === "function") {
        window.LabelFolderSheet.onActivate();
      }
    } else if (!isPrint) {
      dom.lblBoxControlsCard.hidden = tabName !== "box";
      dom.lblFolderControlsCard.hidden = tabName !== "folder";
      renderTemplateSelect();
      syncInputsFromActiveDesign();
      renderLivePreview();
    } else {
      renderQueueUI();
      renderPrintSheetPreview();
    }
  }

  function applyTemplateById(tplId) {
    const tpl = state.templates.find((t) => t.id === tplId);
    if (!tpl) return;
    state.selectedTemplateId = tpl.id;
    const clone = deepClone(tpl);
    setActiveDesign(clone);
    if (clone.kind === "folder" && state.activeTab !== "folder") {
      switchSubTab("folder");
    } else if (clone.kind === "box" && state.activeTab !== "box") {
      switchSubTab("box");
    } else {
      renderTemplateSelect();
      syncInputsFromActiveDesign();
      renderLivePreview();
    }
  }

  function bindEvents() {
    // Subtabs
    [dom.lblTabBox, dom.lblTabFolder, dom.lblTabFolderSheet, dom.lblTabPrint].forEach((btn) => {
      if (!btn) return;
      btn.addEventListener("click", () => switchSubTab(btn.dataset.lblTab));
    });

    // Header Actions
    dom.lblQuickAddQueueBtn.addEventListener("click", () => {
      addDesignToQueue(getActiveDesign());
      showToast("Added label to print sheet queue.");
    });
    dom.lblStageAddToQueueBtn.addEventListener("click", () => {
      addDesignToQueue(getActiveDesign());
      showToast("Added label to print sheet queue.");
    });
    dom.lblStageOpenSheetBtn.addEventListener("click", () => {
      switchSubTab("print");
      autoFitSheetGrid();
    });
    dom.lblHeaderPrintBtn.addEventListener("click", executeExactPrint);
    dom.lblPrintNowBtn.addEventListener("click", executeExactPrint);
    dom.lblHeaderPdfBtn.addEventListener("click", downloadExactPdf);
    dom.lblDownloadPdfBtn.addEventListener("click", downloadExactPdf);

    // Templates
    dom.lblTemplateSelect.addEventListener("change", () => {
      applyTemplateById(dom.lblTemplateSelect.value);
    });

    dom.lblSaveTemplateBtn.addEventListener("click", () => {
      const current = getActiveDesign();
      const existingIdx = state.templates.findIndex(
        (t) => t.id === state.selectedTemplateId && !t.builtin
      );
      if (existingIdx !== -1) {
        const existing = state.templates[existingIdx];
        const overwrite = window.confirm(
          `Template "${existing.name}" is currently selected.\n\nClick OK to OVERWRITE "${existing.name}".\nClick Cancel to SAVE WITH ANOTHER NAME.`
        );
        if (overwrite) {
          const updatedTpl = deepClone(current);
          updatedTpl.id = existing.id;
          updatedTpl.name = existing.name;
          updatedTpl.builtin = false;
          state.templates[existingIdx] = updatedTpl;
          saveCustomTemplates();
          renderTemplateSelect();
          showToast(`Updated template "${updatedTpl.name}".`);
          return;
        }
      }
      const name = window.prompt("Enter a name for this reusable template:", current.data.title || "MY CUSTOM TEMPLATE");
      if (!name || !name.trim()) return;
      const newTpl = deepClone(current);
      newTpl.id = uid("tpl");
      newTpl.name = name.trim().toUpperCase();
      newTpl.builtin = false;
      state.templates.push(newTpl);
      state.selectedTemplateId = newTpl.id;
      saveCustomTemplates();
      renderTemplateSelect();
      showToast(`Saved template "${newTpl.name}".`);
    });

    dom.lblDuplicateDesignBtn.addEventListener("click", () => {
      addDesignToQueue(getActiveDesign());
      showToast("Duplicated design to Print Queue.");
    });

    dom.lblResetDesignBtn.addEventListener("click", () => {
      applyTemplateById(state.selectedTemplateId);
      showToast("Restored original template design.");
    });

    dom.lblDeleteTemplateBtn.addEventListener("click", () => {
      const idx = state.templates.findIndex((t) => t.id === state.selectedTemplateId && !t.builtin);
      if (idx === -1) return;
      const removed = state.templates.splice(idx, 1)[0];
      saveCustomTemplates();
      state.selectedTemplateId = state.templates[0].id;
      applyTemplateById(state.selectedTemplateId);
      showToast(`Deleted template "${removed.name}".`);
    });

    // Box System Data & Presets
    dom.lblSyncBoxesBtn.addEventListener("click", () => {
      populateSystemBoxesDropdown();
      showToast("Synced boxes and ranges from system records.");
    });

    dom.lblLoadSystemBoxBtn.addEventListener("click", () => {
      const val = dom.lblSystemBoxSelect.value;
      const boxes = analyzeSystemBoxes();
      const found = boxes.find((b) => b.box === val);
      if (!found) {
        showToast("No matching system box found.");
        return;
      }
      state.boxDesign = buildBoxDesignFromSystemBox(found);
      syncInputsFromActiveDesign();
      renderLivePreview();
      showToast(`Loaded "${found.box}" from system records.`);
    });

    dom.lblQueueAllSystemBoxesBtn.addEventListener("click", () => {
      const boxes = analyzeSystemBoxes();
      if (!boxes.length) {
        showToast("No system boxes available to queue.");
        return;
      }
      boxes.forEach((b) => addDesignToQueue(buildBoxDesignFromSystemBox(b)));
      showToast(`Queued ${boxes.length} box label${boxes.length === 1 ? "" : "s"} from system records.`);
    });

    document.querySelectorAll("[data-box-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const preset = BOX_LAYOUT_PRESETS[btn.dataset.boxPreset];
        if (!preset) return;
        state.boxDesign.data = deepClone(preset);
        state.boxDesign.offsets = {};
        syncInputsFromActiveDesign();
        renderLivePreview();
      });
    });

    // Box Form Inputs
    dom.lblBoxTitleInput.addEventListener("input", () => {
      state.boxDesign.data.title = dom.lblBoxTitleInput.value;
      renderLivePreview();
    });
    dom.lblBoxIconSelect.addEventListener("change", () => {
      state.boxDesign.data.icon = dom.lblBoxIconSelect.value;
      renderLivePreview();
    });
    dom.lblBoxNumberInput.addEventListener("input", () => {
      state.boxDesign.data.boxNumber = dom.lblBoxNumberInput.value;
      renderLivePreview();
    });
    dom.lblBoxFooterInput.addEventListener("input", () => {
      state.boxDesign.data.footerNote = dom.lblBoxFooterInput.value;
      renderLivePreview();
    });
    dom.lblAddSubcatBtn.addEventListener("click", () => {
      state.boxDesign.data.subcategories.push({ icon: "folder", name: "SUBCATEGORY", range: "A–Z" });
      renderSubcatControls();
      renderLivePreview();
    });

    // Folder System Records Picker & Batch
    dom.lblRefreshFolderRecordsBtn.addEventListener("click", () => {
      populateFolderRecordsList();
      showToast("Refreshed system records.");
    });
    dom.lblFolderRecordSearch.addEventListener("input", () => {
      state.folderRecordSearch = dom.lblFolderRecordSearch.value;
      populateFolderRecordsList();
    });
    dom.lblFolderRecordSubjectFilter.addEventListener("change", () => {
      state.folderRecordSubject = dom.lblFolderRecordSubjectFilter.value;
      populateFolderRecordsList();
    });
    dom.lblSelectAllRecordsBtn.addEventListener("click", () => {
      const records = getSystemRecords();
      const q = state.folderRecordSearch.trim().toLowerCase();
      records.forEach((r, idx) => {
        if (state.folderRecordSubject && String(r.subject || "").trim() !== state.folderRecordSubject) return;
        if (q) {
          const hay = `${r.vendorId || ""} ${r.vendorName || ""} ${r.box || ""} ${r.subject || ""}`.toLowerCase();
          if (!hay.includes(q)) return;
        }
        state.selectedRecordKeys.add(`${r.vendorId || idx}|${r.vendorName || ""}|${r.box || ""}|${idx}`);
      });
      populateFolderRecordsList();
    });
    dom.lblClearRecordsBtn.addEventListener("click", () => {
      state.selectedRecordKeys.clear();
      populateFolderRecordsList();
    });
    dom.lblBatchQueueBtn.addEventListener("click", () => {
      if (!state.selectedRecordKeys.size) {
        showToast("Select one or more records first.");
        return;
      }
      const records = getSystemRecords();
      let added = 0;
      const activeSubcat = state.folderDesign.data.subcategory || "MILEAGE";
      const activeCat = /training/i.test(activeSubcat)
        ? "EMPLOYEES"
        : state.folderDesign.data.category || "EMPLOYEES";

      records.forEach((r, idx) => {
        const key = `${r.vendorId || idx}|${r.vendorName || ""}|${r.box || ""}|${idx}`;
        if (!state.selectedRecordKeys.has(key)) return;
        const clone = deepClone(state.folderDesign);
        clone.data.recordId = r.vendorId || `REC-${String(idx + 1).padStart(3, "0")}`;
        clone.data.fullName = r.vendorName || "";
        clone.data.boxNumber = r.box || clone.data.boxNumber || "";
        clone.data.fiscalYear = r.fiscalYear || clone.data.fiscalYear || "";
        clone.data.category = activeCat;
        clone.data.subcategory = activeSubcat;
        clone.data.range = suggestRangeForName(r.vendorName, activeSubcat);
        addDesignToQueue(clone);
        added++;
      });

      showToast(`Generated ${added} folder label${added === 1 ? "" : "s"} to Print Sheet Queue.`);
    });

    // Folder Form Inputs (Enforcing Training inside Employees rule)
    dom.lblFolderIdInput.addEventListener("input", () => {
      state.folderDesign.data.recordId = dom.lblFolderIdInput.value;
      renderLivePreview();
    });
    if (dom.lblFolderShowIdCheck) {
      dom.lblFolderShowIdCheck.addEventListener("change", () => {
        const show = dom.lblFolderShowIdCheck.checked;
        state.folderDesign.data.showRecordId = show;
        dom.lblFolderIdInput.disabled = !show;
        renderLivePreview();
      });
    }
    if (dom.lblFolderShowCategoryCheck) {
      dom.lblFolderShowCategoryCheck.addEventListener("change", () => {
        const show = dom.lblFolderShowCategoryCheck.checked;
        state.folderDesign.data.showCategory = show;
        dom.lblFolderCategoryInput.disabled = !show;
        renderLivePreview();
      });
    }
    if (dom.lblFolderShowSubcatCheck) {
      dom.lblFolderShowSubcatCheck.addEventListener("change", () => {
        const show = dom.lblFolderShowSubcatCheck.checked;
        state.folderDesign.data.showSubcategory = show;
        dom.lblFolderSubcatInput.disabled = !show;
        renderLivePreview();
      });
    }
    if (dom.lblFolderShowRangeCheck) {
      dom.lblFolderShowRangeCheck.addEventListener("change", () => {
        const show = dom.lblFolderShowRangeCheck.checked;
        state.folderDesign.data.showRange = show;
        dom.lblFolderRangeInput.disabled = !show;
        renderLivePreview();
      });
    }
    function nudgeFolderBlock(blockKey, deltaY) {
      if (!state.folderDesign.offsets) state.folderDesign.offsets = {};
      if (!state.folderDesign.offsets[blockKey]) {
        state.folderDesign.offsets[blockKey] = { x: 0, y: 0 };
      }
      const nextY = (state.folderDesign.offsets[blockKey].y || 0) + deltaY;
      state.folderDesign.offsets[blockKey].y = nextY;
      if (blockKey === "folderTop" && dom.lblFolderIdYInput) {
        dom.lblFolderIdYInput.value = nextY;
      } else if (blockKey === "folderName" && dom.lblFolderNameYInput) {
        dom.lblFolderNameYInput.value = nextY;
      }
      renderLivePreview();
    }
    if (dom.lblFolderIdUpBtn) {
      dom.lblFolderIdUpBtn.addEventListener("click", () => nudgeFolderBlock("folderTop", -4));
    }
    if (dom.lblFolderIdDownBtn) {
      dom.lblFolderIdDownBtn.addEventListener("click", () => nudgeFolderBlock("folderTop", 4));
    }
    if (dom.lblFolderIdYInput) {
      dom.lblFolderIdYInput.addEventListener("input", () => {
        if (!state.folderDesign.offsets) state.folderDesign.offsets = {};
        if (!state.folderDesign.offsets.folderTop) state.folderDesign.offsets.folderTop = { x: 0, y: 0 };
        state.folderDesign.offsets.folderTop.y = parseFloat(dom.lblFolderIdYInput.value) || 0;
        renderLivePreview();
      });
    }
    if (dom.lblFolderNameUpBtn) {
      dom.lblFolderNameUpBtn.addEventListener("click", () => nudgeFolderBlock("folderName", -4));
    }
    if (dom.lblFolderNameDownBtn) {
      dom.lblFolderNameDownBtn.addEventListener("click", () => nudgeFolderBlock("folderName", 4));
    }
    if (dom.lblFolderNameYInput) {
      dom.lblFolderNameYInput.addEventListener("input", () => {
        if (!state.folderDesign.offsets) state.folderDesign.offsets = {};
        if (!state.folderDesign.offsets.folderName) state.folderDesign.offsets.folderName = { x: 0, y: 0 };
        state.folderDesign.offsets.folderName.y = parseFloat(dom.lblFolderNameYInput.value) || 0;
        renderLivePreview();
      });
    }
    if (dom.lblFolderShowBoxCheck) {
      dom.lblFolderShowBoxCheck.addEventListener("change", () => {
        const show = dom.lblFolderShowBoxCheck.checked;
        state.folderDesign.data.showBox = show;
        dom.lblFolderBoxInput.disabled = !show;
        renderLivePreview();
      });
    }
    if (dom.lblFolderShowIconCheck) {
      dom.lblFolderShowIconCheck.addEventListener("change", () => {
        const show = dom.lblFolderShowIconCheck.checked;
        state.folderDesign.data.showIcon = show;
        dom.lblFolderIconSelect.disabled = !show;
        renderLivePreview();
      });
    }
    if (dom.lblFolderFiscalYearInput) {
      dom.lblFolderFiscalYearInput.addEventListener("input", () => {
        state.folderDesign.data.fiscalYear = dom.lblFolderFiscalYearInput.value;
        renderLivePreview();
      });
    }
    if (dom.lblFolderShowFiscalYearCheck) {
      dom.lblFolderShowFiscalYearCheck.addEventListener("change", () => {
        const show = dom.lblFolderShowFiscalYearCheck.checked;
        state.folderDesign.data.showFiscalYear = show;
        if (dom.lblFolderFiscalYearInput) dom.lblFolderFiscalYearInput.disabled = !show;
        renderLivePreview();
      });
    }
    dom.lblFolderBoxInput.addEventListener("input", () => {
      state.folderDesign.data.boxNumber = dom.lblFolderBoxInput.value;
      renderLivePreview();
    });
    dom.lblFolderNameInput.addEventListener("input", () => {
      state.folderDesign.data.fullName = dom.lblFolderNameInput.value;
      renderLivePreview();
    });
    dom.lblFolderCategoryInput.addEventListener("input", () => {
      state.folderDesign.data.category = dom.lblFolderCategoryInput.value;
      renderLivePreview();
    });
    dom.lblFolderSubcatInput.addEventListener("input", () => {
      const val = dom.lblFolderSubcatInput.value;
      state.folderDesign.data.subcategory = val;
      if (/training/i.test(val)) {
        state.folderDesign.data.category = "EMPLOYEES";
        dom.lblFolderCategoryInput.value = "EMPLOYEES";
        state.folderDesign.data.icon = "gradcap";
        dom.lblFolderIconSelect.value = "gradcap";
      } else if (/mileage/i.test(val)) {
        state.folderDesign.data.icon = "car";
        dom.lblFolderIconSelect.value = "car";
      }
      renderLivePreview();
    });
    dom.lblFolderRangeInput.addEventListener("input", () => {
      state.folderDesign.data.range = dom.lblFolderRangeInput.value;
      renderLivePreview();
    });
    dom.lblFolderIconSelect.addEventListener("change", () => {
      state.folderDesign.data.icon = dom.lblFolderIconSelect.value;
      renderLivePreview();
    });

    // Dimensions & Styling Controls
    document.querySelectorAll(".lbl-unit-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.unit = btn.dataset.unit;
        syncInputsFromActiveDesign();
        renderLivePreview();
      });
    });

    dom.lblWidthInput.addEventListener("input", () => {
      const d = getActiveDesign();
      d.widthIn = Math.max(0.75, Math.min(11, parseToInches(dom.lblWidthInput.value, state.unit)));
      renderLivePreview();
    });
    dom.lblHeightInput.addEventListener("input", () => {
      const d = getActiveDesign();
      d.heightIn = Math.max(0.5, Math.min(10.5, parseToInches(dom.lblHeightInput.value, state.unit)));
      renderLivePreview();
    });
    dom.lblFontFamilySelect.addEventListener("change", () => {
      getActiveDesign().style.fontFamily = dom.lblFontFamilySelect.value;
      renderLivePreview();
    });
    dom.lblTitleSizeInput.addEventListener("input", () => {
      getActiveDesign().style.titleSizePt = Math.max(8, Math.min(48, Number(dom.lblTitleSizeInput.value) || 18));
      renderLivePreview();
    });
    dom.lblBodySizeInput.addEventListener("input", () => {
      getActiveDesign().style.bodySizePt = Math.max(7, Math.min(32, Number(dom.lblBodySizeInput.value) || 12));
      renderLivePreview();
    });
    dom.lblAlignSelect.addEventListener("change", () => {
      getActiveDesign().style.align = dom.lblAlignSelect.value;
      renderLivePreview();
    });
    dom.lblPaddingInput.addEventListener("input", () => {
      getActiveDesign().style.paddingMm = Math.max(1, Math.min(20, Number(dom.lblPaddingInput.value) || 6));
      renderLivePreview();
    });
    dom.lblGapInput.addEventListener("input", () => {
      getActiveDesign().style.gapPx = Math.max(2, Math.min(28, Number(dom.lblGapInput.value) || 8));
      renderLivePreview();
    });
    dom.lblBorderStyleSelect.addEventListener("change", () => {
      getActiveDesign().style.borderStyle = dom.lblBorderStyleSelect.value;
      renderLivePreview();
    });
    dom.lblBorderWidthInput.addEventListener("input", () => {
      getActiveDesign().style.borderWidthPx = Math.max(0, Math.min(6, Number(dom.lblBorderWidthInput.value) || 0));
      renderLivePreview();
    });
    dom.lblRadiusInput.addEventListener("input", () => {
      getActiveDesign().style.radiusPx = Math.max(0, Math.min(24, Number(dom.lblRadiusInput.value) || 0));
      renderLivePreview();
    });
    dom.lblThemeSelect.addEventListener("change", () => {
      const d = getActiveDesign();
      const nextTheme = dom.lblThemeSelect.value;
      if (nextTheme === "custom" && !d.style.customColors) {
        const seed = COLOR_THEMES[d.style.theme] || COLOR_THEMES["corporate-blue"];
        d.style.customColors = Object.assign({ bg: "#ffffff" }, seed);
      }
      d.style.theme = nextTheme;
      syncInputsFromActiveDesign();
      renderLivePreview();
    });

    const bindCustomColor = (el, applyFn) => {
      if (!el) return;
      el.addEventListener("input", () => {
        const d = getActiveDesign();
        const savedPal = state.customPalettes.find((p) => p.id === d.style.theme);
        if (savedPal) {
          applyFn(savedPal.colors, el.value);
          saveCustomPalettes();
        } else {
          if (!d.style.customColors) {
            d.style.customColors = Object.assign({ bg: "#ffffff" }, COLOR_THEMES["corporate-blue"]);
          }
          d.style.theme = "custom";
          applyFn(d.style.customColors, el.value);
        }
        renderLivePreview();
      });
    };

    bindCustomColor(dom.lblColorAccent, (c, v) => {
      c.accent = v;
    });
    bindCustomColor(dom.lblColorTitle, (c, v) => {
      c.title = v;
      c.text = v;
    });
    bindCustomColor(dom.lblColorPillBg, (c, v) => {
      c.pillBg = v;
    });
    bindCustomColor(dom.lblColorPillText, (c, v) => {
      c.pillText = v;
    });
    bindCustomColor(dom.lblColorBadgeBg, (c, v) => {
      c.badgeBg = v;
    });
    bindCustomColor(dom.lblColorBadgeText, (c, v) => {
      c.badgeText = v;
    });
    bindCustomColor(dom.lblColorBorder, (c, v) => {
      c.border = v;
      c.pillBorder = v;
    });
    bindCustomColor(dom.lblColorLabelBg, (c, v) => {
      c.bg = v;
    });

    if (dom.lblSavePaletteBtn) {
      dom.lblSavePaletteBtn.addEventListener("click", () => {
        const d = getActiveDesign();
        const name = window.prompt("Name for your new Color Palette:", "My Archive Palette");
        if (!name || !name.trim()) return;
        const colors = deepClone(resolveTheme(d));
        delete colors.name;
        const pal = {
          id: uid("pal"),
          name: name.trim(),
          colors: colors
        };
        state.customPalettes.push(pal);
        saveCustomPalettes();
        d.style.theme = pal.id;
        syncInputsFromActiveDesign();
        renderLivePreview();
        showToast(`Saved color palette "${pal.name}".`);
      });
    }

    if (dom.lblDeletePaletteBtn) {
      dom.lblDeletePaletteBtn.addEventListener("click", () => {
        const d = getActiveDesign();
        const idx = state.customPalettes.findIndex((p) => p.id === d.style.theme);
        if (idx === -1) return;
        const removed = state.customPalettes.splice(idx, 1)[0];
        saveCustomPalettes();
        d.style.theme = "corporate-blue";
        syncInputsFromActiveDesign();
        renderLivePreview();
        showToast(`Deleted color palette "${removed.name}".`);
      });
    }

    if (dom.lblResetCustomColorsBtn) {
      dom.lblResetCustomColorsBtn.addEventListener("click", () => {
        const d = getActiveDesign();
        const resetColors = Object.assign({ bg: "#ffffff" }, COLOR_THEMES["corporate-blue"]);
        const savedPal = state.customPalettes.find((p) => p.id === d.style.theme);
        if (savedPal) {
          savedPal.colors = resetColors;
          saveCustomPalettes();
        } else {
          d.style.theme = "custom";
          d.style.customColors = resetColors;
        }
        syncInputsFromActiveDesign();
        renderLivePreview();
      });
    }
    dom.lblShowTopBarCheck.addEventListener("change", () => {
      getActiveDesign().style.showTopBar = dom.lblShowTopBarCheck.checked;
      renderLivePreview();
    });
    dom.lblShowIconsCheck.addEventListener("change", () => {
      getActiveDesign().style.showIcons = dom.lblShowIconsCheck.checked;
      renderLivePreview();
    });
    dom.lblUppercaseCheck.addEventListener("change", () => {
      getActiveDesign().style.uppercase = dom.lblUppercaseCheck.checked;
      renderLivePreview();
    });

    // Editor Toolbar
    dom.lblShowRulerCheck.addEventListener("change", () => {
      state.showRuler = dom.lblShowRulerCheck.checked;
      renderLivePreview();
    });
    dom.lblShowGridCheck.addEventListener("change", () => {
      state.showGrid = dom.lblShowGridCheck.checked;
      renderLivePreview();
    });
    dom.lblDragModeCheck.addEventListener("change", () => {
      state.dragMode = dom.lblDragModeCheck.checked;
      renderLivePreview();
    });
    dom.lblResetOffsetsBtn.addEventListener("click", () => {
      getActiveDesign().offsets = {};
      renderLivePreview();
      showToast("Element positions reset.");
    });
    dom.lblZoomSelect.addEventListener("change", () => {
      state.zoom = parseFloat(dom.lblZoomSelect.value) || 1;
      renderLivePreview();
    });

    // Clear Queue buttons
    const clearQueue = () => {
      state.queue = [];
      saveQueue();
      renderQueueUI();
      showToast("Print sheet queue cleared.");
    };
    dom.lblStripClearQueueBtn.addEventListener("click", clearQueue);
    dom.lblClearQueueBtn.addEventListener("click", clearQueue);

    // Print Sheet Controls
    dom.lblSheetSourceSelect.addEventListener("change", () => {
      state.sheet.source = dom.lblSheetSourceSelect.value;
      dom.lblRepeatCountWrap.hidden = state.sheet.source !== "repeat";
      state.sheet.currentPage = 1;
      renderPrintSheetPreview();
    });
    dom.lblRepeatCountInput.addEventListener("input", () => {
      state.sheet.repeatCount = Math.max(1, Math.min(200, parseInt(dom.lblRepeatCountInput.value, 10) || 1));
      renderPrintSheetPreview();
    });
    dom.lblFillPageBtn.addEventListener("click", () => {
      autoFitSheetGrid();
      const fill = Math.max(1, state.sheet.cols * state.sheet.rows);
      state.sheet.repeatCount = fill;
      dom.lblRepeatCountInput.value = fill;
      renderPrintSheetPreview();
    });
    dom.lblAutoFitGridBtn.addEventListener("click", autoFitSheetGrid);
    dom.lblOrientationSelect.addEventListener("change", () => {
      state.sheet.orientation = dom.lblOrientationSelect.value;
      autoFitSheetGrid();
    });

    const bindNumSheet = (el, prop, min, max, isInt) => {
      el.addEventListener("input", () => {
        const val = isInt ? parseInt(el.value, 10) : parseFloat(el.value);
        if (Number.isFinite(val)) {
          state.sheet[prop] = Math.max(min, Math.min(max, val));
          state.sheet.currentPage = 1;
          renderPrintSheetPreview();
        }
      });
    };

    bindNumSheet(dom.lblSheetColsInput, "cols", 1, 8, true);
    bindNumSheet(dom.lblSheetRowsInput, "rows", 1, 15, true);
    bindNumSheet(dom.lblSheetGapXInput, "gapXIn", 0, 2, false);
    bindNumSheet(dom.lblSheetGapYInput, "gapYIn", 0, 2, false);
    bindNumSheet(dom.lblMarginTopInput, "marginTopIn", 0, 2, false);
    bindNumSheet(dom.lblMarginBottomInput, "marginBottomIn", 0, 2, false);
    bindNumSheet(dom.lblMarginLeftInput, "marginLeftIn", 0, 2, false);
    bindNumSheet(dom.lblMarginRightInput, "marginRightIn", 0, 2, false);

    dom.lblCutGuidesCheck.addEventListener("change", () => {
      state.sheet.cutGuides = dom.lblCutGuidesCheck.checked;
      renderPrintSheetPreview();
    });
    dom.lblCenterSheetCheck.addEventListener("change", () => {
      state.sheet.centerGrid = dom.lblCenterSheetCheck.checked;
      renderPrintSheetPreview();
    });
    dom.lblPrevPageBtn.addEventListener("click", () => {
      if (state.sheet.currentPage > 1) {
        state.sheet.currentPage--;
        renderPrintSheetPreview();
      }
    });
    dom.lblNextPageBtn.addEventListener("click", () => {
      const total = paginateLabels(getLabelsForPrinting()).length;
      if (state.sheet.currentPage < total) {
        state.sheet.currentPage++;
        renderPrintSheetPreview();
      }
    });
  }

  // ==========================================================================
  // Initialization & Public Hook
  // ==========================================================================

  function init() {
    if (state.initialized) return;
    cacheDom();
    if (!dom.labelsView) return;

    loadTemplates();
    loadPalettes();
    loadQueue();

    state.boxDesign = deepClone(BUILTIN_TEMPLATES[0]);
    state.folderDesign = deepClone(BUILTIN_TEMPLATES[2]);

    populateIconSelect(dom.lblBoxIconSelect);
    populateIconSelect(dom.lblFolderIconSelect);

    bindEvents();
    renderTemplateSelect();
    populateSystemBoxesDropdown();
    populateFolderRecordsList();
    syncInputsFromActiveDesign();
    renderLivePreview();
    renderQueueUI();

    state.initialized = true;
  }

  window.LabelDesignerStorage = {
    exportConfig: function () {
      return {
        customTemplates: state.templates.filter((t) => !t.builtIn),
        customPalettes: Array.isArray(state.customPalettes) ? state.customPalettes : [],
        activeBoxDesign: state.boxDesign || null,
        activeFolderDesign: state.folderDesign || null
      };
    },
    importConfig: function (cfg) {
      if (!cfg || typeof cfg !== "object") return;
      if (Array.isArray(cfg.customTemplates)) {
        const builtIns = BUILT_IN_TEMPLATES.map((t) => deepClone(t));
        state.templates = builtIns.concat(cfg.customTemplates);
        saveCustomTemplates();
      }
      if (Array.isArray(cfg.customPalettes)) {
        state.customPalettes = cfg.customPalettes;
        saveCustomPalettes();
      }
      if (cfg.activeBoxDesign && typeof cfg.activeBoxDesign === "object") {
        state.boxDesign = cfg.activeBoxDesign;
      }
      if (cfg.activeFolderDesign && typeof cfg.activeFolderDesign === "object") {
        state.folderDesign = cfg.activeFolderDesign;
      }
      if (state.initialized) {
        populateTemplatesDropdown();
        populateColorPaletteSelect();
        syncFormFromDesign();
        renderLivePreview();
      }
    }
  };

  window.LabelDesignerShared = {
    COLOR_THEMES: COLOR_THEMES,
    FONT_STACKS: FONT_STACKS,
    ICONS: ICONS,
    getCustomPalettes: function () {
      return Array.isArray(state.customPalettes) ? state.customPalettes : [];
    },
    showToast: showToast
  };

  window.LabelDesigner = {
    init: init,
    onActivate: function () {
      if (!state.initialized) init();
      populateSystemBoxesDropdown();
      populateFolderRecordsList();
      renderLivePreview();
      if (state.activeTab === "print") {
        renderPrintSheetPreview();
      } else if (state.activeTab === "folder-sheet" && window.LabelFolderSheet) {
        window.LabelFolderSheet.onActivate();
      }
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
