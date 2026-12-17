<div align="center">

# StarLab AI

**一个轻量级、Local-First 的 Agentic AI 工作台，基于 TanStack AI、React、TypeScript 与 Vite 构建。**

[English](./README.md) | [简体中文](./README.zh-CN.md)

[![TanStack AI](https://img.shields.io/badge/Powered%20by-TanStack%20AI-2563eb?style=flat-square)](https://tanstack.com/ai)
[![React](https://img.shields.io/badge/React-19-61dafb?style=flat-square&logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-5-646cff?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev)
[![License: MIT](https://img.shields.io/badge/License-MIT-22c55e?style=flat-square)](./LICENSE)

无需数据库、无需单独部署后端服务——克隆代码后配好自己的 API Key（或中转站），即可在本地工作区直接运行全链路 AI Agent。

![StarLab AI 工作台预览](./docs/preview.png)

![StarLab AI 文件树与代码编辑](./docs/preview-files.png)

</div>

---

## 架构概览

```mermaid
flowchart LR
  subgraph Browser["浏览器工作台 (React + Monaco)"]
    UI["useChat + fetchServerSentEvents"]
    ClientTool["clientTools: get_editor_context"]
    Storage["localStoragePersistence"]
  end

  subgraph Middleware["Vite Node 中间件 (dev-middleware.ts)"]
    Loop["chat() + maxIterations(15) + SSE"]
    ServerTools["read_file / edit_file / write_file / list_dir / grep_search / run_command"]
    Guard["工作区路径沙箱 + 审批门控"]
    Ext["Skills (.agents/skills) + MCP (@modelcontextprotocol/sdk)"]
  end

  LLM["OpenAI / 中转站 / Anthropic / Gemini / Ollama"]

  UI <-->|"SSE 流 + 中断恢复"| Loop
  ClientTool <-->|"当前文件与选中代码"| UI
  Loop --> ServerTools --> Guard
  Loop --> Ext
  Loop <--> LLM
```

## 核心特性

- **极简轻量单进程**：基于 Vite + Node 中间件（全仓核心代码约 4,000 行），零数据库、零外部服务依赖。
- **TanStack AI 全链路引擎**：
  - 流式输出与可折叠的思考/工具执行过程（`useChat` + `fetchServerSentEvents`）。
  - 基于 Zod 的同构 `toolDefinition`（前后端共享类型，支持服务端工具与浏览器端编辑器上下文工具）。
  - 内置单轮最大循环步数熔断（`maxIterations(15)`）。
- **人机协同审批与安全护栏**：
  - 文件修改（`edit_file`、`write_file`）与命令执行（`run_command`）支持 **请求批准** ⇄ **完全访问** 一键切换。
  - 工作区路径沙箱、高危命令拦截、请求体与文件大小限制、`execFile` 防注入检索。
- **多模型与中转站支持**：
  - 支持 OpenAI、OpenAI 兼容中转站（一键拉取 `/v1/models` 列表并多选置顶常用模型）、Anthropic Claude、Google Gemini 与本地 Ollama。
- **工作区 Skills 与 MCP 扩展**：
  - 自动扫描 `.agents/skills/*/SKILL.md`（及 `.claude/skills/`），支持输入框 `/` 快捷触发。
  - 通过 `.mcp.json`（`@modelcontextprotocol/sdk`）连接 stdio MCP 服务，动态转为 TanStack AI 工具。
- **现代化工作台体验**：
  - 本地多会话持久化（`localStoragePersistence`），支持置顶、双击重命名、首句自动命名与原地回溯重生成。
  - 原生工作区文件夹切换、集成 Monaco 编辑器与 Diff 审阅、支持 `中 / EN` 实时切换。

## 快速开始

```bash
pnpm install
cp .env.example .env.development.local
pnpm dev
```

浏览器打开 `http://localhost:7060` 即可使用，也可以直接在界面左下角设置弹窗中填写 API Key / Base URL 并一键拉取模型列表。

## Skills 与 MCP

- **Skills**：在当前工作区 `.agents/skills/<技能名>/SKILL.md` 放入规范文件，即可在左侧「系统技能」菜单勾选或在输入框打 `/` 快捷触发。
- **MCP**：点击左侧「MCP 工具」即可在线编辑 `.mcp.json`（标准 `mcpServers` 格式）并保存重连。

## 桌面端窗口（可选 Tauri 2）

```bash
# 在原生桌面窗口中启动本地工作台（依赖本地 dev 服务）
pnpm tauri:dev
```

## 开源协议

[MIT](./LICENSE)
