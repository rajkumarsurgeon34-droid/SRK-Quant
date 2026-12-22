// SRK Quant — Windows 11 desktop app (Electron)
const { app, BrowserWindow, ipcMain, net, dialog, shell, Menu } = require("electron");
const path = require("path"), fs = require("fs");
if (!app.requestSingleInstanceLock()) app.quit();
let win;
app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
function createWindow() {
  win = new BrowserWindow({ width: 1320, height: 880, minWidth: 420, minHeight: 500, backgroundColor: "#ffffff", title: "SRK Quant", icon: path.join(__dirname, "icon.png"), webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true } });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, "www", "index.html"));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
}
// Requests run here so the data sources aren't blocked by browser rules. Only these hosts are allowed.
const ALLOWED = [/^https:\/\/query[12]\.finance\.yahoo\.com\//, /^https:\/\/apiconnect\.angelone\.in\/rest\//, /^https:\/\/generativelanguage\.googleapis\.com\//];
ipcMain.handle("srk:request", async (_e, { url, method = "GET", headers = {}, body }) => {
  if (!ALLOWED.some((r) => r.test(url))) return { status: 403, text: "blocked host" };
  try { const r = await net.fetch(url, { method, headers, body }); return { status: r.status, text: await r.text() }; } catch (e) { return { status: 599, text: String(e.message || e) }; }
});
ipcMain.handle("srk:saveText", async (e, { name, text }) => {
  const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), { defaultPath: path.join(app.getPath("documents"), path.basename(name)) });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, text, "utf8"); return r.filePath;
});
app.setAppUserModelId("com.shazverse.srkquant");
app.whenReady().then(createWindow);
app.on("window-all-closed", () => app.quit());
