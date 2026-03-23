import { contextBridge, ipcRenderer } from "electron";
import type {
  AppSettings,
  CatalogSearch,
  ExistingModelImport,
  GenerationPreview,
  GenerationRequest,
  PersistedAppState,
  ProviderConfig
} from "./types.js";

contextBridge.exposeInMainWorld("callahorn", {
  getState: (): Promise<PersistedAppState> => ipcRenderer.invoke("app:get-state"),
  refreshSystem: (): Promise<PersistedAppState> => ipcRenderer.invoke("system:refresh"),
  chooseDirectory: (): Promise<string | null> => ipcRenderer.invoke("settings:choose-directory"),
  updateSettings: (payload: Partial<AppSettings>): Promise<PersistedAppState> => ipcRenderer.invoke("settings:update", payload),
  searchCatalog: (payload: CatalogSearch): Promise<PersistedAppState> => ipcRenderer.invoke("catalog:search", payload),
  downloadModel: (itemId: string): Promise<PersistedAppState> => ipcRenderer.invoke("models:download", itemId),
  importExistingModel: (payload: ExistingModelImport): Promise<PersistedAppState> => ipcRenderer.invoke("models:import-existing", payload),
  updateProvider: (payload: ProviderConfig): Promise<PersistedAppState> => ipcRenderer.invoke("providers:update", payload),
  previewGeneration: (payload: GenerationRequest): Promise<GenerationPreview> => ipcRenderer.invoke("generation:preview", payload),
  runGeneration: (payload: GenerationRequest): Promise<PersistedAppState> => ipcRenderer.invoke("generation:run", payload)
});
