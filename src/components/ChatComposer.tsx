import React, { useState } from 'react';
import { Input, Button, Popover, Select, Dropdown, Typography } from 'antd';
import { I18N, type Lang } from '../i18n';
import {
  StopOutlined,
  SettingOutlined,
  SafetyCertificateOutlined,
  ArrowUpOutlined,
  SyncOutlined,
  FolderOutlined,
  DownOutlined,
  PlusOutlined,
} from '@ant-design/icons';

const { TextArea } = Input;
const { Text } = Typography;

export interface ModelConfig {
  provider: 'openai' | 'anthropic' | 'gemini' | 'ollama';
  modelName: string;
  apiKey: string;
  baseUrl: string;
}

export const PRESET_MODELS: Array<{
  label: string;
  value: string;
  provider: ModelConfig['provider'];
  baseUrl: string;
}> = [
  { label: 'GPT-4o Mini', value: 'gpt-4o-mini', provider: 'openai', baseUrl: 'https://api.openai.com/v1' },
  { label: 'GPT-4o', value: 'gpt-4o', provider: 'openai', baseUrl: 'https://api.openai.com/v1' },
  { label: 'Claude 3.5 Sonnet', value: 'claude-3-5-sonnet-latest', provider: 'anthropic', baseUrl: '' },
  { label: 'Gemini 2.5 Flash', value: 'gemini-2.5-flash', provider: 'gemini', baseUrl: '' },
  { label: 'DeepSeek Chat', value: 'deepseek-chat', provider: 'openai', baseUrl: 'https://api.deepseek.com/v1' },
  { label: 'Qwen Plus', value: 'qwen-plus', provider: 'openai', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
  { label: 'Ollama 本地 (Qwen 2.5 Coder)', value: 'qwen2.5-coder:7b', provider: 'ollama', baseUrl: 'http://127.0.0.1:11434/v1' },
];

interface ChatComposerProps {
  lang: Lang;
  inputPrompt: string;
  isLoading: boolean;
  workspaceInfo: { root: string; name: string };
  savedProjects: Array<{ name: string; path: string }>;
  modelConfig: ModelConfig;
  fetchedModels: string[];
  pinnedModels: string[];
  fetchingModels: boolean;
  serverKeyHint: string;
  approvalMode: 'ask' | 'auto';
  skills?: Array<{ name: string; description: string }>;
  onEnableSkill?: (name: string) => void;
  onChangePrompt: (val: string) => void;
  onSend: () => void;
  onStop: () => void;
  onPickNativeWorkspace: () => void;
  onSwitchWorkspace: (path: string) => void;
  onSelectModel: (val: string) => void;
  onUpdateModelConfig: (updater: (prev: ModelConfig) => ModelConfig) => void;
  onFetchModels: () => void;
  onChangePinnedModels: (selected: string[]) => void;
  onChangeApprovalMode: (mode: 'ask' | 'auto') => void;
}

export const ChatComposer: React.FC<ChatComposerProps> = ({
  lang,
  inputPrompt,
  isLoading,
  workspaceInfo,
  savedProjects,
  modelConfig,
  fetchedModels,
  pinnedModels,
  fetchingModels,
  serverKeyHint,
  approvalMode,
  skills = [],
  onEnableSkill,
  onChangePrompt,
  onSend,
  onStop,
  onPickNativeWorkspace,
  onSwitchWorkspace,
  onSelectModel,
  onUpdateModelConfig,
  onFetchModels,
  onChangePinnedModels,
  onChangeApprovalMode,
}) => {
  const t = I18N[lang];
  const [settingsOpen, setSettingsOpen] = useState(false);

  const settingsContent = (
    <div style={{ width: 340, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div>
        <Text type="secondary" style={{ fontSize: 12 }}>{t.providerLabel}</Text>
        <Select
          size="small"
          value={modelConfig.provider}
          style={{ width: '100%', marginTop: 4 }}
          onChange={(provider) => onUpdateModelConfig((p) => ({ ...p, provider }))}
          options={[
            { label: 'OpenAI / 兼容接口', value: 'openai' },
            { label: 'Anthropic Claude', value: 'anthropic' },
            { label: 'Google Gemini', value: 'gemini' },
            { label: 'Ollama (本地模型)', value: 'ollama' },
          ]}
        />
      </div>
      <div>
        <Text type="secondary" style={{ fontSize: 12 }}>{t.apiKeyLabel}</Text>
        <Input.Password
          size="small"
          value={modelConfig.apiKey}
          style={{ marginTop: 4 }}
          onChange={(e) => onUpdateModelConfig((p) => ({ ...p, apiKey: e.target.value }))}
          placeholder={serverKeyHint ? `已加载服务端 Key (${serverKeyHint})，留空即使用` : 'sk-...'}
        />
      </div>
      <div>
        <Text type="secondary" style={{ fontSize: 12 }}>{t.baseUrlLabel}</Text>
        <Input
          size="small"
          value={modelConfig.baseUrl}
          style={{ marginTop: 4 }}
          onChange={(e) => onUpdateModelConfig((p) => ({ ...p, baseUrl: e.target.value }))}
          placeholder="https://api.openai.com/v1"
        />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text type="secondary" style={{ fontSize: 11 }}>
          {fetchedModels.length > 0 ? `已拉取 ${fetchedModels.length} 个模型` : '填好 Key 与 URL 后点击拉取'}
        </Text>
        <Button
          size="small"
          type="primary"
          ghost
          icon={<SyncOutlined spin={fetchingModels} />}
          loading={fetchingModels}
          onClick={onFetchModels}
        >
          {t.fetchModels}
        </Button>
      </div>
      {fetchedModels.length > 0 && (
        <div>
          <Text type="secondary" style={{ fontSize: 12 }}>{t.pinnedModelsLabel}</Text>
          <Select
            mode="multiple"
            size="small"
            allowClear
            showSearch
            maxTagCount="responsive"
            value={pinnedModels}
            style={{ width: '100%', marginTop: 4 }}
            placeholder={t.pinnedModelsPlaceholder}
            onChange={onChangePinnedModels}
            options={fetchedModels.map((id) => ({ label: id, value: id }))}
          />
        </div>
      )}
    </div>
  );

  return (
    <div className="starlab-composer-wrap">
      <div className="starlab-composer-shell">
        <div className="starlab-workspace-bar">
          <Dropdown
            trigger={['click']}
            placement="topLeft"
            menu={{
              selectedKeys: workspaceInfo.root ? [workspaceInfo.root] : [],
              onClick: ({ key }) => {
                if (key === '__add__') {
                  onPickNativeWorkspace();
                } else {
                  onSwitchWorkspace(key);
                }
              },
              items: [
                ...savedProjects.map((proj) => ({
                  key: proj.path,
                  icon: <FolderOutlined />,
                  label: proj.name,
                })),
                ...(savedProjects.length > 0 ? [{ type: 'divider' as const }] : []),
                {
                  key: '__add__',
                  icon: <PlusOutlined />,
                  label: t.addProject,
                },
              ],
            }}
          >
            <button type="button" className="starlab-workspace-trigger" title={workspaceInfo.root}>
              <FolderOutlined style={{ fontSize: 12, color: 'var(--text-secondary)' }} />
              <span>{workspaceInfo.name || t.selectProject}</span>
              <DownOutlined style={{ fontSize: 9, opacity: 0.65 }} />
            </button>
          </Dropdown>
        </div>

        <div className="starlab-composer" style={{ position: 'relative' }}>
          {(() => {
            const m = inputPrompt.match(/^\/([a-zA-Z0-9_-]*)$/);
            if (!m || skills.length === 0) return null;
            const q = m[1].toLowerCase();
            const filtered = skills.filter((s) => s.name.toLowerCase().includes(q));
            if (filtered.length === 0) return null;
            return (
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  bottom: 'calc(100% + 8px)',
                  background: 'rgba(20, 24, 32, 0.98)',
                  border: '1px solid var(--border-strong)',
                  borderRadius: 12,
                  padding: 6,
                  boxShadow: '0 12px 30px rgba(0, 0, 0, 0.45)',
                  zIndex: 30,
                  maxHeight: 220,
                  overflowY: 'auto',
                }}
              >
                <div style={{ fontSize: 11, color: 'var(--text-muted)', padding: '2px 8px 6px' }}>
                  {t.selectSkillTitle}
                </div>
                {filtered.map((s) => (
                  <div
                    key={s.name}
                    className="starlab-nav-row"
                    style={{ padding: '6px 8px', marginBottom: 2 }}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onEnableSkill?.(s.name);
                      onChangePrompt(`/${s.name} `);
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 600, color: '#93c5fd', fontFamily: 'var(--font-mono)' }}>
                        /{s.name}
                      </div>
                      <div
                        style={{
                          fontSize: 11.5,
                          color: 'var(--text-secondary)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {s.description}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            );
          })()}
          <TextArea
            value={inputPrompt}
            onChange={(e) => onChangePrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                onSend();
              }
            }}
            placeholder={t.inputPlaceholder}
            autoSize={{ minRows: 2, maxRows: 5 }}
            variant="borderless"
            style={{
              padding: '2px 0',
              fontSize: 13.5,
              color: 'var(--text-primary)',
              background: 'transparent',
              resize: 'none',
            }}
          />

          <div className="starlab-composer-footer">
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
              <Select
                size="small"
                showSearch
                value={modelConfig.modelName}
                onChange={onSelectModel}
                style={{ width: 185 }}
                variant="borderless"
                options={
                  pinnedModels.length > 0
                    ? pinnedModels.map((id) => ({ label: id, value: id }))
                    : fetchedModels.length > 0
                      ? fetchedModels.map((id) => ({ label: id, value: id }))
                      : PRESET_MODELS.map((m) => ({ label: m.label, value: m.value }))
                }
              />

              <Popover
                content={settingsContent}
                title={t.modelSettingsTitle}
                trigger="click"
                open={settingsOpen}
                onOpenChange={setSettingsOpen}
                placement="topLeft"
              >
                <Button
                  size="small"
                  type="text"
                  icon={<SettingOutlined />}
                  style={{ color: 'var(--text-secondary)' }}
                />
              </Popover>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Dropdown
                trigger={['click']}
                menu={{
                  selectedKeys: [approvalMode],
                  onClick: ({ key }) => onChangeApprovalMode(key as 'ask' | 'auto'),
                  items: [
                    { key: "ask", label: t.askApprovalMenu },
                    { key: "auto", label: t.fullAccessMenu },
                  ],
                }}
              >
                <span
                  className={`starlab-pill ${approvalMode === 'auto' ? 'green' : 'amber'}`}
                  style={{ fontSize: 11.5, cursor: 'pointer', userSelect: 'none' }}
                >
                  <SafetyCertificateOutlined />
                  {approvalMode === 'auto' ? t.fullAccess : t.askApproval}
                  <DownOutlined style={{ fontSize: 9, opacity: 0.75 }} />
                </span>
              </Dropdown>

              {isLoading ? (
                <Button
                  danger
                  type="primary"
                  size="small"
                  shape="round"
                  icon={<StopOutlined />}
                  onClick={onStop}
                >
                  {t.stop}
                </Button>
              ) : (
                <Button
                  type="primary"
                  size="small"
                  shape="circle"
                  icon={<ArrowUpOutlined />}
                  disabled={!inputPrompt.trim()}
                  onClick={onSend}
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
