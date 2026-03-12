# Nexpura Print Bridge

A lightweight desktop app that lets [Nexpura](https://nexpura.app) — a web-based jewellery SaaS — print directly to local receipt printers (ESC/POS) and label printers (Zebra ZPL / TSC TSPL) that the browser can't reach on its own.

---

## How It Works

```
Nexpura Web App  ──POST──▶  localhost:9100  ──raw bytes──▶  Local Printer
```

The bridge runs silently in your system tray and exposes a local HTTP API on port `9100`. Nexpura sends print jobs to this API; the bridge formats them and forwards them to the correct printer.

---

## Installation

### macOS
1. Download `Nexpura-Print-Bridge.dmg` from the [Releases](../../releases) page.
2. Open the `.dmg` and drag **Nexpura Print Bridge** to your Applications folder.
3. Launch the app. A printer icon will appear in your menu bar.
4. Click the icon → **Settings** to configure your printers.

### Windows
1. Download `Nexpura-Print-Bridge-Setup.exe` (or the portable `.exe`) from Releases.
2. Run the installer and follow the prompts.
3. The app starts automatically and appears in your system tray (bottom-right).
4. Right-click the tray icon → **Settings** to configure.

---

## Configuring Printers

Open **Settings** from the tray icon and fill in:

### Receipt Printer
| Field | Description |
|-------|-------------|
| **Printer** | Select from the list of OS-detected printers, or type an IP address (`192.168.1.50:9100`) |
| **Paper Width** | `58 mm` or `80 mm` |
| **Auto-cut** | Whether to send a cut command after each receipt |

### Label Printer
| Field | Description |
|-------|-------------|
| **Printer** | Select from the list or enter an IP/device path |
| **Printer Type** | `Zebra (ZPL)`, `TSC (TSPL)`, `DYMO`, or `Brother` |
| **Label Width / Height** | In millimetres — must match your physical label stock |

Click **Save Settings**, then use the **Test Print** buttons to verify.

---

## Supported Printers

### Receipt Printers (ESC/POS)
- EPSON TM-T88 series (IV, V, VI)
- EPSON TM-T20 series
- Star TSP series (100, 650, 700)
- Bixolon SRP series
- Any ESC/POS compatible printer (USB, serial, or TCP/IP)

### Label Printers (ZPL)
- Zebra ZD220, ZD230, ZD420, ZD620
- Zebra GK420, GT800, ZT230, ZT410
- Any Zebra 203 dpi thermal label printer

### Label Printers (TSPL)
- TSC DA200, DA300
- TSC TDP series (225, 247)
- TSC TTP series (225, 247, 342)
- Any TSC / TSPL-compatible printer

### Document Printing (via OS)
- Any printer visible to the OS (Laser, Inkjet, PDF, etc.)
- Used for A4/Letter documents via `POST /print/document`

---

## HTTP API Reference

The bridge listens on `http://127.0.0.1:9100`. All endpoints accept/return JSON.

### `GET /status`
```json
{ "ok": true, "version": "1.0.0", "printers": ["EPSON TM-T88VI", "Zebra ZD220"] }
```

### `GET /printers`
Returns OS printer list and currently configured printers.

### `POST /print/receipt`
```json
{
  "businessName": "Pierre Diamonds",
  "receiptNumber": "R-001",
  "date": "12/03/2026",
  "items": [{ "description": "Diamond Ring 18k", "qty": 1, "price": 2500.00 }],
  "subtotal": 2500.00,
  "tax": 250.00,
  "total": 2750.00,
  "paymentMethod": "Card",
  "cashierName": "Pierre"
}
```

### `POST /print/label`
```json
{
  "name": "Diamond Ring 18k Gold",
  "sku": "NX-PIERRE-DR001",
  "price": "$2,750.00",
  "metal": "18k Yellow Gold",
  "barcode": "NX-PIERRE-DR001",
  "width": 50,
  "height": 25
}
```

### `POST /print/document`
```json
{ "html": "<html>...</html>", "paperSize": "A4" }
```

### `POST /config`
```json
{
  "receiptPrinter": { "name": "EPSON TM-T88VI", "paperWidth": 80 },
  "labelPrinter": { "name": "Zebra ZD220", "labelWidth": 50, "labelHeight": 25, "type": "zebra" }
}
```

---

## Connecting to Nexpura

In your Nexpura store settings, enable **Local Print Bridge** and ensure the bridge URL is set to:
```
http://127.0.0.1:9100
```

Nexpura will verify connectivity via `GET /status` before sending any print jobs.

---

## Troubleshooting

### Port 9100 is blocked / already in use
- Another app may be using port 9100.
- On Windows: run `netstat -ano | findstr 9100` to find the conflicting process.
- On macOS/Linux: run `lsof -i :9100`.
- Quit the conflicting app, then restart Print Bridge.

### Printer not showing in the list
- Make sure the printer is powered on and connected via USB or network.
- On Windows: check **Control Panel → Devices and Printers**.
- On macOS: check **System Settings → Printers & Scanners**.
- For network printers, enter the IP address directly (e.g. `192.168.1.50:9100`).

### Receipt prints garbled text
- Verify you've selected the correct **Paper Width** (58 mm vs 80 mm).
- Ensure the printer supports ESC/POS — most thermal receipt printers do.

### Label prints in the wrong position
- Check **Label Width** and **Label Height** match the actual label stock loaded in the printer.
- Make sure the correct **Printer Type** is selected (Zebra = ZPL, TSC = TSPL).

### "No receipt printer configured" error
- Open Settings from the tray icon and select a receipt printer, then click Save.

### App not starting on login (Windows)
- Go to Task Manager → Startup tab → enable **Nexpura Print Bridge**.

### App not starting on login (macOS)
- Go to System Settings → General → Login Items → add Nexpura Print Bridge.

---

## Building from Source

```bash
git clone https://github.com/nexpura/print-bridge.git
cd print-bridge
npm install
npm start          # run in dev mode
npm run build:mac  # build macOS DMG
npm run build:win  # build Windows installer
```

Requires Node.js 18+ and npm.

---

## Security

The HTTP server binds to `127.0.0.1` only — it is **not** accessible from the network. Only processes running on the same machine (including your browser) can reach it.

---

## License

MIT © Nexpura
