import type { Connect } from 'vite';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { exec, execFile } from 'node:child_process';
import { Readable } from 'node:stream';
import { promisify } from 'node:util';
import { chat, toServerSentEventsStream, maxIterations, type AnyTextAdapter } from '@tanstack/ai';
import { createOpenaiChatCompletions } from '@tanstack/ai-openai';
import { createAnthropicChat } from '@tanstack/ai-anthropic';
import { createGeminiChat } from '@tanstack/ai-gemini';
import {
  readFileDef,
  editFileDef,
  writeFileDef,
  listDirDef,
  grepSearchDef,
  runCommandDef,
  getEditorContextDef,
} from '../tools/ide-tools';
import {
  scanWorkspaceSkills,
  buildSkillSystemPrompt,
  readMcpConfig,
  resolveMcpConfigPath,
  syncMcpServers,
  getEnabledMcpTanstackTools,
} from './extensions';

const execAsync = promisify(exec);
const execFileAsync = promisify(execFile);

let currentWorkspaceRoot = process.env.STARLAB_WORKSPACE_ROOT ? path.resolve(process.env.STARLAB_WORKSPACE_ROOT) : '';
const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_READ_FILE_BYTES = 1024 * 1024; // 1 MB

const BLOCKED_SEGMENTS = new Set(['.git', 'node_modules', '.ssh', 'id_rsa']);
const DANGEROUS_CMD_PATTERNS = [
  /\brm\s+.*(-[a-z]*[rf]|--recursive|--force)/i,
  /\bgit\s+reset\s+--hard\b/i,
  /\bgit\s+push\s+.*(-f|--force)\b/i,
  /\b(mkfs|shutdown|reboot|halt|poweroff)\b/i,
  /\bdd\s+if=/i,
  /\b(curl|wget)\b.*\|\s*(sh|bash|zsh)\b/i,
];

function resolveSafeWorkspacePath(targetPath = '.'): { ok: true; absPath: string } | { ok: false; error: string } {
  if (!currentWorkspaceRoot) {
    return { ok: false, error: '尚未选择工作区，请先添加或选择项目文件夹。' };
  }
  const raw = String(targetPath || '.').trim() || '.';
  const resolved = path.isAbsolute(raw) ? path.resolve(raw) : path.resolve(currentWorkspaceRoot, raw);

  if (resolved !== currentWorkspaceRoot && !resolved.startsWith(currentWorkspaceRoot + path.sep)) {
    return { ok: false, error: `[安全护栏] 禁止访问工作区之外的路径: ${targetPath}` };
  }

  const rel = path.relative(currentWorkspaceRoot, resolved);
  const segments = rel.split(path.sep).filter(Boolean);
  for (const seg of segments) {
    if (BLOCKED_SEGMENTS.has(seg) || seg.startsWith('.env')) {
      return { ok: false, error: `[安全护栏] 禁止访问受保护路径: ${targetPath}` };
    }
  }

  return { ok: true, absPath: resolved };
}

function checkCommandSafety(command: string): string | null {
  if (DANGEROUS_CMD_PATTERNS.some((re) => re.test(command))) {
    return `[安全护栏拦截] 禁止执行高危命令: ${command}`;
  }
  return null;
}

async function getDirectoryTree(dirPath: string, relativeRoot = '', depth = 0, maxDepth = 4): Promise<any[]> {
  if (depth > maxDepth) return [];
  try {
    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    const items: any[] = [];
    const ignoreList = new Set([
      '.git', 'node_modules', 'dist', 'build', '.turbo', '.vscode', '.idea',
      'backups', 'logs', '.gemini', 'target', '.DS_Store',
    ]);

    for (const entry of entries) {
      if (ignoreList.has(entry.name) || entry.name.startsWith('.')) continue;

      const fullPath = path.join(dirPath, entry.name);
      const relPath = relativeRoot ? `${relativeRoot}/${entry.name}` : entry.name;

      if (entry.isDirectory()) {
        const children = await getDirectoryTree(fullPath, relPath, depth + 1, maxDepth);
        items.push({ title: entry.name, key: relPath, isLeaf: false, children });
      } else {
        items.push({ title: entry.name, key: relPath, isLeaf: true });
      }
    }

    return items.sort((a, b) => {
      if (a.isLeaf !== b.isLeaf) return a.isLeaf ? 1 : -1;
      return a.title.localeCompare(b.title);
    });
  } catch {
    return [];
  }
}

function parseJsonBody(req: any): Promise<any> {
  return new Promise((resolve, reject) => {
    let body = '';
    let bytes = 0;
    let aborted = false;

    req.on('data', (chunk: Buffer | string) => {
      if (aborted) return;
      bytes += Buffer.byteLength(chunk);
      if (bytes > MAX_BODY_BYTES) {
        aborted = true;
        reject(new Error('请求体过大（超过 2 MB 上限）'));
        return;
      }
      body += chunk;
    });
    req.on('end', () => {
      if (aborted) return;
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error('请求体 JSON 格式无效'));
      }
    });
    req.on('error', reject);
  });
}

function normalizeUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

function resolveKeyAndBaseUrl(
  provider: string,
  userKeyRaw: unknown,
  userBaseRaw: unknown,
): { apiKey: string; baseURL?: string } {
  const userKey = typeof userKeyRaw === 'string' ? userKeyRaw.trim() : '';
  const rawBase = typeof userBaseRaw === 'string' ? userBaseRaw.trim() : '';
  // 未填个人 Key 时，忽略前端默认占位 URL，防止覆盖服务端环境变量
  const userBaseUrl = !userKey && rawBase === 'https://api.openai.com/v1' ? '' : rawBase;

  if (provider === 'anthropic') {
    const serverBase = process.env.ANTHROPIC_BASE_URL || '';
    const isCustomRelay = Boolean(userBaseUrl && normalizeUrl(userBaseUrl) !== normalizeUrl(serverBase));
    if (isCustomRelay && !userKey) {
      throw new Error('使用自定义 Base URL 时必须同时提供对应的 API Key（禁止回退服务端密钥）。');
    }
    const apiKey = userKey || process.env.ANTHROPIC_API_KEY || '';
    const baseURL = userBaseUrl || serverBase || undefined;
    if (!apiKey) {
      throw new Error('缺少 Anthropic API Key，请在设置或服务端 .env (ANTHROPIC_API_KEY) 中配置。');
    }
    return { apiKey, baseURL };
  }

  if (provider === 'gemini') {
    const apiKey = userKey || process.env.GEMINI_API_KEY || '';
    if (!apiKey) {
      throw new Error('缺少 Gemini API Key，请在设置或服务端 .env (GEMINI_API_KEY) 中配置。');
    }
    return { apiKey };
  }

  const serverBase = process.env.OPENAI_BASE_URL || '';
  const isCustomRelay = Boolean(userBaseUrl && normalizeUrl(userBaseUrl) !== normalizeUrl(serverBase));
  if (isCustomRelay && !userKey && provider !== 'ollama') {
    throw new Error('使用自定义 Base URL 时必须同时提供对应的 API Key（禁止回退服务端密钥）。');
  }

  const baseURL = userBaseUrl || serverBase || (provider === 'ollama' ? 'http://127.0.0.1:11434/v1' : undefined);
  const apiKey = userKey || process.env.OPENAI_API_KEY || (provider === 'ollama' ? 'ollama' : '');
  if (!apiKey) {
    throw new Error('缺少模型 API Key，请在设置或服务端 .env (OPENAI_API_KEY) 中配置。');
  }
  return { apiKey, baseURL };
}

function resolveAdapter(modelConfig: Record<string, any> = {}): AnyTextAdapter {
  const provider = String(modelConfig.provider || 'openai').toLowerCase();
  const rawModel = String(modelConfig.modelName || '').trim();
  const modelName = rawModel || process.env.OPENAI_DEFAULT_MODEL || '';
  if (!modelName) {
    throw new Error('请先在设置中拉取并选择模型，或在 .env 中配置 OPENAI_DEFAULT_MODEL。');
  }

  const { apiKey, baseURL } = resolveKeyAndBaseUrl(provider, modelConfig.apiKey, modelConfig.baseUrl);

  if (provider === 'anthropic') {
    return createAnthropicChat(modelName as any, apiKey, baseURL ? { baseURL } : undefined);
  }
  if (provider === 'gemini') {
    return createGeminiChat(modelName as any, apiKey);
  }
  return createOpenaiChatCompletions(modelName as any, apiKey, baseURL ? { baseURL } : undefined);
}

const serverTools = [
  readFileDef.server(async ({ path: filePath, start_line, end_line }) => {
    const safe = resolveSafeWorkspacePath(filePath);
    if ('error' in safe) return { ok: false, error: safe.error };
    if (!existsSync(safe.absPath)) {
      return { ok: false, error: `文件不存在: ${filePath}` };
    }
    const stat = await fs.stat(safe.absPath);
    if (stat.size > MAX_READ_FILE_BYTES) {
      return { ok: false, error: `文件过大 (${stat.size} bytes)，超过 1 MB 读取上限` };
    }
    const raw = await fs.readFile(safe.absPath, 'utf-8');
    const lines = raw.split('\n');
    const start = Number.isFinite(start_line) && (start_line as number) >= 1 ? Math.floor(start_line as number) : 1;
    const end =
      Number.isFinite(end_line) && (end_line as number) >= start
        ? Math.min(lines.length, Math.floor(end_line as number))
        : lines.length;
    const sliced = lines.slice(start - 1, end).map((line, idx) => `${start + idx} | ${line}`).join('\n');
    return { ok: true, path: filePath, lineCount: Math.max(0, end - start + 1), content: sliced };
  }),

  editFileDef.server(async ({ path: filePath, target, replacement }) => {
    const safe = resolveSafeWorkspacePath(filePath);
    if ('error' in safe) return { ok: false, error: safe.error };
    if (!existsSync(safe.absPath)) {
      return { ok: false, error: `文件不存在: ${filePath}` };
    }
    const original = await fs.readFile(safe.absPath, 'utf-8');
    if (!original.includes(target)) {
      return {
        ok: false,
        error: `在文件 ${filePath} 中找不到指定的 target 字符串，请先用 read_file 确认文件内容。`,
      };
    }
    const updated = original.replace(target, () => replacement);
    await fs.writeFile(safe.absPath, updated, 'utf-8');
    return { ok: true, path: filePath, message: `已成功更新 ${filePath}` };
  }),

  writeFileDef.server(async ({ path: filePath, content }) => {
    const safe = resolveSafeWorkspacePath(filePath);
    if ('error' in safe) return { ok: false, error: safe.error };
    await fs.mkdir(path.dirname(safe.absPath), { recursive: true });
    await fs.writeFile(safe.absPath, content, 'utf-8');
    return { ok: true, path: filePath, message: `已写入文件: ${filePath}` };
  }),

  listDirDef.server(async ({ path: dirPath }) => {
    const safe = resolveSafeWorkspacePath(dirPath || '.');
    if ('error' in safe) return { ok: false, error: safe.error };
    if (!existsSync(safe.absPath)) {
      return { ok: false, error: `目录不存在: ${dirPath || '.'}` };
    }
    const dirEntries = await fs.readdir(safe.absPath, { withFileTypes: true });
    const entries = dirEntries
      .filter((e) => !e.name.startsWith('.') && e.name !== 'node_modules')
      .map((e) => `${e.isDirectory() ? '[DIR]' : '[FILE]'} ${e.name}`);
    return { ok: true, entries };
  }),

  grepSearchDef.server(async ({ pattern, path: subPath }) => {
    const safe = resolveSafeWorkspacePath(subPath || '.');
    if ('error' in safe) return { ok: false, error: safe.error };
    try {
      const { stdout } = await execFileAsync(
        'grep',
        ['-rn', '--exclude-dir=node_modules', '--exclude-dir=.git', '--exclude-dir=dist', '-E', pattern, safe.absPath],
        { cwd: currentWorkspaceRoot, timeout: 10000, maxBuffer: 1024 * 1024 },
      );
      const lines = stdout.trim().split('\n').slice(0, 50).join('\n');
      return { ok: true, matches: (lines || '未找到匹配结果').slice(0, 4000) };
    } catch {
      return { ok: true, matches: '未找到匹配结果' };
    }
  }),

  runCommandDef.server(async ({ command }) => {
    const guardErr = checkCommandSafety(command);
    if (guardErr) return { ok: false, error: guardErr };

    try {
      const { stdout, stderr } = await execAsync(command, { cwd: currentWorkspaceRoot, timeout: 15000 });
      const combined = [stdout, stderr].filter(Boolean).join('\n').slice(0, 4000) || '(命令执行成功，无输出)';
      return { ok: true, output: combined };
    } catch (err: any) {
      return {
        ok: false,
        error: String(err.stdout || err.stderr || err.message || '执行失败').slice(0, 4000),
      };
    }
  }),

  getEditorContextDef,
];

function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  try {
    const u = new URL(origin);
    return u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname.endsWith('.local');
  } catch {
    return false;
  }
}

export function agentDevServerMiddleware(): Connect.NextHandleFunction {
  return async (req, res, next) => {
    const url = new URL(req.url || '/', `http://${req.headers.host}`);
    const origin = req.headers.origin;

    if (origin && isAllowedOrigin(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }

    if (req.method === 'OPTIONS') {
      res.statusCode = isAllowedOrigin(origin) ? 200 : 403;
      res.end();
      return;
    }

    if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
      const contentType = String(req.headers['content-type'] || '');
      if (!contentType.includes('application/json')) {
        res.statusCode = 415;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ code: 1, msg: '仅支持 application/json 请求' }));
        return;
      }
    }

    try {
      if (url.pathname === '/api/workspace' && req.method === 'GET') {
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            code: 0,
            data: {
              root: currentWorkspaceRoot,
              name: currentWorkspaceRoot ? path.basename(currentWorkspaceRoot) : '',
            },
          }),
        );
        return;
      }

      if (url.pathname === '/api/workspace/pick' && req.method === 'POST') {
        if (process.platform !== 'darwin') {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ code: 1, msg: '当前系统暂不支持原生弹窗，请配置 STARLAB_WORKSPACE_ROOT 或调用 /api/workspace' }));
          return;
        }
        try {
          const { stdout } = await execFileAsync(
            'osascript',
            ['-e', 'POSIX path of (choose folder with prompt "选择 StarLab 工作区文件夹")'],
            { timeout: 60000 },
          );
          const picked = stdout.trim().replace(/\/+$/, '') || '/';
          if (picked && picked !== '/' && existsSync(picked)) {
            currentWorkspaceRoot = path.resolve(picked);
            res.setHeader('Content-Type', 'application/json');
            res.end(
              JSON.stringify({
                code: 0,
                data: {
                  root: currentWorkspaceRoot,
                  name: path.basename(currentWorkspaceRoot) || currentWorkspaceRoot,
                },
              }),
            );
            return;
          }
        } catch (err: any) {
          const msg = String(err?.stderr || err?.message || '');
          if (msg.includes('-128') || msg.toLowerCase().includes('cancel')) {
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ code: 0, cancelled: true }));
            return;
          }
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ code: 1, msg: '无法调起系统文件夹选择器，请手动输入路径' }));
          return;
        }
      }

      if (url.pathname === '/api/workspace' && req.method === 'POST') {
        const body = await parseJsonBody(req);
        const target = typeof body.path === 'string' ? body.path.trim() : '';
        if (!target) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ code: 1, msg: '请提供有效的文件夹路径' }));
          return;
        }
        const resolved = path.resolve(target);
        if (resolved === '/' || !existsSync(resolved)) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ code: 1, msg: '目标文件夹不存在或不可用' }));
          return;
        }
        const stat = await fs.stat(resolved);
        if (!stat.isDirectory()) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ code: 1, msg: '目标路径不是文件夹' }));
          return;
        }
        currentWorkspaceRoot = resolved;
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            code: 0,
            data: {
              root: currentWorkspaceRoot,
              name: path.basename(currentWorkspaceRoot) || currentWorkspaceRoot,
            },
          }),
        );
        return;
      }

      if (url.pathname === '/api/fs/tree' && req.method === 'GET') {
        if (!currentWorkspaceRoot) {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ code: 0, data: [] }));
          return;
        }
        const safe = resolveSafeWorkspacePath(url.searchParams.get('root') || '.');
        if ('error' in safe) {
          res.statusCode = 403;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ code: 1, msg: safe.error }));
          return;
        }
        const tree = await getDirectoryTree(safe.absPath);
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ code: 0, data: tree }));
        return;
      }

      if (url.pathname === '/api/fs/read' && req.method === 'GET') {
        const filePath = url.searchParams.get('path');
        if (!filePath) {
          res.statusCode = 400;
          res.end(JSON.stringify({ code: 1, msg: '缺少 path 参数' }));
          return;
        }
        const safe = resolveSafeWorkspacePath(filePath);
        if ('error' in safe) {
          res.statusCode = 403;
          res.end(JSON.stringify({ code: 1, msg: safe.error }));
          return;
        }
        if (!existsSync(safe.absPath)) {
          res.statusCode = 404;
          res.end(JSON.stringify({ code: 1, msg: '文件不存在' }));
          return;
        }
        const content = await fs.readFile(safe.absPath, 'utf-8');
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ code: 0, data: { path: filePath, content } }));
        return;
      }

      if (url.pathname === '/api/fs/write' && req.method === 'POST') {
        const { filePath, content } = await parseJsonBody(req);
        if (!filePath) {
          res.statusCode = 400;
          res.end(JSON.stringify({ code: 1, msg: '缺少 filePath' }));
          return;
        }
        const safe = resolveSafeWorkspacePath(filePath);
        if ('error' in safe) {
          res.statusCode = 403;
          res.end(JSON.stringify({ code: 1, msg: safe.error }));
          return;
        }
        await fs.mkdir(path.dirname(safe.absPath), { recursive: true });
        await fs.writeFile(safe.absPath, String(content ?? ''), 'utf-8');
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ code: 0, msg: '保存成功' }));
        return;
      }

      if (url.pathname === '/api/extensions' && req.method === 'GET') {
        if (!currentWorkspaceRoot) {
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              code: 0,
              data: {
                skills: [],
                mcpServers: [],
                mcpConfigPath: '.mcp.json',
                mcpConfigRaw: JSON.stringify({ mcpServers: {} }, null, 2),
              },
            }),
          );
          return;
        }
        const skills = await scanWorkspaceSkills(currentWorkspaceRoot);
        const mcpCfg = await readMcpConfig(currentWorkspaceRoot);
        const mcpServers = await syncMcpServers(currentWorkspaceRoot, false);
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            code: 0,
            data: {
              skills,
              mcpServers,
              mcpConfigPath: mcpCfg.configPath,
              mcpConfigRaw: mcpCfg.raw,
            },
          }),
        );
        return;
      }

      if (url.pathname === '/api/extensions/mcp' && req.method === 'POST') {
        const body = await parseJsonBody(req);
        const raw = typeof body.raw === 'string' ? body.raw : '';
        try {
          const parsed = JSON.parse(raw);
          if (!parsed || typeof parsed !== 'object' || typeof parsed.mcpServers !== 'object') {
            throw new Error('JSON 必须包含 mcpServers 对象');
          }
        } catch (err: any) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ code: 1, msg: `MCP 配置格式错误: ${err?.message || '无效 JSON'}` }));
          return;
        }
        const targetPath = resolveMcpConfigPath(currentWorkspaceRoot);
        await fs.writeFile(targetPath, raw, 'utf-8');
        const mcpServers = await syncMcpServers(currentWorkspaceRoot, true);
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ code: 0, data: { mcpServers } }));
        return;
      }

      if (url.pathname === '/api/agent/config' && req.method === 'GET') {
        const key = process.env.OPENAI_API_KEY || '';
        const masked = key.length > 8 ? `${key.slice(0, 5)}...${key.slice(-4)}` : key ? '****' : '';
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            code: 0,
            data: {
              provider: 'openai',
              baseUrl: process.env.OPENAI_BASE_URL || '',
              hasApiKey: Boolean(key),
              apiKeyHint: masked,
              defaultModel: process.env.OPENAI_DEFAULT_MODEL || '',
            },
          }),
        );
        return;
      }

      if (url.pathname === '/api/agent/models' && req.method === 'POST') {
        const body = await parseJsonBody(req);
        const provider = String(body.provider || 'openai').toLowerCase();
        const { apiKey, baseURL } = resolveKeyAndBaseUrl(provider, body.apiKey, body.baseUrl);
        const rawBase =
          baseURL ||
          (provider === 'anthropic'
            ? 'https://api.anthropic.com/v1'
            : provider === 'ollama'
              ? 'http://127.0.0.1:11434/v1'
              : 'https://api.openai.com/v1');

        const base = normalizeUrl(rawBase);
        const modelsUrl = base.endsWith('/v1') ? `${base}/models` : `${base}/v1/models`;

        const headers: Record<string, string> = { Accept: 'application/json' };
        if (provider === 'anthropic') {
          headers['x-api-key'] = apiKey;
          headers['anthropic-version'] = '2023-06-01';
        } else if (apiKey) {
          headers['Authorization'] = `Bearer ${apiKey}`;
        }

        const upstream = await fetch(modelsUrl, { headers });
        if (!upstream.ok) {
          const errText = await upstream.text();
          res.statusCode = upstream.status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ code: 1, msg: `拉取模型失败 (${upstream.status}): ${errText.slice(0, 200)}` }));
          return;
        }
        const data = (await upstream.json()) as { data?: Array<{ id?: string }> };
        const models = Array.isArray(data?.data)
          ? data.data.map((m) => m.id).filter((id): id is string => Boolean(id)).sort()
          : [];
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ code: 0, data: models }));
        return;
      }

      if (url.pathname === '/api/agent/chat' && req.method === 'POST') {
        const body = await parseJsonBody(req);
        const {
          messages = [],
          threadId = 'starlab-main',
          runId,
          parentRunId,
          resume,
          forwardedProps = {},
        } = body;
        const activeFile = body.activeFile ?? forwardedProps.activeFile;
        const selectedText = body.selectedText ?? forwardedProps.selectedText;
        const modelConfig = body.modelConfig ?? forwardedProps.modelConfig ?? {};
        const approvalMode = String(body.approvalMode ?? forwardedProps.approvalMode ?? 'ask');
        const enabledSkills: string[] = Array.isArray(body.enabledSkills ?? forwardedProps.enabledSkills)
          ? (body.enabledSkills ?? forwardedProps.enabledSkills)
          : [];
        const enabledMcpServers: string[] = Array.isArray(body.enabledMcpServers ?? forwardedProps.enabledMcpServers)
          ? (body.enabledMcpServers ?? forwardedProps.enabledMcpServers)
          : [];

        if (enabledMcpServers.length > 0) {
          await syncMcpServers(currentWorkspaceRoot, false);
        }
        const mcpTools = getEnabledMcpTanstackTools(enabledMcpServers);
        const combinedTools = [...serverTools, ...mcpTools];
        const activeTools =
          approvalMode === 'auto'
            ? combinedTools.map((t) => ({ ...t, needsApproval: false }))
            : combinedTools;
        const skillPrompt = await buildSkillSystemPrompt(currentWorkspaceRoot, enabledSkills);

        const adapter = resolveAdapter(modelConfig);
        const abortController = new AbortController();
        res.on('close', () => abortController.abort());

        const systemPrompt = [
          '你是一个内置在 IDE 中的顶尖 AI 编程助手（基于 TanStack AI 架构）。',
          skillPrompt,
          activeFile ? `当前打开文件: ${activeFile}` : '',
          selectedText ? `当前选中代码:\n\`\`\`\n${selectedText}\n\`\`\`` : '',
          '规则：',
          '1. 先用 list_dir / grep_search / read_file 探索真实代码，不要臆造文件。',
          '2. 修改代码优先用 edit_file 做局部精准替换（敏感写入和命令执行会请求用户审批）。',
          '3. 可用 get_editor_context 获取前端编辑器实时状态。',
          '4. 回答简洁专业，说明改动原因。',
        ]
          .filter(Boolean)
          .join('\n');

        const stream = chat({
          adapter,
          messages,
          threadId: String(threadId || 'starlab-main'),
          ...(runId ? { runId: String(runId) } : {}),
          ...(parentRunId ? { parentRunId: String(parentRunId) } : {}),
          ...(Array.isArray(resume) ? { resume } : {}),
          systemPrompts: [systemPrompt],
          tools: activeTools,
          agentLoopStrategy: maxIterations(Number(process.env.STARLAB_MAX_ITERATIONS) || 15),
          abortController,
          stream: true,
        });

        const sseStream = toServerSentEventsStream(stream as AsyncIterable<any>, abortController);
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        });

        Readable.fromWeb(sseStream as any).pipe(res);
        return;
      }

      next();
    } catch (err: any) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      const safeMsg = String(err?.message || '服务端异常').split(currentWorkspaceRoot).join('<workspace>');
      res.end(JSON.stringify({ code: 1, msg: safeMsg }));
    }
  };
}
