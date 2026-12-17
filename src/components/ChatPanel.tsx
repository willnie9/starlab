import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Button, Tooltip, message as antdMessage } from 'antd';
import { LayoutOutlined, MenuFoldOutlined, MenuUnfoldOutlined } from '@ant-design/icons';
import {
  useChat,
  fetchServerSentEvents,
  clientTools,
  localStoragePersistence,
  type UIMessage,
} from '@tanstack/ai-react';
import { getEditorContextDef } from '../tools/ide-tools';
import { ChatMessageList } from './ChatMessageList';
import { ChatComposer, PRESET_MODELS, type ModelConfig } from './ChatComposer';
import { I18N, type Lang } from '../i18n';

export type { ModelConfig };

export interface ToolRunItem {
  id: string;
  name: string;
  state: string;
  needsApproval: boolean;
  arguments?: string;
  output?: unknown;
}

export interface TurnRunGroup {
  id: string;
  title: string;
  runs: ToolRunItem[];
}

const DEFAULT_CONFIG: ModelConfig = {
  provider: 'openai',
  modelName: '',
  apiKey: '',
  baseUrl: '',
};

interface ChatPanelProps {
  threadId: string;
  threadTitle: string;
  activeFile: string | null;
  selectedText: string;
  lang: Lang;
  onToggleLang: () => void;
  sidebarOpen: boolean;
  inspectorOpen: boolean;
  skills: Array<{ name: string; description: string }>;
  enabledSkills: string[];
  enabledMcpServers: string[];
  onEnableSkill?: (name: string) => void;
  onToggleSidebar: () => void;
  onToggleInspector: () => void;
  onFileModifiedByAgent?: (filePath: string, original: string, updated: string) => void;
  onToolRunsChange?: (groups: TurnRunGroup[]) => void;
  onWorkspaceChange?: () => void;
  onAutoTitle?: (title: string) => void;
  rightPanel?: React.ReactNode;
}

export const ChatPanel: React.FC<ChatPanelProps> = ({
  threadId,
  threadTitle,
  activeFile,
  selectedText,
  lang,
  onToggleLang,
  sidebarOpen,
  inspectorOpen,
  skills,
  enabledSkills,
  enabledMcpServers,
  onEnableSkill,
  onToggleSidebar,
  onToggleInspector,
  onFileModifiedByAgent,
  onToolRunsChange,
  onWorkspaceChange,
  onAutoTitle,
  rightPanel,
}) => {
  const t = I18N[lang];
  const [inputPrompt, setInputPrompt] = useState('');
  const [workspaceInfo, setWorkspaceInfo] = useState<{ root: string; name: string }>({
    root: '',
    name: '',
  });
  const [savedProjects, setSavedProjects] = useState<Array<{ name: string; path: string }>>(() => {
    try {
      const saved = localStorage.getItem('starlab_projects');
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return [];
  });
  const [approvalMode, setApprovalMode] = useState<'ask' | 'auto'>(() => {
    try {
      return localStorage.getItem('starlab_approval_mode') === 'auto' ? 'auto' : 'ask';
    } catch {
      return 'ask';
    }
  });
  const [fetchingModels, setFetchingModels] = useState(false);
  const [serverKeyHint, setServerKeyHint] = useState('');
  const [fetchedModels, setFetchedModels] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('starlab_fetched_models');
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return [];
  });
  const [pinnedModels, setPinnedModels] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('starlab_pinned_models');
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return [];
  });
  const [modelConfig, setModelConfig] = useState<ModelConfig>(() => {
    try {
      const saved = localStorage.getItem('starlab_model_config');
      if (saved) return { ...DEFAULT_CONFIG, ...JSON.parse(saved) };
    } catch {
      // ignore
    }
    return DEFAULT_CONFIG;
  });

  useEffect(() => {
    localStorage.setItem('starlab_projects', JSON.stringify(savedProjects));
  }, [savedProjects]);

  useEffect(() => {
    localStorage.setItem('starlab_approval_mode', approvalMode);
  }, [approvalMode]);

  useEffect(() => {
    localStorage.setItem('starlab_pinned_models', JSON.stringify(pinnedModels));
  }, [pinnedModels]);

  useEffect(() => {
    localStorage.setItem('starlab_model_config', JSON.stringify(modelConfig));
  }, [modelConfig]);

  const editorCtxRef = useRef({ activeFile, selectedText });
  editorCtxRef.current = { activeFile, selectedText };

  const modelConfigRef = useRef(modelConfig);
  modelConfigRef.current = modelConfig;

  const approvalModeRef = useRef(approvalMode);
  approvalModeRef.current = approvalMode;

  const extensionsRef = useRef({ enabledSkills, enabledMcpServers });
  extensionsRef.current = { enabledSkills, enabledMcpServers };

  const tools = useMemo(
    () =>
      clientTools(
        getEditorContextDef.client(() => ({
          activeFile: editorCtxRef.current.activeFile,
          selectedText: editorCtxRef.current.selectedText,
        })),
      ),
    [],
  );

  const connection = useMemo(
    () =>
      fetchServerSentEvents('/api/agent/chat', () => ({
        body: {
          activeFile: editorCtxRef.current.activeFile || undefined,
          selectedText: editorCtxRef.current.selectedText || undefined,
          modelConfig: modelConfigRef.current,
          approvalMode: approvalModeRef.current,
          enabledSkills: extensionsRef.current.enabledSkills,
          enabledMcpServers: extensionsRef.current.enabledMcpServers,
        },
      })),
    [],
  );

  const persistence = useMemo(() => localStoragePersistence({ keyPrefix: 'starlab_' }), []);

  const {
    messages,
    sendMessage,
    reload,
    setMessages,
    stop,
    isLoading,
    error,
    hasPendingInterrupts,
    resolveInterrupts,
    cancelInterrupts,
  } = useChat({
    threadId,
    connection,
    tools,
    persistence,
    onFinish: (message) => {
      if (!onFileModifiedByAgent) return;
      for (const part of message.parts) {
        if (
          part.type === 'tool-call' &&
          (part.name === 'edit_file' || part.name === 'write_file') &&
          part.output &&
          typeof part.output === 'object' &&
          'ok' in part.output &&
          (part.output as { ok?: boolean }).ok &&
          'path' in part.output &&
          (part.output as { path?: string }).path
        ) {
          onFileModifiedByAgent((part.output as { path: string }).path, '', '');
        }
      }
    },
  });

  useEffect(() => {
    if (!onToolRunsChange) return;
    const groups: TurnRunGroup[] = [];
    let currentGroup: TurnRunGroup | null = null;

    for (const msg of messages) {
      if (msg.role === 'user') {
        const promptText = msg.parts
          .filter((p) => p.type === 'text')
          .map((p) => p.content)
          .join(' ')
          .trim();
        currentGroup = { id: msg.id, title: promptText || '新对话轮次', runs: [] };
        groups.push(currentGroup);
        continue;
      }

      const msgTools: ToolRunItem[] = [];
      for (const part of msg.parts) {
        if (part.type === 'tool-call') {
          msgTools.push({
            id: part.id,
            name: part.name,
            state: part.state,
            needsApproval: Boolean(part.state === 'approval-requested' && part.approval),
            arguments: part.arguments,
            output: part.output,
          });
        }
      }
      if (msgTools.length > 0) {
        if (!currentGroup) {
          currentGroup = { id: msg.id, title: '对话轮次', runs: [] };
          groups.push(currentGroup);
        }
        currentGroup.runs.push(...msgTools);
      }
    }
    onToolRunsChange(groups.filter((g) => g.runs.length > 0));
  }, [messages, onToolRunsChange]);

  const handleFetchModels = async () => {
    setFetchingModels(true);
    try {
      const res = await fetch('/api/agent/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: modelConfig.provider,
          apiKey: modelConfig.apiKey,
          baseUrl: modelConfig.baseUrl,
        }),
      });
      const json = await res.json();
      if (json.code === 0 && Array.isArray(json.data)) {
        setFetchedModels(json.data);
        localStorage.setItem('starlab_fetched_models', JSON.stringify(json.data));
        if (json.data.length > 0 && !json.data.includes(modelConfig.modelName)) {
          setModelConfig((prev) => ({ ...prev, modelName: json.data[0] }));
        }
        antdMessage.success(`已拉取 ${json.data.length} 个可用模型`);
      } else {
        antdMessage.error(json.msg || '拉取模型列表失败');
      }
    } catch (err: unknown) {
      antdMessage.error(`拉取异常: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setFetchingModels(false);
    }
  };

  useEffect(() => {
    fetch('/api/workspace')
      .then((r) => r.json())
      .then(async (json) => {
        if (json?.code === 0 && json.data) {
          const serverCurrent = { root: json.data.root, name: json.data.name };
          const savedActive = localStorage.getItem('starlab_active_workspace');
          if (savedActive && savedActive !== serverCurrent.root) {
            try {
              const syncRes = await fetch('/api/workspace', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: savedActive }),
              });
              const syncJson = await syncRes.json();
              if (syncJson?.code === 0 && syncJson.data) {
                const synced = { root: syncJson.data.root, name: syncJson.data.name };
                setWorkspaceInfo(synced);
                onWorkspaceChange?.();
                return;
              }
            } catch {
              // fallback to serverCurrent
            }
          }
          setWorkspaceInfo(serverCurrent);
          if (serverCurrent.root) {
            setSavedProjects((prev) =>
              prev.some((p) => p.path === serverCurrent.root)
                ? prev
                : [{ name: serverCurrent.name, path: serverCurrent.root }, ...prev],
            );
          }
        }
      })
      .catch(() => {});

    fetch('/api/agent/config')
      .then((r) => r.json())
      .then((json) => {
        if (json?.code === 0 && json.data) {
          if (json.data.apiKeyHint) setServerKeyHint(json.data.apiKeyHint);
          setModelConfig((prev) => ({
            ...prev,
            baseUrl:
              !prev.baseUrl || prev.baseUrl === 'https://api.openai.com/v1'
                ? json.data.baseUrl || prev.baseUrl
                : prev.baseUrl,
            modelName:
              prev.modelName === 'gpt-4o-mini' || prev.modelName === 'claude-fable-5'
                ? json.data.defaultModel || prev.modelName
                : prev.modelName,
          }));
        }
      })
      .catch(() => {});

    if (fetchedModels.length === 0) {
      handleFetchModels();
    } else if (!fetchedModels.includes(modelConfig.modelName)) {
      const fallback =
        pinnedModels.find((m) => fetchedModels.includes(m)) ||
        (fetchedModels.includes('claude-haiku-5-5') ? 'claude-haiku-5-5' : fetchedModels[0]);
      if (fallback) {
        setModelConfig((prev) => ({ ...prev, modelName: fallback }));
      }
    }
  }, []);

  const messageEndRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    messageEndRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
  }, [messages.length, isLoading]);

  const handleSelectModel = (value: string) => {
    const preset = PRESET_MODELS.find((m) => m.value === value);
    if (preset && fetchedModels.length === 0) {
      setModelConfig((prev) => ({
        ...prev,
        modelName: preset.value,
        provider: preset.provider,
        baseUrl: preset.baseUrl,
      }));
    } else {
      setModelConfig((prev) => ({ ...prev, modelName: value }));
    }
  };

  const handlePickNativeWorkspace = async () => {
    try {
      const res = await fetch('/api/workspace/pick', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const json = await res.json();
      if (json.code === 0 && json.cancelled) return;
      if (json.code === 0 && json.data) {
        const picked = { root: json.data.root, name: json.data.name };
        setWorkspaceInfo(picked);
        localStorage.setItem('starlab_active_workspace', picked.root);
        setSavedProjects((prev) =>
          prev.some((p) => p.path === picked.root) ? prev : [...prev, { name: picked.name, path: picked.root }],
        );
        onWorkspaceChange?.();
        antdMessage.success(`已切换项目: ${picked.name}`);
      } else {
        antdMessage.error(json.msg || '选择文件夹失败');
      }
    } catch (err: unknown) {
      antdMessage.error(err instanceof Error ? err.message : '选择文件夹失败');
    }
  };

  const handleSwitchWorkspace = async (targetPath: string) => {
    const trimmed = targetPath.trim();
    if (!trimmed || trimmed === workspaceInfo.root) return;
    try {
      const res = await fetch('/api/workspace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: trimmed }),
      });
      const json = await res.json();
      if (json.code === 0 && json.data) {
        setWorkspaceInfo({ root: json.data.root, name: json.data.name });
        localStorage.setItem('starlab_active_workspace', json.data.root);
        onWorkspaceChange?.();
        antdMessage.success(`已切换项目: ${json.data.name}`);
      } else {
        antdMessage.error(json.msg || '切换失败');
      }
    } catch (err: unknown) {
      antdMessage.error(err instanceof Error ? err.message : '切换失败');
    }
  };

  const handleSend = (overridePrompt?: string) => {
    const text = (overridePrompt ?? inputPrompt).trim();
    if (!text) return;
    const slashMatch = text.match(/^\/([a-zA-Z0-9_-]+)/);
    if (slashMatch) {
      const matched = skills.find((s) => s.name === slashMatch[1]);
      if (matched) {
        onEnableSkill?.(matched.name);
        if (!extensionsRef.current.enabledSkills.includes(matched.name)) {
          extensionsRef.current = {
            ...extensionsRef.current,
            enabledSkills: [...extensionsRef.current.enabledSkills, matched.name],
          };
        }
      }
    }
    if (messages.length === 0) {
      const cleanTitle = text.replace(/^\/[a-zA-Z0-9_-]+\s*/, '').trim() || text;
      onAutoTitle?.(cleanTitle.slice(0, 18));
    }
    if (!overridePrompt) setInputPrompt('');
    sendMessage(text);
  };

  const lastAssistantIdx = [...messages].reverse().findIndex((m) => m.role === 'assistant');
  const lastAssistantIdxFromEnd = lastAssistantIdx >= 0 ? messages.length - 1 - lastAssistantIdx : -1;
  const lastAssistantId = lastAssistantIdxFromEnd >= 0 ? messages[lastAssistantIdxFromEnd]?.id : null;

  const handleRegenerateAt = (assistantIdx: number) => {
    if (assistantIdx === lastAssistantIdxFromEnd) {
      reload();
      return;
    }
    let userIdx = -1;
    for (let i = assistantIdx - 1; i >= 0; i--) {
      if (messages[i]?.role === 'user') {
        userIdx = i;
        break;
      }
    }
    if (userIdx < 0) {
      reload();
      return;
    }
    const userText = messages[userIdx].parts
      .filter((p) => p.type === 'text')
      .map((p) => p.content)
      .join('\n')
      .trim();
    if (!userText) return;
    setMessages([...messages.slice(0, userIdx)]);
    setTimeout(() => sendMessage(userText), 0);
  };

  const handleCopy = async (msg: UIMessage) => {
    const text = msg.parts
      .filter((p) => p.type === 'text')
      .map((p) => p.content)
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      antdMessage.success('已复制到剪贴板');
    } catch {
      antdMessage.error('复制失败');
    }
  };

  const handleApprove = () => {
    try {
      if (!hasPendingInterrupts) {
        antdMessage.warning('当前审批会话已失效，请重新提问或点重试');
        return;
      }
      resolveInterrupts(true);
    } catch (e: unknown) {
      antdMessage.error(e instanceof Error ? e.message : '批准失败');
    }
  };

  const handleReject = () => {
    try {
      if (!hasPendingInterrupts) {
        antdMessage.warning('当前审批会话已失效，请清空或重新发起');
        return;
      }
      resolveInterrupts(false);
      cancelInterrupts();
    } catch (e: unknown) {
      antdMessage.error(e instanceof Error ? e.message : '操作失败');
    }
  };

  return (
    <main className="starlab-main-card">
      <div className="starlab-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <Tooltip title={sidebarOpen ? t.toggleSidebarHide : t.toggleSidebarShow}>
            <Button
              type="text"
              size="small"
              icon={sidebarOpen ? <MenuFoldOutlined /> : <MenuUnfoldOutlined />}
              onClick={onToggleSidebar}
              style={{ color: 'var(--text-secondary)' }}
            />
          </Tooltip>
          <span
            style={{
              fontSize: 14.5,
              fontWeight: 600,
              color: 'var(--text-primary)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {threadTitle}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Button
            size="small"
            type="text"
            onClick={onToggleLang}
            style={{ color: 'var(--text-secondary)', fontSize: 11.5, fontWeight: 600 }}
          >
            {lang === 'zh' ? 'EN' : '中'}
          </Button>
          <Tooltip title={inspectorOpen ? t.toggleInspectorHide : t.toggleInspectorShow}>
            <Button
              size="small"
              type={inspectorOpen ? 'primary' : 'text'}
              ghost={inspectorOpen}
              icon={<LayoutOutlined />}
              onClick={onToggleInspector}
              style={!inspectorOpen ? { color: 'var(--text-secondary)' } : undefined}
            />
          </Tooltip>
        </div>
      </div>

      <div className="starlab-body">
        <div className="starlab-chat-col">
          <ChatMessageList
            lang={lang}
            messages={messages}
            isLoading={isLoading}
            hasPendingInterrupts={hasPendingInterrupts}
            error={error}
            lastAssistantId={lastAssistantId}
            messageEndRef={messageEndRef}
            onReload={() => reload()}
            onCopy={handleCopy}
            onRegenerateAt={handleRegenerateAt}
            onApprove={handleApprove}
            onReject={handleReject}
          />

          <ChatComposer
            lang={lang}
            inputPrompt={inputPrompt}
            isLoading={isLoading}
            workspaceInfo={workspaceInfo}
            savedProjects={savedProjects}
            modelConfig={modelConfig}
            fetchedModels={fetchedModels}
            pinnedModels={pinnedModels}
            fetchingModels={fetchingModels}
            serverKeyHint={serverKeyHint}
            approvalMode={approvalMode}
            skills={skills}
            onEnableSkill={onEnableSkill}
            onChangePrompt={setInputPrompt}
            onSend={() => handleSend()}
            onStop={() => stop()}
            onPickNativeWorkspace={handlePickNativeWorkspace}
            onSwitchWorkspace={handleSwitchWorkspace}
            onSelectModel={handleSelectModel}
            onUpdateModelConfig={setModelConfig}
            onFetchModels={handleFetchModels}
            onChangePinnedModels={(selected) => {
              setPinnedModels(selected);
              if (selected.length > 0 && !selected.includes(modelConfig.modelName)) {
                setModelConfig((prev) => ({ ...prev, modelName: selected[0] }));
              }
            }}
            onChangeApprovalMode={setApprovalMode}
          />
        </div>

        {rightPanel}
      </div>
    </main>
  );
};
