import React, { useState, useEffect, useCallback } from 'react';
import { ConfigProvider, theme, message, Button, Segmented, Popover, Collapse, Checkbox, Modal, Input, Switch, Dropdown } from 'antd';
import {
  PlusOutlined,
  MessageOutlined,
  ToolOutlined,
  FolderOpenOutlined,
  CodeOutlined,
  HistoryOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  LoadingOutlined,
  CloseOutlined,
  ApiOutlined,
  AppstoreOutlined,
  PushpinFilled,
  EllipsisOutlined,
} from '@ant-design/icons';
import { FileTree } from './components/FileTree';
import { EditorArea } from './components/EditorArea';
import { ChatPanel, type TurnRunGroup } from './components/ChatPanel';
import { I18N, getInitialLang, type Lang } from './i18n';
import './styles/theme.less';

interface ThreadMeta {
  id: string;
  title: string;
  createdAt: number;
  pinned?: boolean;
}

const DEFAULT_THREADS: ThreadMeta[] = [
  { id: 'starlab-main', title: I18N[getInitialLang()].defaultThreadTitle, createdAt: Date.now() },
];

const SERVER_TOOLS = [
  { name: 'read_file', desc: '读取工作区文件', approval: false },
  { name: 'list_dir', desc: '列出目录结构', approval: false },
  { name: 'grep_search', desc: '正则检索代码', approval: false },
  { name: 'edit_file', desc: '局部修改文件', approval: true },
  { name: 'write_file', desc: '写入/新建文件', approval: true },
  { name: 'run_command', desc: '执行受控终端命令', approval: true },
];

export const App: React.FC = () => {
  const [lang, setLang] = useState<Lang>(getInitialLang);
  const t = I18N[lang];
  useEffect(() => {
    localStorage.setItem('starlab_lang', lang);
  }, [lang]);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [inspectorTab, setInspectorTab] = useState<'progress' | 'code'>('progress');
  const [showTreeInInspector, setShowTreeInInspector] = useState(true);

  const [threads, setThreads] = useState<ThreadMeta[]>(() => {
    try {
      const saved = localStorage.getItem('starlab_threads');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return DEFAULT_THREADS;
  });

  const [activeThreadId, setActiveThreadId] = useState<string>(() => threads[0]?.id || 'starlab-main');
  const [editingThreadId, setEditingThreadId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  useEffect(() => {
    localStorage.setItem('starlab_threads', JSON.stringify(threads));
  }, [threads]);

  const [activeFile, setActiveFile] = useState<string | null>(null);
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [content, setContent] = useState<string>('');
  const [originalContent, setOriginalContent] = useState<string>('');
  const [isDiffMode, setIsDiffMode] = useState<boolean>(false);
  const [selectedText, setSelectedText] = useState<string>('');
  const [turnGroups, setTurnGroups] = useState<TurnRunGroup[]>([]);
  const [activeTurnKeys, setActiveTurnKeys] = useState<string[]>([]);
  const latestTurnId = turnGroups[turnGroups.length - 1]?.id;

  useEffect(() => {
    if (latestTurnId) {
      setActiveTurnKeys([latestTurnId]);
    } else {
      setActiveTurnKeys([]);
    }
  }, [latestTurnId]);
  const [workspaceVersion, setWorkspaceVersion] = useState(0);
  const [skills, setSkills] = useState<Array<{ name: string; description: string; path: string }>>([]);
  const [enabledSkills, setEnabledSkills] = useState<string[]>([]);
  const [mcpServers, setMcpServers] = useState<Array<{ name: string; connected: boolean; toolCount: number; tools: string[]; error?: string }>>([]);
  const [enabledMcpServers, setEnabledMcpServers] = useState<string[]>([]);
  const [mcpModalOpen, setMcpModalOpen] = useState(false);
  const [mcpConfigPath, setMcpConfigPath] = useState('.mcp.json');
  const [mcpConfigRaw, setMcpConfigRaw] = useState('{\n  "mcpServers": {}\n}');
  const [savingMcp, setSavingMcp] = useState(false);

  const loadExtensions = useCallback(async () => {
    try {
      const res = await fetch('/api/extensions');
      const json = await res.json();
      if (json?.code === 0 && json.data) {
        const nextSkills = Array.isArray(json.data.skills) ? json.data.skills : [];
        const nextMcp = Array.isArray(json.data.mcpServers) ? json.data.mcpServers : [];
        setSkills(nextSkills);
        setMcpServers(nextMcp);
        if (json.data.mcpConfigPath) setMcpConfigPath(json.data.mcpConfigPath);
        if (typeof json.data.mcpConfigRaw === 'string') setMcpConfigRaw(json.data.mcpConfigRaw);
        setEnabledMcpServers((prev) =>
          prev.length > 0 ? prev : nextMcp.filter((s: { connected: boolean }) => s.connected).map((s: { name: string }) => s.name),
        );
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadExtensions();
  }, [workspaceVersion, loadExtensions]);

  const handleSaveMcpConfig = async () => {
    setSavingMcp(true);
    try {
      const res = await fetch('/api/extensions/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ raw: mcpConfigRaw }),
      });
      const json = await res.json();
      if (json.code === 0 && json.data) {
        const nextMcp = Array.isArray(json.data.mcpServers) ? json.data.mcpServers : [];
        setMcpServers(nextMcp);
        setEnabledMcpServers(nextMcp.filter((s: { connected: boolean }) => s.connected).map((s: { name: string }) => s.name));
        message.success('MCP 配置已保存并重连');
      } else {
        message.error(json.msg || '保存失败');
      }
    } catch (err: unknown) {
      message.error(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSavingMcp(false);
    }
  };

  const loadFile = async (filePath: string, openInspector = false, silent = false) => {
    try {
      const res = await fetch(`/api/fs/read?path=${encodeURIComponent(filePath)}`);
      const json = await res.json();
      if (json.code === 0) {
        setActiveFile(filePath);
        setContent(json.data.content);
        setOriginalContent(json.data.content);
        setIsDiffMode(false);
        if (!openTabs.includes(filePath)) {
          setOpenTabs((prev) => [...prev, filePath]);
        }
        if (openInspector) {
          setInspectorOpen(true);
          setInspectorTab('code');
        }
      } else if (!silent) {
        message.error(json.msg || '无法读取文件');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      message.error(`读取异常: ${msg}`);
    }
  };

  useEffect(() => {
    if (activeFile) {
      loadFile(activeFile, false, true);
    }
  }, []);

  const handleSave = async () => {
    if (!activeFile) return;
    try {
      const res = await fetch('/api/fs/write', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filePath: activeFile, content }),
      });
      const json = await res.json();
      if (json.code === 0) {
        setOriginalContent(content);
        message.success(`已保存: ${activeFile.split('/').pop()}`);
      } else {
        message.error(json.msg || '保存失败');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      message.error(`保存失败: ${msg}`);
    }
  };

  const handleCloseTab = (path: string) => {
    const nextTabs = openTabs.filter((t) => t !== path);
    setOpenTabs(nextTabs);
    if (activeFile === path) {
      if (nextTabs.length > 0) {
        loadFile(nextTabs[nextTabs.length - 1], false);
      } else {
        setActiveFile(null);
        setContent('');
        setOriginalContent('');
      }
    }
  };

  const handleFileModifiedByAgent = async (filePath: string) => {
    await loadFile(filePath, true);
    message.info(`StarLab 已更新 ${filePath.split('/').pop()}`);
  };

  const handleNewThread = () => {
    const id = `starlab-${Date.now()}`;
    const newThread: ThreadMeta = {
      id,
      title: `${t.newThreadPrefix} #${threads.length + 1}`,
      createdAt: Date.now(),
    };
    setThreads((prev) => [newThread, ...prev]);
    setActiveThreadId(id);
    setTurnGroups([]);
  };

  const handleTogglePinThread = (id: string) => {
    setThreads((prev) => prev.map((t) => (t.id === id ? { ...t, pinned: !t.pinned } : t)));
  };

  const handleCommitRename = (id: string) => {
    const trimmed = editingTitle.trim();
    if (trimmed) {
      setThreads((prev) => prev.map((t) => (t.id === id ? { ...t, title: trimmed } : t)));
    }
    setEditingThreadId(null);
  };

  const sortedThreads = [...threads].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));

  const handleDeleteThread = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      localStorage.removeItem(`starlab_${id}`);
    } catch {
      // ignore
    }
    const remaining = threads.filter((t) => t.id !== id);
    if (remaining.length === 0) {
      const fresh: ThreadMeta = {
        id: `starlab-${Date.now()}`,
        title: t.defaultThreadTitle,
        createdAt: Date.now(),
      };
      setThreads([fresh]);
      setActiveThreadId(fresh.id);
      setTurnGroups([]);
    } else {
      setThreads(remaining);
      if (activeThreadId === id) {
        setActiveThreadId(remaining[0].id);
        setTurnGroups([]);
      }
    }
  };

  const handleToolRunsChange = useCallback((groups: TurnRunGroup[]) => {
    setTurnGroups(groups);
  }, []);

  const formatThreadTitle = (title: string) => {
    if (title === '新对话 · 工作区探索' || title === 'New Thread · Workspace') {
      return t.defaultThreadTitle;
    }
    return title;
  };
  const activeThread = threads.find((t) => t.id === activeThreadId) || threads[0];
  const allRuns = turnGroups.flatMap((g) => g.runs);
  const completedCount = allRuns.filter((r) => r.state === 'complete' || (r.state === 'input-complete' && r.output !== undefined)).length;
  const pendingApprovalCount = allRuns.filter((r) => r.needsApproval).length;

  const toolsPopover = (
    <div style={{ width: 280, display: 'flex', flexDirection: 'column', gap: 6 }}>
      {SERVER_TOOLS.map((t) => (
        <div
          key={t.name}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 12,
            padding: '4px 0',
            borderBottom: '1px solid rgba(255,255,255,0.06)',
          }}
        >
          <span>
            <code style={{ color: '#93c5fd', marginRight: 6 }}>{t.name}</code>
            <span style={{ color: 'var(--text-secondary)' }}>{t.desc}</span>
          </span>
          {t.approval && <span style={{ fontSize: 10.5, color: '#fbbf24' }}>需审批</span>}
        </div>
      ))}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, paddingTop: 2 }}>
        <span>
          <code style={{ color: '#4ade80', marginRight: 6 }}>get_editor_context</code>
          <span style={{ color: 'var(--text-secondary)' }}>客户端上下文</span>
        </span>
        <span style={{ fontSize: 10.5, color: '#4ade80' }}>Client</span>
      </div>
    </div>
  );

  const rightPanelNode = inspectorOpen ? (
    <aside className={`starlab-right-panel ${inspectorTab === 'code' ? 'wide' : ''}`}>
      <div
        style={{
          padding: '8px 0 10px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <Segmented
          size="small"
          value={inspectorTab}
          onChange={(v) => setInspectorTab(v as 'progress' | 'code')}
          options={[
            {
              label: (
                <span>
                  <HistoryOutlined style={{ marginRight: 5 }} />
                  {t.tabProgress}
                </span>
              ),
              value: 'progress',
            },
            {
              label: (
                <span>
                  <CodeOutlined style={{ marginRight: 5 }} />
                  {t.tabCode}
                </span>
              ),
              value: 'code',
            },
          ]}
        />
        <Button
          type="text"
          size="small"
          icon={<CloseOutlined />}
          onClick={() => setInspectorOpen(false)}
          style={{ color: 'var(--text-muted)' }}
        />
      </div>

      {inspectorTab === 'progress' ? (
        <div style={{ flex: 1, overflowY: 'auto', paddingRight: 2 }}>
          <div className="starlab-stat-grid">
            <div className="starlab-stat-card">
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t.statCalls}</div>
              <div style={{ fontSize: 17, fontWeight: 700, marginTop: 4 }}>{allRuns.length}{t.statCallsUnit ? ` ${t.statCallsUnit}` : ""}</div>
            </div>
            <div className="starlab-stat-card">
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t.statDone}</div>
              <div style={{ fontSize: 17, fontWeight: 700, marginTop: 4, color: '#4ade80' }}>
                {completedCount}
              </div>
            </div>
            <div className="starlab-stat-card">
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t.statApprovals}</div>
              <div style={{ fontSize: 17, fontWeight: 700, marginTop: 4, color: '#fbbf24' }}>
                {pendingApprovalCount}
              </div>
            </div>
          </div>

          {turnGroups.length === 0 ? (
            <div
              style={{
                padding: 20,
                textAlign: 'center',
                fontSize: 12.5,
                color: 'var(--text-muted)',
                border: '1px dashed var(--border-subtle)',
                borderRadius: 12,
              }}
            >
              {t.emptyProgress}
            </div>
          ) : (
            <Collapse
              size="small"
              ghost
              activeKey={activeTurnKeys}
              onChange={(keys) => setActiveTurnKeys(Array.isArray(keys) ? keys.map(String) : [String(keys)])}
              items={turnGroups.map((group, gIdx) => {
                const hasPending = group.runs.some((r) => r.needsApproval);
                const allDone = group.runs.every(
                  (r) => r.state === 'complete' || (r.state === 'input-complete' && r.output !== undefined),
                );
                return {
                  key: group.id,
                  style: {
                    marginBottom: 8,
                    background: 'rgba(255, 255, 255, 0.025)',
                    border: hasPending
                      ? '1px solid rgba(245, 158, 11, 0.42)'
                      : '1px solid var(--border-subtle)',
                    borderRadius: 10,
                  },
                  label: (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          color: 'var(--text-primary)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          maxWidth: 195,
                        }}
                      >
                        {t.turnLabel} {gIdx + 1}: {group.title}
                      </span>
                      <span style={{ fontSize: 11, color: hasPending ? '#fbbf24' : allDone ? '#4ade80' : '#60a5fa', flexShrink: 0 }}>
                        {group.runs.length} {t.stepsUnit}
                      </span>
                    </div>
                  ),
                  children: (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {group.runs.map((run, idx) => {
                        const isDone = run.state === 'complete' || (run.state === 'input-complete' && run.output !== undefined);
                        return (
                          <div
                            key={run.id || idx}
                            className={`starlab-timeline-step ${run.needsApproval ? 'approval' : ''}`}
                            style={{ marginBottom: 0 }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                              <span style={{ fontSize: 12, fontWeight: 600, fontFamily: 'var(--font-mono)' }}>
                                {idx + 1}. {run.name}
                              </span>
                              {run.needsApproval ? (
                                <ClockCircleOutlined style={{ color: '#fbbf24' }} />
                              ) : isDone ? (
                                <CheckCircleOutlined style={{ color: '#4ade80' }} />
                              ) : (
                                <LoadingOutlined style={{ color: '#60a5fa' }} />
                              )}
                            </div>
                            {run.arguments && (
                              <div
                                style={{
                                  marginTop: 4,
                                  fontSize: 11,
                                  color: 'var(--text-secondary)',
                                  fontFamily: 'var(--font-mono)',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {run.arguments}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ),
                };
              })}
            />
          )}
        </div>
      ) : (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              {activeFile || t.noFileSelected}
            </span>
            <Button
              size="small"
              type="text"
              icon={<FolderOpenOutlined />}
              onClick={() => setShowTreeInInspector((v) => !v)}
              style={{ color: 'var(--text-secondary)', fontSize: 12 }}
            >
              {showTreeInInspector ? t.hideTree : t.showTree}
            </Button>
          </div>

          <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 8 }}>
            {showTreeInInspector && (
              <div
                style={{
                  width: 196,
                  flexShrink: 0,
                  height: '100%',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 10,
                  overflow: 'hidden',
                }}
              >
                <FileTree activeFile={activeFile} refreshKey={workspaceVersion} onSelectFile={(file) => loadFile(file, false)} />
              </div>
            )}

            <div
              style={{
                flex: 1,
                minWidth: 0,
                height: '100%',
                border: '1px solid var(--border-subtle)',
                borderRadius: 10,
                overflow: 'hidden',
              }}
            >
              <EditorArea
                activeFile={activeFile}
                openTabs={openTabs}
                content={content}
                originalContent={originalContent}
                isDiffMode={isDiffMode}
                onSelectTab={(file) => loadFile(file, false)}
                onCloseTab={handleCloseTab}
                onChangeContent={setContent}
                onSave={handleSave}
                onAcceptDiff={() => {
                  setIsDiffMode(false);
                  handleSave();
                }}
                onRejectDiff={() => {
                  setContent(originalContent);
                  setIsDiffMode(false);
                }}
                onSelectionChange={setSelectedText}
              />
            </div>
          </div>
        </div>
      )}
    </aside>
  ) : null;

  return (
    <ConfigProvider
      theme={{
        algorithm: theme.darkAlgorithm,
        token: {
          colorPrimary: '#3b82f6',
          borderRadius: 10,
          colorBgContainer: '#141820',
          colorBgElevated: '#1a1f29',
        },
      }}
    >
      <div className="starlab-page">
        {/* 左侧边栏：与 Star AI 一致（品牌 + 新建对话 + 能力入口 + 会话列表） */}
        {sidebarOpen && (
          <aside className="starlab-sidebar">
            <div className="starlab-brand">
              <div className="starlab-brand-logo">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M12 2L14.4 9.6L22 12L14.4 14.4L12 22L9.6 14.4L2 12L9.6 9.6L12 2Z"
                    fill="currentColor"
                  />
                  <circle cx="19" cy="5" r="1.5" fill="#93c5fd" />
                </svg>
              </div>
              <div>
                <div style={{ fontSize: 16, fontWeight: 700, letterSpacing: '-0.01em', lineHeight: 1.25 }}>
                  StarLab AI
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                  {t.brandSub}
                </div>
              </div>
            </div>

            <Button
              block
              type="default"
              icon={<PlusOutlined />}
              onClick={handleNewThread}
              style={{
                height: 36,
                borderRadius: 10,
                background: 'rgba(255, 255, 255, 0.04)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
                fontWeight: 500,
                marginBottom: 8,
              }}
            >
              {t.newThread}
            </Button>

            <Popover content={toolsPopover} title="内置 TanStack AI 工具" placement="rightTop" trigger="click">
              <div className="starlab-nav-row">
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <ToolOutlined /> {t.builtInTools}
                </span>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{SERVER_TOOLS.length + 1}</span>
              </div>
            </Popover>

            <Popover
              placement="rightTop"
              trigger="click"
              title="工作区系统技能 (Skills)"
              content={
                <div style={{ width: 300, maxHeight: 280, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {skills.length === 0 ? (
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '6px 0' }}>
                      当前工作区未检测到 .agents/skills/*/SKILL.md
                    </div>
                  ) : (
                    skills.map((s) => (
                      <label
                        key={s.name}
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 8,
                          cursor: 'pointer',
                          padding: '4px 0',
                          borderBottom: '1px solid rgba(255,255,255,0.06)',
                        }}
                      >
                        <Checkbox
                          checked={enabledSkills.includes(s.name)}
                          onChange={(e) => {
                            setEnabledSkills((prev) =>
                              e.target.checked ? [...prev, s.name] : prev.filter((x) => x !== s.name),
                            );
                          }}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-primary)' }}>{s.name}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.4 }}>{s.description}</div>
                        </div>
                      </label>
                    ))
                  )}
                </div>
              }
            >
              <div className="starlab-nav-row">
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <AppstoreOutlined /> {t.skills}
                </span>
                <span style={{ fontSize: 12, color: enabledSkills.length > 0 ? '#60a5fa' : 'var(--text-muted)' }}>
                  {enabledSkills.length > 0 ? `${enabledSkills.length}/${skills.length}` : skills.length}
                </span>
              </div>
            </Popover>

            <div className="starlab-nav-row" onClick={() => setMcpModalOpen(true)}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <ApiOutlined /> {t.mcpTools}
              </span>
              <span style={{ fontSize: 12, color: enabledMcpServers.length > 0 ? '#4ade80' : 'var(--text-muted)' }}>
                {mcpServers.reduce((acc, s) => acc + (enabledMcpServers.includes(s.name) ? s.toolCount : 0), 0)}
              </span>
            </div>

            {/* 任务 / 会话列表 */}
            <div className="starlab-sidebar-group-label">
              <span>{t.tasks}</span>
              <span>{threads.length}</span>
            </div>

            <div style={{ flex: 1, overflowY: 'auto' }}>
              {sortedThreads.map((t) => (
                <div
                  key={t.id}
                  className={`starlab-nav-row starlab-thread-row ${t.id === activeThreadId ? 'active' : ''}`}
                  onClick={() => setActiveThreadId(t.id)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setEditingThreadId(t.id);
                    setEditingTitle(t.title);
                  }}
                >
                  {editingThreadId === t.id ? (
                    <Input
                      size="small"
                      autoFocus
                      value={editingTitle}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setEditingTitle(e.target.value)}
                      onPressEnter={() => handleCommitRename(t.id)}
                      onBlur={() => handleCommitRename(t.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') setEditingThreadId(null);
                      }}
                      style={{ fontSize: 12, height: 22 }}
                    />
                  ) : (
                    <>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, flex: 1 }}>
                        {t.pinned ? (
                          <PushpinFilled style={{ fontSize: 11, color: '#60a5fa', flexShrink: 0 }} />
                        ) : (
                          <MessageOutlined style={{ fontSize: 12, flexShrink: 0 }} />
                        )}
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {formatThreadTitle(t.title)}
                        </span>
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }} onClick={(e) => e.stopPropagation()}>
                        <Dropdown
                          trigger={['click']}
                          menu={{
                            onClick: ({ key }) => {
                              if (key === 'pin') handleTogglePinThread(t.id);
                              if (key === 'rename') {
                                setEditingThreadId(t.id);
                                setEditingTitle(t.title);
                              }
                            },
                            items: [
                              { key: 'pin', label: t.pinned ? I18N[lang].unpinThread : I18N[lang].pinThread },
                              { key: 'rename', label: I18N[lang].rename },
                            ],
                          }}
                        >
                          <EllipsisOutlined className="starlab-thread-del" />
                        </Dropdown>
                        <CloseOutlined
                          className="starlab-thread-del"
                          onClick={(e) => handleDeleteThread(t.id, e)}
                        />
                      </span>
                    </>
                  )}
                </div>
              ))}
            </div>
          </aside>
        )}

        {/* 主对话与右侧流程/文件卡片 */}
        <ChatPanel
          key={activeThreadId}
          threadId={activeThreadId}
          threadTitle={formatThreadTitle(activeThread?.title || t.defaultThreadTitle)}
          activeFile={activeFile}
          selectedText={selectedText}
          sidebarOpen={sidebarOpen}
          lang={lang}
          onToggleLang={() => setLang((l) => (l === "zh" ? "en" : "zh"))}
          inspectorOpen={inspectorOpen}
          skills={skills}
          enabledSkills={enabledSkills}
          enabledMcpServers={enabledMcpServers}
          onEnableSkill={(name) =>
            setEnabledSkills((prev) => (prev.includes(name) ? prev : [...prev, name]))
          }
          onToggleSidebar={() => setSidebarOpen((v) => !v)}
          onToggleInspector={() => setInspectorOpen((v) => !v)}
          onFileModifiedByAgent={handleFileModifiedByAgent}
          onToolRunsChange={handleToolRunsChange}
          onAutoTitle={(title) =>
            setThreads((prev) =>
              prev.map((t) =>
                t.id === activeThreadId && /^(新对话|Thread|Workspace)/.test(t.title) ? { ...t, title } : t,
              ),
            )
          }
          onWorkspaceChange={() => {
            setWorkspaceVersion((v) => v + 1);
            setActiveFile(null);
            setOpenTabs([]);
            setContent('');
            setOriginalContent('');
            setSelectedText('');
          }}
          rightPanel={rightPanelNode}
        />
      </div>

      <Modal
        open={mcpModalOpen}
        onCancel={() => setMcpModalOpen(false)}
        title={`${t.mcpModalTitle} (${mcpConfigPath})`}
        width={620}
        okText={t.saveReconnect}
        cancelText={t.close}
        confirmLoading={savingMcp}
        onOk={handleSaveMcpConfig}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {mcpServers.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {mcpServers.map((srv) => (
                <div
                  key={srv.name}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'rgba(255,255,255,0.03)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>
                      {srv.name}{' '}
                      <span style={{ fontSize: 11, color: srv.connected ? '#4ade80' : '#f87171', fontWeight: 400 }}>
                        {srv.connected ? `${t.connected} · ${srv.toolCount} ${t.toolsCountSuffix}` : srv.error || t.disconnected}
                      </span>
                    </div>
                  </div>
                  <Switch
                    size="small"
                    disabled={!srv.connected}
                    checked={enabledMcpServers.includes(srv.name)}
                    onChange={(checked) => {
                      setEnabledMcpServers((prev) =>
                        checked ? [...prev, srv.name] : prev.filter((x) => x !== srv.name),
                      );
                    }}
                  />
                </div>
              ))}
            </div>
          )}

          <div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 6 }}>
              {t.mcpEditHint} {mcpConfigPath}:
            </div>
            <Input.TextArea
              rows={9}
              value={mcpConfigRaw}
              onChange={(e) => setMcpConfigRaw(e.target.value)}
              style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}
            />
          </div>
        </div>
      </Modal>
    </ConfigProvider>
  );
};

export default App;
