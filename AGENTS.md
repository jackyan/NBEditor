# AGENTS.md

## Project Summary

WeMD is a Markdown editor for WeChat Official Account formatting with a web app (React + Vite), an Electron desktop wrapper, a NestJS upload server, and a shared core package for Markdown parsing, theme processing, and WeChat dark mode conversion. The repo is a pnpm + Turborepo monorepo.

## Repo Layout

- `apps/web`: Main editor UI (React 18 + Vite).
- `apps/electron`: Electron desktop shell that loads the web app.
- `apps/server`: NestJS image upload service.
- `packages/core`: Shared Markdown parser, theme processor, dark mode algorithm.
- `templates`: CSS theme templates (legacy).
- `scripts/run-desktop-dev.mjs`: Starts web dev server, then Electron after port 5173 is ready.

## Tooling

- Node.js >= 18, pnpm >= 9.
- Turborepo orchestrates `dev`, `build`, and `lint`.

## Common Commands

```bash
# Install dependencies
pnpm install

# Web dev server (Vite)
pnpm dev:web

# Desktop app in dev (starts web + electron)
pnpm dev:desktop

# Build everything
pnpm build

# Lint
pnpm lint

# Web tests
pnpm --filter @wemd/web test
```

## Architecture Notes

- Markdown rendering lives in `packages/core` (markdown-it + plugins). The web app imports `@wemd/core`.
- Theme processing and WeChat dark mode conversion are in `packages/core/src/ThemeProcessor.ts` and `packages/core/src/wechatDarkMode.ts`.
- Web preview uses non-inlined CSS; WeChat copy flow inlines styles (see `apps/web/src/.../wechatCopyService.ts`).
- Electron dev requires the web dev server (`http://localhost:5173`) running first.

## Change Guidance

- When changing `packages/core`, rebuild it if the consumer isn't auto-reloading: `pnpm --filter @wemd/core build`.
- Keep web-specific changes under `apps/web` and Electron main/packaging under `apps/electron`.
- For server API changes, check `apps/server/src` and update tests if applicable (`pnpm --filter @wemd/server test`).
- Prefer compatibility/adapter layers over editing core modules directly. Only change core logic when an adapter cannot meet requirements.

## High-Conflict Files (Keep Adapter-First)

- `apps/electron/src/main.ts`
- `apps/electron/src/preload.ts`
- `apps/web/src/components/Sidebar/FileSidebar.tsx`
- `apps/web/src/components/Sidebar/FileSidebar.css`
- `apps/web/src/hooks/useFileSystem.ts`
- `apps/web/src/components/Preview/MarkdownPreview.tsx`
- `apps/web/src/components/Preview/MarkdownPreview.css`
- `apps/web/src/components/History/FileSystemHistory.tsx`
- `apps/web/src/store/fileTypes.ts`
- `apps/web/src/types/electron.d.ts`
- `apps/web/src/index.css`

## Merge Order Best Practice (Reusable)

**Goal:** maximize upstream sync with minimal conflict by keeping high-conflict files thin.

**Order (low → high risk):**

1. Docs & GitHub config
2. Scripts, tooling, lockfiles
3. Server & standalone packages
4. Electron entry/IPC
5. Web entry & global state
6. Editor/Preview/FileSystem core UX
7. Publish/Upload flows & global styles

**Adapter-first rule:** new functionality should live in adapters/services first; high-conflict files only do wiring.

**When adding conflict notes:** record goal, adapter location, merge risk, and follow-up.

## Change Decision Principles

1. New features should land in adapters/new modules first, then low-conflict modules, and lastly in high-conflict core modules.
2. Core modules allow only necessary, minimal edits; if an adapter can work, do not change core.
3. Compatibility priority: safety/consistency > missing functionality > performance > UI/visual changes.
4. If multiple approaches exist, choose the one with fewer changes that is easier to merge and rollback.
5. New dependencies require a clear benefit and alternative evaluation; prefer reusing existing capabilities.
6. Changes touching high-conflict files must state whether an adapter could replace them and note merge risk.
7. For significant changes, record: goal, edits, conflict risk, and compatibility follow-up.
8. Sync upstream updates promptly; do not accumulate multiple versions before merging.
