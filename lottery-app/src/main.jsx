import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './styles/global.css'

// 渲染错误兜底：任何组件抛错时显示恢复指引，避免整页白屏
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }
  static getDerivedStateFromError(error) {
    return { error }
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 40, fontFamily: 'sans-serif', maxWidth: 720, margin: '0 auto' }}>
          <h2 style={{ color: '#e53935' }}>页面渲染出错</h2>
          <p style={{ color: '#555', wordBreak: 'break-all' }}>错误信息：{String((this.state.error && this.state.error.message) || this.state.error)}</p>
          <p>请先刷新页面重试；如果反复出现，可在浏览器本站数据（localStorage）中清除对应存储后再刷新。</p>
          <button
            onClick={() => window.location.reload()}
            style={{ padding: '8px 24px', fontSize: 14, cursor: 'pointer', border: '1px solid #1976d2', borderRadius: 4, background: '#1976d2', color: '#fff' }}
          >
            刷新页面
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
)
