/**
 * 云朵小灶 · 交互规则纯逻辑（无 DOM）
 *
 * 对应原站（forest-kitchen）的以下行为：
 *  - 案板拖拽/上滑手势分类：core `gesture()`（<10px 算点击；上滑 >38px 且 >1.2×横向距离且 <360ms）
 *  - 本地版结算：每次通关固定发放 KitchenCore.CLEAR_COINS
 *  - 点未就绪客人查看做法：`recipe()`（从基础食材到当前菜的四格合成链 + 还缺几份基础食材）
 *  - 重玩规则：core `replayAt()` / `begin()`（重玩恢复普通营业）
 *  - 抽卡翻牌揭晓状态：纯序列化/恢复辅助，刷新后可继续翻牌
 *
 * 本模块只提供纯函数，不直接改游戏状态；接入点由主程序负责。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./kitchen-core.js'));
  } else {
    root.KitchenInteractions = factory(root.KitchenCore);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (core) {
  'use strict';

  // ---------------------------------------------------------------
  // 基础工具
  // ---------------------------------------------------------------
  function finite(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function integer(value, fallback) {
    const n = finite(value, NaN);
    return Number.isFinite(n) ? Math.round(n) : fallback;
  }

  // ---------------------------------------------------------------
  // 1) 手势 / 上滑出餐
  // ---------------------------------------------------------------

  /**
   * 与 core `gesture()` 对齐的手势阈值（CSS 像素 / 毫秒）。
   */
  const GESTURE = Object.freeze({
    TAP_DISTANCE: 10,
    UP_MIN: 38,
    UP_HORIZONTAL_RATIO: 1.2,
    UP_MAX_MS: 360,
  });

  /**
   * 把 pointer 起点/终点/时间或现成的 dx/dy/dt 统一成向量。
   * 支持：
   *   { startX, startY, endX, endY, startTime, endTime }
   *   { dx, dy, dt }
   * 也接受 startTime/endTime 缺省而 dx/dy 已给出的情况。
   */
  function gestureVector(input) {
    const p = input || {};
    let dx = finite(p.dx, undefined);
    let dy = finite(p.dy, undefined);
    if ((dx === undefined || dy === undefined) &&
        finite(p.startX, undefined) !== undefined && finite(p.endX, undefined) !== undefined) {
      dx = finite(p.endX, 0) - finite(p.startX, 0);
      dy = finite(p.endY, 0) - finite(p.startY, 0);
    }
    dx = dx === undefined ? 0 : dx;
    dy = dy === undefined ? 0 : dy;

    let dt = finite(p.dt, undefined);
    if (dt === undefined && finite(p.startTime, undefined) !== undefined &&
        finite(p.endTime, undefined) !== undefined) {
      dt = finite(p.endTime, 0) - finite(p.startTime, 0);
    }
    dt = Math.max(0, dt === undefined ? 0 : dt);
    return { dx, dy, dt, distance: Math.hypot(dx, dy) };
  }

  /**
   * 原站上滑判定：
   *   -dy > 38 且 -dy > |dx| * 1.2 且 dt < 360。
   * 注意：这只是方向/阈值判定；是否真的能上菜还要匹配客人当前订单。
   */
  function isUpwardSwipe(input) {
    const v = gestureVector(input);
    return (-v.dy > GESTURE.UP_MIN) &&
      (-v.dy > Math.abs(v.dx) * GESTURE.UP_HORIZONTAL_RATIO) &&
      (v.dt < GESTURE.UP_MAX_MS);
  }

  function direction(input) {
    const v = gestureVector(input);
    if (v.distance < GESTURE.TAP_DISTANCE) return 'tap';
    const ax = Math.abs(v.dx);
    const ay = Math.abs(v.dy);
    if (ay >= ax) return v.dy < 0 ? 'up' : 'down';
    return v.dx < 0 ? 'left' : 'right';
  }

  /**
   * 与 core `gesture(r,i,j,dx,dy,dt,onGuest,pastEdge)` 同一判定顺序：
   *   1. 距起点 < 10px → tap
   *   2. 起始格为空 → cancel
   *   3. 起始菜匹配某位客人当前订单，且 (拖到客人身上 / 滑出案板上沿 / 符合上滑) → serve
   *   4. 有落点且落点不同 → move
   *   5. 拖到客人身上但菜不对 → wrong；否则 cancel
   *
   * @param {object} input
   *   { dx,dy,dt } 或 { startX,startY,endX,endY,startTime,endTime }
   *   sourceFoodId {number|null} 起始格食材 ID；sourceIndex {number} 起始格下标；
   *   guestDishIds {number[]} 三位客人当前正等的菜 ID（无订单为 null/-1）；
   *   onGuest {boolean} 松手落点在客人身上；
   *   pastEdge {boolean} 松手在案板上沿之外；
   *   targetIndex {number} 松手落点在案板某格时的下标，否则 -1；
   *   iced {boolean} 起始格是否被冰冻（原站冰冻格不能出餐）。
   * @returns {{kind:'tap'|'serve'|'move'|'wrong'|'cancel', guest:number, to:number, via:string, upward:boolean, dx:number, dy:number, dt:number, distance:number}}
   */
  function classifyGesture(input) {
    const p = input || {};
    const v = gestureVector(p);
    const upward = isUpwardSwipe(v);
    const sourceIndex = Number.isInteger(p.sourceIndex) ? p.sourceIndex : -1;
    const targetIndex = Number.isInteger(p.targetIndex) ? p.targetIndex : -1;
    const base = {
      guest: -1,
      to: -1,
      via: '',
      upward,
      dx: v.dx,
      dy: v.dy,
      dt: v.dt,
      distance: v.distance,
    };

    if (v.distance < GESTURE.TAP_DISTANCE) {
      return Object.assign({}, base, { kind: 'tap' });
    }

    const empty = p.empty === true || p.sourceFoodId === null || p.sourceFoodId === undefined;
    if (empty) {
      return Object.assign({}, base, { kind: 'cancel', reason: 'empty' });
    }

    let guest = -1;
    if (!p.iced && Array.isArray(p.guestDishIds)) {
      guest = p.guestDishIds.findIndex(function (dishId) {
        return dishId !== null && dishId !== undefined && dishId === p.sourceFoodId;
      });
    }

    const onGuest = !!p.onGuest;
    const pastEdge = !!p.pastEdge;
    if (guest >= 0 && (onGuest || pastEdge || upward)) {
      const via = onGuest ? 'guest' : (pastEdge ? 'past-edge' : 'swipe');
      return Object.assign({}, base, { kind: 'serve', guest: guest, via: via });
    }

    if (targetIndex >= 0 && targetIndex !== sourceIndex) {
      return Object.assign({}, base, { kind: 'move', to: targetIndex });
    }
    if (onGuest) {
      return Object.assign({}, base, { kind: 'wrong' });
    }
    return Object.assign({}, base, { kind: 'cancel', reason: upward ? 'no-matching-guest' : 'not-upward' });
  }

  /**
   * 面向“上滑出餐”的便捷包装。
   * 返回 serve 为 true 时，表示这次手势在规则上可以给 guest 上菜。
   * via: 'swipe' | 'guest' | 'past-edge'；仅上滑时为 'swipe'。
   */
  function detectSwipeServe(input) {
    const result = classifyGesture(input);
    return {
      serve: result.kind === 'serve',
      kind: result.kind,
      guest: result.kind === 'serve' ? result.guest : -1,
      via: result.kind === 'serve' ? result.via : '',
      upward: result.upward,
      direction: direction(input),
      distance: result.distance,
      dx: result.dx,
      dy: result.dy,
      dt: result.dt,
    };
  }

  // ---------------------------------------------------------------
  // 2) 结算奖励明细
  // ---------------------------------------------------------------

  // 保留旧接口，计时仍决定完美评价，但不再折算金币。
  const PERFECT_BASE = core.CLEAR_COINS;
  const NORMAL_BASE = core.CLEAR_COINS;
  const SPEED_BONUS_MAX = 0;
  const GUARD_COINS = 0;
  const SPECIAL_CAP = core.CLEAR_COINS;
  function timeBonus() { return 0; }

  // 仅供预览，实际入账由 KitchenMeta.finishLevel 统一完成。
  function calculateSettlement(input) {
    const p = input || {};
    const repeat = !!(p.repeat || p.replay);
    const total = p.lost || (p.status && p.status !== 'won') ? 0 : core.CLEAR_COINS;
    const specialKind = typeof p.special === 'string'
      ? p.special
      : ((p.special && typeof p.special === 'object' && p.special.kind) || p.specialKind || '');
    const specialRequested = p.special === true || !!specialKind ||
      (p.special !== null && typeof p.special === 'object');
    const special = !repeat && specialRequested;

    return {
      base: total, subtotal: total, rawTotal: total, total,
      speedBonus: 0, extra: 0, eventPay: 0, guardBonus: 0, double: 0,
      cap: special ? SPECIAL_CAP : null,
      capped: false, repeat, perfect: !!p.perfect, special, specialKind,
      firstFeast: !repeat && !!p.firstFeast && specialKind === 'feast',
      lines: total ? ['过关 +' + total] : [],
      breakdown: total ? [{ key: 'base', label: '过关', amount: total }] : [],
    };
  }

  // ---------------------------------------------------------------
  // 3) 点未就绪客人：合成链 / 做法提示
  // ---------------------------------------------------------------

  const DEFAULT_GUEST_NAMES = ['绒绒', '糯糯', '啾啾'];

  function resolveFoods(context, options) {
    const ctx = context || {};
    const opts = options || {};
    if (Array.isArray(ctx.foods) && ctx.foods.length) return ctx.foods;
    if (Array.isArray(opts.foods) && opts.foods.length) return opts.foods;
    if (Array.isArray(ctx)) return ctx;
    const core = (typeof globalThis !== 'undefined' && globalThis.KitchenCore) ||
      (typeof window !== 'undefined' && window.KitchenCore) || null;
    if (core && typeof core.getFoodsForLevel === 'function') {
      const levelIndex = Number.isInteger(ctx.levelIndex) ? ctx.levelIndex : 0;
      return core.getFoodsForLevel(levelIndex);
    }
    if (core && Array.isArray(core.FOODS)) return core.FOODS;
    return null;
  }

  function resolveDishIdForGuest(guestIndex, context) {
    const ctx = context || {};
    const guests = Array.isArray(ctx.guests) ? ctx.guests : null;
    const guest = guests ? guests[guestIndex] : null;
    if (guest) {
      if (Number.isInteger(guest.dishId) && guest.hasDish !== false) return guest.dishId;
      if (guest.hasDish === false || guest.done === true) return -1;
    }
    if (Array.isArray(ctx.orders)) {
      for (let i = guestIndex; i < ctx.orders.length; i += 3) {
        const dishId = ctx.orders[i];
        if (Number.isInteger(dishId) && dishId >= 0) return dishId;
      }
      return -1;
    }
    if (guest && Number.isInteger(guest.dishId) && guest.dishId >= 0) return guest.dishId;
    return -1;
  }

  function findDishIdForGuestFromOrders(orders, guestIndex) {
    if (!Array.isArray(orders)) return -1;
    for (let i = guestIndex; i < orders.length; i += 3) {
      const id = orders[i];
      if (Number.isInteger(id) && id >= 0) return id;
    }
    return -1;
  }

  function missingBaseUnits(board, dishId) {
    if (!Array.isArray(board)) return null;
    const family = Math.floor(dishId / 4);
    const goalTier = dishId % 4;
    let have = 0;
    for (let i = 0; i < board.length; i += 1) {
      const cell = board[i];
      if (cell === null || cell === undefined) continue;
      let value;
      if (typeof cell === 'object') {
        if (cell.empty === true) continue;
        value = cell.foodId;
      } else {
        value = cell;
      }
      if (value === null || value === undefined) continue;
      const numeric = Number(value);
      if (!Number.isFinite(numeric)) continue;
      if (Math.floor(numeric / 4) === family && (numeric % 4) <= goalTier) {
        have += 1 << (numeric % 4);
      }
    }
    return Math.max(0, (1 << goalTier) - have);
  }

  /**
   * 纯函数：给定一道菜（0–15）与当前菜系的 16 个 foods，返回四格合成链。
   * 链固定为当前家族 tier 0→3，goal 之后的项标 isFuture（原站 recipe() 的 chain()）。
   */
  function getRecipeForDish(dishId, foods, board) {
    if (!Array.isArray(foods) || !Number.isInteger(dishId) || dishId < 0 || dishId >= foods.length) {
      return { ok: false, reason: 'invalid-dish' };
    }
    const family = Math.floor(dishId / 4);
    const goalTier = dishId % 4;
    const chain = [0, 1, 2, 3].map(function (tier) {
      const id = family * 4 + tier;
      const food = foods[id] || {};
      return {
        id: id,
        name: food.name || ('#' + id),
        emoji: food.emoji || '',
        tier: tier,
        tierLabel: food.tierLabel || ('Lv.' + (tier + 1)),
        isBase: tier === 0,
        isGoal: tier === goalTier,
        isFuture: tier > goalTier,
      };
    });
    const base = chain[0];
    const goal = chain[goalTier];
    const need = missingBaseUnits(board, dishId);
    const hasEnough = need === null ? null : need === 0;
    const steps = [];
    for (let t = 1; t <= goalTier; t += 1) {
      steps.push({
        fromId: chain[t - 1].id,
        fromName: chain[t - 1].name,
        toId: chain[t].id,
        toName: chain[t].name,
        consumes: 2,
        produces: 1,
        text: '2 份' + chain[t - 1].name + ' → ' + chain[t].name,
      });
    }
    return {
      ok: true,
      dishId: dishId,
      dishName: goal.name,
      dishEmoji: goal.emoji,
      family: family,
      tier: goalTier,
      baseId: base.id,
      baseName: base.name,
      baseEmoji: base.emoji,
      need: need,
      hasEnough: hasEnough,
      chain: chain,
      steps: steps,
      tip: need === null ? '' : (need > 0
        ? '还缺 ' + need + ' 份' + base.name + '，用篮子补一点吧。'
        : '食材已经够啦，回案板合成吧！'),
      fillLabel: need > 0 ? base.name : '',
    };
  }

  /**
   * 点未就绪客人时调用（纯函数，不改 state）：
   *   输入当前关 orders / board / foods（或整个 core getState() 结果），
   *   返回该客人当前订单的做法数据。
   *
   * context 可以是：
   *   - core getState() 结果：{ guests:[{name,dishId,hasDish,done}], board:[{foodId,empty}], foods }
   *   - 原生数据：{ orders:[...], board:[id|null...], foods:[...], guests?, guestNames? }
   * options 可选：{ foods, guestNames, board, guestName }
   */
  function getRecipeForGuest(guestIndex, context, options) {
    const ctx = context || {};
    const opts = options || {};
    if (!Number.isInteger(guestIndex) || guestIndex < 0 || guestIndex > 2) {
      return { ok: false, reason: 'invalid-guest', guestIndex: guestIndex };
    }
    if (Array.isArray(context)) {
      return { ok: false, reason: 'missing-context', guestIndex: guestIndex };
    }

    const foods = resolveFoods(ctx, opts);
    if (!Array.isArray(foods) || !foods.length) {
      return { ok: false, reason: 'missing-foods', guestIndex: guestIndex };
    }

    const dishId = resolveDishIdForGuest(guestIndex, ctx);
    if (dishId < 0) {
      return { ok: false, reason: 'guest-done', guestIndex: guestIndex };
    }
    const board = Array.isArray(opts.board) ? opts.board : (Array.isArray(ctx.board) ? ctx.board : undefined);
    const base = getRecipeForDish(dishId, foods, board);
    if (!base.ok) return Object.assign({ guestIndex: guestIndex }, base);

    const guests = Array.isArray(ctx.guests) ? ctx.guests : [];
    const names = opts.guestNames || ctx.guestNames || DEFAULT_GUEST_NAMES;
    const guestName = opts.guestName ||
      (guests[guestIndex] && guests[guestIndex].name) ||
      names[guestIndex] || DEFAULT_GUEST_NAMES[guestIndex];

    return Object.assign({
      guestIndex: guestIndex,
      guestName: guestName,
      title: guestName + '想吃' + base.dishName,
      rule: '每两份相同的食物，合成右边那一道。',
    }, base);
  }

  // ---------------------------------------------------------------
  // 4) 重玩规则
  // ---------------------------------------------------------------

  function isShiftLevel(levelIndex) {
    return Number.isInteger(levelIndex) && levelIndex >= 0 && (levelIndex + 1) % 8 === 0;
  }

  function isGemLevel(levelIndex) {
    return Number.isInteger(levelIndex) && levelIndex >= 0 && (levelIndex + 1) % 5 === 0;
  }

  function isFairLevel(levelIndex) {
    return Number.isInteger(levelIndex) && levelIndex >= 0 && (levelIndex + 1) % 100 === 0;
  }

  /**
   * 原站 replayAt(s,n) = !!s.best[n] || isShift(n) && n < closedShift(s)。
   * - best 可传 profile.best 数组或单关最佳值（0 视为未通关）
   * - closedShift 是已完成 8 关段的高水位（8 的倍数），不是“已关闭的段数”
   * - replay 为 true 时：本局恢复普通营业，金币与首通相同。
   */
  function getReplayRules(input) {
    const p = input || {};
    const n = Number.isInteger(p.levelIndex) ? p.levelIndex : (Number.isInteger(p.n) ? p.n : 0);
    let bestValue = 0;
    if (Array.isArray(p.best)) {
      bestValue = Number(p.best[n]) || 0;
    } else if (Array.isArray(p.bestByLevel)) {
      bestValue = Number(p.bestByLevel[n]) || 0;
    } else {
      bestValue = Number(p.best) || 0;
    }
    bestValue = bestValue > 0 ? bestValue : 0;
    const closedShift = Number.isFinite(Number(p.closedShift))
      ? Math.max(0, Math.floor(Number(p.closedShift))) : 0;
    const shift = isShiftLevel(n);
    const gem = isGemLevel(n);
    const fair = isFairLevel(n);
    const replayByBest = bestValue > 0;
    const replayByShift = shift && n < closedShift;
    const replay = !!p.replay || replayByBest || replayByShift;
    const firstClear = !replay;
    const specialKind = replay ? '' : String(p.specialKind || '');
    const hasSpecial = !!specialKind;
    const firstFeast = firstClear && specialKind === 'feast' && !!p.firstFeast;

    return {
      levelIndex: n,
      isShift: shift,
      isGem: gem,
      isFair: fair,
      replay: replay,
      firstClear: firstClear,
      replayByBest: replayByBest,
      replayByShift: replayByShift,
      best: bestValue,
      // 重玩时恢复普通营业：
      ordinaryOnly: replay,
      specialKind: specialKind,
      hasSpecial: hasSpecial,
      paysBase: true,
      paysSpeed: false,
      paysExtra: false,
      paysEventPay: false,
      paysGuard: false,
      paysSpecialCoins: false,
      allowsSpecial: firstClear && hasSpecial,
      specialCap: firstClear && hasSpecial ? SPECIAL_CAP : null,
      firstFeast: firstFeast,
      paysFeastDouble: false,
      // 首通奖励
      diamonds: firstClear && gem ? 5 : 0,
      invite: firstClear && fair,
      note: replay ? '普通重玩 · 通关获得 ' + core.CLEAR_COINS + ' 金币' : '',
    };
  }

  // ---------------------------------------------------------------
  // 5) 抽卡翻牌揭晓状态持久化
  // ---------------------------------------------------------------

  const REVEAL_VERSION = 1;

  function normalizeRevealed(revealed, total) {
    const out = new Set();
    const source = revealed && typeof revealed[Symbol.iterator] === 'function' ? revealed : [];
    for (const value of source) {
      const index = Number(value);
      if (Number.isInteger(index) && index >= 0 && index < total) out.add(index);
    }
    return Array.from(out).sort(function (a, b) { return a - b; });
  }

  function createRevealState(results, revealed, kind) {
    const list = Array.isArray(results) ? results : [];
    const shown = normalizeRevealed(revealed, list.length);
    return {
      kind: typeof kind === 'string' ? kind : '',
      results: list,
      revealed: shown,
      allRevealed: list.length > 0 && shown.length === list.length,
    };
  }

  /**
   * 序列化未揭晓卡面：返回 JSON 字符串；results 非法时返回 null。
   * kind 可区分 'outfits' / 'furniture'。
   */
  function serializeRevealState(state) {
    if (!state || !Array.isArray(state.results)) return null;
    const normalized = createRevealState(state.results, state.revealed, state.kind);
    return JSON.stringify({
      v: REVEAL_VERSION,
      kind: normalized.kind,
      results: normalized.results,
      revealed: normalized.revealed,
    });
  }

  /**
   * 恢复翻牌状态；解析失败/版本不符/结果非法返回 null，不抛异常。
   */
  function deserializeRevealState(raw) {
    let payload = raw;
    if (typeof raw === 'string') {
      try {
        payload = JSON.parse(raw);
      } catch (err) {
        return null;
      }
    }
    if (!payload || typeof payload !== 'object' || payload.v !== REVEAL_VERSION) return null;
    if (!Array.isArray(payload.results)) return null;
    const state = createRevealState(payload.results, payload.revealed, payload.kind);
    return {
      kind: state.kind,
      results: state.results,
      revealed: state.revealed,
      allRevealed: state.allRevealed,
    };
  }

  /**
   * 翻开第 index 张牌，返回新状态（不修改入参）；非法下标原样复制。
   */
  function revealCard(state, index) {
    if (!state || !Array.isArray(state.results)) return null;
    const next = normalizeRevealed(state.revealed, state.results.length);
    const numeric = Number(index);
    if (Number.isInteger(numeric) && numeric >= 0 && numeric < state.results.length) {
      next.push(numeric);
    }
    const normalized = createRevealState(state.results, next, state.kind);
    normalized.allRevealed = state.results.length > 0 && normalized.revealed.length === state.results.length;
    return normalized;
  }

  function isRevealed(state, index) {
    if (!state || !Array.isArray(state.revealed)) return false;
    return state.revealed.indexOf(Number(index)) >= 0;
  }

  function allRevealed(state) {
    return !!(state && Array.isArray(state.results) && state.results.length > 0 &&
      Array.isArray(state.revealed) && normalizeRevealed(state.revealed, state.results.length).length === state.results.length);
  }

  function countRevealed(state) {
    if (!state || !Array.isArray(state.results)) return 0;
    return normalizeRevealed(state.revealed, state.results.length).length;
  }

  // ---------------------------------------------------------------
  // 导出
  // ---------------------------------------------------------------

  const api = {
    GESTURE: GESTURE,
    PERFECT_BASE: PERFECT_BASE,
    NORMAL_BASE: NORMAL_BASE,
    SPEED_BONUS_MAX: SPEED_BONUS_MAX,
    GUARD_COINS: GUARD_COINS,
    SPECIAL_CAP: SPECIAL_CAP,
    gestureVector: gestureVector,
    isUpwardSwipe: isUpwardSwipe,
    direction: direction,
    classifyGesture: classifyGesture,
    detectSwipeServe: detectSwipeServe,
    timeBonus: timeBonus,
    calculateSettlement: calculateSettlement,
    getRecipeForDish: getRecipeForDish,
    getRecipeForGuest: getRecipeForGuest,
    isShiftLevel: isShiftLevel,
    isGemLevel: isGemLevel,
    isFairLevel: isFairLevel,
    getReplayRules: getReplayRules,
    // 易记别名
    getReplayRewardPolicy: getReplayRules,
    createRevealState: createRevealState,
    serializeRevealState: serializeRevealState,
    deserializeRevealState: deserializeRevealState,
    revealCard: revealCard,
    isRevealed: isRevealed,
    allRevealed: allRevealed,
    countRevealed: countRevealed,
    REVEAL_VERSION: REVEAL_VERSION,
  };

  return api;
});
