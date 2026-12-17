import React from 'react';
import { Button, Space, Collapse, Tooltip, Alert } from 'antd';
import {
  ToolOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  LoadingOutlined,
  BulbOutlined,
  ReloadOutlined,
  CopyOutlined,
} from '@ant-design/icons';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { UIMessage } from '@tanstack/ai-react';
import { I18N, type Lang } from '../i18n';

interface ChatMessageListProps {
  lang: Lang;
  messages: ReadonlyArray<UIMessage>;
  isLoading: boolean;
  hasPendingInterrupts: boolean;
  error: Error | undefined;
  lastAssistantId: string | null;
  messageEndRef: React.RefObject<HTMLDivElement | null>;
  onReload: () => void;
  onCopy: (msg: UIMessage) => void;
  onRegenerateAt: (assistantIdx: number) => void;
  onApprove: () => void;
  onReject: () => void;
}

export const ChatMessageList: React.FC<ChatMessageListProps> = ({
  lang,
  messages,
  isLoading,
  hasPendingInterrupts,
  error,
  lastAssistantId,
  messageEndRef,
  onReload,
  onCopy,
  onRegenerateAt,
  onApprove,
  onReject,
}) => {
  const t = I18N[lang];
  return (
    <div className="starlab-stream">
      <div className="starlab-stream-inner">
        {messages.length === 0 && (
          <div style={{ padding: '88px 12px 24px', textAlign: 'center' }}>
            <div
              className="starlab-brand-logo"
              style={{ margin: '0 auto 16px', width: 44, height: 44, borderRadius: 13 }}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M12 2L14.4 9.6L22 12L14.4 14.4L12 22L9.6 14.4L2 12L9.6 9.6L12 2Z"
                  fill="currentColor"
                />
                <circle cx="19" cy="5" r="1.5" fill="#93c5fd" />
              </svg>
            </div>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 600, color: 'var(--text-primary)' }}>
              {t.welcomeTitle}
            </h1>
          </div>
        )}

        {error && (
          <Alert
            type="error"
            showIcon
            message={t.streamError}
            description={error.message}
            action={
              <Button size="small" icon={<ReloadOutlined />} onClick={onReload}>
                {t.retry}
              </Button>
            }
          />
        )}

        {messages.map((msg, msgIdx) => {
          if (msg.role === 'user') {
            const userText = msg.parts
              .filter((p) => p.type === 'text')
              .map((p) => p.content)
              .join('\n');
            return (
              <div key={msg.id} className="starlab-msg-user">
                {userText}
              </div>
            );
          }

          const isLastAssistant = msg.id === lastAssistantId;
          const hasText = msg.parts.some((p) => p.type === 'text' && p.content.trim().length > 0);
          const thinkingParts = msg.parts.filter((part) => part.type === 'thinking');
          const processToolParts = msg.parts.filter(
            (part) =>
              part.type === 'tool-call' &&
              !(part.state === 'approval-requested' && part.approval) &&
              part.state !== 'error',
          );
          const runningTool = processToolParts.find(
            (part) =>
              part.type === 'tool-call' &&
              !(part.state === 'complete' || (part.state === 'input-complete' && part.output !== undefined)),
          );
          const activeOrAttentionTools = msg.parts.filter(
            (part) =>
              part.type === 'tool-call' &&
              ((part.state === 'approval-requested' && part.approval) || part.state === 'error'),
          );
          const textParts = msg.parts.filter((part) => part.type === 'text');
          const processCount = thinkingParts.length + processToolParts.length;

          return (
            <div key={msg.id} className="starlab-msg-assistant">
              {processCount > 0 && (
                <Collapse
                  size="small"
                  ghost
                  style={{
                    background: 'rgba(255, 255, 255, 0.025)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 10,
                  }}
                  items={[
                    {
                      key: 'process',
                      label: (
                        <Space size={8} style={{ color: 'var(--text-secondary)', fontSize: 12 }}>
                          {runningTool ? (
                            <LoadingOutlined style={{ color: '#60a5fa' }} />
                          ) : (
                            <BulbOutlined style={{ color: '#60a5fa' }} />
                          )}
                          <span>
                            {runningTool && runningTool.type === 'tool-call'
                              ? `${t.runningPrefix} ${runningTool.name}...`
                              : `${t.processLabel}${processToolParts.length > 0 ? ` · ${t.processDonePrefix} ${processToolParts.length} ${t.processDoneSuffix}` : ''}`}
                          </span>
                        </Space>
                      ),
                      children: (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {thinkingParts.map((tp, tIdx) => (
                            <pre
                              key={`t-${tIdx}`}
                              style={{
                                margin: 0,
                                whiteSpace: 'pre-wrap',
                                fontSize: 12,
                                color: 'var(--text-secondary)',
                                fontFamily: 'var(--font-mono)',
                              }}
                            >
                              {tp.type === 'thinking' ? tp.content : ''}
                            </pre>
                          ))}
                          {processToolParts.map((cp, cIdx) => {
                            if (cp.type !== 'tool-call') return null;
                            const done =
                              cp.state === 'complete' ||
                              (cp.state === 'input-complete' && cp.output !== undefined);
                            return (
                              <div
                                key={cp.id || `c-${cIdx}`}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: 8,
                                  padding: '5px 8px',
                                  borderRadius: 6,
                                  background: 'rgba(0, 0, 0, 0.22)',
                                  fontSize: 11.5,
                                  fontFamily: 'var(--font-mono)',
                                }}
                              >
                                <span
                                  style={{
                                    color: 'var(--text-secondary)',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  {done ? (
                                    <CheckCircleOutlined style={{ color: '#4ade80', marginRight: 6 }} />
                                  ) : (
                                    <LoadingOutlined style={{ color: '#60a5fa', marginRight: 6 }} />
                                  )}
                                  {cp.name}
                                  {cp.arguments ? ` ${cp.arguments}` : ''}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      ),
                    },
                  ]}
                />
              )}

              {activeOrAttentionTools.map((part, idx) => {
                if (part.type !== 'tool-call') return null;
                const needsApproval = part.state === 'approval-requested' && part.approval;
                const isError = part.state === 'error';
                return (
                  <div
                    key={part.id || idx}
                    className={`starlab-tool-card ${needsApproval ? 'pending-approval' : ''}`}
                  >
                    <div
                      style={{
                        padding: '9px 12px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: 12,
                      }}
                    >
                      <Space size={8}>
                        <ToolOutlined style={{ color: needsApproval ? '#fbbf24' : '#60a5fa' }} />
                        <span style={{ fontWeight: 600, fontFamily: 'var(--font-mono)' }}>{part.name}</span>
                      </Space>
                      {needsApproval ? (
                        <span className="starlab-pill amber">{t.waitApproval}</span>
                      ) : isError ? (
                        <span className="starlab-pill red">
                          <CloseCircleOutlined /> {t.execFailed}
                        </span>
                      ) : (
                        <span className="starlab-pill blue">
                          <LoadingOutlined /> {t.execRunning}
                        </span>
                      )}
                    </div>

                    {part.arguments && (
                      <pre
                        style={{
                          margin: 0,
                          padding: '0 12px 10px',
                          fontSize: 11.5,
                          color: 'var(--text-secondary)',
                          fontFamily: 'var(--font-mono)',
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                        }}
                      >
                        {part.arguments}
                      </pre>
                    )}

                    {needsApproval && part.approval && (
                      <div
                        style={{
                          padding: '10px 12px',
                          borderTop: '1px solid rgba(245, 158, 11, 0.25)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <span style={{ fontSize: 12, color: '#fbbf24' }}>
                          {t.approvalDesc}
                        </span>
                        <Space size={8}>
                          <Button size="small" danger icon={<CloseCircleOutlined />} onClick={onReject}>
                            {t.reject}
                          </Button>
                          <Button size="small" type="primary" icon={<CheckCircleOutlined />} onClick={onApprove}>
                            {t.approve}
                          </Button>
                        </Space>
                      </div>
                    )}
                  </div>
                );
              })}

              {textParts.map((part, idx) =>
                part.type === 'text' ? (
                  <div key={idx} className="starlab-markdown">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{part.content}</ReactMarkdown>
                  </div>
                ) : null,
              )}

              {hasText && !isLoading && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
                  <Tooltip title={t.copy}>
                    <Button
                      size="small"
                      type="text"
                      icon={<CopyOutlined />}
                      onClick={() => onCopy(msg)}
                      style={{ color: 'var(--text-muted)', fontSize: 12 }}
                    />
                  </Tooltip>
                  <Tooltip title={isLastAssistant ? t.regen : t.regenRollback}>
                    <Button
                      size="small"
                      type="text"
                      icon={<ReloadOutlined />}
                      onClick={() => onRegenerateAt(msgIdx)}
                      style={{ color: 'var(--text-muted)', fontSize: 12 }}
                    />
                  </Tooltip>
                </div>
              )}
            </div>
          );
        })}

        {isLoading && !hasPendingInterrupts && (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 12px',
              borderRadius: 10,
              background: 'rgba(59, 130, 246, 0.08)',
              border: '1px solid rgba(59, 130, 246, 0.2)',
              color: '#93c5fd',
              fontSize: 12.5,
              alignSelf: 'flex-start',
            }}
          >
            <LoadingOutlined />
            <span>{t.thinkingHint}</span>
          </div>
        )}
        <div ref={messageEndRef} />
      </div>
    </div>
  );
};
