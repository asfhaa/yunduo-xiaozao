/**
 * 云朵小灶 · 二合 + 限时上菜（纯逻辑，不依赖 DOM）
 *
 * 核心规则：
 * - 4 列 × 5 行共 20 格案板，4 组食材，每组 4 级。
 * - 点两颗相同食材合成下一级，或把一颗拖到另一颗相同食材上。
 * - 三位客人按顺序点菜；做好后点客人上菜，或把菜拖到客人身上。
 * - 第一次有效操作后开始倒计时；上齐所有菜过关，时间归零失败。
 * - 每 5 关是 55 秒钻石关，其余 30 秒；普通关 20 秒内、钻石关 40 秒内上齐算完美。
 * - 「取食材」免费补当前订单需要的食材；多余食材可以撤下。
 *
 * 只复刻核心合成上菜循环；不含原版的抽卡、衣橱、家园、成就、排行榜、
 * 特殊事件与传菜防偷吃等外围系统。
 */
(function (root) {
  'use strict';

  const LEVELS = typeof module !== 'undefined' && module.exports
    ? require('./kitchen-levels.js')
    : root.KitchenLevels;
  const DATA = typeof module !== 'undefined' && module.exports
    ? require('./kitchen-meta-data.js') : root.KitchenMetaData;
  const rules = DATA.rules51;

  const ROWS = 5;
  const COLS = 4;
  const BOARD_SIZE = ROWS * COLS;
  const GUEST_COUNT = 3;
  const MAX_TIER = 3;
  // The initial catalogue is not a cap. Only confirmed progress asks for a new page.
  function ensureLevel(index) {
    if (!Number.isSafeInteger(index) || index < 0 || index < LEVELS.length) return;
    rules.ensure((rules.target(index) + 1) * 30 - 1);
    while (LEVELS.length < rules.menu.length) {
      const [name, orders, seconds, prank] = rules.menu[LEVELS.length];
      DATA.pranks51[LEVELS.length] = prank;
      LEVELS.push({ name, orders: orders.slice(), seconds });
    }
  }

  // Old saves can have gaps. Do not relock a segment already entered there.
  function pendingBanquet(profile, index) {
    if (!index || index % 30 || profile.best[index] || profile.unlocked > index + 1 || !profile.best[index - 1]) return -1;
    const save = { best: profile.best, parties: profile.banquets };
    return rules.unlocked(save, index) ? -1 : rules.target(index) - 1;
  }

  const GUEST_NAMES = ['绒绒', '糯糯', '啾啾'];
  const GUEST_AVATARS = ['绒', '糯', '啾'];
  const MENU_SIZE = 100;

  const FAMILY_SPECS = [
    { key: 'strawberry', label: '草莓', names: ['草莓', '草莓酱', '草莓蛋糕', '生日蛋糕'], emojis: ['🍓', '🍯', '🍰', '🎂'] },
    { key: 'bread', label: '面包', names: ['面包', '黄油吐司', '三明治', '汉堡'], emojis: ['🍞', '🧈', '🥪', '🍔'] },
    { key: 'fish', label: '小鱼', names: ['小鱼', '饭团', '寿司', '海鲜饭'], emojis: ['🐟', '🍙', '🍣', '🥘'] },
    { key: 'tea', label: '茶叶', names: ['茶叶', '热茶', '抹茶奶茶', '抹茶圣代'], emojis: ['🍃', '🍵', '🧋', '🍨'] },
  ];

  // 每 100 关换一套菜系。101–200 关使用第二套「棉花野餐」，
  // 仍沿用 0–15 的订单索引（4 族 × 4 级），不改变任何订单数值。
  const PICNIC_FAMILY_SPECS = [
    { key: 'apple', label: '云朵苹果', names: ['云朵苹果', '云朵果片', '云朵果挞', '云朵果派'], emojis: ['🍎', '🍏', '🥧', '🍰'] },
    { key: 'honey', label: '棉花蜂巢', names: ['棉花蜂巢', '棉花蜜罐', '棉花松饼', '棉花松饼塔'], emojis: ['🐝', '🍯', '🥞', '🧁'] },
    { key: 'avocado', label: '软糖牛油果', names: ['软糖牛油果', '软糖果片', '软糖吐司', '软糖蛋吐司'], emojis: ['🥑', '🥗', '🥪', '🍳'] },
    { key: 'blueberry', label: '云朵蓝莓', names: ['云朵蓝莓', '云朵莓酱', '云朵莓酸奶', '云朵莓芭菲'], emojis: ['🍇', '🍯', '🥣', '🍨'] },
  ];

  function buildFoods(families) {
    const foods = [];
    families.forEach((spec, family) => {
      spec.names.forEach((name, tier) => {
        foods.push({
          id: family * 4 + tier,
          name,
          emoji: spec.emojis[tier],
          family,
          familyKey: spec.key,
          familyLabel: spec.label,
          tier,
          isMax: tier === MAX_TIER,
          tierLabel: 'Lv.' + (tier + 1),
        });
      });
    });
    return foods;
  }

  const MENUS = [
    { index: 0, key: 'cloud-signature', title: '云朵招牌', families: FAMILY_SPECS, foods: buildFoods(FAMILY_SPECS) },
    { index: 1, key: 'cotton-picnic', title: '棉花野餐', families: PICNIC_FAMILY_SPECS, foods: buildFoods(PICNIC_FAMILY_SPECS) },
  ];
  for (const { title, prefix, food } of rules.menus152.slice(2)) {
    const glyphs = prefix === 'mB'
      ? ['🍉','🔺','🧊','🍧','🥔','🥢','🍟','🧀','🦐','🍤','🥟','🍛','💧','🧊','🥤','🍹']
      : ['🍒','🍡','🍢','💐','🌽','🟡','🍢','🧈','🥣','🫓','🥟','♨️','🍠','🟪','🟣','🍵'];
    const families = [0, 4, 8, 12].map(i => ({ key: prefix + i, label: food[i],
      names: food.slice(i, i + 4), emojis: glyphs.slice(i, i + 4) }));
    MENUS.push({ index: MENUS.length, key: prefix, title, families, foods: buildFoods(families) });
  }

  // 兼容旧调用方：FOODS 仍指第一套（1–100 关）菜系。
  const FOODS = MENUS[0].foods;

  function getMenuIndexForLevel(index) {
    const number = Number.isInteger(index) && index >= 0 ? index : 0;
    return rules.menus152.indexOf(rules.menuAt(number));
  }

  function getMenuForLevel(index) {
    return MENUS[getMenuIndexForLevel(index)];
  }

  function getFoodsForLevel(index) {
    return getMenuForLevel(index).foods;
  }

  const isGemLevel = rules.isGem;
  const perfectLimitSeconds = rules.perfectBy;

  function getLevel(index) {
    const safe = Number.isInteger(index) && index >= 0 && index < LEVELS.length ? index : 0;
    const raw = LEVELS[safe];
    return {
      index: safe,
      number: safe + 1,
      name: raw.name,
      orders: raw.orders.slice(),
      seconds: raw.seconds,
      isGem: isGemLevel(safe),
      perfectLimitSeconds: perfectLimitSeconds(safe),
      totalOrders: raw.orders.length,
      menuIndex: getMenuIndexForLevel(safe),
      menuTitle: getMenuForLevel(safe).title,
    };
  }

  function randomBound(random) {
    const value = typeof random === 'function' ? random() : Math.random();
    if (!Number.isFinite(value)) {
      return 0;
    }
    return Math.max(0, Math.min(0.999999, value));
  }

  function pickIndex(random, length) {
    return Math.floor(randomBound(random) * length);
  }

  function shuffleArray(list, random) {
    for (let i = list.length - 1; i > 0; i -= 1) {
      const j = pickIndex(random, i + 1);
      const tmp = list[i];
      list[i] = list[j];
      list[j] = tmp;
    }
    return list;
  }

  /** 某位客人当前还没上的第一张订单在 orders 里的下标。 */
  function findOrderIndex(orders, guestIndex) {
    for (let i = guestIndex; i < orders.length; i += GUEST_COUNT) {
      if (orders[i] >= 0) {
        return i;
      }
    }
    return -1;
  }

  function activeOrderIds(orders) {
    const ids = [];
    for (let g = 0; g < GUEST_COUNT; g += 1) {
      const index = findOrderIndex(orders, g);
      if (index >= 0) {
        ids.push(orders[index]);
      }
    }
    return ids;
  }

  /** 当前案板上，为做某道菜还差多少“基础食材单位”。 */
  function deficitForDish(board, dishId) {
    const family = Math.floor(dishId / 4);
    const tier = dishId % 4;
    let need = 1 << tier;
    for (let i = 0; i < board.length; i += 1) {
      const value = board[i];
      if (value === null || typeof value === 'undefined') {
        continue;
      }
      if (Math.floor(value / 4) === family && value % 4 <= tier) {
        need -= 1 << (value % 4);
      }
    }
    return Math.max(0, need);
  }

  function mergeBudget(n) {
    const band = [10, 30, 60, 120, 240].filter(start => n >= start).length;
    if (isGemLevel(n)) return [16, 19, 21, 22, 23, 25][band] + Math.floor(n / 5) % 3 - 1;
    return [8, 10, 11, 12, 12, 13][band] + (n % 5 === 0 ? -1 : n % 5 === 3 ? 1 : 0);
  }

  /** 核心不放捣乱角色；特殊玩法可传入其占位编号。 */
  function prepareRound(levelIndex, orders, random, marker = null) {
    // Reference begin() prepares the whole round's orders, not only the three
    // currently visible ones.  The first orders are still served first; the
    // remaining prepared pieces stay in the pantry for later guests.
    const dishes = orders.filter(id => Number.isInteger(id) && id >= 0);
    if (levelIndex === 0 && dishes.length === GUEST_COUNT && dishes.every((id, i) => id === LEVELS[0].orders[i])) {
      return {
        board: [0, 0, 4, 12, 8, 1, null, 5, marker, null, 12, 8, null, 0, 4, null, 13, 4, null, 8],
        pantry: null,
      };
    }

    const gem = isGemLevel(levelIndex);
    let splits = mergeBudget(levelIndex) - dishes.length - (!gem && dishes.length >= 7 ? 1 : 0);
    const groups = dishes.map(id => id % 4 === 0 ? [id] : [id - 1, id - 1]);
    while (splits > 0) {
      const before = splits;
      for (const group of groups) {
        const i = group.findIndex(id => id % 4 !== 0);
        if (i < 0) continue;
        const lower = group[i] - 1;
        group.splice(i, 1, lower, lower);
        if (--splits === 0) break;
      }
      if (before === splits) break;
    }
    const pantry = groups.flatMap((group, i) => group.sort((a, b) => a - b).map(item => [dishes[i], item]));
    const pool = pantry.splice(0, gem ? 14 : 13).map(([, item]) => item);
    if (marker !== null) pool.unshift(marker);
    const board = new Array(BOARD_SIZE).fill(null);
    const free = shuffleArray(board.map((_, i) => i), random);
    const target = Math.max(12, Math.min(16, dishes.length + 9));
    while (pool.length < target) pool.push(pickIndex(random, FAMILY_SPECS.length) * 4);
    for (const item of pool) board[free.pop()] = item;
    return { board, pantry: levelIndex === 0 ? null : pantry };
  }

  function buildInitialBoard(level, random) {
    return prepareRound(level.index ?? 0, level.orders, random).board;
  }

  /** 每道至多两份、整批至多四份。已选食材也抵扣后续同系订单的缺口。 */
  function stockItems(board, orders, pantry, limit, preferredId, initialItems = []) {
    const cap = Math.min(4, limit);
    const items = initialItems.slice(0, cap);
    const active = activeOrderIds(orders);
    const missing = active.filter(id => deficitForDish(board, id) > 0);
    const targets = missing.length ? missing : active;
    const preferred = targets.indexOf(preferredId);
    if (preferred > 0) targets.unshift(targets.splice(preferred, 1)[0]);
    for (const id of targets) {
      if (items.length >= cap) break;
      let need = deficitForDish(board.concat(items), id);
      if (!need && !missing.length) need = 2;
      const base = id - id % 4;
      for (let k = 0; k < 2 && items.length < cap && need > 0; k += 1) {
        const i = pantry ? pantry.findIndex(([dish, item]) => dish === id && (1 << (item % 4)) <= need) : -1;
        const item = i >= 0 ? pantry.splice(i, 1)[0][1] : base + (pantry && need >= 4 && id % 4 >= 2 ? 1 : 0);
        items.push(item);
        need -= 1 << (item % 4);
      }
    }
    return items;
  }

  function createGame(options) {
    const opts = options || {};
    const random = typeof opts.random === 'function' ? opts.random : Math.random;
    const levelIndex = Number.isInteger(opts.levelIndex) && opts.levelIndex >= 0 && opts.levelIndex < LEVELS.length
      ? opts.levelIndex
      : 0;
    const level = getLevel(levelIndex);
    const menu = getMenuForLevel(levelIndex);
    const foods = menu.foods;
    const orders = Array.isArray(opts.presetOrders) ? opts.presetOrders.slice() : level.orders.slice();
    const totalOrders = orders.length;

    let board, pantry = null;
    if (Array.isArray(opts.presetBoard) && opts.presetBoard.length === BOARD_SIZE) {
      board = opts.presetBoard.map((value) => (value === null || typeof value === 'undefined' ? null : Number(value)));
    } else {
      ({ board, pantry } = prepareRound(levelIndex, orders, random));
    }

    let selected = -1;
    let started = false;
    let spentMs = 0;
    let timeLeftMs = level.seconds * 1000;
    const totalTimeMs = timeLeftMs;
    let status = 'playing';
    let merges = 0;
    let servedCount = orders.filter((value) => value < 0).length;
    let result = null;

    function validIndex(index) {
      return Number.isInteger(index) && index >= 0 && index < BOARD_SIZE;
    }

    function mergePair(from, to) {
      if (board[from] === null || board[to] === null) {
        return { kind: 'invalid', reason: 'empty' };
      }
      if (board[from] !== board[to]) {
        return { kind: 'invalid', reason: 'different' };
      }
      const id = board[from];
      if (id % 4 === MAX_TIER) {
        return { kind: 'invalid', reason: 'max', index: to };
      }
      board[from] = null;
      board[to] = id + 1;
      selected = -1;
      started = true;
      merges += 1;
      return {
        kind: 'merge',
        from,
        to,
        newId: id + 1,
        name: foods[id + 1].name,
      };
    }

    function deliver(guestIndex, orderIndex, plateIndex) {
      const dishId = orders[orderIndex];
      board[plateIndex] = null;
      orders[orderIndex] = -1;
      servedCount += 1;
      selected = -1;
      started = true;

      if (servedCount === totalOrders) {
        status = 'won';
        const perfect = spentMs <= level.perfectLimitSeconds * 1000;
        result = {
          perfect,
          spentMs,
          timeLeftMs,
          perfectLimitSeconds: level.perfectLimitSeconds,
        };
        return Object.assign(
          {
            kind: 'won',
            guestIndex,
            orderIndex,
            dishId,
            plateIndex,
          },
          result
        );
      }

      return {
        kind: 'served',
        guestIndex,
        orderIndex,
        dishId,
        plateIndex,
      };
    }

    /** 点格子：选牌、取消、移到空位、合成，或改选另一颗。 */
    function tapCell(index) {
      if (status !== 'playing') {
        return { kind: 'invalid', reason: 'ended' };
      }
      if (!validIndex(index)) {
        return { kind: 'invalid', reason: 'index' };
      }
      if (selected === -1) {
        if (board[index] === null) {
          return { kind: 'invalid', reason: 'empty' };
        }
        selected = index;
        return { kind: 'select', index };
      }
      if (selected === index) {
        selected = -1;
        return { kind: 'deselect', index };
      }

      const from = selected;
      if (board[index] === null) {
        board[index] = board[from];
        board[from] = null;
        selected = index;
        started = true;
        return { kind: 'move', from, to: index };
      }
      if (board[index] === board[from]) {
        return mergePair(from, index);
      }
      selected = index;
      return { kind: 'select', index };
    }

    /** 拖拽到另一个格子：相同合成，不同交换，空位移动。 */
    function dragDrop(from, to) {
      if (status !== 'playing') {
        return { kind: 'invalid', reason: 'ended' };
      }
      if (!validIndex(from) || !validIndex(to) || from === to) {
        return { kind: 'invalid', reason: 'index' };
      }
      if (board[from] === null) {
        return { kind: 'invalid', reason: 'empty' };
      }
      if (board[to] === null) {
        board[to] = board[from];
        board[from] = null;
        selected = -1;
        started = true;
        return { kind: 'move', from, to };
      }
      if (board[from] === board[to]) {
        return mergePair(from, to);
      }
      const tmp = board[from];
      board[from] = board[to];
      board[to] = tmp;
      selected = -1;
      started = true;
      return { kind: 'swap', from, to };
    }

    /** 点客人：有选中的同款菜就用选中的，否则自动找案板上第一份同款。 */
    function tapGuest(guestIndex) {
      if (status !== 'playing') {
        return { kind: 'invalid', reason: 'ended' };
      }
      if (!Number.isInteger(guestIndex) || guestIndex < 0 || guestIndex >= GUEST_COUNT) {
        return { kind: 'invalid', reason: 'guest' };
      }
      const orderIndex = findOrderIndex(orders, guestIndex);
      if (orderIndex < 0) {
        return { kind: 'invalid', reason: 'guest-done' };
      }
      const dishId = orders[orderIndex];
      let plateIndex = -1;
      if (selected >= 0 && board[selected] === dishId) {
        plateIndex = selected;
      } else {
        for (let i = 0; i < BOARD_SIZE; i += 1) {
          if (board[i] === dishId) {
            plateIndex = i;
            break;
          }
        }
      }
      if (plateIndex < 0) {
        return {
          kind: 'invalid',
          reason: 'no-dish',
          guestIndex,
          dishId,
          name: foods[dishId].name,
        };
      }
      return deliver(guestIndex, orderIndex, plateIndex);
    }

    /** 把某一格食材拖到客人身上：必须正好是当前点的那道菜。 */
    function dropOnGuest(fromIndex, guestIndex) {
      if (status !== 'playing') {
        return { kind: 'invalid', reason: 'ended' };
      }
      if (!validIndex(fromIndex) || !Number.isInteger(guestIndex) || guestIndex < 0 || guestIndex >= GUEST_COUNT) {
        return { kind: 'invalid', reason: 'guest' };
      }
      if (board[fromIndex] === null) {
        return { kind: 'invalid', reason: 'empty' };
      }
      const orderIndex = findOrderIndex(orders, guestIndex);
      if (orderIndex < 0) {
        return { kind: 'invalid', reason: 'guest-done' };
      }
      const dishId = orders[orderIndex];
      if (board[fromIndex] !== dishId) {
        return {
          kind: 'invalid',
          reason: 'wrong-dish',
          guestIndex,
          dishId,
          name: foods[dishId].name,
        };
      }
      return deliver(guestIndex, orderIndex, fromIndex);
    }

    /** 免费补食材：优先补当前订单缺的食材，最多补 4 格。 */
    function restock() {
      if (status !== 'playing') {
        return { kind: 'invalid', reason: 'ended' };
      }
      const empties = [];
      for (let i = 0; i < BOARD_SIZE; i += 1) {
        if (board[i] === null) {
          empties.push(i);
        }
      }
      if (!empties.length) {
        return { kind: 'full' };
      }
      const bag = stockItems(board, orders, pantry, empties.length);
      if (!bag.length) {
        return { kind: 'nothing' };
      }

      shuffleArray(empties, random);
      const added = [];
      for (let i = 0; i < bag.length && i < empties.length; i += 1) {
        board[empties[i]] = bag[i];
        added.push(empties[i]);
      }
      started = true;
      return {
        kind: 'stocked',
        added,
        items: bag.slice(),
        count: added.length,
      };
    }

    /** 撤下一颗多余食材。 */
    function discard(index) {
      if (status !== 'playing') {
        return { kind: 'invalid', reason: 'ended' };
      }
      if (!validIndex(index) || board[index] === null) {
        return { kind: 'invalid', reason: 'empty' };
      }
      const foodId = board[index];
      board[index] = null;
      if (selected === index) {
        selected = -1;
      }
      return { kind: 'discard', index, foodId };
    }

    /** 推进倒计时；未开始、已结束或没有经过时间时不动。 */
    function tick(ms) {
      if (status !== 'playing') {
        return { status, changed: false };
      }
      if (!started) {
        return { status, changed: false };
      }
      const amount = Number.isFinite(ms) && ms > 0 ? ms : 0;
      if (!amount) {
        return { status, changed: false };
      }
      spentMs = Math.min(totalTimeMs, spentMs + amount);
      timeLeftMs = Math.max(0, timeLeftMs - amount);
      if (timeLeftMs <= 0) {
        timeLeftMs = 0;
        status = 'lost';
        return { status: 'lost', changed: true };
      }
      return { status: 'playing', changed: true };
    }

    function getState() {
      const guests = [];
      for (let g = 0; g < GUEST_COUNT; g += 1) {
        let total = 0;
        let remaining = 0;
        let currentIndex = -1;
        for (let i = g; i < orders.length; i += GUEST_COUNT) {
          total += 1;
          if (orders[i] >= 0) {
            remaining += 1;
            if (currentIndex < 0) {
              currentIndex = i;
            }
          }
        }
        const food = currentIndex >= 0 ? foods[orders[currentIndex]] : null;
        guests.push({
          index: g,
          name: GUEST_NAMES[g],
          avatar: GUEST_AVATARS[g],
          done: remaining === 0,
          total,
          remaining,
          served: total - remaining,
          hasDish: !!food,
          dishId: food ? food.id : null,
          dishName: food ? food.name : '',
          emoji: food ? food.emoji : '',
          orderNumber: total - remaining + 1,
        });
      }

      return {
        levelIndex,
        levelNumber: levelIndex + 1,
        levelCount: LEVELS.length,
        levelName: level.name,
        menuIndex: menu.index,
        menuKey: menu.key,
        menuTitle: menu.title,
        foods,
        isGem: level.isGem,
        board: board.map((foodId, index) => {
          const row = Math.floor(index / COLS);
          const col = index % COLS;
          if (foodId === null || typeof foodId === 'undefined') {
            return {
              index,
              row,
              col,
              empty: true,
              foodId: null,
              selected: selected === index,
            };
          }
          const food = foods[foodId];
          return {
            index,
            row,
            col,
            empty: false,
            foodId,
            name: food.name,
            emoji: food.emoji,
            family: food.family,
            tier: food.tier,
            tierLabel: food.tierLabel,
            selected: selected === index,
          };
        }),
        guests,
        selected,
        started,
        status,
        merges,
        totalOrders,
        servedCount,
        remainingOrders: totalOrders - servedCount,
        timeLeftMs,
        totalTimeMs,
        timeLeftSeconds: Math.ceil(timeLeftMs / 1000),
        timePercent: Math.max(0, Math.min(100, Math.round((timeLeftMs / totalTimeMs) * 100))),
        spentMs,
        perfectLimitSeconds: level.perfectLimitSeconds,
        perfectLimitMs: level.perfectLimitSeconds * 1000,
        result: result ? Object.assign({}, result) : null,
      };
    }

    return {
      getState,
      tapCell,
      tapGuest,
      dragDrop,
      dropOnGuest,
      restock,
      discard,
      tick,
    };
  }

  const debug = {
    ROWS,
    COLS,
    BOARD_SIZE,
    GUEST_COUNT,
    get LEVEL_COUNT() { return LEVELS.length; },
    MAX_TIER,
    GUEST_NAMES,
    GUEST_AVATARS,
    MENU_SIZE,
    MENUS,
    FAMILY_SPECS,
    FOODS,
    LEVELS,
    getMenuIndexForLevel,
    getMenuForLevel,
    getFoodsForLevel,
    isGemLevel,
    perfectLimitSeconds,
    getLevel,
    findOrderIndex,
    activeOrderIds,
    deficitForDish,
    buildInitialBoard,
    shuffleArray,
    pickIndex,
  };

  const api = {
    CLEAR_COINS: 300,
    ROWS,
    COLS,
    BOARD_SIZE,
    GUEST_COUNT,
    get LEVEL_COUNT() { return LEVELS.length; },
    ensureLevel,
    pendingBanquet,
    GUEST_NAMES,
    GUEST_AVATARS,
    MENU_SIZE,
    MENUS,
    FOODS,
    LEVELS,
    getMenuIndexForLevel,
    getMenuForLevel,
    getFoodsForLevel,
    getLevel,
    isGemLevel,
    perfectLimitSeconds,
    prepareRound,
    stockItems,
    createGame,
    debug,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.KitchenCore = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
