import { app, BrowserWindow, dialog, ipcMain } from "electron";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  detectSystemResources,
  downloadCatalogItem,
  getAppState,
  importExistingModel,
  persistSystemSnapshot,
  previewGeneration,
  runGeneration,
  searchModelCatalog,
  updateProvider,
  updateSettings
} from "./services/app-state.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow: BrowserWindow | null = null;

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 980,
    minWidth: 1120,
    minHeight: 760,
    backgroundColor: "#efe7da",
    titleBarStyle: "hiddenInset",
    webPreferences: {
      preload: path.join(__dirname, "preload.js")
    }
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    await mainWindow.loadURL(devServerUrl);
  } else {
    await mainWindow.loadFile(path.join(__dirname, "../dist/index.html"));
  }
}

app.whenReady().then(async () => {
  const snapshot = await detectSystemResources();
  await persistSystemSnapshot(snapshot);
  await createWindow();

  app.on("activate", async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

ipcMain.handle("app:get-state", async () => getAppState());

ipcMain.handle("system:refresh", async () => {
  const snapshot = await detectSystemResources();
  await persistSystemSnapshot(snapshot);
  return getAppState();
});

ipcMain.handle("settings:choose-directory", async () => {
  const result = await dialog.showOpenDialog({
    properties: ["openDirectory", "createDirectory"]
  });

  return result.canceled ? null : result.filePaths[0];
});

ipcMain.handle("settings:update", async (_event, payload) => updateSettings(payload));
ipcMain.handle("catalog:search", async (_event, payload) => searchModelCatalog(payload));
ipcMain.handle("models:download", async (_event, itemId: string) => downloadCatalogItem(itemId));
ipcMain.handle("models:import-existing", async (_event, payload) => importExistingModel(payload));
ipcMain.handle("providers:update", async (_event, payload) => updateProvider(payload));
ipcMain.handle("generation:preview", async (_event, payload) => previewGeneration(payload));
ipcMain.handle("generation:run", async (_event, payload) => runGeneration(payload));
