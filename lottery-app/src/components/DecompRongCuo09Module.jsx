import { useMemo, useState } from 'react';
import { parseDecompGroups, computeRongCuo } from '../utils/decompRongCuo.js';
import { parseDuanZuGroups, computeDuanZuRongCuo } from '../utils/duanZuRongCuo.js';

async function copyText(text) {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch (err) {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch {}
    document.body.removeChild(ta);
  }
}

// 首页美感配方（纯样式）：页头白叠加渐变+内阴影立体感，外壳与卡片浅彩渐变+柔和投影，不改布局与内容逻辑
const headBg = (head) => `linear-gradient(180deg, rgba(255,255,255,0.30) 0%, rgba(255,255,255,0) 55%, rgba(0,0,0,0.10) 100%), ${head}`;
const HEAD_BOX_SHADOW = 'inset 0 1px 0 rgba(255,255,255,0.40), inset 0 -2px 0 rgba(0,0,0,0.16)';
const HEAD_TEXT_SHADOW = '0 1px 2px rgba(0,0,0,0.35)';
const shellStyle = (border, bg) => ({
  borderRadius: 10,
  background: `linear-gradient(180deg, #ffffff 0%, ${bg} 100%)`,
  boxShadow: `0 4px 12px ${border}3a, inset 0 1px 0 rgba(255,255,255,0.85)`,
});
const cardStyle = (border) => ({
  borderRadius: 6,
  background: `linear-gradient(180deg, #ffffff 0%, ${border}14 100%)`,
  boxShadow: `0 2px 6px ${border}33, inset 0 1px 0 rgba(255,255,255,0.9), inset 0 -2px 0 ${border}26`,
});
const copyBtnStyle = (done) => ({
  border: `1px solid ${done ? '#2e7d32' : '#9fb0c0'}`,
  background: done ? 'linear-gradient(180deg, #66bb6a 0%, #43a047 100%)' : 'linear-gradient(180deg, #ffffff 0%, #d8dfe7 100%)',
  color: done ? '#fff' : '#445',
  boxShadow: done ? '0 2px 5px rgba(46,125,50,0.35), inset 0 1px 0 rgba(255,255,255,0.35)' : '0 2px 5px rgba(0,0,0,0.18), inset 0 1px 0 #fff, inset 0 -2px 4px rgba(0,0,0,0.10)',
});

/**
 * 复刻页分解容错0-9模块：候选池=五筛列预留行的组六形态号码（父组件经 pool 传入），
 * 容错0 = 无容错（错0组），容错1~9 为累计口径（错1至错k），与首页分解面板同口径。
 * 点注数复制该档号码，点档位行展开或收起号码。
 */
export default function DecompRongCuo09Module({ title, accent, issue, text, pool }) {
  const [openLevel, setOpenLevel] = useState(null);
  const [copiedLevel, setCopiedLevel] = useState(null);

  const result = useMemo(() => computeRongCuo(parseDecompGroups(text || ''), pool || []), [text, pool]);

  const rows = useMemo(() => {
    if (!result || !result.valid) return [];
    const list = [{ level: 0, label: '容错0', count: result.none.count, numbers: result.none.numbers }];
    for (let k = 1; k <= 9; k++) {
      const cell = result.levels[k - 1];
      list.push({ level: k, label: `容错${k}`, count: cell.count, numbers: cell.numbers });
    }
    return list;
  }, [result]);

  const handleCopy = async (level, numbers) => {
    await copyText(numbers.join(' '));
    setCopiedLevel(level);
  };

  return (
    <div style={{ flex: 1, minWidth: 0, border: `2px solid ${accent.border}`, overflow: 'hidden', display: 'flex', flexDirection: 'column', ...shellStyle(accent.border, accent.bg) }}>
      <div style={{
        padding: '6px 10px', background: headBg(accent.head), boxShadow: HEAD_BOX_SHADOW, color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 15, fontWeight: 800, textShadow: HEAD_TEXT_SHADOW }}>{title}</span>
          <span style={{
            fontSize: 12, fontWeight: 800, color: accent.head,
            background: '#fff', borderRadius: 10, padding: '1px 8px', whiteSpace: 'nowrap',
            boxShadow: '0 2px 6px rgba(0,0,0,0.28), inset 0 1px 0 rgba(255,255,255,0.9)',
          }}>
            {result && result.valid ? result.total : 0} 注池
          </span>
        </div>
        <span style={{ fontSize: 11, fontWeight: 600, opacity: 0.95 }}>
          {issue ? `${issue} 期` : '—'}
        </span>
      </div>
      <div style={{ padding: 8, maxHeight: 420, overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4, alignItems: 'start' }}>
        {!result || !result.valid ? (
          <div style={{ fontSize: 12, color: '#999', padding: 8, gridColumn: '1 / -1' }}>该期无分解条件</div>
        ) : rows.map(row => (
          <div key={row.level} style={{ border: `1px solid ${accent.border}`, overflow: 'hidden', ...cardStyle(accent.border) }}>
            <div
              onClick={() => setOpenLevel(openLevel === row.level ? null : row.level)}
              style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '3px 8px', cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' }}
            >
              <span style={{ fontSize: 12, fontWeight: 800, color: accent.head, minWidth: 44 }}>{row.label}</span>
              <span
                onClick={(e) => { e.stopPropagation(); handleCopy(row.level, row.numbers); }}
                title="点击复制该档号码"
                style={{
                  fontSize: 12, fontWeight: 800, color: copiedLevel === row.level ? '#fff' : '#1b5e20',
                  background: copiedLevel === row.level ? 'linear-gradient(180deg, #66bb6a 0%, #43a047 100%)' : 'linear-gradient(180deg, #ffffff 0%, #dcefdc 100%)',
                  border: `1px solid ${copiedLevel === row.level ? '#2e7d32' : '#b7d3b9'}`,
                  boxShadow: copiedLevel === row.level ? '0 1px 3px rgba(46,125,50,0.35), inset 0 1px 0 rgba(255,255,255,0.35)' : '0 1px 3px rgba(0,0,0,0.15), inset 0 1px 0 #fff',
                  borderRadius: 8, padding: '0 8px', cursor: 'pointer', whiteSpace: 'nowrap',
                }}
              >
                {row.count}注{copiedLevel === row.level ? ' ✓' : ''}
              </span>
              <button
                onClick={(e) => { e.stopPropagation(); handleCopy(row.level, row.numbers); }}
                style={{
                  marginLeft: 'auto', fontSize: 10, fontWeight: 700, padding: '0 8px', lineHeight: '16px',
                  cursor: 'pointer', borderRadius: 4, whiteSpace: 'nowrap',
                  ...copyBtnStyle(copiedLevel === row.level),
                }}
              >
                {copiedLevel === row.level ? '✓' : '复制'}
              </button>
            </div>
            {openLevel === row.level && (
              <div style={{
                fontSize: 10, fontFamily: 'Consolas,monospace', lineHeight: '14px',
                padding: 4, borderTop: `1px solid ${accent.border}66`, background: '#fcfcfc',
                color: accent.head, whiteSpace: 'pre-wrap', wordBreak: 'break-all',
              }}>
                {row.numbers.join(' ') || '—'}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * 复刻页智取博众同档容错交集模块：容错k交集 = 智取容错k 与 博众容错k 号码的交集
 * （容错0 = 无容错，容错1~9 累计口径，与上方两模块同口径同候选池：五筛预留行组六形态）。
 * 布局每排5档共2排；点注数复制该档交集号码，点档位行展开或收起号码。
 */
export function RongCuoJiaoJi09Module({ title, accent, issue, zqText, bzText, pool }) {
  const [openLevel, setOpenLevel] = useState(null);
  const [copiedLevel, setCopiedLevel] = useState(null);

  const zqResult = useMemo(() => computeRongCuo(parseDecompGroups(zqText || ''), pool || []), [zqText, pool]);
  const bzResult = useMemo(() => computeRongCuo(parseDecompGroups(bzText || ''), pool || []), [bzText, pool]);

  const rows = useMemo(() => {
    if (!zqResult || !zqResult.valid || !bzResult || !bzResult.valid) return [];
    const pick = (r, k) => (k === 0 ? r.none.numbers : r.levels[k - 1].numbers);
    const list = [];
    for (let k = 0; k <= 9; k++) {
      const bzSet = new Set(pick(bzResult, k));
      const numbers = pick(zqResult, k).filter(n => bzSet.has(n));
      list.push({ level: k, label: `容错${k}交`, count: numbers.length, numbers });
    }
    return list;
  }, [zqResult, bzResult]);

  const handleCopy = async (level, numbers) => {
    await copyText(numbers.join(' '));
    setCopiedLevel(level);
  };

  return (
    <div style={{ border: `2px solid ${accent.border}`, overflow: 'hidden', display: 'flex', flexDirection: 'column', ...shellStyle(accent.border, accent.bg) }}>
      <div style={{
        padding: '6px 10px', background: headBg(accent.head), boxShadow: HEAD_BOX_SHADOW, color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
      }}>
        <span style={{ fontSize: 15, fontWeight: 800, textShadow: HEAD_TEXT_SHADOW }}>{title}</span>
        <span style={{ fontSize: 11, fontWeight: 600, opacity: 0.95 }}>
          {issue ? `${issue} 期` : '—'}
        </span>
      </div>
      <div style={{ padding: 8, maxHeight: 420, overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 4, alignItems: 'start' }}>
        {!rows.length ? (
          <div style={{ fontSize: 12, color: '#999', padding: 8, gridColumn: '1 / -1' }}>该期无分解条件</div>
        ) : rows.map(row => (
          <div key={row.level} style={{ border: `1px solid ${accent.border}`, overflow: 'hidden', ...cardStyle(accent.border) }}>
            <div
              onClick={() => setOpenLevel(openLevel === row.level ? null : row.level)}
              style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '3px 8px', cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' }}
            >
              <span style={{ fontSize: 12, fontWeight: 800, color: accent.head, whiteSpace: 'nowrap' }}>{row.label}</span>
              <span
                onClick={(e) => { e.stopPropagation(); handleCopy(row.level, row.numbers); }}
                title="点击复制该档交集号码"
                style={{
                  fontSize: 12, fontWeight: 800, color: copiedLevel === row.level ? '#fff' : '#1b5e20',
                  background: copiedLevel === row.level ? 'linear-gradient(180deg, #66bb6a 0%, #43a047 100%)' : 'linear-gradient(180deg, #ffffff 0%, #dcefdc 100%)',
                  border: `1px solid ${copiedLevel === row.level ? '#2e7d32' : '#b7d3b9'}`,
                  boxShadow: copiedLevel === row.level ? '0 1px 3px rgba(46,125,50,0.35), inset 0 1px 0 rgba(255,255,255,0.35)' : '0 1px 3px rgba(0,0,0,0.15), inset 0 1px 0 #fff',
                  borderRadius: 8, padding: '0 8px', cursor: 'pointer', whiteSpace: 'nowrap',
                }}
              >
                {row.count}注{copiedLevel === row.level ? ' ✓' : ''}
              </span>
              <button
                onClick={(e) => { e.stopPropagation(); handleCopy(row.level, row.numbers); }}
                style={{
                  marginLeft: 'auto', fontSize: 10, fontWeight: 700, padding: '0 8px', lineHeight: '16px',
                  cursor: 'pointer', borderRadius: 4, whiteSpace: 'nowrap',
                  ...copyBtnStyle(copiedLevel === row.level),
                }}
              >
                {copiedLevel === row.level ? '✓' : '复制'}
              </button>
            </div>
            {openLevel === row.level && (
              <div style={{
                fontSize: 10, fontFamily: 'Consolas,monospace', lineHeight: '14px',
                padding: 4, borderTop: `1px solid ${accent.border}66`, background: '#fcfcfc',
                color: accent.head, whiteSpace: 'pre-wrap', wordBreak: 'break-all',
              }}>
                {row.numbers.join(' ') || '—'}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * 复刻页「分解容错6 × 断组容错8 交集」模块：号码 = 分解容错6（累计错1至错6，候选池与图中模块相同：
 * 五筛预留行组六形态）与 断组容错8（累计断组0至8，全部1000注组六形态）两组号码的交集。
 * 点注数复制交集号码，点行展开或收起号码。
 */
export function JiaoJi6DuanZu8Module({ title, accent, issue, decompText, duanText, pool }) {
  const [openRow, setOpenRow] = useState(false);
  const [copied, setCopied] = useState(false);

  const rc = useMemo(() => computeRongCuo(parseDecompGroups(decompText || ''), pool || []), [decompText, pool]);
  const dz = useMemo(() => computeDuanZuRongCuo(parseDuanZuGroups(duanText || ''), null), [duanText]);

  const decompOk = !!(rc && rc.valid);
  const duanOk = !!(dz && dz.valid);
  const numbers = useMemo(() => {
    if (!decompOk || !duanOk) return null;
    const s = new Set(dz.levels[7].numbers);
    return rc.levels[5].numbers.filter(n => s.has(n));
  }, [decompOk, duanOk, rc, dz]);

  const handleCopy = async () => {
    await copyText((numbers || []).join(' '));
    setCopied(true);
  };

  return (
    <div style={{ border: `2px solid ${accent.border}`, overflow: 'hidden', display: 'flex', flexDirection: 'column', ...shellStyle(accent.border, accent.bg) }}>
      <div style={{
        padding: '6px 10px', background: headBg(accent.head), boxShadow: HEAD_BOX_SHADOW, color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
      }}>
        <span style={{ fontSize: 15, fontWeight: 800, textShadow: HEAD_TEXT_SHADOW }}>{title}</span>
        <span style={{ fontSize: 11, fontWeight: 600, opacity: 0.95 }}>
          {issue ? `${issue} 期` : '—'}
        </span>
      </div>
      <div style={{ padding: 8, display: 'grid', gridTemplateColumns: 'repeat(1, 1fr)', gap: 4, alignItems: 'start' }}>
        {numbers === null ? (
          <div style={{ fontSize: 12, color: '#999', padding: 8, gridColumn: '1 / -1' }}>{!decompOk ? '该期无分解条件' : '该期无断组条件'}</div>
        ) : (
          <div style={{ border: `1px solid ${accent.border}`, overflow: 'hidden', ...cardStyle(accent.border) }}>
            <div
              onClick={() => setOpenRow(!openRow)}
              style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '3px 8px', cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' }}
            >
              <span style={{ fontSize: 12, fontWeight: 800, color: accent.head, whiteSpace: 'nowrap' }}>交集</span>
              <span
                onClick={(e) => { e.stopPropagation(); handleCopy(); }}
                title="点击复制交集号码"
                style={{
                  fontSize: 12, fontWeight: 800, color: copied ? '#fff' : '#1b5e20',
                  background: copied ? 'linear-gradient(180deg, #66bb6a 0%, #43a047 100%)' : 'linear-gradient(180deg, #ffffff 0%, #dcefdc 100%)',
                  border: `1px solid ${copied ? '#2e7d32' : '#b7d3b9'}`,
                  boxShadow: copied ? '0 1px 3px rgba(46,125,50,0.35), inset 0 1px 0 rgba(255,255,255,0.35)' : '0 1px 3px rgba(0,0,0,0.15), inset 0 1px 0 #fff',
                  borderRadius: 8, padding: '0 8px', cursor: 'pointer', whiteSpace: 'nowrap',
                }}
              >
                {numbers.length}注{copied ? ' ✓' : ''}
              </span>
              <button
                onClick={(e) => { e.stopPropagation(); handleCopy(); }}
                style={{
                  marginLeft: 'auto', fontSize: 10, fontWeight: 700, padding: '0 8px', lineHeight: '16px',
                  cursor: 'pointer', borderRadius: 4, whiteSpace: 'nowrap',
                  ...copyBtnStyle(copied),
                }}
              >
                {copied ? '✓' : '复制'}
              </button>
            </div>
            {openRow && (
              <div style={{
                fontSize: 10, fontFamily: 'Consolas,monospace', lineHeight: '14px',
                padding: 4, borderTop: `1px solid ${accent.border}66`, background: '#fcfcfc',
                color: accent.head, whiteSpace: 'pre-wrap', wordBreak: 'break-all',
              }}>
                {numbers.join(' ') || '—'}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// 断组容错11 滤除 断组容错9 剩余号码：累计断组0至11 减 累计断组0至9 = 恰断10或11组
function duanZu119Numbers(text) {
  const dz = computeDuanZuRongCuo(parseDuanZuGroups(text || ''), null);
  if (!dz.valid) return null;
  const nums = [];
  for (let k = 10; k <= 11; k++) if (dz.buckets[k]) nums.push(...dz.buckets[k]);
  nums.sort();
  return nums;
}

/**
 * 复刻页「断组11-9」模块：号码 = 断组容错11 滤除 断组容错9 所剩余号码（恰断10或11组）；
 * 传入 bzDuanText 时取智取、博众两差集的交集。点注数复制号码，点行展开或收起号码。
 */
export function DuanZu119Module({ title, accent, issue, zqDuanText, bzDuanText }) {
  const [openRow, setOpenRow] = useState(false);
  const [copied, setCopied] = useState(false);
  const isJiaoJi = bzDuanText !== undefined;

  const zqSet = useMemo(() => duanZu119Numbers(zqDuanText), [zqDuanText]);
  const bzSet = useMemo(() => (isJiaoJi ? duanZu119Numbers(bzDuanText) : null), [isJiaoJi, bzDuanText]);

  const numbers = useMemo(() => {
    if (!zqSet) return null;
    if (!isJiaoJi) return zqSet;
    if (!bzSet) return null;
    const s = new Set(bzSet);
    return zqSet.filter(n => s.has(n));
  }, [isJiaoJi, zqSet, bzSet]);

  const handleCopy = async () => {
    await copyText((numbers || []).join(' '));
    setCopied(true);
  };

  return (
    <div style={{ border: `2px solid ${accent.border}`, overflow: 'hidden', display: 'flex', flexDirection: 'column', ...shellStyle(accent.border, accent.bg) }}>
      <div style={{
        padding: '6px 10px', background: headBg(accent.head), boxShadow: HEAD_BOX_SHADOW, color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
      }}>
        <span style={{ fontSize: 15, fontWeight: 800, textShadow: HEAD_TEXT_SHADOW }}>{title}</span>
        <span style={{ fontSize: 11, fontWeight: 600, opacity: 0.95 }}>
          {issue ? `${issue} 期` : '—'}
        </span>
      </div>
      <div style={{ padding: 8, display: 'grid', gridTemplateColumns: 'repeat(1, 1fr)', gap: 4, alignItems: 'start' }}>
        {numbers === null ? (
          <div style={{ fontSize: 12, color: '#999', padding: 8, gridColumn: '1 / -1' }}>该期无断组条件</div>
        ) : (
          <div style={{ border: `1px solid ${accent.border}`, overflow: 'hidden', ...cardStyle(accent.border) }}>
            <div
              onClick={() => setOpenRow(!openRow)}
              style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '3px 8px', cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' }}
            >
              <span style={{ fontSize: 12, fontWeight: 800, color: accent.head, whiteSpace: 'nowrap' }}>{isJiaoJi ? '交集' : '号码'}</span>
              <span
                onClick={(e) => { e.stopPropagation(); handleCopy(); }}
                title={isJiaoJi ? '点击复制交集号码' : '点击复制号码'}
                style={{
                  fontSize: 12, fontWeight: 800, color: copied ? '#fff' : '#1b5e20',
                  background: copied ? 'linear-gradient(180deg, #66bb6a 0%, #43a047 100%)' : 'linear-gradient(180deg, #ffffff 0%, #dcefdc 100%)',
                  border: `1px solid ${copied ? '#2e7d32' : '#b7d3b9'}`,
                  boxShadow: copied ? '0 1px 3px rgba(46,125,50,0.35), inset 0 1px 0 rgba(255,255,255,0.35)' : '0 1px 3px rgba(0,0,0,0.15), inset 0 1px 0 #fff',
                  borderRadius: 8, padding: '0 8px', cursor: 'pointer', whiteSpace: 'nowrap',
                }}
              >
                {numbers.length}注{copied ? ' ✓' : ''}
              </span>
              <button
                onClick={(e) => { e.stopPropagation(); handleCopy(); }}
                style={{
                  marginLeft: 'auto', fontSize: 10, fontWeight: 700, padding: '0 8px', lineHeight: '16px',
                  cursor: 'pointer', borderRadius: 4, whiteSpace: 'nowrap',
                  ...copyBtnStyle(copied),
                }}
              >
                {copied ? '✓' : '复制'}
              </button>
            </div>
            {openRow && (
              <div style={{
                fontSize: 10, fontFamily: 'Consolas,monospace', lineHeight: '14px',
                padding: 4, borderTop: `1px solid ${accent.border}66`, background: '#fcfcfc',
                color: accent.head, whiteSpace: 'pre-wrap', wordBreak: 'break-all',
              }}>
                {numbers.join(' ') || '—'}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function decompRongCuo6Numbers(text, pool) {
  const r = computeRongCuo(parseDecompGroups(text || ''), pool || []);
  return r && r.valid ? r.levels[5].numbers : null;
}

function duanZuRongCuo8Numbers(text) {
  const dz = computeDuanZuRongCuo(parseDuanZuGroups(text || ''), null);
  return dz && dz.valid ? dz.levels[7].numbers : null;
}

/**
 * 复刻页「分解与断组号码」模块：号码 = 四枚「分解容错6 × 断组容错8 交集」模块
 * （智取6智取断组8、智取6博众断组8、博众6智取断组8、博众6博众断组8）与「智取交集博众11-9」
 * 模块的全部号码合并去重。点注数复制号码，点行展开或收起号码。
 */
export function FenJieYuDuanZuModule({ title, accent, issue, zqText, bzText, zqDuanText, bzDuanText, pool }) {
  const [openRow, setOpenRow] = useState(false);
  const [copied, setCopied] = useState(false);

  const zq6 = useMemo(() => decompRongCuo6Numbers(zqText, pool), [zqText, pool]);
  const bz6 = useMemo(() => decompRongCuo6Numbers(bzText, pool), [bzText, pool]);
  const zq8 = useMemo(() => duanZuRongCuo8Numbers(zqDuanText), [zqDuanText]);
  const bz8 = useMemo(() => duanZuRongCuo8Numbers(bzDuanText), [bzDuanText]);
  const zq119 = useMemo(() => duanZu119Numbers(zqDuanText), [zqDuanText]);
  const bz119 = useMemo(() => duanZu119Numbers(bzDuanText), [bzDuanText]);

  const numbers = useMemo(() => {
    if (!zq6 || !bz6) return null;
    if (!zq8 || !bz8 || !zq119 || !bz119) return 'noduan';
    const inter = (a, b) => { const s = new Set(b); return a.filter(n => s.has(n)); };
    const groups = [
      inter(zq6, zq8), inter(zq6, bz8), inter(bz6, zq8), inter(bz6, bz8),
      inter(zq119, bz119),
    ];
    const seen = new Set();
    const out = [];
    for (const list of groups) for (const n of list) if (!seen.has(n)) { seen.add(n); out.push(n); }
    out.sort();
    return out;
  }, [zq6, bz6, zq8, bz8, zq119, bz119]);

  const handleCopy = async () => {
    await copyText((Array.isArray(numbers) ? numbers : []).join(' '));
    setCopied(true);
  };

  return (
    <div style={{ border: `2px solid ${accent.border}`, overflow: 'hidden', display: 'flex', flexDirection: 'column', ...shellStyle(accent.border, accent.bg) }}>
      <div style={{
        padding: '6px 10px', background: headBg(accent.head), boxShadow: HEAD_BOX_SHADOW, color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
      }}>
        <span style={{ fontSize: 15, fontWeight: 800, textShadow: HEAD_TEXT_SHADOW }}>{title}</span>
        <span style={{ fontSize: 11, fontWeight: 600, opacity: 0.95 }}>
          {issue ? `${issue} 期` : '—'}
        </span>
      </div>
      <div style={{ padding: 8, display: 'grid', gridTemplateColumns: 'repeat(1, 1fr)', gap: 4, alignItems: 'start' }}>
        {numbers === null || numbers === 'noduan' ? (
          <div style={{ fontSize: 12, color: '#999', padding: 8, gridColumn: '1 / -1' }}>{numbers === null ? '该期无分解条件' : '该期无断组条件'}</div>
        ) : (
          <div style={{ border: `1px solid ${accent.border}`, overflow: 'hidden', ...cardStyle(accent.border) }}>
            <div
              onClick={() => setOpenRow(!openRow)}
              style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '3px 8px', cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' }}
            >
              <span style={{ fontSize: 12, fontWeight: 800, color: accent.head, whiteSpace: 'nowrap' }}>号码</span>
              <span
                onClick={(e) => { e.stopPropagation(); handleCopy(); }}
                title="点击复制号码"
                style={{
                  fontSize: 12, fontWeight: 800, color: copied ? '#fff' : '#1b5e20',
                  background: copied ? 'linear-gradient(180deg, #66bb6a 0%, #43a047 100%)' : 'linear-gradient(180deg, #ffffff 0%, #dcefdc 100%)',
                  border: `1px solid ${copied ? '#2e7d32' : '#b7d3b9'}`,
                  boxShadow: copied ? '0 1px 3px rgba(46,125,50,0.35), inset 0 1px 0 rgba(255,255,255,0.35)' : '0 1px 3px rgba(0,0,0,0.15), inset 0 1px 0 #fff',
                  borderRadius: 8, padding: '0 8px', cursor: 'pointer', whiteSpace: 'nowrap',
                }}
              >
                {numbers.length}注{copied ? ' ✓' : ''}
              </span>
              <button
                onClick={(e) => { e.stopPropagation(); handleCopy(); }}
                style={{
                  marginLeft: 'auto', fontSize: 10, fontWeight: 700, padding: '0 8px', lineHeight: '16px',
                  cursor: 'pointer', borderRadius: 4, whiteSpace: 'nowrap',
                  ...copyBtnStyle(copied),
                }}
              >
                {copied ? '✓' : '复制'}
              </button>
            </div>
            {openRow && (
              <div style={{
                fontSize: 10, fontFamily: 'Consolas,monospace', lineHeight: '14px',
                padding: 4, borderTop: `1px solid ${accent.border}66`, background: '#fcfcfc',
                color: accent.head, whiteSpace: 'pre-wrap', wordBreak: 'break-all',
              }}>
                {numbers.join(' ') || '—'}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// 杀号模块近100期对错统计：取最近100个已开奖期逐期同口径验证，开奖号不在当期杀集记杀对，在杀集记误杀
function killStat100(fullData, killOf) {
  const recs = (fullData || []).slice(-100);
  if (recs.length === 0) return null;
  let total = 0;
  let right = 0;
  for (const rec of recs) {
    const kill = killOf(rec);
    if (!kill) continue;
    total++;
    const draw = '' + rec.d1 + '' + rec.d2 + '' + rec.d3;
    if (!kill.includes(draw)) right++;
  }
  const wrong = total - right;
  const pct = (n) => (total ? `${Math.round((n / total) * 100)}%` : '—');
  return { from: recs[0].issue, to: recs[recs.length - 1].issue, total, right, wrong, rightPct: pct(right), wrongPct: pct(wrong) };
}

// 模块内近100期对错行：白底细条显示可验证期数与杀对、误杀的期数和百分比
function renderStat100Bar(stat, accent) {
  if (!stat) return null;
  return (
    <div style={{
      padding: '3px 10px', background: `linear-gradient(180deg, #ffffff 0%, ${accent.bg} 100%)`, borderTop: `1px solid ${accent.border}`,
      display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 12, fontWeight: 800, color: accent.head,
    }}>
      <span>近100期（{stat.from} 至 {stat.to} 期）可验证 {stat.total}期</span>
      <span style={{ color: '#1b5e20' }}>杀对 {stat.right}期 {stat.rightPct}</span>
      <span style={{ color: '#c62828' }}>误杀 {stat.wrong}期 {stat.wrongPct}</span>
    </div>
  );
}

/**
 * 复刻页杀号-断组1-2模块：杀号 = 智取断组容错1 与 容错2 号码合并去重（与主表断组杀号1-2列同口径），
 * 取未开奖期（下期）断组条件，号码一排显示；模块内附近100期对错百分比行。
 */
export function ShaHaoDuanZu12Module({ title, logic, accent, zqDuanText, fullData, duanZuTexts }) {
  const [copied, setCopied] = useState(false);

  const numbers = useMemo(() => {
    const groups = parseDuanZuGroups(zqDuanText || '');
    if (groups.length === 0) return [];
    const result = computeDuanZuRongCuo(groups, null);
    const buckets = (result && result.buckets) || {};
    return [...new Set([...(buckets[1] || []), ...(buckets[2] || [])])].sort();
  }, [zqDuanText]);

  const stat = useMemo(() => killStat100(fullData, (rec) => {
    const groups = parseDuanZuGroups((duanZuTexts && duanZuTexts[rec.issue]) || '');
    if (groups.length === 0) return null;
    const res = computeDuanZuRongCuo(groups, null);
    const buckets = (res && res.buckets) || {};
    return [...new Set([...(buckets[1] || []), ...(buckets[2] || [])])];
  }), [fullData, duanZuTexts]);

  const handleCopy = async () => {
    await copyText(numbers.join(' '));
    setCopied(true);
  };

  return (
    <div style={{ border: `2px solid ${accent.border}`, overflow: 'hidden', ...shellStyle(accent.border, accent.bg) }}>
      <div style={{
        padding: '6px 10px', background: headBg(accent.head), boxShadow: HEAD_BOX_SHADOW, color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 15, fontWeight: 800, textShadow: HEAD_TEXT_SHADOW }}>{title}</span>
          <span style={{
            fontSize: 12, fontWeight: 800, color: accent.head,
            background: '#fff', borderRadius: 10, padding: '1px 8px', whiteSpace: 'nowrap',
            boxShadow: '0 2px 6px rgba(0,0,0,0.28), inset 0 1px 0 rgba(255,255,255,0.9)',
          }}>
            {numbers.length} 注
          </span>
        </div>
        {logic ? (
          <span style={{ fontSize: 15, fontWeight: 800, opacity: 0.95, textShadow: HEAD_TEXT_SHADOW }}>{logic}</span>
        ) : null}
      </div>
      {renderStat100Bar(stat, accent)}
      <div style={{ padding: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{
          flex: 1, minWidth: 0, fontSize: 11, fontFamily: 'Consolas,monospace', lineHeight: '16px',
          padding: 4, border: `1px solid ${accent.border}88`, borderRadius: 4,
          background: '#fff', color: accent.head, whiteSpace: 'nowrap', overflowX: 'auto',
          boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.08)',
        }}>
          {numbers.join(' ') || '—'}
        </div>
        <button
          onClick={handleCopy}
          style={{
            fontSize: 12, fontWeight: 700, padding: '2px 12px', lineHeight: '18px', whiteSpace: 'nowrap',
            cursor: 'pointer', borderRadius: 4,
            ...copyBtnStyle(copied),
          }}
        >
          {copied ? '✓' : '复制'}
        </button>
      </div>
    </div>
  );
}

// 断组9-8号码：智取断组恰断9桶 与 博众断组恰断9桶 合并去重（断组容错9滤除断组容错8 = 恰断9组桶）
function duanZu98Numbers(zqText, bzText) {
  const out = new Set();
  for (const text of [zqText, bzText]) {
    const groups = parseDuanZuGroups(text || '');
    if (groups.length === 0) continue;
    const result = computeDuanZuRongCuo(groups, null);
    const buckets = (result && result.buckets) || {};
    (buckets[9] || []).forEach(n => out.add(n));
  }
  return [...out].sort();
}

/**
 * 复刻页断组9-8模块：号码 =（智取断组容错9 滤除 智取断组容错8）加（博众断组容错9 滤除 博众断组容错8）合并去重，
 * 取未开奖期（下期）断组条件，号码一排显示；模块内附近100期对错百分比行。
 */
export function DuanZu98Module({ title, logic, accent, zqDuanText, bzDuanText, fullData, duanZuZQTexts, duanZuBZTexts }) {
  const [copied, setCopied] = useState(false);

  const numbers = useMemo(() => duanZu98Numbers(zqDuanText, bzDuanText), [zqDuanText, bzDuanText]);

  const stat = useMemo(() => killStat100(fullData, (rec) => {
    const list = duanZu98Numbers((duanZuZQTexts && duanZuZQTexts[rec.issue]) || '', (duanZuBZTexts && duanZuBZTexts[rec.issue]) || '');
    return list.length > 0 ? list : null;
  }), [fullData, duanZuZQTexts, duanZuBZTexts]);

  const handleCopy = async () => {
    await copyText(numbers.join(' '));
    setCopied(true);
  };

  return (
    <div style={{ border: `2px solid ${accent.border}`, overflow: 'hidden', ...shellStyle(accent.border, accent.bg) }}>
      <div style={{
        padding: '6px 10px', background: headBg(accent.head), boxShadow: HEAD_BOX_SHADOW, color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 15, fontWeight: 800, textShadow: HEAD_TEXT_SHADOW }}>{title}</span>
          <span style={{
            fontSize: 12, fontWeight: 800, color: accent.head,
            background: '#fff', borderRadius: 10, padding: '1px 8px', whiteSpace: 'nowrap',
            boxShadow: '0 2px 6px rgba(0,0,0,0.28), inset 0 1px 0 rgba(255,255,255,0.9)',
          }}>
            {numbers.length} 注
          </span>
        </div>
        {logic ? (
          <span style={{ fontSize: 15, fontWeight: 800, opacity: 0.95, textShadow: HEAD_TEXT_SHADOW }}>{logic}</span>
        ) : null}
      </div>
      {renderStat100Bar(stat, accent)}
      <div style={{ padding: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{
          flex: 1, minWidth: 0, fontSize: 11, fontFamily: 'Consolas,monospace', lineHeight: '16px',
          padding: 4, border: `1px solid ${accent.border}88`, borderRadius: 4,
          background: '#fff', color: accent.head, whiteSpace: 'nowrap', overflowX: 'auto',
          boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.08)',
        }}>
          {numbers.join(' ') || '—'}
        </div>
        <button
          onClick={handleCopy}
          style={{
            fontSize: 12, fontWeight: 700, padding: '2px 12px', lineHeight: '18px', whiteSpace: 'nowrap',
            cursor: 'pointer', borderRadius: 4,
            ...copyBtnStyle(copied),
          }}
        >
          {copied ? '✓' : '复制'}
        </button>
      </div>
    </div>
  );
}

/**
 * 复刻页杀号-容错差集交集模块：杀号 = （智取容错high 减 智取容错low）与（博众容错high 减 博众容错low）两差集的交集
 * （与研究页容错减容错差集交集杀号验证同口径：1000 注口径、组六与组三均参与），取最新未开奖期，号码一排显示；
 * 模块内附近100期对错百分比行。
 */
export function ShaHaoChaJiModule({ title, accent, zqText, bzText, high = 6, low = 5, fullData, decompTexts, bozhongTexts }) {
  const [copied, setCopied] = useState(false);

  const numbers = useMemo(() => {
    const diff = (text, high, low) => {
      const groups = parseDecompGroups(text || '');
      if (groups.length === 0) return null;
      const levels = computeRongCuo(groups).levels;
      const hi = levels.find(l => l.level === high);
      const lo = levels.find(l => l.level === low);
      if (!hi || !lo) return null;
      const loSet = new Set(lo.numbers);
      return new Set(hi.numbers.filter(n => !loSet.has(n)));
    };
    const a = diff(zqText, high, low);
    const b = diff(bzText, high, low);
    if (!a || !b) return [];
    return [...a].filter(n => b.has(n)).sort();
  }, [zqText, bzText, high, low]);

  const stat = useMemo(() => killStat100(fullData, (rec) => {
    const diffOf = (texts) => {
      const groups = parseDecompGroups((texts && texts[rec.issue]) || '');
      if (groups.length === 0) return null;
      const levels = computeRongCuo(groups).levels;
      const hi = levels.find(l => l.level === high);
      const lo = levels.find(l => l.level === low);
      if (!hi || !lo) return null;
      const loSet = new Set(lo.numbers);
      return new Set(hi.numbers.filter(n => !loSet.has(n)));
    };
    const a = diffOf(decompTexts);
    const b = diffOf(bozhongTexts);
    if (!a || !b) return null;
    return [...a].filter(n => b.has(n));
  }), [fullData, decompTexts, bozhongTexts, high, low]);

  const handleCopy = async () => {
    await copyText(numbers.join(' '));
    setCopied(true);
  };

  return (
    <div style={{ border: `2px solid ${accent.border}`, overflow: 'hidden', ...shellStyle(accent.border, accent.bg) }}>
      <div style={{
        padding: '6px 10px', background: headBg(accent.head), boxShadow: HEAD_BOX_SHADOW, color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 15, fontWeight: 800, textShadow: HEAD_TEXT_SHADOW }}>{title}</span>
          <span style={{
            fontSize: 12, fontWeight: 800, color: accent.head,
            background: '#fff', borderRadius: 10, padding: '1px 8px', whiteSpace: 'nowrap',
            boxShadow: '0 2px 6px rgba(0,0,0,0.28), inset 0 1px 0 rgba(255,255,255,0.9)',
          }}>
            {numbers.length} 注
          </span>
        </div>
      </div>
      {renderStat100Bar(stat, accent)}
      <div style={{ padding: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{
          flex: 1, minWidth: 0, fontSize: 11, fontFamily: 'Consolas,monospace', lineHeight: '16px',
          padding: 4, border: `1px solid ${accent.border}88`, borderRadius: 4,
          background: '#fff', color: accent.head, whiteSpace: 'nowrap', overflowX: 'auto',
          boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.08)',
        }}>
          {numbers.join(' ') || '—'}
        </div>
        <button
          onClick={handleCopy}
          style={{
            fontSize: 12, fontWeight: 700, padding: '2px 12px', lineHeight: '18px', whiteSpace: 'nowrap',
            cursor: 'pointer', borderRadius: 4,
            ...copyBtnStyle(copied),
          }}
        >
          {copied ? '✓' : '复制'}
        </button>
      </div>
    </div>
  );
}

/**
 * 复刻页初筛·次筛·三筛·四筛·五筛组号逻辑说明模块：主表五个筛列的组号口径简单描述，置于两个差集交集杀号模块下方
 */
export function ShaiLogicModule({ title = '初筛·次筛·三筛·四筛·五筛 组号逻辑', accent = { bg: '#e3f2fd', border: '#1976d2', head: '#1565c0' } }) {
  const rows = [
    { label: '初筛', text: '综合池（1000注滤除杀150注列 + 开奖号杀号列 + 容错10列 + 容错列）中的组三号码与全部豹子号（000至999），加上智取分解容错9与博众分解容错9的交集号码，再加旧链四筛池（综合池依次经原次筛、三筛、四筛，固定不变）中的容错0号码（智取或博众单边容错0）' },
    { label: '次筛', text: '当期初筛池滤除断1-2、杀6-5、杀8-7三列号码后的剩余池' },
    { label: '三筛', text: '次筛组六形态号码与智取博众同档容错9交取交集，加次筛中智取、博众单边容错0及组三、豹子号码原样并入，再滤除智取容错0与博众容错0的交集号码' },
    { label: '四筛', text: '三筛池滤除智取博众同档容错1交号码后的剩余池，再并入全部豹子号（000至999）' },
  ];
  return (
    <div style={{ border: `2px solid ${accent.border}`, overflow: 'hidden', ...shellStyle(accent.border, accent.bg) }}>
      <div style={{ padding: '6px 10px', background: headBg(accent.head), boxShadow: HEAD_BOX_SHADOW, color: '#fff', fontSize: 15, fontWeight: 800, textShadow: HEAD_TEXT_SHADOW }}>{title}</div>
      <div style={{ padding: 8, display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 4 }}>
        {rows.map(r => (
          <div key={r.label} style={{ border: `1px solid ${accent.border}`, padding: '4px 8px', display: 'flex', gap: 8, alignItems: 'flex-start', ...cardStyle(accent.border) }}>
            <span style={{ fontSize: 16, fontWeight: 800, color: accent.head, whiteSpace: 'nowrap' }}>{r.label}</span>
            <span style={{ fontSize: 16, color: '#333', lineHeight: '26px' }}>{r.text}</span>
          </div>
        ))}
      </div>
      <div style={{ padding: '0 8px 8px' }}>
        <div style={{ border: `1px solid ${accent.border}`, padding: '4px 8px', display: 'flex', gap: 8, alignItems: 'flex-start', ...cardStyle(accent.border) }}>
          <span style={{ fontSize: 16, fontWeight: 800, color: accent.head, whiteSpace: 'nowrap' }}>五筛</span>
          <span style={{ fontSize: 16, color: '#333', lineHeight: '26px' }}>四筛号码池滤除遗漏列（开奖前遗漏达2300期及以上）与合并杀号列号码的交集号后的剩余池；交集为空时与四筛相同</span>
        </div>
      </div>
    </div>
  );
}
