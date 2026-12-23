const { app, BrowserWindow, Menu, Tray, desktopCapturer, dialog, ipcMain, session, shell } = require('electron');
const { autoUpdater } = require('electron-updater');
const fs = require('fs');
const path = require('path');

const SITE = 'https://ratchat.ratnet.ca';
const HOME = `${SITE}/`;
const ICON = path.join(__dirname, 'icon.png');

let win;
let tray;
let quitting = false;

// Started by Windows at sign-in: stay in the tray.
const LOGIN_ARGS = ['--hidden'];
const startsAtLogin = () => app.getLoginItemSettings({ args: LOGIN_ARGS }).openAtLogin;
const setStartAtLogin = (openAtLogin) => app.setLoginItemSettings({ openAtLogin, args: LOGIN_ARGS });

const ours = (url) => {
  try { return new URL(url).origin === SITE; } catch { return false; }
};

function show() {
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

// An open chat marks messages read, which would swallow their notifications.
function park() {
  win.webContents.send('park');
}

async function pickScreen(request, callback) {
  const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
  const { response, checkboxChecked } = await dialog.showMessageBox(win, {
    title: 'Share your screen',
    message: 'What do you want to share?',
    buttons: [...sources.map((s) => s.name.slice(0, 60)), 'Cancel'],
    cancelId: sources.length,
    checkboxLabel: 'Include computer sound (others may hear themselves echo)',
    noLink: false,
  });
  const video = sources[response];
  try {
    callback(video ? { video, ...(checkboxChecked && { audio: 'loopback' }) } : {});
  } catch {
    // Electron throws when the request is turned down.
  }
}

function trayMenu(update) {
  return Menu.buildFromTemplate([
    { label: 'Open Ratchat', click: show },
    ...(update ? [{ label: `Restart to update to ${update}`, click: () => {
      quitting = true;
      autoUpdater.quitAndInstall();
    } }] : []),
    { label: 'Start with Windows', type: 'checkbox', checked: startsAtLogin(), click: (item) => setStartAtLogin(item.checked) },
    { label: 'Quit', click: () => app.quit() },
  ]);
}

// Downloads in the background and installs on quit, or sooner from the tray.
function watchForUpdates() {
  autoUpdater.on('update-downloaded', ({ version }) => tray.setContextMenu(trayMenu(version)));
  autoUpdater.on('error', (error) => console.error('Update check failed:', error.message));
  const check = () => autoUpdater.checkForUpdatesAndNotify().catch(() => {});
  check();
  setInterval(check, 4 * 60 * 60 * 1000);
}

function create() {
  win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 420,
    minHeight: 500,
    icon: ICON,
    show: !process.argv.includes('--hidden'),
    backgroundColor: '#111111',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  win.removeMenu();

  const contents = win.webContents;
  contents.setWindowOpenHandler(({ url }) => {
    if (ours(url)) win.loadURL(url);
    else if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event, url) => {
    if (ours(url)) return;
    event.preventDefault();
    if (/^https?:/.test(url)) shell.openExternal(url);
  });
  // The site warns before leaving a call; without this Electron silently stays put.
  contents.on('will-prevent-unload', (event) => {
    const leave = quitting || dialog.showMessageBoxSync(win, {
      message: 'Leave this page? You may be disconnected from your call.',
      buttons: ['Stay', 'Leave'],
      cancelId: 0,
    }) === 1;
    if (leave) event.preventDefault();
  });
  contents.on('did-fail-load', (event, code, description, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return;
    const page = `<body style="font-family:sans-serif;background:#111;color:#eee;text-align:center;padding-top:30vh">
      <p>Can't reach Ratchat.</p><button onclick="location.href='${HOME}'">Try again</button></body>`;
    win.loadURL(`data:text/html,${encodeURIComponent(page)}`);
  });

  win.on('minimize', park);
  win.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    park();
    win.hide();
  });

  win.loadURL(HOME);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId('ca.ratnet.ratchat.desktop');
  app.on('second-instance', show);
  app.on('before-quit', () => { quitting = true; });
  ipcMain.on('show', show);

  app.whenReady().then(() => {
    const allowed = ['media', 'display-capture', 'notifications', 'fullscreen', 'clipboard-sanitized-write'];
    session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) => {
      callback(allowed.includes(permission) && (permission === 'fullscreen' || ours(details.requestingUrl)));
    });
    session.defaultSession.setDisplayMediaRequestHandler(pickScreen);
    // On by default, set once so that turning it off sticks.
    const marker = path.join(app.getPath('userData'), 'login-item-set');
    if (app.isPackaged && !fs.existsSync(marker)) {
      setStartAtLogin(true);
      fs.writeFileSync(marker, '');
    }
    create();

    tray = new Tray(ICON);
    tray.setToolTip('Ratchat');
    tray.setContextMenu(trayMenu());
    tray.on('click', show);
    if (app.isPackaged) watchForUpdates();
  });
}
