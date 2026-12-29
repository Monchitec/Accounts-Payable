/**
 * ============================================================================
 * NATIVE OOXML WORD (.DOCX) EXPORTER FOR LABEL SHEETS (label-export-docx.js)
 * Zero external dependencies | 100% offline file:// compatible
 * Uses exact twips geometry (1 inch = 1440 twips) with fixed table layout.
 * ============================================================================
 */
(function () {
  "use strict";

  // --------------------------------------------------------------------------
  // Minimal Pure-JS Store ZIP Builder (CRC32 + Local/Central Directory)
  // --------------------------------------------------------------------------

  const CRC_TABLE = (function () {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function buildStoreZip(entries) {
    const encoder = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    entries.forEach(function (entry) {
      const nameBytes = encoder.encode(entry.name);
      const dataBytes =
        entry.data instanceof Uint8Array
          ? entry.data
          : encoder.encode(String(entry.data || ""));
      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      const localHeader = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(localHeader.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
      lv.setUint16(8, 0, true); // STORE
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      localHeader.set(nameBytes, 30);

      localParts.push(localHeader, dataBytes);

      const centralHeader = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(centralHeader.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      centralHeader.set(nameBytes, 46);

      centralParts.push(centralHeader);
      offset += localHeader.length + dataBytes.length;
    });

    let centralSize = 0;
    centralParts.forEach(function (p) {
      centralSize += p.length;
    });

    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const totalLen = offset + centralSize + eocd.length;
    const out = new Uint8Array(totalLen);
    let pos = 0;
    localParts.forEach(function (p) {
      out.set(p, pos);
      pos += p.length;
    });
    centralParts.forEach(function (p) {
      out.set(p, pos);
      pos += p.length;
    });
    out.set(eocd, pos);
    return out;
  }

  // --------------------------------------------------------------------------
  // OOXML Helpers
  // --------------------------------------------------------------------------

  function escXml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function cleanHex(hex, fallback) {
    const fb = fallback || "0F172A";
    if (!hex || typeof hex !== "string") return fb;
    let c = hex.trim().replace(/^#/, "").toUpperCase();
    if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
    return /^[0-9A-F]{6}$/.test(c) ? c : fb;
  }

  function mapWordFont(fontFamily) {
    switch (fontFamily) {
      case "geometric":
        return "Calibri";
      case "condensed":
        return "Arial Narrow";
      case "mono":
        return "Consolas";
      case "serif":
        return "Georgia";
      default:
        return "Arial";
    }
  }

  function mapWordAlign(align) {
    if (align === "center" || align === "right") return align;
    return "left";
  }

  function buildLabelCellXml(slot, labelWidthTwips, showGuides) {
    const isFilled = slot && slot.status === "filled";
    const style = (isFilled && slot.style) || {};

    const bgHex = isFilled ? cleanHex(style.bgColor, "FFFFFF") : "FFFFFF";
    const headerMode = (isFilled && style.headerMode) || "none";
    const headerHex = cleanHex(style.headerColor, "1D4ED8");
    const borderStyle = (isFilled && style.borderStyle) || "none";
    const borderHex = cleanHex(style.borderColor, "94A3B8");
    const borderSz = Math.max(4, Math.round((Number(style.borderWidthPt) || 0.75) * 8)); // 1/8 pt

    // Cell borders: combine optional cut guides, cell border, and accent header stripe
    const defaultEdge = showGuides
      ? `<w:top w:val="dashed" w:sz="4" w:space="0" w:color="CBD5E1"/>`
      : `<w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>`;

    let topB = defaultEdge;
    let bottomB = showGuides
      ? `<w:bottom w:val="dashed" w:sz="4" w:space="0" w:color="CBD5E1"/>`
      : `<w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>`;
    let leftB = showGuides
      ? `<w:left w:val="dashed" w:sz="4" w:space="0" w:color="CBD5E1"/>`
      : `<w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>`;
    let rightB = showGuides
      ? `<w:right w:val="dashed" w:sz="4" w:space="0" w:color="CBD5E1"/>`
      : `<w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>`;

    if (isFilled && borderStyle !== "none") {
      const bVal = borderStyle === "dashed" ? "dashed" : "single";
      topB = `<w:top w:val="${bVal}" w:sz="${borderSz}" w:space="0" w:color="${borderHex}"/>`;
      bottomB = `<w:bottom w:val="${bVal}" w:sz="${borderSz}" w:space="0" w:color="${borderHex}"/>`;
      leftB = `<w:left w:val="${bVal}" w:sz="${borderSz}" w:space="0" w:color="${borderHex}"/>`;
      rightB = `<w:right w:val="${bVal}" w:sz="${borderSz}" w:space="0" w:color="${borderHex}"/>`;
    }

    const barSizePt = Math.min(12, Math.max(1, Number(style.barSizePt) || 3.5));
    const barSzEighths = Math.max(8, Math.min(96, Math.round(barSizePt * 8)));

    if (isFilled && headerMode === "top-bar") {
      topB = `<w:top w:val="single" w:sz="${barSzEighths}" w:space="0" w:color="${headerHex}"/>`;
    } else if (isFilled && headerMode === "left-bar") {
      leftB = `<w:left w:val="single" w:sz="${barSzEighths}" w:space="0" w:color="${headerHex}"/>`;
    } else if (isFilled && headerMode === "bottom-bar") {
      bottomB = `<w:bottom w:val="single" w:sz="${barSzEighths}" w:space="0" w:color="${headerHex}"/>`;
    }

    const shdXml =
      isFilled && bgHex !== "FFFFFF"
        ? `<w:shd w:val="clear" w:color="auto" w:fill="${bgHex}"/>`
        : "";

    let paragraphsXml = `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="200" w:lineRule="auto"/></w:pPr></w:p>`;

    if (isFilled) {
      const upper = style.uppercase !== false;
      const boldTitle = style.boldTitle !== false;
      const fontName = mapWordFont(style.fontFamily || "sans");
      const align = mapWordAlign(style.align || "left");
      const textHex = cleanHex(style.textColor, "0F172A");
      const subHex = cleanHex(style.subColor, "475569");
      const titleHalfPt = Math.round(Math.min(13, Math.max(7, Number(style.titleSizePt) || 10.5)) * 2);
      const subHalfPt = Math.round(Math.min(9.5, Math.max(6, Number(style.subSizePt) || 7.5)) * 2);
      const badgeHalfPt = Math.round(Math.min(13, Math.max(6, Number(style.badgeSizePt) || 9)) * 2);
      const leftVAlignWord =
        style.leftVAlign === "top" ? "top" : style.leftVAlign === "bottom" ? "bottom" : "center";

      const raw1 = String(slot.line1 || "").trim();
      const raw2 = String(slot.line2 || "").trim();
      const rawBadge = String(slot.badge || "").trim();

      const l1 = upper ? raw1.toUpperCase() : raw1;
      const l2 = upper ? raw2.toUpperCase() : raw2;
      const badge = upper ? rawBadge.toUpperCase() : rawBadge;

      if (badge || l2) {
        const innerW = Math.max(1200, labelWidthTwips - 220);
        const maxBadgeTwips = Math.round(innerW * 0.52);
        const estBadgeW = badge
          ? Math.min(maxBadgeTwips, Math.max(940, Math.round(badge.length * (badgeHalfPt * 6.5) + 220)))
          : Math.min(Math.round(innerW * 0.44), Math.max(780, l2.length * 80 + 140));
        const gapW = 140;
        const rightW = Math.max(1000, innerW - estBadgeW - gapW);

        const noBorders =
          `<w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
          `<w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
          `<w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
          `<w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>`;

        const leftCellParts = [];
        if (badge) {
          leftCellParts.push(
            `<w:p>` +
              `<w:pPr><w:jc w:val="center"/><w:shd w:val="clear" w:color="auto" w:fill="${headerHex}"/><w:spacing w:before="0" w:after="${l2 ? 36 : 0}" w:line="210" w:lineRule="auto"/></w:pPr>` +
              `<w:r>` +
                `<w:rPr><w:rFonts w:ascii="${fontName}" w:hAnsi="${fontName}" w:cs="${fontName}"/><w:b/><w:color w:val="FFFFFF"/><w:sz w:val="${badgeHalfPt}"/><w:szCs w:val="${badgeHalfPt}"/></w:rPr>` +
                `<w:t xml:space="preserve"> ${escXml(badge)} </w:t>` +
              `</w:r>` +
            `</w:p>`
          );
        }
        if (l2) {
          leftCellParts.push(
            `<w:p>` +
              `<w:pPr><w:jc w:val="left"/><w:spacing w:before="0" w:after="0" w:line="190" w:lineRule="auto"/></w:pPr>` +
              `<w:r>` +
                `<w:rPr><w:rFonts w:ascii="${fontName}" w:hAnsi="${fontName}" w:cs="${fontName}"/><w:color w:val="${subHex}"/><w:sz w:val="${subHalfPt}"/><w:szCs w:val="${subHalfPt}"/></w:rPr>` +
                `<w:t xml:space="preserve">${escXml(l2)}</w:t>` +
              `</w:r>` +
            `</w:p>`
          );
        }

        const rightBody = l1
          ? `<w:p>` +
              `<w:pPr><w:jc w:val="right"/><w:spacing w:before="0" w:after="0" w:line="210" w:lineRule="auto"/></w:pPr>` +
              `<w:r>` +
                `<w:rPr><w:rFonts w:ascii="${fontName}" w:hAnsi="${fontName}" w:cs="${fontName}"/>${boldTitle ? "<w:b/>" : ""}<w:color w:val="${textHex}"/><w:sz w:val="${titleHalfPt}"/><w:szCs w:val="${titleHalfPt}"/></w:rPr>` +
                `<w:t xml:space="preserve">${escXml(l1)}</w:t>` +
              `</w:r>` +
            `</w:p>`
          : `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="180" w:lineRule="auto"/></w:pPr></w:p>`;

        paragraphsXml =
          `<w:tbl>` +
            `<w:tblPr>` +
              `<w:tblW w:w="${innerW}" w:type="dxa"/>` +
              `<w:tblLayout w:type="fixed"/>` +
              `<w:tblBorders>${noBorders}<w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/></w:tblBorders>` +
              `<w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar>` +
            `</w:tblPr>` +
            `<w:tblGrid><w:gridCol w:w="${estBadgeW}"/><w:gridCol w:w="${gapW}"/><w:gridCol w:w="${rightW}"/></w:tblGrid>` +
            `<w:tr>` +
              `<w:trPr><w:cantSplit/></w:trPr>` +
              `<w:tc>` +
                `<w:tcPr><w:tcW w:w="${estBadgeW}" w:type="dxa"/><w:tcBorders>${noBorders}</w:tcBorders><w:vAlign w:val="${leftVAlignWord}"/></w:tcPr>` +
                leftCellParts.join("") +
              `</w:tc>` +
              `<w:tc>` +
                `<w:tcPr><w:tcW w:w="${gapW}" w:type="dxa"/><w:tcBorders>${noBorders}</w:tcBorders></w:tcPr>` +
                `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr></w:p>` +
              `</w:tc>` +
              `<w:tc>` +
                `<w:tcPr><w:tcW w:w="${rightW}" w:type="dxa"/><w:tcBorders>${noBorders}</w:tcBorders><w:vAlign w:val="center"/></w:tcPr>` +
                rightBody +
              `</w:tc>` +
            `</w:tr>` +
          `</w:tbl>` +
          `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p>`;
      } else if (l1) {
        paragraphsXml =
          `<w:p>` +
            `<w:pPr><w:jc w:val="${align}"/><w:spacing w:before="0" w:after="0" w:line="210" w:lineRule="auto"/></w:pPr>` +
            `<w:r>` +
              `<w:rPr><w:rFonts w:ascii="${fontName}" w:hAnsi="${fontName}" w:cs="${fontName}"/>${boldTitle ? "<w:b/>" : ""}<w:color w:val="${textHex}"/><w:sz w:val="${titleHalfPt}"/><w:szCs w:val="${titleHalfPt}"/></w:rPr>` +
              `<w:t xml:space="preserve">${escXml(l1)}</w:t>` +
            `</w:r>` +
          `</w:p>`;
      }
    }

    return (
      `<w:tc>` +
        `<w:tcPr>` +
          `<w:tcW w:w="${labelWidthTwips}" w:type="dxa"/>` +
          `<w:tcBorders>${topB}${leftB}${bottomB}${rightB}</w:tcBorders>` +
          shdXml +
          `<w:vAlign w:val="center"/>` +
        `</w:tcPr>` +
        paragraphsXml +
      `</w:tc>`
    );
  }

  function buildSpacerCellXml(gapWidthTwips) {
    return (
      `<w:tc>` +
        `<w:tcPr>` +
          `<w:tcW w:w="${gapWidthTwips}" w:type="dxa"/>` +
          `<w:tcBorders>` +
            `<w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
            `<w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
            `<w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
            `<w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
          `</w:tcBorders>` +
        `</w:tcPr>` +
        `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr></w:p>` +
      `</w:tc>`
    );
  }

  function buildPageTableXml(profile, pageSlots, showGuides) {
    const profiles = window.LabelSheetProfiles;
    const labelW = profiles.inToTwips(profile.labelWidthIn);
    const labelH = profiles.inToTwips(profile.labelHeightIn);
    const gapX = profiles.inToTwips(profile.gapXIn);
    const hasGapX = gapX > 0;
    const totalW = labelW * profile.cols + (hasGapX ? gapX * (profile.cols - 1) : 0);

    const gridCols = [];
    for (let c = 0; c < profile.cols; c++) {
      gridCols.push(`<w:gridCol w:w="${labelW}"/>`);
      if (hasGapX && c < profile.cols - 1) {
        gridCols.push(`<w:gridCol w:w="${gapX}"/>`);
      }
    }

    const rowsXml = [];
    for (let r = 0; r < profile.rows; r++) {
      const cellsXml = [];
      for (let c = 0; c < profile.cols; c++) {
        const idx = r * profile.cols + c;
        const slot = pageSlots[idx] || { status: "empty" };
        cellsXml.push(buildLabelCellXml(slot, labelW, showGuides));
        if (hasGapX && c < profile.cols - 1) {
          cellsXml.push(buildSpacerCellXml(gapX));
        }
      }

      rowsXml.push(
        `<w:tr>` +
          `<w:trPr>` +
            `<w:trHeight w:val="${labelH}" w:hRule="exact"/>` +
            `<w:cantSplit/>` +
          `</w:trPr>` +
          cellsXml.join("") +
        `</w:tr>`
      );
    }

    return (
      `<w:tbl>` +
        `<w:tblPr>` +
          `<w:tblW w:w="${totalW}" w:type="dxa"/>` +
          `<w:tblLayout w:type="fixed"/>` +
          `<w:tblBorders>` +
            `<w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
            `<w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
            `<w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
            `<w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
            `<w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
            `<w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>` +
          `</w:tblBorders>` +
          `<w:tblCellMar>` +
            `<w:top w:w="36" w:type="dxa"/>` +
            `<w:left w:w="110" w:type="dxa"/>` +
            `<w:bottom w:w="36" w:type="dxa"/>` +
            `<w:right w:w="110" w:type="dxa"/>` +
          `</w:tblCellMar>` +
        `</w:tblPr>` +
        `<w:tblGrid>${gridCols.join("")}</w:tblGrid>` +
        rowsXml.join("") +
      `</w:tbl>`
    );
  }

  function buildDocxBytes(opts) {
    const profiles = window.LabelSheetProfiles;
    const profile = profiles.getProfile(opts && opts.profile ? opts.profile.id || opts.profile : "unv80011");
    const pages = Array.isArray(opts && opts.pages) && opts.pages.length ? opts.pages : [[]];
    const cal = (opts && opts.calibration) || { offsetXMm: 0, offsetYMm: 0 };
    const showGuides = Boolean(opts && opts.showGuides);

    const oxIn = profiles.mmToIn(cal.offsetXMm);
    const oyIn = profiles.mmToIn(cal.offsetYMm);

    const pageW = profiles.inToTwips(profile.paperWidthIn);
    const pageH = profiles.inToTwips(profile.paperHeightIn);
    const mTop = Math.max(0, profiles.inToTwips(profile.marginTopIn + oyIn));
    // Slightly reduced bottom margin in Word prevents accidental blank trailing page
    const mBottom = Math.max(0, Math.min(profiles.inToTwips(profile.marginBottomIn), 360));
    const mLeft = Math.max(0, profiles.inToTwips(profile.marginLeftIn + oxIn));
    const mRight = Math.max(0, profiles.inToTwips(profile.marginRightIn - oxIn));

    const bodyParts = [];
    pages.forEach(function (pageSlots, idx) {
      if (idx > 0) {
        bodyParts.push(
          `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr><w:r><w:br w:type="page"/></w:r></w:p>`
        );
      }
      bodyParts.push(buildPageTableXml(profile, pageSlots, showGuides));
    });

    const documentXml =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
        `<w:body>` +
          bodyParts.join("") +
          `<w:sectPr>` +
            `<w:pgSz w:w="${pageW}" w:h="${pageH}"/>` +
            `<w:pgMar w:top="${mTop}" w:right="${mRight}" w:bottom="${mBottom}" w:left="${mLeft}" w:header="0" w:footer="0" w:gutter="0"/>` +
          `</w:sectPr>` +
        `</w:body>` +
      `</w:document>`;

    const contentTypesXml =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
        `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
      `</Types>`;

    const relsXml =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
      `</Relationships>`;

    const docRelsXml =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
      `</Relationships>`;

    const stylesXml =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
        `<w:docDefaults>` +
          `<w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="20"/></w:rPr></w:rPrDefault>` +
          `<w:pPrDefault><w:pPr><w:spacing w:before="0" w:after="0" w:line="220" w:lineRule="auto"/></w:pPr></w:pPrDefault>` +
        `</w:docDefaults>` +
      `</w:styles>`;

    return buildStoreZip([
      { name: "[Content_Types].xml", data: contentTypesXml },
      { name: "_rels/.rels", data: relsXml },
      { name: "word/_rels/document.xml.rels", data: docRelsXml },
      { name: "word/styles.xml", data: stylesXml },
      { name: "word/document.xml", data: documentXml }
    ]);
  }

  function exportSheetDocx(opts) {
    const profiles = window.LabelSheetProfiles;
    const profile = profiles.getProfile(opts && opts.profile ? opts.profile.id || opts.profile : "unv80011");
    const bytes = buildDocxBytes(opts);
    const blob = new Blob([bytes], {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    });

    if (opts && opts.returnBlob) {
      return blob;
    }

    const stamp = new Date().toISOString().slice(0, 10);
    const filename = (opts && opts.filename) || `File-Folder-Labels-${profile.id}-${stamp}.docx`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1500);
    return filename;
  }

  window.LabelExportDocx = {
    buildDocxBytes: buildDocxBytes,
    exportSheetDocx: exportSheetDocx
  };
})();
