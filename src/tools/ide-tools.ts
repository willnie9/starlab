import { toolDefinition } from '@tanstack/ai';
import { z } from 'zod';

/**
 * 同构工具定义：前后端共享输入/输出 Schema 与类型推导
 * - 服务端通过 .server(...) 绑定真实文件系统与受控命令执行
 * - 客户端通过 .client(...) 绑定浏览器/Tauri 编辑器上下文能力
 */

export const readFileDef = toolDefinition({
  name: 'read_file',
  description: '读取工作区中指定路径的文件内容',
  inputSchema: z.object({
    path: z.string().describe('相对工作区根目录的文件路径'),
    start_line: z.number().optional().describe('起始行号（可选，从 1 开始）'),
    end_line: z.number().optional().describe('结束行号（可选）'),
  }),
});

export const editFileDef = toolDefinition({
  name: 'edit_file',
  description: '使用精确匹配对文件进行局部修改替换（类似 Search/Replace）',
  inputSchema: z.object({
    path: z.string().describe('文件相对路径'),
    target: z.string().describe('要被替换的原字符段落（必须在文件中有唯一且精确的匹配）'),
    replacement: z.string().describe('替换后的新字符段落'),
  }),
  needsApproval: true,
});

export const writeFileDef = toolDefinition({
  name: 'write_file',
  description: '全量写入或新建一个文件',
  inputSchema: z.object({
    path: z.string().describe('文件路径'),
    content: z.string().describe('文件完整内容'),
  }),
  needsApproval: true,
});

export const listDirDef = toolDefinition({
  name: 'list_dir',
  description: '列出指定目录下的文件和子目录列表',
  inputSchema: z.object({
    path: z.string().optional().describe('相对路径，默认为根目录'),
  }),
});

export const grepSearchDef = toolDefinition({
  name: 'grep_search',
  description: '在工作区中按关键词或正则快速搜索代码位置（自动忽略 node_modules 和 .git）',
  inputSchema: z.object({
    pattern: z.string().describe('搜索关键词或正则表达式'),
    path: z.string().optional().describe('限定子目录（相对项目根目录），默认全仓'),
  }),
});

export const runCommandDef = toolDefinition({
  name: 'run_command',
  description: '在项目根目录执行受控终端命令（如 tsc 检查、单测），受安全护栏保护',
  inputSchema: z.object({
    command: z.string().describe('要执行的 Shell 命令'),
  }),
  needsApproval: true,
});

export const getEditorContextDef = toolDefinition({
  name: 'get_editor_context',
  description: '获取当前 IDE 编辑器正在打开的文件路径与用户选中的代码片段',
  inputSchema: z.object({}),
  outputSchema: z.object({
    activeFile: z.string().nullable(),
    selectedText: z.string(),
  }),
});
