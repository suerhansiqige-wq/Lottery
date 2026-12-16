import { parseDecompGroups, computeRongCuo } from './decompRongCuo.js';
import { parseDuanZuGroups, computeDuanZuRongCuo } from './duanZuRongCuo.js';
import { buildKill150Index, getKill150Numbers, killMaskToNumbers } from './kill150.js';
import { computeMergeKillFromCand } from './mergeKill.js';

const BAOZI_ALL = ['000', '111', '222', '333', '444', '555', '666', '777', '888', '999'];
const NUMS_1000 = Array.from({ length: 1000 }, (_, n) => String(n).padStart(3, '0'));
const YILOU_2300 = 2300;

// 高倍运算表号码基础池：与复刻页五筛列同口径的完整筛链；函数体与 FullDataTable 内同名逻辑保持一致，仅缓存改为链实例内部 Map
export function createShaChain({ fullData, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts, appNextIssue }) {
  const poolData = fullData || [];
  const cache = { zonghe: new Map(), oldsi: new Map(), chushai: new Map(), cishai: new Map(), sanshai: new Map(), sishai: new Map(), wushai: new Map() };
  const cached = (map, issue, fn) => {
    const hit = map.get(issue);
    if (hit) return hit;
    const val = fn();
    map.set(issue, val);
    return val;
  };

  const kill150Index = buildKill150Index(poolData);
  const tailKill150Numbers = getKill150Numbers(poolData, poolData.length);

  // 开奖号杀号：上期开奖号三位+和值各位+跨度组成数字池，池内组六组三展开直选（不含豹子）作本期杀号
  const computeKjShaHaoNumbers = (data, i) => {
    if (i < 1 || i > data.length) return [];
    const prev = data[i - 1];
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
    return out.sort();
  };
  const kjShaHaoIndex = (() => {
    const map = new Map();
    for (let i = 1; i < poolData.length; i++) {
      const numbers = computeKjShaHaoNumbers(poolData, i);
      const item = poolData[i];
      const drawNum = `${item.d1}${item.d2}${item.d3}`;
      map.set(item.issue, { size: numbers.length, hit: !numbers.includes(drawNum), numbers });
    }
    return map;
  })();
  const tailKjShaHaoNumbers = computeKjShaHaoNumbers(poolData, poolData.length);

  // 遗漏列：以全部历史数据逐期推进，每期统计开奖前遗漏已达2300期及以上的号码
  const omission2300Index = (() => {
    if (!poolData.length) return { pool: [], byIssue: new Map() };
    const lastSeen = new Map();
    const byIssue = new Map();
    for (let i = 0; i < poolData.length; i++) {
      const rec = poolData[i];
      const pool = [];
      for (const key of NUMS_1000) {
        const seen = lastSeen.get(key);
        if (seen === undefined ? i >= YILOU_2300 : i - seen >= YILOU_2300) pool.push(key);
      }
      byIssue.set(rec.issue, pool);
      lastSeen.set(`${rec.d1}${rec.d2}${rec.d3}`, i);
    }
    const nextPool = [];
    const len = poolData.length;
    for (const key of NUMS_1000) {
      const seen = lastSeen.get(key);
      if (seen === undefined ? len >= YILOU_2300 : len - seen >= YILOU_2300) nextPool.push(key);
    }
    return { pool: nextPool, byIssue };
  })();

  // 智取博众单边容错0并集、容错0交、同档容错1交与容错9交（720注组六池），按期号预计算
  const rcJiaoIndex = (() => {
    const zu6Pool = [];
    for (let a = 0; a < 10; a++) {
      for (let b = 0; b < 10; b++) {
        for (let c = 0; c < 10; c++) {
          if (a !== b && b !== c && a !== c) zu6Pool.push('' + a + b + c);
        }
      }
    }
    const pick09 = (text) => {
      const groups = parseDecompGroups(text || '');
      if (groups.length === 0) return null;
      const res = computeRongCuo(groups, zu6Pool);
      if (!res) return null;
      return {
        n0: res.none ? res.none.numbers : null,
        n1: res.levels && res.levels[0] ? res.levels[0].numbers : null,
        n9: res.levels && res.levels[8] ? res.levels[8].numbers : null,
        n4: res.levels && res.levels[3] ? res.levels[3].numbers : null,
      };
    };
    const map = new Map();
    const issues = new Set([...Object.keys(decompTexts || {}), ...Object.keys(bozhongTexts || {})]);
    for (const iss of issues) {
      const zq = pick09((decompTexts || {})[iss]);
      const bz = pick09((bozhongTexts || {})[iss]);
      const j0 = new Set([...(zq && zq.n0 ? zq.n0 : []), ...(bz && bz.n0 ? bz.n0 : [])]);
      let j9 = null;
      if (zq && bz && zq.n9 && bz.n9) {
        const bz9Set = new Set(bz.n9);
        j9 = new Set(zq.n9.filter(n => bz9Set.has(n)));
      }
      let j1 = null;
      if (zq && bz && zq.n1 && bz.n1) {
        const bz1Set = new Set(bz.n1);
        j1 = new Set(zq.n1.filter(n => bz1Set.has(n)));
      }
      let j0j = null;
      if (zq && bz && zq.n0 && bz.n0) {
        const bz0Set = new Set(bz.n0);
        j0j = new Set(zq.n0.filter(n => bz0Set.has(n)));
      }
      const z4 = zq && zq.n4 ? new Set(zq.n4) : null;
      const b4 = bz && bz.n4 ? new Set(bz.n4) : null;
      map.set(iss, { j0, j9, j1, j0j, z4, b4 });
    }
    return map;
  })();

  // 断组杀号1-2列的被杀号码：智取断组容错1与容错2的号码合并去重
  const getDuanZuSha12Numbers = (issue) => {
    const zqGroups = parseDuanZuGroups((duanZuZQTexts && duanZuZQTexts[issue]) || '');
    const zqResult = zqGroups.length > 0 ? computeDuanZuRongCuo(zqGroups, null) : null;
    const buckets = (zqResult && zqResult.buckets) || {};
    return [...new Set([...(buckets[1] || []), ...(buckets[2] || [])])].sort();
  };

  // 分解差集杀号：（智取容错high−智取容错low）∩（博众容错high−博众容错low），组六组三均参与
  const getFenJieChaNumbers = (issue, high, low) => {
    const zqGroups = parseDecompGroups((decompTexts && decompTexts[issue]) || '');
    const bzGroups = parseDecompGroups((bozhongTexts && bozhongTexts[issue]) || '');
    if (zqGroups.length === 0 || bzGroups.length === 0) return [];
    const diffOf = (groups) => {
      const lv = computeRongCuo(groups).levels;
      const hi = lv.find(l => l.level === high);
      const lo = lv.find(l => l.level === low);
      if (!hi || !lo) return null;
      const loSet = new Set(lo.numbers);
      return new Set(hi.numbers.filter(n => !loSet.has(n)));
    };
    const a = diffOf(zqGroups);
    const b = diffOf(bzGroups);
    if (!a || !b) return [];
    return [...a].filter(n => b.has(n)).sort();
  };

  // 综合列候选池：1000注 - 杀150注列 - 开奖号杀号列 - 容错10列 - 容错列
  const computeZongHeNumbers = (issue) => {
    if (!issue) return [];
    return cached(cache.zonghe, issue, () => {
      const killRec = kill150Index.get(issue);
      const killNums = killRec ? killMaskToNumbers(killRec.kill) : (issue === appNextIssue ? tailKill150Numbers : []);
      const kjRec = kjShaHaoIndex.get(issue);
      const kjNums = kjRec ? kjRec.numbers : (issue === appNextIssue ? tailKjShaHaoNumbers : []);
      const decompGroups = parseDecompGroups((decompTexts && decompTexts[issue]) || '');
      const decompResult = decompGroups.length > 0 ? computeRongCuo(decompGroups, null) : null;
      const bozhongGroups = parseDecompGroups((bozhongTexts && bozhongTexts[issue]) || '');
      const bozhongResult = bozhongGroups.length > 0 ? computeRongCuo(bozhongGroups, null) : null;
      // 容错10列 = 双方桶10并集
      const rc10Set = new Set([
        ...(decompResult && decompResult.buckets && decompResult.buckets[10] ? decompResult.buckets[10] : []),
        ...(bozhongResult && bozhongResult.buckets && bozhongResult.buckets[10] ? bozhongResult.buckets[10] : []),
      ]);
      // 容错列 = 双方桶0~12并集的对称差集
      const decompAll = [];
      const bozhongAll = [];
      if (decompResult && decompResult.buckets) {
        for (let i = 0; i <= 12; i++) if (decompResult.buckets[i]) decompAll.push(...decompResult.buckets[i]);
      }
      if (bozhongResult && bozhongResult.buckets) {
        for (let i = 0; i <= 12; i++) if (bozhongResult.buckets[i]) bozhongAll.push(...bozhongResult.buckets[i]);
      }
      const bozhongAllSet = new Set(bozhongAll);
      const interSet = new Set(decompAll.filter(n => bozhongAllSet.has(n)));
      const rcSet = new Set([...decompAll, ...bozhongAll].filter(n => !interSet.has(n)));
      const drop = new Set([...killNums, ...kjNums, ...rc10Set, ...rcSet]);
      const out = [];
      for (let n = 0; n < 1000; n++) {
        const t = String(n).padStart(3, '0');
        if (!drop.has(t)) out.push(t);
      }
      return out;
    });
  };

  // 次筛过滤：基础池滤除断1-2、杀6-5、杀8-7三列号码，作用于任意基础池
  const ciShaiFromBase = (base, issue) => {
    const kill = new Set([
      ...getDuanZuSha12Numbers(issue),
      ...getFenJieChaNumbers(issue, 6, 5),
      ...getFenJieChaNumbers(issue, 8, 7),
    ]);
    return base.filter(n => !kill.has(n));
  };

  // 三筛过滤：基础池中组六形态号码只保留智取博众容错9交或单边容错0，组三与豹子号码原样保留，再滤除智取容错0与博众容错0的交集号码
  const sanShaiFromBase = (base, issue) => {
    const jiao = rcJiaoIndex.get(issue);
    const j0 = jiao ? jiao.j0 : null;
    const j9 = jiao ? jiao.j9 : null;
    const j0j = jiao ? jiao.j0j : null;
    return base.filter(n => {
      if (j0j && j0j.has(n)) return false;
      const a = n[0];
      const b = n[1];
      const c = n[2];
      if (a !== b && b !== c && a !== c) return (j9 ? j9.has(n) : false) || (j0 ? j0.has(n) : false);
      return true;
    });
  };

  // 旧链四筛（固定口径）：综合池依次滤断1-2杀6-5杀8-7、三筛规则、容错1交，仅为初筛池提取容错0号码服务
  const computeSiShaiOldChainNumbers = (issue) => {
    if (!issue) return [];
    return cached(cache.oldsi, issue, () => {
      const ci = ciShaiFromBase(computeZongHeNumbers(issue), issue);
      const san = sanShaiFromBase(ci, issue);
      const jiao = rcJiaoIndex.get(issue);
      const j1 = jiao ? jiao.j1 : null;
      if (!j1) return san;
      return san.filter(n => !j1.has(n));
    });
  };

  // 复刻页初筛列候选池：综合池组三与全部豹子号，加容错9交，再加旧链四筛池中的容错0号码
  const computeChuShaiFuKeNumbers = (issue) => {
    if (!issue) return [];
    return cached(cache.chushai, issue, () => {
      const base = computeZongHeNumbers(issue);
      const pool = new Set(base.filter(n => n[0] === n[1] || n[1] === n[2] || n[0] === n[2]));
      BAOZI_ALL.forEach(n => pool.add(n));
      const jiao = rcJiaoIndex.get(issue);
      if (jiao && jiao.j9) jiao.j9.forEach(n => pool.add(n));
      if (jiao && jiao.j0) {
        for (const n of computeSiShaiOldChainNumbers(issue)) if (jiao.j0.has(n)) pool.add(n);
      }
      return [...pool].sort();
    });
  };

  // 次筛列候选池：当期初筛池 - 断1-2 - 杀6-5 - 杀8-7
  const computeCiShaiNumbers = (issue) => {
    if (!issue) return [];
    return cached(cache.cishai, issue, () => ciShaiFromBase(computeChuShaiFuKeNumbers(issue), issue));
  };

  // 三筛列候选池：次筛池组六形态与容错9交交集加单边容错0、组三、豹子原样并入，再滤除容错0交集
  const computeSanShaiNumbers = (issue) => {
    if (!issue) return [];
    return cached(cache.sanshai, issue, () => sanShaiFromBase(computeCiShaiNumbers(issue), issue));
  };

  // 四筛列候选池：当期三筛池滤除智取博众容错1交号码，再并入全部豹子号
  const computeSiShaiNumbers = (issue) => {
    if (!issue) return [];
    return cached(cache.sishai, issue, () => {
      const base = computeSanShaiNumbers(issue);
      const jiao = rcJiaoIndex.get(issue);
      const j1 = jiao ? jiao.j1 : null;
      const rest = j1 ? base.filter(n => !j1.has(n)) : base;
      return [...new Set([...rest, ...BAOZI_ALL])].sort();
    });
  };

  // 五筛列候选池：当期四筛池滤除遗漏池（开奖前遗漏达2300期及以上）与合并杀号池的交集号码
  const computeWuShaiNumbers = (issue) => {
    if (!issue) return [];
    return cached(cache.wushai, issue, () => {
      const base = computeSiShaiNumbers(issue);
      const yilou = issue === appNextIssue ? omission2300Index.pool : omission2300Index.byIssue.get(issue);
      if (!yilou || yilou.length === 0) return base;
      const kill = computeMergeKillFromCand(issue, decompTexts, bozhongTexts, computeChuShaiFuKeNumbers(issue));
      if (kill.length === 0) return base;
      const killSet = new Set(kill);
      const remove = new Set(yilou.filter(n => killSet.has(n)));
      if (remove.size === 0) return base;
      return base.filter(n => !remove.has(n));
    });
  };

  return { computeWuShaiNumbers };
}
