import { useMemo, useState } from 'react';
import { parseDecompGroups, computeErrorCount } from '../utils/decompRongCuo.js';
import { parseDuanZuGroups, computeDuanZuErrorCount } from '../utils/duanZuRongCuo.js';

// 研究页：近150期，每期一行，列出正式页面已有的分解/断组数据及当期开奖号的容错数值（只读）

const ISSUE_COUNT = 150;

const TEXT_FIELDS = [
  { key: 'zq', title: '智取分解' },
  { key: 'bz', title: '博众分解' },
  { key: 'dzq', title: '智取断组' },
  { key: 'dbz', title: '博众断组' },
];

const ERR_FIELDS = [
  { key: 'zqErr', title: '智取分解容错' },
  { key: 'bzErr', title: '博众分解容错' },
  { key: 'dzqErr', title: '智取断组容错' },
  { key: 'dbzErr', title: '博众断组容错' },
];

const cell = { border: '1px solid #ddd', padding: '5px 8px', fontSize: 13, textAlign: 'center', whiteSpace: 'nowrap' };

function buildRows(fullData, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts) {
  return fullData.slice(-ISSUE_COUNT).reverse().map(rec => {
    const digits = [rec.d1, rec.d2, rec.d3];
    const zqText = decompTexts[rec.issue] || '';
    const bzText = bozhongTexts[rec.issue] || '';
    const dzqText = duanZuZQTexts[rec.issue] || '';
    const dbzText = duanZuBZTexts[rec.issue] || '';
    const zq = parseDecompGroups(zqText);
    const bz = parseDecompGroups(bzText);
    const dzq = parseDuanZuGroups(dzqText);
    const dbz = parseDuanZuGroups(dbzText);
    return {
      issue: rec.issue, digits,
      zqText, bzText, dzqText, dbzText,
      zqCount: zq.length, bzCount: bz.length, dzqCount: dzq.length, dbzCount: dbz.length,
      zqErr: zq.length ? computeErrorCount(digits, zq) : null,
      bzErr: bz.length ? computeErrorCount(digits, bz) : null,
      dzqErr: dzq.length ? computeDuanZuErrorCount(digits, dzq) : null,
      dbzErr: dbz.length ? computeDuanZuErrorCount(digits, dbz) : null,
    };
  });
}

function StatBlock({ title, rows, errKey, accent }) {
  const total = rows.filter(r => r[errKey] !== null).length;
  const dist = {};
  for (const r of rows) {
    if (r[errKey] === null) continue;
    dist[r[errKey]] = (dist[r[errKey]] || 0) + 1;
  }
  const values = Object.keys(dist).map(Number).sort((a, b) => a - b);
  return (
    <div style={{ border: '1px solid #ddd', borderRadius: 8, padding: '8px 12px', minWidth: 200, background: '#fff' }}>
      <div style={{ fontSize: 15, fontWeight: 800, color: accent, marginBottom: 4 }}>{title}</div>
      <div style={{ fontSize: 13, color: '#555' }}>有数据 {total} 期 / 共 {rows.length} 期</div>
      {total > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
          {values.map(v => (
            <span key={v} style={{ fontSize: 13, background: v === 0 ? '#e8f5e9' : '#f5f5f5', color: '#222', border: '1px solid #e0e0e0', borderRadius: 4, padding: '1px 7px' }}>
              容错{v}：{dist[v]}期
            </span>
          ))}
        </div>
      )}
      <div style={{ fontSize: 12, color: '#888', marginTop: 4 }}>无数据 {rows.length - total} 期</div>
    </div>
  );
}

function TextCell({ text, count }) {
  const [open, setOpen] = useState(false);
  if (!text) return <td style={cell}>&mdash;</td>;
  return (
    <td style={{ ...cell, whiteSpace: 'normal', verticalAlign: 'top' }}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        style={{ cursor: 'pointer', border: '1px solid #bbb', borderRadius: 4, background: '#fff', padding: '1px 8px', fontSize: 13, color: '#1565c0' }}
      >
        {count} 组 {open ? '▲' : '▼'}
      </button>
      {open && <pre style={{ margin: '6px 0 0', fontSize: 13, lineHeight: 1.4, textAlign: 'left', fontFamily: 'Consolas, monospace' }}>{text}</pre>}
    </td>
  );
}

export default function ResearchView({ fullData, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts, accent }) {
  const rows = useMemo(
    () => buildRows(fullData, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts),
    [fullData, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts],
  );

  const th = { ...cell, background: accent, color: '#fff', fontWeight: 700, position: 'sticky', top: 0, zIndex: 2 };

  return (
    <div style={{ minHeight: '100vh', background: '#f5f7fa', padding: 10, boxSizing: 'border-box' }}>
      <div style={{ fontSize: 18, fontWeight: 900, color: accent, marginBottom: 4 }}>近{ISSUE_COUNT}期数据研究</div>
      <div style={{ fontSize: 13, color: '#555', marginBottom: 10 }}>
        分解、断组数据取自正式页面已录入的期；未录入的期显示 &mdash;，不计入统计
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
        {ERR_FIELDS.map((f, i) => (
          <StatBlock key={f.key} title={f.title} rows={rows} errKey={f.key} accent={accent} />
        ))}
      </div>
      <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 190px)', border: '1px solid #ddd', background: '#fff' }}>
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <th style={{ ...th, position: 'sticky', left: 0, zIndex: 3 }}>期号</th>
              <th style={th}>开奖号</th>
              {TEXT_FIELDS.map(f => <th key={f.key} style={th}>{f.title}</th>)}
              {ERR_FIELDS.map(f => <th key={f.key} style={th}>{f.title}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.issue}>
                <td style={{ ...cell, position: 'sticky', left: 0, background: '#fff', fontWeight: 700 }}>{r.issue}</td>
                <td style={{ ...cell, fontWeight: 700 }}>{r.digits.join(' ')}</td>
                <TextCell text={r.zqText} count={r.zqCount} />
                <TextCell text={r.bzText} count={r.bzCount} />
                <TextCell text={r.dzqText} count={r.dzqCount} />
                <TextCell text={r.dbzText} count={r.dbzCount} />
                {ERR_FIELDS.map(f => (
                  <td key={f.key} style={{ ...cell, fontWeight: 700, color: r[f.key] === 0 ? '#2e7d32' : '#222' }}>
                    {r[f.key] === null ? '—' : r[f.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
