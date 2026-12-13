import { useMemo, useState } from 'react';
import { parseDecompGroups, computeRongCuo } from '../utils/decompRongCuo.js';
import { parseDuanZuGroups, computeDuanZuRongCuo } from '../utils/duanZuRongCuo.js';

// 候选池：1000 注中三位互不相同的组六号码（组三与豹子不参与分解容错）
const ZU6_ALL = (() => {
  const arr = [];
  for (let a = 0; a < 10; a++) {
    for (let b = 0; b < 10; b++) {
      for (let c = 0; c < 10; c++) {
        if (a !== b && b !== c && a !== c) arr.push('' + a + b + c);
      }
    }
  }
  return arr;
})();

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

/**
 * 复刻页分解容错0-9模块：候选池固定为 720 注组六（组三与豹子不参与），
 * 容错0 = 无容错（错0组），容错1~9 为累计口径（错1至错k），与首页分解面板同口径。
 * 点注数复制该档号码，点档位行展开或收起号码。
 */
export default function DecompRongCuo09Module({ title, accent, issue, text }) {
  const [openLevel, setOpenLevel] = useState(null);
  const [copiedLevel, setCopiedLevel] = useState(null);

  const result = useMemo(() => computeRongCuo(parseDecompGroups(text || ''), ZU6_ALL), [text]);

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
    <div style={{ flex: 1, minWidth: 0, border: `2px solid ${accent.border}`, borderRadius: 6, background: accent.bg, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
      <div style={{
        padding: '6px 10px', background: accent.head, color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 15, fontWeight: 800 }}>{title}</span>
          <span style={{
            fontSize: 12, fontWeight: 800, color: accent.head,
            background: '#fff', borderRadius: 10, padding: '1px 8px', whiteSpace: 'nowrap',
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
          <div key={row.level} style={{ border: `1px solid ${accent.border}`, borderRadius: 4, background: '#fff', overflow: 'hidden' }}>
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
                  background: copiedLevel === row.level ? '#43a047' : '#e8f5e9',
                  borderRadius: 8, padding: '0 8px', cursor: 'pointer', whiteSpace: 'nowrap',
                }}
              >
                {row.count}注{copiedLevel === row.level ? ' ✓' : ''}
              </span>
              <button
                onClick={(e) => { e.stopPropagation(); handleCopy(row.level, row.numbers); }}
                style={{
                  marginLeft: 'auto', fontSize: 10, fontWeight: 700, padding: '0 8px', lineHeight: '16px',
                  cursor: 'pointer', border: 'none', borderRadius: 4, whiteSpace: 'nowrap',
                  background: copiedLevel === row.level ? '#43a047' : '#e0e0e0',
                  color: copiedLevel === row.level ? '#fff' : '#333',
                }}
              >
                {copiedLevel === row.level ? '✓' : '复制'}
              </button>
            </div>
            {openLevel === row.level && (
              <div style={{
                fontSize: 10, fontFamily: 'Consolas,monospace', lineHeight: '14px',
                padding: 4, borderTop: `1px solid ${accent.border}`,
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
 * （容错0 = 无容错，容错1~9 累计口径，与上方两模块同口径同候选池）。
 * 布局每排5档共2排；点注数复制该档交集号码，点档位行展开或收起号码。
 */
export function RongCuoJiaoJi09Module({ title, accent, issue, zqText, bzText }) {
  const [openLevel, setOpenLevel] = useState(null);
  const [copiedLevel, setCopiedLevel] = useState(null);

  const zqResult = useMemo(() => computeRongCuo(parseDecompGroups(zqText || ''), ZU6_ALL), [zqText]);
  const bzResult = useMemo(() => computeRongCuo(parseDecompGroups(bzText || ''), ZU6_ALL), [bzText]);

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
    <div style={{ border: `2px solid ${accent.border}`, borderRadius: 6, background: accent.bg, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
      <div style={{
        padding: '6px 10px', background: accent.head, color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
      }}>
        <span style={{ fontSize: 15, fontWeight: 800 }}>{title}</span>
        <span style={{ fontSize: 11, fontWeight: 600, opacity: 0.95 }}>
          {issue ? `${issue} 期` : '—'}
        </span>
      </div>
      <div style={{ padding: 8, maxHeight: 420, overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 4, alignItems: 'start' }}>
        {!rows.length ? (
          <div style={{ fontSize: 12, color: '#999', padding: 8, gridColumn: '1 / -1' }}>该期无分解条件</div>
        ) : rows.map(row => (
          <div key={row.level} style={{ border: `1px solid ${accent.border}`, borderRadius: 4, background: '#fff', overflow: 'hidden' }}>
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
                  background: copiedLevel === row.level ? '#43a047' : '#e8f5e9',
                  borderRadius: 8, padding: '0 8px', cursor: 'pointer', whiteSpace: 'nowrap',
                }}
              >
                {row.count}注{copiedLevel === row.level ? ' ✓' : ''}
              </span>
              <button
                onClick={(e) => { e.stopPropagation(); handleCopy(row.level, row.numbers); }}
                style={{
                  marginLeft: 'auto', fontSize: 10, fontWeight: 700, padding: '0 8px', lineHeight: '16px',
                  cursor: 'pointer', border: 'none', borderRadius: 4, whiteSpace: 'nowrap',
                  background: copiedLevel === row.level ? '#43a047' : '#e0e0e0',
                  color: copiedLevel === row.level ? '#fff' : '#333',
                }}
              >
                {copiedLevel === row.level ? '✓' : '复制'}
              </button>
            </div>
            {openLevel === row.level && (
              <div style={{
                fontSize: 10, fontFamily: 'Consolas,monospace', lineHeight: '14px',
                padding: 4, borderTop: `1px solid ${accent.border}`,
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
 * 复刻页杀号-容错模块：杀号 = （智取容错zqLevel ∪ 博众容错bzLevel）滤除容错9交号码
 * （容错0 = 无容错，容错1~9 累计口径，容错9交 = 智取容错9 与 博众容错9 的交集，与上方模块同候选池）。
 */
export function ShaHaoRongCuoModule({ title, logic, accent, issue, zqText, bzText, zqLevel = 0, bzLevel = 0 }) {
  const [copied, setCopied] = useState(false);

  const zqResult = useMemo(() => computeRongCuo(parseDecompGroups(zqText || ''), ZU6_ALL), [zqText]);
  const bzResult = useMemo(() => computeRongCuo(parseDecompGroups(bzText || ''), ZU6_ALL), [bzText]);

  const numbers = useMemo(() => {
    if (!zqResult || !zqResult.valid || !bzResult || !bzResult.valid) return [];
    const pick = (r, k) => (k === 0 ? r.none.numbers : r.levels[k - 1].numbers);
    const rc9Set = new Set(bzResult.levels[8].numbers.filter(n => new Set(zqResult.levels[8].numbers).has(n)));
    const union = [...new Set([...pick(zqResult, zqLevel), ...pick(bzResult, bzLevel)])];
    return union.filter(n => !rc9Set.has(n)).sort();
  }, [zqResult, bzResult, zqLevel, bzLevel]);

  const handleCopy = async () => {
    await copyText(numbers.join(' '));
    setCopied(true);
  };

  return (
    <div style={{ border: `2px solid ${accent.border}`, borderRadius: 6, background: accent.bg, overflow: 'hidden' }}>
      <div style={{
        padding: '6px 10px', background: accent.head, color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 15, fontWeight: 800 }}>{title}</span>
          <span style={{
            fontSize: 12, fontWeight: 800, color: accent.head,
            background: '#fff', borderRadius: 10, padding: '1px 8px', whiteSpace: 'nowrap',
          }}>
            {numbers.length} 注
          </span>
        </div>
        {logic ? (
          <span style={{ fontSize: 15, fontWeight: 800, opacity: 0.95 }}>{logic}</span>
        ) : null}
        <span style={{ fontSize: 11, fontWeight: 600, opacity: 0.95 }}>
          {issue ? `${issue} 期` : '—'}
        </span>
      </div>
      <div style={{ padding: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{
          flex: 1, minWidth: 0, fontSize: 11, fontFamily: 'Consolas,monospace', lineHeight: '16px',
          padding: 4, border: `1px solid ${accent.border}`, borderRadius: 3,
          background: '#fff', color: accent.head, whiteSpace: 'pre-wrap', wordBreak: 'break-all',
        }}>
          {numbers.join(' ') || '—'}
        </div>
        <button
          onClick={handleCopy}
          style={{
            fontSize: 12, fontWeight: 700, padding: '2px 12px', lineHeight: '18px', whiteSpace: 'nowrap',
            cursor: 'pointer', border: 'none', borderRadius: 4,
            background: copied ? '#43a047' : '#e0e0e0', color: copied ? '#fff' : '#333',
          }}
        >
          {copied ? '✓' : '复制'}
        </button>
      </div>
    </div>
  );
}

/**
 * 复刻页杀号-断组1-2模块：杀号 = 智取断组容错1 与 容错2 号码合并去重（与主表断组杀号1-2列同口径），
 * 取未开奖期（下期）断组条件，号码一排显示。
 */
export function ShaHaoDuanZu12Module({ title, logic, accent, issue, zqDuanText }) {
  const [copied, setCopied] = useState(false);

  const numbers = useMemo(() => {
    const groups = parseDuanZuGroups(zqDuanText || '');
    if (groups.length === 0) return [];
    const result = computeDuanZuRongCuo(groups, null);
    const buckets = (result && result.buckets) || {};
    return [...new Set([...(buckets[1] || []), ...(buckets[2] || [])])].sort();
  }, [zqDuanText]);

  const handleCopy = async () => {
    await copyText(numbers.join(' '));
    setCopied(true);
  };

  return (
    <div style={{ border: `2px solid ${accent.border}`, borderRadius: 6, background: accent.bg, overflow: 'hidden' }}>
      <div style={{
        padding: '6px 10px', background: accent.head, color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 15, fontWeight: 800 }}>{title}</span>
          <span style={{
            fontSize: 12, fontWeight: 800, color: accent.head,
            background: '#fff', borderRadius: 10, padding: '1px 8px', whiteSpace: 'nowrap',
          }}>
            {numbers.length} 注
          </span>
        </div>
        {logic ? (
          <span style={{ fontSize: 15, fontWeight: 800, opacity: 0.95 }}>{logic}</span>
        ) : null}
        <span style={{ fontSize: 11, fontWeight: 600, opacity: 0.95 }}>
          {issue ? `${issue} 期` : '—'}
        </span>
      </div>
      <div style={{ padding: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{
          flex: 1, minWidth: 0, fontSize: 11, fontFamily: 'Consolas,monospace', lineHeight: '16px',
          padding: 4, border: `1px solid ${accent.border}`, borderRadius: 3,
          background: '#fff', color: accent.head, whiteSpace: 'nowrap', overflowX: 'auto',
        }}>
          {numbers.join(' ') || '—'}
        </div>
        <button
          onClick={handleCopy}
          style={{
            fontSize: 12, fontWeight: 700, padding: '2px 12px', lineHeight: '18px', whiteSpace: 'nowrap',
            cursor: 'pointer', border: 'none', borderRadius: 4,
            background: copied ? '#43a047' : '#e0e0e0', color: copied ? '#fff' : '#333',
          }}
        >
          {copied ? '✓' : '复制'}
        </button>
      </div>
    </div>
  );
}

/**
 * 复刻页杀号模块近100期对错百分比视图：对五个杀号模块（容错0/容错1/断组1-2/容错6减5差集交集/容错8减7差集交集）
 * 各自同口径取最近 100 个已开奖期逐期验证：开奖号不在当期杀号内记杀对，在杀号内记误杀，
 * 输出可验证期数与杀对、误杀的期数和百分比。
 */
export function ShaModVerify100Module({ title, accent, fullData, decompTexts, bozhongTexts, duanZuZQTexts, count = 100 }) {
  const result = useMemo(() => {
    const recs = (fullData || []).slice(-count);
    const rcKill = (rec, k) => {
      const zg = parseDecompGroups((decompTexts && decompTexts[rec.issue]) || '');
      const bg = parseDecompGroups((bozhongTexts && bozhongTexts[rec.issue]) || '');
      if (zg.length === 0 || bg.length === 0) return null;
      const zq = computeRongCuo(zg, ZU6_ALL);
      const bz = computeRongCuo(bg, ZU6_ALL);
      const rc9 = new Set(bz.levels[8].numbers.filter(n => new Set(zq.levels[8].numbers).has(n)));
      const pick = (r, lv) => (lv === 0 ? r.none.numbers : r.levels[lv - 1].numbers);
      const union = [...new Set([...pick(zq, k), ...pick(bz, k)])];
      return union.filter(n => !rc9.has(n));
    };
    const chaKill = (rec, high, low) => {
      const zg = parseDecompGroups((decompTexts && decompTexts[rec.issue]) || '');
      const bg = parseDecompGroups((bozhongTexts && bozhongTexts[rec.issue]) || '');
      if (zg.length === 0 || bg.length === 0) return null;
      const diff = (groups) => {
        const lv = computeRongCuo(groups).levels;
        const hi = lv.find(l => l.level === high);
        const lo = lv.find(l => l.level === low);
        if (!hi || !lo) return null;
        const loSet = new Set(lo.numbers);
        return new Set(hi.numbers.filter(n => !loSet.has(n)));
      };
      const a = diff(zg);
      const b = diff(bg);
      if (!a || !b) return null;
      return [...a].filter(n => b.has(n));
    };
    const dzKill = (rec) => {
      const groups = parseDuanZuGroups((duanZuZQTexts && duanZuZQTexts[rec.issue]) || '');
      if (groups.length === 0) return null;
      const res = computeDuanZuRongCuo(groups, null);
      const buckets = (res && res.buckets) || {};
      return [...new Set([...(buckets[1] || []), ...(buckets[2] || [])])];
    };
    const stat = (fn) => {
      let total = 0;
      let right = 0;
      for (const rec of recs) {
        const kill = fn(rec);
        if (!kill) continue;
        total++;
        const draw = '' + rec.d1 + '' + rec.d2 + '' + rec.d3;
        if (!kill.includes(draw)) right++;
      }
      const wrong = total - right;
      const pct = (n) => (total ? `${Math.round((n / total) * 100)}%` : '—');
      return { total, right, wrong, rightPct: pct(right), wrongPct: pct(wrong) };
    };
    return {
      from: recs.length ? recs[0].issue : null,
      to: recs.length ? recs[recs.length - 1].issue : null,
      rows: [
        { label: '杀号-容错0', ...stat(r => rcKill(r, 0)) },
        { label: '杀号-容错1', ...stat(r => rcKill(r, 1)) },
        { label: '杀号-断组1-2', ...stat(dzKill) },
        { label: '杀号-容错6减容错5差集交集', ...stat(r => chaKill(r, 6, 5)) },
        { label: '杀号-容错8减容错7差集交集', ...stat(r => chaKill(r, 8, 7)) },
      ],
    };
  }, [fullData, decompTexts, bozhongTexts, duanZuZQTexts, count]);

  return (
    <div style={{ border: `2px solid ${accent.border}`, borderRadius: 6, background: accent.bg, overflow: 'hidden' }}>
      <div style={{
        padding: '6px 10px', background: accent.head, color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
      }}>
        <span style={{ fontSize: 15, fontWeight: 800 }}>{title}</span>
        <span style={{ fontSize: 11, fontWeight: 600, opacity: 0.95 }}>
          {result.from && result.to ? `${result.from} 期 至 ${result.to} 期` : '—'}
        </span>
      </div>
      <div style={{ padding: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ display: 'flex', gap: 8, fontSize: 11, fontWeight: 800, color: accent.head, padding: '0 8px' }}>
          <span style={{ flex: 1, minWidth: 0 }}>模块</span>
          <span style={{ width: 90, textAlign: 'right' }}>可验证期数</span>
          <span style={{ width: 110, textAlign: 'right' }}>杀对（期/百分比）</span>
          <span style={{ width: 110, textAlign: 'right' }}>误杀（期/百分比）</span>
        </div>
        {result.rows.map(row => (
          <div key={row.label} style={{ display: 'flex', gap: 8, alignItems: 'center', background: '#fff', border: `1px solid ${accent.border}`, borderRadius: 4, padding: '3px 8px' }}>
            <span style={{ flex: 1, minWidth: 0, fontSize: 12, fontWeight: 800, color: accent.head, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{row.label}</span>
            <span style={{ width: 90, textAlign: 'right', fontSize: 12, fontWeight: 800, color: '#333' }}>{row.total}期</span>
            <span style={{ width: 110, textAlign: 'right', fontSize: 12, fontWeight: 800, color: '#1b5e20' }}>{row.right}期 {row.rightPct}</span>
            <span style={{ width: 110, textAlign: 'right', fontSize: 12, fontWeight: 800, color: '#c62828' }}>{row.wrong}期 {row.wrongPct}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * 复刻页杀号-容错差集交集模块：杀号 = （智取容错high 减 智取容错low）与（博众容错high 减 博众容错low）两差集的交集
 * （与研究页容错减容错差集交集杀号验证同口径：1000 注口径、组六与组三均参与），取最新未开奖期，号码一排显示。
 */
export function ShaHaoChaJiModule({ title, logic, accent, issue, zqText, bzText, high = 6, low = 5 }) {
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

  const handleCopy = async () => {
    await copyText(numbers.join(' '));
    setCopied(true);
  };

  return (
    <div style={{ border: `2px solid ${accent.border}`, borderRadius: 6, background: accent.bg, overflow: 'hidden' }}>
      <div style={{
        padding: '6px 10px', background: accent.head, color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 15, fontWeight: 800 }}>{title}</span>
          <span style={{
            fontSize: 12, fontWeight: 800, color: accent.head,
            background: '#fff', borderRadius: 10, padding: '1px 8px', whiteSpace: 'nowrap',
          }}>
            {numbers.length} 注
          </span>
        </div>
        {logic ? (
          <span style={{ fontSize: 15, fontWeight: 800, opacity: 0.95 }}>{logic}</span>
        ) : null}
        <span style={{ fontSize: 11, fontWeight: 600, opacity: 0.95 }}>
          {issue ? `${issue} 期` : '—'}
        </span>
      </div>
      <div style={{ padding: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{
          flex: 1, minWidth: 0, fontSize: 11, fontFamily: 'Consolas,monospace', lineHeight: '16px',
          padding: 4, border: `1px solid ${accent.border}`, borderRadius: 3,
          background: '#fff', color: accent.head, whiteSpace: 'nowrap', overflowX: 'auto',
        }}>
          {numbers.join(' ') || '—'}
        </div>
        <button
          onClick={handleCopy}
          style={{
            fontSize: 12, fontWeight: 700, padding: '2px 12px', lineHeight: '18px', whiteSpace: 'nowrap',
            cursor: 'pointer', border: 'none', borderRadius: 4,
            background: copied ? '#43a047' : '#e0e0e0', color: copied ? '#fff' : '#333',
          }}
        >
          {copied ? '✓' : '复制'}
        </button>
      </div>
    </div>
  );
}
