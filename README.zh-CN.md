# StarLab AI

[English](./README.md) | [简体中文](./README.zh-CN.md)

一个轻量级、Local-First 的 **Agentic AI 工作台**，基于 **TanStack AI**、React、TypeScript 与 Vite 构建（可选配 Tauri 2 桌面窗口）。

无需数据库、无需单独部署后端服务——克隆代码后配好自己的 API Key（或中转站），即可在本地工作区直接运行全链路 AI Agent。

## 核心特性

- **极简轻量单进程**：基于 Vite + Node 中间件（全仓核心代码约 4,000 行），零数据库、零外部服务依赖。
- **TanStack AI 全链路引擎**：
  - 流式输出与可折叠的思考/工具执行过程（`useChat` + `fetchServerSentEvents`）。
  - 基于 Zod 的同构 `toolDefinition`（前后端共享类型，支持服务端工具与浏览器端编辑器上下文工具）。
  - 内置单轮最大循环步数熔断（`maxIterations(15)`）。
- **人机协同审批与安全护栏**：
  - 文件修改（`edit_file`、`write_file`）与命令执行（`run_command`）支持 **请求批准** ⇄ **完全访问** 切换。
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

浏览器打开 `http://localhost:7060` 即可使用，也可以直接在界面左下角设置弹窗中填写 API Key / Base URL 并拉取模型列表。

## 桌面端窗口（可选 Tauri 2）

```bash
# 在原生桌面窗口中启动本地工作台（依赖本地 dev 服务）
pnpm tauri:dev
```

## 开源协议

MIT
