import React, { useRef } from 'react';
import Editor, { DiffEditor } from '@monaco-editor/react';
import { Button, Space, Tag, Tooltip } from 'antd';
import {
  SaveOutlined,
  CheckOutlined,
  CloseOutlined,
  CloseCircleOutlined,
  FileTextOutlined,
  SwapOutlined,
} from '@ant-design/icons';

interface EditorAreaProps {
  activeFile: string | null;
  openTabs: string[];
  content: string;
  originalContent: string;
  isDiffMode: boolean;
  onSelectTab: (path: string) => void;
  onCloseTab: (path: string) => void;
  onChangeContent: (value: string) => void;
  onSave: () => void;
  onAcceptDiff: () => void;
  onRejectDiff: () => void;
  onSelectionChange: (selectedText: string) => void;
}

export const EditorArea: React.FC<EditorAreaProps> = ({
  activeFile,
  openTabs,
  content,
  originalContent,
  isDiffMode,
  onSelectTab,
  onCloseTab,
  onChangeContent,
  onSave,
  onAcceptDiff,
  onRejectDiff,
  onSelectionChange,
}) => {
  const editorRef = useRef<any>(null);

  // 根据文件后缀推断语言
  const getLanguage = (filePath: string | null) => {
    if (!filePath) return 'plaintext';
    if (filePath.endsWith('.tsx') || filePath.endsWith('.ts')) return 'typescript';
    if (filePath.endsWith('.jsx') || filePath.endsWith('.js')) return 'javascript';
    if (filePath.endsWith('.json')) return 'json';
    if (filePath.endsWith('.html')) return 'html';
    if (filePath.endsWith('.css')) return 'css';
    if (filePath.endsWith('.less')) return 'less';
    if (filePath.endsWith('.md')) return 'markdown';
    if (filePath.endsWith('.py')) return 'python';
    if (filePath.endsWith('.java')) return 'java';
    if (filePath.endsWith('.yml') || filePath.endsWith('.yaml')) return 'yaml';
    return 'plaintext';
  };

  const handleEditorDidMount = (editor: any, monaco: any) => {
    editorRef.current = editor;

    // 配置 Monaco TS/JS 语法解析与关闭缺失 node_modules 的语义红线
    monaco.languages.typescript.typescriptDefaults.setCompilerOptions({
      target: monaco.languages.typescript.ScriptTarget.ESNext,
      allowNonTsExtensions: true,
      moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
      module: monaco.languages.typescript.ModuleKind.ESNext,
      jsx: monaco.languages.typescript.JsxEmit.ReactJSX,
      allowJs: true,
    });
    monaco.languages.typescript.typescriptDefaults.setDiagnosticsOptions({
      noSemanticValidation: true,
      noSyntaxValidation: false,
    });

    // 监听光标选区变化
    editor.onDidChangeCursorSelection(() => {
      const selection = editor.getSelection();
      const model = editor.getModel();
      if (model && selection) {
        const text = model.getValueInRange(selection);
        onSelectionChange(text.trim());
      }
    });

    // 绑定 Cmd+S / Ctrl+S 快捷键保存
    if (monaco?.KeyMod && monaco?.KeyCode) {
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
        onSave();
      });
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', width: '100%' }}>
      {/* 顶部标签页 (Tabs) 栏 */}
      <div
        style={{
          height: 35,
          background: 'var(--ide-bg-sidebar)',
          borderBottom: '1px solid var(--ide-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 8px',
          overflowX: 'auto',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 2, height: '100%' }}>
          {openTabs.map((tab) => {
            const fileName = tab.split('/').pop() || tab;
            const isActive = tab === activeFile;
            return (
              <div
                key={tab}
                onClick={() => onSelectTab(tab)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '0 10px',
                  height: 34,
                  fontSize: 12,
                  cursor: 'pointer',
                  userSelect: 'none',
                  background: isActive ? 'var(--ide-bg-editor)' : 'transparent',
                  borderTop: isActive ? '2px solid var(--color-primary)' : '2px solid transparent',
                  color: isActive ? 'var(--ide-text-primary)' : 'var(--ide-text-secondary)',
                  borderRight: '1px solid var(--ide-border)',
                }}
              >
                <FileTextOutlined style={{ fontSize: 11 }} />
                <span>{fileName}</span>
                <CloseCircleOutlined
                  style={{ fontSize: 11, marginLeft: 2, opacity: 0.6 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab);
                  }}
                />
              </div>
            );
          })}
        </div>

        {/* 右侧操作按钮 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {isDiffMode ? (
            <Space orientation="horizontal" size="small">
              <Tag color="warning" icon={<SwapOutlined />}>
                Diff 变更审阅中
              </Tag>
              <Button
                size="small"
                type="primary"
                icon={<CheckOutlined />}
                style={{ background: 'var(--color-success)', borderColor: 'var(--color-success)' }}
                onClick={onAcceptDiff}
              >
                采纳变更 (Accept)
              </Button>
              <Button size="small" danger icon={<CloseOutlined />} onClick={onRejectDiff}>
                放弃 (Reject)
              </Button>
            </Space>
          ) : (
            activeFile && (
              <Tooltip title="保存当前文件 (Cmd+S / Ctrl+S)">
                <Button size="small" type="text" icon={<SaveOutlined style={{ color: '#fff' }} />} onClick={onSave}>
                  保存
                </Button>
              </Tooltip>
            )
          )}
        </div>
      </div>

      {/* Monaco 代码编辑区 */}
      <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
        {!activeFile ? (
          <div
            style={{
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--ide-text-muted)',
              gap: 8,
            }}
          >
            <div style={{ fontSize: 40 }}>⚡</div>
            <div style={{ fontSize: 14 }}>从左侧文件树选择一个文件开始编辑，或向右侧 StarLab 提问</div>
          </div>
        ) : isDiffMode ? (
          <DiffEditor
            height="100%"
            theme="vs-dark"
            language={getLanguage(activeFile)}
            original={originalContent}
            modified={content}
            options={{
              renderSideBySide: true,
              readOnly: false,
              automaticLayout: true,
              minimap: { enabled: false },
              fontSize: 13,
            }}
          />
        ) : (
          <Editor
            height="100%"
            theme="vs-dark"
            language={getLanguage(activeFile)}
            value={content}
            onChange={(value) => onChangeContent(value || '')}
            onMount={handleEditorDidMount}
            options={{
              automaticLayout: true,
              minimap: { enabled: true },
              fontSize: 13,
              tabSize: 2,
              wordWrap: 'on',
              lineNumbers: 'on',
              folding: true,
              bracketPairColorization: { enabled: true },
              formatOnPaste: true,
              cursorBlinking: 'smooth',
            }}
          />
        )}
      </div>
    </div>
  );
};
