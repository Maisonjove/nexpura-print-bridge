'use strict';

const express = require('express');
const cors = require('cors');
const net = require('net');
const { formatReceipt } = require('./printers/escpos');
const { formatStockLabel: formatZPL } = require('./printers/zpl');
const { formatStockLabel: formatTSPL } = require('./printers/tspl');

const PORT = 9100;
const VERSION = '1.0.0';

// ─── CORS — allow localhost + nexpura.app ──────────────────────────────────────

const corsOptions = {
  origin: (origin, cb) => {
    if (!origin) return cb(null, true); // same-origin / non-browser
    const allowed =
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ||
      /^https?:\/\/([a-z0-9-]+\.)?nexpura\.app$/.test(origin);
    cb(allowed ? null : new Error('CORS: origin not allowed'), allowed);
  },
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true,
};

const app = express();
app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(express.json({ limit: '10mb' }));

// ─── Settings bridge ───────────────────────────────────────────────────────────

function getSettings() {
  return global.bridge?.loadSettings() || {};
}

function updateSettings(patch) {
  const current = getSettings();
  const updated = {
    ...current,
    printers: {
      receipt: patch.receiptPrinter || current?.printers?.receipt || null,
      label: patch.labelPrinter || current?.printers?.label || null,
    },
  };
  global.bridge?.saveSettings(updated);
  return updated;
}

// ─── Raw TCP send (ESC/POS & ZPL/TSPL) ────────────────────────────────────────

/**
 * Send raw bytes/string to a TCP printer (e.g. network ESC/POS or Zebra).
 * Falls back to writing to a named device path if printerName looks like one.
 */
function sendRawTCP(host, port, data) {
  return new Promise((resolve, reject) => {
    const client = new net.Socket();
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data, 'binary');

    client.connect(port, host, () => {
      client.write(buf, () => {
        client.destroy();
        resolve();
      });
    });

    client.on('error', reject);
    client.setTimeout(5000, () => {
      client.destroy();
      reject(new Error('Printer connection timed out'));
    });
  });
}

/**
 * Detect if printerName looks like a host:port, IP, or device path and route accordingly.
 * For Windows/macOS printers addressed by name, we write to a named Windows printer queue
 * via node's built-in mechanisms or fall back to a helpful error.
 */
async function sendRawToPrinter(printerName, rawData) {
  if (!printerName) throw new Error('No printer configured');

  // host:port  e.g. "192.168.1.50:9100"
  const tcpMatch = printerName.match(/^(.+):(\d+)$/);
  if (tcpMatch) {
    return sendRawTCP(tcpMatch[1], parseInt(tcpMatch[2], 10), rawData);
  }

  // Plain IP — use default port 9100
  const ipMatch = printerName.match(/^\d+\.\d+\.\d+\.\d+$/);
  if (ipMatch) {
    return sendRawTCP(printerName, 9100, rawData);
  }

  // Device path (Linux/Mac: /dev/usb/lp0, /dev/tty.usbserial…)
  if (printerName.startsWith('/dev/')) {
    const fs = require('fs');
    return new Promise((resolve, reject) => {
      fs.writeFile(printerName, Buffer.isBuffer(rawData) ? rawData : Buffer.from(rawData, 'binary'), (err) =>
        err ? reject(err) : resolve()
      );
    });
  }

  // Named OS printer — on macOS/Linux use lp command; on Windows use net use / copy
  if (process.platform === 'win32') {
    const { execFile } = require('child_process');
    const tmp = require('os').tmpdir() + '\\nxpb_' + Date.now() + '.bin';
    const fs = require('fs');
    fs.writeFileSync(tmp, Buffer.isBuffer(rawData) ? rawData : Buffer.from(rawData, 'binary'));
    return new Promise((resolve, reject) => {
      execFile('cmd', ['/c', `copy /b "${tmp}" "\\\\localhost\\${printerName}"`], (err) => {
        fs.unlinkSync(tmp);
        err ? reject(err) : resolve();
      });
    });
  } else {
    // macOS / Linux — lp
    const { spawn } = require('child_process');
    return new Promise((resolve, reject) => {
      const lp = spawn('lp', ['-d', printerName, '-o', 'raw', '-']);
      lp.stdin.write(Buffer.isBuffer(rawData) ? rawData : Buffer.from(rawData, 'binary'));
      lp.stdin.end();
      lp.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`lp exited ${code}`))));
      lp.on('error', reject);
    });
  }
}

// ─── Routes ────────────────────────────────────────────────────────────────────

// GET /status
app.get('/status', (req, res) => {
  const s = getSettings();
  const configured = [];
  if (s?.printers?.receipt?.name) configured.push(s.printers.receipt.name);
  if (s?.printers?.label?.name) configured.push(s.printers.label.name);
  res.json({ ok: true, version: VERSION, printers: configured });
});

// GET /printers
app.get('/printers', async (req, res) => {
  const s = getSettings();

  // Try to get OS printer list via Electron IPC bridge
  let osPrinters = [];
  try {
    osPrinters = (await global.bridge?.getMainWindow()?.webContents?.getPrintersAsync?.()) ?? [];
  } catch (_) {}

  const printers = osPrinters.map((p) => ({
    name: p.name,
    type: 'usb',
    status: p.status === 0 ? 'ready' : 'busy',
  }));

  res.json({
    printers,
    configured: {
      receipt: s?.printers?.receipt || null,
      label: s?.printers?.label || null,
    },
  });
});

// POST /print/receipt
app.post('/print/receipt', async (req, res) => {
  const s = getSettings();
  const receiptConfig = s?.printers?.receipt;

  if (!receiptConfig?.name) {
    return res.status(400).json({ ok: false, error: 'No receipt printer configured. Open Settings to configure.' });
  }

  try {
    const raw = formatReceipt(req.body, receiptConfig.paperWidth || 80);
    await sendRawToPrinter(receiptConfig.name, raw);
    res.json({ ok: true });
  } catch (err) {
    console.error('[receipt]', err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// POST /print/label
app.post('/print/label', async (req, res) => {
  const s = getSettings();
  const labelConfig = s?.printers?.label;

  if (!labelConfig?.name) {
    return res.status(400).json({ ok: false, error: 'No label printer configured. Open Settings to configure.' });
  }

  try {
    const type = labelConfig.type || 'zebra';
    const raw = type === 'tsc' ? formatTSPL(req.body) : formatZPL(req.body);
    await sendRawToPrinter(labelConfig.name, raw);
    res.json({ ok: true });
  } catch (err) {
    console.error('[label]', err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// POST /print/document
app.post('/print/document', async (req, res) => {
  const { html, paperSize } = req.body;
  if (!html) return res.status(400).json({ ok: false, error: 'Missing html field' });

  try {
    await global.bridge?.createPrintWindow(html, paperSize);
    res.json({ ok: true });
  } catch (err) {
    console.error('[document]', err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// POST /config
app.post('/config', (req, res) => {
  try {
    updateSettings(req.body);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ─── Start ─────────────────────────────────────────────────────────────────────

app.listen(PORT, '127.0.0.1', () => {
  console.log(`[Nexpura Print Bridge] HTTP server listening on http://127.0.0.1:${PORT}`);
});

module.exports = app;
