import React, { useEffect, useMemo, useState } from 'react';
import { getGistToken } from '../utils/gistSync.js';
import { ClickableCount } from './FullDataTable.jsx';

// 高倍运算表独立页：号码基础池=排列三全部1000注号码（000至999），其上叠加和值尾至任意差八列用户可编辑输入框筛选（含下期预留行）
const COLS = ['期号', '开奖号', '号码基础池', '和值尾', '跨度', '百位', '十位', '个位', '任意合', '任意跨', '任意差'];
const EDIT_COLS = COLS.slice(3);
const COUNT_OPTIONS = [10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100, 150, 200, 300, 400, 500, 1000, 2000, 3000];
const NUMS_1000 = Array.from({ length: 1000 }, (_, n) => String(n).padStart(3, '0'));
const COL_ON_KEY = 'pl3_gaobeiColOn';
const SHOW_COUNT_KEY = 'pl3_gaobeiShowCount';

const safeGet = key => { try { return localStorage.getItem(key); } catch { return null; } };
const safeSet = (key, val) => { try { localStorage.setItem(key, val); } catch { return undefined; } };
const loadColOn = () => {
  const o = {};
  EDIT_COLS.forEach(c => { o[c] = true; });
  try {
    const saved = JSON.parse(safeGet(COL_ON_KEY) || 'null');
    if (saved && typeof saved === 'object') EDIT_COLS.forEach(c => { if (typeof saved[c] === 'boolean') o[c] = saved[c]; });
  } catch { return o; }
  return o;
};

const tdBase = { border: '1px solid #cfd8dc', padding: '2px 6px', textAlign: 'center', whiteSpace: 'nowrap', fontSize: 13 };
const inputStyle = { fontSize: 13, textAlign: 'center', padding: '1px 2px', border: '1px solid #cfd8dc', borderRadius: 2 };

const isZuSan = (d1, d2, d3) => (d1 === d2 || d2 === d3 || d1 === d3) && !(d1 === d2 && d2 === d3);

export default function GaoBeiPage({ fullData, accent, nextIssue, edits, setEdit, docTitle, onGistSync, gistSyncStatus }) {
  const total = (fullData || []).length;
  const [showCount, setShowCount] = useState(() => {
    const saved = safeGet(SHOW_COUNT_KEY);
    if (saved === 'all') return total;
    const n = Number(saved);
    return COUNT_OPTIONS.includes(n) ? n : 10;
  });
  // 每列独立开关：开启时该列输入框参与筛选号码基础池，关闭时该列不参与；开关与期数选择实时存 localStorage，刷新后恢复不回落默认
  const [colOn, setColOn] = useState(loadColOn);
  useEffect(() => {
    if (!docTitle) return undefined;
    const prev = document.title;
    document.title = docTitle;
    return () => { document.title = prev; };
  }, [docTitle]);
  const rows = useMemo(() => (fullData || []).slice(-showCount), [fullData, showCount]);

  const setEditSafe = (key, val) => { if (setEdit) setEdit(key, val); };

  // 输入列对错初验（统一底色：对绿错红，与号码基础池格同色系）：填入数字为允许值集合，开奖号对应值在其中为对
  const checkEditOk = (col, val, d1, d2, d3) => {
    const ds = new Set(val.split('').filter(c => c >= '0' && c <= '9'));
    if (ds.size === 0) return null;
    const sorted = [d1, d2, d3].sort((a, b) => a - b);
    switch (col) {
      case '和值尾': return ds.has(String((d1 + d2 + d3) % 10));
      case '跨度': return ds.has(String(sorted[2] - sorted[0]));
      case '百位': return ds.has(String(d1));
      case '十位': return ds.has(String(d2));
      case '个位': return ds.has(String(d3));
      case '任意合': return [(d1 + d2) % 10, (d1 + d3) % 10, (d2 + d3) % 10].some(x => ds.has(String(x)));
      case '任意跨':
      case '任意差': return [Math.abs(d1 - d2), Math.abs(d1 - d3), Math.abs(d2 - d3)].some(x => ds.has(String(x)));
      default: return null;
    }
  };

  const renderPoolTd = (issue, draw) => {
    const base = NUMS_1000;
    // 和值尾筛选：输入框数字为允许的和值尾（和值除以10的余数），仅保留基础池中尾数匹配的号码
    const hv = (colOn['和值尾'] && edits && edits[issue + '|和值尾']) || '';
    const digits = [...new Set(hv.split('').filter(c => c >= '0' && c <= '9'))];
    const hvPool = digits.length > 0
      ? base.filter(n => digits.includes(String((Number(n[0]) + Number(n[1]) + Number(n[2])) % 10)))
      : base;
    // 跨度筛选：输入框数字为保留的跨度（最大位减最小位），仅保留池内跨度匹配的号码
    const kd = (colOn['跨度'] && edits && edits[issue + '|跨度']) || '';
    const kdDigits = [...new Set(kd.split('').filter(c => c >= '0' && c <= '9'))];
    let pool = kdDigits.length > 0
      ? hvPool.filter(n => { const s = [Number(n[0]), Number(n[1]), Number(n[2])].sort((a, b) => a - b); return kdDigits.includes(String(s[2] - s[0])); })
      : hvPool;
    // 百位/十位/个位筛选：输入框数字为该位保留的数字，仅保留池内该位匹配的号码
    for (const [col, idx] of [['百位', 0], ['十位', 1], ['个位', 2]]) {
      const v = (colOn[col] && edits && edits[issue + '|' + col]) || '';
      const ds = [...new Set(v.split('').filter(c => c >= '0' && c <= '9'))];
      if (ds.length > 0) pool = pool.filter(n => ds.includes(n[idx]));
    }
    // 任意合筛选：输入框数字为保留的两两和尾（和超9取尾），三个和尾有一个命中即保留
    const rh = (colOn['任意合'] && edits && edits[issue + '|任意合']) || '';
    const rhDigits = [...new Set(rh.split('').filter(c => c >= '0' && c <= '9'))];
    if (rhDigits.length > 0) pool = pool.filter(n => {
      const a = Number(n[0]);
      const b = Number(n[1]);
      const c = Number(n[2]);
      return [(a + b) % 10, (a + c) % 10, (b + c) % 10].some(x => rhDigits.includes(String(x)));
    });
    // 任意跨/任意差筛选：两列同口径（两两差绝对值），两组输入各筛一道，三个差有一个命中即保留
    for (const col of ['任意跨', '任意差']) {
      const v = (colOn[col] && edits && edits[issue + '|' + col]) || '';
      const ds = [...new Set(v.split('').filter(c => c >= '0' && c <= '9'))];
      if (ds.length > 0) pool = pool.filter(n => {
        const a = Number(n[0]);
        const b = Number(n[1]);
        const c = Number(n[2]);
        return [Math.abs(a - b), Math.abs(a - c), Math.abs(b - c)].some(x => ds.includes(String(x)));
      });
    }
    const hit = draw ? pool.includes(draw) : null;
    return (
      <td style={{ ...tdBase, background: hit ? '#e8f5e9' : (hit === false ? '#ffebee' : '#f5f5f5') }}>
        <ClickableCount count={pool.length} hit={hit} numbers={pool} />
      </td>
    );
  };
  const renderEditTds = (issue, draw) => EDIT_COLS.map(c => {
    const key = issue + '|' + c;
    const val = (edits && edits[key]) || '';
    const ok = draw && val ? checkEditOk(c, val, +draw[0], +draw[1], +draw[2]) : null;
    const bg = ok === true ? '#e8f5e9' : (ok === false ? '#ffebee' : undefined);
    return (
      <td key={c} style={bg ? { ...tdBase, background: bg } : tdBase}>
        <input style={{ ...inputStyle, width: `calc(${Math.max(2, val.length)}ch + 6px)`, background: bg }} value={val} onChange={e => setEditSafe(key, e.target.value)} />
      </td>
    );
  });

  return (
    <div className="app" style={{ padding: '0 20px 24px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '14px 4px' }}>
        <span style={{ fontSize: 20, fontWeight: 800, color: accent || '#c0392b' }}>高倍运算表</span>
        <label style={{ fontSize: 14, color: '#333' }}>
          期数
          <select value={showCount} onChange={e => { const v = e.target.value; setShowCount(Number(v)); safeSet(SHOW_COUNT_KEY, Number(v) === total ? 'all' : v); }} style={{ marginLeft: 6, fontSize: 14, padding: '2px 6px' }}>
            {COUNT_OPTIONS.map(n => <option key={n} value={n}>{n}</option>)}
            <option value={total}>全部</option>
          </select>
        </label>
        <a href="./" style={{ fontSize: 13, color: '#1565c0' }}>返回首页</a>
        {onGistSync && (
          <button type="button" onClick={onGistSync} title={getGistToken() ? '点击同步数据' : '设置 GitHub Token 以启用跨设备同步'} style={{ marginLeft: 'auto', padding: '6px 14px', fontSize: 14, fontWeight: 700, cursor: 'pointer', border: '1px solid rgba(255,255,255,0.5)', borderRadius: 6, background: accent || '#c0392b', color: '#fff' }}>☁ Gist同步</button>
        )}
        {gistSyncStatus && <span style={{ fontSize: 13, fontWeight: 600, color: accent || '#c0392b' }}>{gistSyncStatus}</span>}
      </div>
      <table style={{ borderCollapse: 'collapse', alignSelf: 'flex-start', background: '#fff', fontSize: 13 }}>
        <thead>
          <tr>
            {COLS.map(c => (
              <th key={c} style={{ ...tdBase, background: '#e1f5fe', color: '#c62828', fontWeight: 700, padding: '4px 6px' }}>
                {EDIT_COLS.includes(c) ? (
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 3, cursor: 'pointer' }}>
                    <input type="checkbox" checked={colOn[c]} onChange={() => { const next = { ...colOn, [c]: !colOn[c] }; setColOn(next); safeSet(COL_ON_KEY, JSON.stringify(next)); }} title="关闭时该列输入框不参与组号" style={{ margin: 0 }} />
                    {c}
                  </label>
                ) : c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(item => {
            const draw = '' + item.d1 + item.d2 + item.d3;
            return (
              <tr key={item.issue}>
                <td style={{ ...tdBase, fontWeight: 700 }}>{item.issue}</td>
                <td style={{ ...tdBase, fontWeight: 700, color: isZuSan(item.d1, item.d2, item.d3) ? '#c62828' : undefined }}>{draw}</td>
                {renderPoolTd(item.issue, draw)}
                {renderEditTds(item.issue, draw)}
              </tr>
            );
          })}
          {nextIssue && (
            <tr key={nextIssue}>
              <td style={{ ...tdBase, fontWeight: 700 }}>{nextIssue}</td>
              <td style={{ ...tdBase, fontWeight: 700, color: '#999' }}>-</td>
              {renderPoolTd(nextIssue, null)}
              {renderEditTds(nextIssue, null)}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
