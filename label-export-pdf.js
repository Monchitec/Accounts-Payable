/**
 * ============================================================================
 * VECTOR PDF EXPORTER FOR ADHESIVE LABEL SHEETS (label-export-pdf.js)
 * Uses local ./lib/jspdf.umd.min.js (100% offline, exact inch geometry)
 * ============================================================================
 */
(function () {
  "use strict";

  function hexToRgb(hex, fallback) {
    const fb = fallback || [15, 23, 42];
    if (!hex || typeof hex !== "string") return fb;
    let clean = hex.trim().replace(/^#/, "");
    if (clean.length === 3) {
      clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    }
    if (clean.length !== 6) return fb;
    const n = parseInt(clean, 16);
    if (Number.isNaN(n)) return fb;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function mapPdfFont(fontFamily) {
    switch (fontFamily) {
      case "serif":
        return "times";
      case "mono":
        return "courier";
      default:
        return "helvetica";
    }
  }

  function sanitizePdfText(str) {
    // Normalize common typographic punctuation to WinAnsi-safe ASCII/Latin-1
    return String(str == null ? "" : str)
      .replace(/[\u2013\u2014]/g, "-")
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/\u2022/g, "·")
      .replace(/\u00A0/g, " ");
  }

  function drawVectorIconPdf(doc, iconKey, cx, cy, sizeIn, rgb) {
    if (!iconKey || iconKey === "none") return;
    const s = sizeIn / 24;
    const ox = cx - sizeIn / 2;
    const oy = cy - sizeIn / 2;
    const px = (v) => ox + v * s;
    const py = (v) => oy + v * s;

    doc.setDrawColor(rgb[0], rgb[1], rgb[2]);
    doc.setFillColor(rgb[0], rgb[1], rgb[2]);
    doc.setLineWidth(Math.max(0.008, sizeIn * 0.085));

    if (iconKey === "folder") {
      doc.roundedRect(px(2), py(6), 20 * s, 14 * s, 1.5 * s, 1.5 * s, "S");
      doc.line(px(2), py(9), px(10), py(9));
      doc.line(px(8), py(6), px(10.5), py(9));
    } else if (iconKey === "box") {
      doc.rect(px(3.5), py(7), 17 * s, 13 * s, "S");
      doc.line(px(3.5), py(11), px(20.5), py(11));
      doc.line(px(12), py(11), px(12), py(20));
    } else if (iconKey === "users") {
      doc.circle(px(9.5), py(8), 3.2 * s, "S");
      doc.circle(px(16.5), py(9), 2.3 * s, "S");
      doc.line(px(4), py(19), px(15), py(19));
      doc.line(px(5), py(15), px(14), py(15));
    } else if (iconKey === "dollar") {
      doc.line(px(12), py(3), px(12), py(21));
      doc.roundedRect(px(7.5), py(6.5), 9 * s, 5.5 * s, 2 * s, 2 * s, "S");
      doc.roundedRect(px(7.5), py(12), 9 * s, 5.5 * s, 2 * s, 2 * s, "S");
    } else if (iconKey === "building") {
      doc.rect(px(5), py(3), 14 * s, 18 * s, "S");
      doc.rect(px(9.5), py(15), 5 * s, 6 * s, "S");
      doc.circle(px(9), py(8), 0.8 * s, "F");
      doc.circle(px(15), py(8), 0.8 * s, "F");
      doc.circle(px(9), py(12), 0.8 * s, "F");
      doc.circle(px(15), py(12), 0.8 * s, "F");
    } else if (iconKey === "document") {
      doc.rect(px(5), py(3), 14 * s, 18 * s, "S");
      doc.line(px(8), py(9), px(16), py(9));
      doc.line(px(8), py(13), px(16), py(13));
      doc.line(px(8), py(17), px(13), py(17));
    } else if (iconKey === "car") {
      doc.rect(px(3.5), py(11), 17 * s, 6 * s, "S");
      doc.line(px(6), py(11), px(8), py(7));
      doc.line(px(8), py(7), px(16), py(7));
      doc.line(px(16), py(7), px(18), py(11));
      doc.circle(px(7.5), py(17.5), 1.6 * s, "F");
      doc.circle(px(16.5), py(17.5), 1.6 * s, "F");
    } else if (iconKey === "gradcap") {
      doc.line(px(12), py(6), px(21), py(10.5));
      doc.line(px(21), py(10.5), px(12), py(15));
      doc.line(px(12), py(15), px(3), py(10.5));
      doc.line(px(3), py(10.5), px(12), py(6));
      doc.line(px(7), py(13), px(7), py(18));
      doc.line(px(17), py(13), px(17), py(18));
      doc.line(px(7), py(18), px(17), py(18));
    } else if (iconKey === "childcare") {
      doc.circle(px(12), py(7.5), 3.3 * s, "S");
      doc.roundedRect(px(6.5), py(13), 11 * s, 7 * s, 3 * s, 3 * s, "S");
    } else if (iconKey === "briefcase") {
      doc.roundedRect(px(3), py(7.5), 18 * s, 12.5 * s, 1.5 * s, 1.5 * s, "S");
      doc.rect(px(8.5), py(4.5), 7 * s, 3 * s, "S");
    }
  }

  function fitFontSizePt(doc, text, maxWidthIn, startPt, minPt) {
    let pt = startPt;
    doc.setFontSize(pt);
    while (pt > minPt && doc.getTextWidth(text) > maxWidthIn) {
      pt = Math.max(minPt, Number((pt - 0.5).toFixed(1)));
      doc.setFontSize(pt);
    }
    return pt;
  }

  function truncateToWidth(doc, text, maxWidthIn) {
    if (doc.getTextWidth(text) <= maxWidthIn) return text;
    let s = text;
    const ell = "...";
    while (s.length > 1 && doc.getTextWidth(s + ell) > maxWidthIn) {
      s = s.slice(0, -1);
    }
    return s.trimEnd() + ell;
  }

  function drawSlotOnPdf(doc, rect, slot, profile, showGuides) {
    const x = rect.x;
    const y = rect.y;
    const w = rect.w;
    const h = rect.h;

    if (showGuides) {
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.005);
      doc.setLineDashPattern([0.04, 0.04], 0);
      doc.rect(x, y, w, h, "S");
      doc.setLineDashPattern([], 0);
    }

    if (!slot || slot.status !== "filled") return;

    const style = slot.style || {};
    const bgHex = (style.bgColor || "#ffffff").toLowerCase();
    const headerMode = style.headerMode || "top-bar";
    const headerColor = style.headerColor || "#1d4ed8";
    const textColor = style.textColor || "#0f172a";
    const subColor = style.subColor || "#475569";
    const borderStyle = style.borderStyle || "none";
    const borderColor = style.borderColor || "#94a3b8";
    const borderWidthPt = Number(style.borderWidthPt) || 0.75;
    const fontName = mapPdfFont(style.fontFamily || "sans");
    const align = style.align || "left";
    const uppercase = style.uppercase !== false;
    const boldTitle = style.boldTitle !== false;
    const showIcon = Boolean(style.showIcon && slot.icon && slot.icon !== "none");
    const radiusIn = Math.min(profile.cornerRadiusIn || 0.03, 0.06);

    // 1. Background Fill (only when not pure white)
    if (bgHex && bgHex !== "#ffffff" && bgHex !== "#fff" && bgHex !== "transparent") {
      const bgRgb = hexToRgb(bgHex, [255, 255, 255]);
      doc.setFillColor(bgRgb[0], bgRgb[1], bgRgb[2]);
      doc.roundedRect(x, y, w, h, radiusIn, radiusIn, "F");
    }

    // 2. Header / Accent Stripe
    let contentTop = y + (profile.safePaddingYIn || 0.045);
    let contentLeft = x + (profile.safePaddingXIn || 0.08);
    let contentRight = x + w - (profile.safePaddingXIn || 0.08);
    const contentBottom = y + h - (profile.safePaddingYIn || 0.045);

    const hdrRgb = hexToRgb(headerColor, [29, 78, 216]);
    const barSizePt = Math.min(12, Math.max(1, Number(style.barSizePt) || 3.5));
    const barSizeIn = barSizePt / 72;
    let effectiveBottom = contentBottom;

    if (headerMode === "top-bar") {
      const barH = Math.min(barSizeIn, h * 0.28);
      doc.setFillColor(hdrRgb[0], hdrRgb[1], hdrRgb[2]);
      doc.rect(x, y, w, barH, "F");
      contentTop = y + barH + 0.045;
    } else if (headerMode === "left-bar") {
      const barW = Math.min(Math.max(barSizeIn, 0.04), 0.22);
      doc.setFillColor(hdrRgb[0], hdrRgb[1], hdrRgb[2]);
      doc.rect(x, y, barW, h, "F");
      contentLeft = x + barW + 0.07;
    } else if (headerMode === "bottom-bar") {
      const barH = Math.min(barSizeIn, h * 0.24);
      doc.setFillColor(hdrRgb[0], hdrRgb[1], hdrRgb[2]);
      doc.rect(x, y + h - barH, w, barH, "F");
      effectiveBottom = y + h - barH - 0.04;
    }

    // 3. Optional Border
    if (borderStyle !== "none") {
      const bRgb = hexToRgb(borderColor, [148, 163, 184]);
      doc.setDrawColor(bRgb[0], bRgb[1], bRgb[2]);
      doc.setLineWidth(borderWidthPt / 72);
      if (borderStyle === "dashed") {
        doc.setLineDashPattern([0.05, 0.04], 0);
      }
      doc.roundedRect(x + 0.005, y + 0.005, w - 0.01, h - 0.01, radiusIn, radiusIn, "S");
      if (borderStyle === "dashed") {
        doc.setLineDashPattern([], 0);
      }
    }

    // 4. Optional Vector Icon on Left
    if (showIcon) {
      const iconSize = Math.min(0.22, (effectiveBottom - contentTop) * 0.62);
      const iconCx = contentLeft + iconSize / 2;
      const iconCy = (contentTop + effectiveBottom) / 2;
      drawVectorIconPdf(doc, slot.icon, iconCx, iconCy, iconSize, hdrRgb);
      contentLeft += iconSize + 0.07;
    }

    // 5. Left Column: Badge + Line 2 underneath (vertically centered by default to align with Line 1)
    const rawLine1 = sanitizePdfText(slot.line1 || "").trim();
    const rawLine2 = sanitizePdfText(slot.line2 || "").trim();
    const badgeTextRaw = sanitizePdfText(slot.badge || "").trim();
    const line1 = uppercase ? rawLine1.toUpperCase() : rawLine1;
    const line2 = uppercase ? rawLine2.toUpperCase() : rawLine2;
    const badgeText = uppercase ? badgeTextRaw.toUpperCase() : badgeTextRaw;

    const titleRgb = hexToRgb(textColor, [15, 23, 42]);
    const subRgb = hexToRgb(subColor, [71, 85, 105]);
    const availH = Math.max(0.18, effectiveBottom - contentTop);
    const reqSubPt = Math.min(9.5, Math.max(6, Number(style.subSizePt) || 7.5));
    const reqBadgePt = Math.min(13, Math.max(6, Number(style.badgeSizePt) || 9));
    const leftVAlign = style.leftVAlign || "middle";

    const leftColX = contentLeft;
    let leftColW = 0;

    // Pre-measure Left Column block height so it can be cleanly centered/aligned
    const usableW = Math.max(1.2, contentRight - leftColX);
    const maxBadgeW = usableW * 0.52;
    let badgePt = reqBadgePt;
    let badgeW = 0;
    let badgeH = 0;
    if (badgeText) {
      doc.setFont(fontName, "bold");
      badgePt = fitFontSizePt(doc, badgeText, maxBadgeW - 0.12, reqBadgePt, 6.5);
      doc.setFontSize(badgePt);
      badgeW = Math.min(maxBadgeW, doc.getTextWidth(badgeText) + 0.14);
      badgeH = Math.min(0.26, Math.max(0.16, (badgePt / 72) * 1.48));
    }

    let subPt = reqSubPt;
    let fittedLine2 = "";
    let line2H = 0;
    let line2W = 0;
    if (line2) {
      const maxSubW = Math.min(1.5, usableW * 0.48);
      doc.setFont(fontName, "normal");
      subPt = fitFontSizePt(doc, line2, maxSubW, reqSubPt, 5.5);
      fittedLine2 = truncateToWidth(doc, line2, maxSubW);
      line2W = doc.getTextWidth(fittedLine2);
      line2H = subPt / 72;
    }

    const leftGap = badgeText && line2 ? 0.035 : 0;
    const leftBlockH = badgeH + leftGap + line2H;
    let leftStartY = contentTop;
    if (leftVAlign === "middle") {
      leftStartY = contentTop + Math.max(0, (availH - leftBlockH) / 2);
    } else if (leftVAlign === "bottom") {
      leftStartY = Math.max(contentTop, effectiveBottom - leftBlockH);
    }

    let leftCursorY = leftStartY;
    if (badgeText) {
      doc.setFont(fontName, "bold");
      doc.setFontSize(badgePt);
      doc.setFillColor(hdrRgb[0], hdrRgb[1], hdrRgb[2]);
      doc.roundedRect(leftColX, leftCursorY, badgeW, badgeH, 0.03, 0.03, "F");
      doc.setTextColor(255, 255, 255);
      doc.text(
        truncateToWidth(doc, badgeText, badgeW - 0.05),
        leftColX + badgeW / 2,
        leftCursorY + badgeH / 2 + (badgePt / 72) * 0.34,
        { align: "center" }
      );
      leftColW = Math.max(leftColW, badgeW);
      leftCursorY += badgeH + leftGap;
    }

    if (line2) {
      doc.setFont(fontName, "normal");
      doc.setFontSize(subPt);
      doc.setTextColor(subRgb[0], subRgb[1], subRgb[2]);
      doc.text(fittedLine2, leftColX, leftCursorY + line2H * 0.82, { align: "left" });
      leftColW = Math.max(leftColW, line2W);
    }

    // 6. Right Column: Line 1 aligned to the right edge, vertically centered
    if (line1) {
      const rightStartX = leftColW > 0 ? leftColX + leftColW + 0.12 : contentLeft;
      const maxTextW = Math.max(0.6, contentRight - rightStartX);
      const l1Align = leftColW > 0 ? "right" : align;
      let anchorX = contentRight;
      if (l1Align === "left") anchorX = rightStartX;
      else if (l1Align === "center") anchorX = rightStartX + maxTextW / 2;

      const reqTitlePt = Math.min(13, Math.max(7, Number(style.titleSizePt) || 10.5));
      doc.setFont(fontName, boldTitle ? "bold" : "normal");
      let titlePt = reqTitlePt;
      doc.setFontSize(titlePt);
      let titleLines = doc.splitTextToSize(line1, maxTextW);

      const minWrapPt = Math.max(8, reqTitlePt - 2);
      while (titleLines.length > 2 && titlePt > minWrapPt) {
        titlePt = Math.max(minWrapPt, Number((titlePt - 0.5).toFixed(1)));
        doc.setFontSize(titlePt);
        titleLines = doc.splitTextToSize(line1, maxTextW);
      }
      if (titleLines.length > 2) {
        titleLines = [titleLines[0], truncateToWidth(doc, titleLines.slice(1).join(" "), maxTextW)];
      }

      const line1Step = (titlePt / 72) * 1.12;
      const blockH = titleLines.length * line1Step;
      const startY = contentTop + Math.max(0, (availH - blockH) / 2);

      doc.setFont(fontName, boldTitle ? "bold" : "normal");
      doc.setFontSize(titlePt);
      doc.setTextColor(titleRgb[0], titleRgb[1], titleRgb[2]);
      titleLines.forEach(function (tLine, idx) {
        doc.text(tLine, anchorX, startY + idx * line1Step + (titlePt / 72) * 0.82, { align: l1Align });
      });
    }
  }

  function createJsPdf(profile) {
    const JsPdfCtor =
      (window.jspdf && window.jspdf.jsPDF) ||
      window.jsPDF ||
      null;
    if (!JsPdfCtor) {
      throw new Error("jsPDF library not loaded (lib/jspdf.umd.min.js).");
    }
    return new JsPdfCtor({
      orientation: profile.paperWidthIn > profile.paperHeightIn ? "landscape" : "portrait",
      unit: "in",
      format: [profile.paperWidthIn, profile.paperHeightIn],
      compress: true
    });
  }

  /**
   * Generates and downloads a multi-page exact-dimension vector PDF.
   * @param {Object} opts { profile, pages, calibration, showGuides, filename, returnBlob }
   */
  function exportSheetPdf(opts) {
    const profiles = window.LabelSheetProfiles;
    const profile = profiles.getProfile(opts && opts.profile ? opts.profile.id || opts.profile : "unv80011");
    const pages = Array.isArray(opts && opts.pages) && opts.pages.length ? opts.pages : [[]];
    const calibration = (opts && opts.calibration) || { offsetXMm: 0, offsetYMm: 0 };
    const showGuides = Boolean(opts && opts.showGuides);

    const doc = createJsPdf(profile);
    doc.setProperties({
      title: `File Folder Labels - ${profile.shortName}`,
      subject: `${profile.model} (${profile.cols}x${profile.rows})`,
      creator: "Vendor Record Storage - Label Designer"
    });

    pages.forEach(function (pageSlots, pageIdx) {
      if (pageIdx > 0) {
        doc.addPage([profile.paperWidthIn, profile.paperHeightIn], "portrait");
      }
      for (let i = 0; i < profile.perSheet; i++) {
        const slot = pageSlots[i] || { status: "empty" };
        const rect = profiles.getSlotRectIn(profile, i, calibration);
        drawSlotOnPdf(doc, rect, slot, profile, showGuides);
      }
    });

    if (opts && opts.returnBlob) {
      return doc.output("blob");
    }

    const stamp = new Date().toISOString().slice(0, 10);
    const filename = (opts && opts.filename) || `File-Folder-Labels-${profile.id}-${stamp}.pdf`;
    doc.save(filename);
    return filename;
  }

  /**
   * Generates a 1-page Calibration / Alignment Test Sheet PDF at 100% scale.
   */
  function exportTestSheetPdf(opts) {
    const profiles = window.LabelSheetProfiles;
    const profile = profiles.getProfile(opts && opts.profile ? opts.profile.id || opts.profile : "unv80011");
    const calibration = (opts && opts.calibration) || { offsetXMm: 0, offsetYMm: 0 };

    const doc = createJsPdf(profile);
    doc.setProperties({
      title: `Alignment Test Sheet - ${profile.shortName}`,
      creator: "Vendor Record Storage - Label Designer"
    });

    // Header info in top margin
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `ALIGNMENT TEST SHEET - ${profile.model} (${profile.cols} cols x ${profile.rows} rows = ${profile.perSheet} labels) | Print at 100% Actual Size`,
      profile.paperWidthIn / 2,
      0.24,
      { align: "center" }
    );

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Calibration Offset: X = ${calibration.offsetXMm.toFixed(1)} mm, Y = ${calibration.offsetYMm.toFixed(1)} mm | Paper: US Letter (8.5" x 11.0") | Label: ${profile.labelWidthIn.toFixed(4)}" x ${profile.labelHeightIn.toFixed(4)}"`,
      profile.paperWidthIn / 2,
      0.38,
      { align: "center" }
    );

    // Draw all 30 exact label outlines + center crosshairs + slot numbers
    for (let i = 0; i < profile.perSheet; i++) {
      const r = profiles.getSlotRectIn(profile, i, calibration);
      doc.setDrawColor(30, 64, 175);
      doc.setLineWidth(0.008);
      doc.rect(r.x, r.y, r.w, r.h, "S");

      // Inner safe area dashed
      const px = profile.safePaddingXIn || 0.08;
      const py = profile.safePaddingYIn || 0.045;
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.004);
      doc.setLineDashPattern([0.04, 0.04], 0);
      doc.rect(r.x + px, r.y + py, r.w - px * 2, r.h - py * 2, "S");
      doc.setLineDashPattern([], 0);

      // Center crosshair
      const cx = r.x + r.w / 2;
      const cy = r.y + r.h / 2;
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.005);
      doc.line(cx - 0.14, cy, cx + 0.14, cy);
      doc.line(cx, cy - 0.12, cx, cy + 0.12);

      // Slot number
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(30, 58, 138);
      doc.text(`#${i + 1}  (R${r.row + 1} C${r.col + 1})`, cx, cy + 0.04, { align: "center" });
    }

    // Physical 4.00" verification ruler in bottom margin
    const rulerY = profile.paperHeightIn - 0.28;
    const rulerX0 = (profile.paperWidthIn - 4.0) / 2;
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.01);
    doc.line(rulerX0, rulerY, rulerX0 + 4.0, rulerY);
    for (let t = 0; t <= 8; t++) {
      const tx = rulerX0 + t * 0.5;
      const tickH = t % 2 === 0 ? 0.09 : 0.05;
      doc.line(tx, rulerY - tickH, tx, rulerY + tickH * 0.5);
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(15, 23, 42);
    doc.text(
      'SCALE CHECK: This bar must measure exactly 4.00 inches (101.6 mm). Hold behind UNV80011 sheet against light to verify.',
      profile.paperWidthIn / 2,
      profile.paperHeightIn - 0.12,
      { align: "center" }
    );

    if (opts && opts.returnBlob) {
      return doc.output("blob");
    }

    const filename = (opts && opts.filename) || `Test-Alignment-${profile.id}.pdf`;
    doc.save(filename);
    return filename;
  }

  window.LabelExportPdf = {
    exportSheetPdf: exportSheetPdf,
    exportTestSheetPdf: exportTestSheetPdf
  };
})();
