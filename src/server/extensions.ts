import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { toolDefinition } from '@tanstack/ai';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

export interface SkillMeta {
  name: string;
  description: string;
  path: string;
}

export interface McpServerConfig {
  command: string;
  args?: string[];
  env?: Record<string, string>;
}

export interface McpServerStatus {
  name: string;
  connected: boolean;
  toolCount: number;
  tools: string[];
  error?: string;
}

interface ActiveMcpEntry {
  client: Client;
  transport: StdioClientTransport;
  tools: Array<{ name: string; description: string; inputSchema: Record<string, unknown> }>;
}

const activeMcpPool = new Map<string, ActiveMcpEntry>();
let activeMcpWorkspace = '';

function parseSkillFrontmatter(raw: string, fallbackName: string): { name: string; description: string; body: string } {
  const match = raw.match(/^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/);
  if (!match) {
    return { name: fallbackName, description: '', body: raw.trim() };
  }
  const fm = match[1];
  const body = match[2].trim();
  let name = fallbackName;
  let description = '';
  for (const line of fm.split('\n')) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const k = line.slice(0, idx).trim();
    const v = line.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
    if (k === 'name' && v) name = v;
    if (k === 'description' && v) description = v;
  }
  return { name, description, body };
}

export async function scanWorkspaceSkills(workspaceRoot: string): Promise<SkillMeta[]> {
  const roots = [
    path.join(workspaceRoot, '.agents', 'skills'),
    path.join(workspaceRoot, '.claude', 'skills'),
  ];
  const skills: SkillMeta[] = [];
  const seen = new Set<string>();

  for (const dir of roots) {
    if (!existsSync(dir)) continue;
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const skillFile = path.join(dir, entry.name, 'SKILL.md');
        if (!existsSync(skillFile)) continue;
        const raw = await fs.readFile(skillFile, 'utf-8');
        const parsed = parseSkillFrontmatter(raw, entry.name);
        if (seen.has(parsed.name)) continue;
        seen.add(parsed.name);
        skills.push({
          name: parsed.name,
          description: parsed.description || 'Workspace skill',
          path: path.relative(workspaceRoot, skillFile),
        });
      }
    } catch {
      // ignore unreadable skill dir
    }
  }
  return skills.sort((a, b) => a.name.localeCompare(b.name));
}

export async function buildSkillSystemPrompt(workspaceRoot: string, enabledNames: string[]): Promise<string> {
  if (!Array.isArray(enabledNames) || enabledNames.length === 0) return '';
  const all = await scanWorkspaceSkills(workspaceRoot);
  const selected = all.filter((s) => enabledNames.includes(s.name));
  if (selected.length === 0) return '';

  const chunks: string[] = ['[已启用工作区 Skills]'];
  let total = 0;
  for (const skill of selected) {
    const abs = path.join(workspaceRoot, skill.path);
    if (!existsSync(abs)) continue;
    const raw = await fs.readFile(abs, 'utf-8');
    const { body } = parseSkillFrontmatter(raw, skill.name);
    const slice = body.slice(0, 4000);
    if (total + slice.length > 12000) break;
    total += slice.length;
    chunks.push(`### Skill: ${skill.name}\n${slice}`);
  }
  return chunks.join('\n\n');
}

export function resolveMcpConfigPath(workspaceRoot: string): string {
  const candidates = ['.mcp.json', 'mcp.json', 'starlab.mcp.json'];
  for (const name of candidates) {
    const p = path.join(workspaceRoot, name);
    if (existsSync(p)) return p;
  }
  return path.join(workspaceRoot, '.mcp.json');
}

export async function readMcpConfig(workspaceRoot: string): Promise<{
  configPath: string;
  raw: string;
  servers: Record<string, McpServerConfig>;
}> {
  const configPath = resolveMcpConfigPath(workspaceRoot);
  if (!existsSync(configPath)) {
    return {
      configPath: path.basename(configPath),
      raw: JSON.stringify({ mcpServers: {} }, null, 2),
      servers: {},
    };
  }
  const raw = await fs.readFile(configPath, 'utf-8');
  try {
    const parsed = JSON.parse(raw) as { mcpServers?: Record<string, McpServerConfig> };
    return {
      configPath: path.basename(configPath),
      raw,
      servers: parsed?.mcpServers && typeof parsed.mcpServers === 'object' ? parsed.mcpServers : {},
    };
  } catch {
    return { configPath: path.basename(configPath), raw, servers: {} };
  }
}

export async function closeAllMcpClients(): Promise<void> {
  for (const [, entry] of activeMcpPool) {
    try {
      await entry.client.close();
    } catch {
      // ignore close error
    }
  }
  activeMcpPool.clear();
}

export async function syncMcpServers(workspaceRoot: string, forceReconnect = false): Promise<McpServerStatus[]> {
  if (forceReconnect || activeMcpWorkspace !== workspaceRoot) {
    await closeAllMcpClients();
    activeMcpWorkspace = workspaceRoot;
  }

  const { servers } = await readMcpConfig(workspaceRoot);
  const statuses: McpServerStatus[] = [];

  for (const [name, cfg] of Object.entries(servers)) {
    if (!cfg?.command) {
      statuses.push({ name, connected: false, toolCount: 0, tools: [], error: '缺少 command' });
      continue;
    }

    const existing = activeMcpPool.get(name);
    if (existing) {
      statuses.push({
        name,
        connected: true,
        toolCount: existing.tools.length,
        tools: existing.tools.map((t) => t.name),
      });
      continue;
    }

    try {
      const transport = new StdioClientTransport({
        command: cfg.command,
        args: Array.isArray(cfg.args) ? cfg.args : [],
        env: { ...process.env, ...(cfg.env || {}) } as Record<string, string>,
        cwd: workspaceRoot,
      });
      const client = new Client({ name: 'starlab-client', version: '1.0.0' }, { capabilities: {} });
      await client.connect(transport);
      const listRes = await client.listTools();
      const tools = (listRes.tools || []).map((t) => ({
        name: t.name,
        description: t.description || '',
        inputSchema: (t.inputSchema as Record<string, unknown>) || { type: 'object', properties: {} },
      }));
      activeMcpPool.set(name, { client, transport, tools });
      statuses.push({
        name,
        connected: true,
        toolCount: tools.length,
        tools: tools.map((t) => t.name),
      });
    } catch (err: unknown) {
      statuses.push({
        name,
        connected: false,
        toolCount: 0,
        tools: [],
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return statuses;
}

export function getEnabledMcpTanstackTools(enabledServers: string[]) {
  if (!Array.isArray(enabledServers) || enabledServers.length === 0) return [];
  const wrapped: any[] = [];
  for (const serverName of enabledServers) {
    const entry = activeMcpPool.get(serverName);
    if (!entry) continue;
    for (const tool of entry.tools) {
      const safeToolName = `mcp_${serverName}_${tool.name}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
      const def = toolDefinition({
        name: safeToolName,
        description: `[MCP:${serverName}] ${tool.description || tool.name}`,
        inputSchema: tool.inputSchema as any,
      });
      wrapped.push(
        def.server(async (args: Record<string, unknown>) => {
          try {
            const result = await entry.client.callTool({ name: tool.name, arguments: args });
            return { ok: true, result };
          } catch (err: unknown) {
            return { ok: false, error: err instanceof Error ? err.message : String(err) };
          }
        }),
      );
    }
  }
  return wrapped;
}
