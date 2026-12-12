import { useMemo, useState } from 'react';
import { parseDecompGroups, computeErrorCount, computeRongCuo } from '../utils/decompRongCuo.js';
import { parseDuanZuGroups, computeDuanZuErrorCount, computeDuanZuRongCuo } from '../utils/duanZuRongCuo.js';
import { getAddSubNumbersPro } from '../utils/addSubPool.js';
import { buildKill150Index, killMaskToNumbers } from '../utils/kill150.js';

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

// 某期分解文本的「容错high减去容错low」差集号码（组六与组三形态均参与）；该期无分解数据时返回 null
function diffSet(text, high, low) {
  const groups = parseDecompGroups(text || '');
  if (groups.length === 0) return null;
  const levels = computeRongCuo(groups).levels;
  const hi = levels.find(l => l.level === high);
  const lo = levels.find(l => l.level === low);
  if (!hi || !lo) return null;
  const loSet = new Set(lo.numbers);
  return new Set(hi.numbers.filter(n => !loSet.has(n)));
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
        规则：组六与组三形态号码均参与分解。当期智取分解容错{high}号码减去智取分解容错{low}号码得差集A，博众分解容错{high}号码减去博众分解容错{low}号码得差集B，A与B的交集即当期杀号。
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

// 每期直选高倍模块号码池：4列交集剔3列（容错10、容错对称差、断组杀号）取组六，再剔容错1交集；与分解容错面板候选池同口径
const BAOZI_NUMS = ['000', '111', '222', '333', '444', '555', '666', '777', '888', '999'];
const isZu3Form = n => n[0] === n[1] || n[1] === n[2] || n[0] === n[2];

function kjShaHaoAt(poolData, i) {
  if (i < 1 || i > poolData.length) return [];
  const prev = poolData[i - 1];
  const sum = prev.d1 + prev.d2 + prev.d3;
  const digits = [prev.d1, prev.d2, prev.d3];
  if (sum >= 10) digits.push((sum / 10) | 0);
  digits.push(sum % 10);
  const sorted = [prev.d1, prev.d2, prev.d3].sort((a, b) => a - b);
  digits.push(sorted[2] - sorted[0]);
  const pool = [...new Set(digits)];
  const out = [];
  for (const a of pool) for (const b of pool) for (const c of pool) {
    if (a === b && b === c) continue;
    out.push(`${a}${b}${c}`);
  }
  return out;
}

function gaobeiPoolForIssue(poolData, index, issue, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts, kill150Index) {
  const zqG = parseDecompGroups(decompTexts[issue] || '');
  const bzG = parseDecompGroups(bozhongTexts[issue] || '');
  if (zqG.length === 0 || bzG.length === 0) return null;
  const zqR = computeRongCuo(zqG, null);
  const bzR = computeRongCuo(bzG, null);
  const pick = (r, lo, hi) => {
    const out = [];
    for (let e = lo; e <= hi; e++) if (r.buckets[e]) out.push(...r.buckets[e]);
    return out;
  };
  const zq6 = pick(zqR, 1, 9), zq3 = pick(zqR, 2, 12), bz6 = pick(bzR, 1, 9), bz3 = pick(bzR, 2, 12);
  const zq6S = new Set(zq6), bz6S = new Set(bz6), zq3S = new Set(zq3), bz3S = new Set(bz3);
  const zqAll = [...new Set([...zq6, ...zq3])];
  const bzAllS = new Set([...new Set([...bz6, ...bz3])]);
  const jiaoji = zqAll.filter(n => {
    if (!bzAllS.has(n)) return false;
    return isZu3Form(n) ? (zq3S.has(n) && bz3S.has(n)) : (zq6S.has(n) && bz6S.has(n));
  });
  const zq12 = pick(zqR, 1, 12), bz12 = pick(bzR, 1, 12);
  const bz12S = new Set(bz12);
  const rcInter = new Set(zq12.filter(n => bz12S.has(n)));
  const rcSym = new Set([...new Set([...zq12, ...bz12])].filter(n => !rcInter.has(n)));
  const rc10 = new Set([...(zqR.buckets[10] || []), ...(bzR.buckets[10] || [])]);
  const wu = [...(zqR.buckets[0] || []), ...(bzR.buckets[0] || [])];
  const zhuJun = [...new Set([...jiaoji.filter(n => !rcSym.has(n) && !rc10.has(n)), ...wu])];
  const kRec = kill150Index.get(issue);
  const killNums = kRec ? killMaskToNumbers(kRec.kill) : [];
  const kjNums = kjShaHaoAt(poolData, index);
  const drop = new Set([...killNums, ...kjNums, ...rc10, ...rcSym]);
  const zonghe = [];
  for (let n = 0; n < 1000; n++) {
    const t = String(n).padStart(3, '0');
    if (!drop.has(t)) zonghe.push(t);
  }
  const addSub = new Set(getAddSubNumbersPro(poolData, index));
  const jiaojiHaoMa = [...new Set([...jiaoji, ...wu, ...BAOZI_NUMS])];
  const zhuJunS = new Set(zhuJun), zongheS = new Set(zonghe);
  const four = jiaojiHaoMa.filter(n => addSub.has(n) && zhuJunS.has(n) && zongheS.has(n));
  const zqDZ = parseDuanZuGroups(duanZuZQTexts[issue] || '');
  const bzDZ = parseDuanZuGroups(duanZuBZTexts[issue] || '');
  const zqDZR = zqDZ.length > 0 ? computeDuanZuRongCuo(zqDZ, null) : null;
  const bzDZR = bzDZ.length > 0 ? computeDuanZuRongCuo(bzDZ, null) : null;
  const duanZuSha = new Set();
  for (let e = 0; e <= 11; e++) {
    const a = zqDZR && zqDZR.buckets && zqDZR.buckets[e] ? zqDZR.buckets[e] : [];
    const b = bzDZR && bzDZR.buckets && bzDZR.buckets[e] ? bzDZR.buckets[e] : [];
    const aS = new Set(a);
    b.filter(n => aS.has(n)).forEach(n => duanZuSha.add(n));
  }
  const base = four.filter(n => !rc10.has(n) && !rcSym.has(n) && !duanZuSha.has(n));
  const baseZu6 = base.filter(n => !isZu3Form(n));
  const zqC = computeRongCuo(zqG, baseZu6);
  const bzC = computeRongCuo(bzG, baseZu6);
  const zq1S = new Set(zqC.buckets[1] || []);
  const rc1J = new Set((bzC.buckets[1] || []).filter(n => zq1S.has(n)));
  const wuMod = new Set([...(zqC.buckets[0] || []), ...(bzC.buckets[0] || [])]);
  // 列滤除集：断组杀号1-2（智取断组容错1∪2）∪ 分解杀6-5/7-6/8-7/9-8（双方1000注口径差集交集）
  const excl = new Set([
    ...(zqDZR && zqDZR.buckets && zqDZR.buckets[1] ? zqDZR.buckets[1] : []),
    ...(zqDZR && zqDZR.buckets && zqDZR.buckets[2] ? zqDZR.buckets[2] : []),
  ]);
  const diffOf = (r, high, low) => {
    const hi = r.levels.find(l => l.level === high);
    const lo = r.levels.find(l => l.level === low);
    if (!hi || !lo) return null;
    const loS = new Set(lo.numbers);
    return new Set(hi.numbers.filter(n => !loS.has(n)));
  };
  for (const [high, low] of [[6, 5], [7, 6], [8, 7], [9, 8]]) {
    const a = diffOf(zqR, high, low);
    const b = diffOf(bzR, high, low);
    if (a && b) a.forEach(n => { if (b.has(n)) excl.add(n); });
  }
  return { cand: baseZu6.filter(n => !excl.has(n) && !rc1J.has(n) && !wuMod.has(n)), zqG, bzG };
}

// 每期：（智取容错1 ∪ 博众容错1）滤除（智取容错2 ∩ 博众容错2）交集号码 = 当期杀号；容错按直选高倍模块号码池分解
function buildMergeKillVerify(fullData, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts) {
  const kill150Index = buildKill150Index(fullData);
  const indexMap = new Map();
  fullData.forEach((d, i) => { if (!indexMap.has(d.issue)) indexMap.set(d.issue, i); });
  const out = [];
  for (const rec of fullData.slice(-100)) {
    const index = indexMap.get(rec.issue);
    if (index === undefined) continue;
    const pool = gaobeiPoolForIssue(fullData, index, rec.issue, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts, kill150Index);
    if (!pool) continue;
    const zq = computeRongCuo(pool.zqG, pool.cand);
    const bz = computeRongCuo(pool.bzG, pool.cand);
    // 面板格口径：容错1与容错2交集均先剔无容错与容错1交集号码（与分解容错面板同期交集格一致）
    const zq1Raw = new Set(zq.buckets[1] || []);
    const rc1J = new Set((bz.buckets[1] || []).filter(n => zq1Raw.has(n)));
    const excl = new Set([...(zq.buckets[0] || []), ...(bz.buckets[0] || []), ...rc1J]);
    const cellNums = lv => lv.numbers.filter(n => !excl.has(n));
    const z1 = cellNums(zq.levels[0]);
    const b1 = cellNums(bz.levels[0]);
    const z2 = new Set(cellNums(zq.levels[1]));
    const j2 = new Set(cellNums(bz.levels[1]).filter(n => z2.has(n)));
    const kill = [...new Set([...z1.filter(n => !j2.has(n)), ...b1.filter(n => !j2.has(n))])].sort();
    const draw = rec.d1 + '' + rec.d2 + '' + rec.d3;
    out.push({ issue: rec.issue, digits: [rec.d1, rec.d2, rec.d3], killed: kill.length, kill, inKill: kill.includes(draw) });
  }
  return out.reverse();
}

function MergeKillVerify({ fullData, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts, accent }) {
  const list = useMemo(
    () => buildMergeKillVerify(fullData, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts),
    [fullData, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts],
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
      <div style={{ fontSize: 16, fontWeight: 900, color: accent, marginBottom: 4 }}>容错1合并滤智取2博众2交集杀号验证（近100期）</div>
      <div style={{ fontSize: 13, color: '#555', marginBottom: 10 }}>
        规则：号码池取当期直选高倍模块号码（4列交集剔3列，再滤断组杀号1-2与分解杀四列，取组六后剔容错1交集与无容错），容错1与容错2交集均按分解容错面板格口径（先剔无容错与容错1交集号码）在该池内分解计算。当期智取容错1格滤除容错2交集格，加上当期博众容错1格滤除容错2交集格，重复只留一，即当期杀号。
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
      <DiffKillVerify fullData={fullData} decompTexts={decompTexts} bozhongTexts={bozhongTexts} accent={accent} high={6} low={5} />
      <DiffKillVerify fullData={fullData} decompTexts={decompTexts} bozhongTexts={bozhongTexts} accent={accent} high={9} low={6} />
      <DiffKillVerify fullData={fullData} decompTexts={decompTexts} bozhongTexts={bozhongTexts} accent={accent} high={7} low={6} />
      <DiffKillVerify fullData={fullData} decompTexts={decompTexts} bozhongTexts={bozhongTexts} accent={accent} high={8} low={7} />
      <DiffKillVerify fullData={fullData} decompTexts={decompTexts} bozhongTexts={bozhongTexts} accent={accent} high={9} low={8} />
      <MergeKillVerify fullData={fullData} decompTexts={decompTexts} bozhongTexts={bozhongTexts} duanZuZQTexts={duanZuZQTexts} duanZuBZTexts={duanZuBZTexts} accent={accent} />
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
