/// <reference types="vite/client" />

declare global {
  interface Window {
    callahorn: {
      getState: () => Promise<import("../electron/types").PersistedAppState>;
      refreshSystem: () => Promise<import("../electron/types").PersistedAppState>;
      chooseDirectory: () => Promise<string | null>;
      updateSettings: (
        payload: Partial<import("../electron/types").AppSettings>
      ) => Promise<import("../electron/types").PersistedAppState>;
      searchCatalog: (
        payload: import("../electron/types").CatalogSearch
      ) => Promise<import("../electron/types").PersistedAppState>;
      downloadModel: (itemId: string) => Promise<import("../electron/types").PersistedAppState>;
      importExistingModel: (
        payload: import("../electron/types").ExistingModelImport
      ) => Promise<import("../electron/types").PersistedAppState>;
      updateProvider: (
        payload: import("../electron/types").ProviderConfig
      ) => Promise<import("../electron/types").PersistedAppState>;
      previewGeneration: (
        payload: import("../electron/types").GenerationRequest
      ) => Promise<import("../electron/types").GenerationPreview>;
      runGeneration: (
        payload: import("../electron/types").GenerationRequest
      ) => Promise<import("../electron/types").PersistedAppState>;
    };
  }
}

export {};
