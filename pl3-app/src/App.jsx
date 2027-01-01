import { useState, useMemo, useEffect, useCallback, useRef } from 'react'
import { lotteryData as staticLotteryData, enrichData } from './data/lotteryDataOptimized.js'
import decompositionData from './data/decompositionData.json'
import bozhongData from './data/bozhongData.json'
import { parseDecompGroups, computeRongCuo } from './utils/decompRongCuo.js'
import { nextIssueOf, prevIssueOf } from './utils/issueRoll.js'
import { getAddSubNumbersPro } from './utils/addSubPool.js'
import { buildKill150Index } from './utils/kill150.js'
import { computeMergeKillNumbers } from './utils/mergeKill.js'
import FullDataTable, { parsePickNumbers, expandZuxuanToZhixuan } from './components/FullDataTable.jsx'
import DecompRongCuo09Module, { RongCuoJiaoJi09Module, JiaoJi6DuanZu8Module, DuanZu119Module, FenJieYuDuanZuModule, ShaHaoChaJiModule, ShaiLogicModule } from './components/DecompRongCuo09Module.jsx'
import FamilyTreeModule from './components/FamilyTreeModule.jsx'
import DecompRongCuoPanel from './components/DecompRongCuoPanel.jsx'
import ResearchView from './components/ResearchView.jsx'
import GaoBeiPage from './components/GaoBeiPage.jsx'
import { loadFromGist, saveToGist, setGistToken, getGistToken, clearGistToken, testGistToken } from './utils/gistSync.js'

// ============================================================
// 分解 JSON 基线归一化（与福彩3D 同一套逻辑）
// decompositionData.json / bozhongData.json 中每期的值是「20 个字符串组成的数组」
// 必须在模块加载时归一化一次：
//   1）避免对数组调 .trim() 导致 App 崩溃白屏
//   2）makeTextSetter 用 baseline 比对区分「用户改动」与「JSON 原始值」
function normalizeTexts(obj) {
  const out = {};
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    out[k] = Array.isArray(v) ? v.join('\n') : (typeof v === 'string' ? v : '');
  }
  return out;
}
const DECOMP_BASE = normalizeTexts(decompositionData);
const BOZHONG_BASE = normalizeTexts(bozhongData);

// ============================================================
// 【数据开关】与福彩3D 同一开关机制、同一当前取值：true = 智取/博众两列全表空白（对齐福彩3D 现状）；
//   改为 false 则显示 JSON 预载数据。JSON 文件始终保留在磁盘未删改（无损开关）
// ============================================================
const DECOMP_BLANK = true;
const DECOMP_BASELINE = DECOMP_BLANK ? {} : DECOMP_BASE;
const BOZHONG_BASELINE = DECOMP_BLANK ? {} : BOZHONG_BASE;

function App({ forceView } = {}) {
  const [extraData, setExtraData] = useState([])
  const [syncStatus, setSyncStatus] = useState('')
  const [lastAutoCheck, setLastAutoCheck] = useState('') // 自动轮询最近检查时间
  const [trialDigits, setTrialDigits] = useState([null, null, null])
  const [showCount, setShowCount] = useState(10)

  // ============================================================
  // 智取分解 / 博众分解：编辑框内容 + 锁定状态 + 密码解锁（与福彩3D 同一套逻辑）
  // 键名前缀 pl3_ 以与福彩3D 的 3d_ 隔离
  // 【密码保护已解除】2026-11-06 起所有分解编辑框无密码保护，全部可编辑
  // ============================================================
  const DECOMP_PWD = '000000';
  const safeSetItem = (key, value) => { try { localStorage.setItem(key, value); } catch { /* 配额超限时静默 */ } };
  const loadOverrides = (key) => {
    try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : {}; } catch { return {}; }
  };
  const loadLockSet = (key) => {
    try { const s = localStorage.getItem(key); return new Set(s ? JSON.parse(s) : []); } catch { return new Set(); }
  };

  const [decompTexts, setDecompTextsState] = useState(() => {
    const overrides = loadOverrides('pl3_decompTexts');
    console.log('[初始化] 从localStorage加载decompTexts, 期号:', Object.keys(overrides).join(','), '数据:', JSON.stringify(overrides).substring(0, 100));
    return normalizeTexts({ ...DECOMP_BASELINE, ...overrides });
  });
  const [bozhongTexts, setBozhongTextsState] = useState(() => normalizeTexts({ ...BOZHONG_BASELINE, ...loadOverrides('pl3_bozhongTexts') }));
  const [lajiTexts, setLajiTextsState] = useState(() => normalizeTexts({ ...loadOverrides('pl3_lajiTexts') }));
  const [duanZuZQTexts, setDuanZuZQTextsState] = useState(() => normalizeTexts({ ...loadOverrides('pl3_duanZuZQTexts') }));
  const [duanZuBZTexts, setDuanZuBZTextsState] = useState(() => normalizeTexts({ ...loadOverrides('pl3_duanZuBZTexts') }));
  // 密码保护已解除：强制清空所有锁定状态
  const emptyLockSet = useMemo(() => new Set(), []);
  const [lockedDecomp, setLockedDecompState] = useState(emptyLockSet);
  const [lockedBozhong, setLockedBozhongState] = useState(emptyLockSet);
  const [lockedLaji, setLockedLajiState] = useState(emptyLockSet);
  const [lockedDuanZuZQ, setLockedDuanZuZQState] = useState(emptyLockSet);
  const [lockedDuanZuBZ, setLockedDuanZuBZState] = useState(emptyLockSet);
  // 启动时清除 localStorage 中的历史锁定数据
  useEffect(() => {
    safeSetItem('pl3_lockedDecomp', '[]');
    safeSetItem('pl3_lockedBozhong', '[]');
    safeSetItem('pl3_lockedLaji', '[]');
    safeSetItem('pl3_lockedDuanZuZQ', '[]');
    safeSetItem('pl3_lockedDuanZuBZ', '[]');
  }, []);
  // 密码弹窗已禁用：保留状态但不再使用
  const [pwdDialog, setPwdDialog] = useState(false);
  const [pwdTarget, setPwdTarget] = useState(null); // { kind: 'decomp'|'bozhong', issue }
  const [pwdInput, setPwdInput] = useState('');
  const [pwdError, setPwdError] = useState('');
  const [gistDialog, setGistDialog] = useState(false);
  const [gistTokenInput, setGistTokenInput] = useState(getGistToken());
  const [gistSyncStatus, setGistSyncStatus] = useState('');
  const [submitFlash, setSubmitFlash] = useState(false);
  const [gistTesting, setGistTesting] = useState(false);
  const [gistTestResult, setGistTestResult] = useState('');

  // 写入某期分解文本：立即持久化到 localStorage
  // 使用 ref 追踪最新值，避免 useCallback 依赖状态导致函数引用变化
  const decompTextsRef = useRef(decompTexts);
  const bozhongTextsRef = useRef(bozhongTexts);
  const lajiTextsRef = useRef(lajiTexts);
  const duanZuZQTextsRef = useRef(duanZuZQTexts);
  const duanZuBZTextsRef = useRef(duanZuBZTexts);
  decompTextsRef.current = decompTexts;
  bozhongTextsRef.current = bozhongTexts;
  lajiTextsRef.current = lajiTexts;
  duanZuZQTextsRef.current = duanZuZQTexts;
  duanZuBZTextsRef.current = duanZuBZTexts;

  const setDecompText = useCallback((issue, val) => {
    console.log('[setDecompText] 保存数据! issue:', issue, 'val长度:', val?.length);
    setDecompTextsState(prev => {
      const next = { ...prev, [issue]: val };
      safeSetItem('pl3_decompTexts', JSON.stringify(next));
      console.log('[setDecompText] 已写入localStorage, 键: pl3_decompTexts, 数据期号:', Object.keys(next).join(','));
      if (getGistToken()) {
        const gistData = {
          decompTexts: next,
          bozhongTexts: bozhongTextsRef.current,
          lajiTexts: lajiTextsRef.current,
          duanZuZQTexts: duanZuZQTextsRef.current,
          duanZuBZTexts: duanZuBZTextsRef.current,
        };
        saveToGist(gistData).then(ok => {
          if (ok) { setGistSyncStatus('✅ 已同步到云端'); setTimeout(() => setGistSyncStatus(''), 2000); }
        });
      }
      return next;
    });
  }, []);

  const setBozhongText = useCallback((issue, val) => {
    setBozhongTextsState(prev => {
      const next = { ...prev, [issue]: val };
      safeSetItem('pl3_bozhongTexts', JSON.stringify(next));
      if (getGistToken()) {
        const gistData = {
          decompTexts: decompTextsRef.current,
          bozhongTexts: next,
          lajiTexts: lajiTextsRef.current,
          duanZuZQTexts: duanZuZQTextsRef.current,
          duanZuBZTexts: duanZuBZTextsRef.current,
        };
        saveToGist(gistData).then(ok => {
          if (ok) { setGistSyncStatus('✅ 已同步到云端'); setTimeout(() => setGistSyncStatus(''), 2000); }
        });
      }
      return next;
    });
  }, []);

  const setLajiText = useCallback((issue, val) => {
    setLajiTextsState(prev => {
      const next = { ...prev, [issue]: val };
      safeSetItem('pl3_lajiTexts', JSON.stringify(next));
      if (getGistToken()) {
        const gistData = {
          decompTexts: decompTextsRef.current,
          bozhongTexts: bozhongTextsRef.current,
          lajiTexts: next,
          duanZuZQTexts: duanZuZQTextsRef.current,
          duanZuBZTexts: duanZuBZTextsRef.current,
        };
        saveToGist(gistData).then(ok => {
          if (ok) { setGistSyncStatus('✅ 已同步到云端'); setTimeout(() => setGistSyncStatus(''), 2000); }
        });
      }
      return next;
    });
  }, []);

  const setDuanZuZQText = useCallback((issue, val) => {
    setDuanZuZQTextsState(prev => {
      const next = { ...prev, [issue]: val };
      safeSetItem('pl3_duanZuZQTexts', JSON.stringify(next));
      if (getGistToken()) {
        const gistData = {
          decompTexts: decompTextsRef.current,
          bozhongTexts: bozhongTextsRef.current,
          lajiTexts: lajiTextsRef.current,
          duanZuZQTexts: next,
          duanZuBZTexts: duanZuBZTextsRef.current,
        };
        saveToGist(gistData).then(ok => {
          if (ok) { setGistSyncStatus('✅ 已同步到云端'); setTimeout(() => setGistSyncStatus(''), 2000); }
        });
      }
      return next;
    });
  }, []);

  const setDuanZuBZText = useCallback((issue, val) => {
    setDuanZuBZTextsState(prev => {
      const next = { ...prev, [issue]: val };
      safeSetItem('pl3_duanZuBZTexts', JSON.stringify(next));
      if (getGistToken()) {
        const gistData = {
          decompTexts: decompTextsRef.current,
          bozhongTexts: bozhongTextsRef.current,
          lajiTexts: lajiTextsRef.current,
          duanZuZQTexts: duanZuZQTextsRef.current,
          duanZuBZTexts: next,
        };
        saveToGist(gistData).then(ok => {
          if (ok) { setGistSyncStatus('✅ 已同步到云端'); setTimeout(() => setGistSyncStatus(''), 2000); }
        });
      }
      return next;
    });
  }, []);

  // 高倍运算表用户输入：键为「期号|列名」，localStorage 键 pl3_gaobeiEdits（仅存非空项），配置 Gist 时同步保存 gaobeiEdits.json
  const [gaobeiEdits, setGaobeiEditsState] = useState(() => loadOverrides('pl3_gaobeiEdits'));
  // 防抖上传：逐键 PATCH 同一 Gist 易 409 冲突丢最后一次值，停键1.2秒后批量上传
  const gaobeiGistTimer = useRef(null);
  const setGaobeiEdit = useCallback((key, val) => {
    if (!key) return;
    setGaobeiEditsState(prev => {
      const has = !!(val && val.trim());
      if (has && prev[key] === val) return prev;
      if (!has && !(key in prev)) return prev;
      const next = { ...prev };
      if (has) next[key] = val; else delete next[key];
      safeSetItem('pl3_gaobeiEdits', JSON.stringify(next));
      if (getGistToken()) {
        clearTimeout(gaobeiGistTimer.current);
        gaobeiGistTimer.current = setTimeout(() => {
          saveToGist({ gaobeiEdits: next }).then(ok => {
            if (ok) { setGistSyncStatus('✅ 已同步到云端'); setTimeout(() => setGistSyncStatus(''), 2000); }
          });
        }, 1200);
      }
      return next;
    });
  }, []);

  // 自选号码：按「最新未开奖期」存储，键 pl3_selfPick（仅存非空期）
  // 这是右侧「直选大底」框，同时也是分解容错与直选高倍/保本投注的号码源
  const [selfPickTexts, setSelfPickTextsState] = useState(() => loadOverrides('pl3_selfPick'));
  const makeIssueTextSetter = (setState, storageKey) => (issue, val) => {
    if (!issue) return;
    setState(prev => {
      const has = !!(val && val.trim());
      // 值未变化时返回原对象，避免 setState 触发重渲染形成死循环
      if (has && prev[issue] === val) return prev;
      if (!has && !(issue in prev)) return prev;
      const next = { ...prev };
      if (has) next[issue] = val; else delete next[issue];
      safeSetItem(storageKey, JSON.stringify(next));
      return next;
    });
  };
  const setSelfPickText = useCallback(makeIssueTextSetter(setSelfPickTextsState, 'pl3_selfPick'), []);

  // 右侧「精选」框：填组选号码，独立存储；展开成直选后从大底剔出并并入保本投注，同时从分解容错候选集里剔除
  const [selfPickJxTexts, setSelfPickJxTextsState] = useState(() => loadOverrides('pl3_selfPickJx'));
  const setSelfPickJxText = useCallback(makeIssueTextSetter(setSelfPickJxTextsState, 'pl3_selfPickJx'), []);

  // 直选高倍（手动录入模式，作为分解号码池）
  const [zhiXuanGaoBeiTexts, setZhiXuanGaoBeiTextsState] = useState(() => loadOverrides('pl3_zhiXuanGaoBei'));
  const setZhiXuanGaoBeiText = useCallback(makeIssueTextSetter(setZhiXuanGaoBeiTextsState, 'pl3_zhiXuanGaoBei'), []);

  const makeLockSetter = (setState, storageKey) => (val) => {
    setState(prev => {
      const next = typeof val === 'function' ? val(prev) : val;
      safeSetItem(storageKey, JSON.stringify([...next]));
      return next;
    });
  };
  const setLockedDecomp = makeLockSetter(setLockedDecompState, 'pl3_lockedDecomp');
  const setLockedBozhong = makeLockSetter(setLockedBozhongState, 'pl3_lockedBozhong');
  const setLockedLaji = makeLockSetter(setLockedLajiState, 'pl3_lockedLaji');
  const setLockedDuanZuZQ = makeLockSetter(setLockedDuanZuZQState, 'pl3_lockedDuanZuZQ');
  const setLockedDuanZuBZ = makeLockSetter(setLockedDuanZuBZState, 'pl3_lockedDuanZuBZ');

  // 密码保护已解除：requestUnlock 不再弹出密码框
  const requestUnlock = (kind, issue) => {
    // 无操作 - 密码保护已解除
  };
  // 密码校验已禁用
  const submitPwd = () => {
    setPwdDialog(false);
    setPwdTarget(null);
    setPwdInput('');
    setPwdError('');
  };

  // 获取静态数据中最大期号
  const lastStaticIssue = staticLotteryData[staticLotteryData.length - 1].issue // 如 '26192'

  // 合并静态数据和新数据（去重 + 过滤未开奖无效行 + 按期号升序排序）
  // ============================================================
  // 【算法锁定】baseData 数据合并、去重、排序
  // 数据源 pl32_desc.txt 为倒序（最新期在前），extraData 可能倒序/乱序/含重复/含未开奖NaN行
  // 规则：staticLotteryData + extraData 合并后
  //   1) 过滤未开奖无效行（期号或 d1/d2/d3 为 NaN 则丢弃）
  //   2) 按期号去重（Map 保留首条，静态数据优先）
  //   3) 按期号升序排序 Number(a.issue) - Number(b.issue)
  // 禁止：直接拼接不排序，否则倒序新数据会导致尾部期号错乱、下期预留行期号重复
  // ============================================================
  const baseData = useMemo(() => {
    const allItems = [...staticLotteryData, ...extraData]
    const issueMap = new Map()
    for (const item of allItems) {
      if (isNaN(Number(item.issue)) || isNaN(item.d1) || isNaN(item.d2) || isNaN(item.d3)) continue
      if (!issueMap.has(item.issue)) issueMap.set(item.issue, item)
    }
    return [...issueMap.values()].sort((a, b) => Number(a.issue) - Number(b.issue))
  }, [extraData])

  // 试验数据行：输入三位数字后追加到数据末尾，重新计算所有衍生列
  const enrichedData = useMemo(() => {
    const [d1, d2, d3] = trialDigits
    if (d1 === null || d2 === null || d3 === null) {
      return enrichData(baseData)
    }
    const lastIssue = baseData[baseData.length - 1].issue
    const nextIssue = nextIssueOf(lastIssue)
    const trialRow = { issue: nextIssue, d1: Number(d1), d2: Number(d2), d3: Number(d3) }
    return enrichData([...baseData, trialRow])
  }, [baseData, trialDigits])

  // 加减号码（前200期 横相加∪横相减）下期预留行候选池。
  // poolData 与 FullDataTable 内同一构造：完整历史 + 试验行（试验行只存在于窗口化的 enrichedData 末尾）
  const addSubPoolData = useMemo(() => {
    const known = new Set(baseData.map(d => d.issue));
    const extra = enrichedData.filter(d => !known.has(d.issue));
    return extra.length ? [...baseData, ...extra] : baseData;
  }, [baseData, enrichedData]);

  const addSubTailPool = useMemo(
    () => new Set(getAddSubNumbersPro(addSubPoolData, addSubPoolData.length)),
    [addSubPoolData]
  );

  // ============================================================
  // 分解容错目标期 / 候选集 / 结果 / 往期验证（与福彩3D 同一套逻辑）
  // ============================================================
  const nextIssue = baseData.length > 0 ? nextIssueOf(baseData[baseData.length - 1].issue) : '';
  // 前1期口径跨年进位：27001 的前1期是上一年末期（如26365），不是 27000
  const prevOfNext = prevIssueOf(nextIssue, baseData);

  // 分解容错目标期固定为下期预留行，与表格预留行同源；未录入即无分解条件，
  // 不回退旧期数据（历史踩坑：回退导致表格预留行空、容错模块却用旧期分解出结果）
  const decompIssue = nextIssue;
  const bozhongIssue = nextIssue;

  // ============================================================
  // 【跨年幽灵期号键迁移】期号=两位年份+三位序号，元旦序号归零（如26356的下一期是27001）。
  // 年末最后一期当晚，预留行显示"加1"猜出的幽灵期号（如26357），用户当晚录入的
  // 分解/博众/断组等条件全挂在幽灵键下；新年首期真实数据同步后键对不上，
  // 该期筛选列与历史验证全部落空。这里用 localStorage 记录上次见到的最后一期，
  // 发现年份跳变时把幽灵键下文本迁到新年首期键（幽灵键有内容且目标键为空才迁，不覆盖），
  // 线上（数据文件更新后刷新页面）与本机（点同步后立即）两种时序都生效。与福彩3D同一套逻辑。
  // ============================================================
  const lastIssueNow = baseData.length > 0 ? String(baseData[baseData.length - 1].issue) : '';
  useEffect(() => {
    if (!lastIssueNow) return;
    const cur = lastIssueNow;
    let prevLast = null;
    try { prevLast = localStorage.getItem('pl3_lastSeenIssue'); } catch { /* 忽略 */ }
    if (prevLast === cur) return;
    const prevYear = prevLast ? Number(prevLast.slice(0, 2)) : NaN;
    if (!prevLast || Number(cur.slice(0, 2)) <= prevYear) {
      // 年内正常加1或首次记录：只记下最新最后一期
      try { localStorage.setItem('pl3_lastSeenIssue', cur); } catch { /* 忽略 */ }
      return;
    }
    const ghost = String(Number(prevLast) + 1);
    const target = baseData
      .map(d => String(d.issue))
      .filter(i => Number(i.slice(0, 2)) > prevYear)
      .sort((a, b) => Number(a) - Number(b))[0];
    if (!target) {
      try { localStorage.setItem('pl3_lastSeenIssue', cur); } catch { /* 忽略 */ }
      return;
    }
    // 以 localStorage 为共享事实源先同步迁移，再把结果同步进 React 状态：
    // 多个页签同时开着时，谁先触发谁完成迁移，不存在"标记被消费但内容没迁"的竞态
    let migratedAny = false;
    const migrateStore = (storageKey, setState) => {
      let raw = {};
      try { raw = JSON.parse(localStorage.getItem(storageKey) || '{}'); } catch { raw = {}; }
      const v = raw[ghost];
      if (typeof v !== 'string' || !v.trim()) return;
      const nextRaw = { ...raw };
      delete nextRaw[ghost];
      if (!(typeof raw[target] === 'string' && raw[target].trim())) {
        nextRaw[target] = v; // 目标键已有用户内容时不覆盖
        migratedAny = true;
      }
      safeSetItem(storageKey, JSON.stringify(nextRaw));
      setState(prev => {
        const n = { ...prev };
        delete n[ghost];
        if (nextRaw[target] !== undefined) n[target] = nextRaw[target];
        return n;
      });
    };
    migrateStore('pl3_decompTexts', setDecompTextsState);
    migrateStore('pl3_bozhongTexts', setBozhongTextsState);
    migrateStore('pl3_lajiTexts', setLajiTextsState);
    migrateStore('pl3_duanZuZQTexts', setDuanZuZQTextsState);
    migrateStore('pl3_duanZuBZTexts', setDuanZuBZTextsState);
    migrateStore('pl3_selfPick', setSelfPickTextsState);
    migrateStore('pl3_selfPickJx', setSelfPickJxTextsState);
    migrateStore('pl3_zhiXuanGaoBei', setZhiXuanGaoBeiTextsState);
    // 高倍运算表键为「期号|列名」，按前缀迁移
    (() => {
      let raw = {};
      try { raw = JSON.parse(localStorage.getItem('pl3_gaobeiEdits') || '{}'); } catch { raw = {}; }
      const prefix = ghost + '|';
      const keys = Object.keys(raw).filter(k => k.indexOf(prefix) === 0);
      if (keys.length === 0) return;
      const nextRaw = { ...raw };
      keys.forEach(k => {
        const nk = target + '|' + k.slice(prefix.length);
        if (nextRaw[nk] === undefined && typeof nextRaw[k] === 'string' && nextRaw[k].trim()) {
          nextRaw[nk] = nextRaw[k];
          migratedAny = true;
        }
        delete nextRaw[k];
      });
      safeSetItem('pl3_gaobeiEdits', JSON.stringify(nextRaw));
      setGaobeiEditsState(prev => {
        const n = { ...prev };
        let touched = false;
        keys.forEach(k => {
          if (k in n) { delete n[k]; touched = true; }
          const nk = target + '|' + k.slice(prefix.length);
          if (n[nk] === undefined && nextRaw[nk] !== undefined) { n[nk] = nextRaw[nk]; touched = true; }
        });
        return touched ? n : prev;
      });
    })();
    try { localStorage.setItem('pl3_lastSeenIssue', cur); } catch { /* 忽略 */ }
    // 迁移后向云端补推一次备份（等React重渲染后通过ref读最新值）
    if (migratedAny && getGistToken()) {
      setTimeout(() => {
        saveToGist({
          decompTexts: decompTextsRef.current,
          bozhongTexts: bozhongTextsRef.current,
          lajiTexts: lajiTextsRef.current,
          duanZuZQTexts: duanZuZQTextsRef.current,
          duanZuBZTexts: duanZuBZTextsRef.current,
        });
        try {
          const g = JSON.parse(localStorage.getItem('pl3_gaobeiEdits') || '{}');
          if (Object.keys(g).length > 0) saveToGist({ gaobeiEdits: g });
        } catch { /* 忽略 */ }
      }, 500);
    }
  }, [lastIssueNow, baseData]);

  // 直选高倍组六号码（从 FullDataTable 计算结果中获取，排除组三）
  const [zhiXuanGaoBeiZuLiu, setZhiXuanGaoBeiZuLiu] = useState([]);
  const handleZhiXuanGaoBeiZuLiuChange = useCallback((numbers) => {
    setZhiXuanGaoBeiZuLiu(numbers);
  }, []);

  // 投注策略新增框号码（保本投注 ∪ 综合滤直选高倍后仅组六按两边容错9交集筛选、组三不筛选，从 FullDataTable 计算结果中获取）
  const [strategyExtraNumbers, setStrategyExtraNumbers] = useState([]);
  const handleStrategyExtraNumbersChange = useCallback((numbers) => {
    setStrategyExtraNumbers(numbers);
  }, []);

  // 首页我的号码交集模块：交集号码与综合列预留行池
  const [reservedPools, setReservedPools] = useState({ jiaoji: [], zonghe: [], sishaiZu6: [] });
  const handleReservedPoolsChange = useCallback((pools) => {
    setReservedPools(pools);
  }, []);

  // 候选集 = 直选高倍模块号码池（列号码组六剔容错1交集与无容错）
  const decompResult = useMemo(
    () => computeRongCuo(parseDecompGroups(decompTexts[decompIssue] || ''), zhiXuanGaoBeiZuLiu),
    [decompTexts, decompIssue, zhiXuanGaoBeiZuLiu]
  );
  const bozhongResult = useMemo(
    () => computeRongCuo(parseDecompGroups(bozhongTexts[bozhongIssue] || ''), zhiXuanGaoBeiZuLiu),
    [bozhongTexts, bozhongIssue, zhiXuanGaoBeiZuLiu]
  );

  // 研究页合并杀号当期（下期）杀号号码：面板各组号码按期号对应剔除
  const mergeKill150Index = useMemo(() => buildKill150Index(baseData), [baseData]);
  const mergeKillNumbers = useMemo(
    () => computeMergeKillNumbers(baseData, baseData.length, decompIssue, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts, mergeKill150Index),
    [baseData, decompIssue, decompTexts, bozhongTexts, duanZuZQTexts, duanZuBZTexts, mergeKill150Index],
  );

  // 分解出的「无容错」号码 = 智取无容错 ∪ 博众无容错（本期容错交集的无容错必然含于其中），
  // 供右侧「保本投注」框并入
  const wuRongCuoNumbers = useMemo(() => {
    const s = new Set();
    if (decompResult && decompResult.valid) for (const n of decompResult.none.numbers) s.add(n);
    if (bozhongResult && bozhongResult.valid) for (const n of bozhongResult.none.numbers) s.add(n);
    return [...s];
  }, [decompResult, bozhongResult]);


  // 启动时从后端加载分解数据（跨浏览器/电脑同步）
  useEffect(() => {
    // 本地开发服务器（GitHub Pages 静态托管无后端，404 为正常）
    fetch('/api/load-decomp').then(r => r.json()).then(data => {
      if (!data.success) return;
      const merge = (base, remote) => normalizeTexts({ ...base, ...remote });
      if (data.decompTexts && Object.keys(data.decompTexts).length > 0) {
        const merged = merge(DECOMP_BASELINE, data.decompTexts);
        setDecompTextsState(merged);
        safeSetItem('pl3_decompTexts', JSON.stringify(merged));
      }
      if (data.bozhongTexts && Object.keys(data.bozhongTexts).length > 0) {
        const merged = merge(BOZHONG_BASELINE, data.bozhongTexts);
        setBozhongTextsState(merged);
        safeSetItem('pl3_bozhongTexts', JSON.stringify(merged));
      }
      if (data.lajiTexts && Object.keys(data.lajiTexts).length > 0) {
        const merged = merge({}, data.lajiTexts);
        setLajiTextsState(merged);
        safeSetItem('pl3_lajiTexts', JSON.stringify(merged));
      }
      if (data.duanZuZQTexts && Object.keys(data.duanZuZQTexts).length > 0) {
        const merged = merge({}, data.duanZuZQTexts);
        setDuanZuZQTextsState(merged);
        safeSetItem('pl3_duanZuZQTexts', JSON.stringify(merged));
      }
      if (data.duanZuBZTexts && Object.keys(data.duanZuBZTexts).length > 0) {
        const merged = merge({}, data.duanZuBZTexts);
        setDuanZuBZTextsState(merged);
        safeSetItem('pl3_duanZuBZTexts', JSON.stringify(merged));
      }
    }).catch(() => { /* 静态托管无后端 API，忽略 */ });
    // GitHub Gist（跨设备，静态托管也可用）—— 云端数据为准，直接覆盖本地
    console.log('[Gist] 初始化同步，检查 token...');
    console.log('[Gist] Token:', getGistToken() ? '✓ 已配置' : '✗ 未配置');
    loadFromGist().then(data => {
      console.log('[Gist] 加载结果:', data ? '✓ 成功' : '✗ 失败或无数据');
      if (!data) return;
      console.log('[Gist] 云端数据:', {
        decompTexts: data.decompTexts ? Object.keys(data.decompTexts).length + ' 期' : '无',
        bozhongTexts: data.bozhongTexts ? Object.keys(data.bozhongTexts).length + ' 期' : '无',
        lajiTexts: data.lajiTexts ? Object.keys(data.lajiTexts).length + ' 期' : '无',
        duanZuZQTexts: data.duanZuZQTexts ? Object.keys(data.duanZuZQTexts).length + ' 期' : '无',
        duanZuBZTexts: data.duanZuBZTexts ? Object.keys(data.duanZuBZTexts).length + ' 期' : '无'
      });
      if (data.decompTexts && Object.keys(data.decompTexts).length > 0) {
        setDecompTextsState(prev => {
          const merged = { ...prev, ...data.decompTexts };
          safeSetItem('pl3_decompTexts', JSON.stringify(merged));
          return merged;
        });
        // 锁定云端同步过来的数据行
        setLockedDecomp(prev => {
          const next = new Set(prev);
          Object.keys(data.decompTexts).forEach(i => next.add(i));
          safeSetItem('pl3_lockedDecomp', JSON.stringify([...next]));
          return next;
        });
        console.log('[Gist] ✓ 智取分解数据已同步到本地并锁定');
      }
      if (data.bozhongTexts && Object.keys(data.bozhongTexts).length > 0) {
        setBozhongTextsState(prev => {
          const merged = { ...prev, ...data.bozhongTexts };
          safeSetItem('pl3_bozhongTexts', JSON.stringify(merged));
          return merged;
        });
        // 锁定云端同步过来的数据行
        setLockedBozhong(prev => {
          const next = new Set(prev);
          Object.keys(data.bozhongTexts).forEach(i => next.add(i));
          safeSetItem('pl3_lockedBozhong', JSON.stringify([...next]));
          return next;
        });
        console.log('[Gist] ✓ 博众分解数据已同步到本地并锁定');
      }
      if (data.lajiTexts && Object.keys(data.lajiTexts).length > 0) {
        setLajiTextsState(prev => {
          const merged = { ...prev, ...data.lajiTexts };
          safeSetItem('pl3_lajiTexts', JSON.stringify(merged));
          return merged;
        });
        setLockedLaji(prev => {
          const next = new Set(prev);
          Object.keys(data.lajiTexts).forEach(i => next.add(i));
          safeSetItem('pl3_lockedLaji', JSON.stringify([...next]));
          return next;
        });
        console.log('[Gist] ✓ 垃圾复式数据已同步到本地并锁定');
      }
      if (data.duanZuZQTexts && Object.keys(data.duanZuZQTexts).length > 0) {
        setDuanZuZQTextsState(prev => {
          const merged = { ...prev, ...data.duanZuZQTexts };
          safeSetItem('pl3_duanZuZQTexts', JSON.stringify(merged));
          return merged;
        });
        setLockedDuanZuZQ(prev => {
          const next = new Set(prev);
          Object.keys(data.duanZuZQTexts).forEach(i => {
            if (!prev.has(i)) next.add(i);
          });
          safeSetItem('pl3_lockedDuanZuZQ', JSON.stringify([...next]));
          return next;
        });
        console.log('[Gist] ✓ 智取断组数据已同步到本地');
      }
      if (data.duanZuBZTexts && Object.keys(data.duanZuBZTexts).length > 0) {
        setDuanZuBZTextsState(prev => {
          const merged = { ...prev, ...data.duanZuBZTexts };
          safeSetItem('pl3_duanZuBZTexts', JSON.stringify(merged));
          return merged;
        });
        setLockedDuanZuBZ(prev => {
          const next = new Set(prev);
          Object.keys(data.duanZuBZTexts).forEach(i => {
            if (!prev.has(i)) next.add(i);
          });
          safeSetItem('pl3_lockedDuanZuBZ', JSON.stringify([...next]));
          return next;
        });
        console.log('[Gist] ✓ 博众断组数据已同步到本地');
      }
      if (data.gaobeiEdits && Object.keys(data.gaobeiEdits).length > 0) {
        setGaobeiEditsState(prev => {
          // 本机已填值优先：云端可能是限流失败的旧值，远程优先会回滚本机新输入
          const merged = { ...data.gaobeiEdits, ...prev };
          safeSetItem('pl3_gaobeiEdits', JSON.stringify(merged));
          console.log('[Gist] ✓ 高倍输入数据已合并');
          return merged;
        });
      }
    }).catch(err => {
      console.error('[Gist] 同步出错:', err);
    });
  }, []);

  // 锁定所有往期数据行（需要密码才能编辑）
  useEffect(() => {
    if (baseData.length === 0) return;
    const allIssues = baseData.map(d => d.issue);
    setLockedDecomp(prev => {
      const next = new Set(prev);
      allIssues.forEach(i => next.add(i));
      if (next.size === prev.size) return prev;
      safeSetItem('pl3_lockedDecomp', JSON.stringify([...next]));
      return next;
    });
    setLockedBozhong(prev => {
      const next = new Set(prev);
      allIssues.forEach(i => next.add(i));
      if (next.size === prev.size) return prev;
      safeSetItem('pl3_lockedBozhong', JSON.stringify([...next]));
      return next;
    });
  }, [baseData]);

  // 「智取、博众分解」按钮：锁定下期 + 保存分解数据到后端 + Gist
  const onDecompSubmit = async () => {
    if (!nextIssue) return;
    setLockedDecomp(prev => { const n = new Set(prev).add(nextIssue); safeSetItem('pl3_lockedDecomp', JSON.stringify([...n])); return n; });
    setLockedBozhong(prev => { const n = new Set(prev).add(nextIssue); safeSetItem('pl3_lockedBozhong', JSON.stringify([...n])); return n; });
    setLockedLaji(prev => { const n = new Set(prev).add(nextIssue); safeSetItem('pl3_lockedLaji', JSON.stringify([...n])); return n; });
    setLockedDuanZuZQ(prev => { const n = new Set(prev).add(nextIssue); safeSetItem('pl3_lockedDuanZuZQ', JSON.stringify([...n])); return n; });
    setLockedDuanZuBZ(prev => { const n = new Set(prev).add(nextIssue); safeSetItem('pl3_lockedDuanZuBZ', JSON.stringify([...n])); return n; });
    fetch('/api/save-decomp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decompTexts, bozhongTexts, lajiTexts, duanZuZQTexts, duanZuBZTexts })
    }).catch(() => {});

    // 明显的操作反馈动画
    setSubmitFlash(true);
    setTimeout(() => setSubmitFlash(false), 600);

    if (getGistToken()) {
      const cloudData = await loadFromGist();
      let mergedD = { ...decompTexts };
      let mergedB = { ...bozhongTexts };
      let mergedL = { ...lajiTexts };
      let mergedDZQ = { ...duanZuZQTexts };
      let mergedDZB = { ...duanZuBZTexts };
      if (cloudData) {
        if (cloudData.decompTexts) mergedD = { ...mergedD, ...cloudData.decompTexts };
        if (cloudData.bozhongTexts) mergedB = { ...mergedB, ...cloudData.bozhongTexts };
        if (cloudData.lajiTexts) mergedL = { ...mergedL, ...cloudData.lajiTexts };
        if (cloudData.duanZuZQTexts) mergedDZQ = { ...mergedDZQ, ...cloudData.duanZuZQTexts };
        if (cloudData.duanZuBZTexts) mergedDZB = { ...mergedDZB, ...cloudData.duanZuBZTexts };
      }
      const ok = await saveToGist({ decompTexts: mergedD, bozhongTexts: mergedB, lajiTexts: mergedL, duanZuZQTexts: mergedDZQ, duanZuBZTexts: mergedDZB });
      setGistSyncStatus(ok ? '✅ Gist 同步成功' : '❌ Gist 同步失败');
      setTimeout(() => setGistSyncStatus(''), 3000);
    }
  };

  // 将API返回的7位期号(2026193)转为5位格式(26193)
  const convertIssue = (code) => {
    // 2026193 -> 26193, 2025001 -> 25001
    if (code.length === 7 && code.startsWith('20')) {
      return code.substring(2)
    }
    return code
  }

  // ============================================================
  // 【托管兼容】静态托管环境判定（GitHub Pages 等纯静态空间）
  // 静态空间既没有 /api/lottery 代理，也没有 /api/save-draws 写文件能力，运行时同步必然失败；
  // 此环境下跳过运行时同步，开奖数据改由仓库定时任务（.github/workflows/sync-draws.yml）
  // 更新 lotteryData.js 后重新发布，数据延续性由仓库保证，算法与显示逻辑零改动
  // 本地 dev（vite 代理可用）与 Electron（window.lotteryAPI 存在）行为完全不变
  // ============================================================
  const IS_STATIC_HOST = import.meta.env.PROD && !window.lotteryAPI;

  // 只拉取静态数据中还没有的新期数
  // silent=true 时为自动轮询静默模式：无新数据/失败不刷新状态提示
  // 返回值：true=发现并同步了新数据，false=无新数据或失败
  const fetchLatest = useCallback(async (silent = false) => {
    if (IS_STATIC_HOST) {
      if (!silent) setSyncStatus('静态托管：开奖数据由 GitHub 定时任务同步更新');
      return false;
    }
    if (!silent) setSyncStatus('正在同步...')
    try {
      let latest = []
      if (window.lotteryAPI) {
        latest = await window.lotteryAPI.fetchLatest(5)
      } else {
        // 乐彩网数据源：TXT格式，每行空格分隔，字段：期号 日期 百位 十位 个位 ...
        const res = await fetch('/api/lottery?name=pl3&issueCount=10&_t=' + Date.now(), { cache: 'no-store' })
        const text = await res.text()
        const lines = text.trim().split('\n').filter(l => l.trim())
        latest = lines.slice(0, 10).map(line => {
          const parts = line.trim().split(/\s+/)
          // 期号格式：2026214 -> 26214
          const issue = parts[0].length === 7 && parts[0].startsWith('20') ? parts[0].substring(2) : parts[0]
          return { issue, d1: Number(parts[2]), d2: Number(parts[3]), d3: Number(parts[4]) }
        })
      }
      if (latest.length > 0) {
        // 数据源为倒序，必须过滤无效行并按期号升序排序，否则 extraData/持久化文件尾部期号错乱
        const newItems = latest
          .filter(d => !isNaN(Number(d.issue)) && !isNaN(d.d1) && !isNaN(d.d2) && !isNaN(d.d3))
          .filter(d => Number(d.issue) > Number(lastStaticIssue))
          .sort((a, b) => Number(a.issue) - Number(b.issue))
        if (newItems.length > 0) {
          setExtraData(newItems)
          if (silent) setLastAutoCheck(new Date().toLocaleTimeString('zh-CN', { hour12: false }))
          setSyncStatus(`${silent ? '【自动】' : ''}已同步 ${newItems.length} 期新数据（${newItems.map(d => d.issue).join(',')}）`)
          // 自动保存到文件
          fetch('/api/save-draws', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ draws: newItems })
          }).then(r => r.json()).then(result => {
            if (result.success) {
              setSyncStatus(prev => prev + ` | 已自动保存${result.saved}期到文件`)
            } else {
              setSyncStatus(prev => prev + ` | 保存失败: ${result.message}`)
            }
          }).catch(() => {
            setSyncStatus(prev => prev + ' | 保存请求失败')
          })
          return true
        } else {
          if (!silent) setSyncStatus('数据已是最新')
          else setLastAutoCheck(new Date().toLocaleTimeString('zh-CN', { hour12: false }))
        }
      } else {
        if (!silent) setSyncStatus('同步失败，请检查网络')
      }
    } catch (err) {
      if (!silent) setSyncStatus('同步出错: ' + err.message)
    }
    return false
  }, [lastStaticIssue])

  const syncedTodayRef = useRef(false); // 当日窗口内是否已同步到新数据
  useEffect(() => {
    // 页面加载时先补同步一次（覆盖窗口期关闭页面的缺口）；若发现新数据则标记当期已完成
    if (IS_STATIC_HOST) return; // 静态托管无运行时同步能力
    fetchLatest().then(foundNew => { if (foundNew) syncedTodayRef.current = true; })
  }, [fetchLatest])

  // ============================================================
  // 【算法锁定】自动同步窗口机制：开奖前启动，同步到新数据后停止
  // 排列三每天21:25开奖，同步窗口 21:00~23:59
  // 窗口内：每60秒静默检查；成功同步新开奖数据后当日停止轮询
  // 窗口外：重置标记，等下期开奖前（次日窗口）再继续，以此类推
  // 禁止：删除窗口判断；窗口外轮询请求API；同步成功后继续轮询
  // ============================================================
  const SYNC_WINDOW = { startH: 21, startM: 0, endH: 23, endM: 59 };
  const fetchLatestRef = useRef(fetchLatest)
  useEffect(() => { fetchLatestRef.current = fetchLatest }, [fetchLatest])
  useEffect(() => {
    if (IS_STATIC_HOST) return; // 静态托管：不启动轮询，数据由仓库定时任务更新
    const inWindow = () => {
      const now = new Date();
      const cur = now.getHours() * 60 + now.getMinutes();
      return cur >= SYNC_WINDOW.startH * 60 + SYNC_WINDOW.startM && cur <= SYNC_WINDOW.endH * 60 + SYNC_WINDOW.endM;
    };
    const timer = setInterval(() => {
      if (!inWindow()) {
        syncedTodayRef.current = false; // 窗口外：重置标记，等待下一期窗口
        return;
      }
      if (syncedTodayRef.current) return; // 当期开奖数据已同步完成，停止运行
      fetchLatestRef.current(true).then(foundNew => {
        if (foundNew) syncedTodayRef.current = true;
      });
    }, 60000)
    return () => clearInterval(timer)
  }, [])

  // 清空分解数据（智取 + 博众 + 垃圾复式 + 断组）
  const clearDecompData = () => {
    const pwd = prompt('请输入密码：');
    if (pwd !== '265047') { alert('密码错误'); return; }
    if (!confirm('确定要清空所有智取分解、博众分解、垃圾复式、智取断组和博众断组数据吗？此操作不可恢复。')) return;
    setDecompTextsState({});
    setBozhongTextsState({});
    setLajiTextsState({});
    setDuanZuZQTextsState({});
    setDuanZuBZTextsState({});
    setLockedDecomp(new Set());
    setLockedBozhong(new Set());
    setLockedLaji(new Set());
    setLockedDuanZuZQ(new Set());
    setLockedDuanZuBZ(new Set());
    safeSetItem('pl3_decompTexts', '{}');
    safeSetItem('pl3_bozhongTexts', '{}');
    safeSetItem('pl3_lajiTexts', '{}');
    safeSetItem('pl3_duanZuZQTexts', '{}');
    safeSetItem('pl3_duanZuBZTexts', '{}');
    safeSetItem('pl3_lockedDecomp', '[]');
    safeSetItem('pl3_lockedBozhong', '[]');
    safeSetItem('pl3_lockedLaji', '[]');
    safeSetItem('pl3_lockedDuanZuZQ', '[]');
    safeSetItem('pl3_lockedDuanZuBZ', '[]');
    if (getGistToken()) {
      saveToGist({ decompTexts: {}, bozhongTexts: {}, lajiTexts: {}, duanZuZQTexts: {}, duanZuBZTexts: {} }).then(ok => {
        setGistSyncStatus(ok ? '✅ 已清空并同步到云端' : ' 清空失败');
        setTimeout(() => setGistSyncStatus(''), 3000);
      });
    }
  };

  // 首页半区 iframe 专用视图：只渲染投注策略模块；表格隐藏挂载以保留号码计算链
  const viewParam = forceView || new URLSearchParams(window.location.search).get('view');
  const strategyOnly = viewParam === 'strategy';
  const zongheOnly = viewParam === 'zonghe100';
  const researchOnly = viewParam === 'yanjiu';
  // 复刻页（?view=tablepage）：布局/内容/逻辑与福彩3D复刻页一致，数据用排列三自己的
  const tablePageOnly = viewParam === 'tablepage';
  const [vpWidth, setVpWidth] = useState(window.innerWidth);
  useEffect(() => {
    const onResize = () => setVpWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const replicaZoom = Math.min(1.15, Math.max(0.62, vpWidth / 1500));
  // Gist同步：验证Token后合并云端与本地分解/断组/垃圾复式并上传；无Token打开设置对话框（首页与高倍页按钮共用）
  const handleGistSyncClick = async () => {
    const token = getGistToken();
    console.log('[Gist 按钮] 点击同步，Token:', token ? '✓' : '✗');
    if (token) {
      setGistTesting(true);
      setGistSyncStatus('正在同步...');
      const test = await testGistToken(token);
      console.log('[Gist 按钮] Token 验证:', test.ok ? '✓' : '✗', test.error || '');
      if (!test.ok) {
        setGistSyncStatus(' Token 无效');
        setGistTesting(false);
        setTimeout(() => setGistSyncStatus(''), 3000);
        return;
      }
      const data = await loadFromGist();
      console.log('[Gist 按钮] 云端数据:', data ? '✓' : '✗');
      let mergedD = { ...decompTexts };
      let mergedB = { ...bozhongTexts };
      let mergedL = { ...lajiTexts };
      let mergedDZQ = { ...duanZuZQTexts };
      let mergedDZB = { ...duanZuBZTexts };
      let mergedG = { ...gaobeiEdits };
      if (data) {
        if (data.decompTexts && Object.keys(data.decompTexts).length > 0) {
          mergedD = { ...mergedD, ...data.decompTexts };
          console.log('[Gist 按钮] 合并智取分解:', Object.keys(data.decompTexts).length, '期');
          setDecompTextsState(prev => { const m = { ...prev, ...data.decompTexts }; safeSetItem('pl3_decompTexts', JSON.stringify(m)); return m; });
        }
        if (data.bozhongTexts && Object.keys(data.bozhongTexts).length > 0) {
          mergedB = { ...mergedB, ...data.bozhongTexts };
          console.log('[Gist 按钮] 合并博众分解:', Object.keys(data.bozhongTexts).length, '期');
          setBozhongTextsState(prev => { const m = { ...prev, ...data.bozhongTexts }; safeSetItem('pl3_bozhongTexts', JSON.stringify(m)); return m; });
        }
        if (data.lajiTexts && Object.keys(data.lajiTexts).length > 0) {
          mergedL = { ...mergedL, ...data.lajiTexts };
          console.log('[Gist 按钮] 合并垃圾复式:', Object.keys(data.lajiTexts).length, '期');
          setLajiTextsState(prev => { const m = { ...prev, ...data.lajiTexts }; safeSetItem('pl3_lajiTexts', JSON.stringify(m)); return m; });
        }
        if (data.duanZuZQTexts && Object.keys(data.duanZuZQTexts).length > 0) {
          mergedDZQ = { ...mergedDZQ, ...data.duanZuZQTexts };
          console.log('[Gist 按钮] 合并智取断组:', Object.keys(data.duanZuZQTexts).length, '期');
          setDuanZuZQTextsState(prev => { const m = { ...prev, ...data.duanZuZQTexts }; safeSetItem('pl3_duanZuZQTexts', JSON.stringify(m)); return m; });
        }
        if (data.duanZuBZTexts && Object.keys(data.duanZuBZTexts).length > 0) {
          mergedDZB = { ...mergedDZB, ...data.duanZuBZTexts };
          console.log('[Gist 按钮] 合并博众断组:', Object.keys(data.duanZuBZTexts).length, '期');
          setDuanZuBZTextsState(prev => { const m = { ...prev, ...data.duanZuBZTexts }; safeSetItem('pl3_duanZuBZTexts', JSON.stringify(m)); return m; });
        }
        if (data.gaobeiEdits && Object.keys(data.gaobeiEdits).length > 0) {
          mergedG = { ...data.gaobeiEdits, ...mergedG };
          console.log('[Gist 按钮] 合并高倍输入:', Object.keys(data.gaobeiEdits).length, '项');
          setGaobeiEditsState(prev => { const m = { ...data.gaobeiEdits, ...prev }; safeSetItem('pl3_gaobeiEdits', JSON.stringify(m)); return m; });
        }
      }
      console.log('[Gist 按钮] 准备上传到云端，智取:', Object.keys(mergedD).length, '期，博众:', Object.keys(mergedB).length, '期，垃圾复式:', Object.keys(mergedL).length, '期，智取断组:', Object.keys(mergedDZQ).length, '期，博众断组:', Object.keys(mergedDZB).length, '期，高倍输入:', Object.keys(mergedG).length, '项');
      const ok = await saveToGist({ decompTexts: mergedD, bozhongTexts: mergedB, lajiTexts: mergedL, duanZuZQTexts: mergedDZQ, duanZuBZTexts: mergedDZB, gaobeiEdits: mergedG });
      console.log('[Gist 按钮] 上传结果:', ok ? '✓ 成功' : '✗ 失败');
      setGistSyncStatus(ok ? '✅ 同步完成' : '❌ 同步失败');
      setGistTesting(false);
      setTimeout(() => setGistSyncStatus(''), 3000);
    } else {
      setGistTokenInput('');
      setGistDialog(true);
    }
  };

  // 高倍运算表独立页：?view=gaobei
  const gaobeiOnly = viewParam === 'gaobei';
  // 研究页/复刻页标签标题：书签取名自页面标题，设置后书签名与标签一致
  const viewDocTitle = researchOnly ? '排三研究' : (tablePageOnly ? '排三复刻' : '排列三数据页');
  useEffect(() => {
    if (!viewDocTitle) return undefined;
    const prev = document.title;
    document.title = viewDocTitle;
    return () => { document.title = prev; };
  }, [viewDocTitle]);
  const embedded = IS_STATIC_HOST && window.top !== window.self;
  const tableNode = (
    <FullDataTable
      zonghe100Only={zongheOnly}
      forceShowAll={tablePageOnly}
      data={enrichedData}
      fullData={baseData}
      showCount={showCount}
      setShowCount={setShowCount}
      trialDigits={trialDigits}
      onTrialChange={setTrialDigits}
      decompTexts={decompTexts}
      bozhongTexts={bozhongTexts}
      duanZuZQTexts={duanZuZQTexts}
      duanZuBZTexts={duanZuBZTexts}
      setDecompText={setDecompText}
      setBozhongText={setBozhongText}
      setDuanZuZQText={setDuanZuZQText}
      setDuanZuBZText={setDuanZuBZText}
      lockedDecomp={lockedDecomp}
      lockedBozhong={lockedBozhong}
      lockedDuanZuZQ={lockedDuanZuZQ}
      lockedDuanZuBZ={lockedDuanZuBZ}
      onRequestUnlock={requestUnlock}
      nextIssue={nextIssue}
      selfPickIssue={nextIssue}
      selfPickValue={selfPickTexts[nextIssue] || ''}
      onSelfPickChange={(v) => setSelfPickText(nextIssue, v)}
      selfPickJxValue={selfPickJxTexts[nextIssue] || ''}
      onSelfPickJxChange={(v) => setSelfPickJxText(nextIssue, v)}
      zhiXuanGaoBeiValue={zhiXuanGaoBeiTexts[nextIssue] || ''}
      onZhiXuanGaoBeiChange={(v) => setZhiXuanGaoBeiText(nextIssue, v)}
      wuRongCuoNumbers={wuRongCuoNumbers}
      onZhiXuanGaoBeiZuLiuChange={handleZhiXuanGaoBeiZuLiuChange}
      onStrategyExtraNumbersChange={handleStrategyExtraNumbersChange}
      onReservedPoolsChange={handleReservedPoolsChange}
    />
  );
  const panelNode = (
    <DecompRongCuoPanel
      decompIssue={decompIssue}
      decompResult={decompResult}
      bozhongIssue={bozhongIssue}
      bozhongResult={bozhongResult}
      onDecompSubmit={onDecompSubmit}
      submitFlash={submitFlash}
      wuRongCuoNumbers={wuRongCuoNumbers}
      strategyExtraNumbers={strategyExtraNumbers}
      reservedPools={reservedPools}
      appHue="blue"
      familyTexts={{
        zq: decompTexts[nextIssue] || '',
        bz: bozhongTexts[nextIssue] || '',
        pzq: decompTexts[prevOfNext] || '',
        pbz: bozhongTexts[prevOfNext] || '',
      }}
      strategyOnly={strategyOnly}
      mergeKillNumbers={mergeKillNumbers}
    />
  );
  if (researchOnly) {
    return (
      <ResearchView
        fullData={baseData}
        decompTexts={decompTexts}
        bozhongTexts={bozhongTexts}
        duanZuZQTexts={duanZuZQTexts}
        duanZuBZTexts={duanZuBZTexts}
        accent="#1565c0"
      />
    );
  }
  if (gaobeiOnly) {
    return <GaoBeiPage fullData={baseData} accent="#1565c0" nextIssue={nextIssue} edits={gaobeiEdits} setEdit={setGaobeiEdit} docTitle="排三高倍过滤" onGistSync={() => { if (!getGistToken()) { setGistSyncStatus('❌ 先到首页设置Gist Token'); setTimeout(() => setGistSyncStatus(''), 3000); return; } handleGistSyncClick(); }} gistSyncStatus={gistSyncStatus} decompTexts={decompTexts} bozhongTexts={bozhongTexts} duanZuZQTexts={duanZuZQTexts} duanZuBZTexts={duanZuBZTexts} />;
  }
  if (zongheOnly) {
    return (
      <div style={{ minHeight: '100vh', background: '#fff' }}>
        {tableNode}
      </div>
    );
  }
  const headerNode = (
      <header className="header" data-app-header style={{ display: IS_STATIC_HOST && window.top !== window.self ? 'none' : undefined }}>
        <h1>排列三数据页</h1>
        <div style={{ flex: '1 1 0' }} />
        {/* 开奖直播：夹在标题与右侧彩种链接之间，两侧纯spacer均分余量实现居中，变窄时自动让位不重叠 */}
        <a
          href="https://lotto.sina.cn/video/tcopen/index.d.html?type=tc"
          target="_blank"
          rel="noopener noreferrer"
          style={{
            flexShrink: 0,
            padding: '7px 34px', fontSize: 16, fontWeight: 800, letterSpacing: 2,
            color: '#fff', textDecoration: 'none',
            background: 'linear-gradient(180deg, #64b5f6 0%, #1e88e5 45%, #1565c0 100%)',
            border: '1px solid #0d47a1', borderRadius: 10,
            boxShadow: '0 4px 10px rgba(13,71,161,0.5), inset 0 1px 0 rgba(255,255,255,0.45), inset 0 -3px 0 rgba(0,0,0,0.28)',
            textShadow: '0 2px 3px rgba(0,0,0,0.45)',
          }}
        >
          开奖直播
        </a>
        <div style={{ flex: '1 1 0' }} />
        {/* 跨应用跳转：本地 dev 走端口地址；静态托管嵌入外壳时隐藏（外壳自带切换），顶层直开已自动回根首页 */}
        {!(IS_STATIC_HOST && window.top !== window.self) && (
          <a href={IS_STATIC_HOST ? '../3d/' : 'http://localhost:5173'} target="_blank" style={{ flexShrink: 0, color: '#fff', fontSize: 14, fontWeight: 600, textDecoration: 'none', padding: '4px 10px', border: '1px solid rgba(255,255,255,0.5)', borderRadius: 4 }}>福彩3D</a>
        )}
        <div data-app-header-actions style={{ marginLeft: 12, display: 'flex', alignItems: 'center', gap: 12 }}>
          {/* 复刻页入口：新标签打开 ?view=tablepage；复刻页自身不显示 */}
          {!tablePageOnly && (
            <a href="?view=tablepage" target="_blank" style={{ color: '#fff', fontSize: 14, fontWeight: 600, textDecoration: 'none', padding: '4px 10px', border: '1px solid rgba(255,255,255,0.5)', borderRadius: 4 }}>复刻页</a>
          )}
          {/* 高倍运算表入口：新标签打开 ?view=gaobei */}
          {!tablePageOnly && (
            <a href="?view=gaobei" target="_blank" style={{ color: '#fff', fontSize: 14, fontWeight: 600, textDecoration: 'none', padding: '4px 10px', border: '1px solid rgba(255,255,255,0.5)', borderRadius: 4 }}>高倍</a>
          )}
          <span style={{ fontSize: 15, color: '#fff', fontWeight: 600 }}>共 {baseData.length} 期数据</span>
          <button
            onClick={fetchLatest}
            style={{
              padding: '6px 16px',
              fontSize: 15,
              fontWeight: 700,
              cursor: 'pointer',
              border: '1px solid #fff',
              borderRadius: 4,
              background: '#fff',
              color: '#c0392b'
            }}
          >
            同步最新
          </button>
          <button
            onClick={clearDecompData}
            style={{
              padding: '6px 12px',
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
              border: '1px solid rgba(255,255,255,0.5)',
              borderRadius: 4,
              background: 'transparent',
              color: '#fff'
            }}
            title="清空所有智取分解和博众分解数据"
          >
            清空分解数据
          </button>
          <button
            id="appGistSync"
            onClick={handleGistSyncClick}
            style={{ padding: '4px 10px', fontSize: 14, fontWeight: 600, cursor: 'pointer', border: '1px solid rgba(255,255,255,0.5)', borderRadius: 4, background: 'transparent', color: '#fff' }}
            title={getGistToken() ? '点击同步数据' : '设置 GitHub Token 以启用跨设备同步'}
          >
            ☁ Gist同步
          </button>
          {gistSyncStatus && (
            <span style={{ fontSize: 14, color: '#fff', fontWeight: 600 }}>
              {gistSyncStatus}
            </span>
          )}
          {syncStatus && (
            <span style={{ fontSize: 15, color: '#fff', fontWeight: 600 }}>
              {syncStatus}
            </span>
          )}
          {!IS_STATIC_HOST && (
            <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.8)', fontWeight: 400 }} title="开奖前自动检查新开奖数据并保存，同步完成后停止，下期开奖前再启动">
              ⚡自动同步 21:00-23:59{lastAutoCheck ? `（最近检查 ${lastAutoCheck}）` : ''}
            </span>
          )}
        </div>
      </header>
  );

  // 首页半屏（strategy 视图）不再渲染该控制条；全屏 iframe 保留隐藏节点供外壳 Gist/期数代理
  const controlsNode = embedded && !strategyOnly && (
    <div data-inner-controls style={{ display: 'none', alignItems: 'center', gap: 12, padding: 0, marginBottom: 0, borderRadius: 8, background: 'linear-gradient(135deg, #3498db, #2980b9)', color: '#fff' }}>
      <button
        type="button"
        onClick={() => document.getElementById('appGistSync').click()}
        style={{ padding: '5px 12px', fontSize: 14, fontWeight: 600, cursor: 'pointer', border: '1px solid rgba(255,255,255,.6)', borderRadius: 4, background: 'transparent', color: '#fff' }}
        title={getGistToken() ? '点击同步数据' : '设置 GitHub Token 以启用跨设备同步'}
      >
        ☁ Gist同步
      </button>
      {gistSyncStatus && <span style={{ fontSize: 14, fontWeight: 600 }}>{gistSyncStatus}</span>}
      <select data-inner-show-count value={showCount} onChange={e => setShowCount(+e.target.value)} style={{ marginLeft: 'auto', padding: '5px 8px', border: '1px solid rgba(255,255,255,.6)', borderRadius: 4, background: '#fff', color: '#333' }}>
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
        <option value={enrichedData.length}>全部</option>
      </select>
    </div>
  );
  if (tablePageOnly) {
    return (
      <div className="app">
        {controlsNode}
        {headerNode}
        {/* 复刻页：主表及以下整体随视口宽度等比缩放(zoom)，排版比例不变 */}
        <div style={{ zoom: replicaZoom }}>
        <div style={{ display: 'flex', gap: 0, alignItems: 'stretch', marginTop: 20 }}>
          <main className="main-content" style={{ flex: 1, minWidth: 0 }}>
            {tableNode}
          </main>
        </div>
        {/* 家族家谱分级号码模块：置于智取/博众分解容错0-9两面板上方（2026-12-24 用户要求） */}
        <div style={{ marginTop: 12 }}>
          <FamilyTreeModule
            issue={nextIssue}
            baseNumbers={reservedPools.bashai || []}
            kjNumbers={reservedPools.kjShaHao || []}
            texts={{
              zq: decompTexts[nextIssue] || '',
              bz: bozhongTexts[nextIssue] || '',
              pzq: decompTexts[prevOfNext] || '',
              pbz: bozhongTexts[prevOfNext] || '',
            }}
          />
        </div>
        <div style={{ display: 'flex', gap: 12, marginTop: 12, alignItems: 'stretch' }}>
          <DecompRongCuo09Module
            title="智取分解容错0-9"
            accent={{ bg: '#fffde7', border: '#f9a825', head: '#f57f17' }}
            issue={nextIssue}
            text={decompTexts[nextIssue]}
            pool={reservedPools.sishaiZu6}
          />
          <DecompRongCuo09Module
            title="博众分解容错0-9"
            accent={{ bg: '#e8f5e9', border: '#43a047', head: '#1b5e20' }}
            issue={nextIssue}
            text={bozhongTexts[nextIssue]}
            pool={reservedPools.sishaiZu6}
          />
        </div>
        <div style={{ marginTop: 12 }}>
          <RongCuoJiaoJi09Module
            title="智取博众同档容错交集0-9"
            accent={{ bg: '#e3f2fd', border: '#1976d2', head: '#1565c0' }}
            issue={nextIssue}
            zqText={decompTexts[nextIssue]}
            bzText={bozhongTexts[nextIssue]}
            pool={reservedPools.sishaiZu6}
          />
        </div>
        {/* 前一期三模块：候选池仍为四筛预留行组六形态，分解条件改用上一期（前1期智取/前1期博众两列同源） */}
        <div style={{ display: 'flex', gap: 12, marginTop: 12, alignItems: 'stretch' }}>
          <DecompRongCuo09Module
            title="前一期智取分解容错0-9"
            accent={{ bg: '#fffde7', border: '#f9a825', head: '#f57f17' }}
            issue={nextIssue}
            text={decompTexts[prevOfNext]}
            pool={reservedPools.sishaiZu6}
          />
          <DecompRongCuo09Module
            title="前一期博众分解容错0-9"
            accent={{ bg: '#e8f5e9', border: '#43a047', head: '#1b5e20' }}
            issue={nextIssue}
            text={bozhongTexts[prevOfNext]}
            pool={reservedPools.sishaiZu6}
          />
        </div>
        <div style={{ marginTop: 12 }}>
          <RongCuoJiaoJi09Module
            title="前一期智取博众同档容错交集0-9"
            accent={{ bg: '#e3f2fd', border: '#1976d2', head: '#1565c0' }}
            issue={nextIssue}
            zqText={decompTexts[prevOfNext]}
            bzText={bozhongTexts[prevOfNext]}
            pool={reservedPools.sishaiZu6}
          />
        </div>
        {/* 分解容错6 × 断组容错8 交集模块（2排2列） */}
        <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12, alignItems: 'stretch' }}>
          <JiaoJi6DuanZu8Module
            title="智取6智取断组8"
            accent={{ bg: '#f3e5f5', border: '#8e24aa', head: '#6a1b9a' }}
            issue={nextIssue}
            decompText={decompTexts[nextIssue]}
            duanText={duanZuZQTexts[nextIssue]}
            pool={reservedPools.sishaiZu6}
          />
          <JiaoJi6DuanZu8Module
            title="智取6博众断组8"
            accent={{ bg: '#fff3e0', border: '#fb8c00', head: '#e65100' }}
            issue={nextIssue}
            decompText={decompTexts[nextIssue]}
            duanText={duanZuBZTexts[nextIssue]}
            pool={reservedPools.sishaiZu6}
          />
          <JiaoJi6DuanZu8Module
            title="博众6智取断组8"
            accent={{ bg: '#e0f2f1', border: '#00897b', head: '#00695c' }}
            issue={nextIssue}
            decompText={bozhongTexts[nextIssue]}
            duanText={duanZuZQTexts[nextIssue]}
            pool={reservedPools.sishaiZu6}
          />
          <JiaoJi6DuanZu8Module
            title="博众6博众断组8"
            accent={{ bg: '#fce4ec', border: '#d81b60', head: '#ad1457' }}
            issue={nextIssue}
            decompText={bozhongTexts[nextIssue]}
            duanText={duanZuBZTexts[nextIssue]}
            pool={reservedPools.sishaiZu6}
          />
        </div>
        {/* 断组容错11滤除容错9差集模块两枚 + 两差集交集模块一枚 */}
        <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12, alignItems: 'stretch' }}>
          <DuanZu119Module
            title="智取断组11-9"
            accent={{ bg: '#ede7f6', border: '#5e35b1', head: '#4527a0' }}
            issue={nextIssue}
            zqDuanText={duanZuZQTexts[nextIssue]}
          />
          <DuanZu119Module
            title="博众断组11-9"
            accent={{ bg: '#e1f5fe', border: '#039be5', head: '#01579b' }}
            issue={nextIssue}
            zqDuanText={duanZuBZTexts[nextIssue]}
          />
        </div>
        <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12, alignItems: 'stretch' }}>
          <DuanZu119Module
            title="智取交集博众11-9"
            accent={{ bg: '#e3f2fd', border: '#1976d2', head: '#1565c0' }}
            issue={nextIssue}
            zqDuanText={duanZuZQTexts[nextIssue]}
            bzDuanText={duanZuBZTexts[nextIssue]}
          />
          <FenJieYuDuanZuModule
            title="分解与断组号码"
            accent={{ bg: '#e8f5e9', border: '#43a047', head: '#1b5e20' }}
            issue={nextIssue}
            zqText={decompTexts[nextIssue]}
            bzText={bozhongTexts[nextIssue]}
            zqDuanText={duanZuZQTexts[nextIssue]}
            bzDuanText={duanZuBZTexts[nextIssue]}
            pool={reservedPools.sishaiZu6}
          />
        </div>
        <div style={{ marginTop: 12, display: 'flex', gap: 12, alignItems: 'stretch' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <ShaHaoChaJiModule
              title="杀号-容错6减容错5差集交集"
              accent={{ bg: '#ffebee', border: '#c62828', head: '#c62828' }}
              zqText={decompTexts[nextIssue]}
              bzText={bozhongTexts[nextIssue]}
              fullData={baseData}
              decompTexts={decompTexts}
              bozhongTexts={bozhongTexts}
            />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <ShaHaoChaJiModule
              title="杀号-容错8减容错7差集交集"
              accent={{ bg: '#ffebee', border: '#c62828', head: '#c62828' }}
              zqText={decompTexts[nextIssue]}
              bzText={bozhongTexts[nextIssue]}
              high={8}
              low={7}
              fullData={baseData}
              decompTexts={decompTexts}
              bozhongTexts={bozhongTexts}
            />
          </div>
        </div>
        <div style={{ marginTop: 12 }}>
          <ShaiLogicModule />
        </div>
        </div>
      </div>
    );
  }

  return (
    <div className={strategyOnly ? undefined : 'app'} style={strategyOnly ? { padding: 8, minHeight: '100vh', background: '#f5f7fa' } : undefined}>
      {controlsNode}
      {headerNode}
      {strategyOnly ? (
        <>
          <div style={{ display: 'none' }}>{tableNode}</div>
          {panelNode}
        </>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 0, alignItems: 'stretch', marginTop: 25 }}>
            <main className="main-content" style={{ flex: 1, minWidth: 0 }}>
              {tableNode}
            </main>
          </div>
        </>
      )}

      {/* 密码解锁弹窗已禁用 - 密码保护已解除 */}
      {false && pwdDialog && (
        <div
          onClick={() => { setPwdDialog(false); setPwdTarget(null); setPwdError(''); }}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999,
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: '#fff', borderRadius: 8, padding: '20px 24px', width: 300,
              boxShadow: '0 8px 32px rgba(0,0,0,0.3)',
            }}
          >
            <div style={{ fontSize: 16, fontWeight: 800, color: '#333', marginBottom: 4 }}>
              解锁{pwdTarget && (pwdTarget.kind === 'decomp' ? '智取' : pwdTarget.kind === 'bozhong' ? '博众' : '垃圾复式')}编辑框
            </div>
            <div style={{ fontSize: 12, color: '#888', marginBottom: 12 }}>
              期号 {pwdTarget ? pwdTarget.issue : '—'}，请输入密码
            </div>
            <input
              type="password"
              autoFocus
              value={pwdInput}
              onChange={e => { setPwdInput(e.target.value); setPwdError(''); }}
              onKeyDown={e => { if (e.key === 'Enter') submitPwd(); }}
              placeholder="密码"
              style={{
                width: '100%', boxSizing: 'border-box', padding: '8px 10px', fontSize: 15,
                border: `1px solid ${pwdError ? '#e53935' : '#ccc'}`, borderRadius: 4,
              }}
            />
            {pwdError && <div style={{ fontSize: 12, color: '#e53935', marginTop: 6 }}>{pwdError}</div>}
            <div style={{ display: 'flex', gap: 8, marginTop: 16, justifyContent: 'flex-end' }}>
              <button
                onClick={() => { setPwdDialog(false); setPwdTarget(null); setPwdError(''); }}
                style={{ padding: '6px 16px', fontSize: 14, cursor: 'pointer', border: '1px solid #ccc', borderRadius: 4, background: '#fff', color: '#555' }}
              >
                取消
              </button>
              <button
                onClick={submitPwd}
                style={{ padding: '6px 16px', fontSize: 14, fontWeight: 700, cursor: 'pointer', border: '1px solid #f57f17', borderRadius: 4, background: '#f9a825', color: '#fff' }}
              >
                解锁
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Gist Token 设置弹窗 */}
      {gistDialog && (
        <div
          onClick={() => setGistDialog(false)}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999,
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              background: '#fff', borderRadius: 8, padding: '20px 24px', width: 380,
              boxShadow: '0 8px 32px rgba(0,0,0,0.3)',
            }}
          >
            <div style={{ fontSize: 16, fontWeight: 800, color: '#333', marginBottom: 4 }}>
              GitHub Gist 跨设备同步
            </div>
            <div style={{ fontSize: 12, color: '#888', marginBottom: 12 }}>
              填入 GitHub Personal Access Token（需勾选 gist 权限），保存后即可跨浏览器/电脑同步分解数据。
              {getGistToken() ? ' ✅ 已配置 Token' : ' ⚠️ 未配置'}
            </div>
            <input
              type="password"
              autoFocus
              value={gistTokenInput}
              onChange={e => { setGistTokenInput(e.target.value); setGistTestResult(''); }}
              placeholder="ghp_xxxxxxxxxxxx"
              style={{
                width: '100%', boxSizing: 'border-box', padding: '8px 10px', fontSize: 15,
                border: '1px solid #ccc', borderRadius: 4,
              }}
            />
            {gistTestResult && (
              <div style={{ fontSize: 13, marginTop: 8, color: gistTestResult.startsWith('✅') ? '#2e7d32' : '#e53935' }}>
                {gistTestResult}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, marginTop: 16, justifyContent: 'flex-end' }}>
              <button
                onClick={() => setGistDialog(false)}
                style={{ padding: '6px 16px', fontSize: 14, cursor: 'pointer', border: '1px solid #ccc', borderRadius: 4, background: '#fff', color: '#555' }}
              >
                取消
              </button>
              {getGistToken() && (
                <button
                  onClick={() => {
                    clearGistToken();
                    setGistTokenInput('');
                    setGistTestResult('');
                    setGistDialog(false);
                  }}
                  style={{ padding: '6px 16px', fontSize: 14, cursor: 'pointer', border: '1px solid #e53935', borderRadius: 4, background: '#fff', color: '#e53935' }}
                >
                  清除 Token
                </button>
              )}
              <button
                disabled={gistTesting}
                onClick={async () => {
                  const token = gistTokenInput.trim();
                  if (!token) return;
                  setGistTesting(true);
                  setGistTestResult('正在验证 Token...');
                  const test = await testGistToken(token);
                  if (!test.ok) {
                    setGistTestResult('❌ Token 无效: ' + test.error);
                    setGistTesting(false);
                    return;
                  }
                  setGistTestResult('✅ 验证通过（用户: ' + test.login + '），正在同步...');
                  setGistToken(token);
                  const data = await loadFromGist();
                  let mergedD = { ...decompTexts };
                  let mergedB = { ...bozhongTexts };
                  let mergedL = { ...lajiTexts };
                  let mergedDZQ = { ...duanZuZQTexts };
                  let mergedDZB = { ...duanZuBZTexts };
                  if (data) {
                    if (data.decompTexts && Object.keys(data.decompTexts).length > 0) {
                      mergedD = { ...mergedD, ...data.decompTexts };
                      setDecompTextsState(prev => { const m = { ...prev, ...data.decompTexts }; safeSetItem('pl3_decompTexts', JSON.stringify(m)); return m; });
                    }
                    if (data.bozhongTexts && Object.keys(data.bozhongTexts).length > 0) {
                      mergedB = { ...mergedB, ...data.bozhongTexts };
                      setBozhongTextsState(prev => { const m = { ...prev, ...data.bozhongTexts }; safeSetItem('pl3_bozhongTexts', JSON.stringify(m)); return m; });
                    }
                    if (data.lajiTexts && Object.keys(data.lajiTexts).length > 0) {
                      mergedL = { ...mergedL, ...data.lajiTexts };
                      setLajiTextsState(prev => { const m = { ...prev, ...data.lajiTexts }; safeSetItem('pl3_lajiTexts', JSON.stringify(m)); return m; });
                    }
                    if (data.duanZuZQTexts && Object.keys(data.duanZuZQTexts).length > 0) {
                      mergedDZQ = { ...mergedDZQ, ...data.duanZuZQTexts };
                      setDuanZuZQTextsState(prev => { const m = { ...prev, ...data.duanZuZQTexts }; safeSetItem('pl3_duanZuZQTexts', JSON.stringify(m)); return m; });
                    }
                    if (data.duanZuBZTexts && Object.keys(data.duanZuBZTexts).length > 0) {
                      mergedDZB = { ...mergedDZB, ...data.duanZuBZTexts };
                      setDuanZuBZTextsState(prev => { const m = { ...prev, ...data.duanZuBZTexts }; safeSetItem('pl3_duanZuBZTexts', JSON.stringify(m)); return m; });
                    }
                  }
                  await saveToGist({ decompTexts: mergedD, bozhongTexts: mergedB, lajiTexts: mergedL, duanZuZQTexts: mergedDZQ, duanZuBZTexts: mergedDZB });
                  setGistTestResult('✅ 同步完成');
                  setGistTesting(false);
                  setTimeout(() => setGistDialog(false), 800);
                }}
                style={{ padding: '6px 16px', fontSize: 14, fontWeight: 700, cursor: gistTesting ? 'wait' : 'pointer', border: '1px solid #1976d2', borderRadius: 4, background: gistTesting ? '#90caf9' : '#1976d2', color: '#fff' }}
              >
                {gistTesting ? '验证中...' : '保存并同步'}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  )
}

export default App
