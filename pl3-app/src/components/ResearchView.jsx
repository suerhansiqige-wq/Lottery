import { useMemo } from 'react';
import { parseDecompGroups, computeErrorCount } from '../utils/decompRongCuo.js';
import { parseDuanZuGroups, computeDuanZuErrorCount } from '../utils/duanZuRongCuo.js';

// 研究页：近150期，每期一行，列出正式页面已有数据下当期开奖号的四项容错数值（只读）

const ISSUE_COUNT = 150;

const ERR_FIELDS = [
  { key: 'zqErr', title: '智取分解容错' },
  { key: 'bzErr', title: '博众分解容错' },
  { key: 'dzqErr', title: '智取断组容错' },
  { key: 'dbzErr', title: '博众断组容错' },
];

const cell = { border: '1px solid #e3e7ec', padding: '5px 8px', fontSize: 13, textAlign: 'center', whiteSpace: 'nowrap' };

function buildRows(fullData, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts) {
  return fullData.slice(-ISSUE_COUNT).reverse().map(rec => {
    const digits = [rec.d1, rec.d2, rec.d3];
    const zq = parseDecompGroups(decompTexts[rec.issue] || '');
    const bz = parseDecompGroups(bozhongTexts[rec.issue] || '');
    const dzq = parseDuanZuGroups(duanZuZQTexts[rec.issue] || '');
    const dbz = parseDuanZuGroups(duanZuBZTexts[rec.issue] || '');
    return {
      issue: rec.issue, digits,
      zqErr: zq.length ? computeErrorCount(digits, zq) : null,
      bzErr: bz.length ? computeErrorCount(digits, bz) : null,
      dzqErr: dzq.length ? computeDuanZuErrorCount(digits, dzq) : null,
      dbzErr: dbz.length ? computeDuanZuErrorCount(digits, dbz) : null,
    };
  });
}

function SummaryTable({ rows, accent }) {
  const cols = ERR_FIELDS.map(f => {
    const dist = {};
    let total = 0;
    for (const r of rows) {
      const v = r[f.key];
      if (v === null) continue;
      total++;
      dist[v] = (dist[v] || 0) + 1;
    }
    return { ...f, dist, total, max: Math.max(0, ...Object.values(dist)) };
  });
  const valueSet = {};
  for (const c of cols) for (const k of Object.keys(c.dist)) valueSet[k] = true;
  const values = Object.keys(valueSet).map(Number).sort((a, b) => a - b);
  const pct = (n, total) => (total ? `${Math.round((n / total) * 100)}%` : '—');

  const th = { ...cell, background: accent, color: '#fff', fontWeight: 700, padding: '9px 8px', fontSize: 14 };
  const label = { ...cell, fontWeight: 700, color: '#333', background: '#f7f9fb' };
  const rowStyle = i => ({ background: i % 2 === 1 ? '#fafbfc' : '#fff' });

  return (
    <div style={{ border: '1px solid #e3e7ec', borderRadius: 10, overflow: 'hidden', background: '#fff', marginBottom: 14 }}>
      <table style={{ borderCollapse: 'collapse', width: '100%', tableLayout: 'fixed' }}>
        <thead>
          <tr>
            <th style={{ ...th, textAlign: 'left', paddingLeft: 16 }}>容错数值</th>
            {cols.map(c => <th key={c.key} style={th}>{c.title}</th>)}
          </tr>
        </thead>
        <tbody>
          {values.map((v, i) => (
            <tr key={v} style={rowStyle(i)}>
              <td style={label}>
                <span style={{ display: 'inline-block', padding: '1px 10px', borderRadius: 999, background: v === 0 ? '#e8f5e9' : '#eef1f4', color: v === 0 ? '#2e7d32' : '#333' }}>
                  容错{v}
                </span>
              </td>
              {cols.map(c => {
                const n = c.dist[v];
                return (
                  <td key={c.key} style={cell}>
                    {n ? (
                      <>
                        <span style={{ fontSize: 15, fontWeight: 700, color: n === c.max ? accent : '#222' }}>{n}期</span>
                        <div style={{ fontSize: 12, color: '#888', marginTop: 1 }}>{pct(n, c.total)}</div>
                      </>
                    ) : (
                      <span style={{ color: '#bbb' }}>&mdash;</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
          <tr style={{ background: '#f0f4f8' }}>
            <td style={{ ...label, background: '#f0f4f8' }}>有数据的期数</td>
            {cols.map(c => (
              <td key={c.key} style={{ ...cell, background: '#f0f4f8', fontWeight: 700 }}>{c.total}期</td>
            ))}
          </tr>
          <tr style={{ background: '#f0f4f8' }}>
            <td style={{ ...label, background: '#f0f4f8', borderBottom: 0 }}>无数据的期数</td>
            {cols.map(c => (
              <td key={c.key} style={{ ...cell, background: '#f0f4f8', color: '#777', borderBottom: 0 }}>{rows.length - c.total}期</td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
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
        下表是当期开奖号在四项数据下的容错数值分布：每格上方是该容错数值的期数，下方是它占该项有数据期数的百分比，每列数值最大的格子用彩色标出。
        容错数值按正式页面已录入的期计算，未录入的期不计入统计
      </div>
      <SummaryTable rows={rows} accent={accent} />
      <div style={{ fontSize: 14, fontWeight: 800, color: '#333', marginBottom: 6 }}>各期开奖号容错数值</div>
      <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 190px)', border: '1px solid #e3e7ec', borderRadius: 10, background: '#fff' }}>
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <th style={th}>期号</th>
              <th style={th}>开奖号</th>
              {ERR_FIELDS.map(f => <th key={f.key} style={th}>{f.title}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.issue} style={{ background: i % 2 === 1 ? '#fafbfc' : '#fff' }}>
                <td style={{ ...cell, fontWeight: 700 }}>{r.issue}</td>
                <td style={{ ...cell, fontWeight: 700 }}>{r.digits.join(' ')}</td>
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
