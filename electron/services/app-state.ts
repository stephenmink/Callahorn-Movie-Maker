import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import Store from "electron-store";
import si from "systeminformation";
import type {
  AppSettings,
  CatalogSearch,
  ExistingModelImport,
  ExistingModelInstall,
  GenerationPreview,
  GenerationRecord,
  GenerationRequest,
  PersistedAppState,
  ProviderConfig,
  RecommendedModel,
  SystemSnapshot
} from "../types.js";
import { createDownloadPlan, recommendModels, searchCatalog } from "./model-catalog.js";

const home = os.homedir();

const defaultSettings: AppSettings = {
  modelRoot: path.join(home, "Callahorn", "models"),
  cacheRoot: path.join(home, "Callahorn", "cache"),
  downloadRoot: path.join(home, "Callahorn", "downloads"),
  outputRoot: path.join(home, "Callahorn", "outputs"),
  runtimeRoot: path.join(home, "Callahorn", "runtimes"),
  providerMode: "local-first"
};

const defaultProviders: ProviderConfig[] = [
  {
    id: "local-command",
    name: "Local command runtime",
    kind: "local-command",
    enabled: true,
    executable: "",
    commandTemplate:
      '"{executable}" --prompt "{prompt}" --model "{modelPath}" --width {width} --height {height} --frames {frames} --steps {steps} --output "{outputPath}"',
    workingDirectory: "",
    baseUrl: "",
    requestPath: "",
    apiKey: "",
    apiKeyHeader: "Authorization",
    model: ""
  },
  {
    id: "openai-compatible",
    name: "OpenAI-compatible API",
    kind: "openai-compatible",
    enabled: false,
    executable: "",
    commandTemplate: "",
    workingDirectory: "",
    baseUrl: "http://localhost:11434",
    requestPath: "/v1/responses",
    apiKey: "",
    apiKeyHeader: "Authorization",
    model: ""
  },
  {
    id: "azure-foundry",
    name: "Azure / Foundry API",
    kind: "azure-foundry",
    enabled: false,
    executable: "",
    commandTemplate: "",
    workingDirectory: "",
    baseUrl: "",
    requestPath: "/openai/responses?api-version=2025-03-01-preview",
    apiKey: "",
    apiKeyHeader: "api-key",
    model: ""
  }
];

const store = new Store<PersistedAppState>({
  name: "callahorn-state",
  defaults: {
    system: null,
    settings: defaultSettings,
    recommendations: [],
    catalog: [],
    installedModels: [],
    providers: defaultProviders,
    downloads: [],
    generations: []
  }
});

function roundGb(bytes: number) {
  return Math.round((bytes / 1024 / 1024 / 1024) * 10) / 10;
}

function slugify(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "item";
}

async function ensureDirectories(settings: AppSettings) {
  await Promise.all(
    [settings.modelRoot, settings.cacheRoot, settings.downloadRoot, settings.outputRoot, settings.runtimeRoot].map((target) =>
      fs.mkdir(target, { recursive: true })
    )
  );
}

async function writeJsonArtifact(filename: string, payload: unknown) {
  const settings = store.get("settings") ?? defaultSettings;
  await ensureDirectories(settings);
  await fs.writeFile(path.join(settings.cacheRoot, filename), JSON.stringify(payload, null, 2), "utf8");
}

async function exportStateArtifacts() {
  await writeJsonArtifact("app-state-export.json", getAppState());
}

async function downloadFile(url: string, destination: string) {
  const response = await fetch(url, {
    headers: {
      "User-Agent": "CallahornCreator/0.1"
    }
  });

  if (!response.ok) {
    throw new Error(`Download failed for ${url}: ${response.status} ${response.statusText}`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.writeFile(destination, buffer);
}

async function ensureSystemSnapshot() {
  const current = store.get("system");
  if (current) {
    return current;
  }
  const snapshot = await detectSystemResources();
  await persistSystemSnapshot(snapshot);
  return snapshot;
}

function buildLocalPreview(provider: ProviderConfig, request: GenerationRequest, modelPath: string, outputRoot: string): GenerationPreview {
  const outputPath = path.join(outputRoot, `${Date.now()}-${slugify(provider.id)}.log`);
  const command = provider.commandTemplate
    .replaceAll("{executable}", provider.executable)
    .replaceAll("{prompt}", request.prompt.replaceAll('"', '\\"'))
    .replaceAll("{modelPath}", modelPath)
    .replaceAll("{width}", String(request.width))
    .replaceAll("{height}", String(request.height))
    .replaceAll("{frames}", String(request.frames))
    .replaceAll("{steps}", String(request.steps))
    .replaceAll("{outputPath}", outputPath);

  return {
    kind: provider.kind,
    command
  };
}

function buildApiPreview(provider: ProviderConfig, request: GenerationRequest): GenerationPreview {
  const baseUrl = provider.baseUrl.replace(/\/$/, "");
  const url = provider.requestPath.startsWith("http") ? provider.requestPath : `${baseUrl}${provider.requestPath}`;
  return {
    kind: provider.kind,
    url,
    payload: {
      model: provider.model,
      input: request.prompt,
      metadata: {
        negativePrompt: request.negativePrompt,
        width: request.width,
        height: request.height,
        frames: request.frames,
        steps: request.steps,
        seed: request.seed
      }
    }
  };
}

function resolveGenerationContext(request: GenerationRequest) {
  const settings = store.get("settings") ?? defaultSettings;
  const provider = (store.get("providers") ?? defaultProviders).find((entry) => entry.id === request.providerId);
  const installed = (store.get("installedModels") ?? []).find((entry) => entry.id === request.installedModelId);

  if (!provider) {
    throw new Error("Selected provider was not found.");
  }

  return {
    settings,
    provider,
    installed
  };
}

async function appendGenerationRecord(record: GenerationRecord) {
  const generations = store.get("generations") ?? [];
  store.set("generations", [record, ...generations].slice(0, 20));
  await writeJsonArtifact("generation-history.json", store.get("generations"));
  await exportStateArtifacts();
}

export async function detectSystemResources(): Promise<SystemSnapshot> {
  const [cpu, mem, graphics, fsSize, osInfo] = await Promise.all([si.cpu(), si.mem(), si.graphics(), si.fsSize(), si.osInfo()]);

  return {
    capturedAt: new Date().toISOString(),
    cpu: {
      manufacturer: cpu.manufacturer,
      brand: cpu.brand,
      cores: cpu.cores,
      physicalCores: cpu.physicalCores
    },
    memory: {
      totalGb: roundGb(mem.total),
      freeGb: roundGb(mem.available)
    },
    gpus: graphics.controllers.map((gpu) => ({
      vendor: gpu.vendor || "Unknown",
      model: gpu.model || "Unknown GPU",
      vramMb: gpu.vram || 0
    })),
    disks: fsSize.map((disk) => ({
      mount: disk.mount,
      totalGb: roundGb(disk.size),
      freeGb: roundGb(disk.available)
    })),
    platform: `${osInfo.platform} ${osInfo.release}`,
    hostname: os.hostname()
  };
}

export async function persistSystemSnapshot(snapshot: SystemSnapshot) {
  store.set("system", snapshot);
  store.set("recommendations", recommendModels(snapshot));
  await writeJsonArtifact("system-profile.json", snapshot);
  await writeJsonArtifact("recommended-models.json", store.get("recommendations"));
  await exportStateArtifacts();
}

export async function updateSettings(payload: Partial<AppSettings>) {
  const current = store.get("settings") ?? defaultSettings;
  const next = { ...current, ...payload };
  store.set("settings", next);
  await ensureDirectories(next);
  await exportStateArtifacts();
  return getAppState();
}

export async function searchModelCatalog(payload: CatalogSearch) {
  const snapshot = await ensureSystemSnapshot();
  const catalog = await searchCatalog(snapshot, payload.query, payload.source);
  store.set("catalog", catalog);
  await writeJsonArtifact("catalog-results.json", { ...payload, results: catalog });
  await exportStateArtifacts();
  return getAppState();
}

export async function downloadCatalogItem(itemId: string) {
  const settings = store.get("settings") ?? defaultSettings;
  await ensureDirectories(settings);
  const catalog = store.get("catalog") ?? [];
  const recommendations = store.get("recommendations") ?? [];
  const item = [...catalog, ...recommendations].find((entry) => entry.id === itemId);

  if (!item) {
    throw new Error("Catalog item not found.");
  }

  const plan = await createDownloadPlan(item);
  const destinationRoot = path.join(settings.modelRoot, plan.targetFolderName);

  for (const entry of plan.entries) {
    const destination = path.join(destinationRoot, entry.relativePath);
    await downloadFile(entry.url, destination);
  }

  const installs = store.get("installedModels") ?? [];
  const install: ExistingModelInstall = {
    id: `${item.provider}:${item.id}`,
    name: item.name,
    path: destinationRoot,
    provider: item.provider,
    task: item.task,
    sourceUrl: item.sourceUrl
  };
  store.set(
    "installedModels",
    [install, ...installs.filter((entry) => entry.id !== install.id)]
  );

  const downloads = store.get("downloads") ?? [];
  store.set("downloads", [
    {
      id: `${item.id}:${Date.now()}`,
      itemId: item.id,
      name: item.name,
      destination: destinationRoot,
      status: "completed",
      downloadedAt: new Date().toISOString(),
      fileCount: plan.entries.length,
      note: plan.note
    },
    ...downloads
  ]);

  await writeJsonArtifact("download-history.json", store.get("downloads"));
  await exportStateArtifacts();
  return getAppState();
}

export async function importExistingModel(payload: ExistingModelImport) {
  const installs = store.get("installedModels") ?? [];
  const nextInstall: ExistingModelInstall = {
    id: `${payload.provider}:${slugify(payload.name)}:${payload.path}`,
    name: payload.name,
    path: payload.path,
    provider: payload.provider
  };

  const deduped = installs.filter((item) => item.id !== nextInstall.id && item.path !== nextInstall.path);
  store.set("installedModels", [nextInstall, ...deduped]);
  await exportStateArtifacts();
  return getAppState();
}

export async function updateProvider(payload: ProviderConfig) {
  const providers = store.get("providers") ?? defaultProviders;
  const next = providers.some((item) => item.id === payload.id)
    ? providers.map((item) => (item.id === payload.id ? payload : item))
    : [...providers, payload];
  store.set("providers", next);
  await writeJsonArtifact("providers.json", next);
  await exportStateArtifacts();
  return getAppState();
}

export function previewGeneration(request: GenerationRequest): GenerationPreview {
  const { settings, provider, installed } = resolveGenerationContext(request);
  const modelPath = installed?.path ?? "";
  return provider.kind === "local-command"
    ? buildLocalPreview(provider, request, modelPath, settings.outputRoot)
    : buildApiPreview(provider, request);
}

export async function runGeneration(request: GenerationRequest) {
  const { settings, provider, installed } = resolveGenerationContext(request);
  await ensureDirectories(settings);
  const preview = previewGeneration(request);
  await writeJsonArtifact("generation-last-preview.json", preview);

  const createdAt = new Date().toISOString();
  const recordBase = {
    id: `${provider.id}:${Date.now()}`,
    providerId: provider.id,
    installedModelId: request.installedModelId,
    prompt: request.prompt,
    createdAt
  };

  if (provider.kind === "local-command") {
    if (!provider.executable) {
      await appendGenerationRecord({
        ...recordBase,
        status: "failed",
        note: "No local executable configured for the selected provider."
      });
      return getAppState();
    }

    const outputPath = path.join(settings.outputRoot, `${recordBase.id}.log`);
    await new Promise<void>((resolve, reject) => {
      const child = spawn(preview.command ?? "", {
        shell: true,
        cwd: provider.workingDirectory || settings.runtimeRoot
      });

      let output = "";
      child.stdout.on("data", (chunk) => {
        output += chunk.toString();
      });
      child.stderr.on("data", (chunk) => {
        output += chunk.toString();
      });
      child.on("error", reject);
      child.on("close", async (code) => {
        await fs.writeFile(outputPath, output, "utf8");
        await appendGenerationRecord({
          ...recordBase,
          status: code === 0 ? "completed" : "failed",
          outputPath,
          note: code === 0 ? "Local command completed." : `Local command exited with ${code}.`
        });
        resolve();
      });
    });

    return getAppState();
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json"
  };
  if (provider.apiKey) {
    headers[provider.apiKeyHeader] = provider.apiKeyHeader === "api-key" ? provider.apiKey : `Bearer ${provider.apiKey}`;
  }

  const response = await fetch(preview.url ?? "", {
    method: "POST",
    headers,
    body: JSON.stringify(preview.payload ?? {})
  });
  const body = await response.text();
  const outputPath = path.join(settings.outputRoot, `${recordBase.id}.json`);
  await fs.writeFile(outputPath, body, "utf8");
  await appendGenerationRecord({
    ...recordBase,
    status: response.ok ? "completed" : "failed",
    outputPath,
    note: response.ok ? "API generation request completed." : `${response.status} ${response.statusText}`
  });

  return getAppState();
}

export function getAppState(): PersistedAppState {
  return {
    system: store.get("system"),
    settings: store.get("settings") ?? defaultSettings,
    recommendations: store.get("recommendations") ?? [],
    catalog: store.get("catalog") ?? [],
    installedModels: store.get("installedModels") ?? [],
    providers: store.get("providers") ?? defaultProviders,
    downloads: store.get("downloads") ?? [],
    generations: store.get("generations") ?? []
  };
}
