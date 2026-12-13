import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './styles/global.css'

// 静态托管顶层直开应用路径时自动回根首页外壳，地址栏只留根地址；研究页（view=yanjiu）与复刻页（view=tablepage）允许直开
const __topView = new URLSearchParams(window.location.search).get('view');
if (import.meta.env.PROD && !window.lotteryAPI && window.top === window.self
  && __topView !== 'yanjiu' && __topView !== 'tablepage') {
  window.location.replace('../')
} else {
  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  )
}
