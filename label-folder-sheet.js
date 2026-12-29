/**
 * ============================================================================
 * FILE FOLDER ADHESIVE SHEET MODULE (label-folder-sheet.js)
 * Dedicated 30-slot (2x15) Universal UNV80011 / Avery 8366 Label Designer
 * Reuses shared COLOR_THEMES, customPalettes, FONT_STACKS & ICONS from labels.js
 * ============================================================================
 */
(function () {
  "use strict";

  const TEMPLATES_KEY = "label_sheet_unv80011_templates_v1";
  const STATE_KEY = "label_sheet_unv80011_state_v1";

  const BUILTIN_FOLDER_SHEET_TEMPLATES = [
    {
      id: "ffs-tpl-blue-bar",
      name: "Corporate Blue Top Bar (UNV80011)",
      builtin: true,
      style: {
        theme: "corporate-blue",
        bgColor: "#ffffff",
        headerMode: "top-bar",
        headerColor: "#1d4ed8",
        textColor: "#0f172a",
        subColor: "#475569",
        borderStyle: "none",
        borderColor: "#93c5fd",
        borderWidthPt: 0.75,
        fontFamily: "sans",
        titleSizePt: 10.5,
        subSizePt: 7.5,
        align: "left",
        uppercase: true,
        boldTitle: true,
        showIcon: false
      }
    },
    {
      id: "ffs-tpl-left-accent",
      name: "Teal Left Accent + Soft Tint",
      builtin: true,
      style: {
        theme: "teal-accent",
        bgColor: "#f0fdfa",
        headerMode: "left-bar",
        headerColor: "#0f766e",
        textColor: "#134e4a",
        subColor: "#475569",
        borderStyle: "solid",
        borderColor: "#99f6e4",
        borderWidthPt: 0.75,
        fontFamily: "sans",
        titleSizePt: 10,
        subSizePt: 7.5,
        align: "left",
        uppercase: true,
        boldTitle: true,
        showIcon: true
      }
    },
    {
      id: "ffs-tpl-navy-centered",
      name: "Classic Navy Centered",
      builtin: true,
      style: {
        theme: "navy-classic",
        bgColor: "#ffffff",
        headerMode: "top-bar",
        headerColor: "#1e3a8a",
        textColor: "#0f172a",
        subColor: "#475569",
        borderStyle: "none",
        borderColor: "#94a3b8",
        borderWidthPt: 0.75,
        fontFamily: "geometric",
        titleSizePt: 10.5,
        subSizePt: 7.5,
        align: "center",
        uppercase: true,
        boldTitle: true,
        showIcon: false
      }
    },
    {
      id: "ffs-tpl-clean-mono",
      name: "Clean Monochrome (Laser B&W)",
      builtin: true,
      style: {
        theme: "monochrome",
        bgColor: "#ffffff",
        headerMode: "bottom-bar",
        headerColor: "#111827",
        textColor: "#000000",
        subColor: "#374151",
        borderStyle: "none",
        borderColor: "#111827",
        borderWidthPt: 0.75,
        fontFamily: "sans",
        titleSizePt: 10.5,
        subSizePt: 7.5,
        align: "left",
        uppercase: true,
        boldTitle: true,
        showIcon: false
      }
    }
  ];

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getShared() {
    return (
      window.LabelDesignerShared || {
        COLOR_THEMES: {
          "corporate-blue": {
            name: "Corporate Blue & Ice",
            accent: "#1d4ed8",
            title: "#0f295c",
            text: "#0f172a",
            muted: "#475569",
            border: "#93c5fd"
          }
        },
        FONT_STACKS: {
          sans: "Arial, sans-serif",
          geometric: "Calibri, Arial, sans-serif",
          condensed: '"Arial Narrow", Arial, sans-serif',
          mono: "Consolas, monospace",
          serif: "Georgia, serif"
        },
        ICONS: { none: { label: "No Icon", svg: "" } },
        getCustomPalettes: function () {
          return [];
        },
        showToast: function (msg) {
          const t = document.getElementById("appToast");
          if (!t) return;
          t.textContent = msg;
          t.hidden = false;
          t.classList.add("is-visible");
          clearTimeout(t._ffsTimer);
          t._ffsTimer = setTimeout(function () {
            t.classList.remove("is-visible");
            t.hidden = true;
          }, 2800);
        }
      }
    );
  }

  function getDefaultStyle() {
    return deepClone(BUILTIN_FOLDER_SHEET_TEMPLATES[0].style);
  }

  function createEmptyPage(perSheet) {
    const arr = [];
    for (let i = 0; i < perSheet; i++) {
      arr.push({
        status: "empty", // "empty" | "filled" | "used"
        line1: "",
        line2: "",
        badge: "",
        icon: "folder",
        style: getDefaultStyle()
      });
    }
    return arr;
  }

  const state = {
    initialized: false,
    profileId: "unv80011",
    pages: [],
    currentPage: 0,
    selectedSlot: 0,
    calibration: { offsetXMm: 0, offsetYMm: 0 },
    showGuidesOnExport: false,

    // Data generation controls
    sourceMode: "vendors", // "vendors" | "categories" | "manual"
    searchQuery: "",
    categoryFilter: "",
    boxFilter: "",
    selectedKeys: new Set(),
    startPosition: 1, // 1..30
    copiesPerLabel: 1,
    fieldLine1: "vendorName",
    fieldLine2: "vendorIdBox",
    fieldBadge: "fiscalYear",

    // Global default style (used for newly generated labels)
    defaultStyle: getDefaultStyle(),
    templates: []
  };

  const dom = {};

  function cacheDom() {
    const ids = [
      "lblFolderSheetWorkspace",
      "ffsProfileSelect",
      "ffsProfileSpecs",
      "ffsSourceVendorsBtn",
      "ffsSourceCategoriesBtn",
      "ffsSourceManualBtn",
      "ffsDataFilterPanel",
      "ffsManualPanel",
      "ffsSearchInput",
      "ffsCategoryFilter",
      "ffsBoxFilter",
      "ffsSelectAllBtn",
      "ffsClearSelectionBtn",
      "ffsSelectedCount",
      "ffsRecordsList",
      "ffsFieldLine1",
      "ffsFieldLine2",
      "ffsFieldBadge",
      "ffsManualLine1",
      "ffsManualLine2",
      "ffsManualBadge",
      "ffsStartPosInput",
      "ffsCopiesInput",
      "ffsGenerateBtn",
      "ffsFillSheetBtn",
      "ffsClearSheetBtn",
      "ffsPageIndicator",
      "ffsPrevPageBtn",
      "ffsNextPageBtn",
      "ffsAddPageBtn",
      "ffsRemovePageBtn",
      "ffsSheetSummary",
      "ffsSheetCanvas",
      "ffsSelectedSlotBadge",
      "ffsSlotStatusLabel",
      "ffsEditLine1",
      "ffsEditLine2",
      "ffsEditBadge",
      "ffsEditIcon",
      "ffsSlotDuplicateBtn",
      "ffsSlotToggleUsedBtn",
      "ffsSlotClearBtn",
      "ffsTemplateSelect",
      "ffsSaveTemplateBtn",
      "ffsDeleteTemplateBtn",
      "ffsThemeSelect",
      "ffsHeaderMode",
      "ffsHeaderColor",
      "ffsBgColor",
      "ffsTextColor",
      "ffsSubColor",
      "ffsBorderStyle",
      "ffsBorderColor",
      "ffsFontFamily",
      "ffsTitleSize",
      "ffsSubSize",
      "ffsAlignSelect",
      "ffsBadgeSize",
      "ffsBarSize",
      "ffsLeftVAlign",
      "ffsBoldCheck",
      "ffsUpperCheck",
      "ffsShowIconCheck",
      "ffsApplyStyleAllBtn",
      "ffsOffsetXInput",
      "ffsOffsetYInput",
      "ffsShowGuidesCheck",
      "ffsTestPrintBtn",
      "ffsExportPdfBtn",
      "ffsExportDocxBtn"
    ];
    ids.forEach(function (id) {
      dom[id] = document.getElementById(id);
    });
  }

  // --------------------------------------------------------------------------
  // Persistence (Isolated from existing label_designer_templates_v1)
  // --------------------------------------------------------------------------

  function loadTemplates() {
    const builtins = deepClone(BUILTIN_FOLDER_SHEET_TEMPLATES);
    let custom = [];
    try {
      const raw = localStorage.getItem(TEMPLATES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) custom = parsed;
      }
    } catch (_) {
      custom = [];
    }
    state.templates = builtins.concat(custom);
  }

  function saveCustomTemplates() {
    const custom = state.templates.filter(function (t) {
      return !t.builtin;
    });
    try {
      localStorage.setItem(TEMPLATES_KEY, JSON.stringify(custom));
    } catch (_) {
      // ignore
    }
  }

  function loadSheetState() {
    const profile = window.LabelSheetProfiles.getProfile(state.profileId);
    try {
      const raw = localStorage.getItem(STATE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.pages) && parsed.pages.length > 0) {
          state.profileId = parsed.profileId || "unv80011";
          const loadedProfile = window.LabelSheetProfiles.getProfile(state.profileId);
          state.pages = parsed.pages.map(function (pg) {
            const fixed = createEmptyPage(loadedProfile.perSheet);
            if (Array.isArray(pg)) {
              for (let i = 0; i < Math.min(pg.length, fixed.length); i++) {
                if (pg[i]) fixed[i] = Object.assign(fixed[i], pg[i]);
              }
            }
            return fixed;
          });
          if (parsed.defaultStyle) {
            state.defaultStyle = Object.assign(getDefaultStyle(), parsed.defaultStyle);
          }
          state.calibration = window.LabelSheetProfiles.loadCalibration(state.profileId);
          return;
        }
      }
    } catch (_) {
      // fallback to clean sheet
    }
    state.pages = [createEmptyPage(profile.perSheet)];
    state.calibration = window.LabelSheetProfiles.loadCalibration(state.profileId);
  }

  function saveSheetState() {
    try {
      localStorage.setItem(
        STATE_KEY,
        JSON.stringify({
          profileId: state.profileId,
          pages: state.pages,
          defaultStyle: state.defaultStyle
        })
      );
    } catch (_) {
      // ignore quota errors
    }
  }

  // --------------------------------------------------------------------------
  // Application Data Sources (Vendors & Categories / Chart of Accounts)
  // --------------------------------------------------------------------------

  function getSystemVendors() {
    const raw = Array.isArray(window.FISCAL_RECORDS) ? window.FISCAL_RECORDS : [];
    const seen = new Set();
    const items = [];
    raw.forEach(function (r, idx) {
      const vName = String(r.vendorName || "").trim();
      const vId = String(r.vendorId || "").trim();
      const subj = String(r.subject || "A/P Vendors").trim();
      const box = String(r.box || "").trim();
      const fy = String(r.fiscalYear || "").trim();
      const key = `${vId}|${vName}|${subj}|${box}`;
      if (!vName && !vId) return;
      if (seen.has(key)) return;
      seen.add(key);
      items.push({
        key: "v_" + idx + "_" + key,
        vendorName: vName || vId,
        vendorId: vId,
        category: subj,
        box: box,
        fiscalYear: fy
      });
    });
    items.sort(function (a, b) {
      return a.vendorName.localeCompare(b.vendorName);
    });
    return items;
  }

  function getSystemCategories() {
    const map = new Map();
    const raw = Array.isArray(window.FISCAL_RECORDS) ? window.FISCAL_RECORDS : [];
    raw.forEach(function (r) {
      const subj = String(r.subject || "").trim();
      if (!subj) return;
      const prev = map.get(subj) || { count: 0, fy: r.fiscalYear || "", box: r.box || "" };
      prev.count += 1;
      if (!prev.fy && r.fiscalYear) prev.fy = r.fiscalYear;
      if (!prev.box && r.box) prev.box = r.box;
      map.set(subj, prev);
    });

    // Also include Chart of Accounts segments/categories if present in localStorage
    try {
      const coaRaw = localStorage.getItem("maof_chart_of_accounts_v1");
      if (coaRaw) {
        const coa = JSON.parse(coaRaw);
        if (Array.isArray(coa)) {
          coa.forEach(function (acc) {
            const seg = String(acc.segment || "").trim();
            const title = String(acc.title || acc.description || "").trim();
            const code = String(acc.code || "").trim();
            if (code || title) {
              const label = code && title ? `${code} - ${title}` : title || code;
              if (!map.has(label)) {
                map.set(label, { count: 1, fy: seg || "Chart of Accounts", box: code || "" });
              }
            }
          });
        }
      }
    } catch (_) {
      // ignore
    }

    const items = [];
    map.forEach(function (info, name) {
      items.push({
        key: "c_" + name,
        vendorName: name,
        vendorId: info.count + " records",
        category: name,
        box: info.box || "",
        fiscalYear: info.fy || ""
      });
    });
    items.sort(function (a, b) {
      return a.vendorName.localeCompare(b.vendorName);
    });
    return items;
  }

  function getActiveSourceRecords() {
    if (state.sourceMode === "categories") return getSystemCategories();
    return getSystemVendors();
  }

  function populateFilterDropdowns() {
    const vendors = getSystemVendors();
    const cats = new Set();
    const boxes = new Set();
    vendors.forEach(function (v) {
      if (v.category) cats.add(v.category);
      if (v.box) boxes.add(v.box);
    });

    if (dom.ffsCategoryFilter) {
      const prev = dom.ffsCategoryFilter.value;
      dom.ffsCategoryFilter.innerHTML = '<option value="">All Categories</option>';
      Array.from(cats)
        .sort()
        .forEach(function (c) {
          const opt = document.createElement("option");
          opt.value = c;
          opt.textContent = c;
          dom.ffsCategoryFilter.appendChild(opt);
        });
      dom.ffsCategoryFilter.value = prev;
    }

    if (dom.ffsBoxFilter) {
      const prev = dom.ffsBoxFilter.value;
      dom.ffsBoxFilter.innerHTML = '<option value="">All Boxes</option>';
      Array.from(boxes)
        .sort()
        .forEach(function (b) {
          const opt = document.createElement("option");
          opt.value = b;
          opt.textContent = b;
          dom.ffsBoxFilter.appendChild(opt);
        });
      dom.ffsBoxFilter.value = prev;
    }
  }

  function getFilteredRecords() {
    const all = getActiveSourceRecords();
    const q = state.searchQuery.trim().toLowerCase();
    return all.filter(function (rec) {
      if (state.sourceMode === "vendors") {
        if (state.categoryFilter && rec.category !== state.categoryFilter) return false;
        if (state.boxFilter && rec.box !== state.boxFilter) return false;
      }
      if (q) {
        const hay = `${rec.vendorName} ${rec.vendorId} ${rec.category} ${rec.box} ${rec.fiscalYear}`.toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function renderRecordsList() {
    if (!dom.ffsRecordsList) return;
    const filtered = getFilteredRecords();
    dom.ffsRecordsList.innerHTML = "";

    if (!filtered.length) {
      dom.ffsRecordsList.innerHTML = '<div class="ffs-empty-list">No matching records found.</div>';
    } else {
      const frag = document.createDocumentFragment();
      filtered.slice(0, 300).forEach(function (rec) {
        const row = document.createElement("label");
        row.className = "ffs-rec-row";
        const checked = state.selectedKeys.has(rec.key);
        row.innerHTML =
          `<input type="checkbox" class="ffs-rec-cb" ${checked ? "checked" : ""} />` +
          `<span class="ffs-rec-info">` +
            `<strong class="ffs-rec-name">${escapeHtml(rec.vendorName)}</strong>` +
            `<span class="ffs-rec-meta">${escapeHtml(
              [rec.vendorId, rec.category, rec.box, rec.fiscalYear].filter(Boolean).join(" · ")
            )}</span>` +
          `</span>`;
        const cb = row.querySelector(".ffs-rec-cb");
        cb.addEventListener("change", function () {
          if (cb.checked) state.selectedKeys.add(rec.key);
          else state.selectedKeys.delete(rec.key);
          updateSelectedCount();
        });
        frag.appendChild(row);
      });
      dom.ffsRecordsList.appendChild(frag);
    }
    updateSelectedCount();
  }

  function updateSelectedCount() {
    if (dom.ffsSelectedCount) {
      dom.ffsSelectedCount.textContent = `${state.selectedKeys.size} selected`;
    }
  }

  function mapRecordToSlotData(rec) {
    function pick(fieldKey) {
      switch (fieldKey) {
        case "vendorName":
          return rec.vendorName || "";
        case "vendorId":
          return rec.vendorId || "";
        case "category":
          return rec.category || "";
        case "vendorIdName":
          return [rec.vendorId, rec.vendorName].filter(Boolean).join(" - ");
        case "vendorIdBox":
          return [rec.vendorId, rec.box].filter(Boolean).join(" · ");
        case "categoryBox":
          return [rec.category, rec.box].filter(Boolean).join(" · ");
        case "box":
          return rec.box || "";
        case "fiscalYear":
          return rec.fiscalYear || "";
        default:
          return "";
      }
    }
    return {
      line1: pick(state.fieldLine1),
      line2: pick(state.fieldLine2),
      badge: pick(state.fieldBadge)
    };
  }

  // --------------------------------------------------------------------------
  // Slot Placement & Pagination Engine (Respects Start Position & Used Slots)
  // --------------------------------------------------------------------------

  function placeLabelsIntoSheet(itemsToPlace) {
    if (!itemsToPlace.length) {
      getShared().showToast("Select at least one record or enter label text first.");
      return;
    }

    const profile = window.LabelSheetProfiles.getProfile(state.profileId);
    const perSheet = profile.perSheet;
    const copies = Math.max(1, Math.min(30, parseInt(state.copiesPerLabel, 10) || 1));
    const startIdx = Math.max(0, Math.min(perSheet - 1, (parseInt(state.startPosition, 10) || 1) - 1));

    const expanded = [];
    itemsToPlace.forEach(function (item) {
      for (let c = 0; c < copies; c++) {
        expanded.push(item);
      }
    });

    let pageIdx = state.currentPage;
    let slotIdx = startIdx;
    let placedCount = 0;

    expanded.forEach(function (item) {
      // Find next non-"used" slot starting from (pageIdx, slotIdx)
      while (true) {
        if (!state.pages[pageIdx]) {
          state.pages[pageIdx] = createEmptyPage(perSheet);
        }
        if (state.pages[pageIdx][slotIdx].status !== "used") {
          break;
        }
        slotIdx++;
        if (slotIdx >= perSheet) {
          slotIdx = 0;
          pageIdx++;
        }
      }

      state.pages[pageIdx][slotIdx] = {
        status: "filled",
        line1: item.line1 || "",
        line2: item.line2 || "",
        badge: item.badge || "",
        icon: item.icon || "folder",
        style: deepClone(state.defaultStyle)
      };
      placedCount++;

      slotIdx++;
      if (slotIdx >= perSheet) {
        slotIdx = 0;
        pageIdx++;
      }
    });

    // Advance Start Slot automatically to the next available slot for consecutive placements
    while (state.pages[pageIdx] && state.pages[pageIdx][slotIdx] && state.pages[pageIdx][slotIdx].status === "used") {
      slotIdx++;
      if (slotIdx >= perSheet) {
        slotIdx = 0;
        pageIdx++;
      }
    }
    if (!state.pages[pageIdx]) {
      state.pages[pageIdx] = createEmptyPage(perSheet);
    }
    state.currentPage = pageIdx;
    state.startPosition = slotIdx + 1;
    state.selectedSlot = slotIdx;
    if (dom.ffsStartPosInput) {
      dom.ffsStartPosInput.value = state.startPosition;
    }

    saveSheetState();
    renderSheetPreview();
    syncSlotInspector();
    getShared().showToast(`Placed ${placedCount} label${placedCount === 1 ? "" : "s"} starting at slot #${startIdx + 1}. Next slot: #${state.startPosition}.`);
  }

  function generateFromSource() {
    if (state.sourceMode === "manual") {
      const l1 = (dom.ffsManualLine1 && dom.ffsManualLine1.value.trim()) || "";
      const l2 = (dom.ffsManualLine2 && dom.ffsManualLine2.value.trim()) || "";
      const badge = (dom.ffsManualBadge && dom.ffsManualBadge.value.trim()) || "";
      if (!l1 && !l2) {
        getShared().showToast("Enter at least a title or subtitle for the label.");
        return;
      }
      placeLabelsIntoSheet([{ line1: l1, line2: l2, badge: badge, icon: (dom.ffsEditIcon && dom.ffsEditIcon.value) || "folder" }]);
      return;
    }

    const all = getActiveSourceRecords();
    const chosen = all.filter(function (r) {
      return state.selectedKeys.has(r.key);
    });
    const mapped = chosen.map(mapRecordToSlotData);
    placeLabelsIntoSheet(mapped);
  }

  function fillEntirePageWithSelected() {
    const profile = window.LabelSheetProfiles.getProfile(state.profileId);
    const page = state.pages[state.currentPage];
    const current = page[state.selectedSlot];
    if (!current || current.status !== "filled") {
      getShared().showToast("Select a filled label first (or generate one) to fill the sheet.");
      return;
    }
    const startIdx = Math.max(0, Math.min(profile.perSheet - 1, (parseInt(state.startPosition, 10) || 1) - 1));
    let count = 0;
    for (let i = startIdx; i < profile.perSheet; i++) {
      if (page[i].status === "used") continue;
      page[i] = deepClone(current);
      page[i].status = "filled";
      count++;
    }
    saveSheetState();
    renderSheetPreview();
    getShared().showToast(`Duplicated label across ${count} available slots on Page ${state.currentPage + 1}.`);
  }

  // --------------------------------------------------------------------------
  // Sheet Preview Rendering (Exact Proportional 2x15 / 3x10 US Letter)
  // --------------------------------------------------------------------------

  function getActiveSlot() {
    const page = state.pages[state.currentPage];
    if (!page) return null;
    return page[state.selectedSlot] || null;
  }

  function renderSheetPreview() {
    if (!dom.ffsSheetCanvas) return;
    const profile = window.LabelSheetProfiles.getProfile(state.profileId);
    const shared = getShared();
    const page = state.pages[state.currentPage] || createEmptyPage(profile.perSheet);

    if (dom.ffsProfileSpecs) {
      dom.ffsProfileSpecs.textContent =
        `${profile.paperName} (${profile.paperWidthIn}"×${profile.paperHeightIn}") · ${profile.cols} cols × ${profile.rows} rows (${profile.perSheet}/sheet) · Label ${profile.labelWidthIn.toFixed(4)}" × ${profile.labelHeightIn.toFixed(3)}"`;
    }

    const filledCount = page.filter((s) => s.status === "filled").length;
    const usedCount = page.filter((s) => s.status === "used").length;
    if (dom.ffsSheetSummary) {
      dom.ffsSheetSummary.textContent = `${filledCount} filled · ${usedCount} skipped · ${profile.perSheet - filledCount - usedCount} empty`;
    }
    if (dom.ffsPageIndicator) {
      dom.ffsPageIndicator.textContent = `Page ${state.currentPage + 1} of ${state.pages.length}`;
    }
    if (dom.ffsPrevPageBtn) dom.ffsPrevPageBtn.disabled = state.currentPage <= 0;
    if (dom.ffsNextPageBtn) dom.ffsNextPageBtn.disabled = state.currentPage >= state.pages.length - 1;
    if (dom.ffsRemovePageBtn) dom.ffsRemovePageBtn.disabled = state.pages.length <= 1;

    // Render proportional US Letter sheet at 74 px/inch (629 × 814 px)
    const PX = 74;
    const sheetW = Math.round(profile.paperWidthIn * PX);
    const sheetH = Math.round(profile.paperHeightIn * PX);

    dom.ffsSheetCanvas.innerHTML = "";
    const sheetEl = document.createElement("div");
    sheetEl.className = "ffs-paper-sheet";
    sheetEl.style.width = sheetW + "px";
    sheetEl.style.height = sheetH + "px";

    for (let i = 0; i < profile.perSheet; i++) {
      const slot = page[i];
      const rect = window.LabelSheetProfiles.getSlotRectIn(profile, i, { offsetXMm: 0, offsetYMm: 0 });
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "ffs-slot";
      if (i === state.selectedSlot) cell.classList.add("is-selected");
      if (slot.status === "filled") cell.classList.add("is-filled");
      else if (slot.status === "used") cell.classList.add("is-used");
      else cell.classList.add("is-empty");

      cell.style.left = (rect.x * PX).toFixed(2) + "px";
      cell.style.top = (rect.y * PX).toFixed(2) + "px";
      cell.style.width = (rect.w * PX).toFixed(2) + "px";
      cell.style.height = (rect.h * PX).toFixed(2) + "px";
      cell.title = `Slot #${i + 1} (Row ${rect.row + 1}, Col ${rect.col + 1}) — Click to edit`;

      const numBadge = `<span class="ffs-slot-num">${i + 1}</span>`;

      if (slot.status === "used") {
        cell.innerHTML = `${numBadge}<span class="ffs-slot-used-tag">USED / SKIP</span>`;
      } else if (slot.status === "empty") {
        cell.innerHTML = `${numBadge}<span class="ffs-slot-empty-hint">+</span>`;
      } else {
        const st = slot.style || state.defaultStyle;
        const fontStack = (shared.FONT_STACKS && shared.FONT_STACKS[st.fontFamily]) || "Arial, sans-serif";
        cell.style.backgroundColor = st.bgColor || "#ffffff";
        cell.style.fontFamily = fontStack;

        if (st.borderStyle && st.borderStyle !== "none") {
          cell.style.border = `${Math.max(1, Number(st.borderWidthPt) || 1)}px ${st.borderStyle} ${st.borderColor || "#94a3b8"}`;
        }

        const barSizePt = Math.min(12, Math.max(1, Number(st.barSizePt) || 3.5));
        const barPx = Math.max(1.5, Number((barSizePt * (PX / 72)).toFixed(1)));
        let barHtml = "";
        let bodyInsetStyle = "";
        if (st.headerMode === "top-bar") {
          barHtml = `<span class="ffs-bar ffs-bar--top" style="background:${escapeHtml(st.headerColor || "#1d4ed8")};height:${barPx}px"></span>`;
          bodyInsetStyle = `top:${(barPx + 3).toFixed(1)}px;`;
        } else if (st.headerMode === "left-bar") {
          const leftW = Math.max(3, barPx);
          barHtml = `<span class="ffs-bar ffs-bar--left" style="background:${escapeHtml(st.headerColor || "#1d4ed8")};width:${leftW}px"></span>`;
          bodyInsetStyle = `left:${(leftW + 4).toFixed(1)}px;`;
        } else if (st.headerMode === "bottom-bar") {
          barHtml = `<span class="ffs-bar ffs-bar--bottom" style="background:${escapeHtml(st.headerColor || "#1d4ed8")};height:${barPx}px"></span>`;
          bodyInsetStyle = `bottom:${(barPx + 3).toFixed(1)}px;`;
        }

        const upper = st.uppercase !== false;
        const l1 = upper ? String(slot.line1 || "").toUpperCase() : String(slot.line1 || "");
        const l2 = upper ? String(slot.line2 || "").toUpperCase() : String(slot.line2 || "");
        const badge = upper ? String(slot.badge || "").toUpperCase() : String(slot.badge || "");

        const iconObj = st.showIcon && slot.icon && shared.ICONS && shared.ICONS[slot.icon];
        const iconHtml =
          iconObj && iconObj.svg
            ? `<span class="ffs-slot-icon" style="color:${escapeHtml(st.headerColor || "#1d4ed8")}">${iconObj.svg}</span>`
            : "";

        const badgePx = ((Math.min(13, Math.max(6, Number(st.badgeSizePt) || 9))) * (PX / 72)).toFixed(1);
        const badgeHtml = badge
          ? `<span class="ffs-slot-badge" style="background:${escapeHtml(st.headerColor || "#1d4ed8")};font-size:${badgePx}px">${escapeHtml(badge)}</span>`
          : "";

        const titlePx = ((Number(st.titleSizePt) || 10.5) * (PX / 72)).toFixed(1);
        const subPx = ((Number(st.subSizePt) || 7.5) * (PX / 72)).toFixed(1);
        const leftVAlign = st.leftVAlign || "middle";
        const leftJustify = leftVAlign === "top" ? "flex-start" : leftVAlign === "bottom" ? "flex-end" : "center";

        const hasLeftCol = Boolean(badgeHtml || l2);
        const leftColHtml = hasLeftCol
          ? `<div class="ffs-slot-left" style="justify-content:${leftJustify}">` +
              badgeHtml +
              (l2
                ? `<div class="ffs-slot-l2" style="color:${escapeHtml(st.subColor || "#475569")};font-size:${subPx}px">${escapeHtml(l2)}</div>`
                : "") +
            `</div>`
          : "";

        const l1Align = hasLeftCol ? "right" : (st.align || "right");
        cell.innerHTML =
          numBadge +
          barHtml +
          `<div class="ffs-slot-body" style="${bodyInsetStyle}">` +
            iconHtml +
            leftColHtml +
            `<div class="ffs-slot-right" style="text-align:${escapeHtml(l1Align)};justify-content:${l1Align === "center" ? "center" : l1Align === "left" ? "flex-start" : "flex-end"}">` +
              `<div class="ffs-slot-l1" style="color:${escapeHtml(st.textColor || "#0f172a")};font-size:${titlePx}px;font-weight:${st.boldTitle !== false ? 700 : 400}">${escapeHtml(l1)}</div>` +
            `</div>` +
          `</div>`;
      }

      cell.addEventListener("click", function () {
        state.selectedSlot = i;
        if (slot.status === "empty") {
          state.startPosition = i + 1;
          if (dom.ffsStartPosInput) {
            dom.ffsStartPosInput.value = state.startPosition;
          }
        }
        renderSheetPreview();
        syncSlotInspector();
      });

      sheetEl.appendChild(cell);
    }

    dom.ffsSheetCanvas.appendChild(sheetEl);
  }

  // --------------------------------------------------------------------------
  // Right-Hand Slot & Style Inspector
  // --------------------------------------------------------------------------

  function populateDropdownOptions() {
    const shared = getShared();

    if (dom.ffsProfileSelect) {
      dom.ffsProfileSelect.innerHTML = "";
      window.LabelSheetProfiles.listProfiles().forEach(function (p) {
        const opt = document.createElement("option");
        opt.value = p.id;
        opt.textContent = p.name;
        dom.ffsProfileSelect.appendChild(opt);
      });
      dom.ffsProfileSelect.value = state.profileId;
    }

    if (dom.ffsThemeSelect) {
      dom.ffsThemeSelect.innerHTML = '<option value="custom">Custom Colors</option>';
      Object.keys(shared.COLOR_THEMES || {}).forEach(function (k) {
        const opt = document.createElement("option");
        opt.value = k;
        opt.textContent = shared.COLOR_THEMES[k].name || k;
        dom.ffsThemeSelect.appendChild(opt);
      });
      const customPalettes = typeof shared.getCustomPalettes === "function" ? shared.getCustomPalettes() : [];
      if (customPalettes.length) {
        const grp = document.createElement("optgroup");
        grp.label = "Saved Custom Palettes";
        customPalettes.forEach(function (p) {
          const opt = document.createElement("option");
          opt.value = p.id;
          opt.textContent = p.name || p.id;
          grp.appendChild(opt);
        });
        dom.ffsThemeSelect.appendChild(grp);
      }
    }

    if (dom.ffsEditIcon) {
      dom.ffsEditIcon.innerHTML = "";
      Object.keys(shared.ICONS || {}).forEach(function (k) {
        const opt = document.createElement("option");
        opt.value = k;
        opt.textContent = (shared.ICONS[k] && shared.ICONS[k].label) || k;
        dom.ffsEditIcon.appendChild(opt);
      });
    }

    renderTemplateSelect();
  }

  function renderTemplateSelect() {
    if (!dom.ffsTemplateSelect) return;
    const prev = dom.ffsTemplateSelect.value;
    dom.ffsTemplateSelect.innerHTML = "";
    state.templates.forEach(function (t) {
      const opt = document.createElement("option");
      opt.value = t.id;
      opt.textContent = t.builtin ? t.name : `${t.name} (Saved)`;
      dom.ffsTemplateSelect.appendChild(opt);
    });
    if (prev && state.templates.some((t) => t.id === prev)) {
      dom.ffsTemplateSelect.value = prev;
    }
    updateDeleteTemplateVisibility();
  }

  function updateDeleteTemplateVisibility() {
    if (!dom.ffsDeleteTemplateBtn || !dom.ffsTemplateSelect) return;
    const tpl = state.templates.find((t) => t.id === dom.ffsTemplateSelect.value);
    dom.ffsDeleteTemplateBtn.hidden = !tpl || Boolean(tpl.builtin);
  }

  function syncSlotInspector() {
    const slot = getActiveSlot();
    if (!slot) return;
    const st = slot.style || state.defaultStyle;

    if (dom.ffsSelectedSlotBadge) dom.ffsSelectedSlotBadge.textContent = `Slot #${state.selectedSlot + 1}`;
    if (dom.ffsSlotStatusLabel) {
      const statusText = slot.status === "filled" ? "Filled" : slot.status === "used" ? "Used (Skipped)" : "Empty";
      dom.ffsSlotStatusLabel.textContent = statusText;
    }
    if (dom.ffsSlotToggleUsedBtn) {
      dom.ffsSlotToggleUsedBtn.textContent = slot.status === "used" ? "Mark Available" : "Mark Used (Skip)";
    }

    if (dom.ffsEditLine1) dom.ffsEditLine1.value = slot.line1 || "";
    if (dom.ffsEditLine2) dom.ffsEditLine2.value = slot.line2 || "";
    if (dom.ffsEditBadge) dom.ffsEditBadge.value = slot.badge || "";
    if (dom.ffsEditIcon) dom.ffsEditIcon.value = slot.icon || "folder";

    if (dom.ffsThemeSelect) dom.ffsThemeSelect.value = st.theme || "custom";
    if (dom.ffsHeaderMode) dom.ffsHeaderMode.value = st.headerMode || "top-bar";
    if (dom.ffsHeaderColor) dom.ffsHeaderColor.value = st.headerColor || "#1d4ed8";
    if (dom.ffsBgColor) dom.ffsBgColor.value = st.bgColor || "#ffffff";
    if (dom.ffsTextColor) dom.ffsTextColor.value = st.textColor || "#0f172a";
    if (dom.ffsSubColor) dom.ffsSubColor.value = st.subColor || "#475569";
    if (dom.ffsBorderStyle) dom.ffsBorderStyle.value = st.borderStyle || "none";
    if (dom.ffsBorderColor) dom.ffsBorderColor.value = st.borderColor || "#94a3b8";
    if (dom.ffsFontFamily) dom.ffsFontFamily.value = st.fontFamily || "sans";
    if (dom.ffsTitleSize) dom.ffsTitleSize.value = st.titleSizePt || 10.5;
    if (dom.ffsSubSize) dom.ffsSubSize.value = st.subSizePt || 7.5;
    if (dom.ffsAlignSelect) dom.ffsAlignSelect.value = st.align || "left";
    if (dom.ffsBadgeSize) dom.ffsBadgeSize.value = st.badgeSizePt || 9;
    if (dom.ffsBarSize) dom.ffsBarSize.value = st.barSizePt || 3.5;
    if (dom.ffsLeftVAlign) dom.ffsLeftVAlign.value = st.leftVAlign || "middle";
    if (dom.ffsBoldCheck) dom.ffsBoldCheck.checked = st.boldTitle !== false;
    if (dom.ffsUpperCheck) dom.ffsUpperCheck.checked = st.uppercase !== false;
    if (dom.ffsShowIconCheck) dom.ffsShowIconCheck.checked = Boolean(st.showIcon);

    if (dom.ffsOffsetXInput) dom.ffsOffsetXInput.value = state.calibration.offsetXMm;
    if (dom.ffsOffsetYInput) dom.ffsOffsetYInput.value = state.calibration.offsetYMm;
    if (dom.ffsShowGuidesCheck) dom.ffsShowGuidesCheck.checked = state.showGuidesOnExport;
  }

  function updateActiveSlotFromInputs(ensureFilled) {
    const slot = getActiveSlot();
    if (!slot) return;
    slot.line1 = dom.ffsEditLine1 ? dom.ffsEditLine1.value : slot.line1;
    slot.line2 = dom.ffsEditLine2 ? dom.ffsEditLine2.value : slot.line2;
    slot.badge = dom.ffsEditBadge ? dom.ffsEditBadge.value : slot.badge;
    slot.icon = dom.ffsEditIcon ? dom.ffsEditIcon.value : slot.icon;

    if (ensureFilled && (slot.line1.trim() || slot.line2.trim() || slot.badge.trim())) {
      slot.status = "filled";
    }

    slot.style = {
      theme: (dom.ffsThemeSelect && dom.ffsThemeSelect.value) || "custom",
      headerMode: (dom.ffsHeaderMode && dom.ffsHeaderMode.value) || "top-bar",
      headerColor: (dom.ffsHeaderColor && dom.ffsHeaderColor.value) || "#1d4ed8",
      bgColor: (dom.ffsBgColor && dom.ffsBgColor.value) || "#ffffff",
      textColor: (dom.ffsTextColor && dom.ffsTextColor.value) || "#0f172a",
      subColor: (dom.ffsSubColor && dom.ffsSubColor.value) || "#475569",
      borderStyle: (dom.ffsBorderStyle && dom.ffsBorderStyle.value) || "none",
      borderColor: (dom.ffsBorderColor && dom.ffsBorderColor.value) || "#94a3b8",
      borderWidthPt: 0.75,
      fontFamily: (dom.ffsFontFamily && dom.ffsFontFamily.value) || "sans",
      titleSizePt: parseFloat(dom.ffsTitleSize && dom.ffsTitleSize.value) || 10.5,
      subSizePt: parseFloat(dom.ffsSubSize && dom.ffsSubSize.value) || 7.5,
      badgeSizePt: parseFloat(dom.ffsBadgeSize && dom.ffsBadgeSize.value) || 9,
      barSizePt: parseFloat(dom.ffsBarSize && dom.ffsBarSize.value) || 3.5,
      leftVAlign: (dom.ffsLeftVAlign && dom.ffsLeftVAlign.value) || "middle",
      align: (dom.ffsAlignSelect && dom.ffsAlignSelect.value) || "left",
      boldTitle: dom.ffsBoldCheck ? dom.ffsBoldCheck.checked : true,
      uppercase: dom.ffsUpperCheck ? dom.ffsUpperCheck.checked : true,
      showIcon: dom.ffsShowIconCheck ? dom.ffsShowIconCheck.checked : false
    };

    state.defaultStyle = deepClone(slot.style);
    saveSheetState();
    renderSheetPreview();
  }

  function applyThemeToInspector(themeKey) {
    if (!themeKey || themeKey === "custom") return;
    const shared = getShared();
    let theme = shared.COLOR_THEMES && shared.COLOR_THEMES[themeKey];
    if (!theme && typeof shared.getCustomPalettes === "function") {
      theme = shared.getCustomPalettes().find((p) => p.id === themeKey);
    }
    if (!theme) return;

    if (dom.ffsHeaderColor && theme.accent) dom.ffsHeaderColor.value = theme.accent;
    if (dom.ffsTextColor && (theme.title || theme.text)) dom.ffsTextColor.value = theme.title || theme.text;
    if (dom.ffsSubColor && theme.muted) dom.ffsSubColor.value = theme.muted;
    if (dom.ffsBorderColor && theme.border) dom.ffsBorderColor.value = theme.border;
    updateActiveSlotFromInputs(false);
  }

  function applyStyleToAllFilled() {
    const styleCopy = deepClone(state.defaultStyle);
    let count = 0;
    state.pages.forEach(function (page) {
      page.forEach(function (slot) {
        if (slot.status === "filled") {
          slot.style = deepClone(styleCopy);
          count++;
        }
      });
    });
    saveSheetState();
    renderSheetPreview();
    getShared().showToast(`Applied current style to ${count} filled label${count === 1 ? "" : "s"}.`);
  }

  // --------------------------------------------------------------------------
  // Source Mode Switching & Events
  // --------------------------------------------------------------------------

  function setSourceMode(mode) {
    state.sourceMode = mode;
    if (dom.ffsSourceVendorsBtn) dom.ffsSourceVendorsBtn.classList.toggle("is-active", mode === "vendors");
    if (dom.ffsSourceCategoriesBtn) dom.ffsSourceCategoriesBtn.classList.toggle("is-active", mode === "categories");
    if (dom.ffsSourceManualBtn) dom.ffsSourceManualBtn.classList.toggle("is-active", mode === "manual");

    const isManual = mode === "manual";
    if (dom.ffsDataFilterPanel) dom.ffsDataFilterPanel.hidden = isManual;
    if (dom.ffsManualPanel) dom.ffsManualPanel.hidden = !isManual;

    if (dom.ffsCategoryFilter) dom.ffsCategoryFilter.hidden = mode !== "vendors";
    if (dom.ffsBoxFilter) dom.ffsBoxFilter.hidden = mode !== "vendors";

    if (!isManual) {
      state.selectedKeys.clear();
      renderRecordsList();
    }
  }

  function bindEvents() {
    if (dom.ffsProfileSelect) {
      dom.ffsProfileSelect.addEventListener("change", function () {
        state.profileId = dom.ffsProfileSelect.value;
        const p = window.LabelSheetProfiles.getProfile(state.profileId);
        state.calibration = window.LabelSheetProfiles.loadCalibration(state.profileId);
        state.pages = state.pages.map(function (pg) {
          const next = createEmptyPage(p.perSheet);
          for (let i = 0; i < Math.min(pg.length, next.length); i++) next[i] = pg[i];
          return next;
        });
        if (state.selectedSlot >= p.perSheet) state.selectedSlot = 0;
        saveSheetState();
        renderSheetPreview();
        syncSlotInspector();
      });
    }

    if (dom.ffsSourceVendorsBtn) dom.ffsSourceVendorsBtn.addEventListener("click", () => setSourceMode("vendors"));
    if (dom.ffsSourceCategoriesBtn) dom.ffsSourceCategoriesBtn.addEventListener("click", () => setSourceMode("categories"));
    if (dom.ffsSourceManualBtn) dom.ffsSourceManualBtn.addEventListener("click", () => setSourceMode("manual"));

    if (dom.ffsSearchInput) {
      dom.ffsSearchInput.addEventListener("input", function () {
        state.searchQuery = dom.ffsSearchInput.value;
        renderRecordsList();
      });
    }
    if (dom.ffsCategoryFilter) {
      dom.ffsCategoryFilter.addEventListener("change", function () {
        state.categoryFilter = dom.ffsCategoryFilter.value;
        renderRecordsList();
      });
    }
    if (dom.ffsBoxFilter) {
      dom.ffsBoxFilter.addEventListener("change", function () {
        state.boxFilter = dom.ffsBoxFilter.value;
        renderRecordsList();
      });
    }
    if (dom.ffsSelectAllBtn) {
      dom.ffsSelectAllBtn.addEventListener("click", function () {
        getFilteredRecords().forEach((r) => state.selectedKeys.add(r.key));
        renderRecordsList();
      });
    }
    if (dom.ffsClearSelectionBtn) {
      dom.ffsClearSelectionBtn.addEventListener("click", function () {
        state.selectedKeys.clear();
        renderRecordsList();
      });
    }

    if (dom.ffsFieldLine1) dom.ffsFieldLine1.addEventListener("change", () => (state.fieldLine1 = dom.ffsFieldLine1.value));
    if (dom.ffsFieldLine2) dom.ffsFieldLine2.addEventListener("change", () => (state.fieldLine2 = dom.ffsFieldLine2.value));
    if (dom.ffsFieldBadge) dom.ffsFieldBadge.addEventListener("change", () => (state.fieldBadge = dom.ffsFieldBadge.value));

    if (dom.ffsStartPosInput) {
      const syncStartPos = () => {
        state.startPosition = Math.max(1, Math.min(30, parseInt(dom.ffsStartPosInput.value, 10) || 1));
      };
      dom.ffsStartPosInput.addEventListener("input", syncStartPos);
      dom.ffsStartPosInput.addEventListener("change", syncStartPos);
    }
    if (dom.ffsCopiesInput) {
      dom.ffsCopiesInput.addEventListener("input", () => {
        state.copiesPerLabel = Math.max(1, Math.min(30, parseInt(dom.ffsCopiesInput.value, 10) || 1));
      });
    }

    if (dom.ffsGenerateBtn) dom.ffsGenerateBtn.addEventListener("click", generateFromSource);
    if (dom.ffsFillSheetBtn) dom.ffsFillSheetBtn.addEventListener("click", fillEntirePageWithSelected);
    if (dom.ffsClearSheetBtn) {
      dom.ffsClearSheetBtn.addEventListener("click", function () {
        const p = window.LabelSheetProfiles.getProfile(state.profileId);
        state.pages[state.currentPage] = createEmptyPage(p.perSheet);
        state.startPosition = 1;
        state.selectedSlot = 0;
        if (dom.ffsStartPosInput) {
          dom.ffsStartPosInput.value = 1;
        }
        saveSheetState();
        renderSheetPreview();
        syncSlotInspector();
        getShared().showToast(`Cleared Page ${state.currentPage + 1}. Start Slot reset to #1.`);
      });
    }

    // Pagination
    if (dom.ffsPrevPageBtn) {
      dom.ffsPrevPageBtn.addEventListener("click", function () {
        if (state.currentPage > 0) {
          state.currentPage--;
          renderSheetPreview();
          syncSlotInspector();
        }
      });
    }
    if (dom.ffsNextPageBtn) {
      dom.ffsNextPageBtn.addEventListener("click", function () {
        if (state.currentPage < state.pages.length - 1) {
          state.currentPage++;
          renderSheetPreview();
          syncSlotInspector();
        }
      });
    }
    if (dom.ffsAddPageBtn) {
      dom.ffsAddPageBtn.addEventListener("click", function () {
        const p = window.LabelSheetProfiles.getProfile(state.profileId);
        state.pages.push(createEmptyPage(p.perSheet));
        state.currentPage = state.pages.length - 1;
        saveSheetState();
        renderSheetPreview();
        syncSlotInspector();
      });
    }
    if (dom.ffsRemovePageBtn) {
      dom.ffsRemovePageBtn.addEventListener("click", function () {
        if (state.pages.length <= 1) return;
        state.pages.splice(state.currentPage, 1);
        state.currentPage = Math.max(0, state.currentPage - 1);
        saveSheetState();
        renderSheetPreview();
        syncSlotInspector();
      });
    }

    // Individual Slot Actions
    if (dom.ffsSlotDuplicateBtn) {
      dom.ffsSlotDuplicateBtn.addEventListener("click", function () {
        const page = state.pages[state.currentPage];
        const src = getActiveSlot();
        if (!src || src.status !== "filled") {
          getShared().showToast("Select a filled label to duplicate.");
          return;
        }
        const nextIdx = page.findIndex((s, idx) => idx > state.selectedSlot && s.status === "empty");
        const fallbackIdx = nextIdx !== -1 ? nextIdx : page.findIndex((s) => s.status === "empty");
        if (fallbackIdx === -1) {
          getShared().showToast("No empty slots left on this page. Add a new page.");
          return;
        }
        page[fallbackIdx] = deepClone(src);
        state.selectedSlot = fallbackIdx;
        saveSheetState();
        renderSheetPreview();
        syncSlotInspector();
      });
    }
    if (dom.ffsSlotToggleUsedBtn) {
      dom.ffsSlotToggleUsedBtn.addEventListener("click", function () {
        const slot = getActiveSlot();
        if (!slot) return;
        slot.status = slot.status === "used" ? "empty" : "used";
        saveSheetState();
        renderSheetPreview();
        syncSlotInspector();
      });
    }
    if (dom.ffsSlotClearBtn) {
      dom.ffsSlotClearBtn.addEventListener("click", function () {
        const page = state.pages[state.currentPage];
        page[state.selectedSlot] = {
          status: "empty",
          line1: "",
          line2: "",
          badge: "",
          icon: "folder",
          style: deepClone(state.defaultStyle)
        };
        saveSheetState();
        renderSheetPreview();
        syncSlotInspector();
      });
    }

    // Slot Content & Style Inputs
    [dom.ffsEditLine1, dom.ffsEditLine2, dom.ffsEditBadge, dom.ffsEditIcon].forEach(function (el) {
      if (!el) return;
      el.addEventListener("input", () => updateActiveSlotFromInputs(true));
      el.addEventListener("change", () => updateActiveSlotFromInputs(true));
    });

    if (dom.ffsThemeSelect) {
      dom.ffsThemeSelect.addEventListener("change", function () {
        applyThemeToInspector(dom.ffsThemeSelect.value);
      });
    }

    [
      dom.ffsHeaderMode,
      dom.ffsHeaderColor,
      dom.ffsBgColor,
      dom.ffsTextColor,
      dom.ffsSubColor,
      dom.ffsBorderStyle,
      dom.ffsBorderColor,
      dom.ffsFontFamily,
      dom.ffsTitleSize,
      dom.ffsSubSize,
      dom.ffsBadgeSize,
      dom.ffsBarSize,
      dom.ffsLeftVAlign,
      dom.ffsAlignSelect,
      dom.ffsBoldCheck,
      dom.ffsUpperCheck,
      dom.ffsShowIconCheck
    ].forEach(function (el) {
      if (!el) return;
      el.addEventListener("input", () => updateActiveSlotFromInputs(false));
      el.addEventListener("change", () => updateActiveSlotFromInputs(false));
    });

    if (dom.ffsApplyStyleAllBtn) dom.ffsApplyStyleAllBtn.addEventListener("click", applyStyleToAllFilled);

    // Templates
    if (dom.ffsTemplateSelect) {
      dom.ffsTemplateSelect.addEventListener("change", function () {
        const tpl = state.templates.find((t) => t.id === dom.ffsTemplateSelect.value);
        updateDeleteTemplateVisibility();
        if (!tpl) return;
        const slot = getActiveSlot();
        if (slot) slot.style = deepClone(tpl.style);
        state.defaultStyle = deepClone(tpl.style);
        saveSheetState();
        syncSlotInspector();
        renderSheetPreview();
      });
    }

    if (dom.ffsSaveTemplateBtn) {
      dom.ffsSaveTemplateBtn.addEventListener("click", function () {
        const name = window.prompt("Template name for File Folder Sheet:", "My UNV80011 Style");
        if (!name || !name.trim()) return;
        const tpl = {
          id: "ffs-custom-" + Date.now(),
          name: name.trim(),
          builtin: false,
          style: deepClone(state.defaultStyle)
        };
        state.templates.push(tpl);
        saveCustomTemplates();
        renderTemplateSelect();
        dom.ffsTemplateSelect.value = tpl.id;
        updateDeleteTemplateVisibility();
        getShared().showToast(`Saved template "${tpl.name}".`);
      });
    }

    if (dom.ffsDeleteTemplateBtn) {
      dom.ffsDeleteTemplateBtn.addEventListener("click", function () {
        const id = dom.ffsTemplateSelect && dom.ffsTemplateSelect.value;
        const idx = state.templates.findIndex((t) => t.id === id && !t.builtin);
        if (idx === -1) return;
        const removed = state.templates.splice(idx, 1)[0];
        saveCustomTemplates();
        renderTemplateSelect();
        getShared().showToast(`Deleted template "${removed.name}".`);
      });
    }

    // Calibration & Exports
    function updateCalibration() {
      state.calibration = window.LabelSheetProfiles.saveCalibration(state.profileId, {
        offsetXMm: parseFloat(dom.ffsOffsetXInput && dom.ffsOffsetXInput.value) || 0,
        offsetYMm: parseFloat(dom.ffsOffsetYInput && dom.ffsOffsetYInput.value) || 0
      });
    }
    if (dom.ffsOffsetXInput) dom.ffsOffsetXInput.addEventListener("change", updateCalibration);
    if (dom.ffsOffsetYInput) dom.ffsOffsetYInput.addEventListener("change", updateCalibration);
    if (dom.ffsShowGuidesCheck) {
      dom.ffsShowGuidesCheck.addEventListener("change", function () {
        state.showGuidesOnExport = dom.ffsShowGuidesCheck.checked;
      });
    }

    if (dom.ffsTestPrintBtn) {
      dom.ffsTestPrintBtn.addEventListener("click", function () {
        try {
          const fname = window.LabelExportPdf.exportTestSheetPdf({
            profile: state.profileId,
            calibration: state.calibration
          });
          getShared().showToast(`Downloaded Test Sheet (${fname}). Print at 100% Actual Size.`);
        } catch (err) {
          getShared().showToast("Error generating Test PDF: " + err.message);
        }
      });
    }

    if (dom.ffsExportPdfBtn) {
      dom.ffsExportPdfBtn.addEventListener("click", function () {
        try {
          const fname = window.LabelExportPdf.exportSheetPdf({
            profile: state.profileId,
            pages: state.pages,
            calibration: state.calibration,
            showGuides: state.showGuidesOnExport
          });
          getShared().showToast(`Downloaded exact-size Vector PDF (${fname}).`);
        } catch (err) {
          getShared().showToast("Error generating PDF: " + err.message);
        }
      });
    }

    if (dom.ffsExportDocxBtn) {
      dom.ffsExportDocxBtn.addEventListener("click", function () {
        try {
          const fname = window.LabelExportDocx.exportSheetDocx({
            profile: state.profileId,
            pages: state.pages,
            calibration: state.calibration,
            showGuides: state.showGuidesOnExport
          });
          getShared().showToast(`Downloaded editable Word document (${fname}).`);
        } catch (err) {
          getShared().showToast("Error generating Word DOCX: " + err.message);
        }
      });
    }
  }

  function init() {
    if (state.initialized) return;
    cacheDom();
    if (!dom.lblFolderSheetWorkspace) return;
    loadTemplates();
    loadSheetState();
    populateDropdownOptions();
    populateFilterDropdowns();
    setSourceMode("vendors");
    renderSheetPreview();
    syncSlotInspector();
    bindEvents();
    state.initialized = true;
  }

  function onActivate() {
    if (!state.initialized) init();
    populateDropdownOptions();
    populateFilterDropdowns();
    renderRecordsList();
    renderSheetPreview();
    syncSlotInspector();
  }

  window.LabelFolderSheet = {
    init: init,
    onActivate: onActivate,
    getState: function () {
      return state;
    }
  };
})();
