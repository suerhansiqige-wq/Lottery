// ============================================================
// 【算法锁定】分解容错核心算法（智取分解 / 博众分解 共用）
//
// 分解式格式：每期 20 组，每组 "XXXXX,XXXXX"，前后两半各 5 个数字，
//             恰好互补覆盖 0-9（已对 10880 组全量体检：无重叠、无缺位）
//
// errorCount 定义（经 544 期真实开奖数据反向验证，2026-09 重建）：
//   对某一注号码，逐组计算「少数派数量」= min(落在前半的位数, 落在后半的位数)
//   少数派数量 === 0 表示三个数字全部落在同一半（3-0 或 0-3 分布），该组判为「错」
//   errorCount = 20 组中判「错」的组数
//
// 验证依据：组六开奖号的 errorCount 在 544 期中恒落在 0~8（智取 100%、博众 99.7%），
//           UI 展示「无容错 + 容错1~9」，9 为兜底展示层；反向假设（2-1 计错）得到 12~20，直接排除。
//
// 容错等级语义（严格区分，不可合并）：
//   无容错    = errorCount === 0        （20 组全部通过，最严）
//   容错 N    = 1 <= errorCount <= N    （N = 1~9，不含无容错号码）
//
// 禁止：把 errorCount === 0 的号码并入容错1；改动 errorCount 的判定方向
// ============================================================

/** 容错等级：1~9（无容错单独处理，见 RONGCUO_NONE） */
export const RONGCUO_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

/** 无容错等级标识 */
export const RONGCUO_NONE = 0;

/** errorCount 超出容错9 即永久淘汰的阈值 */
export const RONGCUO_MAX = 9;

// ============================================================
// 【第二级含胆码口径，2026-12-26 用户变更】不再用循环胆过滤：
// 取开奖号杀号列号码的各位数字按加5模10映射成对应码集合（0对5、1对6、2对7、3对8、4对9），
// 含胆码 = 基础池中满足三条件任一的号码（2026-12-26 二次变更：三条件之和=并集，非全部对应）：含对应码至少1个数字、或和值尾（三位和模10）在对应码集合、或跨度（最大位减最小位）在对应码集合；
// 不含胆码 = 三条件均不满足的其余号码。复刻页家谱模块、投注策略保本格、正页家谱格三处共用此口径
// ============================================================
export function yingMaSetOfKjSha(kjNumbers) {
  const set = new Set();
  for (const num of kjNumbers || []) {
    for (const ch of String(num)) {
      const d = Number(ch);
      if (d >= 0 && d <= 9) set.add((d + 5) % 10);
    }
  }
  return set;
}

export function isHanDanByYingMa(n, yingSet) {
  if (!yingSet || yingSet.size === 0) return false;
  const ds = String(n).split('').map(Number);
  if (ds.length !== 3) return false;
  const hasDan = ds.some(d => yingSet.has(d));
  const sumWei = (ds[0] + ds[1] + ds[2]) % 10;
  const span = Math.max(ds[0], ds[1], ds[2]) - Math.min(ds[0], ds[1], ds[2]);
  return hasDan || yingSet.has(sumWei) || yingSet.has(span);
}

/**
 * 解析分解文本为 A/B 数字集合数组
 * @param {string} text textarea 内容，每组一行，形如 "72390,18546"
 * @returns {Array<{a:Set<number>, b:Set<number>, raw:string}>} 仅返回合法的 5+5 互补组
 */
export function parseDecompGroups(text) {
  if (!text || typeof text !== 'string') {
    return [];
  }
  const groups = [];
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    // 兼容中英文逗号
    const parts = trimmed.split(/[,，]/);
    if (parts.length !== 2) continue;
    const aDigits = parts[0].trim().split('').filter(c => /\d/.test(c)).map(Number);
    const bDigits = parts[1].trim().split('').filter(c => /\d/.test(c)).map(Number);
    if (aDigits.length !== 5 || bDigits.length !== 5) continue;
    const a = new Set(aDigits);
    const b = new Set(bDigits);
    // 每半必须 5 个不同数字，且两半无重叠
    if (a.size !== 5 || b.size !== 5) continue;
    if (aDigits.some(d => b.has(d))) continue;
    groups.push({ a, b, raw: trimmed });
  }
  return groups;
}

/**
 * 计算单注号码在给定分解组下的 errorCount
 * @param {number[]} digits 三位数字（允许重复，组三按原始三位计）
 * @param {Array<{a:Set<number>, b:Set<number>}>} groups
 * @returns {number} 判「错」的组数
 */
export function computeErrorCount(digits, groups) {
  let err = 0;
  for (const g of groups) {
    let inA = 0;
    for (const d of digits) if (g.a.has(d)) inA++;
    // inA === 0（全在后半）或 inA === digits.length（全在前半）→ 少数派为 0 → 该组判错
    if (inA === 0 || inA === digits.length) err++;
  }
  return err;
}

/** 生成全部 1000 注直选号码 '000'~'999' */
function buildAllCandidates() {
  const list = [];
  for (let i = 0; i <= 9; i++) {
    for (let j = 0; j <= 9; j++) {
      for (let k = 0; k <= 9; k++) list.push(`${i}${j}${k}`);
    }
  }
  return list;
}

const ALL_CANDIDATES = buildAllCandidates();

/**
 * 对候选号码集做容错过滤
 * @param {Array<{a:Set<number>, b:Set<number>}>} groups 已解析的分解组
 * @param {string[]} [candidates] 候选号码（三位数字字符串）。不传时默认全部 1000 注直选；
 *   传入时（哪怕为空数组）严格以传入集为准——当前业务传入《自选号码》模块的组六号码，组三不参与
 * @returns {{
 *   valid: boolean,
 *   groupCount: number,
 *   buckets: Object<number, string[]>,      // errorCount -> 号码列表
 *   levels: Array<{level:number,label:string,count:number,numbers:string[],zuLiu:number,zuSan:number}>,
 *   none: {level:number,label:string,count:number,numbers:string[],zuLiu:number,zuSan:number},
 *   eliminated: string[],                    // errorCount > 9，容错9 仍淘汰
 *   total: number
 * }}
 */
export function computeRongCuo(groups, candidates) {
  // 候选集：传入时去重 + 仅保留三位数字；不传时回退全部 1000 注
  let cand = ALL_CANDIDATES;
  if (Array.isArray(candidates)) {
    const seen = new Set();
    cand = [];
    for (const t of candidates) {
      if (typeof t !== 'string' || !/^\d{3}$/.test(t)) continue;
      if (seen.has(t)) continue;
      seen.add(t);
      cand.push(t);
    }
  }

  const empty = {
    valid: false,
    groupCount: groups ? groups.length : 0,
    buckets: {},
    levels: RONGCUO_LEVELS.map(level => ({
      level, label: `容错${level}`, count: 0, numbers: [], zuLiu: 0, zuSan: 0,
    })),
    none: { level: RONGCUO_NONE, label: '无容错', count: 0, numbers: [], zuLiu: 0, zuSan: 0 },
    eliminated: [],
    total: cand.length,
  };
  if (!groups || groups.length === 0) return empty;

  /** @type {Object<number, string[]>} */
  const buckets = {};
  const zuLiuOf = new Map();
  for (const num of cand) {
    const digits = num.split('').map(Number);
    const err = computeErrorCount(digits, groups);
    (buckets[err] || (buckets[err] = [])).push(num);
    zuLiuOf.set(num, digits[0] !== digits[1] && digits[1] !== digits[2] && digits[0] !== digits[2]);
  }

  const build = (level, label, errList) => {
    const numbers = [];
    for (const e of errList) if (buckets[e]) numbers.push(...buckets[e]);
    numbers.sort();
    let zuLiu = 0;
    for (const n of numbers) if (zuLiuOf.get(n)) zuLiu++;
    return { level, label, count: numbers.length, numbers, zuLiu, zuSan: numbers.length - zuLiu };
  };

  const levels = RONGCUO_LEVELS.map(level =>
    // 容错 N = errorCount 落在 [1, N]，严格排除 0
    build(level, `容错${level}`, Array.from({ length: level }, (_, i) => i + 1))
  );
  const none = build(RONGCUO_NONE, '无容错', [0]);

  const eliminated = [];
  for (const key of Object.keys(buckets)) {
    if (Number(key) > RONGCUO_MAX) eliminated.push(...buckets[key]);
  }
  eliminated.sort();

  return {
    valid: true,
    groupCount: groups.length,
    buckets,
    levels,
    none,
    eliminated,
    total: cand.length,
  };
}

/**
 * 单期开奖号验证：返回该期开奖号的类型与最小容错等级
 * @param {{d1:number,d2:number,d3:number}} draw 开奖号
 * @param {Array<{a:Set<number>, b:Set<number>}>} groups
 * @returns {{type:'组六'|'组三', level:number, label:string}|null}
 */
export function verifyDraw(draw, groups) {
  if (!draw || draw.d1 === undefined || !groups || groups.length === 0) return null;
  const digits = [draw.d1, draw.d2, draw.d3];
  const isZuSan = new Set(digits).size < 3;
  const level = computeErrorCount(digits, groups);
  const type = isZuSan ? '组三' : '组六';
  return { type, level, label: `${type}${level}` };
}
