'use strict';

// ─── Helpers ───────────────────────────────────────────────────────────────────

const BASE = 'http://127.0.0.1:9100';

async function apiFetch(path, options = {}) {
  const res = await fetch(BASE + path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  return res.json();
}

function showFeedback(id, message, isError = false) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = message;
  el.className = 'feedback ' + (isError ? 'error' : 'ok');
  clearTimeout(el._timer);
  el._timer = setTimeout(() => {
    el.className = 'feedback';
    el.textContent = '';
  }, 4000);
}

function populatePrinterSelect(selectId, printerList, selectedName) {
  const sel = document.getElementById(selectId);
  if (!sel) return;

  sel.innerHTML = '<option value="">— None / Not configured —</option>';

  for (const p of printerList) {
    const opt = document.createElement('option');
    opt.value = p.name;
    opt.textContent = p.name + (p.status === 'ready' ? '' : ' ⚠');
    if (p.name === selectedName) opt.selected = true;
    sel.appendChild(opt);
  }

  // If selected name not in list, add it as a custom entry (e.g. IP address)
  if (selectedName && !printerList.find((p) => p.name === selectedName)) {
    const opt = document.createElement('option');
    opt.value = selectedName;
    opt.textContent = selectedName + ' (custom)';
    opt.selected = true;
    sel.appendChild(opt);
  }
}

// ─── Initialise ────────────────────────────────────────────────────────────────

async function init() {
  // Update status bar
  try {
    const status = await apiFetch('/status');
    const bar = document.getElementById('status-bar');
    if (bar) {
      bar.className = status.ok ? 'ok' : 'error';
      bar.textContent = status.ok
        ? '✓ Bridge is running — Nexpura can print'
        : '✗ Bridge not responding';
    }
  } catch (_) {
    const bar = document.getElementById('status-bar');
    if (bar) {
      bar.className = 'error';
      bar.textContent = '✗ Cannot reach bridge on port 9100';
    }
  }

  // Load printers from bridge
  let printers = [];
  let configured = {};
  try {
    const data = await apiFetch('/printers');
    printers   = data.printers  || [];
    configured = data.configured || {};
  } catch (e) {
    console.warn('Failed to load printers:', e);
  }

  // Populate receipt printer dropdown
  populatePrinterSelect('receipt-printer', printers, configured?.receipt?.name);

  // Populate label printer dropdown
  populatePrinterSelect('label-printer', printers, configured?.label?.name);

  // Pre-fill other fields
  if (configured?.receipt) {
    const rw = document.getElementById('receipt-width');
    if (rw && configured.receipt.paperWidth) rw.value = String(configured.receipt.paperWidth);
  }

  if (configured?.label) {
    const lt = document.getElementById('label-type');
    if (lt && configured.label.type)        lt.value = configured.label.type;

    const lw = document.getElementById('label-width');
    if (lw && configured.label.labelWidth)  lw.value = String(configured.label.labelWidth);

    const lh = document.getElementById('label-height');
    if (lh && configured.label.labelHeight) lh.value = String(configured.label.labelHeight);
  }
}

// ─── Save ──────────────────────────────────────────────────────────────────────

async function saveSettings() {
  const payload = {
    receiptPrinter: {
      name:       document.getElementById('receipt-printer')?.value || '',
      paperWidth: parseInt(document.getElementById('receipt-width')?.value  || '80',  10),
      autoCut:    document.getElementById('receipt-cut')?.value === '1',
    },
    labelPrinter: {
      name:        document.getElementById('label-printer')?.value  || '',
      type:        document.getElementById('label-type')?.value     || 'zebra',
      labelWidth:  parseInt(document.getElementById('label-width')?.value  || '50',  10),
      labelHeight: parseInt(document.getElementById('label-height')?.value || '25',  10),
    },
  };

  try {
    const res = await apiFetch('/config', { method: 'POST', body: JSON.stringify(payload) });
    showFeedback('save-feedback', res.ok ? '✓ Settings saved' : '✗ ' + (res.error || 'Error'), !res.ok);
  } catch (e) {
    showFeedback('save-feedback', '✗ Failed to save: ' + e.message, true);
  }
}

// ─── Test prints ───────────────────────────────────────────────────────────────

async function testReceipt() {
  const sample = {
    businessName:  'Pierre Diamonds',
    receiptNumber: 'TEST-001',
    date:          new Date().toLocaleDateString(),
    items: [
      { description: 'Diamond Ring 18k Gold', qty: 1, price: 2500.00 },
      { description: 'Gift Wrapping',         qty: 1, price: 25.00  },
    ],
    subtotal:      2525.00,
    tax:           252.50,
    total:         2777.50,
    paymentMethod: 'Card',
    cashierName:   'Test',
  };

  try {
    const res = await apiFetch('/print/receipt', { method: 'POST', body: JSON.stringify(sample) });
    showFeedback('receipt-feedback', res.ok ? '✓ Test receipt sent!' : '✗ ' + (res.error || 'Error'), !res.ok);
  } catch (e) {
    showFeedback('receipt-feedback', '✗ ' + e.message, true);
  }
}

async function testLabel() {
  const lw = parseInt(document.getElementById('label-width')?.value  || '50',  10);
  const lh = parseInt(document.getElementById('label-height')?.value || '25',  10);

  const sample = {
    name:      'Diamond Ring 18k Gold',
    sku:       'NX-TEST-DR001',
    price:     '$2,750.00',
    metal:     '18k Yellow Gold',
    barcode:   'NX-TEST-DR001',
    storeName: 'Nexpura',
    width:     lw,
    height:    lh,
  };

  try {
    const res = await apiFetch('/print/label', { method: 'POST', body: JSON.stringify(sample) });
    showFeedback('label-feedback', res.ok ? '✓ Test label sent!' : '✗ ' + (res.error || 'Error'), !res.ok);
  } catch (e) {
    showFeedback('label-feedback', '✗ ' + e.message, true);
  }
}

// ─── Bootstrap ────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', init);
