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
