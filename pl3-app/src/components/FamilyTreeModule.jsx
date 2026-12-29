import React, { useMemo, useState } from 'react';
import { parseDecompGroups, computeRongCuo, yingMaSetOfKjSha, isHanDanByYingMa } from '../utils/decompRongCuo.js';

// 复刻页家族家谱分级号码模块（2026-12-24 用户要求）：
// 一级=预留行八筛；二级=含胆码/不含胆码（开奖号杀号对应码三条件任一过滤，2026-12-26 口径变更）；三级=含胆码下组三/无容错/组六；
// 四级=组六下四分支（智取/博众/智取前1期/博众前1期分解）各继承四层；每个节点带注数与复制按钮
const LINE = '#90a4ae';

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e2) {}
    document.body.removeChild(ta);
  }
}

function TreeNode({ name, sub, numbers, accent, bg }) {
  const [copied, setCopied] = useState(false);
  const list = numbers || [];
  return (
    <div style={{ background: bg, border: `1.5px solid ${accent}`, borderRadius: 6, padding: '4px 6px', textAlign: 'center' }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: accent, lineHeight: 1.3 }}>{name}</div>
      {sub ? <div style={{ fontSize: 10, color: '#777', lineHeight: 1.4 }}>{sub}</div> : null}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 2 }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: '#333' }}>{list.length}注</span>
        <button
          onClick={async () => {
            if (!list.length) return;
            await copyText(list.join(' '));
            // 已复制标记保持到页面刷新，不自动恢复（2026-12-24 用户要求）
            setCopied(true);
          }}
          disabled={!list.length}
          style={{ fontSize: 10, padding: '1px 6px', cursor: list.length ? 'pointer' : 'not-allowed', border: `1px solid ${accent}`, borderRadius: 3, background: copied ? accent : '#fff', color: copied ? '#fff' : accent }}
        >
          {copied ? '已复制✓' : '复制'}
        </button>
      </div>
    </div>
  );
}

function Stub({ h = 14 }) {
  return <div style={{ width: 2, height: h, background: LINE, margin: '0 auto' }} />;
}

// 家谱下级行：parentX 为父节点中心横向百分比，children 等宽并列，连线为父竖线+横轨+子竖线
function ChildRow({ parentX, children }) {
  const n = children.length;
  return (
    <div style={{ position: 'relative', paddingTop: 16 }}>
      <div style={{ position: 'absolute', top: 0, left: `${parentX}%`, width: 2, height: 15, background: LINE, transform: 'translateX(-1px)' }} />
      {n > 1 ? <div style={{ position: 'absolute', top: 14, left: `${50 / n}%`, right: `${50 / n}%`, height: 2, background: LINE }} /> : null}
      <div style={{ display: 'flex', gap: 6 }}>
        {children.map((c, i) => (
          <div key={i} style={{ flex: 1, minWidth: 0 }}>
            <Stub h={8} />
            {c}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function FamilyTreeModule({ issue, baseNumbers = [], kjNumbers = [], texts = {} }) {
  const data = useMemo(() => {
    const base = baseNumbers || [];
    const yingSet = yingMaSetOfKjSha(kjNumbers);
    const hanDan = base.filter(n => isHanDanByYingMa(n, yingSet));
    const buHan = base.filter(n => !isHanDanByYingMa(n, yingSet));
    const isZu3 = n => n[0] === n[1] || n[1] === n[2] || n[0] === n[2];
    const zu3 = hanDan.filter(isZu3);
    const keys = ['zq', 'bz', 'pzq', 'pbz'];
    const groups = {};
    keys.forEach(k => { groups[k] = parseDecompGroups(texts[k] || ''); });
    const bucketsOf = (k, poolArg) => (groups[k].length > 0 ? computeRongCuo(groups[k], poolArg).buckets : {});
    // 容错k 锁定口径：errorCount 落在 [1, k]，严格不含无容错（0）；无容错单独取 buckets[0]
    const cum = (buckets, k) => {
      const out = [];
      for (let e = 1; e <= k; e++) if (buckets[e]) out.push(...buckets[e]);
      return out;
    };
    const intersect = (a, b) => {
      const s = new Set(b);
      return a.filter(n => s.has(n));
    };
    // 无容错：四组分解 errorCount=0 交集，再与含胆码池取交集
    let wuRC = hanDan.slice();
    keys.forEach(k => {
      wuRC = intersect(wuRC, bucketsOf(k, hanDan)[0] || []);
    });
    const zu3Set = new Set(zu3);
    // 组六池保留无容错号码（2026-12-26 用户变更：组六模块不再滤除无容错）
    const zu6 = hanDan.filter(n => !zu3Set.has(n));
    // 四层统一以第三级组六（父级号码）为号码池，再用四组分解容错重新分解（2026-12-24 用户澄清）
    const B = {};
    keys.forEach(k => { B[k] = bucketsOf(k, zu6); });
    const inter = idx => {
      let acc = zu6.slice();
      keys.forEach(k => {
        acc = intersect(acc, cum(B[k], idx));
      });
      return acc;
    };
    const tol4 = inter(4);
    const tol3 = inter(3);
    const diff = (a, b) => {
      const s = new Set(b || []);
      return a.filter(n => !s.has(n));
    };
    const branches = [
      { key: 'zq', name: '智取分解', short: '智取', accent: '#f57f17', bg: '#fffde7' },
      { key: 'bz', name: '博众分解', short: '博众', accent: '#1b5e20', bg: '#e8f5e9' },
      { key: 'pzq', name: '智取前1期分解', short: '前1期智取', accent: '#ef6c00', bg: '#fff3e0' },
      { key: 'pbz', name: '博众前1期分解', short: '前1期博众', accent: '#388e3c', bg: '#e8f5e9' },
    ].map(b => {
      const layers = [
        { name: '第一层', sub: `${b.short}容错3滤除四组容错4交集所剩`, numbers: diff(cum(B[b.key], 3), tol4) },
        { name: '第二层', sub: `${b.short}容错2滤除四组容错3交集所剩`, numbers: diff(cum(B[b.key], 2), tol3) },
        { name: '第三层', sub: `${b.short}分解容错2`, numbers: cum(B[b.key], 2) },
        { name: '第四层', sub: `${b.short}分解容错1`, numbers: cum(B[b.key], 1) },
      ];
      return { ...b, layers, union: [...new Set(layers.flatMap(l => l.numbers))].sort() };
    });
    return { hanDan, buHan, zu3, wuRC, zu6, branches, tol4, tol3 };
  }, [baseNumbers, kjNumbers, texts]);

  return (
    <>
    {/* 上方新模块（2026-12-29 用户新增）：同款家谱分级，一级=基础池，二级=组六/不含胆码/组三三卡，三级待定 */}
    <div style={{ background: '#fff', border: '2px solid #607d8b', borderRadius: 8, padding: 10, marginBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 14, fontWeight: 800, color: '#37474f' }}>家族家谱分级号码</span>
        <span style={{ fontSize: 12, color: '#666' }}>期号：{issue || '--'}</span>
        <span style={{ fontSize: 11, color: '#888' }}>基础池=预留行八筛；二级三卡=组六（含胆码滤除组三后剩余含无容错）、不含胆码（基础池对应码三条件均不满足）、组三（含胆码中的组三）；三级待定</span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <div style={{ width: 280 }}>
          <TreeNode name="第一级 基础号码池" sub="预留行八筛里的号码" numbers={baseNumbers} accent="#5d4037" bg="#efebe9" />
        </div>
      </div>
      <ChildRow parentX={50} children={[
        <TreeNode key="z6" name="第二级 组六" sub="含胆码滤除组三后剩余（含无容错号码）" numbers={data.zu6} accent="#2e7d32" bg="#e8f5e9" />,
        <TreeNode key="bh" name="第二级 不含胆码" sub="基础池对应码三条件均不满足的号码" numbers={data.buHan} accent="#546e7a" bg="#eceff1" />,
        <TreeNode key="z3" name="第二级 组三" sub="含胆码中的组三号码" numbers={data.zu3} accent="#ef6c00" bg="#fff3e0" />,
      ]} />
    </div>
    <div style={{ background: '#fff', border: '2px solid #607d8b', borderRadius: 8, padding: 10 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 14, fontWeight: 800, color: '#37474f' }}>家族家谱分级号码</span>
        <span style={{ fontSize: 12, color: '#666' }}>期号：{issue || '--'}</span>
        <span style={{ fontSize: 11, color: '#888' }}>基础池=预留行八筛；含胆码=基础池中满足开奖号杀号对应码三条件任一（含对应码至少1个、或和值尾在对应码、或跨度在对应码）的号码；无容错=预留行智取、博众、前1期智取、前1期博众四组分解容错0交集</span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <div style={{ width: 280 }}>
          <TreeNode name="第一级 基础号码池" sub="预留行八筛里的号码" numbers={baseNumbers} accent="#5d4037" bg="#efebe9" />
        </div>
      </div>
      <ChildRow parentX={50} children={[
        <TreeNode key="hd" name="第二级 含胆码" sub="基础池满足对应码三条件任一：含对应码、或和值尾在对应码、或跨度在对应码" numbers={data.hanDan} accent="#1565c0" bg="#e3f2fd" />,
        <TreeNode key="bh" name="第二级 不含胆码" sub="基础池对应码三条件均不满足的号码" numbers={data.buHan} accent="#546e7a" bg="#eceff1" />,
      ]} />
      {/* 第三级五节点独立整行均分平铺；父级为第二级含胆码（两列均分，中心25%） */}
      <ChildRow parentX={25} children={[
        <TreeNode key="z3" name="第三级 组三" sub="含胆码中的组三号码" numbers={data.zu3} accent="#ef6c00" bg="#fff3e0" />,
        <TreeNode key="wu" name="第三级 无容错" sub="含胆码中四组分解容错0交集" numbers={data.wuRC} accent="#00838f" bg="#e0f7fa" />,
        <TreeNode key="z6" name="第三级 组六" sub="含胆码滤除组三后剩余（含无容错号码）" numbers={data.zu6} accent="#2e7d32" bg="#e8f5e9" />,
        <TreeNode key="t4" name="第三级 四组容错4交集" sub="组六父池内四组分解容错4的交集" numbers={data.tol4} accent="#6a1b9a" bg="#f3e5f5" />,
        <TreeNode key="t3" name="第三级 四组容错3交集" sub="组六父池内四组分解容错3的交集" numbers={data.tol3} accent="#283593" bg="#e8eaf6" />,
      ]} />
      {/* 第四级四分支父级为第三级组六（五列均分，中心50%） */}
      <ChildRow parentX={50} children={data.branches.map(b => (
        <div key={b.key}>
          <TreeNode name={`第四级 ${b.name}`} sub="以第三级组六为父级，四层合计" numbers={b.union} accent={b.accent} bg={b.bg} />
          {b.layers.map(l => (
            <React.Fragment key={l.name}>
              <Stub h={10} />
              <TreeNode name={`${b.name} ${l.name}`} sub={l.sub} numbers={l.numbers} accent={b.accent} bg="#fff" />
            </React.Fragment>
          ))}
        </div>
      ))} />
    </div>
    </>
  );
}
