import { useState, useMemo, useRef, useLayoutEffect } from 'react';
import { parseDecompGroups, computeRongCuo, yingMaSetOfKjSha, isHanDanByYingMa } from '../utils/decompRongCuo.js';

// ============================================================
// 分解容错结果面板：智取分解（黄）/ 博众分解（绿）并排 + 本期容错（交集）
//
// 布局锁定：
//   - 智取、博众两模块并排、等高贴边（flex + alignItems:stretch）
//   - 每个模块内 3×3 网格 = 容错1~9（9格）+ 无容错（底部整行）
//   - 本期容错模块独占一行，repeat(9,1fr) 单行九格
//   - 模块自上而下：智取/博众并排 → 本期容错 → 容错1-5合并频次（用户要求置底）
// 数据锁定：号码默认隐藏仅暴露注数，点「显示」展开，点「复制」一键复制
// ============================================================

const CALC_TINTS = ['#f57f17', '#1b5e20', '#1565c0', '#00838f', '#558b2f', '#ad1457', '#6a1b9a', '#c62828'];
const ACCENT = {
  zq: { bg: '#fffde7', border: '#f9a825', head: '#f57f17', tag: '智取' },
  bz: { bg: '#e8f5e9', border: '#43a047', head: '#1b5e20', tag: '博众' },
};
// 首页模块主题色（2026-12-24 用户定同色系深浅六档）：福彩3D红系、排列三蓝系，六模块框各一档便於分辨
const HUES = {
  red: { bb: '#b71c1c', l3: '#e53935', zq: '#d32f2f', bz: '#ff7043', pzq: '#d81b60', pbz: '#7b1fa2', frame: '#c0392b', chipA: '#e74c3c', chipB: '#c0392b', bbBg: '#ffebee', total: '#c62828', myBg: '#fff5f4' },
  blue: { bb: '#0d47a1', l3: '#1e88e5', zq: '#42a5f5', bz: '#283593', pzq: '#00838f', pbz: '#5e35b1', frame: '#1565c0', chipA: '#42a5f5', chipB: '#1565c0', bbBg: '#e8f1fd', total: '#1565c0', myBg: '#e3f2fd' },
};
// 2026-12-24 用户定16格互不同色：家族大框内四格用本框色系由浅到深四档（底渐变起止=混白比例，边框与字=混黑比例）
const mixHex = (a, b, t) => {
  const pa = [1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map(i => parseInt(b.slice(i, i + 2), 16));
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
};
const FAM_BG_FROM = [0.45, 0.33, 0.21, 0.09];
const FAM_BG_TO = [0.35, 0.23, 0.11, 0.02];
// 深档底色饱和度高改白字保对比，浅档用本色系混黑深字；边框统一本色系混黑
const famInk = (accent, li) => (li >= 2 ? '#ffffff' : mixHex(accent, '#000000', 0.45));
const famBorder = accent => mixHex(accent, '#000000', 0.35);

/**
 * 把「无容错」号码和「容错1交集」号码从分解面板的容错1~8 展示中剔除。
 * 这些号码只保留在右侧「保本投注」框里，不再作为可投注的容错候选出现。
 *
 * 注意：errorCount 只取决于号码本身与 20 组分解式，与候选集无关，所以这一步是
 * 纯展示层过滤 —— 不能真的把它们从 computeRongCuo 的候选集里拿掉，否则
 * 「无容错」格恒为 0（自我否定），且 直选高倍框 会立刻把它重新收回来形成死循环。
 * 「无容错」格本身保留，它正是这批号码的出处。
 */
function excludeWuAndJiaoJi(result, wuSet, jiaoJiSet) {
  if (!result || !result.valid) return result;
  const excludeSet = new Set([...wuSet, ...jiaoJiSet]);
  if (excludeSet.size === 0) return result;
  const map = (cell) => {
    const numbers = cell.numbers.filter(n => !excludeSet.has(n));
    const zuLiu = numbers.filter(n => new Set(n.split('')).size === 3).length;
    return { ...cell, numbers, count: numbers.length, zuLiu, zuSan: numbers.length - zuLiu };
  };
  return {
    ...result,
    levels: result.levels.map(map),
    eliminated: result.eliminated.filter(n => !excludeSet.has(n)),
    // 无容错+容错1交集号码必然全部来自候选集，故直接减去其个数
    total: Math.max(0, result.total - excludeSet.size),
  };
}

/**
 * 容错5滤余交集：（智取容错9 ∩ 博众容错9）先各自滤掉本侧容错5，再取两侧剩余交集。
 * 与投注策略「容错5滤余交集」格同口径；levels 为累计口径（levels[k]=容错k+1），
 * 故这批号码两侧 errorCount 均在 6~9，只出现在两模块的容错6~9 格里。
 */
function rc5LuYuJiaoJiNumbers(zqL, bzL) {
  if (!zqL || !bzL || !zqL[8] || !bzL[8] || !zqL[4] || !bzL[4]) return [];
  const j9Set = new Set(zqL[8].numbers);
  const j9 = bzL[8].numbers.filter(n => j9Set.has(n));
  const z5 = new Set(zqL[4].numbers);
  const b5 = new Set(bzL[4].numbers);
  const remZ = j9.filter(n => !z5.has(n));
  const remBSet = new Set(j9.filter(n => !b5.has(n)));
  return remZ.filter(n => remBSet.has(n));
}

/** 把指定号码集合从分解结果的容错1~9格与淘汰列表中剔除（纯展示层过滤，无容错格不动；集合成员必在候选池内，total 同步扣减） */
function excludeSetFromLevels(result, set) {
  if (!result || !result.valid || set.size === 0) return result;
  const map = (cell) => {
    const numbers = cell.numbers.filter(n => !set.has(n));
    const zuLiu = numbers.filter(n => new Set(n.split('')).size === 3).length;
    return { ...cell, numbers, count: numbers.length, zuLiu, zuSan: numbers.length - zuLiu };
  };
  return {
    ...result,
    levels: result.levels.map(map),
    eliminated: result.eliminated.filter(n => !set.has(n)),
    total: Math.max(0, result.total - set.size),
  };
}

/** 复制按钮：即时反馈，避免等待 clipboard promise 造成的迟滞 */
function CopyBtn({ text, disabled, bigSquare = false, raised = false }) {
  const [done, setDone] = useState(false);
  return (
    <button
      disabled={disabled || !text}
      onClick={(e) => {
        e.stopPropagation();
        if (!text) return;
        const finish = () => { setDone(true); };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(finish).catch(() => {
            const ta = document.createElement('textarea');
            ta.value = text; document.body.appendChild(ta); ta.select();
            try { document.execCommand('copy'); } catch { /* 忽略 */ }
            document.body.removeChild(ta); finish();
          });
        } else {
          const ta = document.createElement('textarea');
          ta.value = text; document.body.appendChild(ta); ta.select();
          try { document.execCommand('copy'); } catch { /* 忽略 */ }
          document.body.removeChild(ta); finish();
        }
      }}
      style={{
        fontSize: 11, padding: '1px 6px', cursor: disabled || !text ? 'default' : 'pointer',
        border: `1px solid ${done ? '#2e7d32' : '#bbb'}`, borderRadius: 3,
        background: done ? '#c8e6c9' : '#fff', color: done ? '#1b5e20' : '#555',
        fontWeight: 600, lineHeight: '16px', minWidth: 36, textAlign: 'center',
        ...(bigSquare ? { width: 32, height: 32, boxSizing: 'border-box', minWidth: 0, padding: 0, fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center' } : {}),
        ...(raised ? { width: 44, height: 44, boxSizing: 'border-box', minWidth: 0, padding: 0, fontSize: 14, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 10, border: `1px solid ${done ? '#2e7d32' : '#8aa2b8'}`, background: done ? '#c8e6c9' : 'linear-gradient(180deg,#ffffff,#d8dfe7)', color: done ? '#1b5e20' : '#14181c', boxShadow: '0 3px 10px rgba(0,0,0,.45), inset 0 1px 0 #fff, inset 0 -2px 5px rgba(0,0,0,.14)' } : {}),
      }}
    >
      {done ? '✓' : '复制'}
    </button>
  );
}

/**
 * 单个容错等级格子
 * @param {{label:string,labelLines?:string[],count:number,numbers:string[],zuLiu:number,zuSan:number}} cell
 * @param {string} accent 主题色
 * @param {boolean} isNone 是否无容错（errorCount===0，最严等级）
 */
/** 中奖漂浮徽章：等边正方形漂在模块正面，边长=模块高度 */
function FloatZhongBadge({ show }) {
  const ref = useRef(null);
  const [side, setSide] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current && ref.current.parentElement;
    if (!el) return;
    const update = () => setSide(el.clientHeight);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <span
      ref={ref}
      style={{
        position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)',
        width: side, height: side,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: Math.round(side * 0.55), fontWeight: 900, lineHeight: 1,
        color: '#c62828', background: 'rgba(255, 200, 200, 0.85)',
        borderRadius: 6, boxShadow: '0 6px 16px rgba(198, 40, 40, 0.35)',
        pointerEvents: 'none', zIndex: 2,
        visibility: show && side ? 'visible' : 'hidden',
        animation: 'zhFloat 2.6s ease-in-out infinite',
      }}
    >
      <style>{'@keyframes zhFloat{0%,100%{transform:translate(-50%,-50%) translateY(0)}50%{transform:translate(-50%,-50%) translateY(-4px)}}'}</style>
      中
    </span>
  );
}

function LevelCell({ cell, accent, isNone, hideZu = false, hideOpen = false, showBei = false, beiText: beiTextProp, onBeiText, bg, bgFrom = null, ink = null, verify = null, spanAll = false, amountText = '' }) {
  const [open, setOpen] = useState(false);
  const [localBei, setLocalBei] = useState('1');
  const beiText = beiTextProp !== undefined ? beiTextProp : localBei;
  const setBeiText = onBeiText || setLocalBei;
  const bei = Math.max(1, parseInt(beiText, 10) || 1);
  const cellRef = useRef(null);
  const innerRef = useRef(null);
  const [cw, setCw] = useState(0);
  const [ih, setIh] = useState(0);
  const [iw, setIw] = useState(0);
  useLayoutEffect(() => {
    const el = cellRef.current;
    if (!el) return;
    const update = () => setCw(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useLayoutEffect(() => {
    if (innerRef.current) {
      setIh(innerRef.current.offsetHeight);
      setIw(innerRef.current.offsetWidth);
    }
  });
  if (cell.isHeader) {
    return (
      <div style={{
        border: `1px solid ${cell.accent}`, borderRadius: 6, background: `linear-gradient(180deg, ${cell.accent}2e 0%, ${cell.accent}14 100%)`,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: spanAll ? '2px 6px' : '4px 6px', minWidth: 0,
        gridColumn: spanAll ? '1 / -1' : undefined,
        boxShadow: `0 2px 6px ${cell.accent}33, inset 0 1px 0 rgba(255, 255, 255, .6)`,
      }}>
        <span style={{ fontSize: 14, fontWeight: 900, color: cell.accent, whiteSpace: 'nowrap' }}>{cell.label}</span>
      </div>
    );
  }
  const empty = cell.count === 0;
  const labelNode = cell.labelLines ? (
    <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-start', lineHeight: '14px' }}>
      {cell.labelLines.map(t => <span key={t}>{t}</span>)}
    </span>
  ) : cell.label;
  const hit = verify ? cell.numbers.includes(verify) : false;
  const stepStyle = { border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 13, fontWeight: 800, color: '#555', lineHeight: 1, padding: '0 3px' };
  const rootStyle = {
    border: `1px solid ${empty ? '#ddd' : accent}`, borderRadius: 6,
    background: empty ? '#fafafa' : `linear-gradient(180deg, ${bgFrom || '#ffffff'} 0%, ${bg || `${accent}1a`} 100%)`, padding: '4px 6px',
    display: 'flex', flexDirection: 'column',
    gap: 2, minWidth: 0, position: 'relative',
    gridColumn: spanAll ? '1 / -1' : undefined,
    boxShadow: hit
      ? `0 0 0 2px #c62828, 0 3px 8px ${accent}40`
      : (empty ? undefined : `0 3px 8px ${accent}40, inset 0 1px 0 rgba(255, 255, 255, .9), inset 0 -2px 0 ${accent}26`),
    opacity: empty ? 0.55 : (verify && !hit ? 0.5 : 1),
  };
  const numbersBox = open && !empty && (
    <div style={{
      fontSize: 11, color: '#444', fontFamily: 'Consolas,monospace', lineHeight: '15px',
      wordBreak: 'break-all', maxHeight: 76, overflowY: 'auto', background: '#fcfcfc',
      border: '1px dashed #ddd', borderRadius: 3, padding: 3,
    }}>
      {cell.numbers.join(' ')}
    </div>
  );
  if (showBei) {
    // 整格一行（无显示号码）：按格宽整体等比缩放（transform 缩放不受浏览器最小字号限制，Chrome109 同样生效）
    const designW = iw || 200;
    const scale = cw > 12 ? Math.min(1, (cw - 12) / designW) : 1;
    return (
      <div ref={cellRef} style={rootStyle}>
        <div style={{ height: ih * scale, minWidth: 0 }}>
          <div ref={innerRef} style={{ width: 'max-content', minWidth: '100%', transform: `scale(${scale})`, transformOrigin: 'top left', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'nowrap' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: isNone ? '#c62828' : '#333', whiteSpace: 'nowrap' }}>{labelNode}</span>
            <span style={{ fontSize: 20, fontWeight: 800, color: empty ? '#999' : (ink || accent), lineHeight: '22px' }}>{cell.count}</span>
            <span style={{ fontSize: 11, color: '#888' }}>注</span>
            {amountText && <span style={{ fontSize: 13, fontWeight: 800, color: '#c62828', whiteSpace: 'nowrap' }}>{amountText}</span>}
            <span style={{ marginLeft: 'auto' }}><CopyBtn text={cell.numbers.join(' ')} disabled={empty} bigSquare /></span>
            <div style={{ display: 'flex', alignItems: 'center', height: 32, boxSizing: 'border-box', border: '1px solid #bbb', borderRadius: 3, background: '#fff' }}>
              <button onClick={() => setBeiText(String(Math.max(1, bei - 1)))} style={stepStyle}>−</button>
              <input
                value={beiText}
                inputMode="numeric"
                onChange={e => setBeiText(e.target.value.replace(/\D/g, '').slice(0, 4))}
                onBlur={() => { if (!beiText) setBeiText('1'); }}
                title="投注倍数"
                style={{ width: 32, border: 'none', background: 'transparent', textAlign: 'center', fontSize: 12, fontWeight: 700, color: '#555', padding: 0, outline: 'none' }}
              />
              <button onClick={() => setBeiText(String(Math.min(9999, bei + 1)))} style={stepStyle}>＋</button>
            </div>
          </div>
        </div>
        <FloatZhongBadge show={hit} />
      </div>
    );
  }
  return (
    <div style={rootStyle}>
      <div style={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap', rowGap: 2 }}>
        <span style={{
          fontSize: 12, fontWeight: 700, color: isNone ? '#c62828' : '#333',
          whiteSpace: 'nowrap',
        }}>
          {labelNode}
        </span>
        <span style={{ fontSize: 16, fontWeight: 800, color: empty ? '#999' : (ink || accent), lineHeight: '18px', flex: 'none' }}>
          {cell.count}
        </span>
        <span style={{ fontSize: 11, color: '#888', flex: 'none' }}>注</span>
        {!hideZu && (
          <span style={{ fontSize: 11, color: '#999', whiteSpace: 'nowrap', flex: 'none' }}>
            组六{cell.zuLiu}/组三{cell.zuSan}
          </span>
        )}
        <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 4, flex: 'none' }}>
          {!empty && !hideOpen && (
            <button
              onClick={() => setOpen(o => !o)}
              style={{
                fontSize: 11, padding: '1px 4px', cursor: 'pointer',
                border: '1px solid #ddd', borderRadius: 3, background: '#f5f5f5', color: '#666',
              }}
            >
              {open ? '隐藏号码' : '显示号码'}
            </button>
          )}
          <CopyBtn text={cell.numbers.join(' ')} disabled={empty} />
        </span>
      </div>
      {numbersBox}
      <FloatZhongBadge show={hit} />
    </div>
  );
}

/** 智取 / 博众 单模块：3×3 网格容错1~9，无容错底部整行 */
function DecompModule({ title, issue, result, theme }) {
  const c = ACCENT[theme];
  // 3×3 = 容错1..9 + 无容错（底部整行）
  const cells = useMemo(() => (result && result.valid
    ? [...result.levels, result.none]
    : []), [result]);

  return (
    <div style={{
      flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column',
      border: `2px solid ${c.border}`, borderRadius: 6, background: c.bg, overflow: 'hidden',
    }}>
      <div style={{
        padding: '6px 10px', background: c.border, color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
      }}>
        <span style={{ fontSize: 15, fontWeight: 800 }}>{title}</span>
        <span style={{ fontSize: 12, fontWeight: 600, opacity: 0.95 }}>
          {issue ? `${issue} 期` : '—'}
          {result && result.valid ? ` · ${result.groupCount} 组分解 · 候选${result.total}注(取自直选高倍模块号码池，已剔无容错)` : ''}
        </span>
      </div>

      <div style={{ padding: 8, flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {result && result.valid ? (
          result.total === 0 ? (
            <div style={{
              flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 13, color: '#999', minHeight: 120, textAlign: 'center', padding: 12,
            }}>
              《直选高倍》未提供组六号码<br />请先在上方「直选高倍」列中录入号码（组三不参与分解容错）
            </div>
          ) : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
              {cells.slice(0, 9).map(cell => (
                <LevelCell key={cell.label} cell={cell} accent={c.head} />
              ))}
              {cells.slice(9).map(cell => (
                <div key={cell.label} style={{ gridColumn: '1 / -1' }}>
                  <LevelCell cell={cell} accent="#c62828" isNone />
                </div>
              ))}
            </div>

            {result.eliminated.length > 0 && (
              <div style={{
                fontSize: 11, color: '#8d6e63', background: '#efebe9',
                border: '1px solid #d7ccc8', borderRadius: 3, padding: '3px 6px',
              }} title={result.eliminated.join(' ')}>
                另有 <b>{result.eliminated.length}</b> 注 errorCount &gt; 9，容错9 仍淘汰
              </div>
            )}

          </>
          )
        ) : (
          <div style={{
            flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 13, color: '#999', minHeight: 120, textAlign: 'center', padding: 12,
          }}>
            暂无分解条件<br />请在表格「{c.tag}分解」下期行的文本框中录入 20 组分解数据
          </div>
        )}
      </div>
    </div>
  );
}

/** 容错1-5 合并频次：智取+博众 容错1~5 号码合并后按出现次数降序排列 */
function MergeFreqModule({ decompIssue, bozhongIssue, decompResult, bozhongResult }) {
  // 同期约束：与交集一致，跨期合并无意义
  const sameIssue = !!decompIssue && decompIssue === bozhongIssue;

  const freq = useMemo(() => {
    if (!sameIssue) return null;
    if (!decompResult || !decompResult.valid || !bozhongResult || !bozhongResult.valid) return null;
    if (decompResult.total === 0 || bozhongResult.total === 0) return null;
    const count = new Map();
    const push = (nums) => { for (const n of nums) count.set(n, (count.get(n) || 0) + 1); };
    // 容错1~5 = levels[0..4]（累计语义，号码在容错e~5 各出现一次）
    for (let i = 0; i < 5; i++) {
      push(decompResult.levels[i].numbers);
      push(bozhongResult.levels[i].numbers);
    }
    const arr = [...count.entries()].map(([num, c]) => ({ num, c }));
    arr.sort((a, b) => (b.c - a.c) || (a.num < b.num ? -1 : 1));   // 次数降序，同次数按号码升序
    return arr;
  }, [sameIssue, decompResult, bozhongResult]);

  const maxC = freq && freq.length ? freq[0].c : 0;

  // 按出现次数分组（次数从多到少），号码不显示、仅在复制时带出
  const groups = [];
  if (freq) {
    const m = new Map();
    for (const f of freq) { if (!m.has(f.c)) m.set(f.c, []); m.get(f.c).push(f.num); }
    for (const [c, nums] of m.entries()) groups.push({ c, nums });
    groups.sort((a, b) => b.c - a.c);   // 出现次数最多到最少
  }
  return (
    <div style={{ border: '2px solid #7b1fa2', borderRadius: 6, background: '#f3e5f5', overflow: 'hidden' }}>
      <div style={{
        padding: '6px 10px', background: '#7b1fa2', color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
      }}>
        <span style={{ fontSize: 15, fontWeight: 800 }}>容错1-5 合并频次（智取+博众）</span>
        <span style={{ fontSize: 12, fontWeight: 600, opacity: 0.95 }}>
          {sameIssue ? `${decompIssue} 期` : '目标期不一致'} · 按出现次数降序
        </span>
      </div>
      <div style={{ padding: 8 }}>
        {freq ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
              <span style={{ fontSize: 12, color: '#6a1b9a', fontWeight: 700 }}>
                去重 {freq.length} 个号码 · 最高出现 {maxC} 次
              </span>
              <CopyBtn text={freq.map(f => f.num).join(' ')} disabled={freq.length === 0} />
            </div>
            {/* 号码不显示：仅展示出现次数（降序），每个次数下方给复制按钮；格子等宽横向铺满整行 */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {groups.map(g => (
                <div key={g.c} style={{
                  flex: 1, minWidth: 0,
                  border: '1px solid #7b1fa2', borderRadius: 4, background: '#fff',
                  padding: '4px 8px', display: 'flex', flexDirection: 'column',
                  alignItems: 'center', gap: 2,
                }}>
                  <span style={{ fontSize: 18, fontWeight: 800, color: '#6a1b9a', lineHeight: '20px' }}>{g.c}</span>
                  <span style={{ fontSize: 11, color: '#888' }}>次 · {g.nums.length} 个号码</span>
                  <CopyBtn text={g.nums.join(' ')} />
                </div>
              ))}
            </div>
          </>
        ) : (
          <div style={{ fontSize: 13, color: '#999', textAlign: 'center', padding: 16 }}>
            {!sameIssue
              ? `智取目标期 ${decompIssue || '—'} 与博众目标期 ${bozhongIssue || '—'} 不一致，暂停合并`
              : '需智取与博众分解条件及直选高倍组六候选均已就绪后合并'}
          </div>
        )}
      </div>
    </div>
  );
}

/** 本期容错：智取与博众同等级号码取交集（只保留重复号码），单行九格 */
function InterModule({ decompIssue, bozhongIssue, decompResult, bozhongResult }) {
  // 【同期约束】交集只在智取与博众目标期为同一期时才有意义。
  // 两者分解数据更新进度不同时（如智取已录入 26243、博众仍停在 26193），
  // 跨期取交集会得到无意义的结果，此时直接拒算并提示，不静默输出错误数字
  const sameIssue = !!decompIssue && decompIssue === bozhongIssue;

  const cells = useMemo(() => {
    if (!sameIssue) return [];
    if (!decompResult || !decompResult.valid || !bozhongResult || !bozhongResult.valid) return [];
    // 候选集为空（直选大底无组六）时交集无意义，降级为提示而非十个 0 格
    if (decompResult.total === 0 || bozhongResult.total === 0) return [];
    const inter = (a, b) => {
      const bs = new Set(b);
      const nums = a.filter(n => bs.has(n)).sort();
      let zuLiu = 0;
      for (const n of nums) if (new Set(n.split('')).size === 3) zuLiu++;
      return { count: nums.length, numbers: nums, zuLiu, zuSan: nums.length - zuLiu };
    };
    const out = [];
    for (let i = 0; i < decompResult.levels.length; i++) {
      const r = inter(decompResult.levels[i].numbers, bozhongResult.levels[i].numbers);
      out.push({ label: decompResult.levels[i].label, ...r });
    }
    const n0 = inter(decompResult.none.numbers, bozhongResult.none.numbers);
    out.push({ label: '无容错', ...n0 });
    return out;
  }, [sameIssue, decompResult, bozhongResult]);

  return (
    <div style={{
      border: '2px solid #5c6bc0', borderRadius: 6, background: '#e8eaf6', overflow: 'hidden',
    }}>
      <div style={{
        padding: '6px 10px', background: '#5c6bc0', color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
      }}>
        <span style={{ fontSize: 15, fontWeight: 800 }}>
          本期容错（{sameIssue ? `${decompIssue} 期` : '目标期不一致'} 智取博众 交集）
        </span>
        <span style={{ fontSize: 12, opacity: 0.95 }}>取交集（只保留重复号码），无容错至容错9</span>
      </div>
      <div style={{ padding: 8 }}>
        {cells.length > 0 ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6 }}>
            {cells.map((cell, i) => (
              <LevelCell
                key={cell.label}
                cell={cell}
                accent={i === cells.length - 1 ? '#c62828' : '#283593'}
                isNone={i === cells.length - 1}
              />
            ))}
          </div>
        ) : (
          <div style={{ fontSize: 13, color: '#999', textAlign: 'center', padding: 16 }}>
            {!sameIssue
              ? `智取目标期 ${decompIssue || '—'} 与博众目标期 ${bozhongIssue || '—'} 不一致，跨期取交集无意义，已暂停计算。请把两套分解条件录到同一期。`
              : (decompResult && decompResult.valid && bozhongResult && bozhongResult.valid && (decompResult.total === 0 || bozhongResult.total === 0))
                ? '《直选高倍》的组六候选为空，交集暂停计算'
                : '需智取与博众分解条件均已录入后计算交集'}
          </div>
        )}
      </div>
    </div>
  );
}

/** 投注策略：容错1原样 + 智3博3交集 + 8滤3剩余 + 2滤双方1，各格独立复制 */
function StrategyModule({ decompIssue, bozhongIssue, decompResult, bozhongResult, strategyExtraNumbers = [], reservedPools = { jiaoji: [], zonghe: [] }, twoCol = false, mergeKillNumbers = [], familyTexts = {}, appHue = 'red' }) {
  const HUE = HUES[appHue === 'blue' ? 'blue' : 'red'];
  const sameIssue = !!decompIssue && decompIssue === bozhongIssue;
  const ready = !!decompResult && decompResult.valid && !!bozhongResult && bozhongResult.valid
    && decompResult.total > 0 && bozhongResult.total > 0;

  // 容器宽度自适应：twoCol 恒 2排2列，完整视图窄窗降列；单列时各格整行，控件行允许换行
  const wrapRef = useRef(null);
  const [wrapW, setWrapW] = useState(0);
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setWrapW(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const cols = twoCol ? 2 : (wrapW > 0 && wrapW < 300 ? 1 : (wrapW > 0 && wrapW < 640 ? 2 : 4));

  // 研究页合并杀号：当期杀号号码从本模块每组号码中剔除（期号对应）
  const killSet = useMemo(() => new Set(mergeKillNumbers || []), [mergeKillNumbers]);
  const stripResult = (r) => {
    if (!r || !r.valid || killSet.size === 0) return r;
    const map = c => {
      const numbers = c.numbers.filter(n => !killSet.has(n));
      const zuLiu = numbers.filter(n => new Set(n.split('')).size === 3).length;
      return { ...c, numbers, count: numbers.length, zuLiu, zuSan: numbers.length - zuLiu };
    };
    return { ...r, levels: r.levels.map(map), none: map(r.none) };
  };
  const fzq = useMemo(() => stripResult(decompResult), [decompResult, killSet]);
  const fbz = useMemo(() => stripResult(bozhongResult), [bozhongResult, killSet]);
  // 保本格不剔合并杀号：合计回到基础池全量口径（2026-12-24 用户定）
  const fExtra = strategyExtraNumbers;

  const stat = nums => {
    const zuLiu = nums.filter(n => new Set(n.split('')).size === 3).length;
    return { count: nums.length, numbers: nums, zuLiu, zuSan: nums.length - zuLiu };
  };

  // 家谱第三级三格+第四级16组（与复刻页 FamilyTreeModule 同公式）：池=第三级组六（预留行八筛含胆码滤除组三与四组容错0交集），四分支各四层；含胆码口径2026-12-26改为开奖号杀号对应码三条件任一
  const familyCells = useMemo(() => {
    const base = (reservedPools || {}).bashai || [];
    if (!sameIssue || base.length === 0) return null;
    const yingSet = yingMaSetOfKjSha((reservedPools || {}).kjShaHao);
    const hanDan = base.filter(n => isHanDanByYingMa(n, yingSet));
    const isZu3 = n => n[0] === n[1] || n[1] === n[2] || n[0] === n[2];
    const zu3Set = new Set(hanDan.filter(isZu3));
    const keys = ['zq', 'bz', 'pzq', 'pbz'];
    const groups = {};
    keys.forEach(k => { groups[k] = parseDecompGroups((familyTexts || {})[k] || ''); });
    const bucketsOf = (k, poolArg) => (groups[k].length > 0 ? computeRongCuo(groups[k], poolArg).buckets : {});
    const cum = (buckets, k) => {
      const out = [];
      for (let e = 1; e <= k; e++) if (buckets[e]) out.push(...buckets[e]);
      return out;
    };
    const intersect = (a, b) => {
      const s = new Set(b);
      return a.filter(n => s.has(n));
    };
    const diff = (a, b) => {
      const s = new Set(b || []);
      return a.filter(n => !s.has(n));
    };
    let wuRC = hanDan.slice();
    keys.forEach(k => { wuRC = intersect(wuRC, bucketsOf(k, hanDan)[0] || []); });
    const wuSet = new Set(wuRC);
    const zu6 = hanDan.filter(n => !zu3Set.has(n) && !wuSet.has(n));
    const B = {};
    keys.forEach(k => { B[k] = bucketsOf(k, zu6); });
    const inter = idx => keys.reduce((acc, k) => intersect(acc, cum(B[k], idx)), zu6.slice());
    const tol4 = inter(4);
    const tol3 = inter(3);
    const branches = [
      { key: 'zq', chip: '智取', accent: HUE.zq },
      { key: 'bz', chip: '博众', accent: HUE.bz },
      { key: 'pzq', chip: '前智', accent: HUE.pzq },
      { key: 'pbz', chip: '前博', accent: HUE.pbz },
    ].map(b => ({
      ...b,
      layers: [
        { label: '一层', calcLabel: `${b.chip}一层`, ...stat(diff(cum(B[b.key], 3), tol4)) },
        { label: '二层', calcLabel: `${b.chip}二层`, ...stat(diff(cum(B[b.key], 2), tol3)) },
        { label: '三层', calcLabel: `${b.chip}三层`, ...stat(cum(B[b.key], 2)) },
        { label: '四层', calcLabel: `${b.chip}四层`, ...stat(cum(B[b.key], 1)) },
      ],
    }));
    // 第三级三格简称（2026-12-24 用户定）：组六/容4交/容3交，配色同复刻页家谱第三级节点
    const level3 = [
      { label: '组六', accent: '#2e7d32', ...stat(zu6) },
      { label: '容4交', accent: '#6a1b9a', ...stat(tol4) },
      { label: '容3交', accent: '#283593', ...stat(tol3) },
    ];
    return { branches, level3 };
  }, [sameIssue, reservedPools, familyTexts, appHue]);
  const familyAll = familyCells ? [...familyCells.level3, ...familyCells.branches.flatMap(b => b.layers)] : [];

  const cells = useMemo(() => {
    if (!ready || !sameIssue) return null;
    const zqL = fzq.levels;
    const bzL = fbz.levels;
    const diff = (a, ...excludes) => {
      const bs = new Set(excludes.flat());
      return stat(a.filter(n => !bs.has(n)).sort());
    };
    const inter = (a, b) => {
      const bs = new Set(b);
      return stat(a.filter(n => bs.has(n)).sort());
    };
    // 内容按用户指令逐条填入：第一行容错5、第二行容错4；最左列为行表头（仅行名）
    const j9 = inter(zqL[8].numbers, bzL[8].numbers).numbers;
    const remZ = diff(j9, zqL[4].numbers);
    const remB = diff(j9, bzL[4].numbers);
    const head = (label, accent = '#c62828') => ({ label, count: 0, numbers: [], zuLiu: 0, zuSan: 0, accent, isHeader: true });
    const row1 = [
      head('容错5'),
      { label: twoCol ? '智取5' : '交集容错9滤智取容错5', ...remZ, accent: ACCENT.zq.head },
      { label: twoCol ? '博众5' : '交集容错9滤博众容错5', ...remB, accent: ACCENT.bz.head },
      { label: twoCol ? '交集5' : '容错5滤余交集', ...inter(remZ.numbers, remB.numbers), accent: '#1565c0' },
    ];
    // 保本格：保本投注 ∪（综合滤直选高倍后，仅组六按智取与博众容错9交集筛选，任意一边无容错也保留，组三不筛选），整行置顶
    const bb = { label: '保本', ...stat(fExtra), accent: HUE.bb };
    return { row1, bb };
  }, [ready, sameIssue, fzq, fbz, twoCol, fExtra, appHue]);

  const [beiTexts, setBeiTexts] = useState(Array(24).fill('1'));
  const setBeiAt = (idx, v) => setBeiTexts(t => t.map((x, j) => (j === idx ? v : x)));
  const [moneyMode, setMoneyMode] = useState('fen');
  const modeName = moneyMode === 'yuan' ? '元模式' : moneyMode === 'jiao' ? '角模式' : '分模式';
  const drawDateLabel = `${new Date().getFullYear()}年${new Date().getMonth() + 1}月${new Date().getDate()}日`;
  const [drawText, setDrawText] = useState('');
  const draw = drawText.length === 3 ? drawText : null;
  // 首页两列视图已删除容错5行，中N格只数剩余可见格（保本类框+三级3格+家谱16格）
  const drawHitCount = draw ? [...(cells ? [cells.bb] : []), ...familyAll].filter(c => c.numbers.includes(draw)).length : 0;
  const [myText, setMyText] = useState('');
  const myNumbers = useMemo(() => {
    const tokens = myText.split(/[\s,，、;；]+/).filter(t => /^\d{1,3}$/.test(t));
    return [...new Set(tokens.map(t => t.padStart(3, '0')))].sort();
  }, [myText]);
  const myResult = useMemo(() => {
    const jSet = new Set(reservedPools.jiaoji || []);
    const zSet = new Set(reservedPools.zonghe || []);
    return myNumbers.filter(n => jSet.has(n) && zSet.has(n));
  }, [myNumbers, reservedPools]);
  const myHit = draw ? myResult.includes(draw) : false;
  const calc = useMemo(() => {
    if (!cells) return null;
    // 倍数计入合计注数与投入（2026-12-24 用户要求恢复倍数链）；实际注数=20格号码跨格去重
    // 首页两列视图不展示容错5行：其注数与号码也不进合计与复制栏（下标0-3即该行）
    const base = [...cells.row1, cells.bb, ...(twoCol ? familyAll : [])];
    const all = base.map((c, i) => ({ c, i })).filter(x => !x.c.isHeader && !(twoCol && x.i < 4));
    const unitFen = moneyMode === 'yuan' ? 200 : moneyMode === 'jiao' ? 20 : 2;
    let totalBets = 0;
    let totalFen = 0;
    const rows = all.map(({ c, i }) => {
      const isBb = c.label === '保本';
      const bei = Math.max(1, parseInt(beiTexts[i], 10) || 1);
      const bets = c.count * bei;
      const fen = bets * unitFen;
      totalBets += bets;
      totalFen += fen;
      return { label: c.calcLabel || c.label, count: c.count, bei, bets, money: fen / 100, isBb, accent: CALC_TINTS[i] || c.accent, numbers: c.numbers };
    });
    const ordered = [...rows.filter(r => !r.isBb), ...rows.filter(r => r.isBb)];
    const groups = [];
    for (let i = 0; i < ordered.length; i++) {
      const a = ordered[i], b = ordered[i + 1];
      if (b && !a.isBb && b.label === a.label) { groups.push([a, b]); i++; }
      else groups.push([a]);
    }
    // 实际参与投注注数：参与合计的各框号码跨框去重，重复号码只取一个
    const uniqSet = new Set();
    all.forEach(({ c }) => c.numbers.forEach(n => uniqSet.add(n)));
    return { rows: ordered, groups, totalBets, totalMoney: totalFen / 100, uniqueBets: uniqSet.size };
  }, [cells, beiTexts, moneyMode, twoCol, familyAll]);
  const betCopy = useMemo(() => (calc ? calc.rows.map(r => `${r.numbers.join(' ')}\n${r.label} ${r.count}注×${r.bei}倍=${r.money}元（${modeName}）`).join('\n') : ''), [calc, modeName]);
  const bbBei = Math.max(1, parseInt(beiTexts[4], 10) || 1);
  const bbMoney = cells ? cells.bb.count * bbBei * (moneyMode === 'yuan' ? 200 : moneyMode === 'jiao' ? 20 : 2) / 100 : 0;
  const bbAmountText = cells ? `${cells.bb.count}注×${bbBei}倍=${bbMoney}元` : '';
  const barRef = useRef(null);
  const barInnerRef = useRef(null);
  const [barW, setBarW] = useState(0);
  const [barIW, setBarIW] = useState(0);
  const [barIH, setBarIH] = useState(0);
  useLayoutEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const update = () => setBarW(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [twoCol, calc]);
  useLayoutEffect(() => {
    if (barInnerRef.current) {
      setBarIW(barInnerRef.current.offsetWidth);
      setBarIH(barInnerRef.current.offsetHeight);
    }
  });
  const barScale = barW > 28 ? Math.min(1, (barW - 28) / (barIW || 600)) : 1;

  return (
    <div ref={wrapRef} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
    <div style={{ border: `2px solid ${HUE.frame}`, borderRadius: 6, background: HUE.myBg, overflow: 'hidden' }}>
      <div style={{
        padding: '6px 10px', background: `linear-gradient(135deg, ${HUE.chipA}, ${HUE.chipB})`, color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
      }}>
        {twoCol ? (
          <>
            <span style={{ fontSize: 22, fontWeight: 900, flex: 1, textAlign: 'center' }}>{decompIssue ? `${decompIssue}期` : '—'}</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <input
                value={drawText}
                onChange={e => setDrawText(e.target.value.replace(/\D/g, '').slice(0, 3))}
                inputMode="numeric"
                title="手动输入开奖号验证命中格数"
                style={{ width: 96, fontSize: 18, fontWeight: 700, textAlign: 'center', border: 'none', borderRadius: 4, padding: '4px 6px', color: HUE.frame, outline: 'none', background: '#fff' }}
              />
              {draw && <span style={{ fontSize: 12, fontWeight: 800, color: '#fff', whiteSpace: 'nowrap' }}>中{drawHitCount}格</span>}
            </span>
          </>
        ) : (
          <>
            <span style={{ fontSize: 15, fontWeight: 800 }}>投注策略</span>
            <span style={{ fontSize: 12, fontWeight: 600, opacity: 0.95 }}>
              {sameIssue ? `${decompIssue} 期` : '目标期不一致'} · 原样 + 交集 + 滤除剩余
            </span>
          </>
        )}
      </div>
      <div style={{ padding: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
        {cells ? (
          <>
            {twoCol ? (
              <div style={{ position: 'relative', border: `2px solid ${HUE.bb}`, borderRadius: 8, background: `linear-gradient(180deg, #ffffff 0%, ${HUE.bb}14 100%)`, padding: 6, display: 'flex', flexDirection: 'column', gap: 6, boxShadow: `0 4px 12px ${HUE.bb}38, inset 0 1px 0 rgba(255, 255, 255, .85)` }}>
                <span style={{ position: 'absolute', top: -8, left: 12, padding: '1px 8px', fontSize: 10, fontWeight: 800, letterSpacing: 2, color: '#fff', background: `linear-gradient(90deg, ${HUE.bb}b3, ${HUE.bb})`, borderRadius: 999, boxShadow: `0 2px 6px ${HUE.bb}73` }}>保本类</span>
                <LevelCell cell={cells.bb} accent={cells.bb.accent} hideZu showBei beiText={beiTexts[4]} onBeiText={v => setBeiAt(4, v)} bg={HUE.bbBg} verify={draw} amountText={bbAmountText} />
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 6 }}>
                <LevelCell cell={cells.bb} accent={cells.bb.accent} beiText={beiTexts[4]} onBeiText={v => setBeiAt(4, v)} bg={HUE.bbBg} amountText={bbAmountText} />
              </div>
            )}
            {!twoCol && (
              <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 6 }}>
                {cells.row1.map((cell, i) => (
                  <LevelCell key={i} cell={cell} accent={cell.accent} hideZu={twoCol} showBei={twoCol} beiText={beiTexts[i]} onBeiText={v => setBeiAt(i, v)} verify={twoCol ? draw : null} spanAll={cols === 1} />
                ))}
              </div>
            )}
          </>
        ) : (!familyCells ? (
          <div style={{ fontSize: 13, color: '#999', textAlign: 'center', padding: 16 }}>
            {twoCol
              ? '联系作者：'
              : (ready && !sameIssue
                ? `智取目标期 ${decompIssue || '—'} 与博众目标期 ${bozhongIssue || '—'} 不一致，暂停计算`
                : '需智取与博众分解条件及直选高倍组六候选均已就绪后计算')}
          </div>
        ) : null)}
        {twoCol && familyCells && (
          <div style={{ position: 'relative', border: `2px solid ${HUE.l3}`, borderRadius: 8, background: `linear-gradient(180deg, #ffffff 0%, ${HUE.l3}14 100%)`, padding: 6, boxShadow: `0 4px 12px ${HUE.l3}38, inset 0 1px 0 rgba(255, 255, 255, .85)` }}>
            <span style={{ position: 'absolute', top: -8, left: 12, padding: '1px 8px', fontSize: 10, fontWeight: 800, letterSpacing: 2, color: '#fff', background: `linear-gradient(90deg, ${HUE.l3}b3, ${HUE.l3})`, borderRadius: 999, boxShadow: `0 2px 6px ${HUE.l3}73` }}>三级</span>
            <div style={{ display: 'grid', gridTemplateColumns: cols === 1 ? '1fr' : 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
              {familyCells.level3.map((cell, li) => (
                <LevelCell key={cell.label} cell={cell} accent={cell.accent} hideZu showBei beiText={beiTexts[5 + li]} onBeiText={v => setBeiAt(5 + li, v)} verify={draw} spanAll={cols === 1} />
              ))}
            </div>
          </div>
        )}
        {twoCol && familyCells && familyCells.branches.map((b, bi) => (
          <div key={b.key} style={{ position: 'relative', border: `2px solid ${b.accent}`, borderRadius: 8, background: `linear-gradient(180deg, #ffffff 0%, ${b.accent}14 100%)`, padding: 6, boxShadow: `0 4px 12px ${b.accent}38, inset 0 1px 0 rgba(255, 255, 255, .85)` }}>
            <span style={{ position: 'absolute', top: -8, left: 12, padding: '1px 8px', fontSize: 10, fontWeight: 800, letterSpacing: 2, color: '#fff', background: `linear-gradient(90deg, ${b.accent}b3, ${b.accent})`, borderRadius: 999, boxShadow: `0 2px 6px ${b.accent}73` }}>{b.chip}</span>
            <div style={{ display: 'grid', gridTemplateColumns: cols === 1 ? '1fr' : 'repeat(2, minmax(0, 1fr))', gap: 6 }}>
              {b.layers.map((cell, li) => {
                return (
                  <LevelCell key={cell.label} cell={cell} accent={famBorder(b.accent)} ink={famInk(b.accent, li)} hideZu showBei beiText={beiTexts[8 + bi * 4 + li]} onBeiText={v => setBeiAt(8 + bi * 4 + li, v)} verify={draw} spanAll={cols === 1} bg={mixHex(b.accent, '#ffffff', FAM_BG_TO[li])} bgFrom={mixHex(b.accent, '#ffffff', FAM_BG_FROM[li])} />
                );
              })}
            </div>
          </div>
        ))}
        {twoCol && calc && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
              <button onClick={() => setMoneyMode('fen')} style={{ fontSize: 11, fontWeight: 700, padding: '1px 8px', cursor: 'pointer', border: `1px solid ${moneyMode === 'fen' ? HUE.total : '#bbb'}`, borderRadius: 3, background: moneyMode === 'fen' ? HUE.total : '#fff', color: moneyMode === 'fen' ? '#fff' : '#555' }}>分模式</button>
              <button onClick={() => setMoneyMode('jiao')} style={{ fontSize: 11, fontWeight: 700, padding: '1px 8px', cursor: 'pointer', border: `1px solid ${moneyMode === 'jiao' ? HUE.total : '#bbb'}`, borderRadius: 3, background: moneyMode === 'jiao' ? HUE.total : '#fff', color: moneyMode === 'jiao' ? '#fff' : '#555' }}>角模式</button>
              <button onClick={() => setMoneyMode('yuan')} style={{ fontSize: 11, fontWeight: 700, padding: '1px 8px', cursor: 'pointer', border: `1px solid ${moneyMode === 'yuan' ? HUE.total : '#bbb'}`, borderRadius: 3, background: moneyMode === 'yuan' ? HUE.total : '#fff', color: moneyMode === 'yuan' ? '#fff' : '#555' }}>元模式</button>
            </div>
            <div style={{ border: `1px solid ${HUE.total}`, borderRadius: 4, background: '#fff', padding: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 16, fontWeight: 800, color: HUE.total }}>
              <span>合计 {calc.totalBets}注（实际 {calc.uniqueBets}注）</span>
              <span>投入 {calc.totalMoney}元</span>
            </div>
            </div>
          </div>
        )}
      </div>
    </div>
    {twoCol && (
      <div style={{ border: `2px solid ${HUE.frame}`, borderRadius: 6, background: HUE.myBg, padding: 8, display: 'flex', gap: 8, alignItems: 'stretch', position: 'relative' }}>
        <textarea
          value={myText}
          onChange={e => setMyText(e.target.value)}
          placeholder="输入自己的号码"
          style={{ flex: '0 0 38%', minWidth: 0, minHeight: 72, resize: 'vertical', border: '1px solid #90caf9', borderRadius: 4, padding: '4px 6px', fontSize: 12, fontFamily: 'Consolas, monospace', lineHeight: '16px', color: '#333', background: '#fff', outline: 'none' }}
        />
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {draw && !myHit && (
              <span style={{ fontSize: 11, fontWeight: 800, color: '#fff', background: '#9e9e9e', borderRadius: 3, padding: '1px 5px', whiteSpace: 'nowrap' }}>未中</span>
            )}
            <span style={{ fontSize: 12, fontWeight: 700, color: '#333', whiteSpace: 'nowrap' }}>交集结果</span>
            <span style={{ fontSize: 20, fontWeight: 800, lineHeight: '22px', color: '#1565c0' }}>{myResult.length}</span>
            <span style={{ fontSize: 11, color: '#888' }}>注</span>
            <span style={{ fontSize: 12, fontWeight: 800, color: '#c62828', whiteSpace: 'nowrap' }}>投入 {myResult.length * 2}元</span>
            <span style={{ marginLeft: 'auto' }}><CopyBtn text={myResult.join(' ')} disabled={!myResult.length} bigSquare /></span>
          </div>
          <div style={{ fontSize: 11, fontFamily: 'Consolas, monospace', lineHeight: '15px', wordBreak: 'break-all', maxHeight: 76, overflowY: 'auto', background: '#fcfcfc', border: '1px dashed #ddd', borderRadius: 4, padding: 3, color: '#333', flex: 1 }}>
            {myResult.length ? myResult.join(' ') : (myNumbers.length ? '无交集号码' : '')}
          </div>
        </div>
        <FloatZhongBadge show={!!draw && myHit} />
      </div>
    )}
    {twoCol && calc && (
      <div ref={barRef} style={{ border: '1px solid rgba(90,180,255,.45)', borderRadius: 12, background: 'linear-gradient(180deg,#274058,#101c2c)', boxShadow: '0 8px 20px rgba(0,0,0,.30), 0 2px 6px rgba(0,0,0,.22), inset 0 1px 0 rgba(255,255,255,.16), inset 0 -3px 8px rgba(0,0,0,.40)', padding: '10px 14px' }}>
        <div style={{ height: barIH * barScale }}>
          <div ref={barInnerRef} style={{ width: 'max-content', minWidth: '100%', transform: `scale(${barScale})`, transformOrigin: 'top left', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'nowrap' }}>
            <span style={{ fontSize: 24, fontWeight: 900, letterSpacing: 2, color: '#e6ecf3', whiteSpace: 'nowrap', textShadow: '0 2px 6px rgba(0,0,0,.55), 0 0 18px rgba(120,200,255,.35)' }}>{drawDateLabel}</span>
            <span style={{ fontSize: 24, fontWeight: 900, letterSpacing: 2, color: '#e6ecf3', whiteSpace: 'nowrap', textShadow: '0 2px 6px rgba(0,0,0,.55), 0 0 18px rgba(120,200,255,.35)', flex: 1, textAlign: 'center' }}>{decompIssue ? `${decompIssue}期` : '—'}</span>
            <span style={{ fontSize: 24, fontWeight: 900, letterSpacing: 2, color: '#ff5252', whiteSpace: 'nowrap', textShadow: '0 2px 6px rgba(0,0,0,.55), 0 0 18px rgba(255,60,60,.45)' }}>（{modeName}）</span>
            <span style={{ marginLeft: 'auto' }}><CopyBtn text={betCopy} raised /></span>
          </div>
        </div>
      </div>
    )}
    </div>
  );
}

export default function DecompRongCuoPanel({
  decompIssue, decompResult,
  bozhongIssue, bozhongResult,
  onDecompSubmit,
  submitFlash,
  wuRongCuoNumbers = [],
  strategyExtraNumbers = [],
  reservedPools = { jiaoji: [], zonghe: [] },
  familyTexts = {},
  strategyOnly = false,
  mergeKillNumbers = [],
  appHue = 'red',
}) {
  // 无容错号码只进「保本投注」框：从两套结果的容错1~8 / 交集 / 合并频次中剔除
  const wuSet = useMemo(() => new Set(wuRongCuoNumbers), [wuRongCuoNumbers]);

  // 容错1交集号码（智取容错1 ∩ 博众容错1）：从两套结果的容错1~8中剔除
  const jiaoJiSet = useMemo(() => {
    if (!decompResult || !decompResult.valid || !bozhongResult || !bozhongResult.valid) return new Set();
    const decompRongCuo1 = decompResult.levels[0]?.numbers || [];
    const bozhongRongCuo1 = bozhongResult.levels[0]?.numbers || [];
    const decompSet = new Set(decompRongCuo1);
    const jiaoJi = bozhongRongCuo1.filter(n => decompSet.has(n));
    return new Set(jiaoJi);
  }, [decompResult, bozhongResult]);

  const zq = useMemo(() => excludeWuAndJiaoJi(decompResult, wuSet, jiaoJiSet), [decompResult, wuSet, jiaoJiSet]);
  const bz = useMemo(() => excludeWuAndJiaoJi(bozhongResult, wuSet, jiaoJiSet), [bozhongResult, wuSet, jiaoJiSet]);

  // 容错5滤余交集号码不再参与本期投注：从下方智取/博众分解容错两模块的每个容错格里剔除
  const rc5Set = useMemo(() => {
    if (!zq || !zq.valid || !bz || !bz.valid) return new Set();
    return new Set(rc5LuYuJiaoJiNumbers(zq.levels, bz.levels));
  }, [zq, bz]);
  const zqModule = useMemo(() => excludeSetFromLevels(zq, rc5Set), [zq, rc5Set]);
  const bzModule = useMemo(() => excludeSetFromLevels(bz, rc5Set), [bz, rc5Set]);

  // 首页半区视图：只出投注策略 8 格，两列平均布局
  if (strategyOnly) {
    return (
      <StrategyModule
        twoCol
        decompIssue={decompIssue}
        bozhongIssue={bozhongIssue}
        decompResult={zq}
        bozhongResult={bz}
        strategyExtraNumbers={strategyExtraNumbers}
        reservedPools={reservedPools}
        familyTexts={familyTexts}
        mergeKillNumbers={mergeKillNumbers}
        appHue={appHue}
      />
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* 投注策略：置于智取/博众分解容错模块上方 */}
      <StrategyModule
        decompIssue={decompIssue}
        bozhongIssue={bozhongIssue}
        decompResult={zq}
        bozhongResult={bz}
        strategyExtraNumbers={strategyExtraNumbers}
        reservedPools={reservedPools}
        familyTexts={familyTexts}
        mergeKillNumbers={mergeKillNumbers}
        appHue={appHue}
      />
      {/* 智取（黄）与博众（绿）并排等高贴边 */}
      <div style={{ display: 'flex', gap: 12, alignItems: 'stretch' }}>
        <DecompModule title="智取分解容错" issue={decompIssue} result={zqModule} theme="zq" />
        <DecompModule title="博众分解容错" issue={bozhongIssue} result={bzModule} theme="bz" />
      </div>
      <InterModule
        decompIssue={decompIssue}
        bozhongIssue={bozhongIssue}
        decompResult={zq}
        bozhongResult={bz}
      />
      {/* 容错1-5 合并频次（用户要求置于应用最下方） */}
      <MergeFreqModule
        decompIssue={decompIssue}
        bozhongIssue={bozhongIssue}
        decompResult={zq}
        bozhongResult={bz}
      />
    </div>
  );
}
