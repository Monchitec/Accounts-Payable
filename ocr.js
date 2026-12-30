/**
 * ============================================================================
 * Vendor Record Storage — Optical Recognition & Reconciliation Module (ocr.js)
 * Pure ES6+ | PDF.js + Tesseract.js WebAssembly | Client-Side Privacy First
 * ============================================================================
 */

(function () {
  "use strict";

  // ==========================================================================
  // Configuration & Runtime Helpers
  // ==========================================================================

  const PDFJS_WORKER_REMOTE =
    "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js";
  const TESS_WORKER_REMOTE =
    "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js";
  const TESS_CORE_REMOTE =
    "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.0";
  const TESS_LANG_REMOTE =
    "https://tessdata.projectnaptha.com/4.0.0_fast";

  function formatNumber(n) {
    return Number(n || 0).toLocaleString();
  }

  function formatErrorDetail(err, fallbackMsg) {
    if (!err) return fallbackMsg;
    if (typeof err === "string") return err.trim() || fallbackMsg;
    if (typeof err.message === "string" && err.message.trim()) {
      return err.message.trim();
    }
    if (typeof err.reason === "string" && err.reason.trim()) {
      return err.reason.trim();
    }
    if (err.type) return "Event error: " + String(err.type);
    try {
      const s = JSON.stringify(err);
      if (s && s !== "{}") return s;
    } catch (ignore) {}
    const str = String(err);
    return str && str !== "[object Object]" ? str : fallbackMsg;
  }

  function isHttpOrigin() {
    return (
      window.location.protocol === "http:" ||
      window.location.protocol === "https:"
    );
  }

  function getBaseHref() {
    return new URL(".", window.location.href).href;
  }

  function ensurePdfJsConfigured() {
    const pdfjsLib = window.pdfjsLib || window["pdfjs-dist/build/pdf"];
    if (!pdfjsLib) {
      throw new Error(
        "PDF.js library (lib/pdf.min.js) is not loaded."
      );
    }

    if (isHttpOrigin()) {
      pdfjsLib.GlobalWorkerOptions.workerSrc =
        getBaseHref() + "lib/pdf.worker.min.js";
    } else if (!window.pdfjsWorker) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_REMOTE;
    }

    return pdfjsLib;
  }

  let sharedOcrWorkerPromise = null;
  let activeProgressCallback = null;
  let lastWorkerError = "";

  function getOrCreateOcrWorker(onProgress) {
    activeProgressCallback = typeof onProgress === "function" ? onProgress : null;

    if (sharedOcrWorkerPromise) {
      return sharedOcrWorkerPromise;
    }

    if (!window.Tesseract || typeof window.Tesseract.createWorker !== "function") {
      return Promise.reject(
        new Error("Tesseract.js library (lib/tesseract.min.js) is not loaded.")
      );
    }

    lastWorkerError = "";
    const base = getBaseHref();
    const httpMode = isHttpOrigin();

    function workerLogger(msg) {
      if (activeProgressCallback && msg) {
        activeProgressCallback({
          phase: "worker",
          status: msg.status || "initializing",
          workerProgress:
            typeof msg.progress === "number" ? msg.progress : 0
        });
      }
    }

    function workerErrorHandler(err) {
      lastWorkerError = formatErrorDetail(err, "Tesseract worker initialization error");
      console.error("[OCR Worker Error]", lastWorkerError, err);
    }

    const workerOptions = httpMode
      ? {
          workerBlobURL: false,
          workerPath: base + "lib/worker.min.js",
          corePath: base + "lib",
          langPath: base + "lib",
          gzip: true,
          logger: workerLogger,
          errorHandler: workerErrorHandler
        }
      : {
          workerBlobURL: true,
          workerPath: TESS_WORKER_REMOTE,
          corePath: TESS_CORE_REMOTE,
          langPath: TESS_LANG_REMOTE,
          gzip: true,
          logger: workerLogger,
          errorHandler: workerErrorHandler
        };

    // oem = 1 (LSTM_ONLY) matches tesseract-core-simd-lstm / tesseract-core-lstm
    sharedOcrWorkerPromise = window.Tesseract.createWorker(
      "eng",
      1,
      workerOptions
    ).catch(function (err) {
      if (!lastWorkerError) {
        lastWorkerError = formatErrorDetail(err, "Tesseract.createWorker failed");
      }
      sharedOcrWorkerPromise = null;
      throw err instanceof Error ? err : new Error(lastWorkerError);
    });

    return sharedOcrWorkerPromise;
  }

  // ==========================================================================
  // Image Preprocessing & PDF Rendering
  // ==========================================================================

  function preprocessCanvasForOcr(sourceCanvas) {
    const w = sourceCanvas.width;
    const h = sourceCanvas.height;
    const copy = document.createElement("canvas");
    copy.width = w;
    copy.height = h;
    const ctx = copy.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(sourceCanvas, 0, 0);

    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;

    // Gentle grayscale contrast enhancement to sharpen scanned text
    for (let i = 0; i < data.length; i += 4) {
      const lum =
        0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      let v = (lum - 128) * 1.35 + 132;
      if (v < 0) v = 0;
      else if (v > 255) v = 255;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }

    ctx.putImageData(imgData, 0, 0);
    return copy;
  }

  function preprocessCheckCanvasForOcr(sourceCanvas) {
    // Gentle grayscale without aggressive contrast clipping so thin digits (3 vs 8, 6 vs 8) stay distinct
    const w = sourceCanvas.width;
    const h = sourceCanvas.height;
    const copy = document.createElement("canvas");
    copy.width = w;
    copy.height = h;
    const ctx = copy.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(sourceCanvas, 0, 0);

    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    const lumBuf = new Uint8Array(w * h);

    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      const lum = Math.round(
        0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
      );
      lumBuf[p] = lum;
      data[i] = lum;
      data[i + 1] = lum;
      data[i + 2] = lum;
      data[i + 3] = 255;
    }

    // Remove long solid horizontal and vertical table border lines while preserving intersecting letters
    const darkThresh = 175;
    const eraseMask = new Uint8Array(w * h);
    const minHRun = Math.max(80, Math.floor(w * 0.08));
    const minVRun = Math.max(60, Math.floor(h * 0.04));
    const maxGap = 2;

    // 1. Horizontal runs (table top/bottom borders)
    for (let y = 0; y < h; y++) {
      const rowOff = y * w;
      let runStart = -1;
      let lastDark = -1;
      for (let x = 0; x <= w; x++) {
        const isDark = x < w && lumBuf[rowOff + x] < darkThresh;
        if (isDark) {
          if (runStart === -1) runStart = x;
          lastDark = x;
        } else if (runStart !== -1 && (x === w || x - lastDark > maxGap)) {
          if (lastDark - runStart + 1 >= minHRun) {
            for (let rx = runStart; rx <= lastDark; rx++) {
              const hasAbove = y - 4 >= 0 && lumBuf[(y - 4) * w + rx] < darkThresh;
              const hasBelow = y + 4 < h && lumBuf[(y + 4) * w + rx] < darkThresh;
              if (!(hasAbove && hasBelow)) {
                eraseMask[rowOff + rx] = 1;
                if (y > 0 && lumBuf[(y - 1) * w + rx] >= darkThresh && lumBuf[(y - 1) * w + rx] < 235) {
                  eraseMask[(y - 1) * w + rx] = 1;
                }
                if (y + 1 < h && lumBuf[(y + 1) * w + rx] >= darkThresh && lumBuf[(y + 1) * w + rx] < 235) {
                  eraseMask[(y + 1) * w + rx] = 1;
                }
              }
            }
          }
          runStart = -1;
          lastDark = -1;
        }
      }
    }

    // 2. Vertical runs (table column dividers & borders on rotated scans)
    for (let x = 0; x < w; x++) {
      let runStart = -1;
      let lastDark = -1;
      for (let y = 0; y <= h; y++) {
        const isDark = y < h && lumBuf[y * w + x] < darkThresh;
        if (isDark) {
          if (runStart === -1) runStart = y;
          lastDark = y;
        } else if (runStart !== -1 && (y === h || y - lastDark > maxGap)) {
          if (lastDark - runStart + 1 >= minVRun) {
            for (let ry = runStart; ry <= lastDark; ry++) {
              const hasLeft = x - 4 >= 0 && lumBuf[ry * w + (x - 4)] < darkThresh;
              const hasRight = x + 4 < w && lumBuf[ry * w + (x + 4)] < darkThresh;
              if (!(hasLeft && hasRight)) {
                eraseMask[ry * w + x] = 1;
                if (x > 0 && lumBuf[ry * w + (x - 1)] >= darkThresh && lumBuf[ry * w + (x - 1)] < 235) {
                  eraseMask[ry * w + (x - 1)] = 1;
                }
                if (x + 1 < w && lumBuf[ry * w + (x + 1)] >= darkThresh && lumBuf[ry * w + (x + 1)] < 235) {
                  eraseMask[ry * w + (x + 1)] = 1;
                }
              }
            }
          }
          runStart = -1;
          lastDark = -1;
        }
      }
    }

    // Apply erasure to white
    for (let p = 0; p < lumBuf.length; p++) {
      if (eraseMask[p]) {
        const i = p * 4;
        data[i] = 255;
        data[i + 1] = 255;
        data[i + 2] = 255;
      }
    }

    ctx.putImageData(imgData, 0, 0);
    return copy;
  }

  function cropNonEmptyStubArea(sourceCanvas) {
    const w = sourceCanvas.width;
    const h = sourceCanvas.height;
    const ctx = sourceCanvas.getContext("2d", { willReadFrequently: true });
    const data = ctx.getImageData(0, 0, w, h).data;

    // Sample on a 4px grid to quickly locate rows/cols with real ink (ignoring isolated dust)
    const step = 4;
    let minX = w, minY = h, maxX = 0, maxY = 0;
    const rowCounts = new Uint16Array(Math.ceil(h / step));
    const colCounts = new Uint16Array(Math.ceil(w / step));

    for (let y = 0; y < h; y += step) {
      const rIdx = (y / step) | 0;
      for (let x = 0; x < w; x += step) {
        const idx = (y * w + x) * 4;
        if (data[idx] < 185) {
          rowCounts[rIdx]++;
          colCounts[(x / step) | 0]++;
        }
      }
    }

    for (let r = 0; r < rowCounts.length; r++) {
      if (rowCounts[r] >= 3) {
        const y = r * step;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    for (let c = 0; c < colCounts.length; c++) {
      if (colCounts[c] >= 3) {
        const x = c * step;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
    }

    if (maxX <= minX + 40 || maxY <= minY + 40) return sourceCanvas;

    const pad = 40;
    const sx = Math.max(0, minX - pad);
    const sy = Math.max(0, minY - pad);
    const ex = Math.min(w, maxX + pad);
    const ey = Math.min(h, maxY + pad);
    const cw = ex - sx;
    const ch = ey - sy;

    // Only crop if it meaningfully trims empty margins (>15% area saved)
    if (cw * ch > w * h * 0.85) return sourceCanvas;

    const cropped = document.createElement("canvas");
    cropped.width = cw;
    cropped.height = ch;
    const cctx = cropped.getContext("2d");
    cctx.fillStyle = "#ffffff";
    cctx.fillRect(0, 0, cw, ch);
    cctx.drawImage(sourceCanvas, sx, sy, cw, ch, 0, 0, cw, ch);
    return cropped;
  }

  function loadImageBlobToCanvas(blob) {
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        resolve(canvas);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("Could not decode image file for OCR."));
      };
      img.src = url;
    });
  }

  function buildLinesFromPdfTextContent(textContent) {
    const items = (textContent && textContent.items) || [];
    const rows = [];

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const str = String(it.str || "").trim();
      if (!str) continue;
      const y = it.transform ? Math.round(it.transform[5] / 4) * 4 : 0;
      const x = it.transform ? it.transform[4] : 0;

      let row = rows.find((r) => Math.abs(r.y - y) <= 5);
      if (!row) {
        row = { y: y, chunks: [] };
        rows.push(row);
      }
      row.chunks.push({ x: x, text: str });
    }

    rows.sort((a, b) => b.y - a.y);

    const lines = [];
    for (let i = 0; i < rows.length; i++) {
      rows[i].chunks.sort((a, b) => a.x - b.x);
      const text = rows[i].chunks.map((c) => c.text).join(" ").trim();
      if (text) {
        const words = text.split(/\s+/).map((w) => ({
          text: w,
          confidence: 99
        }));
        lines.push({ text: text, confidence: 99, words: words });
      }
    }
    return lines;
  }

  function buildLinesFromTesseractData(data) {
    const lines = [];
    const rawLines = Array.isArray(data && data.lines) ? data.lines : [];

    if (rawLines.length > 0) {
      for (let i = 0; i < rawLines.length; i++) {
        const ln = rawLines[i];
        const txt = String(ln.text || "").trim();
        if (!txt) continue;
        const words = Array.isArray(ln.words)
          ? ln.words.map((w) => ({
              text: String(w.text || "").trim(),
              confidence: typeof w.confidence === "number" ? w.confidence : 80
            }))
          : [];
        lines.push({
          text: txt,
          confidence: typeof ln.confidence === "number" ? ln.confidence : 80,
          words: words
        });
      }
      return lines;
    }

    const fallbackText = String((data && data.text) || "");
    const split = fallbackText.split(/\r?\n/);
    const allWords = Array.isArray(data && data.words) ? data.words : [];
    for (let i = 0; i < split.length; i++) {
      const t = split[i].trim();
      if (!t) continue;
      lines.push({
        text: t,
        confidence: typeof data.confidence === "number" ? data.confidence : 80,
        words: allWords.map((w) => ({
          text: String(w.text || "").trim(),
          confidence: typeof w.confidence === "number" ? w.confidence : 80
        }))
      });
    }
    return lines;
  }

  // ==========================================================================
  // OCR Confidence & Ambiguous Character Validator (0/O, 1/I, 5/S, 8/B)
  // ==========================================================================

  const CONFUSABLE_PAIRS = [
    { a: "0", b: "O", label: "0/O" },
    { a: "1", b: "I", label: "1/I" },
    { a: "5", b: "S", label: "5/S" },
    { a: "8", b: "B", label: "8/B" }
  ];

  function normalizeAmbiguousKey(value) {
    return String(value || "")
      .toUpperCase()
      .replace(/[O]/g, "0")
      .replace(/[IL]/g, "1")
      .replace(/[S]/g, "5")
      .replace(/[B]/g, "8")
      .replace(/[^A-Z0-9]/g, "");
  }

  function findTokenConfidence(token, lineWords, fallbackConfidence) {
    const fb = typeof fallbackConfidence === "number" ? fallbackConfidence : 80;
    if (!token || !Array.isArray(lineWords) || lineWords.length === 0) {
      return fb;
    }
    const cleanTarget = token.replace(/[^A-Za-z0-9]/g, "").toLowerCase();
    for (let i = 0; i < lineWords.length; i++) {
      const w = lineWords[i];
      const cleanW = String(w.text || "")
        .replace(/[^A-Za-z0-9]/g, "")
        .toLowerCase();
      if (!cleanW) continue;
      if (
        cleanW === cleanTarget ||
        (cleanTarget.length >= 3 &&
          (cleanW.includes(cleanTarget) || cleanTarget.includes(cleanW)))
      ) {
        return typeof w.confidence === "number" ? w.confidence : fb;
      }
    }

    const parts = token
      .split(/[-_/]+/)
      .map((s) => s.replace(/[^A-Za-z0-9]/g, "").toLowerCase())
      .filter((s) => s.length >= 2);
    if (parts.length > 1) {
      const matched = [];
      for (let p = 0; p < parts.length; p++) {
        const part = parts[p];
        for (let i = 0; i < lineWords.length; i++) {
          const w = lineWords[i];
          const cleanW = String(w.text || "")
            .replace(/[^A-Za-z0-9]/g, "")
            .toLowerCase();
          if (cleanW && (cleanW === part || cleanW.includes(part))) {
            matched.push(typeof w.confidence === "number" ? w.confidence : fb);
            break;
          }
        }
      }
      if (matched.length > 0) {
        return Math.min.apply(null, matched);
      }
    }

    return fb;
  }

  /**
   * Analyzes a financial identifier (Invoice Number / Document Number) for
   * OCR confidence and 0/O, 1/I, 5/S, 8/B confusable characters.
   * IMPORTANT: Never auto-mutates financial numbers.
   */
  function analyzeFinancialId(rawValue, numericConfidence, manuallyConfirmed) {
    const val = String(rawValue || "").trim();
    if (manuallyConfirmed) {
      return {
        confidenceLevel: "HIGH",
        suspiciousFlags: [],
        reason: "Confirmed manually by user"
      };
    }

    if (!val) {
      return {
        confidenceLevel: "LOW",
        suspiciousFlags: ["MISSING_ID"],
        reason: "Missing or unreadable identifier"
      };
    }

    const flags = [];
    const reasons = [];
    const upper = val.toUpperCase();
    const conf = typeof numericConfidence === "number" ? numericConfidence : 75;

    // Inspect numeric-heavy tail/segments for embedded confusable letters O, I, S, B
    const segments = upper.split(/[-/\s]+/).filter(Boolean);
    let hasEmbeddedLetterInNumeric = false;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const digitCount = (seg.match(/\d/g) || []).length;
      if (digitCount === 0) continue; // pure alpha prefix like "INV" or "DOC" is normal

      if (/O/.test(seg)) {
        hasEmbeddedLetterInNumeric = true;
        flags.push("0/O");
        reasons.push('Letter "O" inside numeric segment "' + seg + '" (possible 0/O)');
      }
      if (/I/.test(seg)) {
        hasEmbeddedLetterInNumeric = true;
        flags.push("1/I");
        reasons.push('Letter "I" inside numeric segment "' + seg + '" (possible 1/I)');
      }
      if (/S/.test(seg) && digitCount >= 2) {
        hasEmbeddedLetterInNumeric = true;
        flags.push("5/S");
        reasons.push('Letter "S" inside numeric segment "' + seg + '" (possible 5/S)');
      }
      if (/B/.test(seg) && digitCount >= 2) {
        hasEmbeddedLetterInNumeric = true;
        flags.push("8/B");
        reasons.push('Letter "B" inside numeric segment "' + seg + '" (possible 8/B)');
      }
    }

    // Also warn if OCR word confidence is mediocre and confusable digits appear
    if (!hasEmbeddedLetterInNumeric && conf < 86) {
      for (let i = 0; i < CONFUSABLE_PAIRS.length; i++) {
        const pair = CONFUSABLE_PAIRS[i];
        if (upper.includes(pair.a)) {
          flags.push(pair.label);
        }
      }
      if (flags.length > 0) {
        reasons.push(
          "Moderate OCR confidence (" +
            Math.round(conf) +
            "%) on confusable digits (" +
            flags.join(", ") +
            ")"
        );
      }
    }

    const uniqueFlags = Array.from(new Set(flags));
    let level = "HIGH";

    if (conf < 65 || (hasEmbeddedLetterInNumeric && conf < 80)) {
      level = "LOW";
    } else if (conf < 85 || hasEmbeddedLetterInNumeric || uniqueFlags.length > 0) {
      level = "MEDIUM";
    }

    if (reasons.length === 0 && level !== "HIGH") {
      reasons.push("OCR confidence " + Math.round(conf) + "%");
    }

    return {
      confidenceLevel: level,
      suspiciousFlags: uniqueFlags,
      reason: reasons.join("; ")
    };
  }

  // ==========================================================================
  // Parsing Helpers (Dates, Amounts, Identifiers)
  // ==========================================================================

  function parseCurrencyNumber(str) {
    if (typeof str === "number") return Number.isFinite(str) ? str : null;
    const s = String(str || "").trim();
    if (!s) return null;
    const isParenNeg = /^\(.*\)$/.test(s);
    const cleaned = s.replace(/[$,\s()]/g, "");
    if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) return null;
    const num = parseFloat(cleaned);
    if (!Number.isFinite(num)) return null;
    return isParenNeg ? -Math.abs(num) : num;
  }

  function formatCurrency(num) {
    if (typeof num !== "number" || !Number.isFinite(num)) return "—";
    return (
      "$" +
      num.toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      })
    );
  }

  function extractAmountsFromLine(lineText) {
    const matches = [];
    const regex = /(?:\$|\b)(\d{1,3}(?:,\d{3})*\.\d{2}|\d+\.\d{2})\b/g;
    let m;
    while ((m = regex.exec(lineText)) !== null) {
      const val = parseCurrencyNumber(m[1]);
      if (val !== null) {
        matches.push({
          raw: m[0],
          value: val,
          index: m.index,
          end: m.index + m[0].length
        });
      }
    }
    return matches;
  }

  function extractDateFromLine(lineText) {
    const m1 = lineText.match(/\b(\d{4}[-/]\d{2}[-/]\d{2})\b/);
    if (m1) return { raw: m1[1], index: m1.index, end: m1.index + m1[0].length };
    const m2 = lineText.match(/\b(\d{1,2}[-/]\d{1,2}[-/]\d{2,4})\b/);
    if (m2) return { raw: m2[1], index: m2.index, end: m2.index + m2[0].length };
    return null;
  }

  const STOPWORDS_ID = new Set([
    "INVOICE",
    "NUMBER",
    "DATE",
    "AMOUNT",
    "TOTAL",
    "VENDOR",
    "DESCRIPTION",
    "DEBIT",
    "CREDIT",
    "SESSION",
    "REPORT",
    "POSTING",
    "DOCUMENT",
    "PAYMENT",
    "ELECTRONIC",
    "NOTIFICATION",
    "GENERAL",
    "LEDGER",
    "TRANSACTIONS",
    "UNPOSTED",
    "PAGE",
    "FUND",
    "BALANCE"
  ]);

  function looksLikeFinancialId(token) {
    const clean = String(token || "").replace(/^#+|[,;:]+$/g, "");
    if (!clean || clean.length < 3 || clean.length > 32) return false;
    if (STOPWORDS_ID.has(clean.toUpperCase())) return false;
    // Reject dates or decimal currency
    if (/^\d{4}[-/]\d{2}[-/]\d{2}$/.test(clean)) return false;
    if (/^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}$/.test(clean)) return false;
    if (/^\$?\d[\d,]*\.\d{2}$/.test(clean)) return false;
    // Must contain at least two digits (or one digit + prefix with hyphen)
    const digits = (clean.match(/\d/g) || []).length;
    if (digits < 2) return false;
    return /^[A-Za-z0-9][A-Za-z0-9\-_/]*$/.test(clean);
  }

  function cleanIdToken(token) {
    return String(token || "")
      .trim()
      .replace(/^#+/, "")
      .replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, "");
  }

  function extractFinancialIdFromTokens(tokens, lineText) {
    for (let t = 0; t < tokens.length; t++) {
      const cleaned = cleanIdToken(tokens[t]);
      if (!looksLikeFinancialId(cleaned)) continue;

      let combined = cleaned;
      let lastIdx = t;

      while (lastIdx + 1 < tokens.length) {
        const curRaw = tokens[lastIdx];
        const nextTok = tokens[lastIdx + 1];
        const caseA =
          /^-[A-Za-z0-9][A-Za-z0-9\-_/]*$/.test(nextTok) &&
          /\d/.test(nextTok) &&
          !/^\$?\d[\d,]*\.\d{2}$/.test(nextTok.slice(1));
        const caseB =
          curRaw.endsWith("-") &&
          /^[A-Za-z0-9][A-Za-z0-9\-_/]*$/.test(nextTok) &&
          /\d/.test(nextTok) &&
          !/^\d{4}[-/]\d{2}[-/]\d{2}$/.test(nextTok) &&
          !/^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}$/.test(nextTok) &&
          !/^\$?\d[\d,]*\.\d{2}$/.test(nextTok);
        if (!caseA && !caseB) break;

        combined += "-" + cleanIdToken(nextTok);
        lastIdx += 1;
      }

      let pos = lineText.indexOf(tokens[t]);
      let endPos = pos >= 0 ? pos + tokens[t].length : 0;
      for (let k = t + 1; k <= lastIdx; k++) {
        const nextPos = lineText.indexOf(tokens[k], endPos);
        if (nextPos >= 0) {
          endPos = nextPos + tokens[k].length;
        }
      }

      return {
        id: combined,
        firstTokenIdx: t,
        lastTokenIdx: lastIdx,
        endPos: endPos
      };
    }
    return null;
  }

  // ==========================================================================
  // EPN Extractor (Multi-Page, Multi-Invoice)
  // ==========================================================================

  function extractEPNData(pages, fileName) {
    const records = [];
    let currentVendor = "";
    let documentTotalAmount = null;

    // Pass 1: find overall vendor & total amount
    for (let p = 0; p < pages.length; p++) {
      const page = pages[p];
      const lines = page.lines || [];
      for (let i = 0; i < lines.length; i++) {
        const text = lines[i].text;
        const vMatch = text.match(
          /^(?:Vendor(?:\s*Name)?|Payee|Remit\s*To)\s*[:\-]\s*(.+)$/i
        );
        if (vMatch && vMatch[1].trim() && !currentVendor) {
          currentVendor = vMatch[1].trim();
        }
        const tMatch = text.match(
          /(?:Total\s*(?:Amount|Payment|Paid)?|Grand\s*Total)\s*[:\-]?\s*\$?\s*(\d{1,3}(?:,\d{3})*\.\d{2}|\d+\.\d{2})/i
        );
        if (tMatch) {
          const parsedTotal = parseCurrencyNumber(tMatch[1]);
          if (parsedTotal !== null) documentTotalAmount = parsedTotal;
        }
      }
    }

    // Pass 2: extract ALL invoice rows across ALL pages
    for (let p = 0; p < pages.length; p++) {
      const page = pages[p];
      const lines = page.lines || [];
      let pageVendor = currentVendor;
      let pendingBlock = null;

      for (let i = 0; i < lines.length; i++) {
        const ln = lines[i];
        const text = ln.text.trim();
        if (!text) continue;

        // Track vendor updates per page if multiple vendors exist
        const vMatch = text.match(
          /^(?:Vendor(?:\s*Name)?|Payee)\s*[:\-]\s*(.+)$/i
        );
        if (vMatch && vMatch[1].trim()) {
          pageVendor = vMatch[1].trim();
          continue;
        }

        // Skip obvious summary/header lines
        if (
          /^(?:ELECTRONIC\s+PAYMENT|PAYMENT\s+NOTIFICATION|INVOICE\s+NUMBER\s*\|?\s*DATE|TOTAL\s+AMOUNT|GRAND\s+TOTAL|PAGE\s+\d+)/i.test(
            text
          )
        ) {
          continue;
        }

        // Style A: Key-Value Invoice block ("Invoice #: INV-1001" or single-line KV)
        const kvInv = text.match(
          /^(?:Invoice\s*(?:Number|No\.?|#)\s*[:\-]?\s*|Inv\.?\s*#\s*[:\-]?\s*|Inv\.?\s*:\s*)([A-Za-z0-9][A-Za-z0-9\-_/]*)/i
        );
        if (kvInv) {
          if (pendingBlock && pendingBlock.ocrOriginalInvoiceNumber) {
            records.push(pendingBlock);
            pendingBlock = null;
          }
          const rawId = cleanIdToken(kvInv[1]);
          const wordConf = findTokenConfidence(rawId, ln.words, ln.confidence);
          const analysis = analyzeFinancialId(rawId, wordConf, false);
          const inlineAmounts = extractAmountsFromLine(text);
          const inlineDate = extractDateFromLine(text);

          const block = {
            id: "epn_" + fileName + "_" + page.pageNumber + "_" + records.length,
            fileName: fileName,
            pageNumber: page.pageNumber,
            vendorName: pageVendor || "Unknown Vendor",
            ocrOriginalInvoiceNumber: rawId,
            confirmedInvoiceNumber: rawId,
            manuallyConfirmed: false,
            invoiceDate: inlineDate ? inlineDate.raw : "",
            description: "",
            amount: null,
            totalAmount: documentTotalAmount,
            ocrConfidence: Math.round(wordConf),
            confidenceLevel: analysis.confidenceLevel,
            suspiciousFlags: analysis.suspiciousFlags,
            reviewReason: analysis.reason
          };

          if (inlineAmounts.length > 0) {
            const amtObj = inlineAmounts[inlineAmounts.length - 1];
            block.amount = amtObj.value;
            const descMatch = text.match(/Description\s*[:\-]\s*(.+?)(?=\s+(?:Amount|Date)\s*[:\-]|\$|\s*$)/i);
            block.description = descMatch ? descMatch[1].trim() : "—";
            records.push(block);
            pendingBlock = null;
          } else {
            pendingBlock = block;
          }
          continue;
        }

        if (pendingBlock) {
          const kvDate = text.match(/^(?:Invoice\s*)?Date\s*[:\-]\s*(.+)$/i);
          if (kvDate) {
            pendingBlock.invoiceDate = kvDate[1].trim();
            continue;
          }
          const kvDesc = text.match(/^Description\s*[:\-]\s*(.+)$/i);
          if (kvDesc) {
            pendingBlock.description = kvDesc[1].trim();
            continue;
          }
          const kvAmt = text.match(
            /^Amount\s*[:\-]\s*\$?\s*(\d{1,3}(?:,\d{3})*\.\d{2}|\d+\.\d{2})/i
          );
          if (kvAmt) {
            pendingBlock.amount = parseCurrencyNumber(kvAmt[1]);
            records.push(pendingBlock);
            pendingBlock = null;
            continue;
          }
        }

        // Style B: Tabular line with Invoice Number + optional Date + Description + Amount
        const amounts = extractAmountsFromLine(text);
        if (amounts.length === 0) continue;

        const tokens = text.split(/[\s|]+/).filter(Boolean);
        const idMatch = extractFinancialIdFromTokens(tokens, text);
        if (!idMatch) continue;
        const candidateId = idMatch.id;

        const dateInfo = extractDateFromLine(text);
        const amountObj = amounts[amounts.length - 1];

        // Extract description between date/ID and amount
        let desc = text;
        let descStart = idMatch.endPos;
        if (dateInfo && dateInfo.end > descStart) {
          descStart = dateInfo.end;
        }
        if (amountObj.index > descStart) {
          desc = text
            .slice(descStart, amountObj.index)
            .replace(/^[\s|:\-]+|[\s|:\-]+$/g, "")
            .trim();
        } else {
          desc = "";
        }

        const wordConf = findTokenConfidence(
          candidateId,
          ln.words,
          ln.confidence
        );
        const analysis = analyzeFinancialId(candidateId, wordConf, false);

        records.push({
          id: "epn_" + fileName + "_" + page.pageNumber + "_" + records.length,
          fileName: fileName,
          pageNumber: page.pageNumber,
          vendorName: pageVendor || "Unknown Vendor",
          ocrOriginalInvoiceNumber: candidateId,
          confirmedInvoiceNumber: candidateId,
          manuallyConfirmed: false,
          invoiceDate: dateInfo ? dateInfo.raw : "",
          description: desc || "—",
          amount: amountObj.value,
          totalAmount: documentTotalAmount,
          ocrConfidence: Math.round(wordConf),
          confidenceLevel: analysis.confidenceLevel,
          suspiciousFlags: analysis.suspiciousFlags,
          reviewReason: analysis.reason
        });
      }

      if (pendingBlock && pendingBlock.ocrOriginalInvoiceNumber) {
        records.push(pendingBlock);
        pendingBlock = null;
      }
    }

    // Fill totalAmount fallback if document total line wasn't explicitly read
    if (documentTotalAmount === null && records.length > 0) {
      const sum = records.reduce(
        (acc, r) => acc + (typeof r.amount === "number" ? r.amount : 0),
        0
      );
      if (sum > 0) {
        for (let i = 0; i < records.length; i++) {
          records[i].totalAmount = Math.round(sum * 100) / 100;
        }
      }
    }

    return records;
  }

  // ==========================================================================
  // Session Reports Extractor (Multi-Page, Multi-Session Grouping)
  // ==========================================================================

  function extractSessionReportData(pages, fileName) {
    const records = [];
    let currentSessionId = "UNSPECIFIED";
    let currentPostingDate = "";
    let currentVendorFallback = "";

    for (let p = 0; p < pages.length; p++) {
      const page = pages[p];
      const lines = page.lines || [];

      for (let i = 0; i < lines.length; i++) {
        const ln = lines[i];
        const text = ln.text.trim();
        if (!text) continue;

        // Detect Session ID / Report ID boundaries so different sessions don't merge
        const sessMatch = text.match(
          /(?:Session\s*(?:ID|No\.?|#)|Report\s*(?:ID|No\.?|#)|Batch\s*(?:ID|No\.?|#))\s*[:\-]\s*([A-Za-z0-9\-_/]+)/i
        );
        if (sessMatch && sessMatch[1]) {
          currentSessionId = cleanIdToken(sessMatch[1]);
        }

        const postMatch = text.match(
          /(?:Posting\s*Date|Session\s*Date|Report\s*Date)\s*[:\-]\s*(\d{4}[-/]\d{2}[-/]\d{2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})/i
        );
        if (postMatch && postMatch[1]) {
          currentPostingDate = postMatch[1].trim();
        }

        const vendHdr = text.match(
          /^(?:Name\s*\/\s*Vendor|Vendor(?:\s*Name)?)\s*[:\-]\s*(.+)$/i
        );
        if (vendHdr && vendHdr[1].trim()) {
          currentVendorFallback = vendHdr[1].trim();
          continue;
        }

        if (
          /^(?:UNPOSTED\s+GENERAL|GENERAL\s+LEDGER|SESSION\s+REPORT|DOCUMENT\s+NUMBER|TOTAL\s+(?:DEBIT|CREDIT)|PAGE\s+\d+)/i.test(
            text
          )
        ) {
          continue;
        }

        const amounts = extractAmountsFromLine(text);
        if (amounts.length === 0) continue;

        const tokens = text.split(/[\s|]+/).filter(Boolean);
        const idMatch = extractFinancialIdFromTokens(tokens, text);
        if (!idMatch) continue;
        const docNumber = idMatch.id;

        let debit = 0;
        let credit = 0;
        if (amounts.length >= 2) {
          debit = amounts[amounts.length - 2].value;
          credit = amounts[amounts.length - 1].value;
        } else {
          const isCreditFallback =
            /\b[0O]\.[0O]{2}\s+\$?\d/.test(text) ||
            /\b(?:credit|clearing)\b/i.test(text);
          if (isCreditFallback) {
            debit = 0;
            credit = amounts[0].value;
          } else {
            debit = amounts[0].value;
            credit = 0;
          }
        }

        const firstAmtIdx =
          amounts.length >= 2
            ? amounts[amounts.length - 2].index
            : amounts[0].index;

        let middleStart = idMatch.endPos;
        const inlineDate = extractDateFromLine(text.slice(middleStart, firstAmtIdx));
        let rowPostingDate = currentPostingDate;
        if (inlineDate) {
          rowPostingDate = inlineDate.raw;
          middleStart += inlineDate.end;
        }

        const middleText = text
          .slice(middleStart, firstAmtIdx)
          .replace(/^[\s|:\-]+|[\s|:\-]+$/g, "")
          .trim();

        // Split vendor name vs description if separated by "  " or " | " or known entity suffixes
        let vendorName = currentVendorFallback || "—";
        let txDesc = middleText;

        const doubleSpaceSplit = middleText.split(/\s{2,}|\s*\|\s*/);
        if (doubleSpaceSplit.length >= 2) {
          vendorName = doubleSpaceSplit[0].trim();
          txDesc = doubleSpaceSplit.slice(1).join(" · ").trim();
        } else {
          const entityMatch = middleText.match(
            /^(.+?\b(?:LLC|Inc\.?|Co\.?|Corp\.?|Ltd\.?|LP|LLP|Group|Services|Center|Church|District))\s+(.+)$/i
          );
          if (entityMatch) {
            vendorName = entityMatch[1].trim();
            txDesc = entityMatch[2].trim();
          }
        }

        const wordConf = findTokenConfidence(
          docNumber,
          ln.words,
          ln.confidence
        );
        const analysis = analyzeFinancialId(docNumber, wordConf, false);

        records.push({
          id:
            "ses_" +
            fileName +
            "_" +
            page.pageNumber +
            "_" +
            records.length,
          fileName: fileName,
          pageNumber: page.pageNumber,
          sessionId: currentSessionId,
          postingDate: rowPostingDate,
          vendorName: vendorName,
          ocrOriginalDocumentNumber: docNumber,
          confirmedDocumentNumber: docNumber,
          manuallyConfirmed: false,
          transactionDescription: txDesc || "—",
          debit: debit,
          credit: credit,
          documentDescription: txDesc || "—",
          ocrConfidence: Math.round(wordConf),
          confidenceLevel: analysis.confidenceLevel,
          suspiciousFlags: analysis.suspiciousFlags,
          reviewReason: analysis.reason
        });
      }
    }

    return records;
  }

  // ==========================================================================
  // Main Optical Recognition Function: opticalRecognition(file, options)
  // ==========================================================================

  /**
   * Executes real local OCR on all pages of a PDF or image file using
   * PDF.js (rendering) + Tesseract.js WebAssembly (LSTM recognition).
   *
   * @param {File|Blob} file
   * @param {Object} [options]
   * @returns {Promise<Object>} Structured JSON with pages, records, errors
   */
  async function opticalRecognition(file, options) {
    const opts = options || {};
    const docType = opts.docType === "session" ? "session" : "epn";
    const ocrMode = opts.ocrMode === "hybrid" ? "hybrid" : "ocr";
    const scale = typeof opts.scale === "number" ? opts.scale : 2.2;
    const onProgress =
      typeof opts.onProgress === "function" ? opts.onProgress : function () {};

    if (!file) {
      throw new Error("No file provided to opticalRecognition.");
    }

    const fileName = file.name || (docType === "epn" ? "epn-document" : "session-report");
    const mime = String(file.type || "").toLowerCase();
    const isPdf =
      mime === "application/pdf" || fileName.toLowerCase().endsWith(".pdf");

    const pages = [];
    const errors = [];
    const pageCanvases = [];

    if (isPdf) {
      const pdfjsLib = ensurePdfJsConfigured();
      const buffer = await file.arrayBuffer();
      const uint8 = new Uint8Array(buffer);
      const loadingTask = pdfjsLib.getDocument({ data: uint8 });
      const pdfDoc = await loadingTask.promise;
      const totalPages = pdfDoc.numPages;

      const worker = await getOrCreateOcrWorker(onProgress);

      for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
        onProgress({
          phase: "page",
          fileName: fileName,
          pageNumber: pageNum,
          totalPages: totalPages,
          statusText:
            "Processing " + fileName + " — page " + pageNum + " of " + totalPages
        });

        try {
          const page = await pdfDoc.getPage(pageNum);
          const viewport = page.getViewport({ scale: scale });
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(viewport.width);
          canvas.height = Math.round(viewport.height);
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          await page.render({ canvasContext: ctx, viewport: viewport }).promise;
          pageCanvases.push({
            pageNumber: pageNum,
            dataUrl: canvas.toDataURL("image/png")
          });

          let lines = [];
          let method = "tesseract-ocr";
          let meanConf = 0;

          if (ocrMode === "hybrid") {
            const textContent = await page.getTextContent();
            const pdfLines = buildLinesFromPdfTextContent(textContent);
            const charLen = pdfLines.reduce((s, l) => s + l.text.length, 0);
            if (charLen >= 40) {
              lines = pdfLines;
              method = "pdf-text";
              meanConf = 99;
            }
          }

          if (lines.length === 0) {
            const preCanvas = preprocessCanvasForOcr(canvas);
            const result = await worker.recognize(preCanvas);
            const data = (result && result.data) || {};
            lines = buildLinesFromTesseractData(data);
            meanConf =
              typeof data.confidence === "number" ? Math.round(data.confidence) : 0;
          }

          pages.push({
            pageNumber: pageNum,
            width: canvas.width,
            height: canvas.height,
            method: method,
            confidence: meanConf,
            text: lines.map((l) => l.text).join("\n"),
            lines: lines
          });
        } catch (pageErr) {
          const detail = formatErrorDetail(
            pageErr || lastWorkerError,
            "Failed to process page " + pageNum
          );
          errors.push({
            fileName: fileName,
            pageNumber: pageNum,
            message:
              lastWorkerError && detail.indexOf(lastWorkerError) === -1
                ? detail + " (" + lastWorkerError + ")"
                : detail
          });
        }
      }
    } else {
      // Image input (PNG/JPEG/etc.) — single page real OCR
      onProgress({
        phase: "page",
        fileName: fileName,
        pageNumber: 1,
        totalPages: 1,
        statusText: "Running OCR on " + fileName + " (image)..."
      });

      try {
        const canvas = await loadImageBlobToCanvas(file);
        pageCanvases.push({
          pageNumber: 1,
          dataUrl: canvas.toDataURL("image/png")
        });
        const worker = await getOrCreateOcrWorker(onProgress);
        const preCanvas = preprocessCanvasForOcr(canvas);
        const result = await worker.recognize(preCanvas);
        const data = (result && result.data) || {};
        const lines = buildLinesFromTesseractData(data);
        const meanConf =
          typeof data.confidence === "number" ? Math.round(data.confidence) : 0;

        pages.push({
          pageNumber: 1,
          width: canvas.width,
          height: canvas.height,
          method: "tesseract-ocr",
          confidence: meanConf,
          text: lines.map((l) => l.text).join("\n"),
          lines: lines
        });
      } catch (imgErr) {
        const detail = formatErrorDetail(
          imgErr || lastWorkerError,
          "Failed to run OCR on image"
        );
        errors.push({
          fileName: fileName,
          pageNumber: 1,
          message:
            lastWorkerError && detail.indexOf(lastWorkerError) === -1
              ? detail + " (" + lastWorkerError + ")"
              : detail
        });
      }
    }

    const records =
      docType === "session"
        ? extractSessionReportData(pages, fileName)
        : extractEPNData(pages, fileName);

    return {
      fileName: fileName,
      docType: docType,
      totalPages: pages.length + errors.length,
      processedAt: new Date().toISOString(),
      engine: "Tesseract.js 5.1.1 (WebAssembly LSTM) + PDF.js 3.11.174",
      ocrMode: ocrMode,
      pages: pages,
      pageImages: pageCanvases,
      records: records,
      errors: errors
    };
  }

  // ==========================================================================
  // Reconciliation Engine: reconcileEPNWithSessions(epnData, sessionData)
  // ==========================================================================

  function flattenInputRecords(input) {
    if (!input) return [];
    if (Array.isArray(input)) {
      const out = [];
      for (let i = 0; i < input.length; i++) {
        const item = input[i];
        if (item && Array.isArray(item.records)) {
          out.push.apply(out, item.records);
        } else if (item && typeof item === "object") {
          out.push(item);
        }
      }
      return out;
    }
    if (Array.isArray(input.records)) {
      return input.records.slice();
    }
    return [];
  }

  function resolveNumericConfidence(rec) {
    if (rec && typeof rec.ocrConfidence === "number") {
      return rec.ocrConfidence;
    }
    if (rec && rec.confidenceLevel === "LOW") return 50;
    if (rec && rec.confidenceLevel === "MEDIUM") return 75;
    return 92;
  }

  /**
   * Reconciles all extracted EPN invoices against all Session Report document
   * lines without assuming 1:1 mapping or auto-correcting OCR numbers.
   */
  function reconcileEPNWithSessions(epnData, sessionData) {
    const rawEpn = flattenInputRecords(epnData);
    const rawSess = flattenInputRecords(sessionData);

    // 1. Normalize EPN entries & detect duplicate invoice numbers across EPNs
    const epnItems = rawEpn.map((r, idx) => {
      const orig = String(
        r.ocrOriginalInvoiceNumber ?? r.invoiceNumber ?? ""
      ).trim();
      const confVal = String(
        r.confirmedInvoiceNumber ?? orig
      ).trim();
      const numConf = resolveNumericConfidence(r);
      const analysis = analyzeFinancialId(
        confVal,
        numConf,
        Boolean(r.manuallyConfirmed)
      );
      return {
        id: r.id || "epn_" + idx,
        fileName: r.fileName || "EPN",
        pageNumber: r.pageNumber || 1,
        vendorName: r.vendorName || "—",
        ocrOriginalInvoiceNumber: orig,
        confirmedInvoiceNumber: confVal,
        manuallyConfirmed: Boolean(r.manuallyConfirmed),
        invoiceDate: r.invoiceDate || "",
        description: r.description || "—",
        amount: typeof r.amount === "number" ? r.amount : parseCurrencyNumber(r.amount),
        totalAmount:
          typeof r.totalAmount === "number"
            ? r.totalAmount
            : parseCurrencyNumber(r.totalAmount),
        ocrConfidence: numConf,
        confidenceLevel: analysis.confidenceLevel,
        suspiciousFlags: analysis.suspiciousFlags,
        reviewReason: analysis.reason
      };
    });

    const epnExactCounts = new Map();
    for (let i = 0; i < epnItems.length; i++) {
      const k = epnItems[i].confirmedInvoiceNumber.toUpperCase();
      if (!k) continue;
      epnExactCounts.set(k, (epnExactCounts.get(k) || 0) + 1);
    }

    // 2. Group Session lines within the SAME (sessionId, documentNumber) so
    //    multi-line accounting entries (e.g. Debit + Credit) belong to one doc,
    //    while tracking duplicates across different sessions or duplicate lines.
    const sessionGroupMap = new Map();
    const sessionGroups = [];

    for (let i = 0; i < rawSess.length; i++) {
      const s = rawSess[i];
      const origDoc = String(
        s.ocrOriginalDocumentNumber ?? s.documentNumber ?? ""
      ).trim();
      const confDoc = String(
        s.confirmedDocumentNumber ?? origDoc
      ).trim();
      const sessionId = String(s.sessionId || "UNSPECIFIED").trim();
      const numConf = resolveNumericConfidence(s);
      const analysis = analyzeFinancialId(
        confDoc,
        numConf,
        Boolean(s.manuallyConfirmed)
      );

      const groupKey = sessionId.toUpperCase() + "::" + confDoc.toUpperCase();
      let grp = sessionGroupMap.get(groupKey);
      const debitVal = typeof s.debit === "number" ? s.debit : parseCurrencyNumber(s.debit) || 0;
      const creditVal = typeof s.credit === "number" ? s.credit : parseCurrencyNumber(s.credit) || 0;

      if (!grp) {
        grp = {
          id: s.id || "ses_grp_" + sessionGroups.length,
          fileName: s.fileName || "Session Report",
          pageNumber: s.pageNumber || 1,
          pageNumbers: [s.pageNumber || 1],
          sessionId: sessionId,
          postingDate: s.postingDate || "",
          vendorName: s.vendorName || "—",
          ocrOriginalDocumentNumber: origDoc,
          confirmedDocumentNumber: confDoc,
          manuallyConfirmed: Boolean(s.manuallyConfirmed),
          totalDebit: debitVal,
          totalCredit: creditVal,
          effectiveAmount: debitVal > 0 ? debitVal : creditVal,
          lineCount: 1,
          ocrConfidence: numConf,
          confidenceLevel: analysis.confidenceLevel,
          suspiciousFlags: analysis.suspiciousFlags.slice(),
          reviewReason: analysis.reason,
          lines: [s]
        };
        sessionGroupMap.set(groupKey, grp);
        sessionGroups.push(grp);
      } else {
        grp.lineCount += 1;
        grp.totalDebit = Math.round((grp.totalDebit + debitVal) * 100) / 100;
        grp.totalCredit = Math.round((grp.totalCredit + creditVal) * 100) / 100;
        grp.effectiveAmount =
          grp.totalDebit > 0 ? grp.totalDebit : grp.totalCredit;
        if (!grp.pageNumbers.includes(s.pageNumber || 1)) {
          grp.pageNumbers.push(s.pageNumber || 1);
        }
        grp.lines.push(s);
        // Flag potential duplicate if same debit repeats identically in same session
        if (debitVal > 0 && grp.lines.filter((l) => (l.debit || 0) === debitVal).length > 1) {
          grp.hasRepeatedSameDebitLine = true;
        }
      }
    }

    // Count how many distinct sessions contain each Document Number
    const docKeyToSessions = new Map();
    for (let i = 0; i < sessionGroups.length; i++) {
      const g = sessionGroups[i];
      const docKey = g.confirmedDocumentNumber.toUpperCase();
      if (!docKeyToSessions.has(docKey)) docKeyToSessions.set(docKey, []);
      docKeyToSessions.get(docKey).push(g);
    }

    const items = [];
    const matchedSessionGroupIds = new Set();

    // 3. Reconcile every EPN invoice against Session groups
    for (let i = 0; i < epnItems.length; i++) {
      const epn = epnItems[i];
      const exactKey = epn.confirmedInvoiceNumber.toUpperCase();
      const isEpnDuplicate = (epnExactCounts.get(exactKey) || 0) > 1;
      const exactSessionMatches = docKeyToSessions.get(exactKey) || [];

      if (exactSessionMatches.length > 0) {
        const primarySess = exactSessionMatches[0];
        for (let m = 0; m < exactSessionMatches.length; m++) {
          matchedSessionGroupIds.add(exactSessionMatches[m].id);
        }

        const isSessDuplicate =
          exactSessionMatches.length > 1 ||
          Boolean(primarySess.hasRepeatedSameDebitLine);

        const epnAmt = epn.amount;
        const sessAmt = primarySess.effectiveAmount;
        const amountMismatch =
          typeof epnAmt === "number" &&
          typeof sessAmt === "number" &&
          sessAmt > 0 &&
          Math.abs(epnAmt - sessAmt) > 0.01;

        const hasLowOrMedConfidence =
          epn.confidenceLevel !== "HIGH" ||
          primarySess.confidenceLevel !== "HIGH";

        let status = "MATCHED";
        const notes = [];

        if (isEpnDuplicate || isSessDuplicate) {
          status = "DUPLICATE";
          if (isEpnDuplicate) {
            notes.push(
              "Duplicate Invoice Number appears " +
                epnExactCounts.get(exactKey) +
                " times in EPNs"
            );
          }
          if (exactSessionMatches.length > 1) {
            notes.push(
              "Document Number appears in " +
                exactSessionMatches.length +
                " separate sessions"
            );
          }
          if (primarySess.hasRepeatedSameDebitLine) {
            notes.push("Repeated identical Debit line inside same session");
          }
        } else if (hasLowOrMedConfidence || amountMismatch) {
          status = "REVIEW";
          if (amountMismatch) {
            notes.push(
              "Amount mismatch: EPN " +
                formatCurrency(epnAmt) +
                " vs Session " +
                formatCurrency(sessAmt)
            );
          }
          if (epn.reviewReason) notes.push("EPN: " + epn.reviewReason);
          if (primarySess.reviewReason) {
            notes.push("Session: " + primarySess.reviewReason);
          }
        } else {
          notes.push("Exact Invoice & Document Number match");
        }

        const combinedConf =
          epn.confidenceLevel === "LOW" || primarySess.confidenceLevel === "LOW"
            ? "LOW"
            : epn.confidenceLevel === "MEDIUM" ||
                primarySess.confidenceLevel === "MEDIUM" ||
                amountMismatch
              ? "MEDIUM"
              : "HIGH";

        items.push({
          reconcileId: "rec_" + items.length,
          status: status,
          confidenceLevel: combinedConf,
          epnId: epn.id,
          sessionIdRef: primarySess.id,
          invoiceNumber: epn.confirmedInvoiceNumber,
          ocrOriginalInvoiceNumber: epn.ocrOriginalInvoiceNumber,
          documentNumber: primarySess.confirmedDocumentNumber,
          ocrOriginalDocumentNumber: primarySess.ocrOriginalDocumentNumber,
          vendorName: epn.vendorName || primarySess.vendorName,
          epnFile: epn.fileName,
          epnPage: epn.pageNumber,
          epnAmount: epnAmt,
          sessionFile: primarySess.fileName,
          sessionPage: primarySess.pageNumber,
          sessionReportId: primarySess.sessionId,
          sessionAmount: sessAmt,
          notes: notes.join(" | "),
          epnManuallyConfirmed: epn.manuallyConfirmed,
          sessionManuallyConfirmed: primarySess.manuallyConfirmed
        });
      } else {
        // Check for fuzzy ambiguous character match (0/O, 1/I, 5/S, 8/B) WITHOUT auto-fixing
        const normEpnKey = normalizeAmbiguousKey(epn.confirmedInvoiceNumber);
        const fuzzyCandidates = sessionGroups.filter(
          (g) =>
            normalizeAmbiguousKey(g.confirmedDocumentNumber) === normEpnKey &&
            g.confirmedDocumentNumber.toUpperCase() !== exactKey
        );

        if (fuzzyCandidates.length > 0) {
          const cand = fuzzyCandidates[0];
          matchedSessionGroupIds.add(cand.id);
          items.push({
            reconcileId: "rec_" + items.length,
            status: "REVIEW",
            confidenceLevel: "MEDIUM",
            epnId: epn.id,
            sessionIdRef: cand.id,
            invoiceNumber: epn.confirmedInvoiceNumber,
            ocrOriginalInvoiceNumber: epn.ocrOriginalInvoiceNumber,
            documentNumber: cand.confirmedDocumentNumber,
            ocrOriginalDocumentNumber: cand.ocrOriginalDocumentNumber,
            vendorName: epn.vendorName || cand.vendorName,
            epnFile: epn.fileName,
            epnPage: epn.pageNumber,
            epnAmount: epn.amount,
            sessionFile: cand.fileName,
            sessionPage: cand.pageNumber,
            sessionReportId: cand.sessionId,
            sessionAmount: cand.effectiveAmount,
            notes:
              'Possible OCR character ambiguity (0/O, 1/I, 5/S, 8/B): EPN "' +
              epn.confirmedInvoiceNumber +
              '" vs Session "' +
              cand.confirmedDocumentNumber +
              '". Manual confirmation required.',
            epnManuallyConfirmed: epn.manuallyConfirmed,
            sessionManuallyConfirmed: cand.manuallyConfirmed
          });
        } else {
          items.push({
            reconcileId: "rec_" + items.length,
            status: isEpnDuplicate ? "DUPLICATE" : "MISSING",
            confidenceLevel: isEpnDuplicate ? "MEDIUM" : epn.confidenceLevel,
            epnId: epn.id,
            sessionIdRef: null,
            invoiceNumber: epn.confirmedInvoiceNumber,
            ocrOriginalInvoiceNumber: epn.ocrOriginalInvoiceNumber,
            documentNumber: "—",
            ocrOriginalDocumentNumber: "",
            vendorName: epn.vendorName,
            epnFile: epn.fileName,
            epnPage: epn.pageNumber,
            epnAmount: epn.amount,
            sessionFile: "—",
            sessionPage: null,
            sessionReportId: "—",
            sessionAmount: null,
            notes: isEpnDuplicate
              ? "Duplicate Invoice in EPN and missing in Session Reports"
              : "Missing in Session Reports (no matching Document Number)",
            epnManuallyConfirmed: epn.manuallyConfirmed,
            sessionManuallyConfirmed: false
          });
        }
      }
    }

    // 4. Report Session Document Numbers that have no matching EPN
    for (let i = 0; i < sessionGroups.length; i++) {
      const grp = sessionGroups[i];
      if (matchedSessionGroupIds.has(grp.id)) continue;

      const docKey = grp.confirmedDocumentNumber.toUpperCase();
      const isSessDup =
        (docKeyToSessions.get(docKey) || []).length > 1 ||
        Boolean(grp.hasRepeatedSameDebitLine);

      items.push({
        reconcileId: "rec_" + items.length,
        status: isSessDup ? "DUPLICATE" : "MISSING",
        confidenceLevel: isSessDup ? "MEDIUM" : grp.confidenceLevel,
        epnId: null,
        sessionIdRef: grp.id,
        invoiceNumber: "—",
        ocrOriginalInvoiceNumber: "",
        documentNumber: grp.confirmedDocumentNumber,
        ocrOriginalDocumentNumber: grp.ocrOriginalDocumentNumber,
        vendorName: grp.vendorName,
        epnFile: "—",
        epnPage: null,
        epnAmount: null,
        sessionFile: grp.fileName,
        sessionPage: grp.pageNumber,
        sessionReportId: grp.sessionId,
        sessionAmount: grp.effectiveAmount,
        notes: isSessDup
          ? "Duplicate Document Number across sessions (no matching EPN)"
          : "Missing EPN (Document Number not found in uploaded EPNs)",
        epnManuallyConfirmed: false,
        sessionManuallyConfirmed: grp.manuallyConfirmed
      });
    }

    const summary = {
      totalEpnInvoices: epnItems.length,
      totalSessionDocs: sessionGroups.length,
      matched: items.filter((x) => x.status === "MATCHED").length,
      missing: items.filter((x) => x.status === "MISSING").length,
      duplicate: items.filter((x) => x.status === "DUPLICATE").length,
      review: items.filter((x) => x.status === "REVIEW").length
    };

    return {
      generatedAt: new Date().toISOString(),
      summary: summary,
      items: items,
      epnRecords: epnItems,
      sessionGroups: sessionGroups
    };
  }

  // ==========================================================================
  // UI State & Controller for Optical Recognition Module
  // ==========================================================================

  const uiState = {
    epnFiles: new Map(),
    sessionFiles: new Map(),
    epnResults: [],
    sessionResults: [],
    epnRecords: [],
    sessionRecords: [],
    reconcileResult: null,
    activeTab: "reconcile",
    activeFilter: "ALL",
    searchText: "",
    errors: [],
    pageImagesByFile: new Map(), // fileName -> [{ pageNumber, dataUrl }]
    rawTextByFile: new Map(), // fileName -> [{ pageNumber, text }]
    viewerFile: null,
    viewerPage: 1,
    viewerZoom: 1,
    testReport: null,
    isRunning: false
  };

  let ocrDom = null;

  function initDomRefs() {
    if (ocrDom) return ocrDom;
    ocrDom = {
      epnInput: document.getElementById("ocrEpnInput"),
      sessionInput: document.getElementById("ocrSessionInput"),
      epnFileList: document.getElementById("ocrEpnFileList"),
      sessionFileList: document.getElementById("ocrSessionFileList"),
      modeSelect: document.getElementById("ocrModeSelect"),
      runBtn: document.getElementById("ocrRunBtn"),
      runTestBtn: document.getElementById("ocrRunTestBtn"),
      clearBtn: document.getElementById("ocrClearBtn"),

      progressPanel: document.getElementById("ocrProgressPanel"),
      progressBar: document.getElementById("ocrProgressBar"),
      progressText: document.getElementById("ocrProgressText"),
      errorLog: document.getElementById("ocrErrorLog"),

      kpiMatched: document.getElementById("ocrKpiMatched"),
      kpiMissing: document.getElementById("ocrKpiMissing"),
      kpiDuplicate: document.getElementById("ocrKpiDuplicate"),
      kpiReview: document.getElementById("ocrKpiReview"),
      kpiEpnCount: document.getElementById("ocrKpiEpnCount"),
      kpiSessionCount: document.getElementById("ocrKpiSessionCount"),

      tabReconcile: document.getElementById("ocrTabReconcile"),
      tabEpn: document.getElementById("ocrTabEpn"),
      tabSessions: document.getElementById("ocrTabSessions"),
      tabTest: document.getElementById("ocrTabTest"),

      panelReconcile: document.getElementById("ocrPanelReconcile"),
      panelEpn: document.getElementById("ocrPanelEpn"),
      panelSessions: document.getElementById("ocrPanelSessions"),
      panelTest: document.getElementById("ocrPanelTest"),

      filterChips: Array.from(document.querySelectorAll(".ocr-filter-chip")),
      searchInput: document.getElementById("ocrResultSearchInput"),
      exportCsvBtn: document.getElementById("ocrExportCsvBtn"),
      exportJsonBtn: document.getElementById("ocrExportJsonBtn"),

      reconcileTbody: document.getElementById("ocrReconcileTbody"),
      reconcileEmpty: document.getElementById("ocrReconcileEmpty"),
      epnTbody: document.getElementById("ocrEpnTbody"),
      epnEmpty: document.getElementById("ocrEpnEmpty"),
      sessionTbody: document.getElementById("ocrSessionTbody"),
      sessionEmpty: document.getElementById("ocrSessionEmpty"),
      testReportContainer: document.getElementById("ocrTestReportContainer"),

      // Document Viewer Modal
      docModalBackdrop: document.getElementById("ocrDocModalBackdrop"),
      docModalTitle: document.getElementById("ocrDocModalTitle"),
      docModalSubtitle: document.getElementById("ocrDocModalSubtitle"),
      docCloseBtn: document.getElementById("ocrDocCloseBtn"),
      docFooterCloseBtn: document.getElementById("ocrDocFooterCloseBtn"),
      docPrevBtn: document.getElementById("ocrDocPrevBtn"),
      docNextBtn: document.getElementById("ocrDocNextBtn"),
      docPageLabel: document.getElementById("ocrDocPageLabel"),
      docZoomOutBtn: document.getElementById("ocrDocZoomOutBtn"),
      docZoomInBtn: document.getElementById("ocrDocZoomInBtn"),
      docToggleTextBtn: document.getElementById("ocrDocToggleTextBtn"),
      docCanvas: document.getElementById("ocrDocCanvas"),
      docRawTextPanel: document.getElementById("ocrDocRawTextPanel"),
      docRawTextPre: document.getElementById("ocrDocRawTextPre")
    };
    return ocrDom;
  }

  function renderFileQueue(map, listEl, kind) {
    listEl.textContent = "";
    if (map.size === 0) {
      const li = document.createElement("li");
      li.className = "ocr-file-empty";
      li.textContent = "No files selected yet.";
      listEl.appendChild(li);
      return;
    }

    const frag = document.createDocumentFragment();
    map.forEach(function (file, key) {
      const li = document.createElement("li");
      li.className = "ocr-file-item";

      const nameSpan = document.createElement("span");
      nameSpan.className = "ocr-file-item-name";
      nameSpan.textContent = file.name;

      const sizeSpan = document.createElement("span");
      sizeSpan.className = "ocr-file-item-size";
      sizeSpan.textContent = Math.max(1, Math.round(file.size / 1024)) + " KB";

      const rmBtn = document.createElement("button");
      rmBtn.type = "button";
      rmBtn.className = "row-action-btn row-action-btn--delete";
      rmBtn.textContent = "Remove";
      rmBtn.addEventListener("click", function () {
        map.delete(key);
        renderFileQueue(map, listEl, kind);
      });

      li.appendChild(nameSpan);
      li.appendChild(sizeSpan);
      li.appendChild(rmBtn);
      frag.appendChild(li);
    });
    listEl.appendChild(frag);
  }

  function setOcrProgress(percent, text) {
    const d = initDomRefs();
    d.progressPanel.hidden = false;
    const clamped = Math.min(100, Math.max(0, Math.round(percent)));
    d.progressBar.style.width = clamped + "%";
    d.progressBar.setAttribute("aria-valuenow", String(clamped));
    d.progressText.textContent = text;
  }

  function renderOcrErrors() {
    const d = initDomRefs();
    if (uiState.errors.length === 0) {
      d.errorLog.hidden = true;
      d.errorLog.textContent = "";
      return;
    }
    d.errorLog.hidden = false;
    d.errorLog.textContent = uiState.errors
      .map(
        (e) =>
          (e.fileName ? e.fileName + " " : "") +
          (e.pageNumber ? "(Page " + e.pageNumber + "): " : "") +
          e.message
      )
      .join(" | ");
  }

  function createStatusBadge(status) {
    const span = document.createElement("span");
    const s = String(status || "").toUpperCase();
    let cls = "status-badge ";
    if (s === "MATCHED") cls += "status-badge--matched";
    else if (s === "MISSING") cls += "status-badge--missing";
    else if (s === "DUPLICATE") cls += "status-badge--duplicate";
    else cls += "status-badge--review";
    span.className = cls;
    span.textContent = s;
    return span;
  }

  function createConfidencePill(level, title) {
    const span = document.createElement("span");
    const lvl = String(level || "MEDIUM").toUpperCase();
    span.className =
      "conf-pill " +
      (lvl === "HIGH"
        ? "conf-pill--high"
        : lvl === "LOW"
          ? "conf-pill--low"
          : "conf-pill--medium");
    span.textContent = lvl;
    if (title) span.title = title;
    return span;
  }

  function recomputeReconciliationAndRender() {
    uiState.reconcileResult = reconcileEPNWithSessions(
      uiState.epnRecords,
      uiState.sessionRecords
    );
    renderSummaryKpis();
    renderReconcileTable();
    renderEpnTable();
    renderSessionTable();
  }

  function renderSummaryKpis() {
    const d = initDomRefs();
    const sum = (uiState.reconcileResult && uiState.reconcileResult.summary) || {
      matched: 0,
      missing: 0,
      duplicate: 0,
      review: 0,
      totalEpnInvoices: uiState.epnRecords.length,
      totalSessionDocs: uiState.sessionRecords.length
    };
    d.kpiMatched.textContent = formatNumber(sum.matched);
    d.kpiMissing.textContent = formatNumber(sum.missing);
    d.kpiDuplicate.textContent = formatNumber(sum.duplicate);
    d.kpiReview.textContent = formatNumber(sum.review);
    d.kpiEpnCount.textContent = formatNumber(sum.totalEpnInvoices);
    d.kpiSessionCount.textContent = formatNumber(sum.totalSessionDocs);
  }

  function makeEditableIdCell(record, fieldType) {
    const wrap = document.createElement("div");
    wrap.className = "ocr-id-cell";

    const val =
      fieldType === "epn"
        ? record.confirmedInvoiceNumber
        : record.confirmedDocumentNumber;
    const orig =
      fieldType === "epn"
        ? record.ocrOriginalInvoiceNumber
        : record.ocrOriginalDocumentNumber;

    const code = document.createElement("span");
    code.className = "vendor-id-code";
    code.textContent = val || "—";
    wrap.appendChild(code);

    if (record.manuallyConfirmed && orig && orig !== val) {
      const sub = document.createElement("div");
      sub.className = "ocr-original-hint";
      sub.textContent = "Original OCR: " + orig;
      wrap.appendChild(sub);
    } else if (record.manuallyConfirmed) {
      const sub = document.createElement("div");
      sub.className = "ocr-confirmed-hint";
      sub.textContent = "Confirmed";
      wrap.appendChild(sub);
    }

    return wrap;
  }

  function startInlineIdCorrection(targetId, fieldType) {
    const list =
      fieldType === "epn" ? uiState.epnRecords : uiState.sessionRecords;
    const rec = list.find((r) => r.id === targetId);
    if (!rec) return;

    const currentVal =
      fieldType === "epn"
        ? rec.confirmedInvoiceNumber
        : rec.confirmedDocumentNumber;
    const origVal =
      fieldType === "epn"
        ? rec.ocrOriginalInvoiceNumber
        : rec.ocrOriginalDocumentNumber;

    const nextVal = window.prompt(
      "Confirm or correct " +
        (fieldType === "epn" ? "EPN Invoice Number" : "Session Document Number") +
        "\nOriginal OCR reading: " +
        origVal,
      currentVal
    );
    if (nextVal === null) return;

    const trimmed = nextVal.trim();
    if (!trimmed) return;

    if (fieldType === "epn") {
      rec.confirmedInvoiceNumber = trimmed;
      rec.manuallyConfirmed = true;
      rec.confidenceLevel = "HIGH";
      rec.suspiciousFlags = [];
      rec.reviewReason =
        trimmed === origVal
          ? "Confirmed manually by user"
          : 'Corrected from OCR "' + origVal + '"';
    } else {
      const targetSessKey = String(rec.sessionId || "").toUpperCase();
      const targetDocKey = String(currentVal || "").toUpperCase();
      for (let i = 0; i < uiState.sessionRecords.length; i++) {
        const sib = uiState.sessionRecords[i];
        if (
          sib === rec ||
          (String(sib.sessionId || "").toUpperCase() === targetSessKey &&
            String(sib.confirmedDocumentNumber || "").toUpperCase() === targetDocKey)
        ) {
          const sibOrig = sib.ocrOriginalDocumentNumber;
          sib.confirmedDocumentNumber = trimmed;
          sib.manuallyConfirmed = true;
          sib.confidenceLevel = "HIGH";
          sib.suspiciousFlags = [];
          sib.reviewReason =
            trimmed === sibOrig
              ? "Confirmed manually by user"
              : 'Corrected from OCR "' + sibOrig + '"';
        }
      }
    }

    recomputeReconciliationAndRender();
  }

  function renderReconcileTable() {
    const d = initDomRefs();
    const items =
      (uiState.reconcileResult && uiState.reconcileResult.items) || [];
    const q = uiState.searchText.trim().toLowerCase();

    const filtered = items.filter(function (it) {
      if (uiState.activeFilter !== "ALL" && it.status !== uiState.activeFilter) {
        return false;
      }
      if (!q) return true;
      const hay = `${it.invoiceNumber} ${it.documentNumber} ${it.vendorName} ${it.epnFile} ${it.sessionFile} ${it.sessionReportId} ${it.notes}`.toLowerCase();
      return hay.includes(q);
    });

    if (filtered.length === 0) {
      d.reconcileTbody.textContent = "";
      d.reconcileEmpty.hidden = false;
      return;
    }

    d.reconcileEmpty.hidden = true;
    const frag = document.createDocumentFragment();

    for (let i = 0; i < filtered.length; i++) {
      const it = filtered[i];
      const tr = document.createElement("tr");

      const tdStatus = document.createElement("td");
      tdStatus.appendChild(createStatusBadge(it.status));
      tr.appendChild(tdStatus);

      const tdConf = document.createElement("td");
      tdConf.appendChild(createConfidencePill(it.confidenceLevel, it.notes));
      tr.appendChild(tdConf);

      const tdInv = document.createElement("td");
      const invCode = document.createElement("span");
      invCode.className = "vendor-id-code";
      invCode.textContent = it.invoiceNumber;
      tdInv.appendChild(invCode);
      if (
        it.ocrOriginalInvoiceNumber &&
        it.ocrOriginalInvoiceNumber !== it.invoiceNumber
      ) {
        const sub = document.createElement("div");
        sub.className = "ocr-original-hint";
        sub.textContent = "OCR: " + it.ocrOriginalInvoiceNumber;
        tdInv.appendChild(sub);
      }
      tr.appendChild(tdInv);

      const tdDoc = document.createElement("td");
      const docCode = document.createElement("span");
      docCode.className = "vendor-id-code";
      docCode.textContent = it.documentNumber;
      tdDoc.appendChild(docCode);
      if (
        it.ocrOriginalDocumentNumber &&
        it.ocrOriginalDocumentNumber !== it.documentNumber
      ) {
        const sub = document.createElement("div");
        sub.className = "ocr-original-hint";
        sub.textContent = "OCR: " + it.ocrOriginalDocumentNumber;
        tdDoc.appendChild(sub);
      }
      tr.appendChild(tdDoc);

      const tdVendor = document.createElement("td");
      tdVendor.className = "cell-vendor-name";
      tdVendor.textContent = it.vendorName;
      tr.appendChild(tdVendor);

      const tdEpnSrc = document.createElement("td");
      if (it.epnPage) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ocr-source-link";
        btn.textContent = it.epnFile + " (p." + it.epnPage + ")";
        btn.addEventListener("click", function () {
          openDocViewer(it.epnFile, it.epnPage);
        });
        tdEpnSrc.appendChild(btn);
      } else {
        tdEpnSrc.textContent = "—";
      }
      tr.appendChild(tdEpnSrc);

      const tdSessSrc = document.createElement("td");
      if (it.sessionPage) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ocr-source-link";
        btn.textContent =
          it.sessionFile +
          " (p." +
          it.sessionPage +
          (it.sessionReportId ? " · " + it.sessionReportId : "") +
          ")";
        btn.addEventListener("click", function () {
          openDocViewer(it.sessionFile, it.sessionPage);
        });
        tdSessSrc.appendChild(btn);
      } else {
        tdSessSrc.textContent = "—";
      }
      tr.appendChild(tdSessSrc);

      const tdAmt = document.createElement("td");
      tdAmt.className = "cell-amount";
      tdAmt.textContent =
        it.epnAmount !== null
          ? formatCurrency(it.epnAmount)
          : it.sessionAmount !== null
            ? formatCurrency(it.sessionAmount)
            : "—";
      tr.appendChild(tdAmt);

      const tdNotes = document.createElement("td");
      tdNotes.className = "cell-audit-details";
      tdNotes.title = it.notes;
      tdNotes.textContent = it.notes;
      tr.appendChild(tdNotes);

      const tdAct = document.createElement("td");
      tdAct.className = "cell-actions";
      if (it.epnId) {
        const fixEpn = document.createElement("button");
        fixEpn.type = "button";
        fixEpn.className = "row-action-btn";
        fixEpn.textContent = "Fix EPN";
        fixEpn.addEventListener("click", function () {
          startInlineIdCorrection(it.epnId, "epn");
        });
        tdAct.appendChild(fixEpn);
      }
      if (it.sessionIdRef) {
        const fixSes = document.createElement("button");
        fixSes.type = "button";
        fixSes.className = "row-action-btn";
        fixSes.textContent = "Fix Session";
        fixSes.addEventListener("click", function () {
          startInlineIdCorrection(it.sessionIdRef, "session");
        });
        tdAct.appendChild(fixSes);
      }
      tr.appendChild(tdAct);

      frag.appendChild(tr);
    }

    d.reconcileTbody.textContent = "";
    d.reconcileTbody.appendChild(frag);
  }

  function renderEpnTable() {
    const d = initDomRefs();
    const list = uiState.epnRecords;

    if (list.length === 0) {
      d.epnTbody.textContent = "";
      d.epnEmpty.hidden = false;
      return;
    }
    d.epnEmpty.hidden = true;
    const frag = document.createDocumentFragment();

    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      const tr = document.createElement("tr");

      const tdVendor = document.createElement("td");
      tdVendor.className = "cell-vendor-name";
      tdVendor.textContent = r.vendorName;
      tr.appendChild(tdVendor);

      const tdId = document.createElement("td");
      tdId.appendChild(makeEditableIdCell(r, "epn"));
      tr.appendChild(tdId);

      const tdDate = document.createElement("td");
      tdDate.className = "cell-invoice-date";
      tdDate.textContent = r.invoiceDate || "—";
      tr.appendChild(tdDate);

      const tdDesc = document.createElement("td");
      tdDesc.className = "cell-audit-details";
      tdDesc.textContent = r.description || "—";
      tr.appendChild(tdDesc);

      const tdAmt = document.createElement("td");
      tdAmt.className = "cell-amount";
      tdAmt.textContent = formatCurrency(r.amount);
      tr.appendChild(tdAmt);

      const tdConf = document.createElement("td");
      tdConf.appendChild(
        createConfidencePill(
          r.confidenceLevel,
          r.reviewReason || "Confidence: " + r.ocrConfidence + "%"
        )
      );
      tr.appendChild(tdConf);

      const tdSrc = document.createElement("td");
      const srcBtn = document.createElement("button");
      srcBtn.type = "button";
      srcBtn.className = "ocr-source-link";
      srcBtn.textContent = r.fileName + " (p." + r.pageNumber + ")";
      srcBtn.addEventListener("click", function () {
        openDocViewer(r.fileName, r.pageNumber);
      });
      tdSrc.appendChild(srcBtn);
      tr.appendChild(tdSrc);

      const tdAct = document.createElement("td");
      tdAct.className = "cell-actions";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "row-action-btn";
      btn.textContent = r.manuallyConfirmed ? "Edit" : "Confirm / Edit";
      btn.addEventListener("click", function () {
        startInlineIdCorrection(r.id, "epn");
      });
      tdAct.appendChild(btn);
      tr.appendChild(tdAct);

      frag.appendChild(tr);
    }

    d.epnTbody.textContent = "";
    d.epnTbody.appendChild(frag);
  }

  function renderSessionTable() {
    const d = initDomRefs();
    const list = uiState.sessionRecords;

    if (list.length === 0) {
      d.sessionTbody.textContent = "";
      d.sessionEmpty.hidden = false;
      return;
    }
    d.sessionEmpty.hidden = true;
    const frag = document.createDocumentFragment();

    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      const tr = document.createElement("tr");

      const tdSess = document.createElement("td");
      const sessBadge = document.createElement("span");
      sessBadge.className = "box-badge";
      sessBadge.textContent = r.sessionId;
      tdSess.appendChild(sessBadge);
      tr.appendChild(tdSess);

      const tdPost = document.createElement("td");
      tdPost.className = "cell-invoice-date";
      tdPost.textContent = r.postingDate || "—";
      tr.appendChild(tdPost);

      const tdVendor = document.createElement("td");
      tdVendor.className = "cell-vendor-name";
      tdVendor.textContent = r.vendorName;
      tr.appendChild(tdVendor);

      const tdDoc = document.createElement("td");
      tdDoc.appendChild(makeEditableIdCell(r, "session"));
      tr.appendChild(tdDoc);

      const tdDesc = document.createElement("td");
      tdDesc.className = "cell-audit-details";
      tdDesc.textContent = r.transactionDescription || "—";
      tr.appendChild(tdDesc);

      const tdDeb = document.createElement("td");
      tdDeb.className = "cell-amount";
      tdDeb.textContent = formatCurrency(r.debit);
      tr.appendChild(tdDeb);

      const tdCred = document.createElement("td");
      tdCred.className = "cell-amount";
      tdCred.textContent = formatCurrency(r.credit);
      tr.appendChild(tdCred);

      const tdConf = document.createElement("td");
      tdConf.appendChild(
        createConfidencePill(
          r.confidenceLevel,
          r.reviewReason || "Confidence: " + r.ocrConfidence + "%"
        )
      );
      tr.appendChild(tdConf);

      const tdSrc = document.createElement("td");
      const srcBtn = document.createElement("button");
      srcBtn.type = "button";
      srcBtn.className = "ocr-source-link";
      srcBtn.textContent = r.fileName + " (p." + r.pageNumber + ")";
      srcBtn.addEventListener("click", function () {
        openDocViewer(r.fileName, r.pageNumber);
      });
      tdSrc.appendChild(srcBtn);
      tr.appendChild(tdSrc);

      const tdAct = document.createElement("td");
      tdAct.className = "cell-actions";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "row-action-btn";
      btn.textContent = r.manuallyConfirmed ? "Edit" : "Confirm / Edit";
      btn.addEventListener("click", function () {
        startInlineIdCorrection(r.id, "session");
      });
      tdAct.appendChild(btn);
      tr.appendChild(tdAct);

      frag.appendChild(tr);
    }

    d.sessionTbody.textContent = "";
    d.sessionTbody.appendChild(frag);
  }

  function setOcrTab(tabName) {
    const d = initDomRefs();
    uiState.activeTab = tabName;

    d.tabReconcile.classList.toggle("is-active", tabName === "reconcile");
    d.tabEpn.classList.toggle("is-active", tabName === "epn");
    d.tabSessions.classList.toggle("is-active", tabName === "sessions");
    d.tabTest.classList.toggle("is-active", tabName === "test");

    d.panelReconcile.hidden = tabName !== "reconcile";
    d.panelEpn.hidden = tabName !== "epn";
    d.panelSessions.hidden = tabName !== "sessions";
    d.panelTest.hidden = tabName !== "test";
  }

  // ==========================================================================
  // Original Document Page Viewer Modal
  // ==========================================================================

  function openDocViewer(fileName, pageNumber) {
    const d = initDomRefs();
    const images = uiState.pageImagesByFile.get(fileName);
    if (!images || images.length === 0) {
      alert("Original page preview is not available for " + fileName);
      return;
    }

    uiState.viewerFile = fileName;
    uiState.viewerPage = Math.min(
      Math.max(1, pageNumber || 1),
      images.length
    );
    uiState.viewerZoom = 1;
    d.docRawTextPanel.hidden = true;
    renderDocViewerPage();

    d.docModalBackdrop.classList.add("is-open");
    d.docModalBackdrop.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    d.docCloseBtn.focus();
  }

  function renderDocViewerPage() {
    const d = initDomRefs();
    const images = uiState.pageImagesByFile.get(uiState.viewerFile) || [];
    const texts = uiState.rawTextByFile.get(uiState.viewerFile) || [];
    const total = images.length;
    const entry =
      images.find((x) => x.pageNumber === uiState.viewerPage) || images[0];
    const textEntry =
      texts.find((x) => x.pageNumber === uiState.viewerPage) || texts[0];

    d.docModalTitle.textContent = "Original Document — " + uiState.viewerFile;
    d.docModalSubtitle.textContent =
      "Page " + uiState.viewerPage + " of " + total + " · Zoom " + Math.round(uiState.viewerZoom * 100) + "%";
    d.docPageLabel.textContent = uiState.viewerPage + " / " + total;
    d.docPrevBtn.disabled = uiState.viewerPage <= 1;
    d.docNextBtn.disabled = uiState.viewerPage >= total;
    d.docRawTextPre.textContent = textEntry ? textEntry.text : "(No OCR text)";

    if (!entry) return;
    const img = new Image();
    img.onload = function () {
      const ctx = d.docCanvas.getContext("2d");
      d.docCanvas.width = Math.round(img.naturalWidth * uiState.viewerZoom);
      d.docCanvas.height = Math.round(img.naturalHeight * uiState.viewerZoom);
      ctx.clearRect(0, 0, d.docCanvas.width, d.docCanvas.height);
      ctx.drawImage(img, 0, 0, d.docCanvas.width, d.docCanvas.height);
    };
    img.src = entry.dataUrl;
  }

  function closeDocViewer() {
    const d = initDomRefs();
    if (!d.docModalBackdrop) return;
    d.docModalBackdrop.classList.remove("is-open");
    d.docModalBackdrop.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
  }

  // ==========================================================================
  // Batch Execution & Real OCR Accuracy Test
  // ==========================================================================

  async function runBatchOcrAndReconcile() {
    const d = initDomRefs();
    if (uiState.isRunning) return;

    const epnList = Array.from(uiState.epnFiles.values());
    const sesList = Array.from(uiState.sessionFiles.values());
    if (epnList.length === 0 && sesList.length === 0) {
      alert("Please upload at least one EPN PDF or Session Report PDF first.");
      return;
    }

    uiState.isRunning = true;
    d.runBtn.disabled = true;
    d.runTestBtn.disabled = true;
    uiState.epnResults = [];
    uiState.sessionResults = [];
    uiState.epnRecords = [];
    uiState.sessionRecords = [];
    uiState.errors = [];
    renderOcrErrors();

    const totalFiles = epnList.length + sesList.length;
    const ocrMode = d.modeSelect.value || "ocr";
    let completed = 0;

    try {
      setOcrProgress(5, "Initializing local Tesseract.js OCR engine...");

      for (let i = 0; i < epnList.length; i++) {
        const file = epnList[i];
        const res = await opticalRecognition(file, {
          docType: "epn",
          ocrMode: ocrMode,
          onProgress: function (p) {
            if (p.phase === "page") {
              const frac =
                (completed + (p.pageNumber - 0.5) / Math.max(1, p.totalPages)) /
                totalFiles;
              setOcrProgress(10 + frac * 85, p.statusText);
            } else if (p.phase === "worker" && p.status) {
              setOcrProgress(
                10 + (completed / totalFiles) * 85,
                "OCR Engine: " + p.status + " (" + Math.round((p.workerProgress || 0) * 100) + "%)"
              );
            }
          }
        });
        uiState.epnResults.push(res);
        uiState.epnRecords.push.apply(uiState.epnRecords, res.records);
        uiState.errors.push.apply(uiState.errors, res.errors);
        uiState.pageImagesByFile.set(res.fileName, res.pageImages);
        uiState.rawTextByFile.set(
          res.fileName,
          res.pages.map((p) => ({ pageNumber: p.pageNumber, text: p.text }))
        );
        completed += 1;
      }

      for (let i = 0; i < sesList.length; i++) {
        const file = sesList[i];
        const res = await opticalRecognition(file, {
          docType: "session",
          ocrMode: ocrMode,
          onProgress: function (p) {
            if (p.phase === "page") {
              const frac =
                (completed + (p.pageNumber - 0.5) / Math.max(1, p.totalPages)) /
                totalFiles;
              setOcrProgress(10 + frac * 85, p.statusText);
            }
          }
        });
        uiState.sessionResults.push(res);
        uiState.sessionRecords.push.apply(uiState.sessionRecords, res.records);
        uiState.errors.push.apply(uiState.errors, res.errors);
        uiState.pageImagesByFile.set(res.fileName, res.pageImages);
        uiState.rawTextByFile.set(
          res.fileName,
          res.pages.map((p) => ({ pageNumber: p.pageNumber, text: p.text }))
        );
        completed += 1;
      }

      recomputeReconciliationAndRender();
      renderOcrErrors();
      setOcrProgress(
        100,
        "Completed local OCR & reconciliation across " +
          totalFiles +
          " file(s)."
      );
      setOcrTab("reconcile");
    } catch (err) {
      uiState.errors.push({
        fileName: "OCR Engine",
        message: formatErrorDetail(err, "OCR execution failed")
      });
      renderOcrErrors();
      setOcrProgress(0, "OCR stopped with an error.");
    } finally {
      uiState.isRunning = false;
      d.runBtn.disabled = false;
      d.runTestBtn.disabled = false;
    }
  }

  function createSyntheticDocumentCanvas(lines) {
    const canvas = document.createElement("canvas");
    canvas.width = 1480;
    canvas.height = 960;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = "#0f172a";
    let y = 85;
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      ctx.font = ln.font || "24px Arial, Helvetica, sans-serif";
      ctx.fillText(ln.text, 64, y);
      y += ln.gap || 58;
    }
    return new Promise(function (resolve) {
      canvas.toBlob(function (blob) {
        resolve(blob);
      }, "image/png");
    });
  }

  async function runOcrAccuracyTest() {
    const d = initDomRefs();
    if (uiState.isRunning) return;
    uiState.isRunning = true;
    d.runBtn.disabled = true;
    d.runTestBtn.disabled = true;
    uiState.errors = [];
    renderOcrErrors();

    try {
      setOcrProgress(8, "Generating synthetic scanned EPN & Session documents...");

      const epnBlob = await createSyntheticDocumentCanvas([
        {
          text: "ELECTRONIC PAYMENT NOTIFICATION (EPN)",
          font: "bold 30px Arial, Helvetica, sans-serif",
          gap: 64
        },
        {
          text: "Vendor Name: Pacific Maintenance LLC",
          font: "25px Arial, Helvetica, sans-serif",
          gap: 54
        },
        {
          text: "Invoice Number       Date         Description                 Amount",
          font: "bold 23px Consolas, monospace",
          gap: 52
        },
        {
          text: "INV-2025-0815        2025-05-01   Monthly HVAC Maintenance    $1,250.00",
          font: "23px Consolas, monospace",
          gap: 52
        },
        {
          text: "INV-2025-1058        2025-05-03   Elevator Safety Inspection   $840.50",
          font: "23px Consolas, monospace",
          gap: 52
        },
        {
          text: "INV-2025-5082        2025-05-04   Generator Fuel Service       $615.00",
          font: "23px Consolas, monospace",
          gap: 52
        },
        {
          text: "INV-2025-9901        2025-05-05   Emergency Plumbing Repair    $425.00",
          font: "23px Consolas, monospace",
          gap: 52
        },
        {
          text: "INV-2025-0815        2025-05-01   Monthly HVAC Maintenance    $1,250.00",
          font: "23px Consolas, monospace",
          gap: 64
        },
        {
          text: "Total Amount: $4,380.50",
          font: "bold 26px Arial, Helvetica, sans-serif",
          gap: 48
        }
      ]);
      epnBlob.name = "test-epn-pacific.png";

      const sesBlob = await createSyntheticDocumentCanvas([
        {
          text: "UNPOSTED GENERAL LEDGER TRANSACTIONS (SESSION REPORT)",
          font: "bold 28px Arial, Helvetica, sans-serif",
          gap: 60
        },
        {
          text: "Session ID: GL-2025-041",
          font: "bold 24px Arial, Helvetica, sans-serif",
          gap: 44
        },
        {
          text: "Posting Date: 2025-05-20",
          font: "24px Arial, Helvetica, sans-serif",
          gap: 56
        },
        {
          text: "Document Number      Vendor                    Description             Debit       Credit",
          font: "bold 21px Consolas, monospace",
          gap: 52
        },
        {
          text: "INV-2025-0815        Pacific Maintenance LLC   HVAC Service AP         $1,250.00   $0.00",
          font: "21px Consolas, monospace",
          gap: 52
        },
        {
          text: "INV-2025-1058        Pacific Maintenance LLC   Elevator Insp AP        $840.50     $0.00",
          font: "21px Consolas, monospace",
          gap: 52
        },
        {
          text: "INV-2025-S082        Pacific Maintenance LLC   Generator Fuel AP       $615.00     $0.00",
          font: "21px Consolas, monospace",
          gap: 52
        },
        {
          text: "DOC-2025-7740        Alpine Paper & Print      Office Paper Stock      $310.00     $0.00",
          font: "21px Consolas, monospace",
          gap: 52
        }
      ]);
      sesBlob.name = "test-session-gl-041.png";

      setOcrProgress(25, "Running real Tesseract.js OCR on test EPN image...");
      const epnRes = await opticalRecognition(epnBlob, {
        docType: "epn",
        ocrMode: "ocr",
        onProgress: function (p) {
          if (p.phase === "worker" && p.status) {
            setOcrProgress(
              25 + (p.workerProgress || 0) * 30,
              "OCR Engine (EPN): " + p.status
            );
          }
        }
      });

      setOcrProgress(60, "Running real Tesseract.js OCR on test Session Report image...");
      const sesRes = await opticalRecognition(sesBlob, {
        docType: "session",
        ocrMode: "ocr",
        onProgress: function (p) {
          if (p.phase === "worker" && p.status) {
            setOcrProgress(
              60 + (p.workerProgress || 0) * 30,
              "OCR Engine (Session): " + p.status
            );
          }
        }
      });

      uiState.epnResults = [epnRes];
      uiState.sessionResults = [sesRes];
      uiState.epnRecords = epnRes.records.slice();
      uiState.sessionRecords = sesRes.records.slice();
      uiState.errors = epnRes.errors.concat(sesRes.errors);
      uiState.pageImagesByFile.set(epnRes.fileName, epnRes.pageImages);
      uiState.pageImagesByFile.set(sesRes.fileName, sesRes.pageImages);
      uiState.rawTextByFile.set(
        epnRes.fileName,
        epnRes.pages.map((p) => ({ pageNumber: p.pageNumber, text: p.text }))
      );
      uiState.rawTextByFile.set(
        sesRes.fileName,
        sesRes.pages.map((p) => ({ pageNumber: p.pageNumber, text: p.text }))
      );

      recomputeReconciliationAndRender();
      renderOcrErrors();

      // Compare real OCR outputs against ground truth
      const groundTruth = [
        {
          label: "EPN Invoice #1",
          expected: "INV-2025-0815",
          actual: epnRes.records[0] ? epnRes.records[0].ocrOriginalInvoiceNumber : ""
        },
        {
          label: "EPN Invoice #2",
          expected: "INV-2025-1058",
          actual: epnRes.records[1] ? epnRes.records[1].ocrOriginalInvoiceNumber : ""
        },
        {
          label: "EPN Invoice #3",
          expected: "INV-2025-5082",
          actual: epnRes.records[2] ? epnRes.records[2].ocrOriginalInvoiceNumber : ""
        },
        {
          label: "EPN Invoice #4 (Missing Session)",
          expected: "INV-2025-9901",
          actual: epnRes.records[3] ? epnRes.records[3].ocrOriginalInvoiceNumber : ""
        },
        {
          label: "EPN Invoice #5 (Duplicate)",
          expected: "INV-2025-0815",
          actual: epnRes.records[4] ? epnRes.records[4].ocrOriginalInvoiceNumber : ""
        },
        {
          label: "Session Doc #1",
          expected: "INV-2025-0815",
          actual: sesRes.records[0] ? sesRes.records[0].ocrOriginalDocumentNumber : ""
        },
        {
          label: "Session Doc #2",
          expected: "INV-2025-1058",
          actual: sesRes.records[1] ? sesRes.records[1].ocrOriginalDocumentNumber : ""
        },
        {
          label: "Session Doc #3 (Ambiguous 5/S)",
          expected: "INV-2025-S082",
          actual: sesRes.records[2] ? sesRes.records[2].ocrOriginalDocumentNumber : ""
        },
        {
          label: "Session Doc #4 (Missing EPN)",
          expected: "DOC-2025-7740",
          actual: sesRes.records[3] ? sesRes.records[3].ocrOriginalDocumentNumber : ""
        }
      ];

      let exactHits = 0;
      for (let i = 0; i < groundTruth.length; i++) {
        if (groundTruth[i].actual === groundTruth[i].expected) exactHits += 1;
      }
      const accuracyPct = Math.round((exactHits / groundTruth.length) * 100);

      renderTestReport(groundTruth, accuracyPct, epnRes, sesRes);
      setOcrProgress(
        100,
        "Accuracy Test complete: " +
          exactHits +
          "/" +
          groundTruth.length +
          " identifiers recognized exactly (" +
          accuracyPct +
          "%)."
      );
      setOcrTab("reconcile");
    } catch (err) {
      uiState.errors.push({
        fileName: "Accuracy Test",
        message: formatErrorDetail(err, "Test failed")
      });
      renderOcrErrors();
      setOcrProgress(0, "Accuracy Test encountered an error.");
    } finally {
      uiState.isRunning = false;
      d.runBtn.disabled = false;
      d.runTestBtn.disabled = false;
    }
  }

  function renderTestReport(groundTruth, accuracyPct, epnRes, sesRes) {
    const d = initDomRefs();
    d.testReportContainer.textContent = "";

    const header = document.createElement("div");
    header.className = "ocr-test-summary";
    header.innerHTML =
      "<strong>Real Tesseract.js Accuracy Score: " +
      accuracyPct +
      "%</strong> (" +
      groundTruth.filter((g) => g.actual === g.expected).length +
      " / " +
      groundTruth.length +
      " fields matched ground truth) · Mean EPN OCR confidence: " +
      (epnRes.pages[0] ? epnRes.pages[0].confidence : 0) +
      "% · Mean Session OCR confidence: " +
      (sesRes.pages[0] ? sesRes.pages[0].confidence : 0) +
      "%";
    d.testReportContainer.appendChild(header);

    const tbl = document.createElement("table");
    tbl.className = "records-table";
    tbl.innerHTML =
      "<thead><tr><th>Test Case</th><th>Expected Ground Truth</th><th>Real OCR Output</th><th>Result</th></tr></thead>";
    const tb = document.createElement("tbody");

    for (let i = 0; i < groundTruth.length; i++) {
      const g = groundTruth[i];
      const tr = document.createElement("tr");
      const ok = g.actual === g.expected;

      const tdL = document.createElement("td");
      tdL.textContent = g.label;
      const tdE = document.createElement("td");
      tdE.innerHTML = '<span class="vendor-id-code"></span>';
      tdE.firstChild.textContent = g.expected;
      const tdA = document.createElement("td");
      tdA.innerHTML = '<span class="vendor-id-code"></span>';
      tdA.firstChild.textContent = g.actual || "(empty)";
      const tdR = document.createElement("td");
      tdR.appendChild(
        createStatusBadge(ok ? "MATCHED" : "REVIEW")
      );

      tr.appendChild(tdL);
      tr.appendChild(tdE);
      tr.appendChild(tdA);
      tr.appendChild(tdR);
      tb.appendChild(tr);
    }
    tbl.appendChild(tb);
    d.testReportContainer.appendChild(tbl);
  }

  function exportReconciliationCsv() {
    const items =
      (uiState.reconcileResult && uiState.reconcileResult.items) || [];
    if (items.length === 0) {
      alert("Run OCR & Reconciliation first before exporting.");
      return;
    }

    function esc(v) {
      const s = String(v ?? "");
      return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }

    const lines = [
      "Status,Confidence,EPN Invoice Number,Original OCR EPN,Session Document Number,Original OCR Session,Vendor Name,EPN File,EPN Page,EPN Amount,Session File,Session Page,Session ID,Session Amount,Notes"
    ];

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      lines.push(
        [
          esc(it.status),
          esc(it.confidenceLevel),
          esc(it.invoiceNumber),
          esc(it.ocrOriginalInvoiceNumber),
          esc(it.documentNumber),
          esc(it.ocrOriginalDocumentNumber),
          esc(it.vendorName),
          esc(it.epnFile),
          esc(it.epnPage || ""),
          esc(it.epnAmount !== null ? it.epnAmount.toFixed(2) : ""),
          esc(it.sessionFile),
          esc(it.sessionPage || ""),
          esc(it.sessionReportId),
          esc(it.sessionAmount !== null ? it.sessionAmount.toFixed(2) : ""),
          esc(it.notes)
        ].join(",")
      );
    }

    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
      type: "text/csv;charset=utf-8;"
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download =
      "epn-session-reconciliation-" +
      new Date().toISOString().slice(0, 10) +
      ".csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function exportReconciliationJson() {
    if (!uiState.reconcileResult) {
      alert("Run OCR & Reconciliation first before exporting.");
      return;
    }
    const payload = {
      generatedAt: uiState.reconcileResult.generatedAt,
      summary: uiState.reconcileResult.summary,
      epnRecords: uiState.epnRecords,
      sessionRecords: uiState.sessionRecords,
      reconciliationItems: uiState.reconcileResult.items
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8;"
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download =
      "epn-session-reconciliation-" +
      new Date().toISOString().slice(0, 10) +
      ".json";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function clearAllOcrData() {
    const d = initDomRefs();
    uiState.epnFiles.clear();
    uiState.sessionFiles.clear();
    uiState.epnResults = [];
    uiState.sessionResults = [];
    uiState.epnRecords = [];
    uiState.sessionRecords = [];
    uiState.reconcileResult = null;
    uiState.errors = [];
    uiState.pageImagesByFile.clear();
    uiState.rawTextByFile.clear();
    d.epnInput.value = "";
    d.sessionInput.value = "";
    d.progressPanel.hidden = true;
    d.testReportContainer.textContent =
      'Click "Run OCR Accuracy Test" above to execute real Tesseract.js OCR on sample EPN and Session documents.';

    renderFileQueue(uiState.epnFiles, d.epnFileList, "epn");
    renderFileQueue(uiState.sessionFiles, d.sessionFileList, "session");
    renderOcrErrors();
    renderSummaryKpis();
    renderReconcileTable();
    renderEpnTable();
    renderSessionTable();
  }

  function bindOcrEvents() {
    const d = initDomRefs();
    if (!d.epnInput) return;

    d.epnInput.addEventListener("change", function () {
      const files = d.epnInput.files || [];
      for (let i = 0; i < files.length; i++) {
        uiState.epnFiles.set(files[i].name, files[i]);
      }
      renderFileQueue(uiState.epnFiles, d.epnFileList, "epn");
    });

    d.sessionInput.addEventListener("change", function () {
      const files = d.sessionInput.files || [];
      for (let i = 0; i < files.length; i++) {
        uiState.sessionFiles.set(files[i].name, files[i]);
      }
      renderFileQueue(uiState.sessionFiles, d.sessionFileList, "session");
    });

    d.runBtn.addEventListener("click", runBatchOcrAndReconcile);
    d.runTestBtn.addEventListener("click", runOcrAccuracyTest);
    d.clearBtn.addEventListener("click", clearAllOcrData);

    d.tabReconcile.addEventListener("click", function () {
      setOcrTab("reconcile");
    });
    d.tabEpn.addEventListener("click", function () {
      setOcrTab("epn");
    });
    d.tabSessions.addEventListener("click", function () {
      setOcrTab("sessions");
    });
    d.tabTest.addEventListener("click", function () {
      setOcrTab("test");
    });

    for (let i = 0; i < d.filterChips.length; i++) {
      d.filterChips[i].addEventListener("click", function () {
        uiState.activeFilter = this.dataset.filter || "ALL";
        for (let j = 0; j < d.filterChips.length; j++) {
          d.filterChips[j].classList.toggle(
            "is-active",
            d.filterChips[j] === this
          );
        }
        renderReconcileTable();
      });
    }

    d.searchInput.addEventListener("input", function (e) {
      uiState.searchText = e.target.value;
      renderReconcileTable();
    });

    d.exportCsvBtn.addEventListener("click", exportReconciliationCsv);
    d.exportJsonBtn.addEventListener("click", exportReconciliationJson);

    // Document Viewer Modal events
    d.docCloseBtn.addEventListener("click", closeDocViewer);
    d.docFooterCloseBtn.addEventListener("click", closeDocViewer);
    d.docModalBackdrop.addEventListener("click", function (e) {
      if (e.target === d.docModalBackdrop) closeDocViewer();
    });
    d.docPrevBtn.addEventListener("click", function () {
      if (uiState.viewerPage > 1) {
        uiState.viewerPage -= 1;
        renderDocViewerPage();
      }
    });
    d.docNextBtn.addEventListener("click", function () {
      const images = uiState.pageImagesByFile.get(uiState.viewerFile) || [];
      if (uiState.viewerPage < images.length) {
        uiState.viewerPage += 1;
        renderDocViewerPage();
      }
    });
    d.docZoomInBtn.addEventListener("click", function () {
      uiState.viewerZoom = Math.min(2.5, uiState.viewerZoom + 0.25);
      renderDocViewerPage();
    });
    d.docZoomOutBtn.addEventListener("click", function () {
      uiState.viewerZoom = Math.max(0.5, uiState.viewerZoom - 0.25);
      renderDocViewerPage();
    });
    d.docToggleTextBtn.addEventListener("click", function () {
      d.docRawTextPanel.hidden = !d.docRawTextPanel.hidden;
    });

    renderFileQueue(uiState.epnFiles, d.epnFileList, "epn");
    renderFileQueue(uiState.sessionFiles, d.sessionFileList, "session");
    renderSummaryKpis();
  }

  // ==========================================================================
  // Check Stub Auto-Fill Extractor (PDF Text Layer + Local Tesseract OCR)
  // ==========================================================================

  function parseCheckPageSpec(pageSpec, totalPages) {
    const maxPage = Math.max(1, parseInt(totalPages, 10) || 1);
    const raw = String(pageSpec || "1").trim();
    if (!raw) return [1];

    const pages = [];
    const seen = new Set();
    const parts = raw.split(/[,\s;]+/).filter(Boolean);

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const rangeMatch = part.match(/^(\d+)\s*[-–]\s*(\d+)$/);
      if (rangeMatch) {
        let start = parseInt(rangeMatch[1], 10);
        let end = parseInt(rangeMatch[2], 10);
        if (start > end) {
          const tmp = start;
          start = end;
          end = tmp;
        }
        start = Math.max(1, Math.min(maxPage, start));
        end = Math.max(1, Math.min(maxPage, end));
        for (let p = start; p <= end; p++) {
          if (!seen.has(p)) {
            seen.add(p);
            pages.push(p);
          }
        }
      } else if (/^\d+$/.test(part)) {
        const p = Math.max(1, Math.min(maxPage, parseInt(part, 10)));
        if (!seen.has(p)) {
          seen.add(p);
          pages.push(p);
        }
      }
    }

    return pages.length > 0 ? pages : [1];
  }

  function deriveFiscalYearFromIsoDate(isoDate) {
    const m = String(isoDate || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return "";
    const year = parseInt(m[1], 10);
    const month = parseInt(m[2], 10);
    const startYear = month >= 7 ? year : year - 1;
    const endYear = startYear + 1;
    return (
      "FY " +
      String(startYear).slice(-2) +
      "/" +
      String(endYear).slice(-2)
    );
  }

  function normalizeStubDateToIso(rawDateStr) {
    const m = String(rawDateStr || "")
      .trim()
      .match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
    if (!m) return "";
    const mm = parseInt(m[1], 10);
    const dd = parseInt(m[2], 10);
    let yyyy = parseInt(m[3], 10);
    if (yyyy < 100) yyyy += 2000;
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return "";
    return (
      String(yyyy).padStart(4, "0") +
      "-" +
      String(mm).padStart(2, "0") +
      "-" +
      String(dd).padStart(2, "0")
    );
  }

  function cleanStubMoneySuffix(text) {
    // Strip trailing currency/discount columns like "$0.00 $148.80" or "| $0.00 | $148.80"
    let s = String(text || "").trim();
    for (let i = 0; i < 4; i++) {
      const next = s.replace(
        /[\s\|]+[\(\-]?\s*\$?\s*\d{1,3}(?:,\d{3})*\.\d{2}\)?[\s\|]*$/,
        ""
      );
      if (next === s) break;
      s = next.trim();
    }
    return s.replace(/^\|+\s*/, "").replace(/\s*\|+$/, "").trim();
  }

  function parseCheckStubLines(rawLines) {
    const lines = (Array.isArray(rawLines) ? rawLines : [])
      .map((l) =>
        String(l || "")
          .replace(/^[\|\[\]\{\}]+/, "")
          .replace(/[\|\[\]\{\}]+$/, "")
          .replace(/\s+/g, " ")
          .trim()
      )
      .filter(Boolean);

    let vendorName = "";
    let vendorId = "";
    let checkNumber = "";
    let invoiceDate = "";
    let rawDate = "";
    const invoices = [];
    const descriptions = [];

    // Locate table header row ("Invoice ... Description ... Amount", even if left "Invoice" or letters are clipped)
    let tableHeaderIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const hasInv = /\bInv[o0]ice\b/i.test(l);
      const hasAcc = /\bAcc[o0]unt\s*Num/i.test(l);
      const hasDesc = /Descripti[o0]n/i.test(l);
      const hasAmt = /\bAm[o0]unt\b/i.test(l);
      const hasDisc = /\bDisc/i.test(l);
      const hits = (hasInv ? 1 : 0) + (hasAcc ? 1 : 0) + (hasDesc ? 1 : 0) + (hasAmt ? 1 : 0) + (hasDisc ? 1 : 0);
      if (hits >= 2) {
        tableHeaderIdx = i;
        break;
      }
    }

    const headerEnd = tableHeaderIdx !== -1 ? tableHeaderIdx : Math.min(lines.length, 10);

    // 1. Parse header fields (Payee, Vendor ID, Check #, Date)
    for (let i = 0; i < headerEnd; i++) {
      const line = lines[i];

      // Date (MM/DD/YYYY)
      if (!invoiceDate) {
        const dateMatch = line.match(/\b(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})\b/);
        if (dateMatch) {
          const iso = normalizeStubDateToIso(dateMatch[1]);
          if (iso) {
            invoiceDate = iso;
            rawDate = dateMatch[1];
          }
        }
      }

      // Payee -> Vendor Name
      const payeeMatch = line.match(/\bPayee\b[:\s]+(.+)$/i);
      if (payeeMatch && !vendorName) {
        let candidate = payeeMatch[1].trim();
        // Extract trailing check number if OCR merged top-right check # onto Payee line
        const trailChk = candidate.match(/\s+(\d{5,12})\s*$/);
        if (trailChk && !checkNumber) {
          checkNumber = trailChk[1];
          candidate = candidate.slice(0, trailChk.index).trim();
        }
        candidate = candidate
          .replace(/\bAccount\s*#.*$/i, "")
          .replace(/\b\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}\b.*$/, "")
          .trim();
        vendorName = candidate;
      }

      // Vendor ID (tolerant of clipped/garbled OCR like "endor ID _ MONTEBELLO", "Vendor 1D", "Vend0r |D")
      if (!vendorId) {
        const vidMatch = line.match(
          /\b(?:V[ae]nd[o0e]r|[ae]?nd[o0e]r)\s*[Il1\|!]{1,2}[D0Oo]\b[\s:\-\|\._]*(.*)$/i
        );
        if (vidMatch) {
          let candidate = vidMatch[1].trim();
          candidate = candidate
            .replace(/\bAccount\s*#.*$/i, "")
            .replace(/\bAcc[o0]unt\b.*$/i, "")
            .replace(/\b\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}\b.*$/, "")
            .replace(/\s+\d{5,12}\s*$/, "")
            .replace(/^[\|\-_:\.\s]+/, "")
            .replace(/[\|\-_:\.\s]+$/, "")
            .trim();
          if (!candidate && i + 1 < headerEnd) {
            const nextCand = lines[i + 1]
              .replace(/\bAccount\s*#.*$/i, "")
              .replace(/\b\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}\b.*$/, "")
              .replace(/\s+\d{5,12}\s*$/, "")
              .trim();
            if (nextCand && !/^(?:Invoice|Account|Description|Amount|Payee)$/i.test(nextCand)) {
              candidate = nextCand.split(/\s+/)[0];
            }
          }
          if (candidate) vendorId = candidate;
        }
      }

      // Explicit Check # label
      if (!checkNumber) {
        const explicitChk = line.match(
          /\b(?:Check|Chk|Voucher)\s*(?:#|No\.?|Num(?:ber)?)?[:\s]+([A-Z0-9\-]{4,15})\b/i
        );
        if (explicitChk && /\d{4,}/.test(explicitChk[1])) {
          checkNumber = explicitChk[1];
        }
      }
    }

    // Fallback Vendor ID: handle garbled label on the line immediately after Payee (e.g. "dor lD _ MONTEBELLO Account #:")
    if (!vendorId && vendorName) {
      for (let i = 0; i < headerEnd - 1; i++) {
        if (!/\bPayee\b/i.test(lines[i])) continue;
        const nextLine = lines[i + 1];
        if (!nextLine || /\bInvoice\b/i.test(nextLine)) break;
        const afterLabel = nextLine.match(
          /(?:[Il1\|!][D0Oo]|[A-Za-z]*d[o0e]r\s*[Il1\|!][D0Oo]|:\s*)[\s:\-\|\._]*([A-Z0-9][A-Z0-9&\-_]{2,29})\b/i
        );
        if (afterLabel) {
          const cand = afterLabel[1].trim();
          if (!/^(?:Account|Acc|Invoice|Date|Payee|Check|Total|Amount)$/i.test(cand)) {
            vendorId = cand;
            break;
          }
        }
      }
    }

    // Fallback Check #: standalone 5-12 digit number in header lines (e.g. "5000008003" top-right)
    if (!checkNumber) {
      for (let i = 0; i < headerEnd; i++) {
        const cleanedLine = lines[i]
          .replace(/\b\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}\b/g, " ")
          .replace(/\$\s*\d[\d,]*\.\d{2}/g, " ");
        const numMatches = cleanedLine.match(/\b(\d{5,12})\b/g);
        if (numMatches && numMatches.length > 0) {
          // Prefer rightmost number in header (top-right corner of check stub)
          const picked = numMatches[numMatches.length - 1];
          if (picked !== vendorId) {
            checkNumber = picked;
            break;
          }
        }
      }
    }

    // 2. Parse table rows (Invoice + Description)
    if (tableHeaderIdx !== -1) {
      const stopPattern =
        /^(?:Check\s*Total|Total|Net\s*Amount|Pay\s+to\s+the\s+Order|VOID\s+AFTER|Memo\b|Authorized\s+Signature|Non-Negotiable)/i;

      for (let i = tableHeaderIdx + 1; i < lines.length; i++) {
        const line = lines[i];
        if (stopPattern.test(line)) break;
        // Stop if a second check stub header begins on the same page
        if (/^\s*Payee\b/i.test(line) || /^\s*Vendor\s*I[D0]\b/i.test(line)) break;
        // Skip decorative separator lines
        if (/^[\-_=|.\s]+$/.test(line)) continue;

        // Typical row: "<InvoiceID> [AccountNumber] <Description> <Disc> <Amount>"
        const hasMoney = /\$?\s*\d{1,3}(?:,\d{3})*\.\d{2}\)?\s*$/.test(line);
        const tokenMatch = line.match(/^([A-Za-z0-9][A-Za-z0-9\-\/\.]{1,28})\b(.*)$/);
        if (!tokenMatch) continue;

        const invCandidate = tokenMatch[1].trim();
        // Skip lines that start with dollar amounts or pure punctuation/words like "Subtotal"
        if (
          /^(?:Sub\s*total|Total|Page|Check|Date|Payee|Vendor|Invoice|Account|Description|Amount)$/i.test(
            invCandidate
          )
        ) {
          continue;
        }
        if (!hasMoney && !/\d/.test(invCandidate)) continue;

        const remainder = cleanStubMoneySuffix(tokenMatch[2]);
        invoices.push(invCandidate);
        if (remainder) {
          // If remainder starts with a standalone numeric account code followed by text, strip the pure code
          const descCleaned = remainder
            .replace(/^\d{3,6}(?:-\d{2,6})+\s+/, "")
            .replace(/^\|+\s*/, "")
            .replace(/\s*\|+$/, "")
            .trim();
          if (descCleaned) {
            descriptions.push(descCleaned);
          }
        }
      }
    }

    return {
      vendorName: vendorName,
      vendorId: vendorId,
      checkNumber: checkNumber,
      invoiceDate: invoiceDate,
      rawDate: rawDate,
      fiscalYear: deriveFiscalYearFromIsoDate(invoiceDate),
      invoices: invoices,
      descriptions: descriptions
    };
  }

  function mergeCheckStubResults(pageResults) {
    const checkSet = new Set();
    const checkList = [];
    const invoiceSet = new Set();
    const invoiceList = [];
    const descSet = new Set();
    const descList = [];
    const extraDateNotes = [];

    let vendorId = "";
    let vendorName = "";
    let primaryDate = "";
    let primaryFiscalYear = "";

    for (let i = 0; i < pageResults.length; i++) {
      const r = pageResults[i];
      if (!r) continue;
      if (!vendorId && r.vendorId) vendorId = r.vendorId;
      if (!vendorName && r.vendorName) vendorName = r.vendorName;
      if (!primaryDate && r.invoiceDate) {
        primaryDate = r.invoiceDate;
        primaryFiscalYear = r.fiscalYear || deriveFiscalYearFromIsoDate(r.invoiceDate);
      } else if (primaryDate && r.invoiceDate && r.invoiceDate !== primaryDate) {
        const label = r.checkNumber ? "CHK " + r.checkNumber : "Page " + (r.pageNumber || i + 1);
        const note = label + " dated " + (r.rawDate || r.invoiceDate);
        if (!extraDateNotes.includes(note)) extraDateNotes.push(note);
      }

      if (r.checkNumber) {
        const ckKey = r.checkNumber.toUpperCase();
        if (!checkSet.has(ckKey)) {
          checkSet.add(ckKey);
          checkList.push(r.checkNumber);
        }
      }

      const invs = Array.isArray(r.invoices) ? r.invoices : [];
      for (let j = 0; j < invs.length; j++) {
        const invKey = invs[j].toUpperCase();
        if (!invoiceSet.has(invKey)) {
          invoiceSet.add(invKey);
          invoiceList.push(invs[j]);
        }
      }

      const descs = Array.isArray(r.descriptions) ? r.descriptions : [];
      for (let j = 0; j < descs.length; j++) {
        const dKey = descs[j].toLowerCase();
        if (!descSet.has(dKey)) {
          descSet.add(dKey);
          descList.push(descs[j]);
        }
      }
    }

    let description = descList.join(" | ");
    if (extraDateNotes.length > 0) {
      const noteText = extraDateNotes.join("; ");
      description = description ? description + " (" + noteText + ")" : noteText;
    }

    return {
      vendorId: vendorId,
      vendorName: vendorName,
      checkNumber: checkList.join(", "),
      checkNumbers: checkList,
      invoiceDate: primaryDate,
      fiscalYear: primaryFiscalYear,
      invoiceId: invoiceList.join(", "),
      invoices: invoiceList,
      description: description
    };
  }

  function rotateCanvas(sourceCanvas, degrees) {
    const deg = ((degrees % 360) + 360) % 360;
    if (deg === 0) return sourceCanvas;

    const sw = sourceCanvas.width;
    const sh = sourceCanvas.height;
    const rotated = document.createElement("canvas");
    if (deg === 90 || deg === 270) {
      rotated.width = sh;
      rotated.height = sw;
    } else {
      rotated.width = sw;
      rotated.height = sh;
    }

    const ctx = rotated.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, rotated.width, rotated.height);
    ctx.translate(rotated.width / 2, rotated.height / 2);
    ctx.rotate((deg * Math.PI) / 180);
    ctx.drawImage(sourceCanvas, -sw / 2, -sh / 2);
    return rotated;
  }

  function scoreCheckStubResult(parsed) {
    if (!parsed) return 0;
    let score = 0;
    if (parsed.vendorName) score += 2;
    if (parsed.vendorId) score += 2;
    if (parsed.checkNumber) score += 2;
    if (parsed.invoiceDate) score += 1;
    if (parsed.invoices && parsed.invoices.length > 0) score += 2;
    if (parsed.descriptions && parsed.descriptions.length > 0) score += 1;
    return score;
  }

  async function recognizeCheckStubWithAutoRotation(processedCanvas, worker, pageLabel, notify) {
    // Landscape scans from office copiers (e.g. Konica Minolta SKM) often place the check stub sideways (270 deg)
    const isLandscape = processedCanvas.width > processedCanvas.height;
    const angles = isLandscape ? [270, 0, 90, 180] : [0, 270, 90, 180];

    let bestParsed = null;
    let bestScore = -1;
    let bestRawText = "";

    for (let i = 0; i < angles.length; i++) {
      const deg = angles[i];
      notify(
        "Running local OCR on " +
          pageLabel +
          (deg === 0 ? "..." : " (auto-rotating " + deg + "°)...")
      );
      const targetCanvas = cropNonEmptyStubArea(rotateCanvas(processedCanvas, deg));
      const res = await worker.recognize(targetCanvas);
      const rawText = (res && res.data && res.data.text) || "";
      const lines = rawText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const parsed = parseCheckStubLines(lines);
      const score = scoreCheckStubResult(parsed);

      if (score > bestScore) {
        bestScore = score;
        bestParsed = parsed;
        bestRawText = rawText;
      }
      // Only stop early when we captured nearly all stub fields (Vendor ID + Name + Check # + Date/Invoice)
      if (score >= 8) {
        break;
      }
    }

    const finalParsed = bestParsed || parseCheckStubLines([]);
    finalParsed.rawText = bestRawText;
    return finalParsed;
  }

  async function extractCheckStubFromFile(file, pageSpec, onProgress) {
    if (!file) throw new Error("No file selected.");
    const notify = typeof onProgress === "function" ? onProgress : function () {};
    const fileName = file.name || "check.pdf";
    const mime = (file.type || "").toLowerCase();
    const isPdf = mime === "application/pdf" || fileName.toLowerCase().endsWith(".pdf");

    const pageResults = [];
    let totalPages = 1;
    let pagesScanned = [1];
    let usedOcr = false;

    if (isPdf) {
      const pdfjsLib = ensurePdfJsConfigured();
      notify("Opening PDF...");
      const arrayBuffer = await file.arrayBuffer();
      const pdfDoc = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      totalPages = pdfDoc.numPages || 1;
      pagesScanned = parseCheckPageSpec(pageSpec, totalPages);

      for (let i = 0; i < pagesScanned.length; i++) {
        const pageNum = pagesScanned[i];
        notify("Reading check page " + pageNum + " of " + totalPages + "...");
        const page = await pdfDoc.getPage(pageNum);

        let lines = [];
        try {
          const textContent = await page.getTextContent();
          lines = buildLinesFromPdfTextContent(textContent);
        } catch (_err) {
          lines = [];
        }

        const joined = lines.join(" ").trim();
        const hasUsefulText =
          joined.length >= 25 &&
          (/\bPayee\b/i.test(joined) ||
            /\bVendor\b/i.test(joined) ||
            /\bInvoice\b/i.test(joined) ||
            /\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}/.test(joined));

        let parsed = null;
        if (hasUsefulText) {
          parsed = parseCheckStubLines(lines);
          parsed.rawText = lines.join("\n");
        }

        if (!parsed || scoreCheckStubResult(parsed) < 3) {
          usedOcr = true;
          notify("Rendering page " + pageNum + " for local OCR...");
          const viewport = page.getViewport({ scale: 2.4 });
          const canvas = document.createElement("canvas");
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport: viewport }).promise;

          const processed = preprocessCheckCanvasForOcr(canvas);
          const worker = await getOrCreateOcrWorker(function (p) {
            if (p && p.status) {
              notify("OCR (page " + pageNum + "): " + p.status + "...");
            }
          });
          parsed = await recognizeCheckStubWithAutoRotation(
            processed,
            worker,
            "page " + pageNum,
            notify
          );
        }

        parsed.pageNumber = pageNum;
        pageResults.push(parsed);
      }
    } else {
      usedOcr = true;
      notify("Running local OCR on check image...");
      const canvas = await loadImageBlobToCanvas(file);
      const processed = preprocessCheckCanvasForOcr(canvas);
      const worker = await getOrCreateOcrWorker(function (p) {
        if (p && p.status) {
          notify("OCR: " + p.status + "...");
        }
      });
      const parsed = await recognizeCheckStubWithAutoRotation(
        processed,
        worker,
        "image",
        notify
      );
      parsed.pageNumber = 1;
      pageResults.push(parsed);
    }

    const merged = mergeCheckStubResults(pageResults);
    const rawText = pageResults
      .map((r) => "--- Page " + (r.pageNumber || 1) + " ---\n" + (r.rawText || ""))
      .join("\n\n");
    return {
      vendorId: merged.vendorId,
      vendorName: merged.vendorName,
      checkNumber: merged.checkNumber,
      checkNumbers: merged.checkNumbers,
      invoiceDate: merged.invoiceDate,
      fiscalYear: merged.fiscalYear,
      invoiceId: merged.invoiceId,
      invoices: merged.invoices,
      description: merged.description,
      pagesScanned: pagesScanned,
      totalPages: totalPages,
      method: usedOcr ? "OCR" : "PDF Text",
      rawText: rawText,
      pageResults: pageResults
    };
  }

  // ==========================================================================
  // Check & Invoice Scanner UI (Simplified Optical Recognition Module)
  // ==========================================================================

  function initCheckScannerUi() {
    const fileInput = document.getElementById("checkScannerFileInput");
    const defaultPagesInput = document.getElementById("checkScannerDefaultPages");
    const saveAllBtn = document.getElementById("checkScannerSaveAllBtn");
    const clearBtn = document.getElementById("checkScannerClearBtn");
    const progressPanel = document.getElementById("checkScannerProgressPanel");
    const progressText = document.getElementById("checkScannerProgressText");
    const progressBar = document.getElementById("checkScannerProgressBar");
    const listEl = document.getElementById("checkScannerList");
    const emptyEl = document.getElementById("checkScannerEmpty");

    if (!fileInput || !listEl) return;

    let scannerItems = [];
    let nextItemId = 1;

    function setProgress(text, pct, visible) {
      if (!progressPanel) return;
      progressPanel.hidden = !visible;
      if (progressText) progressText.textContent = text || "";
      if (progressBar) {
        const clamped = Math.max(0, Math.min(100, Math.round(pct || 0)));
        progressBar.style.width = clamped + "%";
        progressBar.setAttribute("aria-valuenow", String(clamped));
      }
    }

    function computePreviewPath(item) {
      if (
        window.VendorRecordsAPI &&
        typeof window.VendorRecordsAPI.previewCheckArchivePath === "function"
      ) {
        return window.VendorRecordsAPI.previewCheckArchivePath(
          {
            fiscalYear: item.fiscalYear,
            vendorId: item.vendorId,
            vendorName: item.vendorName,
            checkNumber: item.checkNumber,
            invoiceId: item.invoiceId,
            invoiceDate: item.invoiceDate
          },
          item.file ? item.file.name : "check.pdf"
        );
      }
      return "invoices/" + (item.file ? item.file.name : "check.pdf");
    }

    function updateSaveAllButton() {
      if (!saveAllBtn) return;
      const unsavedReady = scannerItems.filter(
        (it) => it.status !== "saved" && it.status !== "scanning"
      );
      saveAllBtn.disabled = unsavedReady.length === 0;
    }

    async function scanItem(item, index, total) {
      item.status = "scanning";
      item.statusMsg = "Reading page(s) " + item.pageSpec + "...";
      renderList();

      const basePct = total > 0 ? Math.round((index / total) * 100) : 0;
      setProgress(
        "Scanning " + (item.file ? item.file.name : "PDF") + " (page " + item.pageSpec + ")...",
        Math.max(10, basePct),
        true
      );

      try {
        const res = await extractCheckStubFromFile(
          item.file,
          item.pageSpec,
          function (msg) {
            setProgress(
              (item.file ? item.file.name : "PDF") + " — " + msg,
              Math.max(15, basePct + 15),
              true
            );
          }
        );

        item.fiscalYear = res.fiscalYear || item.fiscalYear || "FY 26/27";
        item.vendorName = res.vendorName || "";
        item.vendorId = res.vendorId || "";
        if (
          !item.vendorId &&
          item.vendorName &&
          window.VendorRecordsAPI &&
          typeof window.VendorRecordsAPI.lookupVendorIdByName === "function"
        ) {
          item.vendorId = window.VendorRecordsAPI.lookupVendorIdByName(item.vendorName) || "";
        }
        item.checkNumber = res.checkNumber || "";
        item.invoiceDate = res.invoiceDate || "";
        item.invoiceId = res.invoiceId || "";
        item.subject = res.description || "";
        item.method = res.method || "OCR";
        item.totalPages = res.totalPages || 1;
        item.pagesScanned = res.pagesScanned || [1];
        item.rawText = res.rawText || "";

        const detectedAny = Boolean(
          item.vendorId || item.vendorName || item.checkNumber || item.invoiceId
        );
        item.status = detectedAny ? "ready" : "warning";
        item.statusMsg = detectedAny
          ? "Read p." + item.pagesScanned.join(",") + " (" + item.method + ")"
          : "No check stub detected on p." + item.pagesScanned.join(",") + " — try another page #";
      } catch (err) {
        item.status = "error";
        item.statusMsg =
          "Error: " + (err && err.message ? err.message : "Could not read file");
      }

      renderList();
    }

    async function saveSingleItem(item) {
      if (!item || item.status === "saved") return false;
      if (
        !window.VendorRecordsAPI ||
        typeof window.VendorRecordsAPI.saveCheckPacketRecord !== "function"
      ) {
        item.status = "error";
        item.statusMsg = "Records API unavailable.";
        renderList();
        return false;
      }

      try {
        const result = await window.VendorRecordsAPI.saveCheckPacketRecord(
          {
            fiscalYear: item.fiscalYear,
            box: "",
            subject: item.subject,
            checkNumber: item.checkNumber,
            invoiceId: item.invoiceId,
            invoiceDate: item.invoiceDate,
            vendorId: item.vendorId,
            vendorName: item.vendorName
          },
          item.file
        );
        item.status = "saved";
        item.savedPath = result && result.savedPath ? result.savedPath : computePreviewPath(item);
        item.statusMsg = "Saved ✓";
        renderList();
        return true;
      } catch (err) {
        item.status = "error";
        item.statusMsg = err && err.message ? err.message : "Could not save record.";
        renderList();
        return false;
      }
    }

    function createField(labelText, value, type, placeholder, onInput, extraClass) {
      const wrap = document.createElement("div");
      wrap.className = "form-field" + (extraClass ? " " + extraClass : "");
      const lbl = document.createElement("label");
      lbl.className = "form-label";
      lbl.textContent = labelText;
      const input = document.createElement("input");
      input.type = type || "text";
      input.className =
        "form-input" +
        (type === "text" && /ID|Check|Year/i.test(labelText) ? " form-input--mono" : "");
      input.value = value || "";
      if (placeholder) input.placeholder = placeholder;
      input.addEventListener("input", function () {
        onInput(input.value);
      });
      wrap.appendChild(lbl);
      wrap.appendChild(input);
      return wrap;
    }

    function renderList() {
      listEl.textContent = "";
      if (emptyEl) emptyEl.hidden = scannerItems.length > 0;
      updateSaveAllButton();

      const frag = document.createDocumentFragment();
      for (let i = 0; i < scannerItems.length; i++) {
        const item = scannerItems[i];
        const card = document.createElement("div");
        card.className =
          "check-scanner-card" + (item.status === "saved" ? " is-saved" : "");

        const head = document.createElement("div");
        head.className = "check-scanner-card-head";

        const meta = document.createElement("div");
        meta.className = "check-scanner-file-meta";
        const fname = document.createElement("span");
        fname.className = "check-scanner-file-name";
        fname.textContent = item.file ? item.file.name : "Document";
        const badge = document.createElement("span");
        badge.className =
          "check-scanner-badge" +
          (item.status === "saved"
            ? " is-saved"
            : item.status === "warning" || item.status === "error"
              ? " is-warning"
              : "");
        badge.textContent = item.statusMsg || item.status;
        meta.appendChild(fname);
        meta.appendChild(badge);

        const actions = document.createElement("div");
        actions.className = "check-scanner-card-actions";

        const pageInput = document.createElement("input");
        pageInput.type = "text";
        pageInput.className = "form-input form-input--mono check-ocr-pages-input";
        pageInput.value = item.pageSpec;
        pageInput.title = "Check page(s) in this PDF (e.g. 1, 1,2, 1-4)";
        pageInput.placeholder = "Page(s)";
        pageInput.disabled = item.status === "saved" || item.status === "scanning";
        pageInput.addEventListener("input", function () {
          item.pageSpec = pageInput.value.trim() || "1";
        });

        const rescanBtn = document.createElement("button");
        rescanBtn.type = "button";
        rescanBtn.className = "row-action-btn";
        rescanBtn.textContent = "Re-scan";
        rescanBtn.disabled = item.status === "saved" || item.status === "scanning";
        rescanBtn.addEventListener("click", function () {
          scanItem(item, 0, 1).then(function () {
            setProgress("Done.", 100, false);
          });
        });

        const saveBtn = document.createElement("button");
        saveBtn.type = "button";
        saveBtn.className = "btn btn-primary";
        saveBtn.textContent = item.status === "saved" ? "Saved ✓" : "Save Record";
        saveBtn.disabled = item.status === "saved" || item.status === "scanning";
        saveBtn.addEventListener("click", function () {
          saveSingleItem(item);
        });

        const rawToggleBtn = document.createElement("button");
        rawToggleBtn.type = "button";
        rawToggleBtn.className = "row-action-btn";
        rawToggleBtn.textContent = "OCR text";
        rawToggleBtn.hidden = !item.rawText;

        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.className = "row-action-btn row-action-btn--delete";
        removeBtn.textContent = "Remove";
        removeBtn.addEventListener("click", function () {
          scannerItems = scannerItems.filter((x) => x.id !== item.id);
          renderList();
        });

        actions.appendChild(pageInput);
        actions.appendChild(rescanBtn);
        actions.appendChild(rawToggleBtn);
        actions.appendChild(saveBtn);
        actions.appendChild(removeBtn);

        head.appendChild(meta);
        head.appendChild(actions);
        card.appendChild(head);

        const pathEl = document.createElement("div");
        pathEl.className = "check-scanner-path";
        function refreshPathText() {
          pathEl.textContent =
            (item.status === "saved" ? "Saved to: " : "Auto-save path: ") +
            (item.status === "saved" && item.savedPath
              ? item.savedPath
              : computePreviewPath(item));
        }
        refreshPathText();

        const fields = document.createElement("div");
        fields.className = "check-scanner-fields";

        const fyWrap = createField("Fiscal Year", item.fiscalYear, "text", "FY 26/27", function (v) {
          item.fiscalYear = v;
          refreshPathText();
        });
        const fyInput = fyWrap.querySelector("input");
        fields.appendChild(fyWrap);

        fields.appendChild(
          createField("Vendor ID", item.vendorId, "text", "e.g. MONTEBELLO", function (v) {
            item.vendorId = v;
            refreshPathText();
          })
        );
        fields.appendChild(
          createField("Vendor Name", item.vendorName, "text", "Payee Name", function (v) {
            item.vendorName = v;
            refreshPathText();
          })
        );
        fields.appendChild(
          createField("Check #(s)", item.checkNumber, "text", "5000008003", function (v) {
            item.checkNumber = v;
            refreshPathText();
          })
        );
        fields.appendChild(
          createField("Date", item.invoiceDate, "date", "", function (v) {
            item.invoiceDate = v;
            const fy = deriveFiscalYearFromIsoDate(v);
            if (fy) {
              item.fiscalYear = fy;
              if (fyInput) fyInput.value = fy;
            }
            refreshPathText();
          })
        );
        fields.appendChild(
          createField("Invoice ID(s)", item.invoiceId, "text", "273874, ...", function (v) {
            item.invoiceId = v;
            refreshPathText();
          })
        );
        fields.appendChild(
          createField(
            "Description / Subject",
            item.subject,
            "text",
            "Optional description",
            function (v) {
              item.subject = v;
            },
            "form-field--wide"
          )
        );

        const rawPre = document.createElement("pre");
        rawPre.className = "check-scanner-raw";
        rawPre.hidden = true;
        rawPre.textContent = item.rawText || "";
        rawToggleBtn.addEventListener("click", function () {
          rawPre.hidden = !rawPre.hidden;
        });

        if (item.status === "saved") {
          const allInputs = fields.querySelectorAll("input");
          for (let k = 0; k < allInputs.length; k++) allInputs[k].disabled = true;
        }

        card.appendChild(fields);
        card.appendChild(pathEl);
        card.appendChild(rawPre);
        frag.appendChild(card);
      }
      listEl.appendChild(frag);
    }

    fileInput.addEventListener("change", async function () {
      const files = Array.from(fileInput.files || []);
      fileInput.value = "";
      if (files.length === 0) return;

      const defaultPages =
        (defaultPagesInput && defaultPagesInput.value.trim()) || "1";
      const newItems = files.map(function (f) {
        return {
          id: nextItemId++,
          file: f,
          pageSpec: defaultPages,
          status: "scanning",
          statusMsg: "Queued...",
          fiscalYear: "FY 26/27",
          vendorId: "",
          vendorName: "",
          checkNumber: "",
          invoiceDate: "",
          invoiceId: "",
          subject: "",
          savedPath: ""
        };
      });

      scannerItems = newItems.concat(scannerItems);
      renderList();

      for (let i = 0; i < newItems.length; i++) {
        await scanItem(newItems[i], i, newItems.length);
      }
      setProgress(
        "Finished reading " + newItems.length + " file(s).",
        100,
        true
      );
      setTimeout(function () {
        setProgress("", 0, false);
      }, 2200);
    });

    if (saveAllBtn) {
      saveAllBtn.addEventListener("click", async function () {
        saveAllBtn.disabled = true;
        const targets = scannerItems.filter(
          (it) => it.status !== "saved" && it.status !== "scanning"
        );
        for (let i = 0; i < targets.length; i++) {
          await saveSingleItem(targets[i]);
        }
        updateSaveAllButton();
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        scannerItems = [];
        setProgress("", 0, false);
        renderList();
      });
    }

    renderList();
  }

  function init() {
    if (typeof document !== "undefined") {
      bindOcrEvents();
      initCheckScannerUi();
    }
  }

  if (typeof window !== "undefined") {
    window.opticalRecognition = opticalRecognition;
    window.reconcileEPNWithSessions = reconcileEPNWithSessions;
    window.OCRModule = {
      init: init,
      opticalRecognition: opticalRecognition,
      reconcileEPNWithSessions: reconcileEPNWithSessions,
      extractCheckStubFromFile: extractCheckStubFromFile,
      parseCheckStubLines: parseCheckStubLines,
      parseCheckPageSpec: parseCheckPageSpec,
      deriveFiscalYearFromIsoDate: deriveFiscalYearFromIsoDate,
      closeDocViewer: closeDocViewer,
      runOcrAccuracyTest: runOcrAccuracyTest
    };

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init);
    } else {
      init();
    }
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      opticalRecognition: opticalRecognition,
      reconcileEPNWithSessions: reconcileEPNWithSessions,
      extractEPNData: extractEPNData,
      extractSessionReportData: extractSessionReportData,
      extractCheckStubFromFile: extractCheckStubFromFile,
      parseCheckStubLines: parseCheckStubLines,
      mergeCheckStubResults: mergeCheckStubResults,
      parseCheckPageSpec: parseCheckPageSpec,
      deriveFiscalYearFromIsoDate: deriveFiscalYearFromIsoDate,
      analyzeFinancialId: analyzeFinancialId,
      normalizeAmbiguousKey: normalizeAmbiguousKey
    };
  }
})();
