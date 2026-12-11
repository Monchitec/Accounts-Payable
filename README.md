# Vendor Record Storage & Optical Recognition

A pure **HTML5 + CSS3 + Vanilla JavaScript (ES6+)** enterprise desktop-in-browser tool for:

1. **Search Vendor** — Instant search, natural BOX sorting, filtering, pagination, CRUD with automatic `data.js` sync, invoice attachment viewing (PDF/image), and native multi-tab Excel (`.xlsx`) export organized per BOX (`data.js`).
2. **Audit** — Scanned invoice management organized by Vendor, Invoice Date, Fund Number, Details, and document viewer.
3. **Optical Recognition (`Reconocimiento óptico`)** — Automated local OCR extraction and many-to-many financial reconciliation between **Electronic Payment Notification (EPN)** PDFs and **Unposted General Ledger Transactions (Session Reports)** PDFs.
4. **Settings** — Dynamic database folder/`data.js` file linking (`File System Access API`), auto-download fallback, and manual backup/export (`data.js` / `.json`).

---

## 1. Architecture & Feasibility Note (PaddleOCR.js vs. Static HTML/JS)

Before implementation, official PaddleOCR v3.x browser documentation (`@paddleocr/paddleocr-js`) was verified:

- `@paddleocr/paddleocr-js` requires **Node.js + npm + ES module bundler** (such as Vite), **HTTP(S)** fetching of uncompressed `.tar` ONNX models, and optional **COOP/COEP** headers for multi-threaded WASM. It **cannot run directly as pure static HTML/JS without installation or a build step**.
- Therefore, this application implements a **100% pure static HTML5 + CSS3 + Vanilla JS ES6+** stack compatible with Windows Google Chrome and Microsoft Edge without installing Python, Node.js, or administrator permissions:
  - **PDF Rendering:** `PDF.js` v3.11.174 (UMD, local `./lib/`).
  - **OCR Engine:** `Tesseract.js` v5.1.1 (UMD + WebAssembly LSTM inside a Web Worker, local `./lib/`).

---

## 2. Included Dependencies & Models (`./lib/`)

All runtime scripts, WebAssembly binaries, and LSTM language data are bundled inside the `lib/` folder (~17 MB total):

| File | Purpose | Size (approx.) |
| :--- | :--- | :--- |
| `lib/pdf.min.js` | PDF.js core UMD library (page rendering & native text fallback) | 313 KB |
| `lib/pdf.worker.min.js` | PDF.js Web Worker / fake-worker bundle (`file://` & `http://`) | 1.1 MB |
| `lib/tesseract.min.js` | Tesseract.js v5.1.1 UMD controller | 66 KB |
| `lib/worker.min.js` | Tesseract.js Web Worker runtime | 121 KB |
| `lib/tesseract-core-lstm.wasm.js` / `.wasm` | WebAssembly LSTM engine (standard fallback) | 6.6 MB |
| `lib/tesseract-core-simd-lstm.wasm.js` / `.wasm` | WebAssembly SIMD LSTM engine (fast hardware acceleration) | 6.6 MB |
| `lib/eng.traineddata.gz` | Compressed Tesseract 4.0.0 English LSTM trained model | 1.9 MB |

No API keys, cloud accounts, backend servers, Python, or Node.js installations are required.

---

## 3. How to Download & Run (Zero Installation, No `.bat` or Executables)

1. Extract the ZIP folder anywhere on your Windows PC.
2. Double-click **`index.html`** directly in **Google Chrome** or **Microsoft Edge**.

No installation, no `.bat` scripts, no PowerShell, no Python, no Node.js, and no Windows administrator permissions are required.

### Privacy Guarantee

- **Confidential financial PDFs NEVER leave your computer.**
- Every PDF page is rendered in-memory onto an HTML5 `<canvas>` and processed inside your browser's local WebAssembly OCR worker.
- Zero external OCR APIs (Google Vision, OpenAI, Azure Document Intelligence, etc.) are used.

---

## 4. What Works Offline vs. Requires Internet (`file://`)

| Feature | Opening `index.html` Directly (`file://`) |
| :--- | :--- |
| Search Vendor, Filtering, Natural BOX Sorting, Pagination | 100% Offline |
| Audit Records & Scanned Invoice Preview | 100% Offline |
| Vendor Record CRUD & Multi-Tab Excel (`.xlsx`) Export | 100% Offline |
| Automatic `data.js` Updates (Linked File/Folder or Auto-Download) | 100% Offline |
| PDF.js High-Resolution Canvas Rendering | 100% Offline (`./lib/`) |
| Tesseract.js WASM OCR Execution | Loads worker/WASM/traineddata from CDN once on `file://` (cached in IndexedDB); OCR execution & PDF bytes remain 100% local |
| Uploading Financial PDFs to Cloud Servers | **NEVER (0 bytes uploaded)** |

---

## 5. Reconciliation Workflow & Example

1. Open the **Optical Recognition** module in the left sidebar.
2. Upload one or more **EPN PDFs** (multiple invoices per file/page allowed).
3. Upload one or more **Unposted GL Session Report PDFs** (multiple Session IDs and Document Numbers allowed).
4. Choose **Engine Mode**:
   - `Pure OCR (Tesseract.js WASM)`: Renders every page to a high-res 2.2x canvas with grayscale contrast enhancement and executes Tesseract.js OCR.
   - `Hybrid (PDF Text + OCR Fallback)`: Uses embedded PDF text coordinates when present and automatically runs Tesseract.js OCR on scanned pages.
5. Click **Run OCR & Reconcile**.

### Example Reconciliation Scenarios (`reconcileEPNWithSessions`)

| Scenario | EPN Invoice # | Session Doc # | Result Status | Behavior |
| :--- | :--- | :--- | :--- | :--- |
| Exact match across EPN & GL Session | `INV-2025-1041` | `INV-2025-1041` | **MATCHED** (`HIGH`) | Matched cleanly with file names, page numbers, Session ID, and clickable Original Document Viewer links |
| OCR confusion / ambiguity (`0`/`O`, `1`/`I`, `5`/`S`, `8`/`B`) | `INV-2025-1O58` (letter O) | `INV-2025-1058` (digit 0) | **REVIEW** (`MEDIUM`/`LOW`) | **Never auto-corrected silently.** Flagged for human confirmation; inline Confirm/Edit preserves `Original OCR` alongside `Confirmed` value |
| Invoice on EPN omitted from Session | `INV-2025-1077` | *(none)* | **MISSING** (`HIGH`) | Reported as EPN missing from GL Session |
| Document posted in Session without EPN | *(none)* | `INV-2025-1099` | **MISSING** (`HIGH`) | Reported as Session document missing from EPN |
| Same ID repeated across EPN/Sessions | `INV-2025-1042` (×2) | `INV-2025-1042` | **DUPLICATE** (`MEDIUM`) | Balanced debit + credit entries inside the same document/session are grouped together cleanly rather than misclassified as duplicates |

---

## 6. Verifying Real OCR Accuracy (Built-In Test)

Inside **Optical Recognition**, click **Run OCR Accuracy Test**:

1. Generates two synthetic raster financial document images on an HTML5 `<canvas>` (`test-epn-pacific.png` and `test-session-gl-041.png`, containing zero embedded text) so Tesseract.js **must** read every pixel optically.
2. Runs the real `opticalRecognition()` pipeline (contrast preprocessing → Tesseract.js WebAssembly LSTM OCR).
3. Runs `reconcileEPNWithSessions()` against all 5 EPN invoices and 4 Session rows (matching, missing, duplicate, and `5`/`S` ambiguity).
4. Displays the **OCR Accuracy Test** ground-truth score card comparing real Tesseract.js output field-by-field against expected values.

---

## 7. Automatic `data.js` Updates & Multi-Tab Excel Export (`.xlsx`)

### Automatic `data.js` Disk Updates (for Manual Backups)

Every **Add**, **Edit**, or **Delete** on Vendor Records or Audit Records updates your local database directly from Chrome/Edge without running any scripts:

1. **Settings → `Link data.js File` or `Select Data Folder` (Chrome/Edge):** Uses the browser's built-in File System Access API to overwrite your chosen `data.js` file directly on disk after every Add / Edit / Delete. You can copy `data.js` at any time as a manual backup.
2. **Settings → Auto-download updated `data.js`:** Check **Auto-download updated `data.js` after every Add / Edit / Delete** to automatically download an updated `data.js` after every change if no file or folder is linked.

Restoring a manual backup of `data.js` overwrites the app's view automatically on reload because startup computes a full-content hash signature across all records.

### Multi-Tab Excel Workbook Export (`.xlsx`, 1 Tab per BOX)

Clicking **Export Excel** on the **Search Vendor** screen generates a native pure-JavaScript `.xlsx` workbook (zero external libraries):

- Creates **one separate Excel worksheet tab for each physical BOX** (normalizing `box1` / `BOX 1` → `BOX 1` and sorting tabs naturally: `BOX 1`, `BOX 2`, ..., `BOX 10`, followed by `No BOX` if any unboxed records are included).
- Preserves leading zeros on `Vendor ID` and `Invoice ID`, freezes the header row, and adds Excel column auto-filters on every tab.

---

## 8. File Structure

```text
vendor-record-storage/
├── index.html          # Main application shell & 4 modules (Search, Audit, OCR, Settings)
├── styles.css          # Enterprise minimalist light theme & responsive layout
├── app.js              # Vendor Search, Audit, Settings, Auto-Sync & Native Multi-Tab XLSX Export
├── ocr.js              # PDF.js + Tesseract.js OCR, extraction, reconciliation, viewer & test
├── data.js             # Local JS database (Vendor records & Audit records)
├── README.md           # Documentation & usage instructions
├── maof-logo.png       # Header emblem
├── maof-icon.ico       # Desktop shortcut icon
└── lib/                # Bundled offline PDF.js & Tesseract.js WASM + LSTM models
```
