import { useMemo, useState } from 'react';
import { parseDecompGroups, computeErrorCount, computeRongCuo } from '../utils/decompRongCuo.js';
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

const RC_LEVEL = 9;
const LOOKBACK = 3;

// 某期分解文本的「容错9」号码集合（全部1000注直选）；该期无分解数据时返回 null
function rongCuoSet(text) {
  const groups = parseDecompGroups(text || '');
  if (groups.length === 0) return null;
  return new Set(computeRongCuo(groups).levels.find(l => l.level === RC_LEVEL).numbers);
}

// 每期：当期与它前面 LOOKBACK 期共（LOOKBACK+1）期 × 智取/博众两组容错9号码取交集
function buildKillVerify(fullData, decompTexts, bozhongTexts) {
  const pool = fullData.slice(-(ISSUE_COUNT + LOOKBACK));
  const out = [];
  for (let i = LOOKBACK; i < pool.length; i++) {
    const rec = pool[i];
    let sets = [];
    for (let j = 0; j <= LOOKBACK; j++) {
      const issue = pool[i - j].issue;
      const a = rongCuoSet(decompTexts[issue]);
      const b = rongCuoSet(bozhongTexts[issue]);
      if (!a || !b) { sets = null; break; }
      sets.push(a, b);
    }
    if (!sets) continue;
    const kept = [...sets[0]].filter(n => sets.every(s => s.has(n)));
    const draw = rec.d1 + '' + rec.d2 + '' + rec.d3;
    out.push({ issue: rec.issue, digits: [rec.d1, rec.d2, rec.d3], kept: kept.length, hit: kept.includes(draw) });
  }
  return out.reverse();
}

function KillVerify({ fullData, decompTexts, bozhongTexts, accent }) {
  const list = useMemo(
    () => buildKillVerify(fullData, decompTexts, bozhongTexts),
    [fullData, decompTexts, bozhongTexts],
  );
  const total = list.length;
  const hit = list.filter(r => r.hit).length;
  const killed = total - hit;
  const avgKept = total ? Math.round(list.reduce((s, r) => s + r.kept, 0) / total) : 0;
  const pct = n => (total ? `${Math.round((n / total) * 100)}%` : '—');
  const latest = list[0];
  const th = { ...cell, background: accent, color: '#fff', fontWeight: 700 };
  const box = { flex: 1, minWidth: 150, border: '1px solid #e3e7ec', borderRadius: 8, padding: '8px 12px', background: '#fff' };

  return (
    <div style={{ border: '1px solid #e3e7ec', borderRadius: 10, background: '#fff', padding: 12, marginBottom: 14, boxShadow: '0 4px 14px rgba(0, 0, 0, .08)' }}>
      <div style={{ fontSize: 16, fontWeight: 900, color: accent, marginBottom: 4 }}>容错{RC_LEVEL}交集杀号验证</div>
      <div style={{ fontSize: 13, color: '#555', marginBottom: 10 }}>
        规则：取当期和它前面{LOOKBACK}期共{LOOKBACK + 1}期，每期的智取分解容错{RC_LEVEL}号码与博众分解容错{RC_LEVEL}号码，合计{(LOOKBACK + 1) * 2}组号码取交集，交集内的号码保留，其余杀掉。
        开奖号不在保留号码内记为「杀对」，在保留号码内记为「命中」。
      </div>
      {total === 0 ? (
        <div style={{ fontSize: 14, color: '#777', padding: '8px 0' }}>
          暂无可验证的期：需要当期和它前面{LOOKBACK}期都有智取分解、博众分解数据
        </div>
      ) : (
        <>
          {latest && (
            <div style={{ fontSize: 15, fontWeight: 800, color: '#333', background: '#f3f6f9', borderRadius: 8, padding: '8px 12px', marginBottom: 10 }}>
              最新开奖期 {latest.issue}：开奖号 {latest.digits.join(' ')}，保留 {latest.kept} 注，
              <span style={{ color: latest.hit ? '#c62828' : '#2e7d32' }}>{latest.hit ? '开奖号在保留号码内（命中）' : '开奖号不在保留号码内（杀对）'}</span>
            </div>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
            <div style={box}>
              <div style={{ fontSize: 13, color: '#555' }}>可验证期数</div>
              <div style={{ fontSize: 18, fontWeight: 800, color: '#222' }}>{total}期</div>
            </div>
            <div style={box}>
              <div style={{ fontSize: 13, color: '#555' }}>杀对（开奖号被杀掉）</div>
              <div style={{ fontSize: 18, fontWeight: 800, color: '#2e7d32' }}>{killed}期 <span style={{ fontSize: 14 }}>{pct(killed)}</span></div>
            </div>
            <div style={box}>
              <div style={{ fontSize: 13, color: '#555' }}>命中（开奖号被保留）</div>
              <div style={{ fontSize: 18, fontWeight: 800, color: '#c62828' }}>{hit}期 <span style={{ fontSize: 14 }}>{pct(hit)}</span></div>
            </div>
            <div style={box}>
              <div style={{ fontSize: 13, color: '#555' }}>平均每期保留注数</div>
              <div style={{ fontSize: 18, fontWeight: 800, color: '#222' }}>{avgKept}注</div>
            </div>
          </div>
          <div style={{ overflow: 'auto', maxHeight: 320, border: '1px solid #e3e7ec', borderRadius: 8 }}>
            <table style={{ borderCollapse: 'collapse', width: '100%', tableLayout: 'fixed' }}>
              <thead>
                <tr>
                  <th style={{ ...th, position: 'sticky', top: 0 }}>期号</th>
                  <th style={{ ...th, position: 'sticky', top: 0 }}>开奖号</th>
                  <th style={{ ...th, position: 'sticky', top: 0 }}>保留注数</th>
                  <th style={{ ...th, position: 'sticky', top: 0 }}>结果</th>
                </tr>
              </thead>
              <tbody>
                {list.map((r, i) => (
                  <tr key={r.issue} style={{ background: i % 2 === 1 ? '#fafbfc' : '#fff' }}>
                    <td style={{ ...cell, fontWeight: 700 }}>{r.issue}</td>
                    <td style={{ ...cell, fontWeight: 700, color: new Set(r.digits).size === 3 ? '#222' : '#c62828' }}>{r.digits.join(' ')}</td>
                    <td style={cell}>{r.kept}注</td>
                    <td style={{ ...cell, fontWeight: 700, color: r.hit ? '#c62828' : '#2e7d32' }}>{r.hit ? '命中' : '杀对'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

// 某期分解文本的「容错high减去容错low」差集号码（仅组六形态，组三不参与分解）；该期无分解数据时返回 null
function diffSet(text, high, low) {
  const groups = parseDecompGroups(text || '');
  if (groups.length === 0) return null;
  const levels = computeRongCuo(groups).levels;
  const hi = levels.find(l => l.level === high);
  const lo = levels.find(l => l.level === low);
  if (!hi || !lo) return null;
  const loSet = new Set(lo.numbers);
  const isZuLiu = n => new Set(n.split('')).size === 3;
  return new Set(hi.numbers.filter(n => isZuLiu(n) && !loSet.has(n)));
}

// 每期：（智取容错high−智取容错low）与（博众容错high−博众容错low）两差集的交集 = 当期杀号
function buildDiffKillVerify(fullData, decompTexts, bozhongTexts, high, low) {
  const out = [];
  for (const rec of fullData.slice(-ISSUE_COUNT)) {
    const a = diffSet(decompTexts[rec.issue], high, low);
    const b = diffSet(bozhongTexts[rec.issue], high, low);
    if (!a || !b) continue;
    const kill = [...a].filter(n => b.has(n));
    const draw = rec.d1 + '' + rec.d2 + '' + rec.d3;
    out.push({ issue: rec.issue, digits: [rec.d1, rec.d2, rec.d3], killed: kill.length, kill, inKill: kill.includes(draw) });
  }
  return out.reverse();
}

// 复制按钮：复制杀号，点击后变 ✓（与分解容错面板 CopyBtn 同套回退逻辑）；compact 用于表格行内
function CopyKillBtn({ text, compact = false }) {
  const [done, setDone] = useState(false);
  const fallbackCopy = (finish) => {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch { /* 忽略 */ }
    document.body.removeChild(ta); finish();
  };
  const copy = () => {
    const finish = () => setDone(true);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(finish).catch(() => fallbackCopy(finish));
    } else {
      fallbackCopy(finish);
    }
  };
  return (
    <button
      onClick={copy}
      disabled={!text}
      style={{
        marginLeft: compact ? 0 : 10, fontSize: compact ? 11 : 12, fontWeight: 700,
        padding: compact ? '1px 6px' : '3px 10px',
        cursor: text ? 'pointer' : 'default', border: 'none', borderRadius: 6, verticalAlign: 'middle',
        background: done ? 'linear-gradient(135deg, #43a047, #2e7d32)' : 'linear-gradient(135deg, #26c6da, #00838f)',
        color: '#fff',
      }}
    >
      {done ? (compact ? '✓' : '✓ 已复制') : '复制杀号'}
    </button>
  );
}

function DiffKillVerify({ fullData, decompTexts, bozhongTexts, accent, high, low }) {
  const list = useMemo(
    () => buildDiffKillVerify(fullData, decompTexts, bozhongTexts, high, low),
    [fullData, decompTexts, bozhongTexts, high, low],
  );
  const total = list.length;
  const wrong = list.filter(r => r.inKill).length;
  const right = total - wrong;
  const avgKilled = total ? Math.round(list.reduce((s, r) => s + r.killed, 0) / total) : 0;
  const pct = n => (total ? `${Math.round((n / total) * 100)}%` : '—');
  const latest = list[0];
  const th = { ...cell, background: accent, color: '#fff', fontWeight: 700 };
  const box = { flex: 1, minWidth: 150, border: '1px solid #e3e7ec', borderRadius: 8, padding: '8px 12px', background: '#fff' };

  return (
    <div style={{ border: '1px solid #e3e7ec', borderRadius: 10, background: '#fff', padding: 12, marginBottom: 14, boxShadow: '0 4px 14px rgba(0, 0, 0, .08)' }}>
      <div style={{ fontSize: 16, fontWeight: 900, color: accent, marginBottom: 4 }}>容错{high}减容错{low}差集交集杀号验证</div>
      <div style={{ fontSize: 13, color: '#555', marginBottom: 10 }}>
        规则：只对组六形态号码做分解（组三号码不参与）。当期智取分解容错{high}号码减去智取分解容错{low}号码得差集A，博众分解容错{high}号码减去博众分解容错{low}号码得差集B，A与B的交集即当期杀号。
        开奖号不在杀号内记为「杀对」，在杀号内记为「误杀」。
      </div>
      {total === 0 ? (
        <div style={{ fontSize: 14, color: '#777', padding: '8px 0' }}>
          暂无可验证的期：需要当期同时有智取分解、博众分解数据
        </div>
      ) : (
        <>
          {latest && (
            <div style={{ fontSize: 15, fontWeight: 800, color: '#333', background: '#f3f6f9', borderRadius: 8, padding: '8px 12px', marginBottom: 10 }}>
              最新开奖期 {latest.issue}：开奖号 {latest.digits.join(' ')}，杀 {latest.killed} 注，
              <span style={{ color: latest.inKill ? '#c62828' : '#2e7d32' }}>{latest.inKill ? '开奖号在杀号内（误杀）' : '开奖号不在杀号内（杀对）'}</span>
              <CopyKillBtn text={latest.kill.join(' ')} />
            </div>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
            <div style={box}>
              <div style={{ fontSize: 13, color: '#555' }}>可验证期数</div>
              <div style={{ fontSize: 18, fontWeight: 800, color: '#222' }}>{total}期</div>
            </div>
            <div style={box}>
              <div style={{ fontSize: 13, color: '#555' }}>杀对（开奖号未被杀）</div>
              <div style={{ fontSize: 18, fontWeight: 800, color: '#2e7d32' }}>{right}期 <span style={{ fontSize: 14 }}>{pct(right)}</span></div>
            </div>
            <div style={box}>
              <div style={{ fontSize: 13, color: '#555' }}>误杀（开奖号被杀）</div>
              <div style={{ fontSize: 18, fontWeight: 800, color: '#c62828' }}>{wrong}期 <span style={{ fontSize: 14 }}>{pct(wrong)}</span></div>
            </div>
            <div style={box}>
              <div style={{ fontSize: 13, color: '#555' }}>平均每期杀注数</div>
              <div style={{ fontSize: 18, fontWeight: 800, color: '#222' }}>{avgKilled}注</div>
            </div>
          </div>
          <div style={{ overflow: 'auto', maxHeight: 320, border: '1px solid #e3e7ec', borderRadius: 8 }}>
            <table style={{ borderCollapse: 'collapse', width: '100%', tableLayout: 'fixed' }}>
              <thead>
                <tr>
                  <th style={{ ...th, position: 'sticky', top: 0 }}>期号</th>
                  <th style={{ ...th, position: 'sticky', top: 0 }}>开奖号</th>
                  <th style={{ ...th, position: 'sticky', top: 0 }}>杀注数</th>
                  <th style={{ ...th, position: 'sticky', top: 0 }}>结果</th>
                  <th style={{ ...th, position: 'sticky', top: 0 }}>复制</th>
                </tr>
              </thead>
              <tbody>
                {list.map((r, i) => (
                  <tr key={r.issue} style={{ background: i % 2 === 1 ? '#fafbfc' : '#fff' }}>
                    <td style={{ ...cell, fontWeight: 700 }}>{r.issue}</td>
                    <td style={{ ...cell, fontWeight: 700, color: new Set(r.digits).size === 3 ? '#222' : '#c62828' }}>{r.digits.join(' ')}</td>
                    <td style={cell}>{r.killed}注</td>
                    <td style={{ ...cell, fontWeight: 700, color: r.inKill ? '#c62828' : '#2e7d32' }}>{r.inKill ? '误杀' : '杀对'}</td>
                    <td style={cell}><CopyKillBtn text={r.kill.join(' ')} compact /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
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
      <KillVerify fullData={fullData} decompTexts={decompTexts} bozhongTexts={bozhongTexts} accent={accent} />
      <DiffKillVerify fullData={fullData} decompTexts={decompTexts} bozhongTexts={bozhongTexts} accent={accent} high={6} low={5} />
      <DiffKillVerify fullData={fullData} decompTexts={decompTexts} bozhongTexts={bozhongTexts} accent={accent} high={9} low={6} />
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
