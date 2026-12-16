import React, { useMemo, useState } from 'react';

// 高倍运算表独立页：表头按用户图给定；号码基础池及之后各列的运算口径待后续步骤给出，先以 - 占位
const COLS = ['期号', '开奖号', '号码基础池', '和值尾', '跨度', '百位', '十位', '个位', '任意合', '任意跨', '任意差'];
const PENDING_COLS = COLS.slice(2);
const COUNT_OPTIONS = [10, 30, 50, 100, 500, 1000];

const tdBase = { border: '1px solid #cfd8dc', padding: '4px 8px', textAlign: 'center', whiteSpace: 'nowrap' };

export default function GaoBeiPage({ fullData, accent }) {
  const [showCount, setShowCount] = useState(50);
  const total = (fullData || []).length;
  const rows = useMemo(() => (fullData || []).slice(-showCount), [fullData, showCount]);
  return (
    <div className="app" style={{ padding: '0 20px 24px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '14px 4px' }}>
        <span style={{ fontSize: 20, fontWeight: 800, color: accent || '#1565c0' }}>高倍运算表</span>
        <label style={{ fontSize: 14, color: '#333' }}>
          期数
          <select value={showCount} onChange={e => setShowCount(Number(e.target.value))} style={{ marginLeft: 6, fontSize: 14, padding: '2px 6px' }}>
            {COUNT_OPTIONS.map(n => <option key={n} value={n}>{n}</option>)}
            <option value={total}>全部</option>
          </select>
        </label>
        <a href="./" style={{ fontSize: 13, color: '#1565c0' }}>返回首页</a>
      </div>
      <table style={{ borderCollapse: 'collapse', width: '100%', background: '#fff', fontSize: 14 }}>
        <thead>
          <tr>
            {COLS.map(c => (
              <th key={c} style={{ ...tdBase, background: '#e1f5fe', color: '#c62828', fontWeight: 700, padding: '6px 8px' }}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(item => (
            <tr key={item.issue}>
              <td style={tdBase}>{item.issue}</td>
              <td style={tdBase}>{'' + item.d1 + item.d2 + item.d3}</td>
              {PENDING_COLS.map(c => <td key={c} style={{ ...tdBase, color: '#999' }}>-</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
