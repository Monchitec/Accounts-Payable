/**
 * ============================================================================
 * LABEL SHEET PROFILES & PRINTER CALIBRATION (label-profiles.js)
 * Single source of truth for exact physical label-sheet geometry.
 * ============================================================================
 */
(function () {
  "use strict";

  const CALIBRATION_STORAGE_KEY = "label_sheet_calibration_v1";
  const MM_PER_IN = 25.4;
  const PT_PER_IN = 72;
  const TWIPS_PER_IN = 1440;

  const PROFILES = {
    unv80011: {
      id: "unv80011",
      name: "Universal UNV80011 / Avery 8366 (File Folder — 30/Sheet)",
      shortName: "UNV80011 / Avery 8366",
      brand: "Universal / Avery",
      model: "UNV80011 (Avery 8366 / 5366)",
      paperName: "US Letter",
      paperWidthIn: 8.5,
      paperHeightIn: 11.0,
      cols: 2,
      rows: 15,
      perSheet: 30,
      // Exact fractional dimensions: 3-7/16" × 2/3"
      labelWidthIn: 3 + 7 / 16, // 3.4375 in
      labelHeightIn: 2 / 3, // 0.6666667 in
      marginTopIn: 0.5,
      marginBottomIn: 0.5,
      marginLeftIn: 17 / 32, // 0.53125 in
      marginRightIn: 17 / 32, // 0.53125 in
      gapXIn: 9 / 16, // 0.5625 in
      gapYIn: 0,
      pitchXIn: 4.0, // 3.4375 + 0.5625 = 4.0000 in
      pitchYIn: 2 / 3,
      cornerRadiusIn: 0.04,
      safePaddingXIn: 0.08,
      safePaddingYIn: 0.045,
      defaultTopBarHeightIn: 0.125
    },
    avery5160: {
      id: "avery5160",
      name: "Avery 5160 / 8160 (Address Labels — 30/Sheet)",
      shortName: "Avery 5160 / 8160",
      brand: "Avery",
      model: "5160 / 8160",
      paperName: "US Letter",
      paperWidthIn: 8.5,
      paperHeightIn: 11.0,
      cols: 3,
      rows: 10,
      perSheet: 30,
      labelWidthIn: 2.625,
      labelHeightIn: 1.0,
      marginTopIn: 0.5,
      marginBottomIn: 0.5,
      marginLeftIn: 0.1875,
      marginRightIn: 0.1875,
      gapXIn: 0.125,
      gapYIn: 0,
      pitchXIn: 2.75,
      pitchYIn: 1.0,
      cornerRadiusIn: 0.06,
      safePaddingXIn: 0.08,
      safePaddingYIn: 0.06,
      defaultTopBarHeightIn: 0.15
    }
  };

  function mmToIn(mm) {
    return (Number(mm) || 0) / MM_PER_IN;
  }

  function inToMm(inches) {
    return (Number(inches) || 0) * MM_PER_IN;
  }

  function inToPt(inches) {
    return (Number(inches) || 0) * PT_PER_IN;
  }

  function inToTwips(inches) {
    return Math.round((Number(inches) || 0) * TWIPS_PER_IN);
  }

  function getProfile(profileId) {
    return PROFILES[profileId] || PROFILES.unv80011;
  }

  function listProfiles() {
    return Object.keys(PROFILES).map(function (k) {
      return PROFILES[k];
    });
  }

  function loadCalibration(profileId) {
    const pid = profileId || "unv80011";
    try {
      const raw = localStorage.getItem(CALIBRATION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed[pid]) {
          return {
            offsetXMm: Number(parsed[pid].offsetXMm) || 0,
            offsetYMm: Number(parsed[pid].offsetYMm) || 0
          };
        }
      }
    } catch (_) {
      // ignore storage errors
    }
    return { offsetXMm: 0, offsetYMm: 0 };
  }

  function saveCalibration(profileId, cal) {
    const pid = profileId || "unv80011";
    let all = {};
    try {
      const raw = localStorage.getItem(CALIBRATION_STORAGE_KEY);
      if (raw) all = JSON.parse(raw) || {};
    } catch (_) {
      all = {};
    }
    all[pid] = {
      offsetXMm: Number(cal && cal.offsetXMm) || 0,
      offsetYMm: Number(cal && cal.offsetYMm) || 0
    };
    try {
      localStorage.setItem(CALIBRATION_STORAGE_KEY, JSON.stringify(all));
    } catch (_) {
      // ignore storage errors
    }
    return all[pid];
  }

  /**
   * Computes exact physical coordinates (in inches) for a 0-based slot index.
   * Order: left-to-right, top-to-bottom (row-major).
   */
  function getSlotRectIn(profile, slotIndex, calibration) {
    const p = typeof profile === "string" ? getProfile(profile) : profile || PROFILES.unv80011;
    const cal = calibration || { offsetXMm: 0, offsetYMm: 0 };
    const col = slotIndex % p.cols;
    const row = Math.floor(slotIndex / p.cols);
    const ox = mmToIn(cal.offsetXMm);
    const oy = mmToIn(cal.offsetYMm);
    return {
      index: slotIndex,
      col: col,
      row: row,
      x: p.marginLeftIn + col * p.pitchXIn + ox,
      y: p.marginTopIn + row * p.pitchYIn + oy,
      w: p.labelWidthIn,
      h: p.labelHeightIn
    };
  }

  window.LabelSheetProfiles = {
    PROFILES: PROFILES,
    MM_PER_IN: MM_PER_IN,
    PT_PER_IN: PT_PER_IN,
    TWIPS_PER_IN: TWIPS_PER_IN,
    mmToIn: mmToIn,
    inToMm: inToMm,
    inToPt: inToPt,
    inToTwips: inToTwips,
    getProfile: getProfile,
    listProfiles: listProfiles,
    loadCalibration: loadCalibration,
    saveCalibration: saveCalibration,
    getSlotRectIn: getSlotRectIn
  };
})();
