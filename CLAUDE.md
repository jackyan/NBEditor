# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

WeMD is a Markdown editor designed for WeChat Official Account (微信公众号) formatting. It features real-time preview, theme customization, WeChat dark mode preview, and direct copy-to-clipboard functionality that works with WeChat's editor.

**Key Architecture:** This is a monorepo using Turborepo with pnpm workspaces.

## Commands

### Development

```bash
# Install dependencies (use pnpm, required for workspace linking)
pnpm install

# Start web dev server (Vite on port 5173)
pnpm dev:web

# Start desktop app (requires web server running first)
pnpm dev:desktop

# Start both web and desktop in parallel
pnpm dev
```

### Build & Test

```bash
# Build all packages
pnpm build

# Build specific package
pnpm --filter @wemd/web build
pnpm --filter @wemd/core build
pnpm --filter wemd-electron build

# Run tests
pnpm --filter @wemd/web test

# Run tests with UI
pnpm --filter @wemd/web test:ui

# Lint
pnpm lint
```

### Desktop App Packaging

```bash
# Build desktop app for specific platform
pnpm --filter wemd-electron run build:mac   # macOS
pnpm --filter wemd-electron run build:win   # Windows
pnpm --filter wemd-electron run build:linux # Linux
```

## Architecture

### Monorepo Structure

```
WeMD/
├── apps/
│   ├── web/          # React + Vite frontend (main editor UI)
│   ├── electron/     # Electron desktop app (loads web in native window)
│   └── server/       # NestJS image upload service (optional)
├── packages/
│   └── core/         # Shared logic: Markdown parsing, theme processing, dark mode
├── templates/        # CSS theme templates (legacy, mostly migrated to core)
└── turbo.json        # Turborepo configuration
```

### Core Data Flow

**Markdown → HTML Pipeline:**

1. User writes Markdown in `MarkdownEditor` (CodeMirror 6)
2. `MarkdownParser` (`packages/core/src/MarkdownParser.ts`) uses markdown-it with custom plugins
3. `ThemeProcessor` (`packages/core/src/ThemeProcessor.ts`) applies CSS styles
4. `MarkdownPreview` renders HTML with KaTeX for math formulas
5. On "Copy to WeChat": `wechatCopyService` inlines styles with juice, converts math to MathJax, and copies to clipboard

### Key Custom Plugins (packages/core/src/plugins/)

These extend markdown-it for WeChat-specific features:

- `markdown-it-math.ts` - Math formula detection ($$...$$ and $...$)
- `markdown-it-linkfoot.ts` - Converts link titles to footnotes (WeChat style)
- `markdown-it-imageflow.ts` - Horizontal scrolling image galleries
- `markdown-it-github-alert.ts` - GitHub-style alert blocks ([!TIP], [!NOTE], etc.)
- `markdown-it-multiquote.ts` - Nested blockquote support

### State Management (Zustand Stores)

Located in `apps/web/src/store/`:

- **editorStore.ts** - Current markdown content, file path, auto-save state
- **themeStore.ts** - Theme selection, custom themes, dark mode CSS conversion
- **historyStore.ts** - Article history (IndexedDB-based for web, file-based for Electron)
- **fileStore.ts** - File operations (Electron File System Access API)

### Storage Abstraction

The app supports two storage modes via `StorageAdapter` pattern:

- **IndexedDB** - Browser storage (default for web)
- **File System Access API** - Native file system (Electron/desktop only)

See `apps/web/src/storage/StorageAdapter.ts` and related adapters.

### WeChat Dark Mode Algorithm

The dark mode preview in `packages/core/src/wechatDarkMode.ts` implements WeChat's official color transformation algorithm (based on [wechatjs/mp-darkmode](https://github.com/wechatjs/mp-darkmode)). It converts light-theme CSS to dark-mode compatible CSS using HSL color space manipulation.

**Usage:** The `themeStore.getThemeCSS(themeId, darkMode?: boolean)` method automatically applies dark mode conversion when `darkMode=true`.

### Theme System

- **Built-in themes:** Defined in `packages/core/src/themes/` and `apps/web/src/store/themes/builtInThemes.ts`
- **Theme Designer:** Visual theme editor in `apps/web/src/components/Theme/ThemeDesigner/`
- **Custom themes:** Stored in localStorage, can be exported/imported as JSON

Themes are CSS strings that get processed by `ThemeProcessor.processHtml()` and inlined with juice for WeChat compatibility.

### Platform Detection

Use `apps/web/src/lib/platformAdapter.ts`:

```typescript
import { platform } from "./lib/platformAdapter";

if (platform.isElectron) {
  // Electron-specific code (File System Access API, native menus)
}
```

## Important Patterns

### When Adding New Markdown Plugins

1. Create plugin in `packages/core/src/plugins/markdown-it-{name}.ts`
2. Register in `packages/core/src/MarkdownParser.ts` using `.use()`
3. Add TypeScript types in `packages/core/src/types/markdown-it-plugins.d.ts` if needed
4. Rebuild `@wemd/core` package

### When Modifying Theme Processing

- For preview rendering: Edit `MarkdownPreview.tsx` (uses `processHtml` with `inlineStyles=false`)
- For WeChat copy: Edit `wechatCopyService.ts` (uses `processHtml` with `inlineStyles=true`)
- Core CSS processing: Edit `packages/core/src/ThemeProcessor.ts`

### When Adding Custom Themes

- Built-in themes go in `packages/core/src/themes/{name}.ts` and export CSS string
- Custom themes are user-created and stored in localStorage
- Theme Designer variables must match sections in `apps/web/src/components/Theme/ThemeDesigner/sections/`

## File Paths in Monorepo

When working across packages:

- Import from `@wemd/core` in web app: `import { createMarkdownParser } from '@wemd/core'`
- Core package must be built after changes: `pnpm --filter @wemd/core build`
- Web app auto-reloads on core package changes in dev mode

## Electron-Specific Considerations

- Electron app loads web via `ELECTRON_START_URL` env var (dev) or built files (production)
- File System Access API requires user gesture for directory picker
- Welcome screen forces workspace selection on first launch
- Update checking built into main process (see `apps/electron/main.js`)
