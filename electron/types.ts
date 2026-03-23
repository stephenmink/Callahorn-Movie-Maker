export type DiskSnapshot = {
  mount: string;
  totalGb: number;
  freeGb: number;
};

export type GpuSnapshot = {
  vendor: string;
  model: string;
  vramMb: number;
};

export type SystemSnapshot = {
  capturedAt: string;
  cpu: {
    manufacturer: string;
    brand: string;
    cores: number;
    physicalCores: number;
  };
  memory: {
    totalGb: number;
    freeGb: number;
  };
  gpus: GpuSnapshot[];
  disks: DiskSnapshot[];
  platform: string;
  hostname: string;
};

export type AppSettings = {
  modelRoot: string;
  cacheRoot: string;
  downloadRoot: string;
  outputRoot: string;
  runtimeRoot: string;
  providerMode: "local-first" | "api-first" | "hybrid";
};

export type FitRating = "excellent" | "good" | "review" | "stretch";

export type ModelRequirements = {
  minRamGb: number;
  minVramGb?: number;
  diskGb: number;
};

export type CatalogItem = {
  id: string;
  name: string;
  provider: "huggingface" | "git";
  source: "curated" | "huggingface" | "git";
  task: string;
  summary: string;
  sourceUrl: string;
  tags: string[];
  requirements: ModelRequirements;
  repoId?: string;
  defaultBranch?: string;
  fit: FitRating;
  recommendationReason: string;
};

export type RecommendedModel = CatalogItem;

export type ExistingModelInstall = {
  id: string;
  name: string;
  path: string;
  provider: string;
  task?: string;
  sourceUrl?: string;
};

export type ExistingModelImport = {
  name: string;
  path: string;
  provider: string;
};

export type ProviderConfig = {
  id: string;
  name: string;
  kind: "local-command" | "openai-compatible" | "azure-foundry";
  enabled: boolean;
  executable: string;
  commandTemplate: string;
  workingDirectory: string;
  baseUrl: string;
  requestPath: string;
  apiKey: string;
  apiKeyHeader: string;
  model: string;
};

export type CatalogSearch = {
  query: string;
  source: "curated" | "huggingface" | "git";
};

export type DownloadRecord = {
  id: string;
  itemId: string;
  name: string;
  destination: string;
  status: "ready" | "completed" | "failed";
  downloadedAt: string;
  fileCount: number;
  note: string;
};

export type GenerationRequest = {
  prompt: string;
  negativePrompt: string;
  providerId: string;
  installedModelId: string;
  width: number;
  height: number;
  frames: number;
  steps: number;
  seed: string;
};

export type GenerationPreview = {
  kind: "local-command" | "openai-compatible" | "azure-foundry";
  command?: string;
  url?: string;
  payload?: Record<string, unknown>;
};

export type GenerationRecord = {
  id: string;
  providerId: string;
  installedModelId: string;
  prompt: string;
  createdAt: string;
  status: "previewed" | "completed" | "failed";
  outputPath?: string;
  note: string;
};

export type PersistedAppState = {
  system: SystemSnapshot | null;
  settings: AppSettings;
  recommendations: RecommendedModel[];
  catalog: RecommendedModel[];
  installedModels: ExistingModelInstall[];
  providers: ProviderConfig[];
  downloads: DownloadRecord[];
  generations: GenerationRecord[];
};
