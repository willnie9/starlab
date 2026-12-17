<div align="center">

# StarLab AI

**A lightweight, local-first Agentic AI Workspace built with TanStack AI, React, TypeScript, and Vite.**

[English](./README.md) | [简体中文](./README.zh-CN.md)

[![TanStack AI](https://img.shields.io/badge/Powered%20by-TanStack%20AI-2563eb?style=flat-square)](https://tanstack.com/ai)
[![React](https://img.shields.io/badge/React-19-61dafb?style=flat-square&logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-5-646cff?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev)
[![License: MIT](https://img.shields.io/badge/License-MIT-22c55e?style=flat-square)](./LICENSE)

Zero database, zero separate backend process — clone, add your API key (or relay URL), and run a full-stack coding & workspace agent directly on your local projects.

![StarLab AI Workbench](./docs/preview.png)

![StarLab AI Files & Code](./docs/preview-files.png)

</div>

---

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser Workbench (React + Monaco)"]
    UI["useChat + fetchServerSentEvents"]
    ClientTool["clientTools: get_editor_context"]
    Storage["localStoragePersistence"]
  end

  subgraph Middleware["Vite Node Middleware (dev-middleware.ts)"]
    Loop["chat() + maxIterations(15) + SSE"]
    ServerTools["read_file / edit_file / write_file / list_dir / grep_search / run_command"]
    Guard["Workspace Sandbox + Approval Gate"]
    Ext["Skills (.agents/skills) + MCP (@modelcontextprotocol/sdk)"]
  end

  LLM["OpenAI / Relay / Anthropic / Gemini / Ollama"]

  UI <-->|"SSE Stream + resume"| Loop
  ClientTool <-->|"Active File & Selection"| UI
  Loop --> ServerTools --> Guard
  Loop --> Ext
  Loop <--> LLM
```

## Key Features

- **Lightweight Single-Process Stack**: Runs inside Vite + Node middleware (`~4k LOC`), zero database or external server required.
- **Full-Stack TanStack AI Loop**:
  - Streaming responses with collapsible reasoning & tool execution timelines (`useChat` + `fetchServerSentEvents`).
  - Isomorphic `toolDefinition` with Zod schemas shared across `.server()` and `.client()`.
  - Built-in loop circuit breaker (`maxIterations(15)`).
- **Human-in-the-Loop Safety**:
  - File mutations (`edit_file`, `write_file`) and shell commands (`run_command`) pause for confirmation (**Ask Approval**), with a one-click **Full Access** mode toggle.
  - Workspace path sandboxing, dangerous command blocking, request/file size limits, and `execFile`-based search.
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

[MIT](./LICENSE)
