'use strict';

/**
 * ZPL formatter for Zebra label printers.
 * Targets 203 dpi (8 dots/mm).
 */

const DOTS_PER_MM = 8;

/**
 * Format a jewellery stock label as ZPL commands.
 *
 * @param {Object}  data
 * @param {string}  data.name       Product name
 * @param {string}  data.sku        SKU / item code
 * @param {string}  data.price      Price string  e.g. "$2,750.00"
 * @param {string}  [data.metal]    Metal type    e.g. "18k Yellow Gold"
 * @param {string}  data.barcode    Barcode value (same as SKU usually)
 * @param {number}  [data.width]    Label width  mm (default 50)
 * @param {number}  [data.height]   Label height mm (default 25)
 * @param {string}  [data.storeName] Brand/store name (default "Nexpura")
 * @returns {string} ZPL command string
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

  // Convert mm to dots
  const w = width  * DOTS_PER_MM;   // label width  in dots
  const h = height * DOTS_PER_MM;   // label height in dots

  // Barcode area starts near the bottom; leave 55 dots for barcode + HRI text
  const barcodeY = Math.max(h - 55, Math.floor(h * 0.55));

  // Price column: right-edge offset
  const priceX = Math.max(w - 110, 10);

  const lines = [
    '^XA',

    // Label dimensions
    `^PW${w}`,
    `^LL${h}`,

    // ── Store / brand name (small, top-left) ──
    '^CF0,20',
    `^FO10,5^FD${storeName}^FS`,

    // ── Product name (bold, larger) ──
    '^CF0,28',
    `^FO10,30^FD${name.slice(0, 25)}^FS`,

    // ── SKU ──
    '^CF0,18',
    `^FO10,65^FDSKU: ${sku}^FS`,

    // ── Metal type (optional) ──
    metal ? `^FO10,85^FD${metal}^FS` : null,

    // ── Price (right side, large) ──
    '^CF0,32',
    `^FO${priceX},55^FD${price}^FS`,

    // ── Barcode (Code 128) ──
    `^FO10,${barcodeY}^BY2`,
    '^BCN,40,Y,N,N',
    `^FD${barcode}^FS`,

    '^XZ',
  ];

  return lines.filter((l) => l !== null).join('\n');
}

module.exports = { formatStockLabel };
