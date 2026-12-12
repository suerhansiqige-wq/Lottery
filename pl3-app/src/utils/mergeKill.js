import { parseDecompGroups, computeRongCuo } from './decompRongCuo.js';
import { parseDuanZuGroups, computeDuanZuRongCuo } from './duanZuRongCuo.js';
import { getAddSubNumbersPro } from './addSubPool.js';
import { buildKill150Index, killMaskToNumbers } from './kill150.js';

// 每期直选高倍模块号码池（排列三旧口径）：4列交集剔3列（容错10、容错对称差、断组杀号）取组六，再剔容错1交集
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
  return { cand: baseZu6.filter(n => !rc1J.has(n)), zqG, bzG };
}

// 当期杀号：智取容错1与博众容错1合并去重，滤除智取容错2与博众容错2交集号码
function mergeKillFromPool(pool) {
  const zq = computeRongCuo(pool.zqG, pool.cand);
  const bz = computeRongCuo(pool.bzG, pool.cand);
  const z1 = zq.levels[0].numbers;
  const b1 = bz.levels[0].numbers;
  const b2S = new Set(bz.levels[1].numbers);
  const j2 = new Set(zq.levels[1].numbers.filter(n => b2S.has(n)));
  return [...new Set([...z1, ...b1])].filter(n => !j2.has(n)).sort();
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
