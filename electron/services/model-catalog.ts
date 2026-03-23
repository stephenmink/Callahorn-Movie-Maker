import type { CatalogItem, FitRating, RecommendedModel, SystemSnapshot } from "../types.js";

const curatedCatalog: Omit<CatalogItem, "fit" | "recommendationReason">[] = [
  {
    id: "ltx-video-distilled",
    name: "LTX-Video distilled workflow",
    provider: "huggingface",
    source: "curated",
    task: "Video generation",
    summary: "Generation-first local video workflow inspired by the LTX desktop experience.",
    sourceUrl: "https://huggingface.co/Lightricks/LTX-Video",
    tags: ["video", "local", "workflow"],
    requirements: {
      minRamGb: 32,
      minVramGb: 10,
      diskGb: 60
    },
    repoId: "Lightricks/LTX-Video"
  },
  {
    id: "wan-video-14b",
    name: "Wan 2.1 14B",
    provider: "huggingface",
    source: "curated",
    task: "Video generation",
    summary: "Strong open-source text-to-video option for higher-end local workstations.",
    sourceUrl: "https://huggingface.co/Wan-AI",
    tags: ["video", "local", "high-vram"],
    requirements: {
      minRamGb: 64,
      minVramGb: 16,
      diskGb: 120
    },
    repoId: "Wan-AI/Wan2.1-T2V-14B"
  },
  {
    id: "cogvideox-2b",
    name: "CogVideoX 2B",
    provider: "huggingface",
    source: "curated",
    task: "Video generation",
    summary: "More approachable local video model when you have mid-tier GPU headroom.",
    sourceUrl: "https://huggingface.co/THUDM/CogVideoX-2b",
    tags: ["video", "local", "balanced"],
    requirements: {
      minRamGb: 24,
      minVramGb: 12,
      diskGb: 40
    },
    repoId: "THUDM/CogVideoX-2b"
  },
  {
    id: "flux-dev",
    name: "FLUX.1-dev via ComfyUI",
    provider: "huggingface",
    source: "curated",
    task: "Image generation",
    summary: "High-quality local image generation with a strong open ecosystem and easy workflow chaining.",
    sourceUrl: "https://huggingface.co/black-forest-labs/FLUX.1-dev",
    tags: ["image", "local", "comfyui"],
    requirements: {
      minRamGb: 32,
      minVramGb: 12,
      diskGb: 40
    },
    repoId: "black-forest-labs/FLUX.1-dev"
  },
  {
    id: "sdxl-turbo",
    name: "SDXL Turbo",
    provider: "huggingface",
    source: "curated",
    task: "Image generation",
    summary: "Fast local fallback when the machine profile is below video-class recommendations.",
    sourceUrl: "https://huggingface.co/stabilityai/sdxl-turbo",
    tags: ["image", "local", "fast"],
    requirements: {
      minRamGb: 16,
      minVramGb: 8,
      diskGb: 20
    },
    repoId: "stabilityai/sdxl-turbo"
  },
  {
    id: "comfyui-runtime",
    name: "ComfyUI runtime",
    provider: "git",
    source: "curated",
    task: "Local runtime",
    summary: "Popular node-based runtime for orchestrating local image and video pipelines.",
    sourceUrl: "https://github.com/comfyanonymous/ComfyUI",
    tags: ["runtime", "git", "local"],
    requirements: {
      minRamGb: 8,
      diskGb: 8
    },
    defaultBranch: "master"
  }
];

const knownRequirements = new Map(
  curatedCatalog
    .map((item) => [item.repoId ?? item.name.toLowerCase(), item.requirements] as const)
);

const requiredFileNames = new Set([
  "config.json",
  "generation_config.json",
  "model_index.json",
  "tokenizer.json",
  "tokenizer.model",
  "tokenizer_config.json",
  "special_tokens_map.json",
  "vocab.json",
  "merges.txt",
  "preprocessor_config.json"
]);
const requiredFileSuffixes = [".safetensors", ".bin", ".pt", ".pth", ".gguf", ".json", ".yaml", ".yml", ".ckpt"];

function fitModel(model: Omit<CatalogItem, "fit" | "recommendationReason">, system: SystemSnapshot): { fit: FitRating; reason: string } {
  const ram = system.memory.totalGb;
  const bestGpuVramGb = Math.max(0, ...system.gpus.map((gpu) => gpu.vramMb / 1024));
  const bestDiskFree = Math.max(0, ...system.disks.map((disk) => disk.freeGb));

  const ramGap = ram - model.requirements.minRamGb;
  const vramGap = bestGpuVramGb - (model.requirements.minVramGb ?? 0);
  const diskGap = bestDiskFree - model.requirements.diskGb;

  if (ramGap >= 8 && vramGap >= 4 && diskGap >= 30) {
    return { fit: "excellent", reason: "Hardware exceeds the recommended floor with healthy GPU, RAM, and disk headroom." };
  }

  if (ramGap >= 0 && vramGap >= 0 && diskGap >= 0) {
    return { fit: "good", reason: "Hardware meets the minimum profile for this workflow." };
  }

  if (model.source !== "curated") {
    return { fit: "review", reason: "Remote scan found the source, but hardware requirements need manual verification." };
  }

  return { fit: "stretch", reason: "Current hardware falls below at least one minimum requirement." };
}

function rankFit(fit: FitRating) {
  return { excellent: 0, good: 1, review: 2, stretch: 3 }[fit];
}

function withRecommendation(entry: Omit<CatalogItem, "fit" | "recommendationReason">, system: SystemSnapshot): RecommendedModel {
  const { fit, reason } = fitModel(entry, system);
  return {
    ...entry,
    fit,
    recommendationReason: reason
  };
}

function filterCurated(query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return curatedCatalog;
  return curatedCatalog.filter((item) => {
    const haystack = `${item.name} ${item.summary} ${item.tags.join(" ")}`.toLowerCase();
    return haystack.includes(needle);
  });
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: {
      "User-Agent": "CallahornCreator/0.1"
    }
  });

  if (!response.ok) {
    throw new Error(`Request failed: ${response.status} ${response.statusText}`);
  }

  return (await response.json()) as T;
}

function inferRequirements(repoIdOrName: string) {
  const direct = knownRequirements.get(repoIdOrName);
  if (direct) return direct;

  const lowered = repoIdOrName.toLowerCase();
  if (lowered.includes("video")) {
    return { minRamGb: 32, minVramGb: 12, diskGb: 50 };
  }
  if (lowered.includes("flux") || lowered.includes("sdxl") || lowered.includes("image")) {
    return { minRamGb: 16, minVramGb: 8, diskGb: 20 };
  }
  return { minRamGb: 12, minVramGb: 0, diskGb: 10 };
}

export function recommendModels(system: SystemSnapshot): RecommendedModel[] {
  return curatedCatalog
    .map((entry) => withRecommendation(entry, system))
    .sort((a, b) => rankFit(a.fit) - rankFit(b.fit));
}

export async function searchCatalog(
  system: SystemSnapshot,
  query: string,
  source: "curated" | "huggingface" | "git"
): Promise<RecommendedModel[]> {
  if (source === "curated") {
    return filterCurated(query)
      .map((entry) => withRecommendation(entry, system))
      .sort((a, b) => rankFit(a.fit) - rankFit(b.fit));
  }

  try {
    if (source === "huggingface") {
      const params = new URLSearchParams({
        search: query || "video generation",
        limit: "12",
        sort: "downloads",
        direction: "-1"
      });
      const payload = await fetchJson<Array<{ id?: string; modelId?: string; pipeline_tag?: string }>>(
        `https://huggingface.co/api/models?${params.toString()}`
      );
      return payload.map((item) => {
        const repoId = item.modelId ?? item.id ?? "remote-model";
        const requirements = inferRequirements(repoId);
        return withRecommendation(
          {
            id: repoId.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
            name: repoId,
            provider: "huggingface",
            source: "huggingface",
            task: item.pipeline_tag ?? "Model discovery",
            summary: `Remote Hugging Face discovery result for ${repoId}.`,
            sourceUrl: `https://huggingface.co/${repoId}`,
            tags: [item.pipeline_tag ?? "remote", "huggingface"],
            requirements,
            repoId
          },
          system
        );
      });
    }

    const params = new URLSearchParams({
      q: query || "open source generation model",
      per_page: "10",
      sort: "stars",
      order: "desc"
    });
    const payload = await fetchJson<{ items: Array<{ full_name: string; html_url: string; description: string | null; default_branch?: string }> }>(
      `https://api.github.com/search/repositories?${params.toString()}`
    );
    return payload.items.map((item) =>
      withRecommendation(
        {
          id: item.full_name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
          name: item.full_name,
          provider: "git",
          source: "git",
          task: "Git-based discovery",
          summary: item.description ?? "Git-based discovery result.",
          sourceUrl: item.html_url,
          tags: ["git", "remote"],
          requirements: inferRequirements(item.full_name),
          defaultBranch: item.default_branch ?? "main"
        },
        system
      )
    );
  } catch {
    return filterCurated(query)
      .map((entry) => withRecommendation(entry, system))
      .sort((a, b) => rankFit(a.fit) - rankFit(b.fit));
  }
}

export type DownloadPlan = {
  targetFolderName: string;
  entries: Array<{ relativePath: string; url: string }>;
  note: string;
};

function encodeRepoPath(path: string) {
  return path
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export async function createDownloadPlan(item: CatalogItem): Promise<DownloadPlan> {
  if (item.provider === "git") {
    const branch = item.defaultBranch ?? "main";
    return {
      targetFolderName: item.id,
      entries: [
        {
          relativePath: `${item.id}-${branch}.zip`,
          url: `${item.sourceUrl}/archive/refs/heads/${branch}.zip`
        }
      ],
      note: "Git-based sources are downloaded as repository archives in this first pass."
    };
  }

  const repoId = item.repoId ?? item.name;
  const details = await fetchJson<{ siblings?: Array<{ rfilename: string }> }>(
    `https://huggingface.co/api/models/${encodeURIComponent(repoId)}`
  ).catch(() => ({ siblings: [] }));
  const siblings = details.siblings ?? [];
  const files = siblings
    .map((sibling) => sibling.rfilename)
    .filter((filename) => {
      const basename = filename.split("/").pop() ?? filename;
      return requiredFileNames.has(basename) || requiredFileSuffixes.some((suffix) => filename.endsWith(suffix));
    });

  const selected = files.length ? files : ["README.md"];
  return {
    targetFolderName: item.id,
    entries: selected.map((relativePath) => ({
      relativePath,
      url: `https://huggingface.co/${repoId}/resolve/main/${encodeRepoPath(relativePath)}?download=1`
    })),
    note: files.length
      ? "Downloaded required configs, weights, tokenizers, and manifests inferred from the repository file list."
      : "Only the model card was reachable from this environment; inspect the repository before running locally."
  };
}
