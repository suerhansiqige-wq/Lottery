import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { parseDecompGroups, verifyDraw, computeRongCuo, computeErrorCount, RONGCUO_MAX } from '../utils/decompRongCuo.js'
import { parseDuanZuGroups, verifyDuanZuDraw, computeDuanZuRongCuo } from '../utils/duanZuRongCuo.js'
import { buildAddSubIndexPro, getAddSubNumbersPro } from '../utils/addSubPool.js'
import { buildKill150Index, getKill150Numbers, killMaskToNumbers } from '../utils/kill150.js'

// 可点击注数组件：独立管理复制状态，避免点击时整个表格重渲染
function ClickableCount({ count, hit, numbers, color, fontSize = 13 }) {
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
      {count}注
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
  // 基于到periodIndex期的数据生成下一期的遗漏策略号码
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
// 组1: 百位6个最多遗漏 + 十位选遗漏最多的5个数字 + 个位选遗漏最多的5个数字
// 组2: 十位6个最多遗漏 + 个位选遗漏最多的5个数字 + 百位选遗漏最多的5个数字
// 组3: 百位6个最多遗漏 + 个位选遗漏最多的5个数字 + 十位选遗漏最多的5个数字
// ============================================================
function selectThreeGroups(missing, sixPos) {
  // sixPos: 哪个位置选6个最多遗漏，其他位置选遗漏最多的5个数字
  const result = { d1: [], d2: [], d3: [] };
  
  for (const pos of ['d1', 'd2', 'd3']) {
    const digits = Array.from({ length: 10 }, (_, d) => d);
    digits.sort((a, b) => missing[pos][b] - missing[pos][a]);
    
    if (pos === sixPos) {
      // 这个位置选6个最多遗漏
      result[pos] = digits.slice(0, 6);
    } else {
      // 其他位置选遗漏最多的5个数字
      result[pos] = digits.slice(0, 5);
    }
  }
  
  return result;
}

function generateOmissionNumbers3(data, periodIndex) {
  // 基于到periodIndex期的数据生成下一期的遗漏3位策略号码
  const missing = getMissingAtPeriod(data, periodIndex);
  const group1 = selectThreeGroups(missing, 'd1'); // 百位6个
  const group2 = selectThreeGroups(missing, 'd2'); // 十位6个
  const group3 = selectThreeGroups(missing, 'd1'); // 百位6个
  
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
// V2策略（遗漏折线图V2）：优化版本，提升计算速度
// ============================================================
function generateV2Strategy(data, periodIndex) {
  const historical = data.slice(0, periodIndex);
  if (historical.length < 30) return [];
  
  // 一次性计算所有位置的遗漏值（优化：单次遍历）
  const missing = { d1: Array(10).fill(0), d2: Array(10).fill(0), d3: Array(10).fill(0) };
  const missing20 = { d1: Array(10).fill(0), d2: Array(10).fill(0), d3: Array(10).fill(0) };
  const missing30 = { d1: Array(10).fill(0), d2: Array(10).fill(0), d3: Array(10).fill(0) };
  
  for (const pos of ['d1', 'd2', 'd3']) {
    for (let d = 0; d <= 9; d++) {
      let count10 = 0, count20 = 0, count30 = 0;
      const len = historical.length;
      
      for (let i = len - 1; i >= Math.max(0, len - 10); i--) {
        if (historical[i][pos] === d) break;
        count10++;
      }
      missing[pos][d] = count10;
      
      for (let i = len - 1; i >= Math.max(0, len - 20); i--) {
        if (historical[i][pos] === d) break;
        count20++;
      }
      missing20[pos][d] = count20;
      
      for (let i = len - 1; i >= Math.max(0, len - 30); i--) {
        if (historical[i][pos] === d) break;
        count30++;
      }
      missing30[pos][d] = count30;
    }
  }
  
  const result = new Set();
  
  // 策略1: 10期窗口每位top6
  const top6 = {};
  for (const pos of ['d1', 'd2', 'd3']) {
    const digits = [0,1,2,3,4,5,6,7,8,9].sort((a, b) => missing[pos][b] - missing[pos][a]);
    top6[pos] = digits.slice(0, 6);
  }
  for (const d1 of top6.d1) for (const d2 of top6.d2) for (const d3 of top6.d3)
    result.add(`${d1}${d2}${d3}`);
  
  // 策略2: 20期窗口每位top6
  const top6_20 = {};
  for (const pos of ['d1', 'd2', 'd3']) {
    const digits = [0,1,2,3,4,5,6,7,8,9].sort((a, b) => missing20[pos][b] - missing20[pos][a]);
    top6_20[pos] = digits.slice(0, 6);
  }
  for (const d1 of top6_20.d1) for (const d2 of top6_20.d2) for (const d3 of top6_20.d3)
    result.add(`${d1}${d2}${d3}`);
  
  // 策略3: 30期窗口每位top5
  const top5_30 = {};
  for (const pos of ['d1', 'd2', 'd3']) {
    const digits = [0,1,2,3,4,5,6,7,8,9].sort((a, b) => missing30[pos][b] - missing30[pos][a]);
    top5_30[pos] = digits.slice(0, 5);
  }
  for (const d1 of top5_30.d1) for (const d2 of top5_30.d2) for (const d3 of top5_30.d3)
    result.add(`${d1}${d2}${d3}`);
  
  // 策略4: 热号（每位bottom4）
  const bot4 = {};
  for (const pos of ['d1', 'd2', 'd3']) {
    const digits = [0,1,2,3,4,5,6,7,8,9].sort((a, b) => missing[pos][a] - missing[pos][b]);
    bot4[pos] = digits.slice(0, 4);
  }
  for (const d1 of bot4.d1) for (const d2 of bot4.d2) for (const d3 of bot4.d3)
    result.add(`${d1}${d2}${d3}`);
  
  // 策略5: 冷号回补（遗漏>=5）
  const cold5 = {};
  for (const pos of ['d1', 'd2', 'd3']) {
    cold5[pos] = [];
    for (let d = 0; d <= 9; d++) {
      if (missing[pos][d] >= 5) cold5[pos].push(d);
    }
    if (cold5[pos].length === 0) {
      const digits = [0,1,2,3,4,5,6,7,8,9].sort((a, b) => missing[pos][b] - missing[pos][a]);
      cold5[pos] = digits.slice(0, 2);
    }
  }
  for (const d1 of cold5.d1) for (const d2 of cold5.d2) for (const d3 of cold5.d3)
    result.add(`${d1}${d2}${d3}`);
  
  // 策略6: 跨窗口共振（简化版）
  const resonance = {};
  for (const pos of ['d1', 'd2', 'd3']) {
    resonance[pos] = [];
    for (let d = 0; d <= 9; d++) {
      const rank10 = missing[pos].filter(v => v > missing[pos][d]).length + 1;
      const rank20 = missing20[pos].filter(v => v > missing20[pos][d]).length + 1;
      if (rank10 <= 4 && rank20 <= 4) resonance[pos].push(d);
    }
    if (resonance[pos].length < 3) {
      const digits = [0,1,2,3,4,5,6,7,8,9].sort((a, b) => missing[pos][b] - missing[pos][a]);
      resonance[pos] = digits.slice(0, 3);
    }
  }
  for (const d1 of resonance.d1) for (const d2 of resonance.d2) for (const d3 of resonance.d3)
    result.add(`${d1}${d2}${d3}`);
  
  return Array.from(result).sort();
}

// 从数组中选k个元素的所有组合
function combinations(arr, k) {
  const result = [];
  function backtrack(start, path) {
    if (path.length === k) { result.push([...path]); return; }
    for (let i = start; i < arr.length; i++) {
      path.push(arr[i]);
      backtrack(i + 1, path);
      path.pop();
    }
  }
  backtrack(0, []);
  return result;
}

// 生成3位直选号码：从groupA取a个，groupB取b个（a+b=3），全排列
function generateDirect(groupA, groupB) {
  const results = new Set();
  // 从A取1个，B取2个
  for (const a of combinations(groupA, 1)) {
    for (const b of combinations(groupB, 2)) {
      const digits = [...a, ...b];
      const perms = permutations(digits);
      perms.forEach(p => results.add(p.join('')));
    }
  }
  // 从A取2个，B取1个
  for (const a of combinations(groupA, 2)) {
    for (const b of combinations(groupB, 1)) {
      const digits = [...a, ...b];
      const perms = permutations(digits);
      perms.forEach(p => results.add(p.join('')));
    }
  }
  return [...results].sort();
}

// 全排列
function permutations(arr) {
  if (arr.length <= 1) return [arr];
  const result = [];
  for (let i = 0; i < arr.length; i++) {
    const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
    for (const perm of permutations(rest)) {
      result.push([arr[i], ...perm]);
    }
  }
  return result;
}

// 组三号码：从digits中生成所有含重复数字的3位号码
function generateZuSan(digits) {
  const results = new Set();
  for (const d1 of digits) {
    for (const d2 of digits) {
      for (const d3 of digits) {
        // 至少有两个数字相同
        if (d1 === d2 || d2 === d3 || d1 === d3) {
          results.add(`${d1}${d2}${d3}`);
        }
      }
    }
  }
  return [...results].sort();
}

// ============================================================
// 【算法锁定】横加减 / 竖加减 4列（对齐 Excel「黄金三格」体 sheet H~S 列，每 3 列合并为 1 格）
// 体 sheet 比福 sheet 多一列「试机号」，列位整体右移一位：
//   A=期数 B=试机号 C/D/E=第一/二/三位 F=和值 G=跨度
//   H/I/J=横相减  K/L/M=横相加  N/O/P=竖相减  Q/R/S=竖相加
// 横相减：|百-十|、|十-个|、|百-个|
// 横相加：(百+十)取尾、(十+个)取尾、(百+个)取尾
// 竖相减：|本期-上期|同位差（百/十/个）
// 竖相加：(本期+上期)同位取尾（百/十/个）
// 数值口径由 lotteryData.js 的 enrichData 产出的 hSub/hAdd/vSub/vAdd 提供，禁止在此重复计算
// 显示规则：与生号/连号/必出号一致，统一下移一行（首行显示自身值）；参考一/参考二/胆码三列已彻底删除 - 用户要求
// 合并规则：每组 3 个一位数连写为一个单元格（如 7,1,6 → 716），与生号/连号显示风格一致
// ============================================================
const HJS_COLS = [
  { field: 'hSub', th: '横相减', title: '横相减：|百-十| |十-个| |百-个| 三位连写' },
  { field: 'hAdd', th: '横相加', title: '横相加：(百+十) (十+个) (百+个) 取尾 三位连写' },
  { field: 'vSub', th: '竖相减', title: '竖相减：|本期百-上期百| |本期十-上期十| |本期个-上期个| 三位连写' },
  { field: 'vAdd', th: '竖相加', title: '竖相加：(本期百+上期百) (本期十+上期十) (本期个+上期个) 取尾 三位连写' },
];

// 渲染横加减/竖加减4个合并单元格；src 为空（首行无上期）或该组全 null 时显示 -
// 横相减/横相加/竖相减/竖相加 四列开关：2026-11-01 用户要求隐藏。
// 只隐藏表格展示，数据照常计算（加减号码候选池依赖横相加与横相减）；改回 true 即恢复显示
const SHOW_HJS_COLS = false;

// 生号/连号/必出号 三列开关：2026-11-04 用户要求隐藏
const SHOW_SLBC_COLS = false;

const SHOW_ADDSUB_PRO_COL = false; // 隔一用二增强列（增强93.1%，隐藏）

const SHOW_KILL150_COL = false; // 杀150注列：三套150轮转主套，错1期插遗漏并集补补60、中2期回
const SHOW_KAIJIANG_SHAHAO_COL = false; // 开奖号杀号列：上期奖号+和值各位+跨度数字池，组选转直选（不含豹子）

// 容错00 / 容错 / 前1期 列开关
const SHOW_RC10_COL = false;
const SHOW_RC_COL = false;

// 交集容错列开关：交集号码 - 容错列 - 容错10列 + 双方无容错
const SHOW_JJRONGCUO_COL = false; // 交集容错列（隐藏）

// 断组杀号列开关：断容0-11所有号码合并去重后的总注数
const SHOW_DUANZU_SHAHAO_COL = false;

// 综合列开关：1000注 - 杀150注列 - 开奖号杀号列 - 容错10列 - 容错列
const SHOW_ZONGHE_COL = true;

// 断组杀号1-2列开关：杀掉智取断组容错1到2的号码（约32注）
const SHOW_DUANZU_SHA12_COL = true;

// 分解杀号400列开关：杀掉智取分解容错值最高的400注
const SHOW_FENJIE_SHA400_COL = true;
const FENJIE_SHA400_COUNT = 400;

// 综合并集列开关：分解杀号400列与综合列的号码合并去重
const SHOW_ZONGHE_UNION_COL = true;

// 直选高倍列开关：增强93.1%∩交集号码∩交集容错∩综合，剔除容错10+容错+断组杀号
const SHOW_ZHIXUAN_GAOBEI_COL = true;

// 断组容错列开关：2026-11-04 用户要求新增（智取断组+博众断组容错2合并）

// 前1期断组列开关：采用前一期智取断组和博众断组容错1验证当期

// 前2期断组列开关：采用前2期智取断组和博众断组容错1验证当期

// 前3期断组列开关：采用前3期智取断组和博众断组容错1验证当期

// 前4期断组列开关：采用前4期智取断组和博众断组容错1验证当期

// 前5期断组列开关：采用前5期智取断组和博众断组容错1验证当期

// 前6期断组列开关：采用前6期智取断组和博众断组容错1验证当期

// 前1期列开关：2026-11-06 用户要求新增（采用前一期分解数据容错10验证当期）

// 前1期容错列开关：2026-11-06 用户要求新增（采用前一期分解数据容错0~12对称差集验证当期）

// 前2期容错列开关：2026-11-06 用户要求新增（采用前2期分解数据容错0~12对称差集验证当期）

// 前2期列开关：2026-11-06 用户要求新增（采用前2期分解数据容错10并集验证当期）

function renderHjsCells(src) {
  if (!SHOW_HJS_COLS) return [];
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
// 智取分解 / 博众分解 两列（表格最右侧，必出号列之后）——与福彩3D 同一套样式与交互
// 格宽随内容自适应（见 calcDecompBoxWidth）：数据右缘贴住框右缘、徽章贴住格右缘，
//   不留死白死灰；overflow:hidden 禁滚动、resize:none 禁缩放；
//   已锁定期号 readOnly+置灰+点击弹密码框；未锁定可编辑，onChange 即时写回 App.jsx 触发容错重算
// ============================================================
const DECOMP_COLS = [
  { kind: 'decomp', th: '智取分解', title: '智取分解：每期 20 组 5-5 分解，格式 XXXXX,XXXXX，组间换行' },
  { kind: 'bozhong', th: '博众分解', title: '博众分解：每期 20 组 5-5 分解，格式 XXXXX,XXXXX，组间换行' },
  { kind: 'duanzuZQ', th: '智取断组', title: '智取断组：每期 20 组 334 断组，格式 307,189,6245（简化）或 012/345/6789,013/245/6789,014/235/6789（完整），组间换行' },
  { kind: 'duanzuBZ', th: '博众断组', title: '博众断组：每期 20 组 334 断组，格式 307,189,6245（简化）或 012/345/6789,013/245/6789,014/235/6789（完整），组间换行' },
];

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

/** 直选高倍模块：只显示组六直选 */
function ZhiXuanGaoBeiModule({ issue, reservedNumbers = [] }) {
  // 只显示组六直选
  const zu6Numbers = reservedNumbers.filter(n => n[0] !== n[1] && n[1] !== n[2] && n[0] !== n[2]);

  const formatNumbers = (numbers) => {
    const rows = [];
    for (let i = 0; i < numbers.length; i += 10) {
      rows.push(numbers.slice(i, i + 10).join(' '));
    }
    return rows.join('\n');
  };

  return (
    <div style={{ width: '100%', flex: 1, border: '2px solid #00838f', borderRadius: 6, background: '#e0f7fa', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
      <div style={{
        padding: '6px 10px', background: '#00838f', color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 15, fontWeight: 800 }}>直选高倍</span>
          <span style={{
            fontSize: 12, fontWeight: 800, color: '#00695c',
            background: '#fff', borderRadius: 10, padding: '1px 8px', whiteSpace: 'nowrap',
          }}>
            {zu6Numbers.length} 注
          </span>
        </div>
        <span style={{ fontSize: 11, fontWeight: 600, opacity: 0.95 }}>
          {issue ? `${issue} 期` : '—'}
        </span>
      </div>
      <div style={{ padding: 8, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 6, overflowY: 'auto' }}>
        <div style={{
          fontSize: 10, fontFamily: 'Consolas,monospace', lineHeight: '14px',
          padding: 4, border: '1px solid #4dd0e1', borderRadius: 3,
          background: '#fff', color: '#00695c', whiteSpace: 'pre-wrap', wordBreak: 'break-all',
        }}>
          {formatNumbers(zu6Numbers) || '—'}
        </div>
      </div>
    </div>
  );
}

/** 保本投注模块：只显示组三直选（原始组三 + 无容错 + 豹子 + 容错1~8去掉容错1交集） */
function BaoBenTouZhuModule({ issue, reservedNumbers = [], wuRongCuoNumbers = [], baoZiNumbers = [], rongCuo1JiaoJi = [] }) {
  const [copied, setCopied] = useState(false);

  const zu3Numbers = reservedNumbers.filter(n => n[0] === n[1] || n[1] === n[2] || n[0] === n[2]);

  // 保本投注 = 原始组三 + 无容错号码(组六直选) + 豹子号码 + 容错1交集(全部)
  const baoBenNumbers = useMemo(() => {
    // 无容错号码是组六类型，直接加入不过滤
    // 豹子号码是组三类型，直接加入
    // 容错1交集全部加入，不过滤
    const allNumbers = new Set([...zu3Numbers, ...wuRongCuoNumbers, ...baoZiNumbers, ...rongCuo1JiaoJi]);
    return [...allNumbers].sort();
  }, [zu3Numbers, wuRongCuoNumbers, baoZiNumbers, rongCuo1JiaoJi]);

  const handleCopy = async () => {
    const text = baoBenNumbers.join(' ');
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
    setCopied(true);
  };

  const formatNumbers = (numbers) => {
    const rows = [];
    for (let i = 0; i < numbers.length; i += 10) {
      rows.push(numbers.slice(i, i + 10).join(' '));
    }
    return rows.join('\n');
  };

  return (
    <div style={{ width: '100%', flex: 1, border: '2px solid #c62828', borderRadius: 6, background: '#ffebee', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
      <div style={{
        padding: '6px 10px', background: '#c62828', color: '#fff',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 15, fontWeight: 800 }}>保本投注</span>
          <span style={{
            fontSize: 12, fontWeight: 800, color: '#c62828',
            background: '#fff', borderRadius: 10, padding: '1px 8px', whiteSpace: 'nowrap',
          }}>
            {baoBenNumbers.length} 注
          </span>
          {baoBenNumbers.length > 0 && (
            <button
              onClick={handleCopy}
              style={{
                fontSize: 13, fontWeight: 700, padding: '2px 10px', cursor: 'pointer',
                border: 'none', borderRadius: 4,
                background: copied
                  ? 'linear-gradient(180deg, #66bb6a 0%, #43a047 100%)'
                  : 'linear-gradient(180deg, #ffffff 0%, #e0e0e0 100%)',
                color: copied ? '#fff' : '#c62828',
                boxShadow: copied
                  ? '0 2px 4px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.3)'
                  : '0 2px 4px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.8)',
                textShadow: copied ? '0 1px 2px rgba(0,0,0,0.3)' : '0 1px 1px rgba(255,255,255,0.8)',
                lineHeight: '18px', minWidth: 44, textAlign: 'center',
              }}
            >
              {copied ? '✓' : '复制'}
            </button>
          )}
        </div>
        <span style={{ fontSize: 11, fontWeight: 600, opacity: 0.95 }}>
          {issue ? `${issue} 期` : '—'}
        </span>
      </div>
      <div style={{ padding: 8, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 6, overflowY: 'auto' }}>
        <div style={{
          fontSize: 10, fontFamily: 'Consolas,monospace', lineHeight: '14px',
          padding: 4, border: '1px solid #ef9a9a', borderRadius: 3,
          background: '#fff', color: '#c62828', whiteSpace: 'pre-wrap', wordBreak: 'break-all',
        }}>
          {formatNumbers(baoBenNumbers) || '—'}
        </div>
      </div>
    </div>
  );
}

function FullDataTable({
  data, showCount, setShowCount, trialDigits, onTrialChange,
  // 加减号码回溯200期需要完整历史（与福彩3D 保持同一接口）
  fullData,
  decompTexts = {}, bozhongTexts = {}, duanZuZQTexts = {}, duanZuBZTexts = {},
  setDecompText, setBozhongText, setDuanZuZQText, setDuanZuBZText,
  lockedDecomp, lockedBozhong, lockedDuanZuZQ, lockedDuanZuBZ,
  onRequestUnlock,
  // App.jsx 基于 baseData 算出的下期待开奖期号；分解录入框必须用它，
  // 不能用本文件预留行内部的 nextIssue（后者基于 enrichedData，测试行时会多算一期）
  nextIssue: appNextIssue,
  // 智取、博众分解按钮（从 DecompRongCuoPanel 移入）
  onDecompSubmit,
  submitFlash,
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
}) {

  const displayData = data.slice(-showCount)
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

  // 隔一用二增强：各期用其前200期的横向模式+和值候选池验证当期开奖号
  // poolData = 完整历史 + 试验行（与福彩3D 同一写法，福彩侧 data 被窗口化故需 fullData）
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
  // 杀150注：三套150轮转主套（错2转/中1回），错1期插遗漏并集补补60、中2期回
  const kill150Index = useMemo(() => buildKill150Index(poolData), [poolData]);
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

  // 计算任意期号的综合列候选池：1000注 - 杀150注列 - 开奖号杀号列 - 容错10列 - 容错列
  const computeZongHeNumbers = (issue) => {
    if (!issue) return [];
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

  // 交集号码池：智取∩博众按类型过滤（组六1~9，组三2~12）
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
    return decompAll.filter(n => {
      if (!bozhongAllSet.has(n)) return false;
      const isZu3 = n[0] === n[1] || n[1] === n[2] || n[0] === n[2];
      if (isZu3) {
        return decompZu3Set.has(n) && bozhongZu3Set.has(n);
      } else {
        return decompZu6Set.has(n) && bozhongZu6Set.has(n);
      }
    }).sort();
  };

  // 直选高倍列：增强93.1%∩交集号码∩交集容错∩综合，剔除容错10+容错+断组杀号
  const computeZhiXuanGaoBeiNumbers = (issue, index) => {
    if (!issue) return [];

    // 1. 增强93.1%列
    const addSubNumbers = index !== undefined ? getAddSubNumbersPro(poolData, index) : [];
    const addSubSet = new Set(addSubNumbers);

    // 2. 交集号码列（组六1~9，组三2~12）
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

    // 交集号码 = 智取 ∩ 博众（按类型过滤）+ 无容错号码 + 豹子号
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

    // 3. 交集容错列
    const zhuJunZhongJiangNumbers = computeZhuJunZhongJiangNumbers(issue);
    const zhuJunZhongJiangSet = new Set(zhuJunZhongJiangNumbers);

    // 4. 综合列
    const zongHeNumbers = computeZongHeNumbers(issue);
    const zongHeSet = new Set(zongHeNumbers);

    // 四列交集
    const fourWayIntersection = jiaojiNumbers.filter(n => {
      return addSubSet.has(n) && zhuJunZhongJiangSet.has(n) && zongHeSet.has(n);
    });

    // 剔除容错10列
    const decompRc10 = [];
    const bozhongRc10 = [];
    if (decompResult && decompResult.buckets && decompResult.buckets[10]) {
      decompRc10.push(...decompResult.buckets[10]);
    }
    if (bozhongResult && bozhongResult.buckets && bozhongResult.buckets[10]) {
      bozhongRc10.push(...bozhongResult.buckets[10]);
    }
    const rc10Set = new Set([...decompRc10, ...bozhongRc10]);

    // 剔除容错列（对称差集）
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
    const rongCuoUnion = [...new Set([...decompRc12, ...bozhongRc12])];
    const rongCuo = rongCuoUnion.filter(n => !rcIntersectionSet.has(n));
    const rongCuoSet = new Set(rongCuo);

    // 剔除断组杀号列
    const zqGroups = parseDuanZuGroups((duanZuZQTexts && duanZuZQTexts[issue]) || '');
    const zqResult = zqGroups.length > 0 ? computeDuanZuRongCuo(zqGroups, null) : null;
    const bzGroups = parseDuanZuGroups((duanZuBZTexts && duanZuBZTexts[issue]) || '');
    const bzResult = bzGroups.length > 0 ? computeDuanZuRongCuo(bzGroups, null) : null;
    const duanZuShahaoNumbers = new Set();
    for (let i = 0; i <= 11; i++) {
      const zqBucket = zqResult && zqResult.buckets && zqResult.buckets[i] ? zqResult.buckets[i] : [];
      const bzBucket = bzResult && bzResult.buckets && bzResult.buckets[i] ? bzResult.buckets[i] : [];
      const zqBucketSet = new Set(zqBucket);
      const intersection = bzBucket.filter(n => zqBucketSet.has(n));
      for (const n of intersection) {
        duanZuShahaoNumbers.add(n);
      }
    }

    return fourWayIntersection
      .filter(n => !rc10Set.has(n))
      .filter(n => !rongCuoSet.has(n))
      .filter(n => !duanZuShahaoNumbers.has(n))
      .sort();
  };

  // 下期直选高倍列候选池
  const tailZhiXuanGaoBeiNumbers = useMemo(() => computeZhiXuanGaoBeiNumbers(appNextIssue, poolData.length), [appNextIssue, poolData, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts]);

  // 直选高倍组六号码（排除组三，用于分解容错模块）
  const tailZhiXuanGaoBeiZuLiu = useMemo(() => {
    return tailZhiXuanGaoBeiNumbers.filter(n => n[0] !== n[1] && n[1] !== n[2] && n[0] !== n[2]);
  }, [tailZhiXuanGaoBeiNumbers]);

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

  // 投注策略新增框：保本投注号码 ∪（综合列滤除直选高倍列后，组六只留智取与博众都落在容错9以内的号码，任意一边无容错也保留；组三不参与筛选）
  const tailStrategyExtraNumbers = useMemo(() => {
    const zu3 = tailZhiXuanGaoBeiNumbers.filter(n => n[0] === n[1] || n[1] === n[2] || n[0] === n[2]);
    const baoBen = [...zu3, ...tailWuRongCuoNumbers, ...BAOZI_NUMS, ...tailRongCuo1JiaoJi];
    const gaoBeiSet = new Set(tailZhiXuanGaoBeiNumbers);
    const zongHeDiff = computeZongHeNumbers(appNextIssue).filter(n => !gaoBeiSet.has(n));
    const zqGroups = parseDecompGroups((decompTexts && decompTexts[appNextIssue]) || '');
    const bzGroups = parseDecompGroups((bozhongTexts && bozhongTexts[appNextIssue]) || '');
    const rongCuo9JiaoJi = zongHeDiff.filter(n => {
      if (n[0] === n[1] || n[1] === n[2] || n[0] === n[2]) return true;
      const digits = n.split('').map(Number);
      const zqErr = computeErrorCount(digits, zqGroups);
      const bzErr = computeErrorCount(digits, bzGroups);
      return zqErr === 0 || bzErr === 0 || (zqErr <= RONGCUO_MAX && bzErr <= RONGCUO_MAX);
    });
    return [...new Set([...baoBen, ...rongCuo9JiaoJi])].sort();
  }, [appNextIssue, poolData, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts, tailZhiXuanGaoBeiNumbers, tailWuRongCuoNumbers, tailRongCuo1JiaoJi]);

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

  // 通知父组件直选高倍组六号码变化
  useEffect(() => {
    if (onZhiXuanGaoBeiZuLiuChange) {
      onZhiXuanGaoBeiZuLiuChange(tailZhiXuanGaoBeiZuLiu);
    }
  }, [tailZhiXuanGaoBeiZuLiu, onZhiXuanGaoBeiZuLiuChange]);

  // 通知父组件投注策略新增框号码变化
  useEffect(() => {
    if (onStrategyExtraNumbersChange) {
      onStrategyExtraNumbersChange(tailStrategyExtraNumbers);
    }
  }, [tailStrategyExtraNumbers, onStrategyExtraNumbersChange]);

  // 通知父组件预留行池变化
  useEffect(() => {
    if (onReservedPoolsChange) {
      onReservedPoolsChange(tailReservedPools);
    }
  }, [tailReservedPools, onReservedPoolsChange]);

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

  // 断组容错列：智取断组容错1 ∪ 博众断组容错1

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

  // 分解杀号400列的被杀号码：智取分解容错值从高到低取满400注，容错值相同时号码小的排前
  const getFenJieSha400Numbers = (issue) => {
    const zqGroups = parseDecompGroups((decompTexts && decompTexts[issue]) || '');
    if (zqGroups.length === 0) return [];
    const buckets = computeRongCuo(zqGroups).buckets;
    const killNumbers = [];
    const maxErr = Math.max(...Object.keys(buckets).map(Number));
    for (let err = maxErr; err >= 0 && killNumbers.length < FENJIE_SHA400_COUNT; err--) {
      for (const num of buckets[err] || []) {
        if (killNumbers.length >= FENJIE_SHA400_COUNT) break;
        killNumbers.push(num);
      }
    }
    return killNumbers;
  };

  // 分解杀号400列：杀掉智取分解容错值最高的400注，✓=奖号不在杀集（杀对），✗=奖号被杀（误杀）
  const renderFenJieSha400Cell = (issue) => {
    if (!SHOW_FENJIE_SHA400_COL) return null;
    const killNumbers = getFenJieSha400Numbers(issue);
    if (killNumbers.length === 0) {
      return <td key="fenjiesha400" style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    }
    const item = displayData.find(d => d.issue === issue);
    const drawNum = item ? `${item.d1}${item.d2}${item.d3}` : null;
    const hit = drawNum ? !killNumbers.includes(drawNum) : null;
    return (
      <td key="fenjiesha400" style={{ padding: '2px 4px', background: hit ? '#e8f5e9' : (hit === false ? '#ffebee' : '#f5f5f5') }}>
        <ClickableCount count={killNumbers.length} hit={hit} numbers={killNumbers} />
      </td>
    );
  };

  // 断组杀号列：断容0-11每列交集号码合并去重后的总注数
  const renderDuanZuShahaoCell = (issue) => {
    if (!SHOW_DUANZU_SHAHAO_COL) return null;
    const zqGroups = parseDuanZuGroups((duanZuZQTexts && duanZuZQTexts[issue]) || '');
    const bzGroups = parseDuanZuGroups((duanZuBZTexts && duanZuBZTexts[issue]) || '');
    const zqResult = zqGroups.length > 0 ? computeDuanZuRongCuo(zqGroups, null) : null;
    const bzResult = bzGroups.length > 0 ? computeDuanZuRongCuo(bzGroups, null) : null;
    const allNumbers = new Set();
    for (let i = 0; i <= 11; i++) {
      const zqRong = zqResult && zqResult.buckets && zqResult.buckets[i] ? zqResult.buckets[i] : [];
      const bzRong = bzResult && bzResult.buckets && bzResult.buckets[i] ? bzResult.buckets[i] : [];
      const zqSet = new Set(zqRong);
      const intersection = bzRong.filter(n => zqSet.has(n));
      intersection.forEach(n => allNumbers.add(n));
    }
    const allNumbersArray = [...allNumbers].sort();
    if (allNumbersArray.length === 0) {
      return <td key="duanzushahao" style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    }
    const item = displayData.find(d => d.issue === issue);
    const drawNum = item ? `${item.d1}${item.d2}${item.d3}` : null;
    const hit = drawNum && allNumbersArray.includes(drawNum);
    return (
      <td key="duanzushahao" style={{ padding: '2px 4px', background: hit ? '#e8f5e9' : (hit === false ? '#ffebee' : '#f5f5f5') }}>
        {<ClickableCount count={allNumbersArray.length} hit={hit} numbers={allNumbersArray} />}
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

  // 综合并集列的号码：综合列保留的号码与分解杀号400列被杀号码合并去重，任意一列没有号码时返回空
  const mergeZongHeUnion = (zongHe, sha400) => {
    if (zongHe.length === 0 || sha400.length === 0) return [];
    return [...new Set([...zongHe, ...sha400])].sort();
  };

  // 综合并集列：分解杀号400列与综合列的号码合并去重，✓=奖号在合并后的号码内，✗=不在
  const renderZongHeUnionCell = (issue) => {
    if (!SHOW_ZONGHE_UNION_COL) return null;
    const union = mergeZongHeUnion(computeZongHeNumbers(issue), getFenJieSha400Numbers(issue));
    if (union.length === 0) {
      return <td key="zhunion" style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    }
    const item = displayData.find(d => d.issue === issue);
    const drawNum = item ? `${item.d1}${item.d2}${item.d3}` : null;
    const hit = drawNum ? union.includes(drawNum) : null;
    return (
      <td key="zhunion" style={{ padding: '2px 4px', background: hit ? '#e8f5e9' : (hit === false ? '#ffebee' : '#f5f5f5') }}>
        <ClickableCount count={union.length} hit={hit} numbers={union} />
      </td>
    );
  };

  // 直选高倍列：增强93.1%∩交集号码∩交集容错∩综合，剔除容错10+容错+断组杀号
  const renderZhiXuanGaoBeiCell = (issue, index) => {
    if (!SHOW_ZHIXUAN_GAOBEI_COL) return null;
    const filtered = computeZhiXuanGaoBeiNumbers(issue, index);

    if (filtered.length === 0) {
      return <td key="zhixuangg" style={{ color: '#999', background: '#f5f5f5' }}>-</td>;
    }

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
    for (const item of displayData) {
      if (item.d1 === undefined || item.d2 === undefined || item.d3 === undefined) continue;
      const gd = parseDecompGroups((decompTexts && decompTexts[item.issue]) || '');
      if (gd.length > 0) { const v = verifyDraw(item, gd); if (v) dm.set(item.issue, v); }
      const gb = parseDecompGroups((bozhongTexts && bozhongTexts[item.issue]) || '');
      if (gb.length > 0) { const v = verifyDraw(item, gb); if (v) bz.set(item.issue, v); }
      const gdzq = parseDuanZuGroups((duanZuZQTexts && duanZuZQTexts[item.issue]) || '');
      if (gdzq.length > 0 && gdzq[0].groups.length > 0) { const v = verifyDuanZuDraw(item, gdzq); if (v) dzq.set(item.issue, v); }
      const gdzbz = parseDuanZuGroups((duanZuBZTexts && duanZuBZTexts[item.issue]) || '');
      if (gdzbz.length > 0 && gdzbz[0].groups.length > 0) { const v = verifyDuanZuDraw(item, gdzbz); if (v) dzbz.set(item.issue, v); }
    }
    return { dm, bz, dzq, dzbz };
  }, [displayData, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts]);

  // 参与列宽计算的期号：所有数据期号（确保切换期数视图时宽度稳定）
  const decompIssues = useMemo(() => {
    const arr = data.map(i => i.issue);
    const nx = appNextIssue || (data.length ? String(Number(data[data.length - 1].issue) + 1) : null);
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
    return (
      <td key={'dc_' + kind} style={{ padding: 2, background: hasData ? '#fff' : '#e0e0e0', width: tdWidth, minWidth: tdWidth, maxWidth: tdWidth }}>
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

  // 计算所有行的直选号码
  const allZhiXuan = useMemo(() => {
    return displayData.map((item) => {
      const dm = item.danMa;
      const cx1 = item.chuXianCi1;
      const cx2 = item.chuXianCi2;
      const zs2 = item.zuSan2;
      const zs1 = item.zuSan1;

      let numbers = [];
      // 胆码 × 出现次1
      if (dm.length > 0 && cx1.length > 0) numbers.push(...generateDirect(dm, cx1));
      // 胆码 × 出现次2
      if (dm.length > 0 && cx2.length > 0) numbers.push(...generateDirect(dm, cx2));
      // 胆码 × 组三2
      if (dm.length > 0 && zs2.length > 0) numbers.push(...generateDirect(dm, zs2));
      // 组三1 组三号码
      if (zs1.length > 0) numbers.push(...generateZuSan(zs1));

      // 去重
      const unique = [...new Set(numbers)].sort();
      return unique;
    });
  }, [displayData]);

  // 号码组一: 胆码取1或2 × 胆码组1取1或2 × 0-9取1 = 3位直选
  const allHaoMaZu1 = useMemo(() => {
    const allDigits = [0,1,2,3,4,5,6,7,8,9];
    return displayData.map((item) => {
      const dmz1 = item.chuXianCi1.filter(d => !item.danMa.includes(d));
      const results = new Set();
      // 胆码取1 + 胆码组1取1 + 0-9取1
      for (const a of combinations(item.danMa, 1)) {
        for (const b of combinations(dmz1, 1)) {
          for (const c of combinations(allDigits, 1)) {
            const digits = [...a, ...b, ...c];
            permutations(digits).forEach(p => results.add(p.join('')));
          }
        }
      }
      // 胆码取2 + 胆码组1取1 + 0-9取0 -> 不符合(0-9必须取1个)
      // 胆码取1 + 胆码组1取2 + 0-9取0 -> 不符合
      return [...results].sort();
    });
  }, [displayData]);

  // 号码组二: 胆码取1或2 × 胆码组2取1或2 × 0-9取1 = 3位直选
  const allHaoMaZu2 = useMemo(() => {
    const allDigits = [0,1,2,3,4,5,6,7,8,9];
    return displayData.map((item) => {
      const dmz2 = item.chuXianCi2.filter(d => !item.danMa.includes(d));
      const results = new Set();
      // 胆码取1 + 胆码组2取1 + 0-9取1
      for (const a of combinations(item.danMa, 1)) {
        for (const b of combinations(dmz2, 1)) {
          for (const c of combinations(allDigits, 1)) {
            const digits = [...a, ...b, ...c];
            permutations(digits).forEach(p => results.add(p.join('')));
          }
        }
      }
      return [...results].sort();
    });
  }, [displayData]);

  // 号码组三: 胆码取1 × 组三2取1 × 0-9取1 = 3位直选（全排列去重，再筛选组三）
  const allHaoMaZu3 = useMemo(() => {
    const allDigits = [0,1,2,3,4,5,6,7,8,9];
    return displayData.map((item) => {
      const results = new Set();
      for (const a of combinations(item.danMa, 1)) {
        for (const b of combinations(item.zuSan2, 1)) {
          for (const c of combinations(allDigits, 1)) {
            const digits = [...a, ...b, ...c];
            permutations(digits).forEach(p => {
              const num = p.join('');
              // 筛选组三：至少有两个数字相同
              if (p[0] === p[1] || p[1] === p[2] || p[0] === p[2]) {
                results.add(num);
              }
            });
          }
        }
      }
      return [...results].sort();
    });
  }, [displayData]);

  // 号码组四: 胆码中选3个数字（可重复），生成所有3位直选，不区分豹子/组三/组六
  const allHaoMaZu4 = useMemo(() => {
    return displayData.map((item) => {
      const results = new Set();
      for (const d1 of item.danMa) {
        for (const d2 of item.danMa) {
          for (const d3 of item.danMa) {
            results.add(`${d1}${d2}${d3}`);
          }
        }
      }
      return [...results].sort();
    });
  }, [displayData]);

  // 号码组五: 组三1中选3个数字（可重复），生成所有3位直选，再筛选组三号码
  const allHaoMaZu5 = useMemo(() => {
    return displayData.map((item) => {
      const results = new Set();
      for (const d1 of item.zuSan1) {
        for (const d2 of item.zuSan1) {
          for (const d3 of item.zuSan1) {
            const num = `${d1}${d2}${d3}`;
            // 筛选组三：至少有两个数字相同
            if (d1 === d2 || d2 === d3 || d1 === d3) {
              results.add(num);
            }
          }
        }
      }
      return [...results].sort();
    });
  }, [displayData]);

  // 计算命中下期开奖号的号码
  const allHits = useMemo(() => {
    const hitSet = new Set();
    displayData.forEach((item, idx) => {
      const nextItem = idx < displayData.length - 1 ? displayData[idx + 1] : null;
      if (!nextItem) return;
      const target = `${nextItem.d1}${nextItem.d2}${nextItem.d3}`;
      allZhiXuan[idx].forEach(num => {
        if (num === target) hitSet.add(num);
      });
    });
    return [...hitSet].sort();
  }, [displayData, allZhiXuan]);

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
        <div style={{ flex: 'none', padding: '4px 0', textAlign: 'center', fontSize: 12, fontWeight: 800, color: '#2980b9', borderBottom: '1px solid #eee' }}>排列三</div>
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

  return (
    <div>
      <div className="card">
        {/* 卡片标题区与福彩3D一致：无标题文字，期数下拉左对齐，补齐最近500期/1000期 */}
        <div className="card-title" style={{ display: 'flex', justifyContent: 'flex-start', alignItems: 'center' }}>
          <select value={showCount} onChange={e => setShowCount(+e.target.value)}
            style={{ background: 'var(--bg-table)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 4, padding: '4px 8px' }}>
            <option value={10}>最近10期</option>
            <option value={20}>最近20期</option>
            <option value={30}>最近30期</option>
            <option value={50}>最近50期</option>
            <option value={100}>最近100期</option>
            <option value={500}>最近500期</option>
            <option value={1000}>最近1000期</option>
            <option value={data.length}>全部</option>
          </select>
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
                {SHOW_KILL150_COL && <th title="主套=三套150轮转：现冠军(聚类K3热百5十3)/增强补集并开奖号杀号/遗漏并集补集，均冷序删补至固定150注，连错2期转下一套，中1期回第一套；主套错1期插遗漏并集补集补至60注，中2期回主套；✓=奖号不在杀集(杀对)，✗=奖号被杀(误杀)；回测7341期88.50%连错3双错43均129.9注">杀150注</th>}
                {SHOW_KAIJIANG_SHAHAO_COL && <th title="上期开奖号三位+和值各位+跨度组成数字池，池内组六组三展开直选（不含豹子）作本期杀号；✓=奖号不在杀集(杀对)，✗=奖号被杀(误杀)">开奖号杀号</th>}
                {SHOW_RC10_COL && <th title="智取分解容错10 ∪ 博众分解容错10（包含组三）；✓=在池内，✗=不在池内">容错10</th>}
                {SHOW_RC_COL && <th title="(智取∪博众)−(智取∩博众)=对称差集；✓=在池内，✗=不在池内">容错</th>}
                {SHOW_DUANZU_SHAHAO_COL && <th title="断容0-11所有号码合并去重后的总注数；✓=在池内，✗=不在池内">断组杀号</th>}
                {SHOW_DUANZU_SHA12_COL && <th title="杀掉智取断组容错1到2的号码（约32注）；✓=奖号不在杀集(杀对)，✗=奖号被杀(误杀)">断组杀号1-2</th>}
                {SHOW_FENJIE_SHA400_COL && <th title="杀掉智取分解容错值最高的400注；✓=奖号不在杀集(杀对)，✗=奖号被杀(误杀)">分解杀号400</th>}
                {SHOW_ZONGHE_COL && <th title="1000注滤除杀150注列+开奖号杀号列+容错10列+容错列（综合）；✓=在池内，✗=不在池内">综合</th>}
                {SHOW_ZONGHE_UNION_COL && <th title="分解杀号400列的400注与综合列的号码合并去重；✓=奖号在合并后的号码内，✗=不在">综合并集</th>}
                {SHOW_ZHIXUAN_GAOBEI_COL && <th title="增强93.1%∩交集号码∩交集容错∩综合，剔除容错10+容错+断组杀号；✓=在池内，✗=不在池内">直选高倍</th>}
                {/* 参考一/参考二/胆码三列表头已彻底删除 - 用户要求 */}
                {/* 智取分解 / 博众分解 两列（表格最右侧，与福彩3D 同位置逻辑） */}
                {DECOMP_COLS.map(c => (
                  <th key={'dcTh_' + c.kind} title={c.title}
                    style={{ borderBottom: `3px solid ${c.kind === 'decomp' ? '#f9a825' : '#43a047'}` }}>
                    {c.th}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {displayData.map((item, idx) => {
                // 组三：百十个中有任意两个相同
                const isZuSan = item.d1 === item.d2 || item.d2 === item.d3 || item.d1 === item.d3;
                const digitStyle = isZuSan ? { color: 'red', fontWeight: 700, fontSize: 20 } : { color: '#000', fontSize: 20 };
                // 预测列下移一行：用上一期数据作为当期预测
                // 【显示规则对齐福彩3D】prevData 第一行回退到自身（不再全显示 -）；prevItem 仅供和值/跨度重复比较
                const prevData = idx > 0 ? displayData[idx - 1] : (prevOfFirstDisplay || item); // 首行取完整数据中的上一期
                const prevItem = idx > 0 ? displayData[idx - 1] : null;
                const nextItem = idx < displayData.length - 1 ? displayData[idx + 1] : null;
                // 和值/跨度显示当期实际数据，与前后一期比较重复则蓝色
                const sumColor = ((prevItem && item.sum === prevItem.sum) || (nextItem && item.sum === nextItem.sum)) ? '#3498db' : '#000';
                const spanColor = ((prevItem && item.span === prevItem.span) || (nextItem && item.span === nextItem.span)) ? '#3498db' : '#000';
                // 预测列验证：用当期开奖号验证上一期预测
                const curDigits = new Set([item.d1, item.d2, item.d3]);
                // 生号/连号命中判定：与福彩3D 同一套三态规则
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
                // 预测数据源统一为 prevData（第一行取自身），与福彩3D 一致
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
                  {/* 横加减/竖加减 - 下移一行（数据源 prevData，与福彩3D 同一规则） */}
                  {renderHjsCells(prevData)}
                  {/* 生号 - 下移一行，命中三态高亮（与福彩3D 一致） */}
                  {SHOW_SLBC_COLS && (
                    <td style={{ ...shengHaoStyle }}>
                      {shengHaoDigits.length > 0 ? shengHaoDigits.join('') : '-'}
                    </td>
                  )}
                  {/* 连号 - 下移一行，命中三态高亮（与福彩3D 一致） */}
                  {SHOW_SLBC_COLS && (
                    <td style={{ ...lianHaoStyle }}>
                      {lianHaoDigits.length > 0 ? lianHaoDigits.join('') : '-'}
                    </td>
                  )}
                  {/* 必出号 - 下移一行 */}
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
                  {/* 开奖号杀号：上期奖号+和值各位+跨度数字池组选转直选 */}
                  {renderKjShaHaoCell(item.issue)}
                  {/* 容错10：智取分解容错10 ∪ 博众分解容错10 */}
                  {SHOW_RC10_COL && renderRongCuo10Cell(item.issue)}
                  {/* 容错：对称差集 */}
                  {SHOW_RC_COL && renderRongCuoCell(item.issue)}
                  {/* 断组杀号：断容0-11所有号码合并去重后的总注数 */}
                  {SHOW_DUANZU_SHAHAO_COL && renderDuanZuShahaoCell(item.issue)}
                  {/* 综合：1000注 - 杀150注列 - 开奖号杀号列 - 容错10列 - 容错列 */}
                  {/* 断组杀号1-2：杀掉智取断组容错1到2的号码，✓=杀对，✗=误杀 */}
                  {SHOW_DUANZU_SHA12_COL && renderDuanZuSha12Cell(item.issue)}
                  {SHOW_FENJIE_SHA400_COL && renderFenJieSha400Cell(item.issue)}
                  {SHOW_ZONGHE_COL && renderZongHeCell(item.issue)}
                  {SHOW_ZONGHE_UNION_COL && renderZongHeUnionCell(item.issue)}
                  {/* 直选高倍：增强93.1%∩交集号码∩交集容错∩综合，剔除容错10+容错+断组杀号 */}
                  {SHOW_ZHIXUAN_GAOBEI_COL && renderZhiXuanGaoBeiCell(item.issue, issueIndexMap.get(item.issue))}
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
                  {/* 参考一/参考二/胆码三列单元格已彻底删除 - 用户要求 */}
                  {/* 智取分解 / 博众分解：按期号匹配展示对应 20 组分解参数（与福彩3D 一致） */}
                  {DECOMP_COLS.map(c => renderDecompCell(c.kind, item.issue, c.title))}
                </tr>
                );
              })}
              {/* 下期预留行 */}
              {(() => {
                const lastItem = data[data.length - 1];
                const nextIssue = String(Number(lastItem.issue) + 1);
                const isSynced = data.some(d => d.issue === nextIssue);
                // 下期预留行的预测数据 = 最后一期的数据
                const predLast = lastItem;
                const predMustOut = predLast ? predLast.mustOutNums.filter(v => v !== -1) : [];
                return (
                <tr style={{ background: '#f0f8ff' }}>
                  <td className="issue" style={{ color: isSynced ? '#000' : '#e74c3c', fontWeight: 700 }}>{'20' + nextIssue}</td>
                  {/* 预留行占位单元格样式对齐福彩3D：百位保留浅蓝底，十/个/和值/跨度为加粗黑字 */}
                  <td style={{ background: '#e8f4fd' }}>-</td>
                  <td style={{ fontWeight: 700, color: '#000' }}>-</td>
                  <td style={{ fontWeight: 700, color: '#000' }}>-</td>
                  <td style={{ fontWeight: 700, color: '#000' }}>-</td>
                  <td style={{ fontWeight: 700, color: '#000' }}>-</td>
                  {/* 横加减/竖加减 - 预留行显示最后一期算出的值（与生号/连号/必出号一致） */}
                  {renderHjsCells(predLast)}
                  {/* 生号 - 最后一期预测 */}
                  {SHOW_SLBC_COLS && (
                    <td style={{ color: '#fff', fontWeight: 600, background: '#1e8449' }}>
                      {predLast && predLast.shenghao.filter(v => v !== -1).length > 0 ? predLast.shenghao.filter(v => v !== -1).join('') : '-'}
                    </td>
                  )}
                  {/* 连号 */}
                  {SHOW_SLBC_COLS && (
                    <td style={{ color: '#fff', background: '#1e8449' }}>
                      {predLast && predLast.lianhao.filter(v => v !== -1).length > 0 ? predLast.lianhao.filter(v => v !== -1).join('') : '-'}
                    </td>
                  )}
                  {/* 必出号 */}
                  {SHOW_SLBC_COLS && (
                    <td style={{ color: '#fff', fontWeight: 600, background: '#1e8449' }}>
                      {predMustOut.length > 0 ? predMustOut.join('') : '-'}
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
                    const filtered = computeZhuJunZhongJiangNumbers(nextIssue);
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
                  {/* 开奖号杀号 - 预留行：下期杀集注数（尚未开奖，无对错） */}
                  {SHOW_KAIJIANG_SHAHAO_COL && (
                    <td key="kjshahaoNext" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                      <ClickableCount count={tailKjShaHaoNumbers.length} hit={null} numbers={tailKjShaHaoNumbers} color="#1b5e20" />
                    </td>
                  )}
                  {/* 容错10 - 预留行：用下一期分解数据计算容错10注数 */}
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
                  {/* 容错 - 预留行：用下一期分解数据计算对称差集注数 */}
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
                  {/* 参考一/参考二/胆码三列预留行占位已彻底删除 - 用户要求 */}
                  {/* 断组杀号 - 预留行：下期断容0-11每列交集号码合并去重后的总注数 */}
                  {SHOW_DUANZU_SHAHAO_COL && (() => {
                    const zqGroups = parseDuanZuGroups((duanZuZQTexts && duanZuZQTexts[appNextIssue]) || '');
                    const zqResult = zqGroups.length > 0 ? computeDuanZuRongCuo(zqGroups, null) : null;
                    const bzGroups = parseDuanZuGroups((duanZuBZTexts && duanZuBZTexts[appNextIssue]) || '');
                    const bzResult = bzGroups.length > 0 ? computeDuanZuRongCuo(bzGroups, null) : null;
                    const allNumbers = new Set();
                    for (let i = 0; i <= 11; i++) {
                      const zqRong = zqResult && zqResult.buckets && zqResult.buckets[i] ? zqResult.buckets[i] : [];
                      const bzRong = bzResult && bzResult.buckets && bzResult.buckets[i] ? bzResult.buckets[i] : [];
                      const zqSet = new Set(zqRong);
                      const intersection = bzRong.filter(n => zqSet.has(n));
                      intersection.forEach(n => allNumbers.add(n));
                    }
                    const allNumbersArray = [...allNumbers].sort();
                    return (
                      <td key="duanzushahaoNext" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                        {<ClickableCount count={allNumbersArray.length} hit={null} numbers={allNumbersArray} color="#1b5e20" />}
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
                  {/* 分解杀号400 - 预留行：下期智取分解容错值最高的400注被杀号码（尚未开奖，无对错） */}
                  {SHOW_FENJIE_SHA400_COL && (() => {
                    const killNumbers = getFenJieSha400Numbers(appNextIssue);
                    return (
                      <td key="fenjiesha400Next" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                        <ClickableCount count={killNumbers.length} hit={null} numbers={killNumbers} color="#1b5e20" />
                      </td>
                    );
                  })()}
                  {/* 综合 - 预留行：下期综合注数（尚未开奖，无对错） */}
                  {SHOW_ZONGHE_COL && (() => {
                    const filtered = computeZongHeNumbers(nextIssue);
                    return (
                      <td key="zhNext" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                        {<ClickableCount count={filtered.length} hit={null} numbers={filtered} color="#1b5e20" />}
                      </td>
                    );
                  })()}
                  {/* 综合并集 - 预留行：下期综合列号码与分解杀号400列号码合并去重后的注数（尚未开奖，无对错） */}
                  {SHOW_ZONGHE_UNION_COL && (() => {
                    const union = mergeZongHeUnion(computeZongHeNumbers(nextIssue), getFenJieSha400Numbers(appNextIssue));
                    return (
                      <td key="zhunionNext" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                        {union.length > 0 ? <ClickableCount count={union.length} hit={null} numbers={union} color="#1b5e20" /> : <span style={{ color: '#999' }}>-</span>}
                      </td>
                    );
                  })()}
                  {/* 直选高倍 - 预留行：下期直选高倍注数（尚未开奖，无对错） */}
                  {SHOW_ZHIXUAN_GAOBEI_COL && (() => {
                    const filtered = computeZhiXuanGaoBeiNumbers(appNextIssue, poolData.length);
                    return (
                      <td key="zhixuanggNext" style={{ padding: '2px 4px', background: '#f0f8ff' }}>
                        {<ClickableCount count={filtered.length} hit={null} numbers={filtered} color="#1b5e20" />}
                      </td>
                    );
                  })()}
                  {/* 智取分解 / 博众分解 - 预留行：下期分解条件录入框（点按钮后锁定，密码解锁再编辑） */}
                  {DECOMP_COLS.map(c => renderDecompCell(c.kind, appNextIssue || nextIssue, c.title))}
                </tr>
                );
              })()}
            </tbody>
          </table>
        </div>
        {/* 右侧面板：直选高倍 + 保本投注（两个独立模块）+ 智取博众分解按钮 */}
        <div style={{ flex: 1, minWidth: 280, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ flex: '1 1 0', minHeight: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <ZhiXuanGaoBeiModule issue={selfPickIssue} reservedNumbers={tailZhiXuanGaoBeiNumbers.filter(n => !tailRongCuo1JiaoJi.includes(n))} />
            <BaoBenTouZhuModule
              issue={selfPickIssue}
              reservedNumbers={tailZhiXuanGaoBeiNumbers}
              wuRongCuoNumbers={tailWuRongCuoNumbers}
              baoZiNumbers={['000', '111', '222', '333', '444', '555', '666', '777', '888', '999']}
              rongCuo1JiaoJi={tailRongCuo1JiaoJi}
            />
          </div>
          <button
            onClick={onDecompSubmit}
            title="保存智取/博众下期分解数据，容错结果自动重算"
            style={{
              width: '100%', padding: '10px 22px', fontSize: 16, fontWeight: 800, cursor: 'pointer',
              border: '2px solid #f57f17', borderRadius: 6, background: '#f9a825', color: '#fff',
              transform: submitFlash ? 'scale(1.02)' : 'scale(1)',
              boxShadow: submitFlash ? '0 0 20px rgba(249,168,37,0.8)' : 'none',
              transition: 'transform 0.15s, box-shadow 0.15s',
            }}
          >
            智取、博众分解
          </button>
          <a
            href="https://lotto.sina.cn/video/tcopen/index.d.html?type=tc"
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: 'block', width: '100%', padding: '10px 22px', fontSize: 16, fontWeight: 800,
              textAlign: 'center', textDecoration: 'none', cursor: 'pointer',
              border: '2px solid #1976d2', borderRadius: 6, background: '#1976d2', color: '#fff',
              boxSizing: 'border-box',
            }}
          >
            开奖直播
          </a>
        </div>
        </div>
      </div>
    </div>
  )
}

export default FullDataTable
