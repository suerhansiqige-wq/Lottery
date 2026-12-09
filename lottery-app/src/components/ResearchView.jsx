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

  // 每项容错一种颜色，整行同色系
  const ROW_COLORS = { zqErr: '#e53935', bzErr: '#8e24aa', dzqErr: '#00897b', dbzErr: '#3949ab' };
  const alpha = (hex, a) => {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  };
  const raised = 'inset 0 1px 0 rgba(255, 255, 255, .32), 0 2px 3px rgba(0, 0, 0, .18)';
  const valueColW = 58;

  const th = {
    ...cell, color: '#fff', fontWeight: 700, padding: '9px 4px', fontSize: 14,
    background: `linear-gradient(180deg, rgba(255, 255, 255, .28), rgba(255, 255, 255, 0)), ${accent}`,
    boxShadow: raised, textShadow: '0 1px 1px rgba(0, 0, 0, .3)',
  };
  const side = {
    ...cell, background: 'linear-gradient(180deg, #ffffff, #e9eef4)', fontWeight: 700, boxShadow: 'inset 0 1px 0 #fff',
  };

  return (
    <div style={{ border: '1px solid #d5dbe2', borderRadius: 10, overflow: 'auto', background: '#fff', marginBottom: 14, boxShadow: '0 6px 18px rgba(0, 0, 0, .10)' }}>
      <table style={{ borderCollapse: 'collapse', width: '100%', tableLayout: 'fixed', minWidth: 136 + values.length * valueColW + 196 }}>
        <colgroup>
          <col style={{ width: 136 }} />
          {values.map(v => <col key={v} style={{ width: valueColW }} />)}
          <col style={{ width: 98 }} />
          <col style={{ width: 98 }} />
        </colgroup>
        <thead>
          <tr>
            <th style={{ ...th, textAlign: 'left', paddingLeft: 14 }}>项目</th>
            {values.map(v => <th key={v} style={th}>容错{v}</th>)}
            <th style={th}>有数据期数</th>
            <th style={th}>无数据期数</th>
          </tr>
        </thead>
        <tbody>
          {cols.map(c => {
            const color = ROW_COLORS[c.key];
            return (
              <tr key={c.key}>
                <td style={{
                  ...cell, textAlign: 'left', paddingLeft: 14, color: '#fff', fontWeight: 700, fontSize: 14,
                  background: `linear-gradient(180deg, rgba(255, 255, 255, .28), rgba(255, 255, 255, 0)), ${color}`,
                  boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, .32), inset 0 -2px 3px rgba(0, 0, 0, .18)',
                  textShadow: '0 1px 1px rgba(0, 0, 0, .3)',
                }}>{c.title}</td>
                {values.map(v => {
                  const n = c.dist[v];
                  const isMax = n && n === c.max;
                  return (
                    <td key={v} style={{
                      ...cell,
                      border: `1px solid ${alpha(color, isMax ? 0.55 : 0.28)}`,
                      background: isMax
                        ? `linear-gradient(180deg, rgba(255, 255, 255, .28), rgba(255, 255, 255, 0)), ${color}`
                        : `linear-gradient(180deg, #ffffff, ${alpha(color, 0.08)})`,
                      boxShadow: isMax ? raised : 'inset 0 1px 0 #fff',
                    }}>
                      {n ? (
                        <>
                          <div style={{ fontSize: 15, fontWeight: 700, color: isMax ? '#fff' : color, textShadow: isMax ? '0 1px 1px rgba(0, 0, 0, .3)' : 'none' }}>{n}期</div>
                          <div style={{ fontSize: 12, marginTop: 1, color: isMax ? 'rgba(255, 255, 255, .88)' : '#7a828c' }}>{pct(n, c.total)}</div>
                        </>
                      ) : (
                        <span style={{ color: '#c0c6cd' }}>&mdash;</span>
                      )}
                    </td>
                  );
                })}
                <td style={side}>{c.total}期</td>
                <td style={{ ...side, color: '#5f6772' }}>{rows.length - c.total}期</td>
              </tr>
            );
          })}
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
        下表是当期开奖号在四项数据下的容错数值分布：每格上方是该容错数值的期数，下方是它占该项有数据期数的百分比，每行一种颜色，数值最大的格子用该行颜色的实心底显示。
        容错数值按正式页面已录入的期计算，未录入的期不计入统计
      </div>
      <SummaryTable rows={rows} accent={accent} />
      <div style={{ fontSize: 14, fontWeight: 800, color: '#333', marginBottom: 6 }}>各期开奖号容错数值</div>
      <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 190px)', border: '1px solid #e3e7ec', borderRadius: 10, background: '#fff' }}>
        <table style={{ borderCollapse: 'collapse', width: '100%', tableLayout: 'fixed' }}>
          <colgroup>
            <col style={{ width: 88 }} />
            <col style={{ width: 88 }} />
            <col />
            <col />
            <col />
            <col />
          </colgroup>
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
                <td style={{ ...cell, fontWeight: 700, color: new Set(r.digits).size === 3 ? '#222' : '#c62828' }}>{r.digits.join(' ')}</td>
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
