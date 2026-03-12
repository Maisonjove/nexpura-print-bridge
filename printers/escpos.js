'use strict';

// ─── ESC/POS command constants ─────────────────────────────────────────────────

const ESC = '\x1B';
const GS  = '\x1D';

const COMMANDS = {
  INIT:          ESC + '@',
  ALIGN_CENTER:  ESC + 'a\x01',
  ALIGN_LEFT:    ESC + 'a\x00',
  ALIGN_RIGHT:   ESC + 'a\x02',
  BOLD_ON:       ESC + 'E\x01',
  BOLD_OFF:      ESC + 'E\x00',
  DOUBLE_HEIGHT: ESC + '!\x10',
  NORMAL:        ESC + '!\x00',
  CUT:           GS  + 'V\x41\x00',
  FEED:          ESC + 'd\x03',
  LF:            '\x0A',
};

// ─── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Returns characters-per-line based on paper width (mm) and default font size.
 * 80mm paper ≈ 48 chars, 58mm paper ≈ 32 chars at font A (12×24 dots).
 */
function charsPerLine(paperWidth) {
  return paperWidth >= 80 ? 48 : 32;
}

/**
 * Pad/truncate a string to a fixed width.
 */
function pad(str, len, align = 'left', fill = ' ') {
  str = String(str ?? '').slice(0, len);
  if (align === 'right') return str.padStart(len, fill);
  if (align === 'center') {
    const total = len - str.length;
    const left  = Math.floor(total / 2);
    return ' '.repeat(left) + str + ' '.repeat(total - left);
  }
  return str.padEnd(len, fill);
}

/**
 * Create a divider line of a given width using '-' characters.
 */
function divider(width) {
  return '-'.repeat(width) + COMMANDS.LF;
}

/**
 * Format a currency value to 2 decimal places with a '$' prefix.
 */
function money(val) {
  const n = typeof val === 'number' ? val : parseFloat(val) || 0;
  return '$' + n.toFixed(2);
}

// ─── Main formatter ───────────────────────────────────────────────────────────

/**
 * Build a complete ESC/POS byte string for a Nexpura receipt.
 *
 * @param {Object} data         Receipt data from POST /print/receipt
 * @param {number} paperWidth   Paper width in mm (58 or 80)
 * @returns {string}            Binary string ready to send to the printer
 */
function formatReceipt(data, paperWidth = 80) {
  const CPL  = charsPerLine(paperWidth); // chars per line
  const PRICE_COL = 10;                  // width reserved for price column
  const DESC_COL  = CPL - PRICE_COL - 4; // description + qty space

  let out = '';

  // ── Init ──────────────────────────────────────────────────────────────────
  out += COMMANDS.INIT;

  // ── Business name ─────────────────────────────────────────────────────────
  out += COMMANDS.ALIGN_CENTER;
  out += COMMANDS.BOLD_ON;
  out += COMMANDS.DOUBLE_HEIGHT;
  out += (data.businessName || 'Receipt') + COMMANDS.LF;
  out += COMMANDS.NORMAL;
  out += COMMANDS.BOLD_OFF;

  // ── Date & receipt number ─────────────────────────────────────────────────
  out += COMMANDS.ALIGN_CENTER;
  if (data.date)          out += data.date + COMMANDS.LF;
  if (data.receiptNumber) out += 'Receipt: ' + data.receiptNumber + COMMANDS.LF;
  out += COMMANDS.LF;

  // ── Divider ───────────────────────────────────────────────────────────────
  out += COMMANDS.ALIGN_LEFT;
  out += divider(CPL);

  // ── Column headers ────────────────────────────────────────────────────────
  out += COMMANDS.BOLD_ON;
  out += pad('Item', DESC_COL) + '  ' + pad('Qty', 3) + ' ' + pad('Price', PRICE_COL, 'right') + COMMANDS.LF;
  out += COMMANDS.BOLD_OFF;
  out += divider(CPL);

  // ── Line items ────────────────────────────────────────────────────────────
  const items = Array.isArray(data.items) ? data.items : [];
  for (const item of items) {
    const desc  = pad(item.description || '', DESC_COL);
    const qty   = pad(String(item.qty ?? 1), 3, 'right');
    const price = pad(money(item.price), PRICE_COL, 'right');
    out += desc + '  ' + qty + ' ' + price + COMMANDS.LF;
  }

  // ── Divider ───────────────────────────────────────────────────────────────
  out += divider(CPL);

  // ── Totals ────────────────────────────────────────────────────────────────
  const labelW = CPL - PRICE_COL - 1;

  function totalLine(label, value, bold = false) {
    if (bold) out += COMMANDS.BOLD_ON;
    out += pad(label, labelW) + ' ' + pad(money(value), PRICE_COL, 'right') + COMMANDS.LF;
    if (bold) out += COMMANDS.BOLD_OFF;
  }

  if (data.subtotal != null) totalLine('Subtotal', data.subtotal);
  if (data.tax      != null) totalLine('Tax',      data.tax);
  if (data.discount != null) totalLine('Discount', data.discount);

  out += divider(CPL);
  totalLine('TOTAL', data.total ?? 0, true);
  out += divider(CPL);

  // ── Payment method ────────────────────────────────────────────────────────
  if (data.paymentMethod) {
    out += COMMANDS.LF;
    out += COMMANDS.ALIGN_LEFT;
    out += 'Payment: ' + data.paymentMethod + COMMANDS.LF;
  }
  if (data.cashierName) {
    out += 'Served by: ' + data.cashierName + COMMANDS.LF;
  }

  // ── Thank you message ─────────────────────────────────────────────────────
  out += COMMANDS.LF;
  out += COMMANDS.ALIGN_CENTER;
  out += COMMANDS.BOLD_ON;
  out += 'Thank you for your purchase!' + COMMANDS.LF;
  out += COMMANDS.BOLD_OFF;
  out += 'Powered by Nexpura' + COMMANDS.LF;
  out += COMMANDS.LF;

  // ── Feed + Cut ────────────────────────────────────────────────────────────
  out += COMMANDS.FEED;
  out += COMMANDS.CUT;

  return out;
}

module.exports = { formatReceipt, COMMANDS };
