# Callahorn Creator

Desktop creator app focused on local-first generation workflows. This first pass mirrors the creator side of an LTX-style desktop experience without adding a video editor.

## Included in this pass

- Electron + React desktop shell.
- Startup hardware scan for CPU, GPU, VRAM, RAM, and disks.
- JSON artifacts written to the configured cache root for system profile, catalog results, recommendations, providers, downloads, generation previews, generation history, and exported app state.
- Curated and remote scanning paths for Hugging Face and git-backed sources.
- Resource-aware recommendations from detected system capacity.
- Download workflow for inferred Hugging Face model components and git repository archives.
- User-defined model, download, cache, runtime, and output locations.
- Existing model install linking.
- Provider configuration for local command runtimes, OpenAI-compatible APIs, and Azure / Foundry endpoints.
- Generation preview and dispatch surface.

## Run

```powershell
npm.cmd run dev
```

## Verify

```powershell
node_modules\.bin\tsc.cmd --noEmit
node_modules\.bin\tsc.cmd -p tsconfig.electron.json --noEmit false
```

`npm.cmd run build` currently depends on a Vite/esbuild subprocess that is blocked in this sandbox with `spawn EPERM`, but the TypeScript checks for both the renderer and Electron process pass.
