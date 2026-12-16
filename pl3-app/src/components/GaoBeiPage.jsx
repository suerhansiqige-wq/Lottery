import React, { useMemo, useState } from 'react';
import { createShaChain } from '../utils/shaChain.js';

// 高倍运算表独立页：号码基础池=复刻页五筛列同口径筛链；和值尾至任意差八列为用户可编辑输入框
const COLS = ['期号', '开奖号', '号码基础池', '和值尾', '跨度', '百位', '十位', '个位', '任意合', '任意跨', '任意差'];
const EDIT_COLS = COLS.slice(3);
const COUNT_OPTIONS = [10, 30, 50, 100, 500, 1000];

const tdBase = { border: '1px solid #cfd8dc', padding: '2px 6px', textAlign: 'center', whiteSpace: 'nowrap', fontSize: 13 };
const inputStyle = { width: 56, fontSize: 13, textAlign: 'center', padding: '1px 2px', border: '1px solid #cfd8dc', borderRadius: 2 };

export default function GaoBeiPage({ fullData, accent, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts }) {
  const [showCount, setShowCount] = useState(100);
  const [edits, setEdits] = useState({});
  const total = (fullData || []).length;
  const rows = useMemo(() => (fullData || []).slice(-showCount), [fullData, showCount]);
  const chain = useMemo(
    () => createShaChain({ fullData, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts }),
    [fullData, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts]
  );

  const copyPool = (numbers) => {
    const text = numbers.join(' ');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text);
  };
  const setEdit = (key, val) => setEdits(prev => ({ ...prev, [key]: val }));

  return (
    <div className="app" style={{ padding: '0 20px 24px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '14px 4px' }}>
        <span style={{ fontSize: 20, fontWeight: 800, color: accent || '#c0392b' }}>高倍运算表</span>
        <label style={{ fontSize: 14, color: '#333' }}>
          期数
          <select value={showCount} onChange={e => setShowCount(Number(e.target.value))} style={{ marginLeft: 6, fontSize: 14, padding: '2px 6px' }}>
            {COUNT_OPTIONS.map(n => <option key={n} value={n}>{n}</option>)}
            <option value={total}>全部</option>
          </select>
        </label>
        <a href="./" style={{ fontSize: 13, color: '#1565c0' }}>返回首页</a>
      </div>
      <table style={{ borderCollapse: 'collapse', width: '100%', background: '#fff', fontSize: 13 }}>
        <thead>
          <tr>
            {COLS.map(c => (
              <th key={c} style={{ ...tdBase, background: '#e1f5fe', color: '#c62828', fontWeight: 700, padding: '4px 6px' }}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(item => {
            const pool = chain.computeWuShaiNumbers(item.issue);
            return (
              <tr key={item.issue}>
                <td style={{ ...tdBase, fontWeight: 700 }}>{item.issue}</td>
                <td style={{ ...tdBase, fontWeight: 700 }}>{'' + item.d1 + item.d2 + item.d3}</td>
                <td
                  style={{ ...tdBase, cursor: 'pointer', color: pool.length ? '#1565c0' : '#999' }}
                  title="点击复制号码基础池全部号码"
                  onClick={() => copyPool(pool)}
                >
                  {pool.length}
                </td>
                {EDIT_COLS.map(c => {
                  const key = item.issue + '|' + c;
                  return (
                    <td key={c} style={tdBase}>
                      <input style={inputStyle} value={edits[key] || ''} onChange={e => setEdit(key, e.target.value)} />
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
