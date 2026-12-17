import React, { useEffect, useState } from 'react';
import { Tree, Input, Button, Spin, Tooltip } from 'antd';
import {
  FolderOutlined,
  FolderOpenOutlined,
  FileOutlined,
  CodeOutlined,
  FileMarkdownOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';

interface FileTreeNode {
  title: string;
  key: string;
  isLeaf: boolean;
  children?: FileTreeNode[];
}

interface FileTreeProps {
  activeFile: string | null;
  onSelectFile: (filePath: string) => void;
  refreshKey?: number;
}

export const FileTree: React.FC<FileTreeProps> = ({ activeFile, onSelectFile, refreshKey = 0 }) => {
  const [treeData, setTreeData] = useState<FileTreeNode[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchKey, setSearchKey] = useState('');
  const [expandedKeys, setExpandedKeys] = useState<React.Key[]>([]);

  const fetchTree = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/fs/tree');
      const json = await res.json();
      if (json.code === 0) {
        setTreeData(json.data);
        // 默认展开前两层
        const defaultExpanded: React.Key[] = [];
        json.data.slice(0, 3).forEach((item: FileTreeNode) => {
          defaultExpanded.push(item.key);
        });
        setExpandedKeys(defaultExpanded);
      }
    } catch (err) {
      console.error('获取文件树失败:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTree();
  }, [refreshKey]);

  const getFileIcon = (isLeaf: boolean, title: string, expanded?: boolean) => {
    if (!isLeaf) {
      return expanded ? (
        <FolderOpenOutlined style={{ color: '#e5c07b' }} />
      ) : (
        <FolderOutlined style={{ color: '#e5c07b' }} />
      );
    }
    if (title.endsWith('.tsx') || title.endsWith('.ts')) {
      return <CodeOutlined style={{ color: '#61afef' }} />;
    }
    if (title.endsWith('.md')) {
      return <FileMarkdownOutlined style={{ color: '#98c379' }} />;
    }
    if (title.endsWith('.json')) {
      return <CodeOutlined style={{ color: '#d19a66' }} />;
    }
    return <FileOutlined style={{ color: '#abb2bf' }} />;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* 头部标题与操作 */}
      <div
        style={{
          padding: '8px 12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid var(--ide-border)',
        }}
      >
        <span style={{ fontWeight: 600, fontSize: 11, letterSpacing: '0.05em', color: 'var(--ide-text-secondary)' }}>
          EXPLORER
        </span>
        <Tooltip title="刷新文件树">
          <Button
            type="text"
            size="small"
            icon={<ReloadOutlined style={{ fontSize: 12, color: 'var(--ide-text-secondary)' }} />}
            onClick={fetchTree}
            loading={loading}
          />
        </Tooltip>
      </div>

      {/* 搜索框 */}
      <div style={{ padding: '6px 8px' }}>
        <Input
          size="small"
          placeholder="搜索文件..."
          prefix={<SearchOutlined style={{ color: 'var(--ide-text-muted)' }} />}
          value={searchKey}
          onChange={(e) => setSearchKey(e.target.value)}
          allowClear
          style={{
            background: 'var(--ide-bg-input)',
            borderColor: 'var(--ide-border)',
            color: 'var(--ide-text-primary)',
          }}
        />
      </div>

      {/* 文件树列表容器 */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '0 4px' }}>
        {loading && treeData.length === 0 ? (
          <div style={{ padding: 20, textAlign: 'center' }}>
            <Spin size="small" />
          </div>
        ) : (
          <Tree
            treeData={treeData}
            expandedKeys={expandedKeys}
            onExpand={(keys) => setExpandedKeys(keys)}
            selectedKeys={activeFile ? [activeFile] : []}
            onSelect={(_selectedKeys, info) => {
              if (info.node.isLeaf) {
                onSelectFile(info.node.key as string);
              }
            }}
            titleRender={(nodeData) => (
              <span
                style={{
                  fontSize: 12,
                  color: nodeData.key === activeFile ? 'var(--color-primary)' : 'var(--ide-text-primary)',
                  fontWeight: nodeData.key === activeFile ? 600 : 400,
                }}
              >
                {nodeData.title}
              </span>
            )}
            icon={(props) => getFileIcon(props.isLeaf || false, String((props as { data?: { title?: unknown } }).data?.title ?? props.title ?? ''), props.expanded)}
            showIcon
            blockNode
            style={{
              background: 'transparent',
              color: 'var(--ide-text-primary)',
            }}
          />
        )}
      </div>
    </div>
  );
};
