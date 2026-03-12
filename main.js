'use strict';

const { app, BrowserWindow, Tray, Menu, Notification, ipcMain, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

// ─── Settings helpers ──────────────────────────────────────────────────────────

function getSettingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function loadSettings() {
  const file = getSettingsPath();
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return null;
  }
}

function saveSettings(data) {
  const file = getSettingsPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}

// ─── Globals ───────────────────────────────────────────────────────────────────

let tray = null;
let settingsWindow = null;
let printServer = null;

// Expose settings helpers + BrowserWindow factory to server.js via global
global.bridge = {
  loadSettings,
  saveSettings,
  createPrintWindow: createHiddenPrintWindow,
  getMainWindow: () => settingsWindow,
};

// ─── Settings window ───────────────────────────────────────────────────────────

function createSettingsWindow() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus();
    return;
  }

  settingsWindow = new BrowserWindow({
    width: 480,
    height: 660,
    resizable: false,
    title: 'Nexpura Print Bridge — Settings',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
    },
    show: false,
  });

  settingsWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  settingsWindow.once('ready-to-show', () => {
    settingsWindow.show();
  });

  // Keep app alive when window is closed
  settingsWindow.on('close', (e) => {
    e.preventDefault();
    settingsWindow.hide();
  });
}

// ─── Hidden print window (for HTML documents) ──────────────────────────────────

function createHiddenPrintWindow(html, paperSize) {
  return new Promise((resolve, reject) => {
    const win = new BrowserWindow({
      width: 800,
      height: 600,
      show: false,
      webPreferences: { nodeIntegration: false, contextIsolation: true },
    });

    win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));

    win.webContents.once('did-finish-load', () => {
      win.webContents.print(
        {
          silent: true,
          printBackground: true,
          pageSize: paperSize || 'A4',
        },
        (success, errorType) => {
          win.destroy();
          if (success) resolve();
          else reject(new Error(errorType));
        }
      );
    });

    win.webContents.once('did-fail-load', (_e, code, desc) => {
      win.destroy();
      reject(new Error(desc));
    });
  });
}

// ─── Tray icon ────────────────────────────────────────────────────────────────

function buildTrayIcon() {
  const iconPath = path.join(__dirname, 'assets', 'icon.png');
  const img = nativeImage.createFromPath(iconPath);
  tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img);
  tray.setToolTip('Nexpura Print Bridge');
  refreshTrayMenu();
  tray.on('double-click', createSettingsWindow);
}

function refreshTrayMenu() {
  const settings = loadSettings();
  const receiptName = settings?.printers?.receipt?.name || 'Not configured';
  const labelName = settings?.printers?.label?.name || 'Not configured';

  const menu = Menu.buildFromTemplate([
    { label: 'Nexpura Print Bridge', enabled: false },
    { type: 'separator' },
    {
      label: 'Status',
      enabled: false,
      sublabel: `Receipt: ${receiptName} | Label: ${labelName}`,
    },
    { label: `Receipt: ${receiptName}`, enabled: false },
    { label: `Label:   ${labelName}`, enabled: false },
    { type: 'separator' },
    { label: 'Settings…', click: createSettingsWindow },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        // Allow real quit
        settingsWindow && settingsWindow.removeAllListeners('close');
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

// ─── IPC handlers (called from preload/renderer) ───────────────────────────────

ipcMain.handle('get-settings', () => loadSettings());

ipcMain.handle('save-settings', (_e, data) => {
  saveSettings(data);
  refreshTrayMenu();
  return { ok: true };
});

ipcMain.handle('get-printers', async () => {
  // getPrintersAsync available in Electron 22+
  try {
    const list = await settingsWindow?.webContents?.getPrintersAsync?.() ?? [];
    return list.map((p) => ({ name: p.name, status: p.status === 0 ? 'ready' : 'busy' }));
  } catch {
    return [];
  }
});

// ─── App lifecycle ─────────────────────────────────────────────────────────────

app.whenReady().then(() => {
  // Prevent showing in Dock on macOS
  if (process.platform === 'darwin') app.dock?.hide();

  // Don't quit when all windows close
  app.on('window-all-closed', (e) => e.preventDefault());

  buildTrayIcon();

  // Start HTTP server
  try {
    printServer = require('./server');
  } catch (err) {
    console.error('Failed to start print server:', err);
  }

  // First-run: open settings automatically
  const settings = loadSettings();
  if (!settings) {
    createSettingsWindow();
  }

  // Startup notification
  if (Notification.isSupported()) {
    new Notification({
      title: 'Nexpura Print Bridge',
      body: 'Print Bridge running — ready on port 9100',
    }).show();
  }
});
