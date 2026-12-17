# StarLab AI

[English](./README.md) | [简体中文](./README.zh-CN.md)

A lightweight, local-first **Agentic AI Workspace** built with **TanStack AI**, React, TypeScript, Vite, and optional Tauri 2 desktop packaging.

Zero database, zero separate backend process — clone, add your API key (or relay URL), and run a full-stack coding & workspace agent directly on your local projects.

## Highlights

- **Lightweight Single-Process Stack**: Powered by Vite + Node middleware (`~4k LOC`), no database or external server required.
- **Full-Stack TanStack AI Engine**:
  - Streaming responses with collapsible reasoning & tool execution timelines (`useChat` + `fetchServerSentEvents`).
  - Isomorphic `toolDefinition` with Zod schemas across `.server()` and `.client()`.
  - Built-in loop circuit breaker (`maxIterations(15)`).
- **Human-in-the-Loop Safety**:
  - File mutations (`edit_file`, `write_file`) and shell commands (`run_command`) pause for approval (`Ask Approval`), with an optional **Full Access** mode toggle.
  - Workspace path sandboxing, dangerous command blocking, request size limits, and `execFile`-based search.
- **Multi-Provider & Relay Ready**:
  - Supports OpenAI, OpenAI-compatible relays (`/v1/models` auto-fetch & favorite model pinning), Anthropic Claude, Google Gemini, and local Ollama.
- **Workspace Skills & MCP**:
  - Auto-discovers `.agents/skills/*/SKILL.md` and `.claude/skills/*/SKILL.md` with `/` slash-command triggering.
  - Connects to stdio MCP servers via `.mcp.json` (`@modelcontextprotocol/sdk`) and exposes them dynamically as TanStack AI tools.
- **Autopilot UX**:
  - Multi-thread persistence (`localStoragePersistence`), thread pinning, inline rename, and auto-titling.
  - In-place conversation rollback & regeneration from any assistant turn.
  - Native workspace folder switching, integrated Monaco Editor & Diff viewer, and `ZH / EN` bilingual UI.

## Quick Start

```bash
pnpm install
cp .env.example .env.development.local
pnpm dev
```

Open `http://localhost:7060` in your browser. You can also configure your API key and Base URL directly in the UI settings popover and fetch available models with one click.

## Skills & MCP

- **Skills**: Place a `SKILL.md` file under `.agents/skills/<skill-name>/SKILL.md` in your workspace, then enable it from the **Skills** menu or type `/` in the composer.
- **MCP**: Click **MCP Tools** in the sidebar to edit `.mcp.json` (standard `mcpServers` format) and reconnect live.

## Desktop Window (Optional Tauri 2)

```bash
# Opens the local workspace inside a native desktop window (requires local dev server)
pnpm tauri:dev
```

## License

MIT
