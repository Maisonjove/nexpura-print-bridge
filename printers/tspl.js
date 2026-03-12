'use strict';

/**
 * TSPL formatter for TSC label printers.
 * TSPL coordinates are in dots (203 dpi by default; 1 mm ≈ 8 dots for most TSC printers).
 */

/**
 * Escape double-quotes inside TSPL string fields.
 */
function esc(str) {
  return String(str ?? '').replace(/"/g, '\\"');
}

/**
 * Format a jewellery stock label as TSPL commands.
 *
 * @param {Object}  data
 * @param {string}  data.name       Product name
 * @param {string}  data.sku        SKU / item code
 * @param {string}  data.price      Price string  e.g. "$2,750.00"
 * @param {string}  [data.metal]    Metal type    e.g. "18k Yellow Gold"
 * @param {string}  data.barcode    Barcode value
 * @param {number}  [data.width]    Label width  mm (default 50)
 * @param {number}  [data.height]   Label height mm (default 25)
 * @param {string}  [data.storeName] Brand/store name (default "Nexpura")
 * @returns {string} TSPL command string (send as UTF-8 text to the printer)
 */
function formatStockLabel(data) {
  const {
    name      = '',
    sku       = '',
    price     = '',
    metal     = '',
    barcode   = '',
    width     = 50,
    height    = 25,
    storeName = 'Nexpura',
  } = data;

  // TSPL coordinates in dots (203 dpi, ~8 dots/mm)
  const dotsH = height * 8;   // total label height in dots
  const dotsW = width  * 8;   // total label width  in dots

  // Price position: push toward right edge
  const priceX = Math.max(dotsW - 100, 10);

  // Barcode Y: leave 70 dots at the bottom for barcode + HRI text
  const barcodeY = Math.max(dotsH - 70, Math.floor(dotsH * 0.55));

  const lines = [
    // ── Label setup ──
    `SIZE ${width} mm, ${height} mm`,
    'GAP 2 mm, 0 mm',
    'DIRECTION 0',
    'CLS',

    // ── Store / brand name (font 3 = ~10pt) ──
    `TEXT 10,5,"3",0,1,1,"${esc(storeName)}"`,

    // ── Product name (font 3, larger) ──
    `TEXT 10,25,"3",0,1,1,"${esc(name.slice(0, 20))}"`,

    // ── SKU ──
    `TEXT 10,50,"2",0,1,1,"SKU: ${esc(sku)}"`,

    // ── Metal type (optional) ──
    metal ? `TEXT 10,65,"2",0,1,1,"${esc(metal)}"` : null,

    // ── Price (right aligned, font 4 = large) ──
    `TEXT ${priceX},40,"4",0,1,1,"${esc(price)}"`,

    // ── Barcode (Code 128) ──
    `BARCODE 10,${barcodeY},"128",40,1,0,2,2,"${esc(barcode)}"`,

    // ── Print ──
    'PRINT 1',
    '',   // trailing newline ensures last command is flushed
  ];

  return lines.filter((l) => l !== null).join('\n');
}

module.exports = { formatStockLabel };
