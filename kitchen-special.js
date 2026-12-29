/**
 * 云朵小灶 · 特殊营业、嘟嘟捣乱与传菜护菜（纯逻辑，不依赖 DOM，不发网络请求）
 *
 * 本文件按原站规则重写特殊营业 8 种、5 种捣乱与护菜判定。
 * 名称仍使用云朵小灶系列新命名。双端导出：window.KitchenSpecial / module.exports。
 */
(function (root) {
  'use strict';

  const core = typeof module !== 'undefined' && module.exports
    ? require('./kitchen-core.js')
    : root.KitchenCore;
  const DATA = typeof module !== 'undefined' && module.exports
    ? require('./kitchen-meta-data.js')
    : root.KitchenMetaData;

  const BOARD_SIZE = core.BOARD_SIZE;
  const GUEST_COUNT = core.GUEST_COUNT;
  const COLS = core.COLS;
  const MAX_TIER = 3;
  const SPECIAL_EVERY = 8;
  const PRANK_EVERY = 5;
  const GUARD_DEFAULT = { lo: 0.4, hi: 0.6 };
  const G = 16; // 嘟嘟在案板上的占位（不属于 0..15 食物）

  const SPECIAL_KINDS = [
    { kind: 'ice', name: '冰箱坏了', rule: '开局冻住 3 份食材，每 5 秒向旁边蔓延；用相同食材或挨着冰块合成可解冻；4 秒内连合 3 次会吹走全部冰。', tip: '冰旁合成解冻，4 秒连合 3 次清冰' },
    { kind: 'rain', name: '下雨天', rule: '积水占两格；在积水的上、下、左、右任一格合成，就能把水擦干。', tip: '在积水旁边合成，擦干案板' },
    { kind: 'feast', name: '美食狂欢', rule: '45 秒内上满 5 份可收工，9 份完美。每单自动补料，前 10 份每份 16 分，之后每份 10 分；上满 24 份自动收工。', tip: '客人自动续单，做满 5 份就能收工' },
    { kind: 'ghost', name: '嘟嘟三重奏', rule: '红嘟嘟偷吃、蓝嘟嘟调换食材、黄嘟嘟假扮成菜。动手后它们会依次捣乱；直接点嘟嘟抓住它。', tip: '点嘟嘟抓住它，先红、再蓝、最后黄' },
    { kind: 'luck', name: '幸运厨房', rule: '第一次能帮上忙时必定多升一级，之后每次有 25% 的机会。客人点的菜不会被跳过。', tip: '幸运合成有机会多升一级' },
    { kind: 'treasure', name: '糯糯的藏宝时间', rule: '瓶盖 5 分、贝壳 10 分、金橡果 30 分、嘟嘟扣 10 分。30 秒内攒够 100 分可收工，220 分完美。每波 0.8 秒内点齐两件算双收，双收 23 波且没点过嘟嘟自动收工。', tip: '点宝物，别点嘟嘟！' },
    { kind: 'cake', name: '啾啾的蛋糕塔', rule: '提前点，让蛋糕飞进绿条得 15 分，正中金心得 32 分。30 秒叠满 8 层过关，正中 5 次完美；掉落 3 次失败。8 层全正中、零掉落得 300 分。', tip: '提前放手，蛋糕会顺着移动方向飞出去' },
    { kind: 'night', name: '绒绒的夜宵摊', rule: '记住 5 道菜，再依次点出。基础 220 分，偷看一次扣 40 分，每错一次扣 30 分，错 3 次失败。不偷看且全对算完美；菜单亮起后 1.8 秒内完美点完得 300 分。', tip: '先记住五道菜，之后按顺序点菜' },
  ];
  const PRANK_KINDS = [
    { kind: 'peek', name: '馋嘴嘟嘟', rule: '把食材和嘟嘟碰在一起就会被偷吃。喂到第三口，它会撑得飘走。', tip: '别把食材碰到嘟嘟，喂到第三口它会飘走' },
    { kind: 'bun', name: '假面包', rule: '哪只面包在眨眼？空手点一下就能识破嘟嘟。', tip: '空手点一下假面包识破它，别拿它合成' },
    { kind: 'gift', name: '神秘赠菜', rule: '合成一次后，点抱着礼盒的嘟嘟，它会送一道客人正等的菜。', tip: '先合成一次，再点嘟嘟收下赠菜' },
    { kind: 'sneeze', name: '大喷嚏', rule: '第二次合成后，嘟嘟会打喷嚏，吹乱部分食材。', tip: '第二次合成后，食材会被吹乱' },
    { kind: 'judge', name: '小小监工', rule: '8 秒内连续合成 3 次，嘟嘟就会溜走，空出一个格子。', tip: '8 秒内连续合成 3 次赶走监工' },
  ];
  const SPECIAL_BY_KIND = {};
  SPECIAL_KINDS.forEach((d) => { SPECIAL_BY_KIND[d.kind] = d; });
  const PRANK_BY_KIND = {};
  PRANK_KINDS.forEach((d) => { PRANK_BY_KIND[d.kind] = d; });

  const TREASURE_TOKENS = [
    { id: 0, name: '瓶盖', emoji: '🔘', value: 5 },
    { id: 1, name: '贝壳', emoji: '🐚', value: 10 },
    { id: 2, name: '金橡果', emoji: '🌰', value: 30 },
    { id: 3, name: '嘟嘟', emoji: '🐾', value: -10 },
  ];
  const MEAL_SET = [1, 2, 5, 6, 9, 10, 13, 14];
  const SHIFT_KINDS = SPECIAL_KINDS.map(({ kind }) => kind);
  const SHIFTS_PER_DECK = SHIFT_KINDS.length;
  const LEVELS_PER_DECK = SHIFTS_PER_DECK * SPECIAL_EVERY;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const bound = (random) => { const v = typeof random === 'function' ? random() : Math.random(); return Number.isFinite(v) ? clamp(v, 0, 0.999999) : 0; };
  const pickIndex = (random, n) => Math.floor(bound(random) * n);
  function shuffle(list, random) { for (let i = list.length - 1; i > 0; i -= 1) { const j = pickIndex(random, i + 1); const t = list[i]; list[i] = list[j]; list[j] = t; } return list; }
  const isSpecialLevel = (n) => Number.isInteger(n) && n >= 0 && (n + 1) % SPECIAL_EVERY === 0;
  const neighbors = (a, b, cols = COLS) => { const d = Math.abs(a - b); return d === cols || (d === 1 && Math.floor(a / cols) === Math.floor(b / cols)); };

  // Profile-free callers (e.g. the engine regression) keep their fixed schedule.
  function standaloneDeck(group) {
    if (group === 0) return SHIFT_KINDS.slice();
    let s = (Math.imul((group + 1) >>> 0, 2654435761) ^ 0x9e3779b9) >>> 0;
    const rng = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    return shuffle(SHIFT_KINDS.slice(), rng);
  }
  function validDeck(deck) {
    return Array.isArray(deck) && deck.length === SHIFTS_PER_DECK && SHIFT_KINDS.every((kind) => deck.includes(kind));
  }
  function normalizeShiftDecks(raw) {
    const decks = {};
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (let group = 0; group < Math.ceil(core.LEVEL_COUNT / LEVELS_PER_DECK); group += 1) {
        if (validDeck(raw[group])) decks[group] = raw[group].slice();
      }
    }
    return decks;
  }
  function isReplay(profile, levelIndex) {
    const best = profile && profile.best;
    if (!best) return false;
    if (best[levelIndex] === 1 || best[levelIndex] === 2) return true;
    if (!isSpecialLevel(levelIndex)) return false;
    // A later clear proves this eight-level shift is already closed, even if an older save has a gap.
    return Object.keys(best).some((key) => Number(key) > levelIndex && Number(key) < core.LEVEL_COUNT &&
      (best[key] === 1 || best[key] === 2));
  }
  function shiftAt(levelIndex, profile, drawRandom) {
    if (!isSpecialLevel(levelIndex) || levelIndex >= core.LEVEL_COUNT) return '';
    const group = Math.floor(levelIndex / LEVELS_PER_DECK);
    const slot = Math.floor((levelIndex % LEVELS_PER_DECK) / SPECIAL_EVERY);
    if (!profile) return standaloneDeck(group)[slot];
    if (isReplay(profile, levelIndex)) return '';
    const decks = profile.shiftDecks || {};
    if (validDeck(decks[group])) return decks[group][slot];
    if (typeof drawRandom !== 'function') return '';
    const deck = shuffle(SHIFT_KINDS.slice(), drawRandom);
    const previous = decks[group - 1];
    const following = decks[group + 1];
    const last = SHIFTS_PER_DECK - 1;
    if (validDeck(previous) && deck[0] === previous[last]) [deck[0], deck[1]] = [deck[1], deck[0]];
    if (validDeck(following) && deck[last] === following[0]) [deck[last], deck[last - 1]] = [deck[last - 1], deck[last]];
    decks[group] = deck;
    profile.shiftDecks = decks;
    return deck[slot];
  }
  function prankForLevel(levelIndex) {
    return DATA.pranks51[levelIndex];
  }
  function resolveMode(levelIndex) {
    if (isSpecialLevel(levelIndex)) return { type: 'special', def: SPECIAL_BY_KIND[shiftAt(levelIndex)] };
    return { type: 'prank', def: PRANK_BY_KIND[prankForLevel(levelIndex)] };
  }

  const DEFAULT_SPECIAL = () => ({ kind: '', name: '', rule: '', tip: '', type: 'normal', isSpecial: false, isPrank: false, active: true, coins: 0, effects: [], lastEffect: null });

  // 只保存尚未结算的回合。校验和用于发现存储损坏（包括稀疏的成就标记），不是防作弊签名。
  const SNAPSHOT_VERSION = 1;
  function roundCheck(text) {
    let sum = 2166136261;
    for (let i = 0; i < text.length; i += 1) sum = Math.imul(sum ^ text.charCodeAt(i), 16777619);
    return sum >>> 0;
  }
  const count = (v, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(v) && v >= 0 && v <= max;
  const within = (v, max) => Number.isFinite(v) && v >= 0 && v <= max;
  const cell = i => count(i, BOARD_SIZE - 1);
  const dish = id => count(id, G - 1);
  const unique = (a, max, test) => Array.isArray(a) && a.length <= max && new Set(a).size === a.length && a.every(test);

  function validGuard(s) {
    const g = s.special.guard;
    if (!g || g.active !== g.pending || typeof g.pending !== 'boolean' || !within(g.chance, 1) ||
        ![null, 'hit', 'miss'].includes(g.outcome) || g.done !== (g.outcome !== null) ||
        g.hits !== Number(g.outcome === 'hit') || g.misses !== Number(g.outcome === 'miss')) return false;
    if (!g.pending && !g.done) return g.orderIndex === null && g.guestIndex === null && g.plateIndex === null && g.dishId === null;
    if (!s.started || s.special.replay || s.levelIndex < 2 || ['ghost', 'feast', 'treasure', 'cake', 'night'].includes(s.special.kind) ||
        !count(g.guestIndex, GUEST_COUNT - 1) || !cell(g.plateIndex) || !dish(g.dishId) || !count(g.orderIndex, s.orders.length - 1) ||
        g.orderIndex % GUEST_COUNT !== g.guestIndex || !['tap', 'swipe', 'drop'].includes(g.method) ||
        !within(g.armedAt, s.spentMs) || !within(g.lo, 1) || !within(g.hi, 1) || g.lo >= g.hi) return false;
    if (g.pending) return !g.done && g.armedAt === s.spentMs && s.timeLeftMs > 5000 && s.board[g.plateIndex] === g.dishId &&
      s.orders[g.orderIndex] === g.dishId && s.orders.findIndex((v, i) => v >= 0 && i % GUEST_COUNT === g.guestIndex) === g.orderIndex;
    return g.outcome !== 'hit' || s.orders[g.orderIndex] === -1;
  }

  function validSpecial(s) {
    const { special: f, board, spentMs, started } = s;
    const beats = () => Array.isArray(f.beats) && f.beats.length <= 3 && f.beats.every(t => within(t, spentMs));
    if (f.canReturnGift !== undefined && (typeof f.canReturnGift !== 'boolean' || f.kind !== 'gift' ||
        !f.pranked || !s.merges || board.includes(G) || (f.canReturnGift && f.bites >= 3))) return false;
    if (f.isPrank) return count(f.bites, 3) && count(f.rich, f.bites) && beats() && Array.isArray(f.fedKinds) &&
      f.fedKinds.length === f.bites && f.fedKinds.every(v => count(v, 3)) && board.filter(v => v === G).length <= 1;
    if (f.kind !== 'ghost' && board.includes(G)) return false;
    if (['treasure', 'cake', 'night'].includes(f.kind) &&
        (started !== !!f.started || board.some(v => v !== null) || s.servedCount || s.merges)) return false;
    switch (f.kind) {
      case 'ice': return unique(f.ice, 5, i => cell(i) && dish(board[i]) && board[i] % 4 !== MAX_TIER) && beats() &&
        (f.warn === -1 || (cell(f.warn) && !f.ice.includes(f.warn))) && within(f.nextSpread, s.totalTimeMs + 5000);
      case 'rain': return unique(f.wet, 2, i => cell(i) && board[i] === null);
      case 'ghost': return Array.isArray(f.trio) && f.trio.length <= 3 && count(f.caught, f.trio.length) &&
        unique(f.trio.map(t => t.i), 3, cell) && f.trio.every((t, c) => t.c === c && count(t.due) &&
          typeof t.hidden === 'boolean' && typeof t.done === 'boolean' && (t.done || board[t.i] === G)) &&
        board.filter(v => v === G).length === f.trio.filter(t => !t.done).length;
      case 'luck': return count(f.lucky, s.merges);
      case 'feast': return f.served === s.servedCount && count(f.served, 23) && f.score === feastScore(f.served) &&
        s.orders.length === GUEST_COUNT && unique(s.orders, GUEST_COUNT, id => MEAL_SET.includes(id));
      case 'treasure': return count(f.score, 1800) && count(f.errors, 30) && count(f.fastWaves, 30) && count(f.shells36, 60) &&
        within(f.waveStart, spentMs) && within(f.nextWave, spentMs + 1150) && f.nextWave > spentMs &&
        Array.isArray(f.grid) && f.grid.length === 9 && f.grid.every(t => t === null || (count(t.id, 3) &&
          ['name', 'emoji', 'value'].every(key => t[key] === TREASURE_TOKENS[t.id][key])));
      case 'cake': return count(f.lives, 3) && f.lives > 0 && Array.isArray(f.layers) && f.layers.length < 8 &&
        f.layers.every(x => within(x, 100)) && count(f.perfect, f.layers.length) && count(f.combo, f.perfect) &&
        within(f.origin, spentMs) && (f.drop === null || (started && within(f.drop.age, f.drop.stop) && f.drop.age < f.drop.stop &&
          within(f.drop.stop, 1100) && ['elapsed', 'x', 'v', 'ms', 'land', 'end', 'mid', 'sign'].every(k => Number.isFinite(f.drop[k]))));
      case 'night': return unique(f.dishes, 6, id => MEAL_SET.includes(id)) && f.dishes.length === 6 &&
        unique(f.list, 5, id => f.dishes.includes(id)) && f.list.length === 5 && count(f.step, 4) && count(f.errors, 2) &&
        count(f.peek, 1) && within(f.peekUntil, spentMs + 2500) && within(f.answerAt, spentMs) && f.show === Math.min(5, Math.floor(spentMs / 1000));
      default: return false;
    }
  }

  function validRound(s, base, level) {
    const { special: f, board, orders, pantry, proof36: proof, k46 } = s;
    // 关卡和重玩模式以当前主档为准，不从快照接受新排班或已结算的奖励。
    if (!f || !['kind', 'type', 'levelIndex', 'replay', 'isSpecial', 'isPrank', 'name', 'rule', 'tip', 'active', 'invalidLevelIndex']
      .every(key => f[key] === base[key]) || f.manual36 !== false || !Array.isArray(f.effects)) return false;
    const mini = ['treasure', 'cake', 'night'].includes(f.kind);
    const seconds = mini ? 30 : f.kind === 'feast' ? 45 : level.seconds;
    if (s.totalTimeMs !== seconds * 1000 || !within(s.timeLeftMs, s.totalTimeMs) || !within(s.spentMs, s.totalTimeMs + 0.001) ||
        Math.abs(s.timeLeftMs + s.spentMs - s.totalTimeMs) > 0.001 || (!s.timeLeftMs && !(f.kind === 'cake' && f.drop)) ||
        typeof s.started !== 'boolean' || (!s.started && (s.spentMs || s.merges)) || !count(s.merges) || !count(s.servedCount)) return false;
    if (!Array.isArray(board) || board.length !== BOARD_SIZE || !board.every(v => v === null || count(v, G)) ||
        !(s.selected === -1 || (cell(s.selected) && dish(board[s.selected]))) || !Array.isArray(orders)) return false;
    const initial = s.presetOrders === null ? level.orders : s.presetOrders;
    if (!Array.isArray(initial) || !initial.length || !initial.every(id => id === -1 || dish(id))) return false;
    if (f.kind !== 'feast' && (orders.length !== initial.length || s.servedCount >= orders.length ||
        orders.filter(id => id === -1).length !== s.servedCount || orders.some((id, i) => id !== initial[i] &&
          (id !== -1 || (i >= GUEST_COUNT && orders[i - GUEST_COUNT] !== -1))))) return false;
    if (pantry !== null && !(Array.isArray(pantry) && pantry.length <= BOARD_SIZE && pantry.every(pair =>
      Array.isArray(pair) && pair.length === 2 && initial.includes(pair[0]) && dish(pair[1]) &&
      pair[1] <= pair[0] && Math.floor(pair[0] / 4) === Math.floor(pair[1] / 4)))) return false;
    if (!proof || typeof proof.path !== 'string' || !/^[012]{0,24}$/.test(proof.path) ||
        proof.path.length !== Math.min(24, s.servedCount - (f.kind === 'feast' ? 0 : initial.filter(v => v === -1).length)) ||
        typeof proof.ready !== 'boolean' || typeof proof.remade !== 'boolean' ||
        (proof.berries && !unique(proof.berries, BOARD_SIZE, i => cell(i) && board[i] === 0)) ||
        !k46 || typeof k46 !== 'object' || Array.isArray(k46) || k46.settled ||
        (k46.slots && !(Array.isArray(k46.slots) && k46.slots.length <= BOARD_SIZE && k46.slots.every(v => v === null || count(v))))) return false;
    if (!validGuard(s) || !validSpecial(s)) return false;
    const miss = proof.miss;
    if (!!miss !== (f.guard.outcome === 'miss') || (miss && (miss.n !== f.guard.guestIndex || miss.id !== f.guard.dishId ||
        miss.at !== f.guard.armedAt || !unique(miss.made, BOARD_SIZE, cell)))) return false;
    if (f.extra === 0 && f.coins === 0) return true;
    // 兼容旧版进行中断点：只接受与动作吻合的旧加成，恢复后不再兑付。
    const extra = f.kind === 'ice' && f.melted ? 35 : f.kind === 'ghost' ? f.caught * 8 : f.kind === 'bun' && f.revealed && !f.replay ? 10 : 0;
    return f.extra === extra && f.coins === extra + 10 * f.guard.hits;
  }

  function restoreGame(levelIndex, snapshot, options) {
    if (!count(levelIndex, core.LEVEL_COUNT - 1) || !snapshot || typeof snapshot !== 'object') return null;
    try {
      const { check, ...data } = snapshot;
      if (data.version !== SNAPSHOT_VERSION || data.levelIndex !== levelIndex || data.status !== 'playing' || data.result !== null) return null;
      const text = JSON.stringify(data);
      if (text.length > 65536 || check !== roundCheck(text)) return null;
      // 重新解析，避免恢复后的动作修改存盘对象，或两个恢复实例共用嵌套数组。
      return buildGame(levelIndex, options, JSON.parse(text));
    } catch (_) { return null; }
  }

  function createGame(levelIndex, options) {
    return buildGame(levelIndex, options, null);
  }

  function buildGame(levelIndex, options, saved) {
    const opts = options || {};
    const rawIndex = levelIndex;
    const safeIndex = Number.isInteger(levelIndex) && levelIndex >= 0 && levelIndex < core.LEVEL_COUNT ? levelIndex : 0;
    const random = typeof opts.random === 'function' ? opts.random : Math.random;
    const level = core.LEVELS[safeIndex];
    const levelInfo = core.getLevel(safeIndex);
    const foods = typeof core.getFoodsForLevel === 'function' ? core.getFoodsForLevel(safeIndex) : core.FOODS;
    const replay = !!opts.replay || isReplay(opts.profile, safeIndex);
    const best = opts.profile?.best?.[safeIndex] || 0;
    const replays = opts.profile?.stats?.replays || 0;
    if (saved && (saved.best !== best || saved.replays !== replays)) return null;
    const specialKind = replay ? '' : shiftAt(safeIndex, opts.profile, saved ? undefined : random);
    if (saved && !replay && isSpecialLevel(safeIndex) && !specialKind) return null;
    const isSpecial = !!specialKind;
    const prankMode = isSpecial ? '' : prankForLevel(safeIndex);
    const def = isSpecial ? SPECIAL_BY_KIND[specialKind] : (prankMode ? PRANK_BY_KIND[prankMode] : null);

    const presetOrders = saved ? saved.presetOrders : (Array.isArray(opts.presetOrders) ? opts.presetOrders.slice() : null);
    let orders = saved ? saved.orders : (presetOrders || level.orders).slice();
    const totalTimeMs = levelInfo.totalTimeMs || levelInfo.seconds * 1000;
    let timeLeftMs = levelInfo.seconds ? levelInfo.seconds * 1000 : totalTimeMs;
    let totalMs = timeLeftMs;
    let spentMs = 0;
    let started = false;
    let status = 'playing';
    let selected = -1;
    let merges = 0;
    let result = null;
    let servedCount = 0;

    // 保留本轮未发完的食材，避免从展示快照反推补货。
    let board, pantry = null;
    if (saved) {
      ({ board, pantry, timeLeftMs, totalTimeMs: totalMs, spentMs, started, selected, merges, servedCount } = saved);
    } else if (Array.isArray(opts.presetBoard) && opts.presetBoard.length === BOARD_SIZE) {
      board = opts.presetBoard.map((v) => (v === null || typeof v === 'undefined' ? null : Number(v)));
    } else {
      ({ board, pantry } = core.prepareRound(safeIndex, orders, random, isSpecial ? null : G));
    }
    if (!saved) servedCount = orders.filter((v) => v < 0).length;

    let sp = DEFAULT_SPECIAL();
    sp.kind = isSpecial ? specialKind : (prankMode || '');
    sp.name = def ? def.name : '';
    sp.rule = def ? def.rule : '';
    sp.tip = def ? def.tip : '';
    sp.type = isSpecial ? 'special' : (prankMode ? 'prank' : 'normal');
    sp.isSpecial = isSpecial;
    sp.isPrank = !!prankMode;
    sp.levelIndex = safeIndex;
    sp.invalidLevelIndex = !(Number.isInteger(rawIndex) && rawIndex >= 0 && rawIndex < core.LEVEL_COUNT);
    sp.coins = 0;
    sp.extra = 0;
    sp.manual36 = false;
    sp.shells36 = 0;
    sp.first36 = null;
    sp.guard = { lo: GUARD_DEFAULT.lo, hi: GUARD_DEFAULT.hi, pending: false, active: false, hits: 0, misses: 0, done: false, outcome: null, chance: 0, guestIndex: null, orderIndex: null, plateIndex: null, dishId: null };
    sp.replay = replay;

    function emit(effect) { sp.effects.push(effect); sp.lastEffect = effect; }
    function playing() { return status === 'playing'; }
    function validCell(i) { return Number.isInteger(i) && i >= 0 && i < BOARD_SIZE; }
    function validGuest(g) { return Number.isInteger(g) && g >= 0 && g < GUEST_COUNT; }
    function emptyCells(avoidWet = true) { const a = []; for (let i = 0; i < BOARD_SIZE; i += 1) if (board[i] === null && (!avoidWet || !(sp.wet && sp.wet.includes(i)))) a.push(i); return a; }
    function activeOrders() { return [0, 1, 2].map(orderFor).filter(id => id >= 0); }
    function orderIndexFor(g) { for (let i = g; i < orders.length; i += GUEST_COUNT) if (orders[i] >= 0) return i; return -1; }
    function orderFor(g) { const i = orderIndexFor(g); return i < 0 ? -1 : orders[i]; }

    function setGuardChance() {
      let chance = 0.05;
      const g = opts.guard;
      if (g === true) chance = 1;
      else if (g === false) chance = 0;
      else if (g && typeof g === 'object') {
        if (g.trigger === true || g.chance === 1) chance = 1;
        else if (g.trigger === false || g.chance === 0) chance = 0;
        else if (Number.isFinite(g.chance)) chance = g.chance;
      } else if (Number.isFinite(opts.guardChance)) chance = opts.guardChance;
      sp.guard.chance = clamp(chance, 0, 1);
      return sp.guard.chance;
    }
    function guardEligible() {
      // 51.0 tryServe：冰、雨、幸运仍可护菜，三重奏和自动续单除外。
      return playing() && !sp.trio && sp.served == null && safeIndex >= 2 && !replay && !sp.guard.done && !sp.guard.pending && timeLeftMs > 5000;
    }
    function armGuard(info) {
      const chance = setGuardChance();
      if (!(chance > 0 && bound(random) < chance)) return false;
      const width = safeIndex < 10 ? 40 : safeIndex < 30 ? 36 : 32;
      const left = 13 + Math.floor(bound(random) * Math.max(1, 75 - width));
      started = true;
      sp.guard.pending = true;
      sp.guard.active = true;
      sp.guard.lo = left / 100;
      sp.guard.hi = (left + width) / 100;
      sp.guard.guestIndex = info.guestIndex;
      sp.guard.orderIndex = info.orderIndex;
      sp.guard.plateIndex = info.plateIndex;
      sp.guard.dishId = info.dishId;
      sp.guard.method = info.method || 'tap';
      sp.guard.armedAt = spentMs;
      return true;
    }
    function guardResponse() {
      return { kind: 'guard', guestIndex: sp.guard.guestIndex, orderIndex: sp.guard.orderIndex, plateIndex: sp.guard.plateIndex, dishId: sp.guard.dishId, lo: sp.guard.lo, hi: sp.guard.hi, special: { effect: 'guard', guard: cloneGuard() } };
    }
    function cloneGuard() { return Object.assign({}, sp.guard); }

    // ------------------------------------------------------------------ 初始特殊布置
    function addAhaToken() {
      if (sp.isSpecial) return;
      if (board.includes(G)) return;
      const cells = emptyCells(false);
      if (!cells.length) return;
      const idx = cells[pickIndex(random, cells.length)];
      board[idx] = G;
    }
    function installSpecial() {
      if (sp.isSpecial) {
        for (let i = 0; i < BOARD_SIZE; i += 1) if (board[i] === G) board[i] = null;
        const indices = shuffle(Array.from({ length: BOARD_SIZE }, (_, i) => i), random);
        const pairs = () => indices.filter(i => eligibleIce(i) && board.indexOf(board[i]) !== board.lastIndexOf(board[i]));
        if (specialKind === 'ice') {
          sp.ice = [];
          // 先选非订单配对，每种只取一格；候补允许同种，不允许重复格。
          const choices = pairs().sort((a, b) => Number(orders.includes(board[a])) - Number(orders.includes(board[b])));
          for (const i of choices) {
            if (!sp.ice.some(j => board[j] === board[i])) sp.ice.push(i);
            if (sp.ice.length === 3) break;
          }
          for (const i of indices) {
            if (sp.ice.length === 3) break;
            if (eligibleIce(i)) sp.ice.push(i);
          }
          sp.ice.sort((a, b) => a - b);
          sp.beats = [];
          sp.melted = false;
          sp.nextSpread = 5000;
          sp.warn = -1;
          sp.noBlow36 = true;
        } else if (specialKind === 'rain') {
          const empty = indices.filter((i) => board[i] === null);
          const matching = pairs();
          const score = i => [4, 5].filter(cols => matching.some(j => neighbors(i, j, cols))).length;
          sp.wet = empty.sort((a, b) => score(b) - score(a)).slice(0, 2);
          sp.wiped36 = false;
        } else if (specialKind === 'ghost') {
          const empty = indices.filter((i) => board[i] === null).slice(0, 3);
          for (const i of empty) board[i] = G;
          sp.trio = shuffle(empty.slice(), random).map((i, c) => ({ i, c, due: 3000 + c * 1600, done: false, hidden: false, disguise: -1 }));
          sp.caught = 0;
        } else if (specialKind === 'luck') {
          sp.lucky = 0;
        } else if (specialKind === 'feast') {
          sp.seconds = 45;
          totalMs = 45000;
          timeLeftMs = 45000;
          board.fill(null);
          sp.served = 0;
          orders = [-1, -1, -1];
          servedCount = 0;
          for (let g = 0; g < GUEST_COUNT; g += 1) replenish(g);
          sp.score = 0;
        } else if (specialKind === 'treasure' || specialKind === 'cake' || specialKind === 'night') {
          sp.seconds = 30;
          totalMs = 30000;
          timeLeftMs = 30000;
          board.fill(null);
          if (specialKind === 'treasure') {
            sp.score = 0;
            sp.fastWaves = 0;
            sp.errors = 0;
            startTreasureWave();
          } else if (specialKind === 'cake') {
            sp.layers = [];
            sp.lives = 3;
            sp.combo = 0;
            sp.perfect = 0;
            sp.origin = 0;
            sp.drop = null;
          } else if (specialKind === 'night') {
            sp.dishes = shuffle(MEAL_SET.slice(), random).slice(0, 6);
            sp.list = shuffle(sp.dishes.slice(), random).slice(0, 5);
            sp.step = 0;
            sp.peek = 1;
            sp.peekUntil = 0;
            sp.errors = 0;
            sp.show = 0;
            sp.answerAt = 0;
          }
        }
      } else if (prankMode) {
        sp.bites = 0;
        sp.pranked = false;
        sp.beats = [];
        sp.revealed = false;
        sp.fedKinds = [];
        sp.rich = 0;
        sp.oops = false;
        addAhaToken();
      } else {
        addAhaToken();
      }
    }

    function replenish(g) {
      const cur = orders.filter((v) => v >= 0);
      const pool = MEAL_SET.filter((id) => !cur.includes(id) && id !== sp.last);
      const dish = pool.length ? pool[pickIndex(random, pool.length)] : MEAL_SET[pickIndex(random, MEAL_SET.length)];
      sp.last = dish;
      orders[g] = dish;
      const empties = shuffle(emptyCells(false), random);
      for (let k = 0; k < 2 && empties.length; k += 1) board[empties.pop()] = dish - 1;
    }

    function startTreasureWave() {
      sp.grid = new Array(9).fill(null);
      const ids = shuffle(Array.from({ length: 9 }, (_, i) => i), random);
      sp.grid[ids[0]] = TREASURE_TOKENS[[0, 0, 1, 1, 1, 2][pickIndex(random, 6)]];
      sp.grid[ids[1]] = TREASURE_TOKENS[[0, 0, 1, 1, 2][pickIndex(random, 5)]];
      sp.grid[ids[2]] = TREASURE_TOKENS[3];
      sp.waveStart = spentMs;
      sp.nextWave = Math.max((sp.nextWave || 0) + 1150, spentMs + 1000);
    }

    function cakeScore() {
      const n = sp.layers.length;
      return 15 * n + 17 * sp.perfect + (n === 8 && sp.perfect === 8 && sp.lives === 3 ? 44 : 0);
    }
    if (saved) {
      // 已校验快照指纹，说明只使用本版文案，不让旧奖励说明阻断续玩。
      saved.special.rule = sp.rule;
      if (!validRound(saved, sp, level)) return null;
      sp = saved.special;
      sp.extra = sp.coins = 0;
    } else installSpecial();

    // 只适配 51.0 kitchen46 的事件和回合视图。规则持有同一个 round；
    // k46、上菜顺序只属于本次尝试，跨关计数和已达成证据写入 profile.stats。
    const initialProof36 = { path: '', remade: false, ready: false };
    if (!saved && !isSpecial && !levelInfo.isGem && levelInfo.menuIndex === 0 && foods[0]?.familyKey === 'strawberry') {
      initialProof36.berries = board.flatMap((value, index) => value === 0 ? [index] : []);
    }
    const round = {
      n: safeIndex, replay, mode: isSpecial ? 'special' : prankMode, special: isSpecial ? sp : null,
      board, orders, proof36: saved ? saved.proof36 : initialProof36, k46: saved ? saved.k46 : {},
      get servedCount() { return servedCount; },
      get spent() { return spentMs; },
      get bites() { return sp.bites || 0; },
      get guardOutcome() { return sp.guard.outcome; },
      get interruption() { return sp.guard.pending ? sp.guard : null; },
      get status() { return playing() ? 'play' : status; },
      get result() { return result && { perfect: result.perfect, repeat: replay }; },
    };

    function proofReady() {
      if (isSpecial || levelInfo.isGem || servedCount !== 0) return false;
      const want = activeOrders();
      if (want.length !== 3) return false;
      const available = board.slice();
      for (const dishId of want) {
        const index = available.indexOf(dishId);
        if (index < 0) return false;
        available[index] = null;
      }
      return true;
    }
    function proofSnapshot() {
      const t = round.proof36 || {};
      return {
        path: typeof t.path === 'string' ? t.path : '',
        remade: !!t.remade,
        berries: Array.isArray(t.berries) ? t.berries.slice() : [],
        ready: !!t.ready,
        miss: t.miss ? Object.assign({}, t.miss, { made: Array.isArray(t.miss.made) ? t.miss.made.slice() : [] }) : null,
      };
    }
    function markProofReady() {
      const t = round.proof36;
      if (!t || t.ready || !proofReady()) return false;
      t.ready = true;
      return true;
    }
    function noteProofMove(a, b, action) {
      const t = round.proof36;
      if (!t) return false;
      if (Array.isArray(t.berries) && t.berries.length) {
        t.berries = t.berries.filter((index) => index !== a && index !== b);
      }
      const miss = t.miss;
      if (miss && spentMs - miss.at <= 5000) {
        if (action.kind === 'move') {
          miss.made = miss.made.map((index) => index === a ? b : index === b ? a : index);
        } else {
          miss.made = miss.made.filter((index) => index !== a && index !== b);
          if (action.kind === 'merge' && board[b] === miss.id) miss.made.push(b);
        }
      }
      return markProofReady();
    }
    function noteProofDelivery(guestIndex, dishId, plateIndex) {
      const t = round.proof36;
      if (!t) return false;
      if (t.path.length < 24) t.path += guestIndex;
      const miss = t.miss;
      if (miss && guestIndex === miss.n && dishId === miss.id && spentMs >= miss.at && spentMs - miss.at <= 5000 && miss.made.includes(plateIndex)) {
        t.remade = true;
      }
      if (miss) miss.made = miss.made.filter((index) => index !== plateIndex);
      if (t.berries) t.berries = t.berries.filter(i => i !== plateIndex);
    }
    if (!saved) markProofReady();
    const track = opts.profile?.stats ? DATA.createMedalRules(opts.profile, null, round).kitchen46 : () => {};
    function studyGuest(guestIndex) {
      if (!playing() || sp.guard.pending || !validGuest(guestIndex) || orderFor(guestIndex) < 0 ||
          ['treasure', 'cake', 'night'].includes(specialKind)) return false;
      track('study', { n: guestIndex, id: orderFor(guestIndex) });
      return true;
    }

    // ------------------------------------------------------------------ 结束与结算
    function finish(perfect, extraOpts) {
      if (!playing()) return result;
      const o = extraOpts || {};
      const payout = o.lost ? 0 : core.CLEAR_COINS;
      result = {
        perfect: !!perfect,
        spentMs,
        timeLeftMs,
        totalTimeMs: totalMs,
        perfectLimitSeconds: levelInfo.perfectLimitSeconds,
        basePay: payout,
        bonus: 0, eventPay: 0, extra: 0, paid: 0,
        score: o.score ?? null,
        payout,
        label: o.label || '',
        specialKind: specialKind || null,
      };
      status = o.lost ? 'lost' : 'won';
      if (o.lost) result.perfect = false;
      sp.active = false;
      sp.guard.pending = false;
      sp.guard.active = false;
      return result;
    }
    function finishWin(perfect, extraOpts) {
      finish(perfect, extraOpts);
      track('event24'); // 收工、超时达标、小游戏；普通上菜和第 24 盘只发 serve。
      return Object.assign({ kind: 'won' }, result);
    }
    function finishLoss() {
      finish(false, { lost: true, label: '时间到' });
      track('lost');
      return Object.assign({ kind: 'lost' }, result);
    }

    // ------------------------------------------------------------------ 核心动作
    function tapCell(index) {
      if (!playing()) return { kind: 'invalid', reason: 'ended' };
      if (sp.guard.pending) return { kind: 'invalid', reason: 'guard' };
      if (!validCell(index)) return { kind: 'invalid', reason: 'index' };
      if (specialKind && ['treasure', 'cake', 'night'].includes(specialKind)) {
        return { kind: 'invalid', reason: 'special' };
      }
      const val = board[index];
      if (val === G) {
        if (specialKind === 'ghost') {
          const t = sp.trio && sp.trio.find((o) => o.i === index && !o.done);
          if (!t) return { kind: 'invalid', reason: 'aha' };
          started = true;
          t.done = true;
          board[index] = null;
          selected = -1;
          sp.caught += 1;
          const msg = sp.caught === 3 ? '全抓到了！' : ['红', '蓝', '黄'][t.c] + '嘟嘟被逮住了！';
          emit('catch');
          track('caught46', { p: index, cols: COLS });
          return { kind: 'catch', index, caught: sp.caught, msg, special: { effect: 'catch' } };
        }
        if (selected >= 0) return combine(selected, index, false);
        if (prankMode === 'bun' && !sp.pranked) {
          started = true;
          sp.pranked = true;
          sp.revealed = true;
          board[index] = null;
          track('trick', { p: index, cols: COLS });
          return { kind: 'expose', index, msg: '抓到假面包啦！' };
        }
        if (prankMode === 'gift' && merges > 0 && !sp.pranked) {
          started = true;
          sp.pranked = true;
          const want = [0, 1, 2].map(orderFor).filter((id) => id >= 0);
          const dish = want.sort((a, b) => deficit(b, true) - deficit(a, true))[0];
          board[index] = dish;
          // 嘟嘟已让出格子。回礼不再占格，也不重新生成礼物或改变补货。
          sp.canReturnGift = true;
          markProofReady();
          track('trick', { p: index, cols: COLS });
          return { kind: 'gift', index, dishId: dish, msg: '收到' + foods[dish].name + '，选中食物可回礼给嘟嘟' };
        }
        return { kind: 'invalid', reason: 'aha' };
      }
      // 点两种不同食材只会改选，交换食材必须拖动。
      if (selected === -1 || (val !== null && val !== board[selected])) {
        if (val === null) return { kind: 'invalid', reason: 'empty', index };
        selected = index;
        return { kind: 'select', index };
      }
      if (selected === index) { selected = -1; return { kind: 'deselect', index }; }
      return combine(selected, index, false);
    }

    function deficit(id, forRecipe = false) {
      const fam = Math.floor(id / 4), tier = id % 4;
      let have = 0;
      for (let i = 0; i < BOARD_SIZE; i += 1) {
        const item = board[i];
        // 做法按案板现有同系材料估算且不能把高阶菜拆回去；普通取材保留天气口径。
        if (item !== null && item < G && Math.floor(item / 4) === fam && item <= id) {
          have += 1 << (item % 4);
        }
      }
      return Math.max(0, (1 << tier) - have);
    }
    function isIced(i) { return !!(sp.ice && sp.ice.includes(i)); }
    function eligibleIce(i) {
      return validCell(i) && board[i] !== null && board[i] < G && board[i] % 4 < MAX_TIER && !isIced(i);
    }
    function spreadIce() {
      if (!sp.ice || !sp.ice.length || sp.ice.length >= 5) return false;
      if (sp.warn < 0 && spentMs >= sp.nextSpread - 2000) {
        const spots = [];
        for (let i = 0; i < BOARD_SIZE; i += 1) {
          if (eligibleIce(i) && sp.ice.some((p) => neighbors(i, p))) spots.push(i);
        }
        if (spots.length) {
          sp.warn = spots[pickIndex(random, spots.length)];
          sp.nextSpread = Math.max(sp.nextSpread, spentMs + 1900);
        } else {
          sp.nextSpread = spentMs + 5000;
          return false;
        }
        return true;
      }
      if (spentMs < sp.nextSpread) return false;
      const warned = sp.warn;
      sp.warn = -1;
      sp.nextSpread = spentMs + 5000;
      if (eligibleIce(warned) && sp.ice.some((p) => neighbors(warned, p))) {
        sp.ice.push(warned);
      }
      return true; // 即使预警格已被移空，也要擦掉预警。
    }
    function isWet(i) { return !!(sp.wet && sp.wet.includes(i)); }

    function combine(a, b, drag) {
      const prev = sp.pranked, lucky = sp.lucky;
      const res = moveOrMerge(a, b);
      const pair = { j: a, b, cols: COLS };
      if (res.kind === 'bite') track('bite', { ...pair, food: res.foodId, ready: res.ready });
      else if (res.kind === 'merge') track('merge', { ...pair, trigger: !prev && sp.pranked, drag, lucky: sp.lucky > lucky });
      else if (res.kind === 'move') track('move46', pair);
      if (res.kind !== 'invalid') {
        noteProofMove(a, b, res);
        selected = -1;
      }
      return res;
    }

    function feed(foodIndex, guestIndex) {
      const foodId = board[foodIndex];
      board[foodIndex] = null;
      const ready = activeOrders().includes(foodId);
      sp.bites += 1;
      if (ready) sp.oops = true;
      sp.fedKinds.push(Math.floor(foodId / 4));
      if (foodId % 4 === 3) sp.rich = (sp.rich || 0) + 1;
      started = true;
      if (sp.bites === 3 && guestIndex !== null) { board[guestIndex] = null; sp.pranked = true; }
      return { kind: 'bite', at: guestIndex, foodId, ready, bites: sp.bites, rich: sp.rich || 0,
        fedKinds: sp.fedKinds.slice(), msg: sp.bites === 3 ? '第三口，嘟嘟撑得飘走了！' : '嘟嘟偷吃了食材，取食材能补回' };
    }

    function returnGift() {
      if (!playing() || sp.guard.pending || !sp.canReturnGift || !validCell(selected) || !dish(board[selected])) {
        return { kind: 'invalid', reason: 'return-gift' };
      }
      const i = selected;
      sp.canReturnGift = false;
      const bite = feed(i, null);
      selected = -1;
      noteProofMove(i, i, bite);
      track('bite', { j: i, b: i, cols: COLS, food: bite.foodId, ready: bite.ready });
      return { ...bite, afterGift: true, msg: '嘟嘟吃掉了' + foods[bite.foodId].name + '，开心地挥了挥手！' };
    }

    function moveOrMerge(a, b) {
      if (!playing()) return { kind: 'invalid', reason: 'ended' };
      if (!validCell(a) || !validCell(b) || a === b) return { kind: 'invalid', reason: 'index' };
      const x = board[a], y = board[b];
      if (x === null) return { kind: 'invalid', reason: 'empty' };
      if (x === G || y === G) {
        if (specialKind === 'ghost') return { kind: 'invalid', reason: 'aha', msg: '直接点一下，抓住嘟嘟！' };
        const p = x === G ? a : b;
        const f = x === G ? b : a;
        if (y === null) { board[b] = x; board[a] = null; started = true; selected = -1; return { kind: 'move', from: a, to: b }; }
        return feed(f, p);
      }
      if (sp.isSpecial && specialKind && ['treasure', 'cake', 'night'].includes(specialKind)) return { kind: 'invalid', reason: 'special' };
      if (isWet(b)) return { kind: 'invalid', reason: 'slippery', msg: '在积水上下左右合成就能擦干' };
      if ((isIced(a) || isIced(b)) && x !== y) return { kind: 'invalid', reason: 'frozen', msg: '用一份相同的食材来解冻' };
      started = true;
      if (x !== y) {
        board[a] = y; board[b] = x; selected = -1;
        return { kind: 'move', from: a, to: b };
      }
      if (x % 4 === MAX_TIER) return { kind: 'invalid', reason: 'max', at: a };
      board[a] = null;
      board[b] = x + 1;
      merges += 1;
      selected = -1;
      let msg = '';
      // 合并后的特殊效果
      if (specialKind === 'ice' && sp.ice && sp.ice.length) {
        sp.beats = sp.beats.filter((t) => spentMs - t <= 4000);
        sp.beats.push(spentMs);
        const blow = sp.beats.length >= 3;
        if (blow) sp.noBlow36 = false;
        const near = (i) => i === a || i === b || neighbors(a, i) || neighbors(b, i);
        if (sp.warn >= 0 && near(sp.warn)) {
          sp.warn = -1;
          sp.nextSpread = spentMs + 5000;
        }
        const fx = [];
        sp.ice = sp.ice.filter((i) => { if (blow || near(i)) { fx.push(i); return false; } return true; });
        if (!sp.ice.length && !sp.melted) {
          sp.melted = true;
          sp.warn = -1;
          msg = blow ? '全部吹走！' : '全部解冻！';
          emit('ice-clear');
        } else if (fx.length) {
          msg = blow ? '呼——吹走了一大片冰！' : '咔嚓！冰块融化啦';
          emit('ice-thaw');
        }
      }
      if (specialKind === 'rain' && sp.wet && sp.wet.length) {
        const removed = [];
        sp.wet = sp.wet.filter((i) => { if (neighbors(a, i) || neighbors(b, i) || i === a || i === b) { removed.push(i); return false; } return true; });
        if (removed.length >= 2) sp.wiped36 = true;
        if (removed.length) { msg = sp.wet.length ? '擦干一格积水！' : '案板全擦干啦！'; emit('rain-wipe'); }
      }
      if (specialKind === 'luck') {
        const next = x + 1;
        if (next % 4 < MAX_TIER && !orders.includes(next) && orders.some((o) => o > next && Math.floor(o / 4) === Math.floor(next / 4)) && (!sp.lucky || bound(random) < 0.25)) {
          board[b] = x + 2;
          sp.lucky = (sp.lucky || 0) + 1;
          msg = '幸运连升！直接做出' + foods[x + 2].name;
          emit('luck-upgrade');
        }
      }
      // 捣乱的合并触发
      let prank = '';
      if (!sp.isSpecial && prankMode && !sp.pranked) {
        const g = board.indexOf(G);
        if (g >= 0) {
          if (prankMode === 'gift' && merges === 1) msg = '嘟嘟带了礼物，点它收下！';
          if (prankMode === 'sneeze' && merges === 2) {
            // 同原版 moveBoard36：不吹当前可交付的菜；空格参与轮转。
            const waiting = [0, 1, 2].map(orderFor);
            const spots = shuffle(board.flatMap((v, i) => i !== b && i !== g && !waiting.includes(v) ? [i] : []), random).slice(0, 8);
            if (spots.length > 1) {
              round.k46.sneeze = spots;
              const proof = round.proof36;
              if (proof.berries) proof.berries = proof.berries.filter(i => !spots.includes(i));
              if (proof.miss) proof.miss.made = proof.miss.made.map(i => spots.includes(i) ? spots[(spots.indexOf(i) + 1) % spots.length] : i);
              const last = board[spots[spots.length - 1]];
              for (let k = spots.length - 1; k > 0; k -= 1) board[spots[k]] = board[spots[k - 1]];
              board[spots[0]] = last;
            }
            sp.pranked = true;
            prank = 'sneeze';
            msg = '阿嚏！食材换位置了';
            emit('sneeze');
          }
          if (prankMode === 'judge') {
            sp.beats = sp.beats.filter((t) => spentMs - t <= 8000);
            sp.beats.push(spentMs);
            if (sp.beats.length >= 3) { board[g] = null; sp.pranked = true; prank = 'judge'; msg = '监工溜了，空出一格！'; emit('judge'); }
          }
        }
      }
      return { kind: 'merge', from: a, to: b, newId: board[b], name: foods[board[b]].name, msg, prank: prank || null };
    }

    function dragDrop(from, to) {
      if (!playing()) return { kind: 'invalid', reason: 'ended' };
      if (sp.guard.pending) return { kind: 'invalid', reason: 'guard' };
      if (!validCell(from) || !validCell(to) || from === to) return { kind: 'invalid', reason: 'index' };
      if (specialKind && ['treasure', 'cake', 'night'].includes(specialKind)) return { kind: 'invalid', reason: 'special' };
      if (board[from] === null) return { kind: 'invalid', reason: 'empty' };
      return combine(from, to, true);
    }

    function tryDeliver(guestIndex, plateIndex, method) {
      const orderIndex = orderIndexFor(guestIndex);
      if (orderIndex < 0) return { kind: 'invalid', reason: 'guest-done' };
      const dishId = orders[orderIndex];
      if (!validCell(plateIndex) || board[plateIndex] !== dishId) return { kind: 'invalid', reason: 'wrong-dish', name: foods[dishId].name };
      if (isIced(plateIndex)) return { kind: 'invalid', reason: 'frozen' };
      if (isWet(plateIndex)) return { kind: 'invalid', reason: 'slippery' };
      const info = { guestIndex, orderIndex, plateIndex, dishId, method: method || 'tap' };
      if (guardEligible() && armGuard(info)) return guardResponse();
      return deliver(info, false);
    }
    function tapGuest(guestIndex) {
      if (!playing()) return { kind: 'invalid', reason: 'ended' };
      if (sp.guard.pending) return { kind: 'invalid', reason: 'guard' };
      if (!validGuest(guestIndex)) return { kind: 'invalid', reason: 'guest' };
      if (specialKind && ['treasure', 'cake', 'night'].includes(specialKind)) return { kind: 'invalid', reason: 'special' };
      const orderIndex = orderIndexFor(guestIndex);
      if (orderIndex < 0) return { kind: 'invalid', reason: 'guest-done' };
      const dishId = orders[orderIndex];
      const available = (i) => board[i] === dishId && !isIced(i) && !isWet(i);
      const plateIndex = selected >= 0 && available(selected) ? selected : board.findIndex((_, i) => available(i));
      if (plateIndex < 0) return { kind: 'invalid', reason: 'no-dish', name: foods[dishId].name, dishId, guestIndex };
      return tryDeliver(guestIndex, plateIndex, 'tap');
    }
    function dropOnGuest(fromIndex, guestIndex, method) {
      if (!playing()) return { kind: 'invalid', reason: 'ended' };
      if (sp.guard.pending) return { kind: 'invalid', reason: 'guard' };
      if (!validCell(fromIndex) || !validGuest(guestIndex)) return { kind: 'invalid', reason: 'guest' };
      if (specialKind && ['treasure', 'cake', 'night'].includes(specialKind)) return { kind: 'invalid', reason: 'special' };
      if (board[fromIndex] === null) return { kind: 'invalid', reason: 'empty' };
      const orderIndex = orderIndexFor(guestIndex);
      if (orderIndex < 0) return { kind: 'invalid', reason: 'guest-done' };
      const dishId = orders[orderIndex];
      if (board[fromIndex] !== dishId) return { kind: 'invalid', reason: 'wrong-dish', name: foods[dishId].name };
      // The reference treats every pointer/gesture delivery (drag onto a
      // diner, upward swipe, or past-edge release) as air=true.  Keep the
      // explicit legacy 'drop' label for callers/tests that model a
      // non-gesture delivery.
      return tryDeliver(guestIndex, fromIndex, method === 'swipe' || method === 'drag' ? 'swipe' : 'drop');
    }
    function deliver(info, viaGuard, back46 = false) {
      if (!playing() || board[info.plateIndex] !== info.dishId) return { kind: 'invalid', reason: 'empty' };
      started = true;
      selected = -1;
      board[info.plateIndex] = null;
      orders[info.orderIndex] = -1;
      servedCount += 1;
      // 最后一份也要带上客人与菜品；主动收工或超时结算不产生新一份上菜事件。
      const delivery = Object.assign({ kind: 'served', viaGuard: !!viaGuard }, info);
      noteProofDelivery(info.guestIndex, info.dishId, info.plateIndex);
      if (specialKind === 'feast') {
        sp.served = servedCount;
        sp.score = feastScore(sp.served);
        if (sp.served >= 24) {
          finish(true, { score: sp.score, label: '狂欢 · 已上 ' + sp.served + ' 份' });
        } else {
          replenish(info.guestIndex);
          delivery.msg = '已上 ' + sp.served + ' 份';
        }
      } else if (servedCount === orders.length) {
        const perfect = spentMs <= levelInfo.perfectLimitSeconds * 1000;
        finish(perfect, { label: perfect ? '完美上菜' : '上齐啦' });
      }
      track('serve', {
        id: info.dishId, n: info.guestIndex, p: info.plateIndex, cols: COLS, guarded: viaGuard,
        air: info.method === 'swipe', button46: info.method === 'tap', back46,
      });
      return result ? Object.assign(delivery, { kind: 'won' }, result) : delivery;
    }
    function guardAction(pos, back46 = false) {
      if (!playing()) return { kind: 'invalid', reason: 'ended' };
      if (!sp.guard.pending) return { kind: 'invalid', reason: 'guard' };
      if (!Number.isFinite(pos) || pos < 0 || pos > 1) return { kind: 'invalid', reason: 'guard' };
      const info = { guestIndex: sp.guard.guestIndex, orderIndex: sp.guard.orderIndex, plateIndex: sp.guard.plateIndex, dishId: sp.guard.dishId, method: sp.guard.method };
      sp.guard.pending = false;
      sp.guard.active = false;
      sp.guard.done = true;
      if (pos < sp.guard.lo || pos > sp.guard.hi) {
        sp.guard.outcome = 'miss';
        sp.guard.misses += 1;
        if (validCell(info.plateIndex)) board[info.plateIndex] = null;
        round.proof36.miss = { n: info.guestIndex, id: info.dishId, at: spentMs, made: [] };
        noteProofMove(info.plateIndex, info.plateIndex, { kind: 'miss' });
        selected = -1;
        track('miss46', { p: info.plateIndex, cols: COLS });
        return { kind: 'guard-miss', id: info.dishId, p: info.plateIndex, n: info.guestIndex, msg: '点偏了，这道菜要重做' };
      }
      sp.guard.outcome = 'hit';
      sp.guard.hits += 1;
      const res = deliver(info, true, back46 === true);
      if (res && (res.kind === 'served' || res.kind === 'won')) res.guardHit = true;
      return res;
    }

    // ------------------------------------------------------------------ 补货/撤下
    function restockForRecipe(guestIndex, dishId) {
      return restock({ guestIndex, dishId });
    }
    function restock(recipe) {
      if (!playing()) return { kind: 'invalid', reason: 'ended' };
      if (sp.guard.pending) return { kind: 'invalid', reason: 'guard' };
      if (specialKind && ['treasure', 'cake', 'night'].includes(specialKind)) return { kind: 'invalid', reason: 'special' };
      if (recipe) {
        const { guestIndex, dishId } = recipe;
        if (!validGuest(guestIndex) || !Number.isInteger(dishId) || dishId < 0 || dishId >= G || orderFor(guestIndex) !== dishId) {
          return { kind: 'invalid', reason: 'recipe-order' };
        }
        if (!deficit(dishId, true)) return { kind: 'invalid', reason: 'recipe-enough' };
      }
      const empties = shuffle(emptyCells(true), random);
      if (!empties.length) return { kind: 'full' };
      const limit = Math.min(empties.length, 4);
      // 参考 stock() 把冰冻格仍算作现有食材，并把未成菜的冰冻副本放进
      // 空格作为补充份额；把空的 available 直接抹掉会改变冰关补料结果。
      const icedShare = !recipe && sp.ice?.length
        ? sp.ice.map(i => board[i]).filter(value =>
          value != null && !board.some((v, j) => v === value && !isIced(j)))
        : [];
      const bag = recipe || pantry
        ? core.stockItems(board, orders, pantry, limit, recipe?.dishId, icedShare)
        : [];
      // 没有备料队列的教学盘仍按三位客人轮流补基础原料。
      if (!recipe && !pantry) {
        const missing = [];
        for (const dishId of activeOrders()) {
          const need = deficit(dishId);
          if (need > 0) missing.push({ fam: Math.floor(dishId / 4) * 4, need });
        }
        let guardLoop = 0;
        while (bag.length < limit && missing.some((m) => m.need > 0) && guardLoop < 64) {
          guardLoop += 1;
          for (let k = 0; k < missing.length && bag.length < limit; k += 1) if (missing[k].need > 0) { bag.push(missing[k].fam); missing[k].need -= 1; }
        }
        if (!bag.length) { const bases = [0, 4, 8, 12]; while (bag.length < limit) bag.push(bases[pickIndex(random, bases.length)]); }
      }
      const added = [];
      for (let i = 0; i < bag.length && empties.length; i += 1) { const idx = empties.pop(); board[idx] = bag[i]; added.push(idx); }
      markProofReady();
      started = true;
      if (recipe) selected = -1;
      if (added.length) track('supply', { fromRecipe: !!recipe, slots: added, cols: COLS });
      return { kind: 'stocked', added, items: bag, count: added.length, ...(recipe ? { fromRecipe: true } : {}) };
    }
    function discard(index) {
      if (!playing()) return { kind: 'invalid', reason: 'ended' };
      if (sp.guard.pending) return { kind: 'invalid', reason: 'guard' };
      if (!validCell(index) || board[index] === null) return { kind: 'invalid', reason: 'empty' };
      if (board[index] === G) return { kind: 'invalid', reason: 'aha' };
      if (isIced(index)) return { kind: 'invalid', reason: 'frozen' };
      const foodId = board[index];
      board[index] = null;
      noteProofMove(index, index, { kind: 'discard' });
      if (selected === index) selected = -1;
      track('bin46', { p: index, cols: COLS });
      return { kind: 'discard', index, foodId };
    }

    // ------------------------------------------------------------------ 小游戏动作
    function tapSpecial(index) {
      if (!playing()) return { kind: 'invalid', reason: 'ended' };
      if (sp.guard.pending) return { kind: 'invalid', reason: 'guard' };
      if (!specialKind) return { kind: 'invalid', reason: 'special' };
      const mini = ['treasure', 'cake', 'night', 'feast'].includes(specialKind);
      if (!started) {
        if (mini) {
          if (index === -1) { started = true; sp.started = true; return { kind: 'special-start', msg: '开始！' }; }
          return { kind: 'invalid', reason: 'not-started' };
        }
        return { kind: 'invalid', reason: 'special' };
      }
      if (specialKind === 'feast') {
        if (index === -1 || index === undefined) {
          if (sp.served < 5) return { kind: 'invalid', reason: 'not-enough' };
          sp.manual36 = true;
          return finishWin(sp.served >= 9, { score: sp.score, label: '狂欢 · 已上 ' + sp.served + ' 份' });
        }
        return { kind: 'invalid', reason: 'special' };
      }
      if (specialKind === 'treasure') {
        if (index === -1 || index === undefined) {
          if (sp.score < 100) return { kind: 'invalid', reason: 'not-enough' };
          sp.manual36 = true;
          return finishWin(sp.score >= 220, { score: sp.score, label: sp.score + ' 分 · 双收 ' + sp.fastWaves + ' 波' });
        }
        if (!Number.isInteger(index) || index < 0 || index >= 9) return { kind: 'invalid', reason: 'index' };
        const tok = sp.grid[index];
        if (!tok) return { kind: 'invalid', reason: 'empty' };
        // 51.0 miniAct：误点也要进序列（0），打断连续按套收取。
        const points = tok.value, f = sp;
        const type46=points===5?1:points===10?2:points===30?4:0;
        f.types46=(f.types46||0)|type46;
        f.seq46=((f.seq46||'')+type46).slice(-6);
        if(f.seq46==='124124')f.twice46=true;
        sp.grid[index] = null;
        if (points === 10) sp.shells36 += 1;
        sp.score = Math.max(0, sp.score + points);
        if (points < 0) sp.errors += 1;
        else if (spentMs - sp.waveStart <= 800 && !sp.grid.some(t => t && t.value > 0)) sp.fastWaves += 1;
        if (sp.fastWaves >= 23 && sp.errors === 0 && sp.score >= 100) {
          return finishWin(true, { score: sp.score, label: sp.score + ' 分 · 双收 ' + sp.fastWaves + ' 波' });
        }
        return { kind: 'special-action', score: sp.score, fastWaves: sp.fastWaves, msg: tok.value < 0 ? '嘟嘟 -10' : '+' + tok.value };
      }
      if (specialKind === 'cake') {
        if (index !== -1 && index !== 0 && index !== undefined) return { kind: 'invalid', reason: 'index' };
        if (sp.drop) return { kind: 'invalid', reason: 'drop' };
        if (timeLeftMs <= 0 || sp.layers.length >= 8) return { kind: 'invalid', reason: 'full' };
        // Releasing starts a short fall; the layer is committed only after
        // cakeStep has waited through contact/settling time.
        const elapsed = Math.max(0, spentMs - (sp.origin || 0));
        sp.drop = cakeRelease(elapsed);
        return { kind: 'special-action', msg: '放手啦，蛋糕落下中', released: true, drops: 3 - sp.lives };
      }
      if (specialKind === 'night') {
        if (index === -1 || index === undefined) return { kind: 'invalid', reason: 'index' };
        if (sp.show < 5) return { kind: 'invalid', reason: 'memorize' };
        if (!sp.dishes.includes(index)) return { kind: 'invalid', reason: 'index' };
        if (sp.list[sp.step] !== index) {
          sp.errors += 1;
          if (sp.errors >= 3) return finishLoss();
          return { kind: 'special-action', msg: '这位没点这个，再想想？', errors: sp.errors };
        }
        if (sp.step === 0) sp.first36 = sp.errors;
        sp.step += 1;
        if (sp.step === 5) {
          const ms = Math.max(0, spentMs - (sp.answerAt || 0));
          const perfect = sp.errors === 0 && sp.peek === 1;
          const score = perfect ? (ms <= 1800 ? 300 : 220 + Math.max(0, Math.floor((6000 - ms) / 100)))
            : 220 - 40 * (1 - sp.peek) - 30 * sp.errors;
          return finishWin(perfect, { score, label: '点菜用时 ' + (ms / 1000).toFixed(2) + ' 秒' });
        }
        return { kind: 'special-action', msg: '第 ' + sp.step + ' 份送到啦' };
      }
      return { kind: 'invalid', reason: 'special' };
    }
    function cakeGoal() {
      // Keep the centre of mass supported while reserving room for every
      // remaining layer, matching the original tower constraint.
      const a = sp.layers || [];
      const n = a.length;
      const top = n ? a[n - 1] : 50;
      const load = Math.max(1, 8 - n);
      let lo = Math.max(16, top - (n ? 14 : 18));
      let hi = Math.min(84, top + (n ? 14 : 18));
      let mass = 0;
      for (let j = n - 1; j >= 0; j -= 1) {
        mass += a[j];
        const count = n - j + load;
        const left = Math.max(j ? a[j - 1] - 15 : 31, a[j] - 15);
        const right = Math.min(j ? a[j - 1] + 15 : 69, a[j] + 15);
        lo = Math.max(lo, (left * count - mass) / load);
        hi = Math.min(hi, (right * count - mass) / load);
      }
      if (hi - lo < 9) {
        lo = Math.max(16, top - 10);
        hi = Math.min(84, top + 10);
      }
      return { lo, hi, mid: (lo + hi) / 2, gold: 3.25 };
    }
    function cakeCarrier(elapsed) {
      const turn = (sp.layers ? sp.layers.length : 0) + 3 - sp.lives;
      const periods = [1630, 1810, 1490, 1720, 1540, 1790, 1570, 1670];
      const period = periods[((turn % periods.length) + periods.length) % periods.length];
      const w = Math.PI * 1000 / period;
      const dir = turn % 2 ? 1 : -1;
      const phase = w * Math.max(0, elapsed) / 1000;
      return { x: 50 + dir * 30 * Math.cos(phase), v: -dir * 30 * w * Math.sin(phase) };
    }
    function cakeRelease(elapsed) {
      const carrier = cakeCarrier(elapsed);
      const height = 70 - 7.6 * (sp.layers ? sp.layers.length : 0);
      const ms = 480 * Math.sqrt(height / 70);
      const decay = Math.exp(-ms / 300);
      const land = carrier.x + 0.30 * carrier.v * (1 - decay);
      const end = land + 0.041 * carrier.v * decay;
      const goal = cakeGoal();
      const miss = end < goal.lo || end > goal.hi;
      const perfect = Math.abs(end - goal.mid) <= goal.gold;
      return {
        elapsed, x: carrier.x, v: carrier.v, ms, land, end, miss, perfect,
        sign: end < goal.mid ? -1 : 1, mid: goal.mid, age: 0,
        stop: ms + (miss ? 530 : (sp.layers.length === 7 ? 540 : 245)),
      };
    }
    function cakeStep(amount) {
      if (!sp.drop) return false;
      sp.drop.age += amount;
      if (sp.drop.age < sp.drop.stop) return true;
      const drop = sp.drop;
      sp.drop = null;
      sp.origin = spentMs;
      if (drop.miss) {
        sp.combo = 0;
        if (--sp.lives <= 0) {
          finishLoss();
        }
        return true;
      }
      sp.layers.push(drop.end);
      sp.combo = drop.perfect ? (sp.combo || 0) + 1 : 0;
      if (drop.perfect) sp.perfect += 1;
      if (sp.layers.length >= 8) {
        finishWin(sp.perfect >= 5, { score: cakeScore(), label: '八层蛋糕 · 正中 ' + sp.perfect + ' 次' });
      }
      return true;
    }
    // 只公开当前显示帧，判定和加分仍由落稳时的 cakeStep 负责。
    function cakeFrame() {
      const d = sp.drop;
      if (!d) return { mode: 'swing', x: cakeCarrier(spentMs - sp.origin).x, y: 81, angle: 0 };
      const base = 11 + sp.layers.length * 7.6;
      if (d.age < d.ms) {
        const t = d.age / d.ms;
        return { mode: 'fall', x: d.x + .3 * d.v * (1 - Math.exp(-d.age / 300)),
          y: 81 - (81 - base) * t * t, angle: d.v * .047 * Math.sin(Math.PI * t) };
      }
      const contact = d.age - d.ms;
      const x = d.end + (d.land - d.end) * Math.max(0, 1 - contact / 82) ** 2;
      if (!d.miss) {
        const t = Math.min(1, contact / 245);
        return { mode: 'land', x, y: base, angle: Math.sign(d.v) * 3 * (1 - t) * Math.sin(t * 2 * Math.PI) };
      }
      const t = contact / (d.stop - d.ms);
      const edge = Math.max(2, 31 - Math.abs(d.end - (sp.layers.at(-1) ?? 50)));
      return { mode: 'slip', x: x + d.sign * (edge * Math.min(1, 2.2 * t) + 12 * t),
        y: base + 3 * Math.sin(t * Math.PI) - (base + 21) * Math.max(0, (t - .18) / .82) ** 2,
        angle: d.sign * t * (103 + 65 * t) };
    }
    function peek() {
      if (!playing() || specialKind !== 'night' || !started || sp.show < 5) return { kind: 'invalid', reason: 'peek' };
      if (sp.peek === 0) return { kind: 'invalid', reason: 'peeked' };
      sp.peekAt46 = sp.step;
      sp.peek = 0;
      sp.peekUntil = spentMs + 2500;
      return { kind: 'special-action', msg: '就看一眼，别跟别人说。' };
    }

    // ------------------------------------------------------------------ tick
    function timeUp() {
      if (specialKind === 'feast') {
        if (sp.served >= 5) return finishWin(sp.served >= 9, { score: sp.score, label: '狂欢 · 已上 ' + sp.served + ' 份' });
        return finishLoss();
      }
      if (specialKind === 'treasure') {
        if (sp.score >= 100) return finishWin(sp.score >= 220, { score: sp.score, label: sp.score + ' 分 · 双收 ' + sp.fastWaves + ' 波' });
        return finishLoss();
      }
      if (specialKind === 'night') return finishLoss();
      if (specialKind === 'cake') return finishLoss();
      return finishLoss();
    }
    function tick(ms) {
      if (!playing() || !started || sp.guard.pending) return { status, changed: false };
      if (!Number.isFinite(ms) || ms <= 0) return { status, changed: false };
      const amount = Math.min(ms, timeLeftMs);
      spentMs += amount;
      timeLeftMs = Math.max(0, timeLeftMs - amount);
      let boardChanged = false;
      if (specialKind === 'cake') {
        // 计时在零秒截断，已经松手的这一层仍按实际经过的时间落稳。
        cakeStep(ms);
        if (status !== 'playing') return { status, changed: true, result };
        if (sp.drop) return { status, changed: true };
      }
      if (timeLeftMs <= 0) {
        const outcome = timeUp();
        return { status, changed: true, result: outcome };
      }
      if (specialKind === 'ghost' && sp.trio) {
        for (const t of sp.trio) {
          if (t.done || t.hidden || spentMs < t.due) continue;
          boardChanged = true;
          if (t.c === 2) { t.hidden = true; t.due = 60000; t.disguise = activeOrders()[pickIndex(random, Math.max(1, activeOrders().length))] || 0; continue; }
          t.done = true;
          board[t.i] = null;
          const spots = shuffle(board.map((v, i) => (v !== null && v < G ? i : -1)).filter((i) => i >= 0), random);
          if (t.c === 0 && spots.length) { board[spots[0]] = null; if (selected === spots[0]) selected = -1; }
          if (t.c === 1 && spots.length >= 2) { const tmp = board[spots[0]]; board[spots[0]] = board[spots[1]]; board[spots[1]] = tmp; }
        }
      }
      if (specialKind === 'ice' && sp.ice && sp.ice.length) {
        boardChanged = spreadIce() || boardChanged;
      }
      let panelChanged = false;
      if (specialKind === 'treasure' && spentMs >= sp.nextWave) {
        startTreasureWave();
        panelChanged = true;
      }
      if (specialKind === 'night') {
        const j = Math.min(5, Math.floor(spentMs / 1000));
        panelChanged = j > sp.show || !!(sp.peekUntil && spentMs >= sp.peekUntil);
        if (j > sp.show) { sp.show = j; if (j === 5 && !sp.answerAt) sp.answerAt = spentMs; }
        if (sp.peekUntil && spentMs >= sp.peekUntil) sp.peekUntil = 0;
      }
      return { status, changed: true, boardChanged, panelChanged };
    }

    // ------------------------------------------------------------------ 状态输出
    function boardCell(foodId, index) {
      const row = Math.floor(index / COLS), col = index % COLS;
      if (foodId === null) return { index, row, col, empty: true, selected: selected === index };
      if (foodId === G) return { index, row, col, empty: false, foodId: G, name: '嘟嘟', emoji: sp.isSpecial && specialKind === 'ghost' ? (sp.trio && sp.trio.some((t) => t.i === index && t.hidden) ? '🍚' : '👻') : prankMode === 'bun' ? '🥯' : '😂', family: -1, tier: -1, tierLabel: '', selected: selected === index, isAha: true };
      const f = foods[foodId];
      return { index, row, col, empty: false, foodId, name: f.name, emoji: f.emoji, family: f.family, tier: f.tier, tierLabel: f.tierLabel, selected: selected === index };
    }
    function buildGuests() {
      const out = [];
      for (let g = 0; g < GUEST_COUNT; g += 1) {
        let total = 0, remaining = 0, current = -1;
        for (let i = g; i < orders.length; i += GUEST_COUNT) { total += 1; if (orders[i] >= 0) { remaining += 1; if (current < 0) current = i; } }
        const food = current >= 0 ? foods[orders[current]] : null;
        out.push({ index: g, name: core.GUEST_NAMES[g], avatar: core.GUEST_AVATARS[g], done: remaining === 0, total, remaining, served: total - remaining, hasDish: !!food, dishId: food ? food.id : null, dishName: food ? food.name : '', emoji: food ? food.emoji : '', orderNumber: total - remaining + 1 });
      }
      return out;
    }
    function buildSpecial() {
      const s = { kind: sp.kind, name: sp.name, rule: sp.rule, tip: sp.tip, type: sp.type, isSpecial: sp.isSpecial, isPrank: sp.isPrank, active: sp.active, levelIndex: safeIndex, coins: sp.coins, extra: sp.extra || 0, effects: sp.effects.slice(), lastEffect: sp.lastEffect, guard: cloneGuard(), replay: replay };
      if (sp.isSpecial) {
        s.manual36 = sp.manual36;
        s.shells36 = sp.shells36;
        s.first36 = sp.first36;
        s.frozen = Array.from({ length: BOARD_SIZE }, (_, i) => isIced(i));
        s.puddles = Array.from({ length: BOARD_SIZE }, (_, i) => isWet(i));
        if (specialKind === 'ice') {
          s.ice = (sp.ice || []).slice();
          s.warn = Number.isInteger(sp.warn) ? sp.warn : -1;
          s.melted = !!sp.melted;
          s.beats = (sp.beats || []).slice();
          s.noBlow36 = sp.noBlow36 === true;
        }
        if (specialKind === 'rain') { s.wet = (sp.wet || []).slice(); s.wiped36 = !!sp.wiped36; }
        if (specialKind === 'ghost') { s.caught = sp.caught; s.trio = (sp.trio || []).map((t) => Object.assign({}, t)); }
        if (specialKind === 'luck') s.lucky = sp.lucky || 0;
        if (specialKind === 'feast') { s.served = sp.served; s.score = sp.score; s.canFinish = sp.served >= 5; s.started = started; }
        if (specialKind === 'treasure') {
          s.score = sp.score; s.fastWaves = sp.fastWaves; s.errors = sp.errors; s.started = !!sp.started; s.canFinish = sp.score >= 100;
          s.mini = { kind: 'treasure', grid: sp.grid.map((t) => (t ? Object.assign({}, t) : null)), score: sp.score, target: 100, perfectTarget: 220, maxCoins: core.CLEAR_COINS, canFinish: sp.score >= 100, timeLimitMs: 30000, timeLeftMs, started: !!sp.started, fastWaves: sp.fastWaves, errors: sp.errors };
        } else if (specialKind === 'cake') {
          const goal = cakeGoal();
          s.mini = { kind: 'cake', layers: sp.layers.length, target: 8, drops: 3 - sp.lives, maxDrops: 3, goldHits: sp.perfect, perfectTarget: 5, score: cakeScore(), maxScore: 300, ...cakeFrame(), ...goal, dropping: !!sp.drop, started: !!sp.started, timeLimitMs: 30000, timeLeftMs, array: sp.layers.slice() };
        } else if (specialKind === 'night') {
          const visible = sp.peekUntil > spentMs ? true : sp.show < 5;
          s.mini = { kind: 'night', options: sp.dishes.slice(), list: visible ? sp.list.slice() : null, sequence: sp.list.slice(), visible, show: sp.show, step: sp.step, errors: sp.errors, maxErrors: 3, peeks: sp.peek === 0 ? 1 : 0, maxPeeks: 1, started: !!sp.started, timeLimitMs: 30000, timeLeftMs, peekedSequence: sp.peek === 0 ? sp.list.slice() : null };
        } else if (specialKind === 'feast') {
          s.mini = { kind: 'feast', served: sp.served, score: sp.score, canFinish: s.canFinish, target: 5, perfectTarget: 9, maxTarget: 24, started, timeLimitMs: 45000, timeLeftMs };
        }
      } else if (sp.isPrank) {
        s.bites = sp.bites || 0;
        if (sp.canReturnGift) s.canReturnGift = true;
        s.pranked = !!sp.pranked;
        s.oops = !!sp.oops;
        s.rich = sp.rich || 0;
        s.fedKinds = (sp.fedKinds || []).slice();
        s.msg = '';
      }
      return s;
    }
    function getState() {
      const guests = buildGuests();
      const totalOrders = specialKind === 'feast' ? 24 : (orders.length || originalOrdersLength());
      const specialState = buildSpecial();
      const out = {
        levelIndex: safeIndex, levelNumber: safeIndex + 1, levelCount: core.LEVEL_COUNT, levelName: levelInfo.name,
        isGem: levelInfo.isGem,
        menuIndex: levelInfo.menuIndex, menuTitle: levelInfo.menuTitle, foods,
        board: board.map((v, i) => boardCell(v, i)),
        guests, selected, started, status, merges, proof36: proofSnapshot(),
        totalOrders: specialKind === 'feast' ? 24 : totalOrders,
        servedCount: specialKind === 'feast' ? (sp.served || 0) : servedCount,
        remainingOrders: Math.max(0, (specialKind === 'feast' ? 24 : totalOrders) - (specialKind === 'feast' ? (sp.served || 0) : servedCount)),
        timeLeftMs, totalTimeMs: totalMs, timeLeftSeconds: Math.ceil(timeLeftMs / 1000), timePercent: Math.max(0, Math.min(100, Math.round(timeLeftMs / totalMs * 100))), spentMs,
        perfectLimitSeconds: levelInfo.perfectLimitSeconds, perfectLimitMs: levelInfo.perfectLimitSeconds * 1000,
        result: result ? Object.assign({}, result) : null, special: specialState,
      };
      if (specialKind === 'feast') {
        // 狂欢里三位客人始终有单
        out.guests.forEach((g) => { const dish = orderFor(g.index); if (dish >= 0) { const f = foods[dish]; g.done = false; g.hasDish = true; g.dishId = dish; g.dishName = f.name; g.emoji = f.emoji; } });
      }
      return out;
    }
    function originalOrdersLength() { return level.orders.length; }

    function snapshot() {
      if (!playing() || sp.invalidLevelIndex) return null;
      const text = JSON.stringify({
        version: SNAPSHOT_VERSION, levelIndex: safeIndex, best, replays, status, result,
        board, orders, presetOrders, pantry, selected, started, merges, servedCount, timeLeftMs, totalTimeMs: totalMs, spentMs,
        special: sp, proof36: round.proof36, k46: round.k46,
      });
      return { ...JSON.parse(text), check: roundCheck(text) };
    }

    return { getState, snapshot, tapCell, tapGuest, studyGuest, dragDrop, dropOnGuest, restock: () => restock(), restockForRecipe, discard, returnGift, tick, tapSpecial, guardAction, peek };
  }

  function feastScore(n) { return Math.min(300, 16 * Math.min(10, n) + 10 * Math.max(0, n - 10)); }

  const api = { SPECIAL_EVERY, PRANK_EVERY, SPECIAL_KINDS, PRANK_KINDS, SPECIAL_BY_KIND, PRANK_BY_KIND, TREASURE_TOKENS, GUARD_DEFAULT, isSpecialLevel, isReplay, normalizeShiftDecks, resolveMode, shiftAt, prankForLevel, createGame, restoreGame };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.KitchenSpecial = api;
})(typeof window !== 'undefined' ? window : globalThis);
