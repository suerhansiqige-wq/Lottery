import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { parseDecompGroups, verifyDraw, computeRongCuo, computeErrorCount, yingMaSetOfKjSha, isHanDanByYingMa } from '../utils/decompRongCuo.js'
import { nextIssueOf, prevIssueOf } from '../utils/issueRoll.js'
import { verifyDuanZuDraw, computeDuanZuRongCuo, parseDuanZuGroups } from '../utils/duanZuRongCuo.js'
import { buildAddSubIndexPro, getAddSubNumbersPro } from '../utils/addSubPool.js'
import { buildKill150Index, getKill150Numbers, killMaskToNumbers } from '../utils/kill150.js'
import { computeMergeKillNumbers, computeMergeKillFromCand } from '../utils/mergeKill.js'
import DECOMPPL3_BASE from '../data/decompPl3Data.json'
import BOZHONGPL3_BASE from '../data/bozhongPl3Data.json'
import DUANZUZQPL3_BASE from '../data/duanZuZQPl3Data.json'
import DUANZUBZPL3_BASE from '../data/duanZuBZPl3Data.json'

// 可点击注数组件：独立管理复制状态，避免点击时整个表格重渲染
export function ClickableCount({ count, hit, numbers, color, fontSize = 13, label }) {
  const [copied, setCopied] = useState(false);

  const handleClick = useCallback(async () => {
    setCopied(true);
    const text = numbers.join(' ');
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        throw new Error('clipboard API not available');
      }
    } catch (err) {
      const textArea = document.createElement('textarea');
      textArea.value = text;
      textArea.style.position = 'fixed';
      textArea.style.left = '-9999px';
      document.body.appendChild(textArea);
      textArea.select();
      try {
        document.execCommand('copy');
      } catch (fallbackErr) {
        console.error('复制失败:', fallbackErr);
      }
      document.body.removeChild(textArea);
    }
  }, [numbers]);

  const baseColor = hit ? '#1b5e20' : (hit === false ? '#b71c1c' : (color || '#666'));
  return (
    <span
      onClick={handleClick}
      style={{ fontWeight: 800, fontSize, color: baseColor, cursor: 'pointer', position: 'relative', userSelect: 'none', display: 'inline-block', whiteSpace: 'nowrap' }}
      title="点击复制号码"
    >
      {label !== undefined ? label : `${count}注`}
      {copied && (
        <span style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', fontSize: Math.round(fontSize * 1.5), color: '#c62828', fontWeight: 900, background: 'rgba(255, 200, 200, 0.85)', borderRadius: 4, padding: fontSize < 13 ? '0 2px' : '0 4px', lineHeight: `${Math.round(fontSize * 1.85)}px` }}>✓</span>
      )}
    </span>
  );
}

// 分解文本框组件：独立管理本地状态，避免每次按键触发整个表格重渲染
const DecompTextarea = React.memo(function DecompTextarea({ value, locked, hasData, boxW, title, kind, issue, setText, onRequestUnlock }) {
  const [localValue, setLocalValue] = useState(value);
  const textareaRef = useRef(null);
  const prevValueRef = useRef(value);

  // 仅当外部值真正变化时同步（如从 Gist 加载新数据），用户输入时不重置
  useEffect(() => {
    if (prevValueRef.current !== value) {
      prevValueRef.current = value;
      setLocalValue(value);
    }
  }, [value]);

  const handleChange = useCallback((e) => {
    setLocalValue(e.target.value);
  }, []);

  const handleBlur = useCallback(() => {
    console.log('[DecompTextarea.handleBlur] kind:', kind, 'issue:', issue, 'localValue长度:', localValue?.length, 'value长度:', value?.length, 'localValue!==value:', localValue !== value);
    prevValueRef.current = localValue;
    if (setText && localValue !== value) {
      console.log('[DecompTextarea.handleBlur] 调用setText!');
      setText(issue, localValue);
    }
  }, [setText, issue, localValue, value]);

  const handleClick = useCallback(() => {
    if (locked && onRequestUnlock) {
      onRequestUnlock(kind, issue);
    } else if (!locked && textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [locked, onRequestUnlock, kind, issue]);

  return (
    <textarea
      ref={textareaRef}
      readOnly={locked}
      value={localValue}
      title={title}
      placeholder=""
      onChange={handleChange}
      onBlur={handleBlur}
      onClick={handleClick}
      style={{
        width: boxW, minWidth: boxW, flex: '0 0 auto', height: 40, resize: 'none', overflow: 'hidden', display: 'block',
        fontSize: 11, lineHeight: '19px', fontFamily: 'Consolas,Menlo,monospace',
        padding: '0 3px', boxSizing: 'border-box', borderRadius: 3,
        border: `1px solid ${locked ? '#cfd8dc' : (hasData ? '#90caf9' : '#bdbdbd')}`,
        background: locked ? '#eceff1' : (hasData ? '#fff' : '#eee'),
        color: locked ? '#78909c' : '#222',
        cursor: locked ? 'pointer' : 'text',
        whiteSpace: 'pre',
      }}
    />
  );
});

// ============================================================
// 遗漏策略：三组并集
// 组1: 百位6个最多遗漏 + 十位5个冷号(排除前5) + 个位5个冷号(排除前5)
// 组2: 十位6个最多遗漏 + 百位5个冷号 + 个位5个冷号
// 组3: 个位6个最多遗漏 + 百位5个冷号 + 十位5个冷号
// ============================================================
function getMissingAtPeriod(data, periodIndex) {
  const historical = data.slice(0, periodIndex);
  const missing = { d1: {}, d2: {}, d3: {} };
  for (let digit = 0; digit <= 9; digit++) {
    for (const pos of ['d1', 'd2', 'd3']) {
      let miss = 0;
      for (let i = historical.length - 1; i >= 0; i--) {
        if (historical[i][pos] === digit) break;
        miss++;
      }
      missing[pos][digit] = miss;
    }
  }
  return missing;
}

function selectOneGroup(missing, sixPos) {
  const result = { d1: [], d2: [], d3: [] };
  for (const pos of ['d1', 'd2', 'd3']) {
    const digits = Array.from({ length: 10 }, (_, d) => d);
    digits.sort((a, b) => missing[pos][b] - missing[pos][a]);
    if (pos === sixPos) {
      result[pos] = digits.slice(0, 6);
    } else {
      // 排除最多遗漏的5个数字，选剩余5个
      result[pos] = digits.slice(5, 10);
    }
  }
  return result;
}

function generateOmissionNumbers(data, periodIndex) {
  // 基于到periodIndex期的数据生成下一期的遗漏策略号码（遗漏1位）
  const missing = getMissingAtPeriod(data, periodIndex);
  const group1 = selectOneGroup(missing, 'd1');
  const group2 = selectOneGroup(missing, 'd2');
  const group3 = selectOneGroup(missing, 'd3');
  
  const combinations = new Set();
  for (const g of [group1, group2, group3]) {
    for (const d1 of g.d1) {
      for (const d2 of g.d2) {
        for (const d3 of g.d3) {
          combinations.add(`${d1}${d2}${d3}`);
        }
      }
    }
  }
  return Array.from(combinations).sort();
}

// ============================================================
// 遗漏2位策略：三组并集
// 组1: 百位5个最多遗漏 + 十位5个最多遗漏 + 个位排除前5（选后5）
// 组2: 十位5个最多遗漏 + 个位5个最多遗漏 + 百位排除前5（选后5）
// 组3: 百位5个最多遗漏 + 个位5个最多遗漏 + 十位排除前5（选后5）
// ============================================================
function selectTwoGroups(missing, excludePos) {
  // excludePos: 哪个位置排除最多遗漏的5个数字（选后5），其他位置选前5
  const result = { d1: [], d2: [], d3: [] };
  
  for (const pos of ['d1', 'd2', 'd3']) {
    const digits = Array.from({ length: 10 }, (_, d) => d);
    digits.sort((a, b) => missing[pos][b] - missing[pos][a]);
    
    if (pos === excludePos) {
      // 这个位置排除最多遗漏的5个，选剩余5个
      result[pos] = digits.slice(5, 10);
    } else {
      // 其他位置选最多遗漏的5个
      result[pos] = digits.slice(0, 5);
    }
  }
  
  return result;
}

function generateOmissionNumbers2(data, periodIndex) {
  // 基于到periodIndex期的数据生成下一期的遗漏2位策略号码
  const missing = getMissingAtPeriod(data, periodIndex);
  const group1 = selectTwoGroups(missing, 'd3'); // 个位排除前5
  const group2 = selectTwoGroups(missing, 'd1'); // 百位排除前5
  const group3 = selectTwoGroups(missing, 'd2'); // 十位排除前5
  
  const combinations = new Set();
  for (const g of [group1, group2, group3]) {
    for (const d1 of g.d1) {
      for (const d2 of g.d2) {
        for (const d3 of g.d3) {
          combinations.add(`${d1}${d2}${d3}`);
        }
      }
    }
  }
  return Array.from(combinations).sort();
}

// ============================================================
// 遗漏3位策略：三组并集
// 组1: 百位6个最多遗漏 + 十位5个最多遗漏 + 个位5个最多遗漏
// 组2: 十位6个最多遗漏 + 个位5个最多遗漏 + 百位5个最多遗漏
// 组3: 百位6个最多遗漏 + 个位5个最多遗漏 + 十位5个最多遗漏
// ============================================================
function selectThreeGroups(missing, sixPos) {
  // sixPos: 哪个位置选6个最多遗漏，其他位置选5个最多遗漏
  const result = { d1: [], d2: [], d3: [] };
  
  for (const pos of ['d1', 'd2', 'd3']) {
    const digits = Array.from({ length: 10 }, (_, d) => d);
    digits.sort((a, b) => missing[pos][b] - missing[pos][a]);
    
    if (pos === sixPos) {
      // 这个位置选6个最多遗漏
      result[pos] = digits.slice(0, 6);
    } else {
      // 其他位置选5个最多遗漏
      result[pos] = digits.slice(0, 5);
    }
  }
  
  return result;
}

function generateOmissionNumbers3(data, periodIndex) {
  // 基于到periodIndex期的数据生成下一期的遗漏3位策略号码
  const missing = getMissingAtPeriod(data, periodIndex);
  const group1 = selectThreeGroups(missing, 'd1'); // 百位6个，其他5个
  const group2 = selectThreeGroups(missing, 'd2'); // 十位6个，其他5个
  const group3 = selectThreeGroups(missing, 'd1'); // 百位6个，其他5个
  
  const combinations = new Set();
  for (const g of [group1, group2, group3]) {
    for (const d1 of g.d1) {
      for (const d2 of g.d2) {
        for (const d3 of g.d3) {
          combinations.add(`${d1}${d2}${d3}`);
        }
      }
    }
  }
  return Array.from(combinations).sort();
}

// ============================================================
// 【算法锁定】横加减 / 竖加减 4列（对齐 Excel「黄金三格」福表 G~R 列，每 3 列合并为 1 格）
// 横相减：|百-十|、|十-个|、|百-个|              （Excel G/H/I = ABS(B-C)、ABS(C-D)、ABS(B-D)）
// 横相加：(百+十)取尾、(十+个)取尾、(百+个)取尾  （Excel J/K/L = IF(x+y>=10,x+y-10,x+y)）
// 竖相减：|本期-上期|同位差（百/十/个）           （Excel M/N/O = ABS(B上-B本)）
// 竖相加：(本期+上期)同位取尾（百/十/个）         （Excel P/Q/R = IF(B上+B本>=10,...-10,...)）
// 数值口径由 enrichDataOptimized.js 的 hSub/hAdd/vSub/vAdd 提供，禁止在此重复计算
// 显示规则：与生号/连号/必出号一致，统一下移一行（当期行显示上一期算出的值）
// 合并规则：每组 3 个一位数连写为一个单元格（如 7,1,6 → 716），与生号/连号显示风格一致
// ============================================================
const HJS_COLS = [
  { field: 'hSub', th: '横相减', title: '横相减：|百-十| |十-个| |百-个| 三位连写' },
  { field: 'hAdd', th: '横相加', title: '横相加：(百+十) (十+个) (百+个) 取尾 三位连写' },
  { field: 'vSub', th: '竖相减', title: '竖相减：|本期百-上期百| |本期十-上期十| |本期个-上期个| 三位连写' },
  { field: 'vAdd', th: '竖相加', title: '竖相加：(本期百+上期百) (本期十+上期十) (本期个+上期个) 取尾 三位连写' },
];

// 横相减/横相加/竖相减/竖相加 四列开关：2026-11-01 用户要求隐藏。
// 只隐藏表格展示，数据照常计算（加减号码候选池依赖横相加与横相减）；改回 true 即恢复显示
// 2026-12-21 用户要求正页也隐藏（截图圈定7列之一），全页隐藏
const SHOW_HJS_COLS_BASE = false;

// 生号/连号/必出号 三列开关：2026-11-04 用户要求隐藏
// 2026-12-21 用户要求正页也隐藏（截图圈定7列之一），全页隐藏
const SHOW_SLBC_COLS_BASE = false;

const SHOW_ADDSUB_PRO_COL_BASE = false; // 隔一用二增强列（增强93.1%）；用户要求隐藏，数据照常计算（直选高倍基础池依赖），改回 true 即恢复显示

const SHOW_KILL150_COL_BASE = false; // 杀150注列：二阶差百十补至150主套，错1期插上期数字池百十补60、中2期回；用户要求隐藏，数据照常计算（综合列依赖），改回 true 即恢复显示
const SHOW_KAIJIANG_SHAHAO_COL_BASE = false; // 开奖号杀号列：上期奖号+和值各位+跨度数字池，组选转直选（不含豹子）；用户要求隐藏，数据照常计算（综合列依赖），改回 true 即恢复显示

// 容错00 / 容错 / 前1期 列开关：用户要求隐藏，数据照常计算（综合列与直选高倍基础池依赖），改回 true 即恢复显示
const SHOW_RC10_COL_BASE = false;
const SHOW_RC_COL_BASE = false;

// 交集容错列开关：交集号码 - 容错列 - 容错10列 + 双方无容错；用户要求隐藏，数据照常计算（直选高倍基础池依赖），改回 true 即恢复显示
const SHOW_JJRONGCUO_COL_BASE = false;

// 综合列开关：1000注 - 杀150注列 - 开奖号杀号列 - 容错10列 - 容错列
const SHOW_ZONGHE_COL = true;

// 次筛列开关：初筛池 - 杀6-5 - 杀8-7，仅复刻页显示
const SHOW_CISHAI_COL_BASE = true;

// 复刻页期数筛选按钮组取值：选中项显示为"近N期"，全部保持原文
const SHOW_COUNT_OPTIONS = [10, 20, 30, 50, 70, 100, 150, 200, 250, 300, 365, 400, 500, 1000, 2000, 'all'];

// 全部豹子号：四筛列候选池无条件并入
const BAOZI_ALL = ['000', '111', '222', '333', '444', '555', '666', '777', '888', '999'];
const ZU6_ALL = [];
for (let za = 0; za < 10; za++) for (let zb = 0; zb < 10; zb++) for (let zc = 0; zc < 10; zc++) if (za !== zb && zb !== zc && za !== zc) ZU6_ALL.push('' + za + zb + zc);
// 三筛列开关：次筛组六 ∩ 智取博众容错9交，加次筛单边容错0、组三、豹子原样并入，再滤除容错0交，仅复刻页显示
const SHOW_SANSHAI_COL_BASE = true;

// 四筛列开关：三筛池滤除智取博众容错1交号码，仅复刻页显示
const SHOW_SISHAI_COL_BASE = true;

// 遗漏列门槛：3D开奖以来全历史中开出前遗漏已达2300期及以上的号码入池
const YILOU_2300 = 2300;

// 000至999全部号码（预生成，供遗漏列逐期扫描）
const NUMS_1000 = Array.from({ length: 1000 }, (_, n) => String(n).padStart(3, '0'));

// 遗漏列开关：四筛右侧，仅复刻页显示；用户要求隐藏(2026-12-18)，数据照常计算（遗漏列自身显示用）
const SHOW_YILOU2300_COL_BASE = false;

// 断组杀号1-2列开关：杀掉智取断组容错1到2的号码（约32注）；列隐藏，杀号仍参与直选高倍列滤除
const SHOW_DUANZU_SHA12_COL_BASE = false;

// 分解差集杀号列开关：断组杀号1-2列右侧嵌入 6−5、7−6、8−7、9−8 四列；列隐藏，杀号仍参与直选高倍列滤除
const SHOW_FENJIE_CHA_COLS_BASE = false;

// 分解差集杀号列配置：（智取容错high−智取容错low）∩（博众容错high−博众容错low）= 当期杀号
const FENJIE_CHA_COLS = [
  { key: 'fj65', high: 6, low: 5, th: '分解杀6-5' },
  { key: 'fj76', high: 7, low: 6, th: '分解杀7-6' },
  { key: 'fj87', high: 8, low: 7, th: '分解杀8-7' },
  { key: 'fj98', high: 9, low: 8, th: '分解杀9-8' },
];

// 杀号模块列开关：复刻页表下三个杀号模块（断组1-2/容错6减5差集交集/容错8减7差集交集）以列形式嵌入合并杀号列右侧；模块本体不动
const SHOW_SHA_MOD_COLS = false; // 断1-2/杀6-5/杀8-7杀号组列：正页隐藏（2026-12-22 用户要求），数据照常计算（次筛池依赖杀6-5、杀8-7）

// 杀号模块列配置：口径与复刻页表下同名模块完全一致；✓=奖号不在杀集(杀对)，✗=奖号被杀(误杀)
const SHA_MOD_COLS = [
  { key: 'shamoddz', rec: 'dz', th: '断1-2', homeOnly: true, title: '组号逻辑：智取断组容错1 加 容错2 号码合并去重；✓=奖号不在杀集(杀对)，✗=奖号被杀(误杀)' },
  { key: 'shamod65', rec: 'cha65', th: '杀6-5', replicaHidden: true, title: '组号逻辑：智取容错6减容错5 与 博众容错6减容错5 两差集取交集，组六组三均参与；✓=奖号不在杀集(杀对)，✗=奖号被杀(误杀)' },
  { key: 'shamod87', rec: 'cha87', th: '杀8-7', replicaHidden: true, title: '组号逻辑：智取容错8减容错7 与 博众容错8减容错7 两差集取交集，组六组三均参与；✓=奖号不在杀集(杀对)，✗=奖号被杀(误杀)' },
];

// 直选高倍列开关：增强93.1%∩交集号码∩交集容错∩综合，剔除容错10+容错，再滤除断组杀号1-2与分解杀6-5/7-6/8-7/9-8当期号码
const SHOW_ZHIXUAN_GAOBEI_COL_BASE = true;

// 合并杀号列开关：容错1智取+博众合并去重，滤除智取2与博众2交集号码=当期杀号；✓=杀对，✗=误杀
const SHOW_MERGE_KILL_COL = false; // 正页合并杀号列：用户要求隐藏（2026-12-22），数据照常计算（合并杀号列自身显示用）
// 复刻页合并杀号列开关：用户要求隐藏(2026-12-18)，数据照常计算（合并杀号列自身显示用）；首页合并杀号列仍用 SHOW_MERGE_KILL_COL
const SHOW_MERGE_KILL_COL_FUKE = false;

// 断组容错列开关：2026-11-04 用户要求新增（智取断组+博众断组容错2合并）

// 前1期断组列开关：采用前,1期智取断组和博众断组容错1验证当期

// 前2期断组列开关：采用前2期智取断组和组和博众断组容错1验证当期

// 前3期断组列开关：采用前3期智取断组和博众断组容错1验证当期

// 前4期断组列开关：采用前4期智取断组和博众断组容错1验证当期

// 前5期断组列开关：采用前5期智取断组和博众断组容错1验证当期

// 前6期断组列开关：采用前6期智取断组和博众断组容错1验证当期

// 前1期列开关：2026-11-06 用户要求新增（采用前一期分解数据容错10验证当期）

// 前1期容错列开关：2026-11-06 用户要求新增（采用前一期分解数据容错0~12对称差集验证当期）

// 前2期容错列开关：2026-11-06 用户要求新增（采用前2期分解数据容错0~12对称差集验证当期）

// 前2期列开关：2026-11-06 用户要求新增（采用前2期分解数据容错10并集验证当期）

// 渲染横加减/竖加减4个合并单元格；src 为空或该组无上期数据（全 null）时显示 -
function renderHjsCells(src, show) {
  if (!show) return [];
  return HJS_COLS.map((c, i) => {
    const arr = src ? src[c.field] : null;
    const has = arr && arr.some(v => v !== null && v !== undefined);
    return (
      <td key={'hjs' + i} title={c.title} style={{ fontWeight: 700, color: '#000' }}>
        {has ? arr.join('') : '-'}
      </td>
    );
  });
}

// ============================================================
// ============================================================
// 智取分解 / 博众分解 两列（表格最右侧）
// 【样式锁定】文本框宽随内容自适应（见 calcDecompBoxWidth）、高固定 40px（仅显示 2 行）、
//   overflow:hidden 禁滚动条、resize:none 禁拖拽缩放；有数据白底，无数据灰底
// 【交互锁定】已锁定期号 -> readOnly + 置灰 + 点击弹密码框；未锁定 -> 可编辑，
//   onChange 即时写回 App.jsx 并触发容错重算
// ============================================================
const DECOMP_COLS = [
  { kind: 'decomp', th: '智取分解', title: '智取分解：每期 20 组 5-5 分解，格式 XXXXX,XXXXX，组间换行' },
  { kind: 'bozhong', th: '博众分解', title: '博众分解：每期 20 组 5-5 分解，格式 XXXXX,XXXXX，组间换行' },
  { kind: 'duanzuZQ', th: '智取断组', title: '智取断组：每期 20 组 334 断组，格式 307,189,6245（简化）或 012/345/6789,013/245/6789,014/235/6789（完整），组间换行' },
  { kind: 'duanzuBZ', th: '博众断组', title: '博众断组：每期 20 组 334 断组，格式 307,189,6245（简化）或 012/345/6789,013/245/6789,014/235/6789（完整），组间换行' },
];

// 前1期智取/前1期博众（仅复刻页）：插在博众断组右侧，用上一期的分解数据来分解验证当期
const PREV_DECOMP_COLS = [
  { kind: 'prevDecomp', srcKind: 'decomp', th: '前1期智取', title: '前1期智取：调用上一期智取分解数据来分解当期，徽章=当期开奖对上一期分解的最小容错等级' },
  { kind: 'prevBozhong', srcKind: 'bozhong', th: '前1期博众', title: '前1期博众：调用上一期博众分解数据来分解当期，徽章=当期开奖对上一期分解的最小容错等级' },
];

// 排智取分解/排博众分解/排前1期智取/排前1期博众 四列（仅复刻页，2027-01-01 用户要求）：
//   插在前1期博众右侧，调用排列三应用的智取分解、博众分解数据作为分解条件来分解福彩3D当期开奖；
//   只读展示（数据在排列三应用内维护）；排列三应用的 JSON 基线被其 DECOMP_BLANK 开关置空，
//   生效数据即本站数据键 pl3_decompTexts / pl3_bozhongTexts（线上两应用同域名共享）；
//   本地端口隔离读不到对方 localStorage，故以排列三基线副本（decompPl3Data/bozhongPl3Data，
//   2027-01-02 由排列三 Gist 云端 130 期复制）作兜底：LS 有值时 LS 覆盖基线
const PL3_DECOMP_COLS = [
  { kind: 'pl3Decomp', src: 'decomp', prev: false, th: '排智取分解', title: '排智取分解：调用排列三同期智取分解数据来分解福彩3D当期，徽章=福彩3D当期开奖对排列三智取分解的最小容错等级' },
  { kind: 'pl3Bozhong', src: 'bozhong', prev: false, th: '排博众分解', title: '排博众分解：调用排列三同期博众分解数据来分解福彩3D当期，徽章=福彩3D当期开奖对排列三博众分解的最小容错等级' },
  { kind: 'pl3PrevDecomp', src: 'decomp', prev: true, th: '排前1期智取', title: '排前1期智取：调用排列三前1期智取分解数据来分解福彩3D当期，徽章=福彩3D当期开奖对排列三前1期智取分解的最小容错等级' },
  { kind: 'pl3PrevBozhong', src: 'bozhong', prev: true, th: '排前1期博众', title: '排前1期博众：调用排列三前1期博众分解数据来分解福彩3D当期，徽章=福彩3D当期开奖对排列三前1期博众分解的最小容错等级' },
];

// 前1期智取断组/前1期博众断组（仅断组页）：插在博众断组右侧，用上一期的断组数据来断组验证当期
const PREV_DUANZU_COLS = [
  { kind: 'prevDuanzuZQ', srcKind: 'duanzuZQ', th: '前1期智取断组', title: '前1期智取断组：调用上一期智取断组数据来断组当期，徽章=当期开奖对上一期断组的最小容错等级' },
  { kind: 'prevDuanzuBZ', srcKind: 'duanzuBZ', th: '前1期博众断组', title: '前1期博众断组：调用上一期博众断组数据来断组当期，徽章=当期开奖对上一期断组的最小容错等级' },
];

// 排智取断组/排博众断组/排前1期智取断组/排前1期博众断组 四列（仅断组页）：
//   插在前1期博众断组右侧，调用排列三应用的智取断组、博众断组数据作为断组条件来断组福彩3D当期开奖；
//   只读展示（数据在排列三应用内维护）；生效数据即本站数据键 pl3_duanZuZQTexts / pl3_duanZuBZTexts（线上两应用同域名共享）；
//   本地端口隔离读不到对方 localStorage，故以排列三断组基线副本（duanZuZQPl3Data/duanZuBZPl3Data，
//   2027-01-02 由排列三 Gist 云端 114 期复制）作兜底：LS 有值时 LS 覆盖基线
const PL3_DUANZU_COLS = [
  { kind: 'pl3DuanzuZQ', src: 'duanzuZQ', prev: false, th: '排智取断组', title: '排智取断组：调用排列三同期智取断组数据来断组福彩3D当期，徽章=福彩3D当期开奖对排列三智取断组的最小容错等级' },
  { kind: 'pl3DuanzuBZ', src: 'duanzuBZ', prev: false, th: '排博众断组', title: '排博众断组：调用排列三同期博众断组数据来断组福彩3D当期，徽章=福彩3D当期开奖对排列三博众断组的最小容错等级' },
  { kind: 'pl3PrevDuanzuZQ', src: 'duanzuZQ', prev: true, th: '排前1期智取断组', title: '排前1期智取断组：调用排列三前1期智取断组数据来断组福彩3D当期，徽章=福彩3D当期开奖对排列三前1期智取断组的最小容错等级' },
  { kind: 'pl3PrevDuanzuBZ', src: 'duanzuBZ', prev: true, th: '排前1期博众断组', title: '排前1期博众断组：调用排列三前1期博众断组数据来断组福彩3D当期，徽章=福彩3D当期开奖对排列三前1期博众断组的最小容错等级' },
];

// 读取排列三应用生效分解数据：值可能是数组（每期 20 个字符串）或已拼接字符串，统一归一化为换行拼接字符串
const loadPl3Texts = () => {
  const read = (key, base) => { try { const s = localStorage.getItem(key); const o = s ? JSON.parse(s) : {}; return Object.assign({}, base || {}, o); } catch { return base || {}; } };
  const norm = (obj) => {
    const out = {};
    for (const k of Object.keys(obj || {})) {
      const v = obj[k];
      out[k] = Array.isArray(v) ? v.join('\n') : (typeof v === 'string' ? v : '');
    }
    return out;
  };
  return { decomp: norm(read('pl3_decompTexts', DECOMPPL3_BASE)), bozhong: norm(read('pl3_bozhongTexts', BOZHONGPL3_BASE)), duanzuZQ: norm(read('pl3_duanZuZQTexts', DUANZUZQPL3_BASE)), duanzuBZ: norm(read('pl3_duanZuBZTexts', DUANZUBZPL3_BASE)) };
};

// 【格宽随内容自适应】用户要求“每一个格宽度要与数据参数紧挨着”：
//   文本框宽 = 该列最长一行字符数 × 等宽字体单字宽 + 边框内边距，
//   列宽由「文本框 + 4px 间隙 + 徽章」的 max-content 自然决定，
//   数据右缘贴住框右缘、徽章贴住格右缘，格内不留死白、列内不留死灰。
//   注意：不能依赖 textarea 默认 cols=20 的固有宽（约 129px），那会把列撑出死白。
const DECOMP_CHAR_W = 6.1;    // Consolas/Menlo 11px 的单个等宽字符宽
const DECOMP_BOX_CHROME = 8;  // 文本框 padding 3×2 + border 1×2
const DECOMP_MIN_W = 76;      // 空白态下限：刚好容下一行 XXXXX,XXXXX
const DECOMP_MAX_W = 240;     // 上限：防止手输超长行把表格撑爆
const calcDecompBoxWidth = (texts, issues) => {
  let maxLen = 0;
  for (const issue of issues) {
    const t = (texts && texts[issue]) || '';
    for (const line of t.split('\n')) if (line.length > maxLen) maxLen = line.length;
  }
  return Math.min(Math.max(maxLen * DECOMP_CHAR_W + DECOMP_BOX_CHROME, DECOMP_MIN_W), DECOMP_MAX_W);
};

/** 号码输入卡（左：直选大底，右：精选组选号码）：手动输入框
 *  左卡（大底）是直选号码源，供下方直选高倍与分解容错使用；
 *  右卡（精选）填组选号码，展开成直选号码后从大底剔除并进保本投注 */
function SelfPickInputModule({ issue, title, value, onChange, accent = '#00838f', bg = '#e0f7fa', badgeColor = '#00695c', border = '#4dd0e1', titleSize = 18, placeholder = '手动输入号码，空格/逗号/换行分隔' }) {
  const count = useMemo(() => parsePickNumbers(value).length, [value]);

  return (
    <div style={{ width: '100%', border: `2px solid ${accent}`, borderRadius: 6, background: bg, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
      <div style={{
        padding: '6px 10px', background: accent, color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'flex-start', gap: 8, flexWrap: 'wrap',
      }}>
        <span style={{ fontSize: titleSize, fontWeight: 800 }}>{title}</span>
        <span style={{
          fontSize: 12, fontWeight: 800, color: badgeColor,
          background: '#fff', borderRadius: 10, padding: '1px 8px', whiteSpace: 'nowrap',
        }}>
          {count} 注
        </span>
        <span style={{ fontSize: 11, fontWeight: 600, opacity: 0.9, marginLeft: 'auto' }}>
          {issue ? `${issue} 期` : '—'}
        </span>
      </div>
      <div style={{ padding: 8 }}>
        <textarea
          value={value || ''}
          onChange={(e) => onChange && onChange(e.target.value)}
          placeholder={placeholder}
          spellCheck={false}
          style={{
            display: 'block', width: '100%', boxSizing: 'border-box', height: 72, resize: 'none',
            fontSize: 12, fontFamily: 'Consolas,monospace', lineHeight: '16px',
            padding: 4, border: `1px solid ${border}`, borderRadius: 3,
            background: '#fff', color: badgeColor,
            overflowY: 'auto', cursor: 'text',
          }}
        />
      </div>
    </div>
  );
}

/** 三位数字的全排列（去重后交给调用方的 Set）：组六 6 注、组三 3 注、豹子 1 注 */
const permute3 = (num) => {
  const d = num.split('');
  const out = [];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      if (j === i) continue;
      out.push(d[i] + d[j] + d[3 - i - j]);
    }
  }
  return out;
};

export const parsePickNumbers = (text) => {
  const seen = new Set();
  const nums = [];
  for (const t of (text || '').split(/[\s,，;；]+/)) {
    if (!/^\d{3}$/.test(t) || seen.has(t)) continue;
    seen.add(t);
    nums.push(t);
  }
  return nums;
};

/** 组选号码展开为直选号码；同一组选的不同写法（012 与 210）展开结果相同，自动只留一份 */
export const expandZuxuanToZhixuan = (tokens) => {
  const out = new Set();
  for (const t of tokens) for (const p of permute3(t)) out.add(p);
  return out;
};

const BAOZI_NUMS = ['000','111','222','333','444','555','666','777','888','999'];



// 循环胆列：5数字组合252种（模块级一次构建），周期窗口12期含本期（全历史零空白零红行的最长窗口）
const XHD_WINDOW = 12;
const XHD_COMBOS = (() => {
  const out = [];
  for (let a = 0; a < 10; a++) for (let b = a + 1; b < 10; b++) for (let c = b + 1; c < 10; c++) for (let d = c + 1; d < 10; d++) for (let e = d + 1; e < 10; e++)
    out.push({ mask: (1 << a) | (1 << b) | (1 << c) | (1 << d) | (1 << e), digits: [a, b, c, d, e] });
  return out;
})();



function FullDataTable({
  data, showCount, setShowCount, trialDigits, onTrialChange,
  // 加减号码需要回溯200期历史，而 data 已被 enrichData 窗口化，故另传完整数据
  fullData,
  decompTexts = {}, bozhongTexts = {}, duanZuZQTexts = {}, duanZuBZTexts = {},
  setDecompText, setBozhongText, setDuanZuZQText, setDuanZuBZText,
  lockedDecomp, lockedBozhong, lockedDuanZuZQ, lockedDuanZuBZ,
  onRequestUnlock,
  // App.jsx 基于 baseData 算出的下期待开奖期号；分解录入框必须用它，
  // 不能用本文件预留行内部的 nextIssue——后者基于 enrichedData，
  // 存在测试行时会多算一期，导致分解条件对错期号
  nextIssue: appNextIssue,
  // 直选大底（从 DecompRongCuoPanel 移入右侧面板）
  // 左卡「直选大底」= selfPick*，是直选号码源；右卡「精选」= selfPickJx*，填组选号码，展开后从大底剔出并进保本投注
  selfPickIssue,
  selfPickValue,
  onSelfPickChange,
  selfPickJxValue,
  onSelfPickJxChange,
  // 直选高倍（手动录入模式，作为分解号码池）
  zhiXuanGaoBeiValue,
  onZhiXuanGaoBeiChange,
  // 分解容错「无容错」号码（智取∪博众），并入保本投注
  wuRongCuoNumbers = [],
  // 直选高倍组六号码回调（用于分解容错模块）
  onZhiXuanGaoBeiZuLiuChange,
  // 投注策略新增框号码回调（保本投注 ∪ 综合滤直选高倍）
  onStrategyExtraNumbersChange,
  // 首页我的号码交集模块：交集号码与综合列预留行池回调
  onReservedPoolsChange,
  zonghe100Only = false,
  forceShowAll = false,
  // 精简页视图（2027-01-01 用户要求，替代高倍页与研究页）：'decomp'=分解页（开奖期号/开奖号/和值/跨度 + 复刻页8列分解数据），'duanzu'=断组页（同前四列 + 8列断组数据：智取/博众断组 + 前1期两列 + 排字头四列）；装饰与复刻页主表一致，其余列与模块与预留行均不渲染
  simpleView = null,
}) {
  // 列显示规则（2026-12-22 用户要求）：正页隐藏增强93.1%/交集容错/杀150注/杀150注过滤/开奖号杀号/开奖号过滤/容错10/容错/次筛/三筛/四筛/遗漏/断组杀号1-2/分解杀6-5至9-8/合并杀号各列（数据照常计算）；复刻页保持原口径（次筛/三筛/四筛仍显示）；五筛列已于2027-01-01整体删除
  const SHOW_HJS_COLS = SHOW_HJS_COLS_BASE;
  const SHOW_SLBC_COLS = SHOW_SLBC_COLS_BASE;
  const SHOW_FENJIE_CHA_COLS = false; // 分解杀6-5/7-6/8-7/9-8列：正页隐藏（2026-12-22 用户要求），数据照常计算（隐藏仍参与杀号链）
  const SHOW_ADDSUB_PRO_COL = false; // 增强93.1%列：正页隐藏（2026-12-22 用户要求），数据照常计算（直选高倍基础池依赖）
  const SHOW_KILL150_COL = false; // 杀150注列：正页隐藏（2026-12-22 用户要求），数据照常计算（综合列依赖）
  const SHOW_KILL150_GL_COL = false; // 杀150注过滤列：正页隐藏（2026-12-22 用户要求），随杀150注列同显隐
  const SHOW_KJ_GL_COL = false; // 开奖号过滤列：正页隐藏（2026-12-22 用户要求），随开奖号杀号列同显隐
  const SHOW_KAIJIANG_SHAHAO_COL = false; // 开奖号杀号列：正页隐藏（2026-12-22 用户要求），数据照常计算（综合列依赖）
  const SHOW_RC10_COL = false; // 容错10列：正页隐藏（2026-12-22 用户要求），数据照常计算
  const SHOW_RC_COL = false; // 容错列：正页隐藏（2026-12-22 用户要求），数据照常计算
  const SHOW_JJRONGCUO_COL = false; // 交集容错列：正页隐藏（2026-12-22 用户要求），数据照常计算
  const SHOW_DUANZU_SHA12_COL = false; // 断组杀号1-2列：正页隐藏（2026-12-22 用户要求），数据照常计算（隐藏仍参与杀号链）
  const SHOW_CISHAI_COL = forceShowAll; // 次筛列：正页隐藏（2026-12-22 用户要求），仅复刻页显示
  const SHOW_SANSHAI_COL = forceShowAll; // 三筛列：正页隐藏（2026-12-22 用户要求），仅复刻页显示
  const SHOW_SISHAI_COL = forceShowAll; // 四筛列：正页隐藏（2026-12-22 用户要求），仅复刻页显示
  const SHOW_YILOU2300_COL = false; // 遗漏列：正页隐藏（2026-12-22 用户要求）
  const SHOW_QISHAI_COL = forceShowAll;
  const SHOW_BASHAI_COL = forceShowAll;
  // 循环胆列（2026-12-20 用户要求）：仅复刻页显示，八筛列右侧；胆码组=该期之前12期（不含本期，开奖前口径，2026-12-24 用户锁定）开奖号为一个周期扫出的5数字组（预留行与已开奖行同口径），预留行随同步自动推下期组
  const SHOW_XUNHUANDAN_COL = forceShowAll;
  const SHOW_ZHIXUAN_GAOBEI_COL = SHOW_ZHIXUAN_GAOBEI_COL_BASE && !forceShowAll;
  // 杀号模块列视图过滤：断组1-2列仅首页显示（用户要求复刻页删除），两差集交集列双视图显示
  const SHA_MOD_COLS_VIEW = SHA_MOD_COLS.filter(col => !(forceShowAll && (col.homeOnly || col.replicaHidden)));

  const displayData = useMemo(() => data.slice(-showCount), [data, showCount])
  // 首行显示项在完整数据中的上一期（下移一行列在首行也要显示上期值，而非自身）
  const prevOfFirstDisplay = data.length - displayData.length > 0 ? data[data.length - displayData.length - 1] : null
  const isTrialRow = (item) => trialDigits && trialDigits.every(d => d !== null) && data.length > 0 && item.issue === data[data.length - 1].issue

  // 计算遗漏策略号码（窗口化计算，只计算显示的期数）
  const omissionNumbersMap = useMemo(() => {
    const map = new Map();
    const map2 = new Map();
    const map3 = new Map();
    const map4 = new Map(); // 三个策略的并集
    
    // 只计算displayData中的期数
    for (const item of displayData) {
      const idx = data.indexOf(item);
      if (idx < 0) continue;
      
      const issue = item.issue;
      const numbers = generateOmissionNumbers(data, idx + 1);
      const numbers2 = generateOmissionNumbers2(data, idx + 1);
      const numbers3 = generateOmissionNumbers3(data, idx + 1);
      map.set(issue, numbers);
      map2.set(issue, numbers2);
      map3.set(issue, numbers3);
      
      // 合并三个策略的号码（取并集）
      const union = new Set([...numbers, ...numbers2, ...numbers3]);
      map4.set(issue, Array.from(union).sort());
    }
    return { map, map2, map3, map4 };
  }, [data, displayData]);

  // 加减号码：各期用其前 ADD_SUB_LOOKBACK 期的横相加∪横相减候选池验证当期开奖号
  // poolData = 完整历史 + 试验行（试验行只存在于窗口化的 data 末尾）
  const poolData = useMemo(() => {
    const base = fullData && fullData.length ? fullData : data;
    const known = new Set(base.map(d => d.issue));
    const extra = data.filter(d => !known.has(d.issue));
    return extra.length ? [...base, ...extra] : base;
  }, [fullData, data]);
  const addSubIndexPro = useMemo(() => buildAddSubIndexPro(poolData), [poolData]);
  const issueIndexMap = useMemo(() => {
    const m = new Map();
    poolData.forEach((d, i) => { if (!m.has(d.issue)) m.set(d.issue, i); });
    return m;
  }, [poolData]);
  // 下期预留行：用最后一期往前200期建池，尚无开奖号故只出注数与复制，不出对错
  const tailAddSubNumbersPro = useMemo(() => getAddSubNumbersPro(poolData, poolData.length), [poolData]);
  // 杀150注：二阶差百十补至150主套，错1期插上期数字池百十补60、中2期回
  const kill150Index = useMemo(() => buildKill150Index(poolData), [poolData]);
  // 跨窗口持久按期缓存：切换筛选期号只查表不重算；仅当对应数据/分解文本引用变化时按期重算（数字口径不变）
  const persistStore = (store, sig, key, fn) => {
    let e = store.current.get(key);
    if (!e || e.sig !== sig) {
      e = { sig, val: fn() };
      store.current.set(key, e);
    }
    return e.val;
  };
  const mergeKillSig = useMemo(() => ({}), [poolData, issueIndexMap, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts, kill150Index]);
  const mergeKillStore = useRef(new Map());
  // 合并杀号列：当期容错1智取+博众合并去重，滤除智取2与博众2交集号码；✓=奖号不在杀集（杀对），✗=奖号被杀（误杀）
  const mergeKillIndex = useMemo(() => {
    const map = new Map();
    for (const item of displayData) {
      const index = issueIndexMap.get(item.issue);
      if (index === undefined) continue;
      const kill = persistStore(mergeKillStore, mergeKillSig, item.issue, () => computeMergeKillNumbers(poolData, index, item.issue, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts, kill150Index));
      if (kill.length === 0) continue;
      const draw = '' + item.d1 + item.d2 + item.d3;
      map.set(item.issue, { size: kill.length, numbers: kill, hit: !kill.includes(draw) });
    }
    return map;
  }, [displayData, poolData, issueIndexMap, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts, kill150Index]);
  const tailKill150Numbers = useMemo(() => getKill150Numbers(poolData, poolData.length), [poolData]);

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
  const kjShaHaoIndex = useMemo(() => {
    const map = new Map();
    for (let i = 1; i < poolData.length; i++) {
      const numbers = computeKjShaHaoNumbers(poolData, i);
      const item = poolData[i];
      const drawNum = `${item.d1}${item.d2}${item.d3}`;
      map.set(item.issue, { size: numbers.length, hit: !numbers.includes(drawNum), numbers });
    }
    return map;
  }, [poolData]);
  const tailKjShaHaoNumbers = useMemo(() => computeKjShaHaoNumbers(poolData, poolData.length), [poolData]);

  // 排列三生效分解数据（排智取分解四列用）：挂载时读取，其他页签改动本站数据时自动刷新（storage 事件）；
  //   状态块必须前置于 chainCache（其依赖数组引用 pl3Texts，声明在后会初始化前引用报错白屏）
  const [pl3Texts, setPl3Texts] = useState(loadPl3Texts);

  useEffect(() => {
    const onStorage = (e) => { if (!e.key || e.key === 'pl3_decompTexts' || e.key === 'pl3_bozhongTexts' || e.key === 'pl3_duanZuZQTexts' || e.key === 'pl3_duanZuBZTexts') setPl3Texts(loadPl3Texts()); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // 链计算按期缓存：同一数据与分解文本下每期只算一次，窗口或文本变化时随useMemo依赖整体清空
  const chainCache = useMemo(() => ({
    zonghe: new Map(), chushai: new Map(), cishai: new Map(), sanshai: new Map(), sishai: new Map(), qishai: new Map(), kill150gl: new Map(), kjgl: new Map(), bashai: new Map(), xhd: new Map(),
  }), [fullData, trialDigits, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts, pl3Texts]);
  const cached = (map, issue, fn) => {
    const hit = map.get(issue);
    if (hit) return hit;
    const val = fn();
    map.set(issue, val);
    return val;
  };
  // 跨窗口持久按期缓存（续）：其余列的 sig 与 store（mergeKill 部分已前移至 mergeKillIndex 之前）
  const mergeKillFuKeSig = useMemo(() => ({}), [decompTexts, bozhongTexts, kill150Index, chainCache]);
  const mergeKillFuKeStore = useRef(new Map());
  const fenJieSig = useMemo(() => ({}), [decompTexts, bozhongTexts]);
  const fenJieStore = useRef(new Map());
  const gaoBeiSig = useMemo(() => ({}), [duanZuZQTexts, decompTexts, bozhongTexts, fenJieSig]);
  const gaoBeiStore = useRef(new Map());
  const shaModSig = useMemo(() => ({}), [decompTexts, bozhongTexts, duanZuZQTexts, fenJieSig]);
  const shaModStore = useRef(new Map());

  // 遗漏列：以3D开奖以来全部历史数据逐期推进，每期统计开奖前遗漏已达2300期及以上的号码；
  // 号码开出即从下期统计中去除，遗漏期随最新开奖期自动加减
  const omission2300Index = useMemo(() => {
    const base = fullData && fullData.length ? fullData : data;
    if (!base.length) return { pool: [], byIssue: new Map() };
    const lastSeen = new Map();
    const byIssue = new Map();
    for (let i = 0; i < base.length; i++) {
      const rec = base[i];
      const pool = [];
      for (const key of NUMS_1000) {
        const seen = lastSeen.get(key);
        if (seen === undefined ? i >= YILOU_2300 : i - seen >= YILOU_2300) pool.push(key);
      }
      byIssue.set(rec.issue, pool);
      lastSeen.set(`${rec.d1}${rec.d2}${rec.d3}`, i);
    }
    // 预留行下期池：以全部历史期数为当前索引继续推进
    const nextPool = [];
    const len = base.length;
    for (const key of NUMS_1000) {
      const seen = lastSeen.get(key);
      if (seen === undefined ? len >= YILOU_2300 : len - seen >= YILOU_2300) nextPool.push(key);
    }
    return { pool: nextPool, byIssue };
  }, [fullData, data]);

  // 计算任意期号的综合列候选池：1000注 - 杀150注列 - 开奖号杀号列 - 容错10列 - 容错列
  const computeZongHeNumbers = (issue) => {
    if (!issue) return [];
    return cached(chainCache.zonghe, issue, () => {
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

  // 次筛过滤：基础池滤除杀6-5、杀8-7两列号码，作用于任意基础池（断1-2滤除按用户要求2027-01-01删除）
  const ciShaiFromBase = (base, issue) => {
    const kill = new Set([
      ...getFenJieChaNumbers(issue, 6, 5),
      ...getFenJieChaNumbers(issue, 8, 7),
    ]);
    return base.filter(n => !kill.has(n));
  };

  // 智取博众单边容错0并集、容错0交、同档容错1交与容错9交（与复刻页「智取博众同档容错交集0-9」模块同池：720注组六池，容错0=无容错、容错9=累计），按期号预计算
  const rcJiaoIndex = useMemo(() => {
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
        n7: res.levels && res.levels[6] ? res.levels[6].numbers : null,
        n4: res.levels && res.levels[3] ? res.levels[3].numbers : null,
        n3: res.levels && res.levels[2] ? res.levels[2].numbers : null,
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
      const z3 = zq && zq.n3 ? new Set(zq.n3) : null;
      const b3 = bz && bz.n3 ? new Set(bz.n3) : null;
      const z7 = zq && zq.n7 ? new Set(zq.n7) : null;
      const b7 = bz && bz.n7 ? new Set(bz.n7) : null;
      map.set(iss, { j0, j9, j1, j0j, z4, b4, z3, b3, z7, b7 });
    }
    return map;
  }, [decompTexts, bozhongTexts]);

  // 三筛过滤：基础池中组六形态号码只保留智取博众容错9交或单边容错0，组三与豹子号码原样保留，再滤除智取容错0与博众容错0的交集号码，作用于任意基础池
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

  // 初筛池共用口径：综合池（1000注滤除杀150注、开奖号杀号、容错10、容错四列）中的组三号码与全部豹子号（000至999），加上四个容错7三交集的合集：智取&博众&前1期智取、智取&博众&前1期博众、博众&前1期智取&前1期博众、智取&前1期智取&前1期博众，加上四组分解容错0（720注组六先用当期循环胆胆码过滤只留含1或2个胆码的、含3胆剔除，再滤除初筛池内组六号码后分解，智取、博众、前1期智取、前1期博众）合并后出现1次的号码（2026-12-24用户口径变更）
  const chushaiPoolOf = (issue) => {
    const base = computeZongHeNumbers(issue);
    const pool = new Set(base.filter(n => n[0] === n[1] || n[1] === n[2] || n[0] === n[2]));
    BAOZI_ALL.forEach(n => pool.add(n));
    const cur = rcJiaoIndex.get(issue);
    const pre = rcJiaoIndex.get(prevIssueOf(issue, fullData));
    const z7c = cur ? cur.z7 : null;
    const b7c = cur ? cur.b7 : null;
    const z7p = pre ? pre.z7 : null;
    const b7p = pre ? pre.b7 : null;
    const addTri = (a, b, c) => {
      if (!a || !b || !c) return;
      const bs = new Set(b);
      const cs = new Set(c);
      for (const n of a) if (bs.has(n) && cs.has(n)) pool.add(n);
    };
    addTri(z7c, b7c, z7p);
    addTri(z7c, b7c, b7p);
    addTri(b7c, z7p, b7p);
    addTri(z7c, z7p, b7p);
    // 四组分解容错0号码池（2026-12-24 用户口径再变更）：先720注组六用当期循环胆列胆码过滤，只留含1个或2个胆码的（含3个胆码剔除、不含胆码也不留），再滤除初筛池内已有组六号码，之后四组（智取、博众、前1期智取、前1期博众）做容错0分解，合并计数恰好出现1次的号码入池；胆码组不可用时不做胆码过滤
    const preIss = prevIssueOf(issue, fullData);
    const xhd = computeXunHuanDanGroup(issue);
    const danSet = xhd && xhd.digits ? new Set(xhd.digits) : null;
    const reduced = ZU6_ALL.filter(n => {
      if (pool.has(n)) return false;
      if (!danSet) return true;
      let dc = 0;
      for (const ch of n) if (danSet.has(Number(ch))) dc++;
      return dc === 1 || dc === 2;
    });
    const fourTexts = [(decompTexts || {})[issue], (bozhongTexts || {})[issue], (decompTexts || {})[preIss], (bozhongTexts || {})[preIss]];
    const cnt0 = new Map();
    fourTexts.forEach(t => {
      const g = parseDecompGroups(t || '');
      if (!g.length) return;
      const r = computeRongCuo(g, reduced);
      if (!r || !r.none) return;
      for (const n of r.none.numbers) cnt0.set(n, (cnt0.get(n) || 0) + 1);
    });
    for (const [n, c] of cnt0) if (c === 1) pool.add(n);
    return [...pool].sort();
  };

  // 计算任意期号的复刻页初筛列候选池（本彩种容错7三交集口径）
  const computeChuShaiFuKeNumbers = (issue) => {
    if (!issue) return [];
    return cached(chainCache.chushai, issue, () => chushaiPoolOf(issue));
  };

  // 计算任意期号的次筛列候选池：当期初筛池 - 杀6-5 - 杀8-7
  const computeCiShaiNumbers = (issue) => {
    if (!issue) return [];
    return cached(chainCache.cishai, issue, () => ciShaiFromBase(computeChuShaiFuKeNumbers(issue), issue));
  };

  // 计算任意期号的三筛列候选池：（当期次筛池组六形态号码 与 智取博众容错9交 的交集）加 次筛池中的单边容错0、组三、豹子号码原样并入，再滤除智取容错0与博众容错0的交集号码
  const computeSanShaiNumbers = (issue) => {
    if (!issue) return [];
    return cached(chainCache.sanshai, issue, () => sanShaiFromBase(computeCiShaiNumbers(issue), issue));
  };

  // 计算任意期号的四筛列候选池：当期三筛池滤除智取博众容错1交号码（该期无分解条件时无可滤除），再并入全部豹子号
  const computeSiShaiNumbers = (issue) => {
    if (!issue) return [];
    return cached(chainCache.sishai, issue, () => {
      const base = computeSanShaiNumbers(issue);
      const jiao = rcJiaoIndex.get(issue);
      const j1 = jiao ? jiao.j1 : null;
      const rest = j1 ? base.filter(n => !j1.has(n)) : base;
      return [...new Set([...rest, ...BAOZI_ALL])].sort();
    });
  };

  // 七筛列：四筛列号码滤除［（智取容错0 并 博众容错0）与（前一期智取容错0 并 前一期博众容错0）的交集］；
  // 容错0口径与分解容错0-9模块容错0档相同（候选池=当期四筛组六），前一期=上一期分解文本同池计算
  const computeQiShaiNumbers = (issue) => {
    if (!issue) return [];
    return cached(chainCache.qishai, issue, () => {
      const sishai = computeSiShaiNumbers(issue);
      if (sishai.length === 0) return [];
      const pool6 = sishai.filter(n => new Set(n.split('')).size === 3);
      const zeroOf = (texts, iss) => {
        const r = computeRongCuo(parseDecompGroups(texts[iss] || ''), pool6);
        return r.valid ? r.none.numbers : [];
      };
      const prev = prevIssueOf(issue, fullData);
      const a = new Set([...zeroOf(decompTexts, issue), ...zeroOf(bozhongTexts, issue)]);
      const b = new Set([...zeroOf(decompTexts, prev), ...zeroOf(bozhongTexts, prev)]);
      const kill = new Set([...a].filter(n => b.has(n)));
      if (kill.size === 0) return sishai;
      return sishai.filter(n => !kill.has(n));
    });
  };

  // 循环胆列：以该期之前12期（不含本期，2026-12-24 用户锁定开奖前口径，预留行与已开奖行同口径）开奖号为一个周期，扫5数字胆码组（周期内每期开奖号至少含组中1个数字、组内每个数字周期内都开过、
  // 多组满足时取累计命中频率最高的一组）；不足12期返回null
  const computeXunHuanDanGroup = (issue) => {
    if (!issue) return null;
    return cached(chainCache.xhd, issue, () => {
      let idx = issueIndexMap.get(issue);
      if (idx === undefined && issue === appNextIssue) idx = poolData.length;
      if (idx === undefined) return null;
      const start = idx - XHD_WINDOW;
      if (start < 0) return null;
      const win = poolData.slice(start, idx)
        .map(r => [Number(r.d1), Number(r.d2), Number(r.d3)]);
      let used = 0;
      for (const ds of win) for (const d of ds) used |= 1 << d;
      let best = null;
      for (const cb of XHD_COMBOS) {
        if ((cb.mask & ~used) !== 0) continue;
        let total = 0, minHit = 9, perfect = true;
        for (const ds of win) {
          const h = ((cb.mask >> ds[0]) & 1) + ((cb.mask >> ds[1]) & 1) + ((cb.mask >> ds[2]) & 1);
          if (h === 0) { perfect = false; break; }
          total += h;
          if (h < minHit) minHit = h;
        }
        if (!perfect) continue;
        if (!best || total > best.total || (total === best.total && minHit > best.minHit)) best = { digits: cb.digits, total, minHit };
      }
      return best;
    });
  };

  // 解析用户输入的断组分组（支持多组，每行一组）
  // 支持三种格式：
  // 格式1（逗号分隔）：'307,189,6245'（3位+3位+4位数字串）
  // 格式2（横线分隔）：'345-190-2786'（3位+3位+4位数字串）
  // 格式3（斜杠分隔）：'012/345/6789,013/245/6789,014/235/6789'（逗号分隔3个分组）
  // 返回：[{groups: [{a:Set, b:Set, c:Set}], raw:string}, ...]
  const parseDuanZuGroups = (text) => {
    if (!text || !text.trim()) return [];
    const lines = text.trim().split('\n').map(l => l.trim()).filter(Boolean);
    const result = [];
    for (const line of lines) {
      // 尝试格式1：逗号分隔的3个数字串（整行只有3个纯数字部分）
      const commaParts = line.split(/[,，]/).map(s => s.trim()).filter(Boolean);
      if (commaParts.length === 3 && commaParts.every(p => /^\d+$/.test(p))) {
        const groups = [{
          a: new Set(commaParts[0].split('').map(Number)),
          b: new Set(commaParts[1].split('').map(Number)),
          c: new Set(commaParts[2].split('').map(Number))
        }];
        result.push({ groups, raw: line });
        continue;
      }
      // 尝试格式2：横线分隔的3个数字串
      const dashParts = line.split(/[-]/).map(s => s.trim()).filter(Boolean);
      if (dashParts.length === 3 && dashParts.every(p => /^\d+$/.test(p))) {
        const groups = [{
          a: new Set(dashParts[0].split('').map(Number)),
          b: new Set(dashParts[1].split('').map(Number)),
          c: new Set(dashParts[2].split('').map(Number))
        }];
        result.push({ groups, raw: line });
        continue;
      }
      // 尝试格式3：斜杠+逗号混合格式（逗号分隔3个分组，每个分组用斜杠分隔3个集合）
      if (commaParts.length === 3) {
        const groups = [];
        let valid = true;
        for (const part of commaParts) {
          const subParts = part.split('/').map(s => s.trim()).filter(Boolean);
          if (subParts.length !== 3) { valid = false; break; }
          const digits = subParts.map(sp => {
            const ds = sp.split('').map(c => parseInt(c, 10)).filter(n => !isNaN(n) && n >= 0 && n <= 9);
            return new Set(ds);
          });
          if (digits[0].size === 0 || digits[1].size === 0 || digits[2].size === 0) {
            valid = false;
            break;
          }
          groups.push({ a: digits[0], b: digits[1], c: digits[2] });
        }
        if (valid && groups.length === 3) {
          result.push({ groups, raw: line });
        }
      }
    }
    return result;
  };

  // 计算任意期号的祝君中奖列候选池：交集号码 - 容错列 - 容错10列
  const computeZhuJunZhongJiangNumbers = (issue) => {
    if (!issue) return [];

    // 1. 计算交集号码（智取组六1~9，博众组六1~9，组三均2~12）
    const decompGroups = parseDecompGroups((decompTexts && decompTexts[issue]) || '');
    const decompResult = decompGroups.length > 0 ? computeRongCuo(decompGroups, null) : null;
    const decompZu6 = [];
    const decompZu3 = [];
    if (decompResult && decompResult.buckets) {
      for (let i = 1; i <= 9; i++) {
        if (decompResult.buckets[i]) decompZu6.push(...decompResult.buckets[i]);
      }
      for (let i = 2; i <= 12; i++) {
        if (decompResult.buckets[i]) decompZu3.push(...decompResult.buckets[i]);
      }
    }

    const bozhongGroups = parseDecompGroups((bozhongTexts && bozhongTexts[issue]) || '');
    const bozhongResult = bozhongGroups.length > 0 ? computeRongCuo(bozhongGroups, null) : null;
    const bozhongZu6 = [];
    const bozhongZu3 = [];
    if (bozhongResult && bozhongResult.buckets) {
      for (let i = 1; i <= 9; i++) {
        if (bozhongResult.buckets[i]) bozhongZu6.push(...bozhongResult.buckets[i]);
      }
      for (let i = 2; i <= 12; i++) {
        if (bozhongResult.buckets[i]) bozhongZu3.push(...bozhongResult.buckets[i]);
      }
    }

    // 交集号码 = 智取 ∩ 博众（按类型过滤）
    const decompZu6Set = new Set(decompZu6);
    const bozhongZu6Set = new Set(bozhongZu6);
    const decompZu3Set = new Set(decompZu3);
    const bozhongZu3Set = new Set(bozhongZu3);
    const decompAll = [...new Set([...decompZu6, ...decompZu3])];
    const bozhongAll = [...new Set([...bozhongZu6, ...bozhongZu3])];
    const bozhongAllSet = new Set(bozhongAll);
    const jiaojiNumbers = decompAll.filter(n => {
      if (!bozhongAllSet.has(n)) return false;
      const isZu3 = n[0] === n[1] || n[1] === n[2] || n[0] === n[2];
      if (isZu3) {
        return decompZu3Set.has(n) && bozhongZu3Set.has(n);
      } else {
        return decompZu6Set.has(n) && bozhongZu6Set.has(n);
      }
    });

    // 2. 计算容错列（1~12对称差集）
    const decompRc12 = [];
    const bozhongRc12 = [];
    if (decompResult && decompResult.buckets) {
      for (let i = 1; i <= 12; i++) {
        if (decompResult.buckets[i]) decompRc12.push(...decompResult.buckets[i]);
      }
    }
    if (bozhongResult && bozhongResult.buckets) {
      for (let i = 1; i <= 12; i++) {
        if (bozhongResult.buckets[i]) bozhongRc12.push(...bozhongResult.buckets[i]);
      }
    }
    const decompRc12Set = new Set(decompRc12);
    const bozhongRc12Set = new Set(bozhongRc12);
    const rcIntersection = decompRc12.filter(n => bozhongRc12Set.has(n));
    const rcIntersectionSet = new Set(rcIntersection);
    const rcUnion = [...new Set([...decompRc12, ...bozhongRc12])];
    const rongCuoNumbers = rcUnion.filter(n => !rcIntersectionSet.has(n));
    const rongCuoSet = new Set(rongCuoNumbers);

    // 3. 计算容错10列（buckets[10]）
    const decompRc10 = decompResult && decompResult.buckets && decompResult.buckets[10] ? decompResult.buckets[10] : [];
    const bozhongRc10 = bozhongResult && bozhongResult.buckets && bozhongResult.buckets[10] ? bozhongResult.buckets[10] : [];
    const rc10Set = new Set([...decompRc10, ...bozhongRc10]);

    // 无容错号码：智取桶0、博众桶0
    const decompWuRongCuo = decompResult && decompResult.buckets && decompResult.buckets[0] ? decompResult.buckets[0] : [];
    const bozhongWuRongCuo = bozhongResult && bozhongResult.buckets && bozhongResult.buckets[0] ? bozhongResult.buckets[0] : [];

    // 交集容错 = 交集号码 - 容错列 - 容错10列 + 双方无容错
    return [...new Set([
      ...jiaojiNumbers.filter(n => !rongCuoSet.has(n)).filter(n => !rc10Set.has(n)),
      ...decompWuRongCuo,
      ...bozhongWuRongCuo,
    ])].sort();
  };

  // 交集号码池：智取∩博众按类型过滤 + 双方无容错 + 豹子号
  const computeJiaoJiHaoMaNumbers = (issue) => {
    if (!issue) return [];
    const decompGroups = parseDecompGroups((decompTexts && decompTexts[issue]) || '');
    const decompResult = decompGroups.length > 0 ? computeRongCuo(decompGroups, null) : null;
    const decompZu6 = [];
    const decompZu3 = [];
    if (decompResult && decompResult.buckets) {
      for (let i = 1; i <= 9; i++) {
        if (decompResult.buckets[i]) decompZu6.push(...decompResult.buckets[i]);
      }
      for (let i = 2; i <= 12; i++) {
        if (decompResult.buckets[i]) decompZu3.push(...decompResult.buckets[i]);
      }
    }
    const bozhongGroups = parseDecompGroups((bozhongTexts && bozhongTexts[issue]) || '');
    const bozhongResult = bozhongGroups.length > 0 ? computeRongCuo(bozhongGroups, null) : null;
    const bozhongZu6 = [];
    const bozhongZu3 = [];
    if (bozhongResult && bozhongResult.buckets) {
      for (let i = 1; i <= 9; i++) {
        if (bozhongResult.buckets[i]) bozhongZu6.push(...bozhongResult.buckets[i]);
      }
      for (let i = 2; i <= 12; i++) {
        if (bozhongResult.buckets[i]) bozhongZu3.push(...bozhongResult.buckets[i]);
      }
    }
    const decompZu6Set = new Set(decompZu6);
    const bozhongZu6Set = new Set(bozhongZu6);
    const decompZu3Set = new Set(decompZu3);
    const bozhongZu3Set = new Set(bozhongZu3);
    const decompAll = [...new Set([...decompZu6, ...decompZu3])];
    const bozhongAll = [...new Set([...bozhongZu6, ...bozhongZu3])];
    const bozhongAllSet = new Set(bozhongAll);
    const jiaojiNumbers = decompAll.filter(n => {
      if (!bozhongAllSet.has(n)) return false;
      const isZu3 = n[0] === n[1] || n[1] === n[2] || n[0] === n[2];
      if (isZu3) {
        return decompZu3Set.has(n) && bozhongZu3Set.has(n);
      } else {
        return decompZu6Set.has(n) && bozhongZu6Set.has(n);
      }
    });
    const decompWuRongCuo = decompResult && decompResult.buckets && decompResult.buckets[0] ? decompResult.buckets[0] : [];
    const bozhongWuRongCuo = bozhongResult && bozhongResult.buckets && bozhongResult.buckets[0] ? bozhongResult.buckets[0] : [];
    const baoZi = ['000', '111', '222', '333', '444', '555', '666', '777', '888', '999'];
    return [...new Set([...jiaojiNumbers, ...decompWuRongCuo, ...bozhongWuRongCuo, ...baoZi])].sort();
  };

  // 计算直选高倍列基础池：增强93.1%∩交集号码∩交集容错∩综合，剔除容错10+容错（列展示时再滤除断组杀号1-2与分解杀四列当期号码）
  const computeZhiXuanGaoBeiNumbers = (issue, index) => {
    if (!issue) return [];

    // 1. 增强93.1%列
    const addSubNumbers = index !== undefined ? getAddSubNumbersPro(poolData, index) : [];
    const addSubSet = new Set(addSubNumbers);

    // 2. 交集号码列
    const decompGroups = parseDecompGroups((decompTexts && decompTexts[issue]) || '');
    const decompResult = decompGroups.length > 0 ? computeRongCuo(decompGroups, null) : null;
    const decompZu6 = [];
    const decompZu3 = [];
    if (decompResult && decompResult.buckets) {
      for (let i = 1; i <= 9; i++) {
        if (decompResult.buckets[i]) decompZu6.push(...decompResult.buckets[i]);
      }
      for (let i = 2; i <= 12; i++) {
        if (decompResult.buckets[i]) decompZu3.push(...decompResult.buckets[i]);
      }
    }
    const bozhongGroups = parseDecompGroups((bozhongTexts && bozhongTexts[issue]) || '');
    const bozhongResult = bozhongGroups.length > 0 ? computeRongCuo(bozhongGroups, null) : null;
    const bozhongZu6 = [];
    const bozhongZu3 = [];
    if (bozhongResult && bozhongResult.buckets) {
      for (let i = 1; i <= 9; i++) {
        if (bozhongResult.buckets[i]) bozhongZu6.push(...bozhongResult.buckets[i]);
      }
      for (let i = 2; i <= 12; i++) {
        if (bozhongResult.buckets[i]) bozhongZu3.push(...bozhongResult.buckets[i]);
      }
    }
    const decompZu6Set = new Set(decompZu6);
    const bozhongZu6Set = new Set(bozhongZu6);
    const decompZu3Set = new Set(decompZu3);
    const bozhongZu3Set = new Set(bozhongZu3);
    const decompAll = [...new Set([...decompZu6, ...decompZu3])];
    const bozhongAll = [...new Set([...bozhongZu6, ...bozhongZu3])];
    const bozhongAllSet = new Set(bozhongAll);
    const jiaojiNumbers = decompAll.filter(n => {
      if (!bozhongAllSet.has(n)) return false;
      const isZu3 = n[0] === n[1] || n[1] === n[2] || n[0] === n[2];
      if (isZu3) {
        return decompZu3Set.has(n) && bozhongZu3Set.has(n);
      } else {
        return decompZu6Set.has(n) && bozhongZu6Set.has(n);
      }
    });
    const decompWuRongCuo = decompResult && decompResult.buckets && decompResult.buckets[0] ? decompResult.buckets[0] : [];
    const bozhongWuRongCuo = bozhongResult && bozhongResult.buckets && bozhongResult.buckets[0] ? bozhongResult.buckets[0] : [];
    const baoZi = ['000', '111', '222', '333', '444', '555', '666', '777', '888', '999'];
    const jiaojiHaoMa = [...new Set([...jiaojiNumbers, ...decompWuRongCuo, ...bozhongWuRongCuo, ...baoZi])];
    const jiaojiHaoMaSet = new Set(jiaojiHaoMa);

    // 3. 交集容错列
    const jjrongcuoNumbers = computeZhuJunZhongJiangNumbers(issue);
    const jjrongcuoSet = new Set(jjrongcuoNumbers);

    // 4. 综合列
    const zongheNumbers = computeZongHeNumbers(issue);
    const zongheSet = new Set(zongheNumbers);

    // 取4列交集
    const fourWayIntersection = jiaojiHaoMa.filter(n =>
      addSubSet.has(n) && jjrongcuoSet.has(n) && zongheSet.has(n)
    );

    // 剔除容错10列
    const decompRc10 = decompResult && decompResult.buckets && decompResult.buckets[10] ? decompResult.buckets[10] : [];
    const bozhongRc10 = bozhongResult && bozhongResult.buckets && bozhongResult.buckets[10] ? bozhongResult.buckets[10] : [];
    const rc10Set = new Set([...decompRc10, ...bozhongRc10]);

    // 剔除容错列（对称差集）
    const decompRc12 = [];
    const bozhongRc12 = [];
    if (decompResult && decompResult.buckets) {
      for (let i = 0; i <= 12; i++) {
        if (decompResult.buckets[i]) decompRc12.push(...decompResult.buckets[i]);
      }
    }
    if (bozhongResult && bozhongResult.buckets) {
      for (let i = 0; i <= 12; i++) {
        if (bozhongResult.buckets[i]) bozhongRc12.push(...bozhongResult.buckets[i]);
      }
    }
    const decompRc12Set = new Set(decompRc12);
    const bozhongRc12Set = new Set(bozhongRc12);
    const rcIntersection = decompRc12.filter(n => bozhongRc12Set.has(n));
    const rcIntersectionSet = new Set(rcIntersection);
    const rcUnion = [...new Set([...decompRc12, ...bozhongRc12])];
    const rongCuoNumbers = rcUnion.filter(n => !rcIntersectionSet.has(n));
    const rongCuoSet = new Set(rongCuoNumbers);

    // 最终结果：4列交集 - 容错10 - 容错
    return fourWayIntersection
      .filter(n => !rc10Set.has(n))
      .filter(n => !rongCuoSet.has(n))
      .sort();
  };

  // 下期直选高倍列候选池（基础池：4列交集剔2列）
  const tailZhiXuanGaoBeiBase = useMemo(() => computeZhiXuanGaoBeiNumbers(appNextIssue, poolData.length), [appNextIssue, poolData, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts]);

  // 直选高倍组六号码（排除组三，用于分解容错模块）
  const tailZhiXuanGaoBeiZuLiu = useMemo(() => {
    return tailZhiXuanGaoBeiBase.filter(n => n[0] !== n[1] && n[1] !== n[2] && n[0] !== n[2]);
  }, [tailZhiXuanGaoBeiBase]);

  // 无容错号码（从直选高倍组六号码分解而来）
  const tailWuRongCuoNumbers = useMemo(() => {
    // 计算智取无容错（候选集为直选高倍组六号码）
    const decompGroups = parseDecompGroups((decompTexts && decompTexts[appNextIssue]) || '');
    const decompResult = decompGroups.length > 0 ? computeRongCuo(decompGroups, tailZhiXuanGaoBeiZuLiu) : null;
    const decompWuRongCuo = decompResult && decompResult.buckets && decompResult.buckets[0] ? decompResult.buckets[0] : [];

    // 计算博众无容错（候选集为直选高倍组六号码）
    const bozhongGroups = parseDecompGroups((bozhongTexts && bozhongTexts[appNextIssue]) || '');
    const bozhongResult = bozhongGroups.length > 0 ? computeRongCuo(bozhongGroups, tailZhiXuanGaoBeiZuLiu) : null;
    const bozhongWuRongCuo = bozhongResult && bozhongResult.buckets && bozhongResult.buckets[0] ? bozhongResult.buckets[0] : [];

    // 合并去重
    const allNumbers = [...new Set([...decompWuRongCuo, ...bozhongWuRongCuo])];
    return allNumbers.sort();
  }, [appNextIssue, decompTexts, bozhongTexts, tailZhiXuanGaoBeiZuLiu]);

  // 列口径 = 两框合并 − 10豹子：基础池并入无容错（保本框里有、列里也必须有），
  // 豹子只留在保本框（列里剔除），保证 直选高倍列 = 直选高倍框 + 保本框 − 10豹子
  const tailZhiXuanGaoBeiNumbers = useMemo(() => {
    return [...new Set([...tailZhiXuanGaoBeiBase, ...tailWuRongCuoNumbers])]
      .filter(n => !BAOZI_NUMS.includes(n))
      .sort();
  }, [tailZhiXuanGaoBeiBase, tailWuRongCuoNumbers]);

  // 容错1交集（智取容错1 ∩ 博众容错1），用于从直选高倍中剔除
  const tailRongCuo1JiaoJi = useMemo(() => {
    // 计算智取容错1（候选集为直选高倍组六号码）
    const decompGroups = parseDecompGroups((decompTexts && decompTexts[appNextIssue]) || '');
    const decompResult = decompGroups.length > 0 ? computeRongCuo(decompGroups, tailZhiXuanGaoBeiZuLiu) : null;
    const decompRongCuo1 = decompResult && decompResult.buckets && decompResult.buckets[1] ? decompResult.buckets[1] : [];

    // 计算博众容错1（候选集为直选高倍组六号码）
    const bozhongGroups = parseDecompGroups((bozhongTexts && bozhongTexts[appNextIssue]) || '');
    const bozhongResult = bozhongGroups.length > 0 ? computeRongCuo(bozhongGroups, tailZhiXuanGaoBeiZuLiu) : null;
    const bozhongRongCuo1 = bozhongResult && bozhongResult.buckets && bozhongResult.buckets[1] ? bozhongResult.buckets[1] : [];

    // 容错1交集
    const decompRongCuo1Set = new Set(decompRongCuo1);
    const jiaoJi = bozhongRongCuo1.filter(n => decompRongCuo1Set.has(n));
    return jiaoJi.sort();
  }, [appNextIssue, decompTexts, bozhongTexts, tailZhiXuanGaoBeiZuLiu]);


  // 首页我的号码交集模块：交集号码与综合列的下期预留行池
  const tailReservedPools = useMemo(() => ({
    jiaoji: computeJiaoJiHaoMaNumbers(appNextIssue),
    zonghe: computeZongHeNumbers(appNextIssue),
  }), [appNextIssue, poolData, decompTexts, bozhongTexts]);

  // 容错1~8号码去掉容错1交集，用于组三直选框
  const tailRongCuo1to8MinusJiaoJi = useMemo(() => {
    // 计算智取容错1~8
    const decompGroups = parseDecompGroups((decompTexts && decompTexts[appNextIssue]) || '');
    const decompResult = decompGroups.length > 0 ? computeRongCuo(decompGroups, null) : null;
    const decompRongCuo1to8 = [];
    if (decompResult && decompResult.buckets) {
      for (let i = 1; i <= 8; i++) {
        if (decompResult.buckets[i]) decompRongCuo1to8.push(...decompResult.buckets[i]);
      }
    }

    // 计算博众容错1~8
    const bozhongGroups = parseDecompGroups((bozhongTexts && bozhongTexts[appNextIssue]) || '');
    const bozhongResult = bozhongGroups.length > 0 ? computeRongCuo(bozhongGroups, null) : null;
    const bozhongRongCuo1to8 = [];
    if (bozhongResult && bozhongResult.buckets) {
      for (let i = 1; i <= 8; i++) {
        if (bozhongResult.buckets[i]) bozhongRongCuo1to8.push(...bozhongResult.buckets[i]);
      }
    }

    // 容错1~8并集
    const rongCuo1to8Union = [...new Set([...decompRongCuo1to8, ...bozhongRongCuo1to8])];

    // 从容错1~8并集中剔除容错1交集
    const rongCuo1JiaoJiSet = new Set(tailRongCuo1JiaoJi);
    const result = rongCuo1to8Union.filter(n => !rongCuo1JiaoJiSet.has(n));
    return result.sort();
  }, [appNextIssue, decompTexts, bozhongTexts, tailRongCuo1JiaoJi]);

  const renderAddSubProCell = (issue, index) => {
    if (!SHOW_ADDSUB_PRO_COL) return null;
    const rec = addSubIndexPro.get(issue);
    if (!rec) {
      return <td key="addSubPro" style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    }
    return (
      <td key="addSubPro" style={{ padding: '2px 4px', background: rec.hit ? '#e8f5e9' : '#ffebee' }}>
        {<ClickableCount count={rec.size} hit={rec.hit} numbers={getAddSubNumbersPro(poolData, index)} />}
      </td>
    );
  };

  // 合并杀号：容错1智取+博众合并去重，滤除智取2与博众2交集号码，✓=杀对，✗=误杀
  const renderMergeKillCell = (issue, fuKe) => {
    if (!SHOW_MERGE_KILL_COL) return null;
    const rec = (fuKe ? mergeKillFuKeIndex : mergeKillIndex).get(issue);
    if (!rec) {
      return <td key="mergekill" style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    }
    return (
      <td key="mergekill" style={{ padding: '2px 4px', background: rec.hit ? '#e8f5e9' : '#ffebee' }}>
        <ClickableCount count={rec.size} hit={rec.hit} numbers={rec.numbers} />
      </td>
    );
  };

  // 杀150注：主套150注/插期60注，✓=奖号不在杀集（杀对），✗=误杀
  const renderKill150Cell = (issue) => {
    if (!SHOW_KILL150_COL) return null;
    const rec = kill150Index.get(issue);
    if (!rec) {
      return <td key="kill150" style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    }
    return (
      <td key="kill150" style={{ padding: '2px 4px', background: rec.hit ? '#e8f5e9' : '#ffebee' }}>
        <ClickableCount count={rec.size} hit={rec.hit} numbers={killMaskToNumbers(rec.kill)} />
      </td>
    );
  };

  // 杀150注过滤列：杀150注列号码中滤除组三与豹子（只留组六形态），再滤除智取分解容错3与博众分解容错3的号码；
  // 容错3按错1至错3累计，候选池=杀150注列自身号码；✓=奖号不在过滤后杀集(杀对)，✗=误杀
  const computeKill150GlNumbers = (issue) => {
    if (!issue) return [];
    return cached(chainCache.kill150gl, issue, () => {
      const rec = kill150Index.get(issue);
      const base = rec ? killMaskToNumbers(rec.kill) : (issue === appNextIssue ? tailKill150Numbers : []);
      if (base.length === 0) return [];
      const rcZq = computeRongCuo(parseDecompGroups(decompTexts[issue] || ''), base);
      const rcBz = computeRongCuo(parseDecompGroups(bozhongTexts[issue] || ''), base);
      const kill3 = new Set();
      if (rcZq.valid) for (const n of rcZq.levels[2].numbers) kill3.add(n);
      if (rcBz.valid) for (const n of rcBz.levels[2].numbers) kill3.add(n);
      return base.filter(n => new Set(n.split('')).size === 3 && !kill3.has(n));
    });
  };

  const renderKill150GlCell = (issue) => {
    if (!SHOW_KILL150_GL_COL) return null;
    const rec = kill150Index.get(issue);
    if (!rec) {
      return <td key="kill150gl" style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    }
    const nums = computeKill150GlNumbers(issue);
    const item = displayData.find(d => d.issue === issue);
    const drawNum = item ? `${item.d1}${item.d2}${item.d3}` : null;
    const hit = drawNum ? !nums.includes(drawNum) : null;
    return (
      <td key="kill150gl" style={{ padding: '2px 4px', background: hit ? '#e8f5e9' : (hit === false ? '#ffebee' : '#f5f5f5') }}>
        {<ClickableCount count={nums.length} hit={hit} numbers={nums} />}
      </td>
    );
  };

  // 开奖号过滤列：开奖号杀号列号码中滤除组三与豹子（只留组六形态），再滤除智取分解容错3与博众分解容错3的号码；
  // 容错3按错1至错3累计，候选池=开奖号杀号列自身号码；✓=奖号不在过滤后杀集(杀对)，✗=误杀
  const computeKjGlNumbers = (issue) => {
    if (!issue) return [];
    return cached(chainCache.kjgl, issue, () => {
      const rec = kjShaHaoIndex.get(issue);
      const base = rec ? rec.numbers : (issue === appNextIssue ? tailKjShaHaoNumbers : []);
      if (base.length === 0) return [];
      const rcZq = computeRongCuo(parseDecompGroups(decompTexts[issue] || ''), base);
      const rcBz = computeRongCuo(parseDecompGroups(bozhongTexts[issue] || ''), base);
      const kill3 = new Set();
      if (rcZq.valid) for (const n of rcZq.levels[2].numbers) kill3.add(n);
      if (rcBz.valid) for (const n of rcBz.levels[2].numbers) kill3.add(n);
      return base.filter(n => new Set(n.split('')).size === 3 && !kill3.has(n));
    });
  };

  const renderKjGlCell = (issue) => {
    if (!SHOW_KJ_GL_COL) return null;
    const rec = kjShaHaoIndex.get(issue);
    if (!rec) {
      return <td key="kjgl" style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    }
    const nums = computeKjGlNumbers(issue);
    const item = displayData.find(d => d.issue === issue);
    const drawNum = item ? `${item.d1}${item.d2}${item.d3}` : null;
    const hit = drawNum ? !nums.includes(drawNum) : null;
    return (
      <td key="kjgl" style={{ padding: '2px 4px', background: hit ? '#e8f5e9' : (hit === false ? '#ffebee' : '#f5f5f5') }}>
        {<ClickableCount count={nums.length} hit={hit} numbers={nums} />}
      </td>
    );
  };

  // 开奖号杀号：上期奖号+和值各位+跨度数字池组选转直选，✓=奖号不在杀集（杀对），✗=误杀
  const renderKjShaHaoCell = (issue) => {
    if (!SHOW_KAIJIANG_SHAHAO_COL) return null;
    const rec = kjShaHaoIndex.get(issue);
    if (!rec || rec.size === 0) {
      return <td key="kjshahao" style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    }
    return (
      <td key="kjshahao" style={{ padding: '2px 4px', background: rec.hit ? '#e8f5e9' : '#ffebee' }}>
        <ClickableCount count={rec.size} hit={rec.hit} numbers={rec.numbers} />
      </td>
    );
  };

  // 容错00列：智取分解容错10 ∪ 博众分解容错10（包含组三）
  const renderRongCuo10Cell = (issue) => {
    // 计算智取分解容错10
    const decompGroups = parseDecompGroups((decompTexts && decompTexts[issue]) || '');
    const decompResult = decompGroups.length > 0 ? computeRongCuo(decompGroups, null) : null;
    const decompRc10 = decompResult && decompResult.buckets && decompResult.buckets[10] ? decompResult.buckets[10] : [];

    // 计算博众分解容错10
    const bozhongGroups = parseDecompGroups((bozhongTexts && bozhongTexts[issue]) || '');
    const bozhongResult = bozhongGroups.length > 0 ? computeRongCuo(bozhongGroups, null) : null;
    const bozhongRc10 = bozhongResult && bozhongResult.buckets && bozhongResult.buckets[10] ? bozhongResult.buckets[10] : [];

    // 合并去重
    const merged = [...new Set([...decompRc10, ...bozhongRc10])].sort();

    if (merged.length === 0) {
      return <td key="rc10" style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    }

    // 验证当期开奖号是否在容错10中
    const item = displayData.find(d => d.issue === issue);
    const drawNum = item ? `${item.d1}${item.d2}${item.d3}` : null;
    const hit = drawNum && merged.includes(drawNum);

    return (
      <td key="rc10" style={{ padding: '2px 4px', background: hit ? '#e8f5e9' : (hit === false ? '#ffebee' : '#f5f5f5') }}>
        {<ClickableCount count={merged.length} hit={hit} numbers={merged} />}
      </td>
    );
  };

  // 断组容错列：智取断组容错1  博众断组容错1

  // 前1期断组列：采用前一期智取断组和博众断组容错1验证当期开奖号

  // 前2期断组列：采用前2期智取断组和博众断组容错1验证当期开奖号

  // 前3期断组列：采用前3期智取断组和博众断组容错1验证当期开奖号

  // 前4期断组列：采用前4期智取断组和博众断组容错1验证当期开奖号

  // 前5期断组列：采用前5期智取断组和博众断组容错1验证当期开奖号

  // 前6期断组列：采用前6期智取断组和博众断组容错1验证当期开奖号

  // 前1期列：采用前一期智取分解容错10 ∪ 博众分解容错10验证当期开奖号

  // 前1期容错列：采用前一期智取分解容错0~12与博众分解容错0~12的对称差集验证当期开奖号

  // 前2期容错列：采用前2期智取分解容错0~12与博众分解容错0~12的对称差集验证当期开奖号

  // 前2期列：采用前2期智取分解容错10 ∪ 博众分解容错10验证当期开奖号

  // 交集容错列：交集号码 - 容错列 - 容错10列 + 双方无容错
  const renderJiJiaoRongCuoCell = (issue) => {
    if (!SHOW_JJRONGCUO_COL) return null;

    const filtered = computeZhuJunZhongJiangNumbers(issue);

    if (filtered.length === 0) {
      return <td key="jjrongcuo" style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    }

    // 验证当期开奖号是否在交集容错列中
    const item = displayData.find(d => d.issue === issue);
    const drawNum = item ? `${item.d1}${item.d2}${item.d3}` : null;
    const hit = drawNum && filtered.includes(drawNum);

    return (
      <td key="jjrongcuo" style={{ padding: '2px 4px', background: hit ? '#e8f5e9' : (hit === false ? '#ffebee' : '#f5f5f5') }}>
        {<ClickableCount count={filtered.length} hit={hit} numbers={filtered} />}
      </td>
    );
  };

  // 断组杀号1-2列的被杀号码：智取断组容错1与容错2的号码合并去重
  const getDuanZuSha12Numbers = (issue) => {
    const zqGroups = parseDuanZuGroups((duanZuZQTexts && duanZuZQTexts[issue]) || '');
    const zqResult = zqGroups.length > 0 ? computeDuanZuRongCuo(zqGroups, null) : null;
    const buckets = (zqResult && zqResult.buckets) || {};
    return [...new Set([...(buckets[1] || []), ...(buckets[2] || [])])].sort();
  };

  // 断组杀号1-2列：杀掉智取断组容错1到2的号码，✓=奖号不在杀集（杀对），✗=奖号被杀（误杀）
  const renderDuanZuSha12Cell = (issue) => {
    if (!SHOW_DUANZU_SHA12_COL) return null;
    const killNumbers = getDuanZuSha12Numbers(issue);
    if (killNumbers.length === 0) {
      return <td key="duanzusha12" style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    }
    const item = displayData.find(d => d.issue === issue);
    const drawNum = item ? `${item.d1}${item.d2}${item.d3}` : null;
    const hit = drawNum ? !killNumbers.includes(drawNum) : null;
    return (
      <td key="duanzusha12" style={{ padding: '2px 4px', background: hit ? '#e8f5e9' : (hit === false ? '#ffebee' : '#f5f5f5') }}>
        <ClickableCount count={killNumbers.length} hit={hit} numbers={killNumbers} />
      </td>
    );
  };

  // 分解差集杀号列：（智取容错high−智取容错low）∩（博众容错high−博众容错low），组六组三均参与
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

  // 四筛预留行的组六形态号码：复刻页分解容错0-9三模块的基础候选池（2027-01-01 五筛列删除后由五筛预留行换接四筛）
  // 必须在 getDuanZuSha12Numbers 与 getFenJieChaNumbers 定义之后计算，否则筛链在渲染期触发未初始化引用
  const tailSishaiZu6 = useMemo(
    () => computeSiShaiNumbers(appNextIssue).filter(n => new Set(n.split('')).size === 3),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [appNextIssue, poolData, fullData, trialDigits, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts]
  );

  // 通知父组件预留行池变化的 useEffect 移至八筛/循环胆备忘录之后（家谱模块需要八筛与胆码组）

  // 复刻页合并杀号列：候选池改用初筛列当期号码，在初筛池上重算双方容错桶取杀号；✓=杀对，✗=误杀
  const mergeKillFuKeIndex = useMemo(() => {
    const map = new Map();
    for (const item of displayData) {
      const kill = persistStore(mergeKillFuKeStore, mergeKillFuKeSig, item.issue, () => computeMergeKillFromCand(item.issue, decompTexts, bozhongTexts, computeChuShaiFuKeNumbers(item.issue)));
      if (kill.length === 0) continue;
      const draw = '' + item.d1 + item.d2 + item.d3;
      map.set(item.issue, { size: kill.length, numbers: kill, hit: !kill.includes(draw) });
    }
    return map;
  }, [displayData, decompTexts, bozhongTexts, kill150Index, chainCache]);

  // 分解差集杀号缓存：每期×每列只算一次，避免逐格重复重算
  const fenJieChaCache = useMemo(() => {
    const map = new Map();
    if (!SHOW_FENJIE_CHA_COLS) return map;
    for (const item of displayData) {
      for (const col of FENJIE_CHA_COLS) {
        map.set(item.issue + '|' + col.key, persistStore(fenJieStore, fenJieSig, item.issue + '|' + col.key, () => getFenJieChaNumbers(item.issue, col.high, col.low)));
      }
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayData, decompTexts, bozhongTexts]);

  // 直选高倍列滤除集缓存：断组杀号1-2 ∪ 分解杀6-5/7-6/8-7/9-8 的各期被杀号码（含下期预留行）；五列隐藏后仍生效
  const gaoBeiExcludeCache = useMemo(() => {
    const build = (issue) => persistStore(gaoBeiStore, gaoBeiSig, issue, () => {
      const union = new Set();
      for (const n of getDuanZuSha12Numbers(issue)) union.add(n);
      for (const col of FENJIE_CHA_COLS) {
        for (const n of getFenJieChaNumbers(issue, col.high, col.low)) union.add(n);
      }
      return union;
    });
    const map = new Map();
    for (const item of displayData) map.set(item.issue, build(item.issue));
    map.set(appNextIssue, build(appNextIssue));
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayData, appNextIssue, duanZuZQTexts, decompTexts, bozhongTexts]);

  // 杀号模块列：单期三列杀号（口径同复刻页模块）；无分解条件时 cha 键缺失显示 -，断组列无断组条件时为 0 注
  const computeShaModRec = (issue) => {
    const rec = { dz: getDuanZuSha12Numbers(issue) };
    const zqGroups = parseDecompGroups((decompTexts && decompTexts[issue]) || '');
    const bzGroups = parseDecompGroups((bozhongTexts && bozhongTexts[issue]) || '');
    if (zqGroups.length === 0 || bzGroups.length === 0) return rec;
    rec.cha65 = getFenJieChaNumbers(issue, 6, 5);
    rec.cha87 = getFenJieChaNumbers(issue, 8, 7);
    return rec;
  };

  // 杀号模块列缓存：每期算一次（含下期预留行），避免逐格重算
  const shaModCache = useMemo(() => {
    const map = new Map();
    for (const item of displayData) map.set(item.issue, persistStore(shaModStore, shaModSig, item.issue, () => computeShaModRec(item.issue)));
    map.set(appNextIssue, persistStore(shaModStore, shaModSig, appNextIssue, () => computeShaModRec(appNextIssue)));
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayData, appNextIssue, decompTexts, bozhongTexts, duanZuZQTexts]);

  // 直选高倍列预留行号码：基础池滤除断组杀号1-2与分解杀四列下期号码；同时作为右侧直选高倍/保本两框的基础池
  const tailZhiXuanGaoBeiColNumbers = useMemo(() => {
    const exclude = gaoBeiExcludeCache.get(appNextIssue);
    return exclude ? tailZhiXuanGaoBeiNumbers.filter(n => !exclude.has(n)) : tailZhiXuanGaoBeiNumbers;
  }, [tailZhiXuanGaoBeiNumbers, gaoBeiExcludeCache]);

  // 直选高倍模块号码：列号码剔容错1交集与无容错后只留组六；作为分解容错模块的显示候选池（剔除块与保本无容错仍按基础池组六计算）
  const tailZhiXuanGaoBeiModuleNumbers = useMemo(() => {
    const rc1Set = new Set(tailRongCuo1JiaoJi);
    const wuSet = new Set(tailWuRongCuoNumbers);
    return tailZhiXuanGaoBeiColNumbers.filter(n => !rc1Set.has(n) && !wuSet.has(n) && n[0] !== n[1] && n[1] !== n[2] && n[0] !== n[2]);
  }, [tailZhiXuanGaoBeiColNumbers, tailRongCuo1JiaoJi, tailWuRongCuoNumbers]);

  // 通知父组件直选高倍模块号码变化（分解容错模块以其为显示候选池）
  useEffect(() => {
    if (onZhiXuanGaoBeiZuLiuChange) {
      onZhiXuanGaoBeiZuLiuChange(tailZhiXuanGaoBeiModuleNumbers);
    }
  }, [tailZhiXuanGaoBeiModuleNumbers, onZhiXuanGaoBeiZuLiuChange]);



  // 分解差集杀号列：✓=奖号不在杀集（杀对），✗=奖号被杀（误杀）
  const renderFenJieChaCell = (issue, col) => {
    if (!SHOW_FENJIE_CHA_COLS) return null;
    const killNumbers = fenJieChaCache.get(issue + '|' + col.key) || [];
    if (killNumbers.length === 0) {
      return <td key={col.key} style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    }
    const item = displayData.find(d => d.issue === issue);
    const drawNum = item ? `${item.d1}${item.d2}${item.d3}` : null;
    const hit = drawNum ? !killNumbers.includes(drawNum) : null;
    return (
      <td key={col.key} style={{ padding: '2px 4px', background: hit ? '#e8f5e9' : (hit === false ? '#ffebee' : '#f5f5f5') }}>
        <ClickableCount count={killNumbers.length} hit={hit} numbers={killNumbers} />
      </td>
    );
  };

  // 杀号模块列：点注数复制该期杀号，✓=杀对，✗=误杀；无分解条件显示 -
  const renderShaModCell = (issue, col) => {
    if (!SHOW_SHA_MOD_COLS) return null;
    const rec = shaModCache.get(issue);
    const killNumbers = rec ? rec[col.rec] : undefined;
    if (!killNumbers) {
      return <td key={col.key} style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    }
    const item = displayData.find(d => d.issue === issue);
    const drawNum = item ? `${item.d1}${item.d2}${item.d3}` : null;
    const hit = drawNum ? !killNumbers.includes(drawNum) : null;
    return (
      <td key={col.key} style={{ padding: '2px 4px', background: hit ? '#e8f5e9' : (hit === false ? '#ffebee' : '#f5f5f5') }}>
        <ClickableCount count={killNumbers.length} hit={hit} numbers={killNumbers} />
      </td>
    );
  };

  // 综合列：1000注 - 杀150注列 - 开奖号杀号列 - 容错10列 - 容错列
  const renderZongHeCell = (issue) => {
    const filtered = computeZongHeNumbers(issue);

    if (filtered.length === 0) {
      return <td key="zh" style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    }

    // 验证当期开奖号是否在综合列中
    const item = displayData.find(d => d.issue === issue);
    const drawNum = item ? `${item.d1}${item.d2}${item.d3}` : null;
    const hit = drawNum && filtered.includes(drawNum);

    return (
      <td key="zh" style={{ padding: '2px 4px', background: hit ? '#e8f5e9' : (hit === false ? '#ffebee' : '#f5f5f5') }}>
        {<ClickableCount count={filtered.length} hit={hit} numbers={filtered} />}
      </td>
    );
  };

  // 次筛列：当期初筛池滤除杀6-5、杀8-7两列号码后的剩余池，验证开奖号是否在池内
  const renderCiShaiCell = (issue) => {
    const filtered = computeCiShaiNumbers(issue);

    if (filtered.length === 0) {
      return <td key="cishai" style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    }

    const item = displayData.find(d => d.issue === issue);
    const drawNum = item ? `${item.d1}${item.d2}${item.d3}` : null;
    const hit = drawNum && filtered.includes(drawNum);

    return (
      <td key="cishai" style={{ padding: '2px 4px', background: hit ? '#e8f5e9' : (hit === false ? '#ffebee' : '#f5f5f5') }}>
        {<ClickableCount count={filtered.length} hit={hit} numbers={filtered} />}
      </td>
    );
  };

  // 复刻页初筛列：综合池组三豹子加四个容错7三交集加循环胆滤1-2胆再滤初筛组六后四组容错0出现1次号码，验证开奖号是否在池内
  const renderChuShaiFuKeCell = (issue) => {
    const filtered = computeChuShaiFuKeNumbers(issue);

    if (filtered.length === 0) {
      return <td key="chushaiFuKe" style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    }

    const item = displayData.find(d => d.issue === issue);
    const drawNum = item ? `${item.d1}${item.d2}${item.d3}` : null;
    const hit = drawNum && filtered.includes(drawNum);

    return (
      <td key="chushaiFuKe" style={{ padding: '2px 4px', background: hit ? '#e8f5e9' : (hit === false ? '#ffebee' : '#f5f5f5') }}>
        {<ClickableCount count={filtered.length} hit={hit} numbers={filtered} />}
      </td>
    );
  };

  // 三筛列：次筛组六与智取博众容错9交的交集，加次筛单边容错0、组三、豹子原样并入，再滤除智取容错0与博众容错0的交集号码，验证开奖号是否在池内
  const renderSanShaiCell = (issue) => {
    const filtered = computeSanShaiNumbers(issue);

    if (filtered.length === 0) {
      return <td key="sanshai" style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    }

    const item = displayData.find(d => d.issue === issue);
    const drawNum = item ? `${item.d1}${item.d2}${item.d3}` : null;
    const hit = drawNum && filtered.includes(drawNum);

    return (
      <td key="sanshai" style={{ padding: '2px 4px', background: hit ? '#e8f5e9' : (hit === false ? '#ffebee' : '#f5f5f5') }}>
        {<ClickableCount count={filtered.length} hit={hit} numbers={filtered} />}
      </td>
    );
  };

  // 四筛列：三筛池滤除智取博众容错1交号码后的剩余池再并入全部豹子号，验证开奖号是否在池内
  const renderSiShaiCell = (issue) => {
    const filtered = computeSiShaiNumbers(issue);

    if (filtered.length === 0) {
      return <td key="sishai" style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    }

    const item = displayData.find(d => d.issue === issue);
    const drawNum = item ? `${item.d1}${item.d2}${item.d3}` : null;
    const hit = drawNum && filtered.includes(drawNum);

    return (
      <td key="sishai" style={{ padding: '2px 4px', background: hit ? '#e8f5e9' : (hit === false ? '#ffebee' : '#f5f5f5') }}>
        {<ClickableCount count={filtered.length} hit={hit} numbers={filtered} />}
      </td>
    );
  };

  // 遗漏列：当期开奖前遗漏已达2300期及以上的号码注数，验证开奖号是否在池内（在池=冷号开出）
  const renderYiLouCell = (issue) => {
    const filtered = omission2300Index.byIssue.get(issue);

    if (!filtered || filtered.length === 0) {
      return <td key="yilou2300" style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    }

    const item = displayData.find(d => d.issue === issue);
    const drawNum = item ? `${item.d1}${item.d2}${item.d3}` : null;
    const hit = drawNum ? filtered.includes(drawNum) : null;

    return (
      <td key="yilou2300" style={{ padding: '2px 4px', background: hit ? '#e8f5e9' : (hit === false ? '#ffebee' : '#f5f5f5') }}>
        {<ClickableCount count={filtered.length} hit={hit} numbers={filtered} />}
      </td>
    );
  };

  // 七筛列：四筛号码滤除（当期智取容错0并博众容错0 与 前一期智取容错0并博众容错0 的交集），验证开奖号是否在池内
  const renderQiShaiCell = (issue) => {
    const filtered = computeQiShaiNumbers(issue);

    if (filtered.length === 0) {
      return <td key="qishai" style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    }

    const item = displayData.find(d => d.issue === issue);
    const drawNum = item ? `${item.d1}${item.d2}${item.d3}` : null;
    const hit = drawNum ? filtered.includes(drawNum) : null;

    return (
      <td key="qishai" style={{ padding: '2px 4px', background: hit ? '#e8f5e9' : (hit === false ? '#ffebee' : '#f5f5f5') }}>
        {<ClickableCount count={filtered.length} hit={hit} numbers={filtered} />}
      </td>
    );
  };

  // 八筛列：七筛号码滤除（杀150注过滤列号码 加 开奖号过滤列号码）；两过滤列口径同正页（容错3候选池=各自列号码）
  const computeBaShaiNumbers = (issue) => {
    if (!issue) return [];
    return cached(chainCache.bashai, issue, () => {
      const qi = computeQiShaiNumbers(issue);
      if (qi.length === 0) return [];
      const kill = new Set([...computeKill150GlNumbers(issue), ...computeKjGlNumbers(issue)]);
      if (kill.size === 0) return qi;
      return qi.filter(n => !kill.has(n));
    });
  };

  // 预留行八筛号码与循环胆预留行胆码组：复刻页家族家谱分级模块的基础池与胆码过滤（2026-12-24 用户要求）
  const tailBashaiNumbers = useMemo(
    () => computeBaShaiNumbers(appNextIssue),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [appNextIssue, poolData, fullData, trialDigits, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts]
  );
  const tailXhdDigits = useMemo(() => {
    const g = computeXunHuanDanGroup(appNextIssue);
    return g ? g.digits : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appNextIssue, fullData]);

  // 通知父组件预留行池变化（含八筛与循环胆胆码组，供复刻页家族家谱分级模块）
  useEffect(() => {
    if (onReservedPoolsChange) {
      onReservedPoolsChange({ ...tailReservedPools, sishaiZu6: tailSishaiZu6, bashai: tailBashaiNumbers, xhdDigits: tailXhdDigits, kjShaHao: tailKjShaHaoNumbers });
    }
  }, [tailReservedPools, tailSishaiZu6, tailBashaiNumbers, tailXhdDigits, tailKjShaHaoNumbers, onReservedPoolsChange]);

  // 投注策略新增框（保本格，2026-12-24 用户口径变更）：复刻页家族家谱第二级不含胆码 + 第三级组三 +（第三级组六[含无容错]滤除第四级四分支四层合计四组号码所剩）；与家谱模块同口径同输入（预留行八筛池、开奖号杀号对应码、智取/博众当期与前1期分解）；含胆码口径2026-12-26改为对应码三条件任一
  const tailStrategyExtraNumbers = useMemo(() => {
    const base = tailBashaiNumbers || [];
    const yingSet = yingMaSetOfKjSha(tailKjShaHaoNumbers);
    const hanDan = base.filter(n => isHanDanByYingMa(n, yingSet));
    const buHan = base.filter(n => !isHanDanByYingMa(n, yingSet));
    const isZu3 = n => n[0] === n[1] || n[1] === n[2] || n[0] === n[2];
    const zu3 = hanDan.filter(isZu3);
    const preIss = prevIssueOf(appNextIssue, fullData);
    const keys = ['zq', 'bz', 'pzq', 'pbz'];
    const groups = {
      zq: parseDecompGroups((decompTexts || {})[appNextIssue] || ''),
      bz: parseDecompGroups((bozhongTexts || {})[appNextIssue] || ''),
      pzq: parseDecompGroups((decompTexts || {})[preIss] || ''),
      pbz: parseDecompGroups((bozhongTexts || {})[preIss] || ''),
    };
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
    const zu3Set = new Set(zu3);
    const zu6 = hanDan.filter(n => !zu3Set.has(n));
    const B = {};
    keys.forEach(k => { B[k] = bucketsOf(k, zu6); });
    const inter = idx => keys.reduce((acc, k) => intersect(acc, cum(B[k], idx)), zu6.slice());
    const tol4 = inter(4);
    const tol3 = inter(3);
    const fourGroups = [];
    keys.forEach(k => {
      fourGroups.push(diff(cum(B[k], 3), tol4), diff(cum(B[k], 2), tol3), cum(B[k], 2), cum(B[k], 1));
    });
    const rest = diff(zu6, fourGroups.flat());
    return [...new Set([...buHan, ...zu3, ...rest])].sort();
  }, [appNextIssue, tailBashaiNumbers, tailKjShaHaoNumbers, decompTexts, bozhongTexts]);

  // 通知父组件投注策略新增框号码变化
  useEffect(() => {
    if (onStrategyExtraNumbersChange) {
      onStrategyExtraNumbersChange(tailStrategyExtraNumbers);
    }
  }, [tailStrategyExtraNumbers, onStrategyExtraNumbersChange]);

  const renderBaShaiCell = (issue) => {
    const filtered = computeBaShaiNumbers(issue);

    if (filtered.length === 0) {
      return <td key="bashai" style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    }

    const item = displayData.find(d => d.issue === issue);
    const drawNum = item ? `${item.d1}${item.d2}${item.d3}` : null;
    const hit = drawNum ? filtered.includes(drawNum) : null;

    return (
      <td key="bashai" style={{ padding: '2px 4px', background: hit ? '#e8f5e9' : (hit === false ? '#ffebee' : '#f5f5f5') }}>
        {<ClickableCount count={filtered.length} hit={hit} numbers={filtered} />}
      </td>
    );
  };

  // 循环胆列：显示该期之前12期（不含本期，开奖前口径）周期扫出的5数字胆码组，✓=开奖号含组中数字（开奖前口径故过去行不保证必✓），点击复制胆码组；
  // 开奖号全部数字都在胆码组内（组三按去重后两数字算，如组14789遇开奖144）时★特殊标注
  const renderXunHuanDanCell = (issue) => {
    const g = computeXunHuanDanGroup(issue);
    if (!g) return <td key="xhd" style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    const item = displayData.find(d => d.issue === issue);
    const drawNum = item ? `${item.d1}${item.d2}${item.d3}` : null;
    const hit = drawNum ? g.digits.some(dg => drawNum.includes(String(dg))) : null;
    const full = drawNum ? [...new Set(drawNum.split(''))].every(dg => g.digits.includes(Number(dg))) : false;
    return (
      <td key="xhd" style={{ padding: '2px 4px', background: full ? '#ffecb3' : (hit ? '#e8f5e9' : (hit === false ? '#ffebee' : '#f5f5f5')) }}>
        {<ClickableCount label={g.digits.join(' ') + (full ? ' ★' : '')} numbers={g.digits} hit={hit} />}
      </td>
    );
  };

  // 直选高倍列：基础池滤除断组杀号1-2与分解杀6-5/7-6/8-7/9-8当期被杀号码后的所剩号码
  const renderZhiXuanGaoBeiCell = (issue, index) => {
    if (!SHOW_ZHIXUAN_GAOBEI_COL) return null;
    const base = computeZhiXuanGaoBeiNumbers(issue, index);

    if (base.length === 0) {
      return <td key="zhixuangg" style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    }

    const exclude = gaoBeiExcludeCache.get(issue);
    const filtered = exclude ? base.filter(n => !exclude.has(n)) : base;

    // 验证当期开奖号是否在直选高倍列中
    const item = displayData.find(d => d.issue === issue);
    const drawNum = item ? `${item.d1}${item.d2}${item.d3}` : null;
    const hit = drawNum && filtered.includes(drawNum);

    return (
      <td key="zhixuangg" style={{ padding: '2px 4px', background: hit ? '#e8f5e9' : (hit === false ? '#ffebee' : '#f5f5f5') }}>
        {<ClickableCount count={filtered.length} hit={hit} numbers={filtered} />}
      </td>
    );
  };

  const renderRongCuoCell = (issue) => {
    // 计算智取分解容错0~12（errorCount <= 12，含无容错）
    const decompGroups = parseDecompGroups((decompTexts && decompTexts[issue]) || '');
    const decompResult = decompGroups.length > 0 ? computeRongCuo(decompGroups, null) : null;
    const decompRc12 = [];
    if (decompResult && decompResult.buckets) {
      for (let i = 0; i <= 12; i++) {
        if (decompResult.buckets[i]) decompRc12.push(...decompResult.buckets[i]);
      }
    }

    // 计算博众分解容错0~12（errorCount <= 12，含无容错）
    const bozhongGroups = parseDecompGroups((bozhongTexts && bozhongTexts[issue]) || '');
    const bozhongResult = bozhongGroups.length > 0 ? computeRongCuo(bozhongGroups, null) : null;
    const bozhongRc12 = [];
    if (bozhongResult && bozhongResult.buckets) {
      for (let i = 0; i <= 12; i++) {
        if (bozhongResult.buckets[i]) bozhongRc12.push(...bozhongResult.buckets[i]);
      }
    }

    // 容错列 = (智取容错0~12 ∪ 博众容错0~12) - (智取容错0~12 ∩ 博众容错0~12) = 对称差集
    const decompSet = new Set(decompRc12);
    const bozhongSet = new Set(bozhongRc12);
    const intersection = decompRc12.filter(n => bozhongSet.has(n));
    const intersectionSet = new Set(intersection);
    const union = [...new Set([...decompRc12, ...bozhongRc12])];
    const filtered = union.filter(n => !intersectionSet.has(n)).sort();

    if (filtered.length === 0) {
      return <td key="rc" style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    }

    // 验证当期开奖号是否在容错中
    const item = displayData.find(d => d.issue === issue);
    const drawNum = item ? `${item.d1}${item.d2}${item.d3}` : null;
    const hit = drawNum && filtered.includes(drawNum);

    return (
      <td key="rc" style={{ padding: '2px 4px', background: hit ? '#e8f5e9' : (hit === false ? '#ffebee' : '#f5f5f5') }}>
        {<ClickableCount count={filtered.length} hit={hit} numbers={filtered} />}
      </td>
    );
  };

  // 往期各期「最小容错等级」徽章数据源：仅对已开奖行（d1/d2/d3 有值）且该期分解非空时计算；
  //   下期预留行尚无开奖号 → 不产出徽章，等开奖数据更新、该行转为正常已开奖行后才显示
  const verifyMaps = useMemo(() => {
    const dm = new Map();
    const bz = new Map();
    const dzq = new Map();
    const dzbz = new Map();
    const pdm = new Map();
    const pbz = new Map();
    const p3dm = new Map();
    const p3bz = new Map();
    const p3pdm = new Map();
    const p3pbz = new Map();
    const pdzq = new Map();
    const pdbz = new Map();
    const p3dzq = new Map();
    const p3dbz = new Map();
    const p3pdzq = new Map();
    const p3pdbz = new Map();
    for (const item of displayData) {
      if (item.d1 === undefined || item.d2 === undefined || item.d3 === undefined) continue;
      const gd = parseDecompGroups((decompTexts && decompTexts[item.issue]) || '');
      if (gd.length > 0) { const v = verifyDraw(item, gd); if (v) dm.set(item.issue, v); }
      const gb = parseDecompGroups((bozhongTexts && bozhongTexts[item.issue]) || '');
      if (gb.length > 0) { const v = verifyDraw(item, gb); if (v) bz.set(item.issue, v); }
      // 前1期智取/前1期博众：用上一期的分解数据验证当期开奖
      const prevIssue = prevIssueOf(item.issue, fullData);
      const gpd = parseDecompGroups((decompTexts && decompTexts[prevIssue]) || '');
      if (gpd.length > 0) { const v = verifyDraw(item, gpd); if (v) pdm.set(item.issue, v); }
      const gpb = parseDecompGroups((bozhongTexts && bozhongTexts[prevIssue]) || '');
      if (gpb.length > 0) { const v = verifyDraw(item, gpb); if (v) pbz.set(item.issue, v); }
      // 排智取分解/排博众分解/排前1期智取/排前1期博众：用排列三应用的分解数据验证福彩3D当期开奖
      const g3d = parseDecompGroups((pl3Texts.decomp && pl3Texts.decomp[item.issue]) || '');
      if (g3d.length > 0) { const v = verifyDraw(item, g3d); if (v) p3dm.set(item.issue, v); }
      const g3b = parseDecompGroups((pl3Texts.bozhong && pl3Texts.bozhong[item.issue]) || '');
      if (g3b.length > 0) { const v = verifyDraw(item, g3b); if (v) p3bz.set(item.issue, v); }
      const g3pd = parseDecompGroups((pl3Texts.decomp && pl3Texts.decomp[prevIssue]) || '');
      if (g3pd.length > 0) { const v = verifyDraw(item, g3pd); if (v) p3pdm.set(item.issue, v); }
      const g3pb = parseDecompGroups((pl3Texts.bozhong && pl3Texts.bozhong[prevIssue]) || '');
      if (g3pb.length > 0) { const v = verifyDraw(item, g3pb); if (v) p3pbz.set(item.issue, v); }
      const gdzq = parseDuanZuGroups((duanZuZQTexts && duanZuZQTexts[item.issue]) || '');
      if (gdzq.length > 0 && gdzq[0].groups.length > 0) { const v = verifyDuanZuDraw(item, gdzq); if (v) dzq.set(item.issue, v); }
      const gdzbz = parseDuanZuGroups((duanZuBZTexts && duanZuBZTexts[item.issue]) || '');
      if (gdzbz.length > 0 && gdzbz[0].groups.length > 0) { const v = verifyDuanZuDraw(item, gdzbz); if (v) dzbz.set(item.issue, v); }
      // 前1期智取断组/前1期博众断组：用上一期的断组数据验证当期开奖
      const gpdzq = parseDuanZuGroups((duanZuZQTexts && duanZuZQTexts[prevIssue]) || '');
      if (gpdzq.length > 0 && gpdzq[0].groups.length > 0) { const v = verifyDuanZuDraw(item, gpdzq); if (v) pdzq.set(item.issue, v); }
      const gpdbz = parseDuanZuGroups((duanZuBZTexts && duanZuBZTexts[prevIssue]) || '');
      if (gpdbz.length > 0 && gpdbz[0].groups.length > 0) { const v = verifyDuanZuDraw(item, gpdbz); if (v) pdbz.set(item.issue, v); }
      // 排智取断组/排博众断组/排前1期智取断组/排前1期博众断组：用排列三应用的断组数据验证福彩3D当期开奖
      const g3dzq = parseDuanZuGroups((pl3Texts.duanzuZQ && pl3Texts.duanzuZQ[item.issue]) || '');
      if (g3dzq.length > 0 && g3dzq[0].groups.length > 0) { const v = verifyDuanZuDraw(item, g3dzq); if (v) p3dzq.set(item.issue, v); }
      const g3dbz = parseDuanZuGroups((pl3Texts.duanzuBZ && pl3Texts.duanzuBZ[item.issue]) || '');
      if (g3dbz.length > 0 && g3dbz[0].groups.length > 0) { const v = verifyDuanZuDraw(item, g3dbz); if (v) p3dbz.set(item.issue, v); }
      const g3pdzq = parseDuanZuGroups((pl3Texts.duanzuZQ && pl3Texts.duanzuZQ[prevIssue]) || '');
      if (g3pdzq.length > 0 && g3pdzq[0].groups.length > 0) { const v = verifyDuanZuDraw(item, g3pdzq); if (v) p3pdzq.set(item.issue, v); }
      const g3pdbz = parseDuanZuGroups((pl3Texts.duanzuBZ && pl3Texts.duanzuBZ[prevIssue]) || '');
      if (g3pdbz.length > 0 && g3pdbz[0].groups.length > 0) { const v = verifyDuanZuDraw(item, g3pdbz); if (v) p3pdbz.set(item.issue, v); }
    }
    return { dm, bz, dzq, dzbz, pdm, pbz, p3dm, p3bz, p3pdm, p3pbz, pdzq, pdbz, p3dzq, p3dbz, p3pdzq, p3pdbz };
  }, [displayData, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts, pl3Texts]);

  // 多列容错交杀（分解页跨度右侧列）：8列分解数据（智取、博众、前1期智取、前1期博众、排智取、排博众、排前1期智取、排前1期博众），候选池=默认全部1000注；
  //   容错0(无容错)任取3列、容错1任取4列、容错2任取6列、容错3任取7列，把全部列组合的交集号码合并去重；
  //   多组合并去重等价于：号码至少出现在「组合列数」个列的同级容错集合里；✓=奖号不在合并集(杀对)，✗=奖号在合并集(误杀)
  const RC_JIAO_SHA_LABELS = ['容0交3', '容1交4', '容2交6', '容3交7'];
  const RC_JIAO_SHA_TITLES = [
    '8列分解数据的容错0(无容错)号码：任取3列的全部组合交集号码合并去重，候选池=全部1000注；✓=奖号不在合并集(杀对)，✗=奖号在合并集(误杀)；点注数复制号码',
    '8列分解数据的容错1号码：任取4列的全部组合交集号码合并去重，候选池=全部1000注；✓=奖号不在合并集(杀对)，✗=奖号在合并集(误杀)；点注数复制号码',
    '8列分解数据的容错2号码：任取6列的全部组合交集号码合并去重，候选池=全部1000注；✓=奖号不在合并集(杀对)，✗=奖号在合并集(误杀)；点注数复制号码',
    '8列分解数据的容错3号码：任取7列的全部组合交集号码合并去重，候选池=全部1000注；✓=奖号不在合并集(杀对)，✗=奖号在合并集(误杀)；点注数复制号码',
  ];
  // 容1交2（分解页跨度右侧独立列，复用 rcJiaoShaIndex 第5段）：8列不重复、不区分顺序每2列一组共28组，每组容错1交集，28组合并去重
  const RC_PAIR_MERGE_LABEL = '容1交2';
  const RC_PAIR_MERGE_TITLE = '8列分解数据的容错1号码：不重复、不区分顺序每2列一组共28组，每组取两列容错1交集，28组交集合并去重（等价号码至少出现在2列容错1集合），候选池=全部1000注；✓=奖号不在合并集(杀对)，✗=奖号在合并集(误杀)；点注数复制号码';
  // 容2交2（容1交2右侧独立列，复用 rcJiaoShaIndex 第6段）：8列不重复、不区分顺序每2列一组共28组，每组容错2交集，28组合并去重
  const RC_PAIR2_MERGE_LABEL = '容2交2';
  const RC_PAIR2_MERGE_TITLE = '8列分解数据的容错2号码：不重复、不区分顺序每2列一组共28组，每组取两列容错2交集，28组交集合并去重（等价号码至少出现在2列容错2集合），候选池=全部1000注；✓=奖号不在合并集(杀对)，✗=奖号在合并集(误杀)；点注数复制号码';
  const rcJiaoShaIndex = useMemo(() => {
    const m = new Map();
    const rcCache = new Map();
    const rcOf = (text) => {
      const t = text || '';
      if (!t) return null;
      if (rcCache.has(t)) return rcCache.get(t);
      const g = parseDecompGroups(t);
      const r = g.length > 0 ? computeRongCuo(g, null) : null;
      rcCache.set(t, r);
      return r;
    };
    const setOf = (r, lv) => (lv === 0
      ? (r && r.none ? r.none.numbers : null)
      : (r && r.levels && r.levels[lv - 1] ? r.levels[lv - 1].numbers : null));
    for (const item of displayData) {
      if (item.d1 === undefined || item.d2 === undefined || item.d3 === undefined) continue;
      const prevIssue = prevIssueOf(item.issue, fullData);
      const rs = [
        rcOf(decompTexts && decompTexts[item.issue]),
        rcOf(bozhongTexts && bozhongTexts[item.issue]),
        rcOf(decompTexts && decompTexts[prevIssue]),
        rcOf(bozhongTexts && bozhongTexts[prevIssue]),
        rcOf(pl3Texts.decomp && pl3Texts.decomp[item.issue]),
        rcOf(pl3Texts.bozhong && pl3Texts.bozhong[item.issue]),
        rcOf(pl3Texts.decomp && pl3Texts.decomp[prevIssue]),
        rcOf(pl3Texts.bozhong && pl3Texts.bozhong[prevIssue]),
      ];
      if (rs.some(r => !r)) continue;
      const draw = '' + item.d1 + item.d2 + item.d3;
      const segs = [];
      for (let lv = 0; lv <= 3; lv++) {
        const lists = rs.map(r => setOf(r, lv));
        if (lists.some(s => !s)) { segs.push(null); continue; }
        const cnt = new Map();
        for (const s of lists) for (const n of new Set(s)) cnt.set(n, (cnt.get(n) || 0) + 1);
        const need = [3, 4, 6, 7][lv];
        const merged = [];
        for (const [n, c] of cnt) if (c >= need) merged.push(n);
        merged.sort();
        segs.push({ size: merged.length, hit: !merged.includes(draw), numbers: merged });
      }
      // 第5段=容1交2：28组两两容错1交集合并去重，等价号码至少出现在2列容错1集合
      const lists1 = rs.map(r => setOf(r, 1));
      if (lists1.some(s => !s)) {
        segs.push(null);
      } else {
        const cnt1 = new Map();
        for (const s of lists1) for (const n of new Set(s)) cnt1.set(n, (cnt1.get(n) || 0) + 1);
        const merged1 = [];
        for (const [n, c] of cnt1) if (c >= 2) merged1.push(n);
        merged1.sort();
        segs.push({ size: merged1.length, hit: !merged1.includes(draw), numbers: merged1 });
      }
      // 第6段=容2交2：28组两两容错2交集合并去重，等价号码至少出现在2列容错2集合
      const lists2 = rs.map(r => setOf(r, 2));
      if (lists2.some(s => !s)) {
        segs.push(null);
      } else {
        const cnt2 = new Map();
        for (const s of lists2) for (const n of new Set(s)) cnt2.set(n, (cnt2.get(n) || 0) + 1);
        const merged2 = [];
        for (const [n, c] of cnt2) if (c >= 2) merged2.push(n);
        merged2.sort();
        segs.push({ size: merged2.length, hit: !merged2.includes(draw), numbers: merged2 });
      }
      m.set(item.issue, segs);
    }
    return m;
  }, [displayData, fullData, decompTexts, bozhongTexts, pl3Texts]);

  // 多列容错交杀单元格：四列（容0交3/容1交4/容2交6/容3交7）各占一列，第5段=容1交2、第6段=容2交2（跨度右侧两独立列），点注数复制该列号码；8列文本不齐显示 -
  const renderRcJiaoShaCell = (issue, i) => {
    const segs = rcJiaoShaIndex.get(issue);
    const s = segs ? segs[i] : null;
    if (!segs || !s) return <td key={'rcjs' + i} style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    return (
      <td key={'rcjs' + i} style={{ padding: '2px 4px', whiteSpace: 'nowrap', background: s.hit ? '#e8f5e9' : '#ffebee' }}>
        <ClickableCount count={s.size} hit={s.hit} numbers={s.numbers} />
      </td>
    );
  };

  // 参与列宽计算的期号：所有数据期号（确保切换期数视图时宽度稳定）
  const decompIssues = useMemo(() => {
    const arr = data.map(i => i.issue);
    const nx = appNextIssue || (data.length ? nextIssueOf(data[data.length - 1].issue) : null);
    if (nx && !arr.includes(nx)) arr.push(nx);
    return arr;
  }, [data, appNextIssue]);
  const decompBoxW = useMemo(() => calcDecompBoxWidth(decompTexts, decompIssues), [decompTexts, decompIssues]);
  const bozhongBoxW = useMemo(() => calcDecompBoxWidth(bozhongTexts, decompIssues), [bozhongTexts, decompIssues]);
  const duanZuZQBoxW = useMemo(() => calcDecompBoxWidth(duanZuZQTexts, decompIssues), [duanZuZQTexts, decompIssues]);
  const duanZuBZBoxW = useMemo(() => calcDecompBoxWidth(duanZuBZTexts, decompIssues), [duanZuBZTexts, decompIssues]);
  // 智取/博众分解取最大宽度保持一致，智取/博众断组取最大宽度保持一致
  const decompUnifiedBoxW = useMemo(() => Math.max(decompBoxW, bozhongBoxW), [decompBoxW, bozhongBoxW]);
  const duanZuUnifiedBoxW = useMemo(() => Math.max(duanZuZQBoxW, duanZuBZBoxW), [duanZuZQBoxW, duanZuBZBoxW]);
  // 排智取分解四列取排列三智取/博众分解的最大宽度保持一致
  const pl3DecompBoxW = useMemo(() => calcDecompBoxWidth(pl3Texts.decomp, decompIssues), [pl3Texts.decomp, decompIssues]);
  const pl3BozhongBoxW = useMemo(() => calcDecompBoxWidth(pl3Texts.bozhong, decompIssues), [pl3Texts.bozhong, decompIssues]);
  const pl3UnifiedBoxW = useMemo(() => Math.max(pl3DecompBoxW, pl3BozhongBoxW), [pl3DecompBoxW, pl3BozhongBoxW]);
  // 排智取断组四列取排列三智取/博众断组的最大宽度保持一致（与分解列宽独立）
  const pl3DuanzuZQBoxW = useMemo(() => calcDecompBoxWidth(pl3Texts.duanzuZQ, decompIssues), [pl3Texts.duanzuZQ, decompIssues]);
  const pl3DuanzuBZBoxW = useMemo(() => calcDecompBoxWidth(pl3Texts.duanzuBZ, decompIssues), [pl3Texts.duanzuBZ, decompIssues]);
  const pl3DuanzuUnifiedBoxW = useMemo(() => Math.max(pl3DuanzuZQBoxW, pl3DuanzuBZBoxW), [pl3DuanzuZQBoxW, pl3DuanzuBZBoxW]);

  // 渲染一个分解文本框单元格；hasData 决定白底/灰底
  const renderDecompCell = (kind, issue, title) => {
    const texts = kind === 'decomp' ? decompTexts : (kind === 'bozhong' ? bozhongTexts : (kind === 'duanzuZQ' ? duanZuZQTexts : duanZuBZTexts));
    const setText = kind === 'decomp' ? setDecompText : (kind === 'bozhong' ? setBozhongText : (kind === 'duanzuZQ' ? setDuanZuZQText : setDuanZuBZText));
    const value = (texts && texts[issue]) || '';
    const hasData = value.trim().length > 0;
    // 密码保护已解除：强制所有文本框可编辑
    const locked = false;
    const v = (kind === 'decomp' ? verifyMaps.dm : (kind === 'bozhong' ? verifyMaps.bz : (kind === 'duanzuZQ' ? verifyMaps.dzq : verifyMaps.dzbz))).get(issue);
    // 智取/博众分解统一宽度，智取/博众断组统一宽度
    const boxW = kind === 'decomp' || kind === 'bozhong' ? decompUnifiedBoxW : duanZuUnifiedBoxW;

    const tdWidth = boxW + 82; // boxW + badge(70) + gap(4) + padding(4) + border(4)
    return (      <td key={'dc_' + kind} style={{ padding: 2, background: hasData ? '#fff' : '#e0e0e0', width: tdWidth, minWidth: tdWidth, maxWidth: tdWidth }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, width: '100%' }}>
        <DecompTextarea
          value={value}
          locked={locked}
          hasData={hasData}
          boxW={boxW}
          title={title}
          kind={kind}
          issue={issue}
          setText={setText}
          onRequestUnlock={onRequestUnlock}
        />
        {v && (
          <span style={{
            fontSize: 15, padding: '2px 6px', borderRadius: 3, border: '1px solid #e0e0e0',
            background: '#fff', whiteSpace: 'nowrap', minWidth: 70, textAlign: 'left',
            color: v.type === '组三' ? '#c62828' : '#000',
            fontWeight: v.type === '组三' ? 700 : 600,
          }} title={`${issue} 期开奖最小容错等级（${v.type}）`}>
            {`容错${v.level}`}
          </span>
        )}
        </div>
      </td>
    );
  }

  // 前1期智取/前1期博众单元格（仅复刻页）：文本框=上一期分解数据（编辑写回上一期期号），徽章=当期开奖对上一期分解的最小容错等级
  const renderPrevDecompCell = (kind, issue) => {
    const srcKind = kind === 'prevDecomp' ? 'decomp' : 'bozhong';
    const srcTexts = srcKind === 'decomp' ? decompTexts : bozhongTexts;
    const srcSetText = srcKind === 'decomp' ? setDecompText : setBozhongText;
    const prevIssue = prevIssueOf(issue, fullData);
    const value = (srcTexts && srcTexts[prevIssue]) || '';
    const hasData = value.trim().length > 0;
    const v = (kind === 'prevDecomp' ? verifyMaps.pdm : verifyMaps.pbz).get(issue);
    const boxW = decompUnifiedBoxW;
    const title = (PREV_DECOMP_COLS.find(p => p.kind === kind) || {}).title || '';
    const tdWidth = boxW + 82;
    return (
      <td key={'dc_' + kind} style={{ padding: 2, background: hasData ? '#fff' : '#e0e0e0', width: tdWidth, minWidth: tdWidth, maxWidth: tdWidth }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, width: '100%' }}>
        <DecompTextarea
          value={value}
          locked={false}
          hasData={hasData}
          boxW={boxW}
          title={title}
          kind={srcKind}
          issue={prevIssue}
          setText={srcSetText}
          onRequestUnlock={onRequestUnlock}
        />
        {v && (
          <span style={{
            fontSize: 15, padding: '2px 6px', borderRadius: 3, border: '1px solid #e0e0e0',
            background: '#fff', whiteSpace: 'nowrap', minWidth: 70, textAlign: 'left',
            color: v.type === '组三' ? '#c62828' : '#000',
            fontWeight: v.type === '组三' ? 700 : 600,
          }} title={`${issue} 期开奖对上一期${srcKind === 'decomp' ? '智取' : '博众'}分解的最小容错等级（${v.type}）`}>
            {`容错${v.level}`}
          </span>
        )}
        </div>
      </td>
    );
  }

  // 排智取分解/排博众分解/排前1期智取/排前1期博众单元格（仅复刻页）：文本框=排列三应用对应期分解数据（只读，数据在排列三应用内维护），
  //   徽章=福彩3D当期开奖对该排列三分解数据的最小容错等级
  const renderPl3DecompCell = (kind, issue) => {
    const col = PL3_DECOMP_COLS.find(p => p.kind === kind);
    const srcTexts = col.src === 'decomp' ? pl3Texts.decomp : pl3Texts.bozhong;
    const textIssue = col.prev ? prevIssueOf(issue, fullData) : issue;
    const value = (srcTexts && srcTexts[textIssue]) || '';
    const hasData = value.trim().length > 0;
    const v = (kind === 'pl3Decomp' ? verifyMaps.p3dm : (kind === 'pl3Bozhong' ? verifyMaps.p3bz : (kind === 'pl3PrevDecomp' ? verifyMaps.p3pdm : verifyMaps.p3pbz))).get(issue);
    const boxW = pl3UnifiedBoxW;
    const tdWidth = boxW + 82;
    return (
      <td key={'dc_' + kind} style={{ padding: 2, background: hasData ? '#fff' : '#e0e0e0', width: tdWidth, minWidth: tdWidth, maxWidth: tdWidth }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, width: '100%' }}>
        <textarea
          readOnly
          value={value}
          title={col.title}
          style={{
            width: boxW, minWidth: boxW, flex: '0 0 auto', height: 40, resize: 'none', overflow: 'hidden', display: 'block',
            fontSize: 11, lineHeight: '19px', fontFamily: 'Consolas,Menlo,monospace',
            padding: '0 3px', boxSizing: 'border-box', borderRadius: 3,
            border: `1px solid ${hasData ? '#90caf9' : '#bdbdbd'}`,
            background: hasData ? '#fff' : '#eee',
            color: '#222', cursor: 'default', whiteSpace: 'pre',
          }}
        />
        {v && (
          <span style={{
            fontSize: 15, padding: '2px 6px', borderRadius: 3, border: '1px solid #e0e0e0',
            background: '#fff', whiteSpace: 'nowrap', minWidth: 70, textAlign: 'left',
            color: v.type === '组三' ? '#c62828' : '#000',
            fontWeight: v.type === '组三' ? 700 : 600,
          }} title={`${issue} 期福彩3D开奖对排列三${col.prev ? '上一期' : '当期'}${col.src === 'decomp' ? '智取' : '博众'}分解的最小容错等级（${v.type}）`}>
            {`容错${v.level}`}
          </span>
        )}
        </div>
      </td>
    );
  }

  // 前1期智取断组/前1期博众断组单元格（断组页）：文本框=上一期断组数据（编辑写回上一期期号），徽章=当期开奖对上一期断组的最小容错等级
  const renderPrevDuanzuCell = (kind, issue) => {
    const srcKind = kind === 'prevDuanzuZQ' ? 'duanzuZQ' : 'duanzuBZ';
    const srcTexts = srcKind === 'duanzuZQ' ? duanZuZQTexts : duanZuBZTexts;
    const srcSetText = srcKind === 'duanzuZQ' ? setDuanZuZQText : setDuanZuBZText;
    const prevIssue = prevIssueOf(issue, fullData);
    const value = (srcTexts && srcTexts[prevIssue]) || '';
    const hasData = value.trim().length > 0;
    const v = (kind === 'prevDuanzuZQ' ? verifyMaps.pdzq : verifyMaps.pdbz).get(issue);
    const boxW = duanZuUnifiedBoxW;
    const title = (PREV_DUANZU_COLS.find(p => p.kind === kind) || {}).title || '';
    const tdWidth = boxW + 82;
    return (
      <td key={'dc_' + kind} style={{ padding: 2, background: hasData ? '#fff' : '#e0e0e0', width: tdWidth, minWidth: tdWidth, maxWidth: tdWidth }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, width: '100%' }}>
        <DecompTextarea
          value={value}
          locked={false}
          hasData={hasData}
          boxW={boxW}
          title={title}
          kind={srcKind}
          issue={prevIssue}
          setText={srcSetText}
          onRequestUnlock={onRequestUnlock}
        />
        {v && (
          <span style={{
            fontSize: 15, padding: '2px 6px', borderRadius: 3, border: '1px solid #e0e0e0',
            background: '#fff', whiteSpace: 'nowrap', minWidth: 70, textAlign: 'left',
            color: v.type === '组三' ? '#c62828' : '#000',
            fontWeight: v.type === '组三' ? 700 : 600,
          }} title={`${issue} 期开奖对上一期${srcKind === 'duanzuZQ' ? '智取' : '博众'}断组的最小容错等级（${v.type}）`}>
            {`容错${v.level}`}
          </span>
        )}
        </div>
      </td>
    );
  };

  // 排智取断组/排博众断组/排前1期智取断组/排前1期博众断组单元格（断组页）：文本框=排列三应用对应期断组数据（只读，数据在排列三应用内维护），
  //   徽章=福彩3D当期开奖对该排列三断组数据的最小容错等级
  const renderPl3DuanzuCell = (kind, issue) => {
    const col = PL3_DUANZU_COLS.find(p => p.kind === kind);
    const srcTexts = col.src === 'duanzuZQ' ? pl3Texts.duanzuZQ : pl3Texts.duanzuBZ;
    const textIssue = col.prev ? prevIssueOf(issue, fullData) : issue;
    const value = (srcTexts && srcTexts[textIssue]) || '';
    const hasData = value.trim().length > 0;
    const v = (kind === 'pl3DuanzuZQ' ? verifyMaps.p3dzq : (kind === 'pl3DuanzuBZ' ? verifyMaps.p3dbz : (kind === 'pl3PrevDuanzuZQ' ? verifyMaps.p3pdzq : verifyMaps.p3pdbz))).get(issue);
    const boxW = pl3DuanzuUnifiedBoxW;
    const tdWidth = boxW + 82;
    return (
      <td key={'dc_' + kind} style={{ padding: 2, background: hasData ? '#fff' : '#e0e0e0', width: tdWidth, minWidth: tdWidth, maxWidth: tdWidth }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, width: '100%' }}>
        <textarea
          readOnly
          value={value}
          title={col.title}
          style={{
            width: boxW, minWidth: boxW, flex: '0 0 auto', height: 40, resize: 'none', overflow: 'hidden', display: 'block',
            fontSize: 11, lineHeight: '19px', fontFamily: 'Consolas,Menlo,monospace',
            padding: '0 3px', boxSizing: 'border-box', borderRadius: 3,
            border: `1px solid ${hasData ? '#90caf9' : '#bdbdbd'}`,
            background: hasData ? '#fff' : '#eee',
            color: '#222', cursor: 'default', whiteSpace: 'pre',
          }}
        />
        {v && (
          <span style={{
            fontSize: 15, padding: '2px 6px', borderRadius: 3, border: '1px solid #e0e0e0',
            background: '#fff', whiteSpace: 'nowrap', minWidth: 70, textAlign: 'left',
            color: v.type === '组三' ? '#c62828' : '#000',
            fontWeight: v.type === '组三' ? 700 : 600,
          }} title={`${issue} 期福彩3D开奖对排列三${col.prev ? '上一期' : '当期'}${col.src === 'duanzuZQ' ? '智取' : '博众'}断组的最小容错等级（${v.type}）`}>
            {`容错${v.level}`}
          </span>
        )}
        </div>
      </td>
    );
  };

  // 首页中间数据带视图：只出近100期 期号/开奖号/综合注数，无表头
  const zongheScrollRef = useRef(null);
  useEffect(() => {
    if (!zonghe100Only) return;
    const el = zongheScrollRef.current;
    if (!el) return;
    const toBottom = () => { el.scrollTop = el.scrollHeight; };
    toBottom();
    const raf = requestAnimationFrame(toBottom);
    window.addEventListener('load', toBottom);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('load', toBottom); };
  }, [zonghe100Only, fullData]);
  if (zonghe100Only) {
    return (
      <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: '#fff' }}>
        <div style={{ flex: 'none', padding: '4px 0', textAlign: 'center', fontSize: 12, fontWeight: 800, color: '#c0392b', borderBottom: '1px solid #eee' }}>福彩3D</div>
        <div ref={zongheScrollRef} style={{ flex: 1, overflowY: 'auto', background: '#fff', paddingTop: 8 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 8, tableLayout: 'fixed' }}>
          <colgroup><col style={{ width: '40%' }} /><col style={{ width: '25%' }} /><col style={{ width: '35%' }} /></colgroup>
          <tbody>
            {fullData.slice(-100).map(item => {
              const nums = computeZongHeNumbers(item.issue);
              const drawNum = `${item.d1}${item.d2}${item.d3}`;
              const drawUniq = new Set(drawNum.split('')).size;
              const hit = nums.length > 0 ? nums.includes(drawNum) : null;
              return (
                <tr key={item.issue} style={{ borderBottom: '1px solid #eee' }}>
                  <td style={{ padding: '2px 4px', color: '#555', whiteSpace: 'nowrap' }}>{item.issue}</td>
                  <td style={{ padding: '2px 4px', fontWeight: 700, whiteSpace: 'nowrap', color: drawUniq === 1 ? '#0aa7d21' : (drawUniq === 2 ? '#c62828' : undefined) }}>{drawNum}</td>
                  <td style={{ padding: '2px 4px', whiteSpace: 'nowrap', background: hit ? '#e8f5e9' : (hit === false ? '#ffebee' : '#f5f5f5') }}>
                    {nums.length === 0 ? <span style={{ color: '#999' }}>-</span> : <ClickableCount count={nums.length} hit={hit} numbers={nums} fontSize={8} />}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      </div>
    );
  }

  // 分解页/断组页精简视图：仅开奖期号、开奖号（百十个）、和值、跨度 + 分解8列或断组2列；
  //   筛选期号按钮组、表格样式、文本框与徽章装饰与复刻页主表完全一致；导航栏与导航标签由 App 外层原样组装
  if (simpleView === 'decomp' || simpleView === 'duanzu') {
    const simpleCols = simpleView === 'decomp'
      ? DECOMP_COLS.filter(c => c.kind === 'decomp' || c.kind === 'bozhong')
      : DECOMP_COLS.filter(c => c.kind === 'duanzuZQ' || c.kind === 'duanzuBZ');
    const thColor = (k) => (k === 'decomp' || k === 'duanzuZQ' ? '#f9a825' : '#43a047');
    return (
      <div>
        <div className="card">
          <div className="card-title" style={{ display: 'flex', justifyContent: 'flex-start', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'nowrap', gap: '0.33em', fontSize: 'clamp(9px, 1.2vw, 18px)' }}>
              <span style={{ fontSize: '1em', fontWeight: 800, whiteSpace: 'nowrap' }}>筛选期号：</span>
              {SHOW_COUNT_OPTIONS.map(opt => {
                const isAll = opt === 'all';
                const val = isAll ? data.length : opt;
                const active = showCount === val;
                return (
                  <button key={isAll ? 'all' : opt} type="button" onClick={() => setShowCount(val)}
                    style={{ padding: '0.33em 0.9em', fontSize: '1em', fontWeight: 700, cursor: 'pointer', borderRadius: 4, whiteSpace: 'nowrap', border: '1px solid ' + (active ? '#2196f3' : '#ccc'), background: active ? '#2196f3' : '#fff', color: active ? '#fff' : '#333' }}>
                    {isAll ? '全部' : (active ? '近' + opt + '期' : opt)}
                  </button>
                );
              })}
            </div>
          </div>
          <style>{`input[type=number]::-webkit-outer-spin-button, input[type=number]::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; } input[type=number] { -moz-appearance: textfield; } textarea::-webkit-scrollbar { width: 0; height: 0; } textarea { scrollbar-width: none; -ms-overflow-style: none; } .data-table tbody tr:hover td { background: #e3f2fd !important; }`}</style>
          <div style={{ display: 'flex', gap: 16, alignItems: 'stretch' }}>
            <div className="table-container" style={{ maxHeight: '700px', display: 'inline-block', overflowX: 'auto' }}>
              <table className="data-table" style={{ fontSize: 17 }}>
              <thead style={{ fontSize: 13 }}>
                <tr>
                  <th>期数</th>
                  <th style={{ borderBottom: '3px solid #a8d8ea' }}>百</th>
                  <th style={{ borderBottom: '3px solid #a8d8ea' }}>十</th>
                  <th style={{ borderBottom: '3px solid #a8d8ea' }}>个</th>
                  <th>和值</th>
                  <th>跨度</th>
                  {simpleView === 'decomp' && <th title={RC_PAIR_MERGE_TITLE}>{RC_PAIR_MERGE_LABEL}</th>}
                  {simpleView === 'decomp' && <th title={RC_PAIR2_MERGE_TITLE}>{RC_PAIR2_MERGE_LABEL}</th>}
                  {simpleView === 'decomp' && RC_JIAO_SHA_LABELS.map((lb, i) => (
                    <th key={'rcjsTh' + i} title={RC_JIAO_SHA_TITLES[i]}>{lb}</th>
                  ))}
                  {simpleCols.map(c => (
                    <React.Fragment key={'dcTh_' + c.kind}>
                      <th title={c.title} style={{ borderBottom: `3px solid ${thColor(c.kind)}` }}>{c.th}</th>
                      {simpleView === 'decomp' && c.kind === 'bozhong' && PREV_DECOMP_COLS.map(p => (
                        <th key={'dcTh_' + p.kind} title={p.title} style={{ borderBottom: `3px solid ${thColor(p.srcKind)}` }}>{p.th}</th>
                      ))}
                      {simpleView === 'decomp' && c.kind === 'bozhong' && PL3_DECOMP_COLS.map(p => (
                        <th key={'dcTh_' + p.kind} title={p.title} style={{ borderBottom: `3px solid ${thColor(p.src)}` }}>{p.th}</th>
                      ))}
                      {simpleView === 'duanzu' && c.kind === 'duanzuBZ' && PREV_DUANZU_COLS.map(p => (
                        <th key={'dcTh_' + p.kind} title={p.title} style={{ borderBottom: `3px solid ${thColor(p.srcKind)}` }}>{p.th}</th>
                      ))}
                      {simpleView === 'duanzu' && c.kind === 'duanzuBZ' && PL3_DUANZU_COLS.map(p => (
                        <th key={'dcTh_' + p.kind} title={p.title} style={{ borderBottom: `3px solid ${thColor(p.src)}` }}>{p.th}</th>
                      ))}
                    </React.Fragment>
                  ))}
                </tr>
              </thead>
              <tbody>
                {displayData.map((item, idx) => {
                  const isZuSan = item.d1 === item.d2 || item.d2 === item.d3 || item.d1 === item.d3;
                  const digitStyle = isZuSan ? { color: 'red', fontWeight: 700, fontSize: 20 } : { color: '#000', fontSize: 20 };
                  const prevItem = idx > 0 ? displayData[idx - 1] : null;
                  const nextItem = idx < displayData.length - 1 ? displayData[idx + 1] : null;
                  const sumColor = ((prevItem && item.sum === prevItem.sum) || (nextItem && item.sum === nextItem.sum)) ? '#3498db' : '#000';
                  const spanColor = ((prevItem && item.span === prevItem.span) || (nextItem && item.span === nextItem.span)) ? '#3498db' : '#000';
                  return (
                  <tr key={item.issue}>
                    <td className="issue" style={{ color: '#000', fontWeight: 400 }}>{'20' + item.issue}</td>
                    <td className="number" style={{ ...digitStyle, background: '#e8f4fd' }}>{item.d1}</td>
                    <td className="number" style={{ ...digitStyle, background: '#e8f4fd' }}>{item.d2}</td>
                    <td className="number" style={{ ...digitStyle, background: '#e8f4fd' }}>{item.d3}</td>
                    <td style={{ fontWeight: 700, color: sumColor }}>{item.sum}</td>
                    <td style={{ fontWeight: 700, color: spanColor }}>{item.span}</td>
                    {simpleView === 'decomp' && renderRcJiaoShaCell(item.issue, 4)}
                    {simpleView === 'decomp' && renderRcJiaoShaCell(item.issue, 5)}
                    {simpleView === 'decomp' && RC_JIAO_SHA_LABELS.map((lb, i) => renderRcJiaoShaCell(item.issue, i))}
                    {simpleCols.flatMap(c => [
                      renderDecompCell(c.kind, item.issue, c.title),
                      ...(simpleView === 'decomp' && c.kind === 'bozhong' ? PREV_DECOMP_COLS.map(p => renderPrevDecompCell(p.kind, item.issue)) : []),
                      ...(simpleView === 'decomp' && c.kind === 'bozhong' ? PL3_DECOMP_COLS.map(p => renderPl3DecompCell(p.kind, item.issue)) : []),
                      ...(simpleView === 'duanzu' && c.kind === 'duanzuBZ' ? PREV_DUANZU_COLS.map(p => renderPrevDuanzuCell(p.kind, item.issue)) : []),
                      ...(simpleView === 'duanzu' && c.kind === 'duanzuBZ' ? PL3_DUANZU_COLS.map(p => renderPl3DuanzuCell(p.kind, item.issue)) : []),
                    ])}
                  </tr>
                  );
                })}
                {/* 下期预留行：与复刻页主表同口径，分解/断组文本框可录入下期预测数据，前1期与排字头列显示末期数据 */}
                {(() => {
                  const lastItem = data[data.length - 1];
                  const localNext = nextIssueOf(lastItem.issue);
                  const reservedIssue = appNextIssue || localNext;
                  const isSynced = data.some(d => d.issue === reservedIssue && !isTrialRow(d));
                  return (
                  <tr style={{ background: '#f0f8ff' }}>
                    <td className="issue" style={{ color: isSynced ? '#000' : '#e74c3c', fontWeight: 700 }}>{'20' + reservedIssue}</td>
                    <td style={{ background: '#e8f4fd' }}>-</td>
                    <td style={{ fontWeight: 700, color: '#000' }}>-</td>
                    <td style={{ fontWeight: 700, color: '#000' }}>-</td>
                    <td style={{ fontWeight: 700, color: '#000' }}>-</td>
                    <td style={{ fontWeight: 700, color: '#000' }}>-</td>
                    {simpleView === 'decomp' && renderRcJiaoShaCell(reservedIssue, 4)}
                    {simpleView === 'decomp' && renderRcJiaoShaCell(reservedIssue, 5)}
                    {simpleView === 'decomp' && RC_JIAO_SHA_LABELS.map((lb, i) => renderRcJiaoShaCell(reservedIssue, i))}
                    {simpleCols.flatMap(c => [
                      renderDecompCell(c.kind, reservedIssue, c.title),
                      ...(simpleView === 'decomp' && c.kind === 'bozhong' ? PREV_DECOMP_COLS.map(p => renderPrevDecompCell(p.kind, reservedIssue)) : []),
                      ...(simpleView === 'decomp' && c.kind === 'bozhong' ? PL3_DECOMP_COLS.map(p => renderPl3DecompCell(p.kind, reservedIssue)) : []),
                      ...(simpleView === 'duanzu' && c.kind === 'duanzuBZ' ? PREV_DUANZU_COLS.map(p => renderPrevDuanzuCell(p.kind, reservedIssue)) : []),
                      ...(simpleView === 'duanzu' && c.kind === 'duanzuBZ' ? PL3_DUANZU_COLS.map(p => renderPl3DuanzuCell(p.kind, reservedIssue)) : []),
                    ])}
                  </tr>
                  );
                })()}
              </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="card">
        <div className="card-title" style={{ display: 'flex', justifyContent: 'flex-start', alignItems: 'center' }}>
          {forceShowAll ? (
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'nowrap', gap: '0.33em', fontSize: 'clamp(9px, 1.2vw, 18px)' }}>
              <span style={{ fontSize: '1em', fontWeight: 800, whiteSpace: 'nowrap' }}>筛选期号：</span>
              {SHOW_COUNT_OPTIONS.map(opt => {
                const isAll = opt === 'all';
                const val = isAll ? data.length : opt;
                const active = showCount === val;
                return (
                  <button key={isAll ? 'all' : opt} type="button" onClick={() => setShowCount(val)}
                    style={{ padding: '0.33em 0.9em', fontSize: '1em', fontWeight: 700, cursor: 'pointer', borderRadius: 4, whiteSpace: 'nowrap', border: '1px solid ' + (active ? '#2196f3' : '#ccc'), background: active ? '#2196f3' : '#fff', color: active ? '#fff' : '#333' }}>
                    {isAll ? '全部' : (active ? '近' + opt + '期' : opt)}
                  </button>
                );
              })}
            </div>
          ) : (
            <select data-show-count value={showCount} onChange={e => setShowCount(+e.target.value)}
              style={{ background: 'var(--bg-table)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 4, padding: '4px 8px' }}>
              <option value={10}>最近10期</option>
              <option value={15}>最近15期</option>
              <option value={25}>最近25期</option>
              <option value={35}>最近35期</option>
              <option value={50}>最近50期</option>
              <option value={60}>最近60期</option>
              <option value={70}>最近70期</option>
              <option value={80}>最近80期</option>
              <option value={100}>最近100期</option>
              <option value={125}>最近125期</option>
              <option value={150}>最近150期</option>
              <option value={200}>最近200期</option>
              <option value={300}>最近300期</option>
              <option value={400}>最近400期</option>
              <option value={500}>最近500期</option>
              <option value={1000}>最近1000期</option>
              <option value={1500}>最近1500期</option>
              <option value={2000}>最近2000期</option>
              <option value={data.length}>全部</option>
            </select>
          )}
        </div>
        <style>{`input[type=number]::-webkit-outer-spin-button, input[type=number]::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; } input[type=number] { -moz-appearance: textfield; } textarea::-webkit-scrollbar { width: 0; height: 0; } textarea { scrollbar-width: none; -ms-overflow-style: none; } .data-table tbody tr:hover td { background: #e3f2fd !important; }`}</style>
        <div style={{ display: 'flex', gap: 16, alignItems: 'stretch' }}>
          <div className="table-container" style={{ maxHeight: '700px', display: 'inline-block', overflowX: 'auto' }}>
            <table className="data-table" style={{ fontSize: 17 }}>
            <thead style={{ fontSize: 13 }}>
              <tr>
                <th>期数</th>
                <th style={{ borderBottom: '3px solid #a8d8ea' }}>百</th>
                <th style={{ borderBottom: '3px solid #a8d8ea' }}>十</th>
                <th style={{ borderBottom: '3px solid #a8d8ea' }}>个</th>
                <th>和值</th>
                <th>跨度</th>
                {/* 横加减/竖加减4列（Excel G~R 每3列合并为1格） */}
                {SHOW_HJS_COLS && HJS_COLS.map((c, i) => (
                  <th key={'hjsTh' + i} title={c.title}>{c.th}</th>
                ))}
                {SHOW_SLBC_COLS && <th>生号</th>}
                {SHOW_SLBC_COLS && <th>连号</th>}
                {SHOW_SLBC_COLS && <th>必出号</th>}
                {SHOW_ADDSUB_PRO_COL && <th title={`隔一用二增强：横向得票≥1 + 和值出现≥12次，命中率~93%，~930注；✓=在池内，✗=不在池内`}>增强93.1%</th>}
                {SHOW_JJRONGCUO_COL && <th title="交集号码 - 容错列 - 容错10列 + 双方无容错（交集容错）；✓=在池内，✗=不在池内">交集容错</th>}
                {SHOW_KILL150_COL && <th title="主套=二阶差百十按近100期冷序补至150注；主套错1期插上期数字池百十补至60注，中2期回主套；✓=奖号不在杀集(杀对)，✗=奖号被杀(误杀)；回测8311期87.50%连错3双错50均128.1注">杀150注</th>}
                {SHOW_KILL150_GL_COL && <th title="杀150注列号码滤除组三与豹子后只留组六形态，再滤除智取分解容错3与博众分解容错3的号码（容错3候选池=杀150注列号码）；✓=奖号不在过滤后杀集(杀对)，✗=奖号被杀(误杀)">杀150注过滤</th>}
                {SHOW_KAIJIANG_SHAHAO_COL && <th title="上期开奖号三位+和值各位+跨度组成数字池，池内组六组三展开直选（不含豹子）作本期杀号；✓=奖号不在杀集(杀对)，✗=奖号被杀(误杀)">开奖号杀号</th>}
                {SHOW_KJ_GL_COL && <th title="开奖号杀号列号码滤除组三与豹子后只留组六形态，再滤除智取分解容错3与博众分解容错3的号码（容错3候选池=开奖号杀号列号码）；✓=奖号不在过滤后杀集(杀对)，✗=奖号被杀(误杀)">开奖号过滤</th>}
                {forceShowAll && SHOW_ZONGHE_COL && <th title="综合池（1000注滤除杀150注、开奖号杀号、容错10、容错四列）中的组三号码与全部豹子号（000至999），加上四个容错7三交集的合集：智取&博众&前1期智取、智取&博众&前1期博众、博众&前1期智取&前1期博众、智取&前1期智取&前1期博众，加上四组分解容错0（720注组六先用当期循环胆胆码过滤只留含1或2个胆码的、含3胆剔除，再滤除初筛池内组六号码后分解，智取、博众、前1期智取、前1期博众）合并后出现1次的号码；✓=在池内，✗=不在池内">初筛</th>}
                {SHOW_RC10_COL && <th title="智取分解容错10 ∪ 博众分解容错10（包含组三）；✓=在池内，✗=不在池内">容错10</th>}
                {SHOW_RC_COL && <th title="(智取∪博众)−(智取∩博众)=对称差集；✓=在池内，✗=不在池内">容错</th>}
                {SHOW_FENJIE_CHA_COLS && FENJIE_CHA_COLS.map(col => (
                  <th key={col.key} title={`（智取容错${col.high}−智取容错${col.low}）∩（博众容错${col.high}−博众容错${col.low}）=当期杀号，组六组三均参与；✓=奖号不在杀集(杀对)，✗=奖号被杀(误杀)`}>{col.th}</th>
                ))}
                {!forceShowAll && SHOW_ZONGHE_COL && <th title="1000注滤除杀150注列+开奖号杀号列+容错10列+容错列（综合）；✓=在池内，✗=不在池内">综合</th>}
                {SHOW_ZHIXUAN_GAOBEI_COL && <th title="增强93.1%∩交集号码∩交集容错∩综合，剔除容错10+容错，再滤除断组杀号1-2与分解杀6-5/7-6/8-7/9-8当期号码；✓=在池内，✗=不在池内">直选高倍</th>}
                {SHOW_DUANZU_SHA12_COL && <th title="杀掉智取断组容错1到2的号码（约32注）；✓=奖号不在杀集(杀对)，✗=奖号被杀(误杀)">断1-2</th>}
                {!forceShowAll && SHOW_MERGE_KILL_COL && <th title="容错1智取+博众合并去重，滤除智取2与博众2交集号码=当期杀号；✓=奖号不在杀集(杀对)，✗=奖号被杀(误杀)">合并杀号</th>}
                {SHOW_SHA_MOD_COLS && SHA_MOD_COLS_VIEW.map(col => (
                  <th key={col.key} title={col.title}>{col.th}</th>
                ))}
                {SHOW_CISHAI_COL && <th title="当期初筛池滤除杀6-5、杀8-7两列号码后的剩余池；✓=在池内，✗=不在池内">次筛</th>}
                {SHOW_SANSHAI_COL && <th title="次筛组六形态号码与智取博众同档容错9交的交集，加次筛中的智取、博众单边容错0、组三、豹子号码原样并入，再滤除智取容错0与博众容错0的交集号码；✓=在池内，✗=不在池内">三筛</th>}
                {SHOW_SISHAI_COL && <th title="三筛池滤除智取博众同档容错1交号码后的剩余池，再并入全部豹子号；✓=在池内，✗=不在池内">四筛</th>}
                {SHOW_YILOU2300_COL && <th title="3D开奖以来全部历史数据中，当期开奖前遗漏已达2300期及以上的号码，随最新开奖期自动加减，开出的号码自动从下期统计中去除；✓=在池内，✗=不在池内">遗漏</th>}
                {forceShowAll && SHOW_MERGE_KILL_COL_FUKE && <th title="候选池=初筛列当期号码；在其上重算双方容错桶，容错1智取+博众合并去重，滤除智取2与博众2交集号码=当期杀号；✓=奖号不在杀集(杀对)，✗=奖号被杀(误杀)">合并杀号</th>}
                {SHOW_QISHAI_COL && <th title="四筛列号码滤除（智取分解容错0 加 博众分解容错0）与（前一期智取分解容错0 加 前一期博众分解容错0）的交集；✓=在池内，✗=不在池内">七筛</th>}
                {SHOW_BASHAI_COL && <th title="七筛号码滤除杀150注过滤列与开奖号过滤列号码；✓=在池内，✗=不在池内">八筛</th>}
                {SHOW_XUNHUANDAN_COL && <th title="该期之前12期（不含本期，开奖前口径，预留行与已开奖行同口径）开奖号为一个周期扫出的5数字胆码组（周期内期期至少中1个、组内无死数字、多组取命中频率最高）；✓=开奖号含组中数字；★=开奖号全部数字都在组内（组三按去重后两数字算）；点击复制胆码组">循环胆</th>}
                {/* 智取分解 / 博众分解 两列（复刻页在博众断组右侧插入前1期智取/前1期博众两列） */}
                {/* 复刻页隐藏智取断组/博众断组两列（2026-12-23 用户要求）；前1期两列改锚定博众分解右侧 */}
                {DECOMP_COLS.filter(c => !(forceShowAll && (c.kind === 'duanzuZQ' || c.kind === 'duanzuBZ'))).map(c => (
                  <React.Fragment key={'dcTh_' + c.kind}>
                    <th title={c.title}
                      style={{ borderBottom: `3px solid ${c.kind === 'decomp' ? '#f9a825' : '#43a047'}` }}>
                      {c.th}
                    </th>
                    {forceShowAll && c.kind === 'bozhong' && PREV_DECOMP_COLS.map(p => (
                      <th key={'dcTh_' + p.kind} title={p.title}
                        style={{ borderBottom: `3px solid ${p.srcKind === 'decomp' ? '#f9a825' : '#43a047'}` }}>
                        {p.th}
                      </th>
                    ))}
                    {forceShowAll && c.kind === 'bozhong' && PL3_DECOMP_COLS.map(p => (
                      <th key={'dcTh_' + p.kind} title={p.title}
                        style={{ borderBottom: `3px solid ${p.src === 'decomp' ? '#f9a825' : '#43a047'}` }}>
                        {p.th}
                      </th>
                    ))}
                  </React.Fragment>
                ))}
              </tr>
            </thead>
            <tbody>
              {displayData.map((item, idx) => {
                // 组三：百十个中有任意两个相同
                const isZuSan = item.d1 === item.d2 || item.d2 === item.d3 || item.d1 === item.d3;
                const digitStyle = isZuSan ? { color: 'red', fontWeight: 700, fontSize: 20 } : { color: '#000', fontSize: 20 };
                // 生号/连号/必出号/参考一/参考二/胆码：显示下移一行，用上期数据验证当期开奖号
                const prevData = idx > 0 ? displayData[idx - 1] : (prevOfFirstDisplay || item); // 首行取完整数据中的上一期
                // 和值/跨度显示当期实际数据，与前后一期比较重复则蓝色
                const prevItem = idx > 0 ? displayData[idx - 1] : null;
                const nextItem = idx < displayData.length - 1 ? displayData[idx + 1] : null;
                const sumColor = ((prevItem && item.sum === prevItem.sum) || (nextItem && item.sum === nextItem.sum)) ? '#3498db' : '#000';
                const spanColor = ((prevItem && item.span === prevItem.span) || (nextItem && item.span === nextItem.span)) ? '#3498db' : '#000';
                // 当期开奖号（用于验证）
                const curDigits = new Set([item.d1, item.d2, item.d3]);
                // 生号/连号命中判定：与当期开奖号对比
                const getShengLianStyle = (digits) => {
                  if (!curDigits || digits.length === 0) return { color: '#fff', fontWeight: 600, background: '#1e8449' };
                  const uniqueCur = [...curDigits];
                  const hitCount = digits.filter(d => uniqueCur.includes(d)).length;
                  // 全部包含（组三去重后2个数字也算全部包含）→ 红色
                  if (hitCount === uniqueCur.length) return { color: 'red', fontWeight: 700, background: '#1e8449' };
                  // 出现1-2次 → 黄色
                  if (hitCount >= 1) return { color: 'yellow', fontWeight: 600, background: '#1e8449' };
                  // 一个都没有 → 白底蓝字
                  return { color: '#3498db', fontWeight: 600, background: '#fff' };
                };
                const shengHaoDigits = prevData.shenghao.filter(v => v !== -1);
                const lianHaoDigits = prevData.lianhao.filter(v => v !== -1);
                const shengHaoStyle = getShengLianStyle(shengHaoDigits);
                const lianHaoStyle = getShengLianStyle(lianHaoDigits);
                const getHitStyle = (digits, baseBg, textColor) => {
                  if (!curDigits) return { color: textColor || '#000', fontWeight: 600, background: baseBg };
                  const hits = digits.filter(d => curDigits.has(d)).length;
                  if (hits === 0) return { color: '#3498db', fontWeight: 600, background: '#fff' };
                  // 组三时去重后只有2个数字，全部命中即红色
                  if (hits === curDigits.size) return { color: 'red', fontWeight: 700, background: baseBg };
                  return { color: textColor || '#000', fontWeight: 600, background: baseBg };
                };
                const mustOutDigits = prevData.mustOutNums.filter(v => v !== -1);
                const mustOutStyle = getHitStyle(mustOutDigits, '#1e8449', '#fff');
                return (
                <tr key={item.issue} 
                  style={isTrialRow(item) ? { background: '#fffde7' } : undefined}
                >
                  <td className="issue" style={{ color: '#000', fontWeight: isTrialRow(item) ? 700 : 400 }}>{'20' + item.issue}{isTrialRow(item) ? ' (测试)' : ''}</td>
                  {isTrialRow(item) ? (
                    <>
                      <td><input type="number" min="0" max="9" value={trialDigits[0] ?? ''} onChange={e => { const v = e.target.value; onTrialChange([v === '' ? null : Math.min(9, Math.max(0, Number(v))), trialDigits[1], trialDigits[2]]); }} style={{ width: 40, textAlign: 'center', fontSize: 16, fontWeight: 700, border: '2px solid #f39c12', borderRadius: 4, background: '#fff' }} /></td>
                      <td><input type="number" min="0" max="9" value={trialDigits[1] ?? ''} onChange={e => { const v = e.target.value; onTrialChange([trialDigits[0], v === '' ? null : Math.min(9, Math.max(0, Number(v))), trialDigits[2]]); }} style={{ width: 40, textAlign: 'center', fontSize: 16, fontWeight: 700, border: '2px solid #f39c12', borderRadius: 4, background: '#fff' }} /></td>
                      <td><input type="number" min="0" max="9" value={trialDigits[2] ?? ''} onChange={e => { const v = e.target.value; onTrialChange([trialDigits[0], trialDigits[1], v === '' ? null : Math.min(9, Math.max(0, Number(v)))]); }} style={{ width: 40, textAlign: 'center', fontSize: 16, fontWeight: 700, border: '2px solid #f39c12', borderRadius: 4, background: '#fff' }} /></td>
                    </>
                  ) : (
                    <>
                      <td className="number" style={{ ...digitStyle, background: '#e8f4fd' }}>{item.d1}</td>
                      <td className="number" style={{ ...digitStyle, background: '#e8f4fd' }}>{item.d2}</td>
                      <td className="number" style={{ ...digitStyle, background: '#e8f4fd' }}>{item.d3}</td>
                    </>
                  )}
                  <td style={{ fontWeight: 700, color: sumColor }}>{item.sum}</td>
                  <td style={{ fontWeight: 700, color: spanColor }}>{item.span}</td>
                  {/* 横加减/竖加减：下移一行，显示上期算出的值（与生号/连号/必出号同一规则） */}
                  {renderHjsCells(prevData, SHOW_HJS_COLS)}
                  {/* 生号 */}
                  {SHOW_SLBC_COLS && (
                    <td style={{ ...shengHaoStyle }}>
                      {shengHaoDigits.length > 0 ? shengHaoDigits.join('') : '-'}
                    </td>
                  )}
                  {/* 连号 */}
                  {SHOW_SLBC_COLS && (
                    <td style={{ ...lianHaoStyle }}>
                      {lianHaoDigits.length > 0 ? lianHaoDigits.join('') : '-'}
                    </td>
                  )}
                  {/* 必出号 */}
                  {SHOW_SLBC_COLS && (
                    <td style={mustOutStyle}>
                      {mustOutDigits.length > 0 ? mustOutDigits.join('') : '-'}
                    </td>
                  )}
                  {/* 隔一用二增强：横向得票≥1 + 和值出现≥12次 */}
                  {renderAddSubProCell(item.issue, issueIndexMap.get(item.issue))}
                  {/* 交集容错：交集号码 - 容错列 - 容错10列 + 双方无容错 */}
                  {SHOW_JJRONGCUO_COL && renderJiJiaoRongCuoCell(item.issue)}
                  {/* 杀150注：主套+插期 */}
                  {renderKill150Cell(item.issue)}
                  {/* 杀150注过滤：杀150注留组六再滤除智取博众容错3 */}
                  {renderKill150GlCell(item.issue)}
                  {/* 开奖号杀号：上期奖号+和值各位+跨度数字池组选转直选 */}
                  {renderKjShaHaoCell(item.issue)}
                  {/* 开奖号过滤：开奖号杀号留组六再滤除智取博众容错3 */}
                  {renderKjGlCell(item.issue)}
                  {/* 容错10：智取分解容错10 ∪ 博众分解容错10 */}
                  {forceShowAll && SHOW_ZONGHE_COL && renderChuShaiFuKeCell(item.issue)}
                  {SHOW_RC10_COL && renderRongCuo10Cell(item.issue)}
                  {/* 容错：对称差集 */}
                  {SHOW_RC_COL && renderRongCuoCell(item.issue)}
                  {/* 综合：1000注 - 杀150注列 - 开奖号杀号列 - 容错10列 - 容错列 */}
                  {/* 分解差集杀号：嵌入 6−5/7−6/8−7/9−8 四列 */}
                  {SHOW_FENJIE_CHA_COLS && FENJIE_CHA_COLS.map(col => renderFenJieChaCell(item.issue, col))}
                  {!forceShowAll && SHOW_ZONGHE_COL && renderZongHeCell(item.issue)}
                  {/* 直选高倍：基础池滤除断组杀号1-2与分解杀6-5/7-6/8-7/9-8当期被杀号码后的所剩号码 */}
                  {SHOW_ZHIXUAN_GAOBEI_COL && renderZhiXuanGaoBeiCell(item.issue, issueIndexMap.get(item.issue))}
                  {/* 断组杀号1-2：杀掉智取断组容错1到2的号码，✓=杀对，✗=误杀 */}
                  {SHOW_DUANZU_SHA12_COL && renderDuanZuSha12Cell(item.issue)}
                  {/* 合并杀号：容错1智取+博众合并去重滤除智取2博众2交集，✓=杀对，✗=误杀 */}
                  {!forceShowAll && SHOW_MERGE_KILL_COL && renderMergeKillCell(item.issue)}
                  {/* 杀号模块列：复刻页五个杀号模块同口径列形式，✓=杀对，✗=误杀 */}
                  {SHOW_SHA_MOD_COLS && SHA_MOD_COLS_VIEW.map(col => renderShaModCell(item.issue, col))}
                  {/* 次筛：初筛池滤除杀6-5、杀8-7两列号码后的剩余池，✓=在池内，✗=不在池内 */}
                  {SHOW_CISHAI_COL && renderCiShaiCell(item.issue)}
                  {/* 三筛：次筛组六与容错9交的交集加次筛单边容错0、组三、豹子再滤除容错0交，✓=在池内，✗=不在池内 */}
                  {SHOW_SANSHAI_COL && renderSanShaiCell(item.issue)}
                  {/* 四筛：三筛池滤除容错1交号码，✓=在池内，✗=不在池内 */}
                  {SHOW_SISHAI_COL && renderSiShaiCell(item.issue)}
                  {/* 遗漏：开奖前遗漏达2300期及以上号码注数，✓=冷号开出在池内，✗=不在池内 */}
                  {SHOW_YILOU2300_COL && renderYiLouCell(item.issue)}
                  {forceShowAll && SHOW_MERGE_KILL_COL_FUKE && renderMergeKillCell(item.issue, true)}
                  {/* 七筛：四筛滤除（当期容错0并集 与 前一期容错0并集 的交集），✓=在池内，✗=不在池内 */}
                  {SHOW_QISHAI_COL && renderQiShaiCell(item.issue)}
                  {/* 八筛：七筛滤除杀150注过滤与开奖号过滤号码，✓=在池内，✗=不在池内 */}
                  {SHOW_BASHAI_COL && renderBaShaiCell(item.issue)}
                  {/* 循环胆：该期之前12期（不含本期，开奖前口径）周期扫出的5数字胆码组，✓=开奖号含组中数字 */}
                  {SHOW_XUNHUANDAN_COL && renderXunHuanDanCell(item.issue)}
                  {/* 前1期容错：采用前一期智取分解容错0~12与博众分解容错0~12的对称差集验证当期 */}
                                    {/* 前2期容错：采用前2期智取分解容错0~12与博众分解容错0~12的对称差集验证当期 */}
                                    {/* 前2期：采用前2期智取分解容错10 ∪ 博众分解容错10验证当期 */}
                                    {/* 前1期：采用前一期智取分解容错10 ∪ 博众分解容错10验证当期 */}
                                    {/* 断组容错：智取断组容错1 ∪ 博众断组容错1 */}
                                    {/* 前1期断组：采用前一期智取断组和博众断组容错1验证当期 */}
                                    {/* 前2期断组：采用前2期智取断组和博众断组容错1验证当期 */}
                                    {/* 前3期断组：采用前3期智取断组和博众断组容错1验证当期 */}
                                    {/* 前4期断组：采用前4期智取断组和博众断组容错1验证当期 */}
                                    {/* 前5期断组：采用前5期智取断组和博众断组容错1验证当期 */}
                                    {/* 前6期断组：采用前6期智取断组和博众断组容错1验证当期 */}
                  {/* 智取分解 / 博众分解：按期号匹配展示对应 20 组分解参数；复刻页在博众断组后插前1期智取/前1期博众 */}
                  {DECOMP_COLS.filter(c => !(forceShowAll && (c.kind === 'duanzuZQ' || c.kind === 'duanzuBZ'))).flatMap(c => [
                    renderDecompCell(c.kind, item.issue, c.title),
                    ...(forceShowAll && c.kind === 'bozhong' ? PREV_DECOMP_COLS.map(p => renderPrevDecompCell(p.kind, item.issue)) : []),
                    ...(forceShowAll && c.kind === 'bozhong' ? PL3_DECOMP_COLS.map(p => renderPl3DecompCell(p.kind, item.issue)) : []),
                  ])}
                  {/* 杀百十合、杀百个合、杀十个合三列已彻底删除 - 用户要求 */}
                </tr>
                );
              })}
              {/* 下期预留行 */}
              {(() => {
                const lastItem = data[data.length - 1];
                const nextIssue = nextIssueOf(lastItem.issue);
                // 试验行激活时 data 末行是试验期（期号=appNextIssue），本地 nextIssue 会多算一期；
                // 预留行整行统一按 appNextIssue 口径（与分解录入框、断组杀、合并杀号等列一致）
                const reservedIssue = appNextIssue || nextIssue;
                const isSynced = data.some(d => d.issue === reservedIssue && !isTrialRow(d));
                return (
                <tr style={{ background: '#f0f8ff' }}>
                  <td className="issue" style={{ color: isSynced ? '#000' : '#e74c3c', fontWeight: 700 }}>{'20' + reservedIssue}</td>
                  <td style={{ background: '#e8f4fd' }}>-</td>
                  <td style={{ fontWeight: 700, color: '#000' }}>-</td>
                  <td style={{ fontWeight: 700, color: '#000' }}>-</td>
                  <td style={{ fontWeight: 700, color: '#000' }}>-</td>
                  <td style={{ fontWeight: 700, color: '#000' }}>-</td>
                  {/* 横加减/竖加减 - 预留行显示最后一期算出的值（与生号/连号/必出号一致） */}
                  {renderHjsCells(lastItem, SHOW_HJS_COLS)}
                  {/* 生号 - 预留行显示最后一期数据 */}
                  {SHOW_SLBC_COLS && (
                    <td style={{ color: '#fff', fontWeight: 600, background: '#1e8449' }}>
                      {(() => { const d = lastItem.shenghao.filter(v => v !== -1); return d.length > 0 ? d.join('') : '-'; })()}
                    </td>
                  )}
                  {/* 连号 - 预留行显示最后一期数据 */}
                  {SHOW_SLBC_COLS && (
                    <td style={{ color: '#fff', fontWeight: 600, background: '#1e8449' }}>
                      {(() => { const d = lastItem.lianhao.filter(v => v !== -1); return d.length > 0 ? d.join('') : '-'; })()}
                    </td>
                  )}
                  {/* 必出号 - 预留行显示最后一期数据 */}
                  {SHOW_SLBC_COLS && (
                    <td style={{ color: '#fff', fontWeight: 600, background: '#1e8449' }}>
                      {(() => { const d = lastItem.mustOutNums.filter(v => v !== -1); return d.length > 0 ? d.join('') : '-'; })()}
                    </td>
                  )}
                  {/* 加减号码增强 - 预留行：下期候选池注数（尚未开奖，无对错） */}
                  {SHOW_ADDSUB_PRO_COL && (
                    <td key="addSubProNext" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                      {<ClickableCount count={tailAddSubNumbersPro.length} hit={null} numbers={tailAddSubNumbersPro} color="#1b5e20" />}
                    </td>
                  )}
                  {/* 交集容错 - 预留行：下期交集容错注数（尚未开奖，无对错） */}
                  {SHOW_JJRONGCUO_COL && (() => {
                    const filtered = computeZhuJunZhongJiangNumbers(reservedIssue);
                    return (
                      <td key="jjrongcuoNext" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                        {<ClickableCount count={filtered.length} hit={null} numbers={filtered} color="#1b5e20" />}
                      </td>
                    );
                  })()}
                  {/* 杀150注 - 预留行：下期杀集注数（尚未开奖，无对错） */}
                  {SHOW_KILL150_COL && (
                    <td key="kill150Next" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                      <ClickableCount count={tailKill150Numbers.length} hit={null} numbers={tailKill150Numbers} color="#1b5e20" />
                    </td>
                  )}
                  {/* 杀150注过滤 - 预留行：下期过滤后杀集注数（尚未开奖，无对错） */}
                  {SHOW_KILL150_GL_COL && (() => {
                    const nums = computeKill150GlNumbers(appNextIssue);
                    return (
                      <td key="kill150glNext" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                        {<ClickableCount count={nums.length} hit={null} numbers={nums} color="#1b5e20" />}
                      </td>
                    );
                  })()}
                  {/* 开奖号杀号 - 预留行：下期杀集注数（尚未开奖，无对错） */}
                  {SHOW_KAIJIANG_SHAHAO_COL && (
                    <td key="kjshahaoNext" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                      <ClickableCount count={tailKjShaHaoNumbers.length} hit={null} numbers={tailKjShaHaoNumbers} color="#1b5e20" />
                    </td>
                  )}
                  {/* 开奖号过滤 - 预留行：下期过滤后杀集注数（尚未开奖，无对错） */}
                  {SHOW_KJ_GL_COL && (() => {
                    const nums = computeKjGlNumbers(appNextIssue);
                    return (
                      <td key="kjglNext" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                        {<ClickableCount count={nums.length} hit={null} numbers={nums} color="#1b5e20" />}
                      </td>
                    );
                  })()}
                  {/* 初筛 - 预留行：复刻页在容错10左侧，下期综合池组三豹子加四个容错7三交集加循环胆滤1-2胆再滤初筛组六后四组容错0出现1次号码注数（尚未开奖，无对错） */}
                  {forceShowAll && SHOW_ZONGHE_COL && (() => {
                    const filtered = computeChuShaiFuKeNumbers(appNextIssue);
                    return (
                      <td key="zhNext" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                        {<ClickableCount count={filtered.length} hit={null} numbers={filtered} color="#1b5e20" />}
                      </td>
                    );
                  })()}
                  {/* 容错10 - 预留行：下期容错10注数（尚未开奖，无对错） */}
                  {SHOW_RC10_COL && (() => {
                    const decompGroups = parseDecompGroups((decompTexts && decompTexts[appNextIssue]) || '');
                    const decompResult = decompGroups.length > 0 ? computeRongCuo(decompGroups, null) : null;
                    const decompRc10 = decompResult && decompResult.buckets && decompResult.buckets[10] ? decompResult.buckets[10] : [];
                    const bozhongGroups = parseDecompGroups((bozhongTexts && bozhongTexts[appNextIssue]) || '');
                    const bozhongResult = bozhongGroups.length > 0 ? computeRongCuo(bozhongGroups, null) : null;
                    const bozhongRc10 = bozhongResult && bozhongResult.buckets && bozhongResult.buckets[10] ? bozhongResult.buckets[10] : [];
                    const merged = [...new Set([...decompRc10, ...bozhongRc10])].sort();
                    return (
                      <td key="rc10Next" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                        {<ClickableCount count={merged.length} hit={null} numbers={merged} color="#1b5e20" />}
                      </td>
                    );
                  })()}
                  {/* 容错 - 预留行：下期对称差集注数（尚未开奖，无对错） */}
                  {SHOW_RC_COL && (() => {
                    const decompGroups = parseDecompGroups((decompTexts && decompTexts[appNextIssue]) || '');
                    const decompResult = decompGroups.length > 0 ? computeRongCuo(decompGroups, null) : null;
                    const decompRc12 = [];
                    if (decompResult && decompResult.buckets) {
                      for (let i = 0; i <= 12; i++) {
                        if (decompResult.buckets[i]) decompRc12.push(...decompResult.buckets[i]);
                      }
                    }
                    const bozhongGroups = parseDecompGroups((bozhongTexts && bozhongTexts[appNextIssue]) || '');
                    const bozhongResult = bozhongGroups.length > 0 ? computeRongCuo(bozhongGroups, null) : null;
                    const bozhongRc12 = [];
                    if (bozhongResult && bozhongResult.buckets) {
                      for (let i = 0; i <= 12; i++) {
                        if (bozhongResult.buckets[i]) bozhongRc12.push(...bozhongResult.buckets[i]);
                      }
                    }
                    const decompSet = new Set(decompRc12);
                    const bozhongSet = new Set(bozhongRc12);
                    const intersection = decompRc12.filter(n => bozhongSet.has(n));
                    const intersectionSet = new Set(intersection);
                    const union = [...new Set([...decompRc12, ...bozhongRc12])];
                    const filtered = union.filter(n => !intersectionSet.has(n)).sort();
                    return (
                      <td key="rcNext" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                        {<ClickableCount count={filtered.length} hit={null} numbers={filtered} color="#1b5e20" />}
                      </td>
                    );
                  })()}
                  {/* 分解差集杀号 - 预留行：下期四列杀号（尚未开奖，无对错） */}
                  {SHOW_FENJIE_CHA_COLS && FENJIE_CHA_COLS.map(col => {
                    const killNumbers = getFenJieChaNumbers(appNextIssue, col.high, col.low);
                    return (
                      <td key={col.key + 'Next'} style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                        {<ClickableCount count={killNumbers.length} hit={null} numbers={killNumbers} color="#1b5e20" />}
                      </td>
                    );
                  })}
                  {/* 综合 - 预留行：下期综合注数（尚未开奖，无对错） */}
                  {!forceShowAll && SHOW_ZONGHE_COL && (() => {
                    const filtered = computeZongHeNumbers(reservedIssue);
                    return (
                      <td key="zhNext" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                        {<ClickableCount count={filtered.length} hit={null} numbers={filtered} color="#1b5e20" />}
                      </td>
                    );
                  })()}
                  {/* 直选高倍 - 预留行：下期直选高倍注数滤除断组杀号1-2与分解杀四列下期号码（尚未开奖，无对错） */}
                  {SHOW_ZHIXUAN_GAOBEI_COL && (() => {
                    const filtered = tailZhiXuanGaoBeiColNumbers;
                    return (
                      <td key="zhixuanggNext" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                        {<ClickableCount count={filtered.length} hit={null} numbers={filtered} color="#1b5e20" />}
                      </td>
                    );
                  })()}
                  {/* 断组杀号1-2 - 预留行：下期智取断组容错1到2的被杀号码（尚未开奖，无对错） */}
                  {SHOW_DUANZU_SHA12_COL && (() => {
                    const killNumbers = getDuanZuSha12Numbers(appNextIssue);
                    return (
                      <td key="duanzusha12Next" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                        {<ClickableCount count={killNumbers.length} hit={null} numbers={killNumbers} color="#1b5e20" />}
                      </td>
                    );
                  })()}
                  {/* 合并杀号 - 预留行：下期杀号注数（尚未开奖，无对错）；首页在杀号模块列左侧 */}
                  {!forceShowAll && SHOW_MERGE_KILL_COL && (() => {
                    const kill = computeMergeKillNumbers(poolData, poolData.length, appNextIssue, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts, kill150Index);
                    return (
                      <td key="mergekillNext" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                        {kill.length > 0 ? <ClickableCount count={kill.length} hit={null} numbers={kill} color="#1b5e20" /> : '-'}
                      </td>
                    );
                  })()}
                  {/* 杀号模块列 - 预留行：下期杀号注数（尚未开奖，无对错） */}
                  {SHOW_SHA_MOD_COLS && SHA_MOD_COLS_VIEW.map(col => {
                    const rec = shaModCache.get(appNextIssue);
                    const nums = rec ? rec[col.rec] : undefined;
                    return (
                      <td key={col.key + 'Next'} style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                        {nums ? <ClickableCount count={nums.length} hit={null} numbers={nums} color="#1b5e20" /> : '-'}
                      </td>
                    );
                  })}
                  {/* 次筛 - 预留行：下期次筛注数（尚未开奖，无对错） */}
                  {SHOW_CISHAI_COL && (() => {
                    const filtered = computeCiShaiNumbers(appNextIssue);
                    return (
                      <td key="cishaiNext" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                        {<ClickableCount count={filtered.length} hit={null} numbers={filtered} color="#1b5e20" />}
                      </td>
                    );
                  })()}
                  {/* 三筛 - 预留行：下期三筛注数（尚未开奖，无对错） */}
                  {SHOW_SANSHAI_COL && (() => {
                    const filtered = computeSanShaiNumbers(appNextIssue);
                    return (
                      <td key="sanshaiNext" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                        {<ClickableCount count={filtered.length} hit={null} numbers={filtered} color="#1b5e20" />}
                      </td>
                    );
                  })()}
                  {/* 四筛 - 预留行：下期四筛注数（尚未开奖，无对错） */}
                  {SHOW_SISHAI_COL && (() => {
                    const filtered = computeSiShaiNumbers(appNextIssue);
                    return (
                      <td key="sishaiNext" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                        {<ClickableCount count={filtered.length} hit={null} numbers={filtered} color="#1b5e20" />}
                      </td>
                    );
                  })()}
                  {/* 遗漏 - 预留行：下期遗漏达2300期及以上号码注数（尚未开奖，无对错） */}
                  {SHOW_YILOU2300_COL && (() => {
                    const filtered = omission2300Index.pool;
                    return (
                      <td key="yilou2300Next" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                        {<ClickableCount count={filtered.length} hit={null} numbers={filtered} color="#1b5e20" />}
                      </td>
                    );
                  })()}
                  {/* 合并杀号 - 预留行：复刻页在杀8-7右侧；候选池=初筛列下期号码 */}
                  {forceShowAll && SHOW_MERGE_KILL_COL_FUKE && (() => {
                    const kill = computeMergeKillFromCand(appNextIssue, decompTexts, bozhongTexts, computeChuShaiFuKeNumbers(appNextIssue));
                    return (
                      <td key="mergekillNext" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                        {kill.length > 0 ? <ClickableCount count={kill.length} hit={null} numbers={kill} color="#1b5e20" /> : '-'}
                      </td>
                    );
                  })()}
                  {/* 七筛 - 预留行：下期七筛注数（尚未开奖，无对错） */}
                  {SHOW_QISHAI_COL && (() => {
                    const filtered = computeQiShaiNumbers(appNextIssue);
                    return (
                      <td key="qishaiNext" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                        {<ClickableCount count={filtered.length} hit={null} numbers={filtered} color="#1b5e20" />}
                      </td>
                    );
                  })()}
                  {/* 八筛 - 预留行：下期八筛注数（尚未开奖，无对错） */}
                  {SHOW_BASHAI_COL && (() => {
                    const filtered = computeBaShaiNumbers(appNextIssue);
                    return (
                      <td key="bashaiNext" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                        {<ClickableCount count={filtered.length} hit={null} numbers={filtered} color="#1b5e20" />}
                      </td>
                    );
                  })()}
                  {/* 循环胆 - 预留行：下期胆码组（下期之前12期周期，与已开奖行同口径），每次同步新开奖号后自动更新 */}
                  {SHOW_XUNHUANDAN_COL && (() => {
                    const g = computeXunHuanDanGroup(appNextIssue);
                    return (
                      <td key="xhdNext" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                        {g ? <ClickableCount label={g.digits.join(' ')} numbers={g.digits} hit={null} color="#1b5e20" /> : '-'}
                      </td>
                    );
                  })()}
                  {/* 智取分解 / 博众分解 - 预留行：下期分解条件录入框（点按钮后锁定，密码解锁再编辑）；复刻页前1期两列=最后一期已开奖数据分解下期 */}
                  {DECOMP_COLS.filter(c => !(forceShowAll && (c.kind === 'duanzuZQ' || c.kind === 'duanzuBZ'))).flatMap(c => [
                    renderDecompCell(c.kind, reservedIssue, c.title),
                    ...(forceShowAll && c.kind === 'bozhong' ? PREV_DECOMP_COLS.map(p => renderPrevDecompCell(p.kind, reservedIssue)) : []),
                    ...(forceShowAll && c.kind === 'bozhong' ? PL3_DECOMP_COLS.map(p => renderPl3DecompCell(p.kind, reservedIssue)) : []),
                  ])}
                  {/* 杀百十合、杀百个合、杀十个合三列预留行已彻底删除 - 用户要求 */}
                </tr>
                );
              })()}
            </tbody>
          </table>
        </div>

        </div>
      </div>
    </div>
  )
}

export default FullDataTable
