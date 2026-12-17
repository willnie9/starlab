import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';

// 全局未捕获错误防御性展示
window.onerror = (message, _source, _lineno, _colno, error) => {
  console.error('[Global Error]', message, error);
  const root = document.getElementById('root');
  if (root && (!root.innerHTML || root.innerHTML.trim() === '')) {
    root.innerHTML = `
      <div style="padding: 24px; color: #ff4d4f; background: #141414; height: 100vh; font-family: sans-serif;">
        <h2 style="color: #ff4d4f; margin-bottom: 12px;">⚠️ 应用启动失败 (Global Error)</h2>
        <div style="background: #1f1f1f; padding: 12px; border-radius: 6px; border: 1px solid #333; color: #eee; font-family: monospace; font-size: 13px;">
          ${message}
          <pre style="margin-top: 10px; color: #aaa;">${error?.stack || ''}</pre>
        </div>
      </div>
    `;
  }
};

window.addEventListener('unhandledrejection', (event) => {
  console.error('[Unhandled Rejection]', event.reason);
});

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean; error: any }> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }

  componentDidCatch(error: any, errorInfo: any) {
    console.error('[React Error Boundary]', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 24, color: '#ff4d4f', background: '#141414', height: '100vh', fontFamily: 'sans-serif' }}>
          <h2 style={{ color: '#ff4d4f', marginBottom: 12 }}>⚠️ 界面渲染异常 (React Render Error)</h2>
          <div style={{ background: '#1f1f1f', padding: 12, borderRadius: 6, border: '1px solid #333', color: '#eee', fontFamily: 'monospace', fontSize: 13 }}>
            {this.state.error?.message || '未知错误'}
            <pre style={{ marginTop: 10, color: '#aaa', whiteSpace: 'pre-wrap' }}>{this.state.error?.stack || ''}</pre>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
