import { parseDecompGroups, computeRongCuo } from './decompRongCuo.js';
import { parseDuanZuGroups, computeDuanZuRongCuo } from './duanZuRongCuo.js';
import { getAddSubNumbersPro } from './addSubPool.js';
import { buildKill150Index, killMaskToNumbers } from './kill150.js';

// 每期直选高倍模块号码池：4列交集剔3列（容错10、容错对称差、断组杀号），再滤断组杀号1-2与分解杀四列，取组六后剔容错1交集与无容错；与分解容错面板候选池同口径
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

export function gaobeiPoolForIssue(poolData, index, issue, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts, kill150Index) {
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

// 当期杀号：智取容错1格滤除容错2交集格，加上博众容错1格滤除容错2交集格，重复只留一；格口径同分解面板（先剔无容错与容错1交集）
function mergeKillFromPool(pool) {
  const zq = computeRongCuo(pool.zqG, pool.cand);
  const bz = computeRongCuo(pool.bzG, pool.cand);
  const zq1Raw = new Set(zq.buckets[1] || []);
  const rc1J = new Set((bz.buckets[1] || []).filter(n => zq1Raw.has(n)));
  const excl = new Set([...(zq.buckets[0] || []), ...(bz.buckets[0] || []), ...rc1J]);
  const cellNums = lv => lv.numbers.filter(n => !excl.has(n));
  const z1 = cellNums(zq.levels[0]);
  const b1 = cellNums(bz.levels[0]);
  const z2 = new Set(cellNums(zq.levels[1]));
  const j2 = new Set(cellNums(bz.levels[1]).filter(n => z2.has(n)));
  return [...new Set([...z1.filter(n => !j2.has(n)), ...b1.filter(n => !j2.has(n))])].sort();
}

export function computeMergeKillNumbers(poolData, index, issue, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts, kill150Index) {
  const pool = gaobeiPoolForIssue(poolData, index, issue, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts, kill150Index);
  if (!pool) return [];
  return mergeKillFromPool(pool);
}

// 近100期逐期验证：开奖号不在杀号内记杀对，在杀号内记误杀
export function buildMergeKillVerify(fullData, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts) {
  const kill150Index = buildKill150Index(fullData);
  const indexMap = new Map();
  fullData.forEach((d, i) => { if (!indexMap.has(d.issue)) indexMap.set(d.issue, i); });
  const out = [];
  for (const rec of fullData.slice(-100)) {
    const index = indexMap.get(rec.issue);
    if (index === undefined) continue;
    const pool = gaobeiPoolForIssue(fullData, index, rec.issue, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts, kill150Index);
    if (!pool) continue;
    const kill = mergeKillFromPool(pool);
    const draw = rec.d1 + '' + rec.d2 + '' + rec.d3;
    out.push({ issue: rec.issue, digits: [rec.d1, rec.d2, rec.d3], killed: kill.length, kill, inKill: kill.includes(draw) });
  }
  return out.reverse();
}
