import { useEffect, useMemo, useState } from "react";
import type {
  AppSettings,
  CatalogSearch,
  ExistingModelImport,
  GenerationRequest,
  PersistedAppState,
  RecommendedModel
} from "../electron/types";

const emptyImport: ExistingModelImport = {
  name: "",
  path: "",
  provider: "local"
};

const defaultGeneration: GenerationRequest = {
  prompt: "A cinematic launch shot of a silver drone folding itself together in a sunlit workshop.",
  negativePrompt: "",
  providerId: "local-command",
  installedModelId: "",
  width: 1280,
  height: 720,
  frames: 81,
  steps: 28,
  seed: ""
};

function fitTone(fit: RecommendedModel["fit"]) {
  if (fit === "excellent") return "fit-excellent";
  if (fit === "good") return "fit-good";
  if (fit === "review") return "fit-review";
  return "fit-stretch";
}

export function App() {
  const [state, setState] = useState<PersistedAppState | null>(null);
  const [importDraft, setImportDraft] = useState<ExistingModelImport>(emptyImport);
  const [catalogSearch, setCatalogSearch] = useState<CatalogSearch>({ query: "", source: "curated" });
  const [status, setStatus] = useState("Ready.");
  const [busyModelId, setBusyModelId] = useState<string | null>(null);
  const [generation, setGeneration] = useState<GenerationRequest>(defaultGeneration);
  const [preview, setPreview] = useState<string>("");

  useEffect(() => {
    window.callahorn.getState().then((next) => {
      setState(next);
      setGeneration((current) => ({
        ...current,
        installedModelId: next.installedModels[0]?.id ?? current.installedModelId
      }));
    });
  }, []);

  const strongestGpu = useMemo(() => {
    if (!state?.system?.gpus.length) return null;
    return [...state.system.gpus].sort((left, right) => right.vramMb - left.vramMb)[0];
  }, [state]);

  if (!state) {
    return <main className="shell loading">Loading workspace state...</main>;
  }

  const installTargetCount = state.catalog.length ? state.catalog.length : state.recommendations.length;
  const modelChoices = state.installedModels;

  const handleChooseDirectory = async (key: keyof AppSettings) => {
    const selected = await window.callahorn.chooseDirectory();
    if (!selected) return;
    const next = await window.callahorn.updateSettings({ [key]: selected });
    setState(next);
    setStatus(`Updated ${key}.`);
  };

  const handleRefresh = async () => {
    setStatus("Refreshing machine scan...");
    const next = await window.callahorn.refreshSystem();
    setState(next);
    setStatus("Machine scan refreshed.");
  };

  const handleImport = async () => {
    if (!importDraft.name || !importDraft.path) return;
    const next = await window.callahorn.importExistingModel(importDraft);
    setState(next);
    setGeneration((current) => ({
      ...current,
      installedModelId: next.installedModels[0]?.id ?? current.installedModelId
    }));
    setImportDraft(emptyImport);
    setStatus("Existing model install linked.");
  };

  const handleCatalogSearch = async () => {
    setStatus(`Scanning ${catalogSearch.source} sources...`);
    const next = await window.callahorn.searchCatalog(catalogSearch);
    setState(next);
    setStatus(`Catalog updated from ${catalogSearch.source}.`);
  };

  const handleInstall = async (model: RecommendedModel) => {
    setBusyModelId(model.id);
    setStatus(`Downloading ${model.name}...`);
    try {
      const next = await window.callahorn.downloadModel(model.id);
      setState(next);
      setGeneration((current) => ({
        ...current,
        installedModelId: next.installedModels[0]?.id ?? current.installedModelId
      }));
      setStatus(`${model.name} added to the local library.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Install failed.");
    } finally {
      setBusyModelId(null);
    }
  };

  const handlePreview = async () => {
    try {
      const next = await window.callahorn.previewGeneration(generation);
      setPreview(JSON.stringify(next, null, 2));
      setStatus("Generation preview prepared.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Preview failed.");
    }
  };

  const handleRun = async () => {
    try {
      setStatus("Running generation...");
      const next = await window.callahorn.runGeneration(generation);
      setState(next);
      setStatus("Generation request recorded.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Generation failed.");
    }
  };

  return (
    <main className="shell">
      <section className="hero">
        <div>
          <p className="eyebrow">Callahorn Creator</p>
          <h1>Generation-first desktop workflows for local models.</h1>
          <p className="lede">
            Resource-aware recommendations, install/import flows, and a simple runner surface for local or API-backed generation.
          </p>
        </div>
        <div className="hero-actions">
          <div className="status-pill">{status}</div>
          <button className="primary" onClick={handleRefresh}>
            Refresh machine scan
          </button>
        </div>
      </section>

      <section className="grid top-grid">
        <article className="panel">
          <div className="panel-heading">
            <h2>System profile</h2>
            <span>{state.system?.capturedAt ? new Date(state.system.capturedAt).toLocaleString() : "Not scanned"}</span>
          </div>
          {state.system ? (
            <div className="stats">
              <div>
                <strong>CPU</strong>
                <span>{state.system.cpu.brand}</span>
                <small>
                  {state.system.cpu.physicalCores} physical / {state.system.cpu.cores} logical
                </small>
              </div>
              <div>
                <strong>RAM</strong>
                <span>
                  {state.system.memory.totalGb} GB total / {state.system.memory.freeGb} GB free
                </span>
              </div>
              <div>
                <strong>GPU</strong>
                {strongestGpu ? (
                  <>
                    <span>{strongestGpu.model}</span>
                    <small>{Math.round(strongestGpu.vramMb / 1024)} GB VRAM</small>
                  </>
                ) : (
                  <span>No discrete GPU detected</span>
                )}
              </div>
              <div>
                <strong>Disks</strong>
                {state.system.disks.map((disk) => (
                  <span key={disk.mount}>
                    {disk.mount}: {disk.freeGb} GB free of {disk.totalGb} GB
                  </span>
                ))}
              </div>
            </div>
          ) : null}
          <p className="helper">
            Startup scans are persisted to local JSON artifacts so recommendations and install decisions can be refreshed without re-probing every view.
          </p>
        </article>

        <article className="panel">
          <div className="panel-heading">
            <h2>Storage + providers</h2>
            <span>{state.settings.providerMode}</span>
          </div>
          <div className="settings-list">
            <label>
              <span>Model library</span>
              <div className="path-row">
                <input value={state.settings.modelRoot} readOnly />
                <button onClick={() => handleChooseDirectory("modelRoot")}>Choose</button>
              </div>
            </label>
            <label>
              <span>Download cache</span>
              <div className="path-row">
                <input value={state.settings.downloadRoot} readOnly />
                <button onClick={() => handleChooseDirectory("downloadRoot")}>Choose</button>
              </div>
            </label>
            <label>
              <span>System cache</span>
              <div className="path-row">
                <input value={state.settings.cacheRoot} readOnly />
                <button onClick={() => handleChooseDirectory("cacheRoot")}>Choose</button>
              </div>
            </label>
            <label>
              <span>Outputs</span>
              <div className="path-row">
                <input value={state.settings.outputRoot} readOnly />
                <button onClick={() => handleChooseDirectory("outputRoot")}>Choose</button>
              </div>
            </label>
            <label>
              <span>Runtime tools</span>
              <div className="path-row">
                <input value={state.settings.runtimeRoot} readOnly />
                <button onClick={() => handleChooseDirectory("runtimeRoot")}>Choose</button>
              </div>
            </label>
            <label>
              <span>Backend mode</span>
              <select
                value={state.settings.providerMode}
                onChange={async (event) => {
                  const next = await window.callahorn.updateSettings({
                    providerMode: event.target.value as AppSettings["providerMode"]
                  });
                  setState(next);
                  setStatus(`Provider mode set to ${event.target.value}.`);
                }}
              >
                <option value="local-first">Local first</option>
                <option value="hybrid">Hybrid</option>
                <option value="api-first">API first</option>
              </select>
            </label>
          </div>
        </article>
      </section>

      <section className="grid lower">
        <article className="panel recommendations">
          <div className="panel-heading">
            <h2>Discovery + recommendations</h2>
            <span>{installTargetCount} candidates</span>
          </div>
          <div className="settings-list">
            <label>
              <span>Search popular sources</span>
              <div className="path-row">
                <input
                  value={catalogSearch.query}
                  onChange={(event) => setCatalogSearch({ ...catalogSearch, query: event.target.value })}
                  placeholder="video generation, flux, comfyui"
                />
                <button onClick={handleCatalogSearch}>Scan</button>
              </div>
            </label>
            <label>
              <span>Source</span>
              <select
                value={catalogSearch.source}
                onChange={(event) =>
                  setCatalogSearch({
                    ...catalogSearch,
                    source: event.target.value as CatalogSearch["source"]
                  })
                }
              >
                <option value="curated">Curated defaults</option>
                <option value="huggingface">Hugging Face</option>
                <option value="git">Git repositories</option>
              </select>
            </label>
          </div>
          <div className="recommendation-list">
            {(state.catalog.length ? state.catalog : state.recommendations).map((model) => (
              <div className="recommendation" key={model.id}>
                <div className="recommendation-top">
                  <div>
                    <strong>{model.name}</strong>
                    <p>{model.summary}</p>
                  </div>
                  <span className={`fit ${fitTone(model.fit)}`}>{model.fit}</span>
                </div>
                <div className="meta">
                  <span>{model.task}</span>
                  <span>{model.provider}</span>
                  <span>{model.requirements.minRamGb} GB RAM</span>
                  <span>{model.requirements.minVramGb ?? 0} GB VRAM</span>
                  <span>{model.requirements.diskGb} GB disk</span>
                </div>
                <p className="helper compact">{model.recommendationReason}</p>
                <div className="action-row">
                  <button className="primary" disabled={busyModelId === model.id} onClick={() => handleInstall(model)}>
                    {busyModelId === model.id ? "Working..." : "Auto-download"}
                  </button>
                  <a className="secondary link-button" href={model.sourceUrl} target="_blank" rel="noreferrer">
                    Open source
                  </a>
                </div>
              </div>
            ))}
          </div>
        </article>

        <article className="panel">
          <div className="panel-heading">
            <h2>Import existing installs</h2>
            <span>{state.installedModels.length} linked</span>
          </div>
          <div className="settings-list">
            <label>
              <span>Name</span>
              <input
                value={importDraft.name}
                onChange={(event) => setImportDraft({ ...importDraft, name: event.target.value })}
                placeholder="ComfyUI FLUX"
              />
            </label>
            <label>
              <span>Provider</span>
              <input
                value={importDraft.provider}
                onChange={(event) => setImportDraft({ ...importDraft, provider: event.target.value })}
                placeholder="huggingface, git, local"
              />
            </label>
            <label>
              <span>Install path</span>
              <div className="path-row">
                <input
                  value={importDraft.path}
                  onChange={(event) => setImportDraft({ ...importDraft, path: event.target.value })}
                  placeholder="D:\\Models\\ComfyUI"
                />
                <button
                  onClick={async () => {
                    const selected = await window.callahorn.chooseDirectory();
                    if (selected) setImportDraft({ ...importDraft, path: selected });
                  }}
                >
                  Choose
                </button>
              </div>
            </label>
            <button className="primary" onClick={handleImport}>
              Link installed model
            </button>
          </div>
          <div className="installed-list">
            {state.installedModels.map((model) => (
              <div key={model.id} className="installed-item">
                <strong>{model.name}</strong>
                <span>{model.provider}</span>
                <small>{model.path}</small>
                {model.task ? <small>{model.task}</small> : null}
              </div>
            ))}
          </div>
        </article>
      </section>

      <section className="grid lower workspace-grid">
        <article className="panel workspace-panel">
          <div className="panel-heading">
            <h2>Creator workspace</h2>
            <span>Simple runner, no editor</span>
          </div>
          <div className="workspace-box">
            <label>
              <span>Prompt</span>
              <textarea
                rows={5}
                value={generation.prompt}
                onChange={(event) => setGeneration({ ...generation, prompt: event.target.value })}
              />
            </label>
            <label>
              <span>Negative prompt</span>
              <textarea
                rows={2}
                value={generation.negativePrompt}
                onChange={(event) => setGeneration({ ...generation, negativePrompt: event.target.value })}
              />
            </label>
            <div className="triple-grid">
              <label>
                <span>Provider</span>
                <select
                  value={generation.providerId}
                  onChange={(event) => setGeneration({ ...generation, providerId: event.target.value })}
                >
                  {state.providers.map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      {provider.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Installed model</span>
                <select
                  value={generation.installedModelId}
                  onChange={(event) => setGeneration({ ...generation, installedModelId: event.target.value })}
                >
                  <option value="">None selected</option>
                  {modelChoices.map((model) => (
                    <option key={model.id} value={model.id}>
                      {model.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Seed</span>
                <input value={generation.seed} onChange={(event) => setGeneration({ ...generation, seed: event.target.value })} placeholder="Optional" />
              </label>
            </div>
            <div className="quad-grid">
              <label>
                <span>Width</span>
                <input
                  type="number"
                  value={generation.width}
                  onChange={(event) => setGeneration({ ...generation, width: Number(event.target.value) })}
                />
              </label>
              <label>
                <span>Height</span>
                <input
                  type="number"
                  value={generation.height}
                  onChange={(event) => setGeneration({ ...generation, height: Number(event.target.value) })}
                />
              </label>
              <label>
                <span>Frames</span>
                <input
                  type="number"
                  value={generation.frames}
                  onChange={(event) => setGeneration({ ...generation, frames: Number(event.target.value) })}
                />
              </label>
              <label>
                <span>Steps</span>
                <input
                  type="number"
                  value={generation.steps}
                  onChange={(event) => setGeneration({ ...generation, steps: Number(event.target.value) })}
                />
              </label>
            </div>
            <div className="action-row">
              <button className="secondary" onClick={handlePreview}>
                Preview command / payload
              </button>
              <button className="primary" onClick={handleRun}>
                Run generation
              </button>
            </div>
            <div className="queue-note">
              <strong>Preview</strong>
              <pre className="preview-box">{preview || "Prepare a preview to inspect the local command or API payload before execution."}</pre>
            </div>
          </div>
        </article>
      </section>
    </main>
  );
}
