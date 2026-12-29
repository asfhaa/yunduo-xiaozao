/**
 * 云朵小灶 · 精灵奖励关「点心消消乐」纯逻辑
 *
 * 规则来源：原版 H5 的 `fairWidth/fairHeight/fairTime`、`cluster`、`seedPairs`、
 * `openFair`、`tapFair`、`advanceFair`、`fairValue`（见 %TEMP%/forest-audit/script-3.txt）。
 * 原版 UI 与计时入口见 script-4.txt 的 trySweet/stepFair。这里不依赖 DOM、不发请求。
 *
 * 规则摘要（与原版一致）：
 *  - 6 列 × 7 行，5 种点心；点中上下左右连成一片的相同点心，至少 2 块才有效。
 *  - 首次有效点消才开始 20 秒计时；每消一块 cleared +1。
 *  - 金币 = min(1000, 100 + cleared × 5)，达到 1000 或时间归零立即结算。
 *  - 结算时消耗对应邀请并写入 receipt；每张邀请只能使用一次，邀请在同一次通关内只发一次。
 *  - 每通过第 100、200… 关发一张邀请，可保留直到玩家主动去家园玩。
 *
 * 接入建议（当前模块只提供纯逻辑）：
 *   const home = Spirit.createHomeState();          // 可放进 profile.spirit 或 profile.home.spirit
 *   Spirit.awardForLevel(home, levelNumber);        // 通关后调用；只有 100 的倍数才发邀请
 *   const g = Spirit.openGame(home, 100, { seed }); // 有邀请才返回，自动恢复未完成的 run
 *   g.tap(row, col); g.tick(ms); g.getState();
 *   const receipt = g.getReceipt() || home.receipt; // 把 receipt.bonus 加到 profile.coins 一次
 *   Spirit.ackReceipt(home);                        // 玩家确认结算后清掉 receipt
 *   home 里的 invites/awarded/deferred46/run/receipt/finished 都可 JSON 持久化。
 *   run.rngState 仅在 seed 模式下可靠恢复；使用 options.random 的测试不保证跨实例续局。
 *
 * Node / 浏览器双端导出：window.KitchenSpirit / module.exports。
 */
(function (root) {
  'use strict';

  const WIDTH = 6;
  const HEIGHT = 7;
  const SIZE = WIDTH * HEIGHT;
  const TIME_MS = 20000;
  const KINDS = 5;
  const BASE_COINS = 100;
  const PER_PIECE = 5;
  const MAX_COINS = 1000;
  const INVITE_EVERY = 100;
  const KIND_EMOJIS = ['🍡', '🍬', '🍪', '🧁', '🍩'];
  const KIND_NAMES = ['团子', '软糖', '饼干', '布丁', '蛋卷'];

  function isInt(n) {
    return typeof n === 'number' && Number.isFinite(n) && Math.floor(n) === n;
  }

  function hashSeed(seed) {
    const s = String(seed);
    let h = 2166136261;
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function makeSeededRng(run) {
    return function seededRandom() {
      let a = ((run.rngState >>> 0) + 0x6D2B79F5) >>> 0;
      run.rngState = a;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function isValidBoard(board) {
    return Array.isArray(board) && board.length === SIZE &&
      board.every((v) => isInt(v) && v >= 0 && v < KINDS);
  }

  /** 上下左右相邻的平面索引（6 列，7 行）。 */
  function neighborIndexes(i) {
    const out = [];
    const r = Math.floor(i / WIDTH);
    const c = i % WIDTH;
    if (c > 0) out.push(i - 1);
    if (c < WIDTH - 1) out.push(i + 1);
    if (r > 0) out.push(i - WIDTH);
    if (r < HEIGHT - 1) out.push(i + WIDTH);
    return out;
  }

  /** 同一片上下左右相连的同款点心（原版 cluster）。返回升序的平面索引。 */
  function cluster(board, index) {
    if (!Array.isArray(board) || !isInt(index) || index < 0 || index >= SIZE) return [];
    const kind = board[index];
    const group = [index];
    const seen = new Set(group);
    for (let p = 0; p < group.length; p += 1) {
      const nbs = neighborIndexes(group[p]);
      for (let k = 0; k < nbs.length; k += 1) {
        const nb = nbs[k];
        if (!seen.has(nb) && board[nb] === kind) {
          seen.add(nb);
          group.push(nb);
        }
      }
    }
    group.sort((a, b) => a - b);
    return group;
  }

  /** 当前最大同款连通块（原版 bestCluster）。 */
  function bestCluster(board) {
    if (!Array.isArray(board) || board.length !== SIZE) return [];
    const seen = new Set();
    let best = [];
    for (let i = 0; i < SIZE; i += 1) {
      if (seen.has(i)) continue;
      const group = cluster(board, i);
      group.forEach((x) => seen.add(x));
      if (group.length > best.length) best = group;
    }
    return best.slice().sort((a, b) => a - b);
  }

  /**
   * 原版 seedPairs：如果最大连通块不足 3，则把随机的 L 形三格改成同一种。
   * 原版用 floor(random*6)*6 + floor(random*5) 作为左上角，所以行 0..5、列 0..4。
   */
  function seedPairs(board, rng) {
    if (bestCluster(board).length >= 3) return board;
    const row = Math.floor(rng() * (HEIGHT - 1)); // 0..5
    const col = Math.floor(rng() * (WIDTH - 1)); // 0..4
    const j = row * WIDTH + col;
    // 51.0 uses the lower cell as the source of the seeded L shape.
    const kind = board[j + WIDTH];
    board[j] = kind;
    board[j + 1] = kind;
    board[j + WIDTH] = kind;
    return board;
  }

  /** 原版 fairValue：起始 100，每消一块 +5，最高 1000。 */
  function rewardForCleared(cleared) {
    const n = Math.max(0, isInt(cleared) ? cleared : Math.floor(Number(cleared) || 0));
    return Math.min(MAX_COINS, BASE_COINS + n * PER_PIECE);
  }

  /** 每 100 关（1-based 关卡号 100、200…）是一张邀请。 */
  function isInviteLevel(levelNumber) {
    return isInt(levelNumber) && levelNumber > 0 && levelNumber % INVITE_EVERY === 0;
  }

  /**
   * 下一张邀请对应的关卡号。
   * 传数字（最后通关的关卡号）返回之后最近的 100 的倍数；
   * 传原版 best 数组时返回第一个尚未通关的 100 的倍数（如 99→100），便于接原版 nextFair。
   */
  function nextInviteLevel(input) {
    if (Array.isArray(input)) {
      let i = INVITE_EVERY - 1;
      while (i < input.length && input[i]) i += INVITE_EVERY;
      return i + 1;
    }
    const n = Math.max(0, Number(input) || 0);
    return (Math.floor(n / INVITE_EVERY) + 1) * INVITE_EVERY;
  }

  /** 家园里的精灵邀请/续玩/结算状态。可 JSON 持久化。 */
  function normalizeHome(home) {
    if (!home || typeof home !== 'object') return null;
    if (!Array.isArray(home.invites)) home.invites = [];
    if (!Array.isArray(home.awarded)) home.awarded = home.invites.slice();
    if (!home.deferred46 || typeof home.deferred46 !== 'object' || Array.isArray(home.deferred46)) home.deferred46 = {};
    // 已待领取的邀请也算已发放，防止旧存档/手工构造的 home 在消费后被再次发放。
    home.invites.forEach((stage) => {
      if (home.awarded.indexOf(stage) === -1) home.awarded.push(stage);
    });
    if (!('receipt' in home)) home.receipt = null;
    if (!('run' in home)) home.run = null;
    if (typeof home.finished !== 'number' || !Number.isFinite(home.finished)) home.finished = 0;
    return home;
  }

  function createHomeState(initial) {
    const home = Object.assign({ invites: [], awarded: [], deferred46: {}, receipt: null, run: null, finished: 0 }, initial || {});
    return normalizeHome(home);
  }

  function hasInvite(home, stage) {
    normalizeHome(home);
    return !!home && home.invites.indexOf(stage) !== -1;
  }

  function inviteCount(home) {
    normalizeHome(home);
    return home ? home.invites.length : 0;
  }

  /**
   * 通关某一关后调用。只有 100 的倍数才发邀请；
   * awarded 记录已发过的 stage，所以同一关重玩、或邀请已消费后再次调用都不会重发。
   * 返回 true 表示本次新增了一张邀请。
   */
  function awardForLevel(home, levelNumber) {
    normalizeHome(home);
    if (!home || !isInviteLevel(levelNumber)) return false;
    if (home.awarded.indexOf(levelNumber) !== -1) return false;
    home.awarded.push(levelNumber);
    if (home.invites.indexOf(levelNumber) === -1) home.invites.push(levelNumber);
    return true;
  }

  /** 单独发放 invite（测试/迁移用）；仍需经过 awarded 去重。 */
  function awardInvite(home, stage) {
    normalizeHome(home);
    if (!home || !isInviteLevel(stage)) return false;
    if (home.awarded.indexOf(stage) !== -1) return false;
    home.awarded.push(stage);
    if (home.invites.indexOf(stage) === -1) home.invites.push(stage);
    return true;
  }

  /** 消耗邀请。不负责发奖；发奖只看 finish() 产生的 receipt。 */
  function consumeInvite(home, stage) {
    normalizeHome(home);
    if (!home) return false;
    const i = home.invites.indexOf(stage);
    if (i === -1) return false;
    home.invites.splice(i, 1);
    return true;
  }

  /**
   * Home-screen "稍后再玩": keep the invite and leave a one-shot marker so
   * the next home entry can award next46_41 through fair46. No invite is
   * consumed and the marker is safe to persist as plain JSON.
   */
  function deferInvite(home, stage) {
    normalizeHome(home);
    if (!home || home.invites.indexOf(stage) === -1) return false;
    home.deferred46[stage] = 1;
    return true;
  }

  /** 玩家确认结算后调用，清掉待确认的 receipt（只清一次，不发放金币）。 */
  function ackReceipt(home) {
    normalizeHome(home);
    if (!home || !home.receipt) return null;
    const r = home.receipt;
    home.receipt = null;
    return r;
  }

  function makeNewRun(stage, options) {
    const opts = options || {};
    const run = {
      stage: isInt(stage) ? stage : 100,
      board: null,
      leftMs: TIME_MS,
      cleared: 0,
      moves: 0,
      started: false,
      paused: false,
      status: 'ready',
      receipt: null,
      rngState: 0,
      // 51.0 fair46 evidence, kept on the current run for JSON resume.
      big46: false,
      flavours46: 0,
      large46: 0,
      ladle46: false,
      bunny46: false,
      across46: false,
      later46: false,
    };
    let rng;
    if (typeof opts.random === 'function') {
      rng = function customRandom() { return opts.random(); };
    } else {
      run.rngState = hashSeed(opts.seed == null ? Math.floor(Math.random() * 0xFFFFFFFF) : opts.seed);
      rng = makeSeededRng(run);
    }
    if (Array.isArray(opts.board)) {
      if (!isValidBoard(opts.board)) throw new RangeError('KitchenSpirit: board must be a flat array of 42 integers in 0..4');
      run.board = opts.board.slice();
    } else {
      run.board = Array.from({ length: SIZE }, () => Math.floor(rng() * KINDS));
    }
    if (opts.autoSeed !== false) seedPairs(run.board, rng);
    return { run, rng };
  }

  function cloneReceipt(r) {
    if (!r) return null;
    return { stage: r.stage, cleared: r.cleared, bonus: r.bonus, moves: r.moves, reason: r.reason };
  }

  /**
   * 创建一局（不绑定家园邀请；给纯逻辑/测试用）。
   * options: { stage=100, seed?, random?, board?, autoSeed? }
   */
  function createGame(options) {
    const opts = options || {};
    const stage = isInt(opts.stage) ? opts.stage : 100;
    const made = makeNewRun(stage, opts);
    return makeInstance(made.run, null, made.rng, opts.medalRules || opts.recordFair);
  }

  /**
   * 通过家园邀请开一局；邀请会保留在 home，直到本局结算才消耗。
   * 同一 stage 有未完成的 run 时会恢复它（不重新发牌、不重置计时）。
   * home.receipt 未确认、邀请不存在或已有别的 stage 的未完成 run 时返回 null。
   */
  function openGame(home, stage, options) {
    const opts = options || {};
    normalizeHome(home);
    if (!home || !home.invites || home.invites.indexOf(stage) === -1) return null;
    if (home.receipt) return null;
    if (home.run && home.run.stage !== stage) return null;
    if (home.run) {
      const rng = makeSeededRng(home.run);
      return makeInstance(home.run, home, rng, opts.medalRules || opts.recordFair);
    }
    const made = makeNewRun(stage, opts);
    // The reference sets later46 only when a deferred invitation is opened
    // from the home screen. Consume the marker once; the run keeps the flag
    // across pauses, refreshes, and settlement.
    if (opts.fromHome && home.deferred46 && home.deferred46[stage]) {
      made.run.later46 = true;
      delete home.deferred46[stage];
    }
    home.run = made.run;
    return makeInstance(made.run, home, made.rng, opts.medalRules || opts.recordFair);
  }

  function invokeFairRecorder(recorder, run) {
    if (!recorder || !run) return;
    try {
      if (typeof recorder === 'function') recorder(run);
      else if (typeof recorder.kitchen46 === 'function') recorder.kitchen46('fair46', { f: run });
    } catch (e) {
      // Medal bookkeeping must never break the reward-stage settlement.
    }
  }

  function makeInstance(run, home, rng, fairRecorder) {
    function rewardCoins() {
      return rewardForCleared(run.cleared);
    }

    function settle(reason) {
      if (run.status === 'finished') return run.receipt;
      const receipt = {
        stage: run.stage,
        cleared: run.cleared,
        bonus: rewardCoins(),
        moves: run.moves,
        reason: reason || 'manual',
      };
      run.status = 'finished';
      run.paused = false;
      run.receipt = receipt;
      // Record real fair46 evidence before detaching the run from home.
      invokeFairRecorder(fairRecorder, run);
      if (home) {
        const idx = home.invites.indexOf(run.stage);
        if (idx !== -1) home.invites.splice(idx, 1);
        home.finished = (home.finished || 0) + 1;
        home.receipt = receipt;
        if (home.run === run) home.run = null;
      }
      return receipt;
    }

    function tap(row, col) {
      if (run.status === 'finished') return { ok: false, reason: 'finished', status: run.status, rewardCoins: rewardCoins() };
      if (run.paused) return { ok: false, reason: 'paused', status: run.status, rewardCoins: rewardCoins() };
      if (!isInt(row) || !isInt(col) || row < 0 || row >= HEIGHT || col < 0 || col >= WIDTH) {
        return { ok: false, reason: 'invalid-coordinate', status: run.status, rewardCoins: rewardCoins() };
      }
      const index = row * WIDTH + col;
      const group = cluster(run.board, index);
      if (group.length < 2) {
        return { ok: false, reason: 'single', status: run.status, rewardCoins: rewardCoins() };
      }
      const old = rewardCoins();
      const gone = new Set(group);
      const drop = new Array(SIZE).fill(0);
      run.moves += 1;
      run.cleared += group.length;
      run.started = true;
      run.status = 'playing';
      // 51.0 fair46 evidence, matching tapFair before the refill mutates board.
      if (group.length >= 6) run.big46 = true;
      if (run.moves <= 5) run.flavours46 = (run.flavours46 || 0) | (1 << run.board[index]);
      run.large46 = group.length >= 4 ? (run.large46 || 0) + 1 : 0;
      if (run.large46 >= 6) run.ladle46 = true;
      if (run.cleared === 99) run.bunny46 = true;
      if (group.length >= 6 && group.some((p) => p % WIDTH === 0) && group.some((p) => p % WIDTH === WIDTH - 1)) {
        run.across46 = true;
      }
      // 精确复刻原版 tapFair 的逐列下落 + 顶部补新点心顺序。
      for (let c = 0; c < WIDTH; c += 1) {
        let to = SIZE - WIDTH + c;
        for (let x = to; x >= 0; x -= WIDTH) {
          if (!gone.has(x)) {
            run.board[to] = run.board[x];
            drop[to] = (to - x) / WIDTH;
            to -= WIDTH;
          }
        }
        const dist = (to - c) / WIDTH + 1;
        while (to >= 0) {
          run.board[to] = Math.floor(rng() * KINDS);
          drop[to] = dist;
          to -= WIDTH;
        }
      }
      seedPairs(run.board, rng);
      const gain = rewardCoins() - old;
      let receipt = null;
      if (rewardCoins() >= MAX_COINS) receipt = settle('cap');
      return {
        ok: true,
        index,
        group: group.slice(),
        drop,
        gained: gain,
        gain,
        cleared: run.cleared,
        moves: run.moves,
        rewardCoins: rewardCoins(),
        status: run.status,
        receipt: cloneReceipt(receipt),
      };
    }

    /** 原版只在 fairGame 屏幕里推进；未开始/暂停/结束时不走表。 */
    function tick(ms) {
      if (!run.started || run.paused || run.status !== 'playing') {
        return { advancedMs: 0, timeLeftMs: run.leftMs, status: run.status, receipt: cloneReceipt(run.receipt) };
      }
      const delta = Number(ms);
      if (!Number.isFinite(delta) || delta <= 0) {
        return { advancedMs: 0, timeLeftMs: run.leftMs, status: run.status, receipt: cloneReceipt(run.receipt) };
      }
      const before = run.leftMs;
      run.leftMs = Math.max(0, before - delta);
      const advancedMs = before - run.leftMs;
      let receipt = null;
      if (run.leftMs <= 0 || rewardCoins() >= MAX_COINS) receipt = settle('time');
      return { advancedMs, timeLeftMs: run.leftMs, status: run.status, receipt: cloneReceipt(receipt) };
    }

    /** 手动结算（例如将来 UI 的“提前结束”）。未开始过返回 not-started，不白送 100 币。 */
    function finish() {
      if (run.status === 'finished') return { ok: true, receipt: cloneReceipt(run.receipt) };
      if (!run.started) return { ok: false, reason: 'not-started' };
      const receipt = settle('manual');
      return { ok: true, receipt: cloneReceipt(receipt) };
    }

    function pause() {
      if (run.status === 'playing' && run.started) run.paused = true;
      return { paused: run.paused, status: run.status };
    }

    function resume() {
      if (run.status === 'playing') run.paused = false;
      return { paused: run.paused, status: run.status };
    }

    /** 返回当前局面的 JSON 安全快照；2D board 每行 6 格、共 7 行。 */
    function getState() {
      const flat = run.board.slice();
      const board = [];
      for (let r = 0; r < HEIGHT; r += 1) board.push(flat.slice(r * WIDTH, (r + 1) * WIDTH));
      return {
        stage: run.stage,
        width: WIDTH,
        height: HEIGHT,
        size: SIZE,
        rows: HEIGHT,
        cols: WIDTH,
        board,
        flatBoard: flat,
        timeLeftMs: run.leftMs,
        totalTimeMs: TIME_MS,
        timePercent: Math.max(0, Math.min(100, (run.leftMs / TIME_MS) * 100)),
        cleared: run.cleared,
        moves: run.moves,
        started: run.started,
        paused: run.paused,
        status: run.status,
        coins: rewardCoins(),
        rewardCoins: rewardCoins(),
        baseCoins: BASE_COINS,
        perPiece: PER_PIECE,
        maxCoins: MAX_COINS,
        receipt: cloneReceipt(run.receipt),
        invite: home ? {
          pending: home.invites.slice(),
          receiptPending: cloneReceipt(home.receipt),
          finished: home.finished,
        } : null,
      };
    }

    function getReceipt() {
      return cloneReceipt(run.receipt);
    }

    return {
      tap,
      tick,
      finish,
      pause,
      resume,
      getState,
      getReceipt,
      rewardCoins,
      // 便于调用方持有/序列化：run 是纯数据（prefs 引用），但建议用 home/JSON 持久化。
    };
  }

  const api = {
    WIDTH, HEIGHT, SIZE, TIME_MS, KINDS, BASE_COINS, PER_PIECE, MAX_COINS, INVITE_EVERY,
    KIND_EMOJIS, KIND_NAMES,
    neighborIndexes,
    cluster,
    bestCluster,
    seedPairs,
    rewardForCleared,
    isInviteLevel,
    nextInviteLevel,
    createHomeState,
    normalizeHome,
    hasInvite,
    inviteCount,
    awardForLevel,
    awardInvite,
    consumeInvite,
    deferInvite,
    ackReceipt,
    createGame,
    openGame,
    invokeFairRecorder,
  };

  root.KitchenSpirit = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
