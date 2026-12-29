/**
 * 云朵小灶 · 离线元系统（纯逻辑，不依赖 DOM，不发任何网络请求）
 *
 * 包含：金币/钻石、每日奖励、服装抽卡与保底、重复升框、衣橱换装、
 * 云朵茶会评分、家具抽卡、家园建造与布置数据、成就进度与领取。
 * 排行榜与所有联网功能都不在这里。
 */
(function (root) {
  'use strict';

  const DATA = typeof module !== 'undefined' && module.exports
    ? require('./kitchen-meta-data.js')
    : root.KitchenMetaData;
  const CORE = typeof module !== 'undefined' && module.exports
    ? require('./kitchen-core.js')
    : root.KitchenCore;

  const WEIGHTS = DATA.weights;
  const RANKS = DATA.ranks;
  // 每档记录连续未达到该稀有度的抽数。两池独立，沿用原来的 SR 字段。
  const PITY_RULES = Object.freeze([
    { tier: 1, limit: 10, outfit: 'pity', furniture: 'furniturePity' },
    { tier: 2, limit: 50, outfit: 'pitySSR', furniture: 'furniturePitySSR' },
    { tier: 4, limit: 100, outfit: 'pitySecret', furniture: 'furniturePitySecret' },
  ].map(Object.freeze));
  const FRAMES = DATA.frames;
  const MARKS = DATA.marks;
  const THEMES = DATA.themes;
  const LOOKS = DATA.looks;
  const CATALOG = DATA.catalog;
  const MEDALS = DATA.medals;
  const MEDAL_TIERS = DATA.medalTiers;
  const MEDAL_PRIZES = DATA.medalPrizes;
  const BANQUETS = DATA.banquets;
  const JUDGES = DATA.judges;
  const BGM = DATA.bgm;
  const CHARACTER_NAMES = ['绒绒', '糯糯', '啾啾', '嘟嘟'];
  const SEGMENT_SIZE = (CORE && CORE.SEGMENT_SIZE) || 30;
  const INITIAL_LEVEL_COUNT = (CORE && Number(CORE.LEVEL_COUNT))
    || (root.KitchenLevels && root.KitchenLevels.length)
    || BANQUETS.length * SEGMENT_SIZE; // 兼容只单独加载元数据的旧页面
  function currentLevelCount() {
    const fromCore = CORE && Number(CORE.LEVEL_COUNT);
    const fromRoot = root.KitchenLevels && root.KitchenLevels.length;
    return Number.isFinite(fromCore) && fromCore > 0
      ? Math.floor(fromCore)
      : (Number.isFinite(fromRoot) && fromRoot > 0 ? Math.floor(fromRoot) : INITIAL_LEVEL_COUNT);
  }
  function currentSegmentCount() {
    return Math.ceil(currentLevelCount() / SEGMENT_SIZE);
  }
  const OUTFIT_POINTS = DATA.rules51 && Array.isArray(DATA.rules51.outfitPoints)
    ? DATA.rules51.outfitPoints.slice()
    : [0, 2, 5, 9, 11, 13]; // default, R, SR, SSR, HR, secret
  const BUILD_COSTS = [10, 50, 200, 600, 2000];
  const BUILD_MINUTES = [0, 5, 20, 60, 200];
  const UTC8_OFFSET_MS = 8 * 60 * 60 * 1000;
  const NODE_SPECIAL = typeof module !== 'undefined' && module.exports ? require('./kitchen-special.js') : null;

  const OUTFIT_BY_ID = {};
  const BUILT_OUTFIT_POOLS = [[], [], [], [], []];
  LOOKS.forEach((row, n) => {
    row.forEach((look, x) => {
      OUTFIT_BY_ID[look.id] = Object.assign({}, look, { characterName: CHARACTER_NAMES[n] });
      if (look.pool) {
        BUILT_OUTFIT_POOLS[look.rarity].push(look.id);
      }
    });
  });
  // 51.0 的池顺序会影响固定随机证据；优先使用原表，不能由 LOOKS 重排。
  const OUTFIT_POOLS = Array.isArray(DATA.pools51)
    ? DATA.pools51.map((pool) => Array.isArray(pool) ? pool.slice() : [])
    : BUILT_OUTFIT_POOLS;

  const CATALOG_BY_ID = {};
  const FURNITURE_POOLS = [[], [], [], [], []];
  CATALOG.forEach((item) => {
    CATALOG_BY_ID[item.id] = item;
    FURNITURE_POOLS[item.t].push(item.id);
  });

  const MEDAL_BY_ID = Object.create(null);
  MEDALS.forEach((medal) => {
    MEDAL_BY_ID[medal.id] = medal;
  });

  function medalById(id) {
    if (typeof id !== 'number' && typeof id !== 'string') return null;
    const medal = MEDAL_BY_ID[id];
    return medal ? Object.assign({}, medal) : null;
  }

  // 所有成就统计键（含当前派生键）都写进 stats，旧档没有的键在 normalize 时补 0。
  const STAT_KEYS = [
    'merges', 'served', 'packs', 'dailyGift', 'replays', 'changed', 'airCount', 'cleanRun24',
    // 51.0 kitchen46 的跨局状态必须持久化，失败/放弃时由原版逻辑归零相应键。
    'bread46', 'guests46', 'saves46', 'desc46', 'prior46', 'route46',
    'soloTheme46_0', 'soloTheme46_1', 'soloTheme46_2', 'soloTheme46_3',
  ];
  const STANDARD_DISH_IDS = [1, 2, 3, 5, 6, 7, 9, 10, 11, 13, 14, 15];
  // 组成菜谱收集成就的成品，不一定有独立的上菜次数成就。
  [...MEDALS.map(medal => medal.key), ...STANDARD_DISH_IDS.map(id => 'dish' + id)].forEach((key) => {
    if (!STAT_KEYS.includes(key)) {
      STAT_KEYS.push(key);
    }
  });
  const STAT_KEY_SET = Object.create(null);
  STAT_KEYS.forEach((key) => {
    STAT_KEY_SET[key] = true;
  });

  function createStats() {
    const stats = {};
    STAT_KEYS.forEach((key) => {
      stats[key] = 0;
    });
    return stats;
  }

  // 四个离线可领的 SSR 礼盒（原站姜饼人限时礼盒的本地数据；不改原画，只发造型）。
  const GIFT_BOXES = [40, 142, 241, 340].map((lookId, index) => {
    const look = OUTFIT_BY_ID[lookId];
    return {
      id: 'fk-gift-' + lookId,
      index,
      lookId,
      name: look ? look.name : 'SSR 造型',
      characterName: look ? look.characterName : '',
      rarity: look ? look.rarity : 2,
      rarityName: look ? rarityName(look.rarity) : 'SSR',
    };
  });
  const GIFT_BOX_BY_ID = {};
  GIFT_BOXES.forEach((box) => {
    GIFT_BOX_BY_ID[box.id] = box;
  });

  // 本地动态邮箱模板；旧 5 封沿用原 id，已领状态可直接兼容。
  const LEGACY_MAILS = [
    {
      id: 'fk-mail-open', from: '云朵邮差', icon: '✉️', title: '开张贺信',
      body: '林子里的树叶都替你鼓掌啦！这封信用的是清晨第一片橡树叶封口，里面装着一点开张本钱。',
      reward: { coins: 200 },
    },
    {
      id: 'fk-mail-berry', from: '绒绒', icon: '🍓', title: '一篮草莓',
      body: '夜里摘的草莓最甜。我没吃完，顺手放在信箱里，换两枚金币也行呀。',
      reward: { coins: 120 },
    },
    {
      id: 'fk-mail-star', from: '糯糯', icon: '💎', title: '闪光的小石头',
      body: '在后山捡到一颗亮晶晶的小石头，放进你的存钱罐里，建小屋的时候会用得上。',
      reward: { diamonds: 5 },
    },
    {
      id: 'fk-mail-box', from: '啾啾', icon: '👗', title: '旧衣箱里的惊喜',
      body: '整理衣柜时翻出一件还没穿过的新衣服，标签都还在，送给你穿吧。',
      reward: { outfit: true },
    },
    {
      id: 'fk-mail-stool', from: '嘟嘟', icon: '🪑', title: '多出来的一张小凳',
      body: '我做了张小木凳，家里摆不下啦。放到你的小屋里，记得给它留个靠窗的位置。',
      reward: { furniture: true },
    },
  ];

  const PROGRESS_MAILS = [
    { id: 'fk-mail-progress-10', minUnlocked: 10, from: '云朵邮差', icon: '🎈', title: '第十关的小贺卡', body: '恭喜你走到这里！这封小贺卡里装着一点继续开灶的零花钱。', reward: { coins: 120 } },
    { id: 'fk-mail-progress-30', minUnlocked: 30, from: '云朵邮差', icon: '💌', title: '第三十关的亮晶晶', body: '你认真做菜的样子被邮差记住啦，几颗亮晶晶的石头送给你。', reward: { diamonds: 3 } },
    { id: 'fk-mail-progress-50', minUnlocked: 50, from: '云朵邮差', icon: '🏡', title: '小屋开张的祝福', body: '听说你的小屋已经开张啦！这点金币拿去给小家添点东西吧。', reward: { coins: 200 } },
    { id: 'fk-mail-progress-90', minUnlocked: 90, from: '云朵邮差', icon: '🌟', title: '第九十关的小星星', body: '你已经来到第 90 关啦！把这几颗小星星放进口袋，接着出发吧。', reward: { diamonds: 5 } },
    { id: 'fk-mail-progress-120', minUnlocked: 120, from: '云朵邮差', icon: '☁️', title: '云朵的午后礼物', body: '云朵邮差在午后的风里打了个盹，醒来时给你留了一份小礼物。', reward: { coins: 300 } },
  ];
  function finalProgressMail() {
    const count = currentLevelCount();
    return {
      id: 'fk-mail-progress-' + count,
      minUnlocked: count,
      requiresClear: true,
      from: '云朵邮差',
      icon: '👑',
      title: '通关纪念礼',
      body: '第 ' + count + ' 关的最后一份早餐也端上桌啦！这份纪念礼属于认真做菜的你。',
      reward: { diamonds: 10 },
    };
  }

  const BANQUET_COUNT = BANQUETS.length;
  const TOP_STYLE = DATA.rules51 && Array.isArray(DATA.rules51.topStyle)
    ? DATA.rules51.topStyle.slice()
    : THEMES.map((_, themeIndex) => {
    return LOOKS.reduce((sum, row) => {
      const best = row.reduce((max, look) => {
        if (look.theme !== themeIndex || look.rarity < 0) {
          return max;
        }
        return Math.max(max, OUTFIT_POINTS[look.rarity + 1]);
      }, 0);
      return sum + best;
    }, 0);
  });

  function dayKey(now) {
    const shifted = new Date(new Date(now == null ? Date.now() : now).getTime() + UTC8_OFFSET_MS);
    return Number.isFinite(shifted.getTime()) ? shifted.toISOString().slice(0, 10) : '';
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

  function gradeFor(count) {
    if (!count || count < 1) {
      return 0;
    }
    if (count >= 50) {
      return 4;
    }
    if (count >= 20) {
      return 3;
    }
    if (count >= 10) {
      return 2;
    }
    if (count >= 3) {
      return 1;
    }
    return 0;
  }

  function frameName(grade) {
    return FRAMES[grade] || FRAMES[0];
  }

  function rarityName(rarity) {
    return rarity >= 0 ? RANKS[rarity] : '初始';
  }

  function createSpiritHome() {
    try {
      if (root.KitchenSpirit && typeof root.KitchenSpirit.createHomeState === 'function') {
        return root.KitchenSpirit.createHomeState();
      }
      if (typeof require === 'function') {
        const spiritMod = require('./kitchen-spirit.js');
        if (spiritMod && typeof spiritMod.createHomeState === 'function') return spiritMod.createHomeState();
      }
    } catch (err) { /* 纯数据模块也可单独加载 */ }
    return { invites: [], awarded: [], receipt: null, run: null, finished: 0 };
  }

  function normalizeSpiritHome(raw) {
    if (raw && typeof raw === 'object') {
      try {
        if (root.KitchenSpirit && typeof root.KitchenSpirit.normalizeHome === 'function') {
          return root.KitchenSpirit.normalizeHome(JSON.parse(JSON.stringify(raw)));
        }
        if (typeof require === 'function') {
          const spiritMod = require('./kitchen-spirit.js');
          if (spiritMod && typeof spiritMod.normalizeHome === 'function') {
            return spiritMod.normalizeHome(JSON.parse(JSON.stringify(raw)));
          }
        }
      } catch (err) { /* 损坏的精灵状态回落到干净默认值 */ }
      return {
        invites: Array.isArray(raw.invites) ? raw.invites.slice() : [],
        awarded: Array.isArray(raw.awarded) ? raw.awarded.slice() : [],
        receipt: raw.receipt && typeof raw.receipt === 'object' ? JSON.parse(JSON.stringify(raw.receipt)) : null,
        run: raw.run && typeof raw.run === 'object' ? JSON.parse(JSON.stringify(raw.run)) : null,
        finished: Number.isFinite(raw.finished) ? raw.finished : 0,
      };
    }
    return createSpiritHome();
  }

  function restorePity(profile, raw, pool, recent) {
    // 旧档只有 SR 连空数和最近 30 抽（新到旧）。不从累计抽数或库存猜测上次出货时间。
    const old = raw[PITY_RULES[0][pool]];
    const oldMisses = Number.isInteger(old) ? Math.min(29, Math.max(0, old)) : 0;
    for (const rule of PITY_RULES) {
      const key = rule[pool];
      let misses = raw[key];
      if (misses === undefined) {
        misses = 0;
        for (const item of recent) {
          const tier = pool === 'outfit' ? OUTFIT_BY_ID[item?.id]?.rarity : CATALOG_BY_ID[item?.id]?.t;
          if (tier !== item?.tier || !(tier >= 0 && tier < rule.tier)) break;
          misses++;
        }
        misses = Math.max(misses, oldMisses);
      }
      profile[key] = Number.isInteger(misses) ? Math.min(rule.limit - 1, Math.max(0, misses)) : 0;
    }
  }

  function createProfile() {
    return {
      version: 2,
      unlocked: 1,
      best: {},
      shiftDecks: {},
      coins: 700,
      diamonds: 0,
      owned: [],
      pieces: {},
      wear: [0, 0, 0, 0],
      lastNonDefaultWear: [0, 0, 0, 0],
      pity: 0,
      pitySSR: 0,
      pitySecret: 0,
      totalDraws: 0,
      recentPulls: [],
      furnitureCounts: {},
      furniturePity: 0,
      furniturePitySSR: 0,
      furniturePitySecret: 0,
      furnitureTotal: 0,
      furnitureRecent: [],
      home: {
        lots: [0, 0, 0, 0],
        ends: [0, 0, 0, 0],
        layouts: [[], [], [], []],
        // 家具布局只有点击「保存布置」后才作为成就证据；当前编辑中的
        // layouts 仍可即时保存到主档，但不能冒充已确认的布置。
        savedLayouts: [[], [], [], []],
      },
      banquets: {},
      plans: {},
      juryClips: [],
      medalsClaimed: {},
      pinMedal: 0,
      stats: createStats(),
      studiedRecipes: [],
      daily: { day: '', ms: 0, online24: 0, paid: false, loginDay: '', loginClaimed: false, streak: 0, clears: 0 },
      settings: { sfx: true, music: true, volume: 40 },
      mailRead: [],
      mailClaimed: [],
      redeemed: [],
      news: [],
      giftClaimed: {},
      spirit: createSpiritHome(),
    };
  }

  // 新页只由真实连续通关证据展开：任意 unlocked 数字都不能凭空扩大关卡表。
  function extendFromTrustedBest(raw) {
    if (!CORE || typeof CORE.ensureLevel !== 'function' || !raw || !raw.best || typeof raw.best !== 'object') {
      return;
    }
    let boundary = INITIAL_LEVEL_COUNT - 1;
    while (boundary >= 0 && (raw.best[boundary] === 1 || raw.best[boundary] === 2)) {
      CORE.ensureLevel(boundary + 1);
      boundary += SEGMENT_SIZE;
    }
  }

  // Import a settled 51.0 profile (including the JSON returned by the
  // reference's encrypted export).  This deliberately maps only persisted
  // progress; an in-flight reference round is not replayed because its clock
  // and board transaction could otherwise duplicate a settled receipt.  The
  // reference's already-paid spirit receipt is also dropped rather than paid
  // a second time; an unfinished spirit run and pending invitations survive.
  function fromReferenceProfile(raw) {
    const out = { version: 2, best: {}, owned: [], pieces: {}, wear: [0, 0, 0, 0],
      lastNonDefaultWear: [0, 0, 0, 0], furnitureCounts: {}, home: {}, stats: {},
      banquets: {}, plans: {}, juryClips: [], medalsClaimed: {}, pinMedal: 0, spirit: {} };
    const best = Array.isArray(raw.best) ? raw.best : [];
    let cleared = 0;
    let consecutive = 0;
    for (let i = 0; i < best.length; i += 1) {
      if (best[i] === 1 || best[i] === 2) {
        out.best[i] = best[i];
        cleared += 1;
        if (i === consecutive) consecutive += 1;
      }
    }
    out.unlocked = consecutive + 1;
    if (Number.isFinite(raw.coins) && raw.coins >= 0) out.coins = Math.floor(raw.coins);
    if (Number.isFinite(raw.diamonds) && raw.diamonds >= 0) out.diamonds = Math.floor(raw.diamonds);
    if (Array.isArray(raw.owned)) {
      out.owned = raw.owned.filter((id) => OUTFIT_BY_ID[id] && OUTFIT_BY_ID[id].rarity >= 0);
    }
    if (raw.pieces && typeof raw.pieces === 'object') {
      Object.keys(raw.pieces).forEach((key) => {
        const id = Number(key);
        const count = Math.floor(Number(raw.pieces[key]));
        if (OUTFIT_BY_ID[id] && OUTFIT_BY_ID[id].rarity >= 0 && count > 0) {
          out.pieces[id] = count;
          if (!out.owned.includes(id)) out.owned.push(id);
        }
      });
    }
    if (Array.isArray(raw.wear) && raw.wear.length === 4) out.wear = raw.wear.slice();
    out.pity = Number.isInteger(raw.pity) ? Math.max(0, Math.min(29, raw.pity)) : 0;
    out.totalDraws = Number.isFinite(raw.total) && raw.total >= 0 ? Math.floor(raw.total) : 0;
    out.recentPulls = Array.isArray(raw.recent) ? raw.recent.slice(0, 30).map((card) => ({
      id: card.code, tier: card.t, safe: !!card.safe,
      isNew: card.count === 1, count: card.count, refund: card.refund || 0,
    })).filter((card) => OUTFIT_BY_ID[card.id]) : [];
    const decor = raw.home && raw.home.decor && typeof raw.home.decor === 'object' ? raw.home.decor : {};
    const counts = decor.counts && typeof decor.counts === 'object' ? decor.counts : {};
    Object.keys(counts).forEach((key) => {
      const id = Number(key);
      if (CATALOG_BY_ID[id] && Number(counts[key]) > 0) out.furnitureCounts[id] = Math.floor(Number(counts[key]));
    });
    out.furnitureTotal = Number.isFinite(decor.total) && decor.total >= 0 ? Math.floor(decor.total) : 0;
    out.furniturePity = Number.isInteger(decor.pity) ? Math.max(0, Math.min(29, decor.pity)) : 0;
    out.furnitureRecent = Array.isArray(decor.recent) ? decor.recent.slice(0, 30).map((item) => ({
      id: item.id, tier: item.t, safe: !!item.safe, isNew: item.count === 1, count: item.count,
    })).filter((item) => CATALOG_BY_ID[item.id]) : [];
    const layoutIds = (layout) => (Array.isArray(layout) ? layout : []).map((item) =>
      item && typeof item === 'object' ? Number(item.id) : Number(item))
      .filter((id) => CATALOG_BY_ID[id]).slice(0, 16);
    const h = raw.home && typeof raw.home === 'object' ? raw.home : {};
    out.home = {
      lots: Array.isArray(h.lots) ? h.lots.slice(0, 4) : [0, 0, 0, 0],
      ends: Array.isArray(h.ends) ? h.ends.slice(0, 4) : [0, 0, 0, 0],
      layouts: Array.from({ length: 4 }, (_, n) => layoutIds(decor.layouts && decor.layouts[n])),
      savedLayouts: Array.from({ length: 4 }, (_, n) => layoutIds(decor.layouts && decor.layouts[n])),
      discoveries: Array.isArray(decor.eggs) ? decor.eggs.map((value) => Math.max(0, Math.min(7, Number(value) || 0))) : [0, 0, 0, 0],
    };
    const invites = Array.isArray(h.invites) ? h.invites.slice() : [];
    if (!h.invites) {
      for (let i = 99; i < best.length; i += 100) {
        if (best[i] && !invites.includes(i + 1)) invites.push(i + 1);
      }
    }
    let spiritRun = null;
    if (h.run && Number.isInteger(h.run.stage) && Array.isArray(h.run.board) && h.run.board.length === 42) {
      spiritRun = {
        stage: h.run.stage, board: h.run.board.slice(), leftMs: Number(h.run.left) || 0,
        cleared: Number(h.run.cleared) || 0, moves: Number(h.run.moves) || 0,
        started: !!h.run.started, paused: false, status: h.run.started ? 'playing' : 'ready',
        rngState: 0, receipt: null, big46: !!h.run.big46, flavours46: Number(h.run.flavours46) || 0,
        large46: Number(h.run.large46) || 0, ladle46: !!h.run.ladle46, bunny46: !!h.run.bunny46,
        across46: !!h.run.across46, later46: false,
      };
    }
    out.spirit = {
      invites, awarded: invites.slice(),
      deferred46: h.deferred46 && typeof h.deferred46 === 'object' ? Object.assign({}, h.deferred46) : {},
      receipt: null, run: spiritRun, finished: Number.isFinite(h.finished) ? h.finished : 0,
    };
    const parties = raw.parties && typeof raw.parties === 'object'
      ? raw.parties
      : (raw.banquets && typeof raw.banquets === 'object' ? raw.banquets : null);
    if (parties) {
      Object.keys(parties).forEach((key) => {
        const value = parties[key];
        if (value && Number.isFinite(value.score) && value.score > 0) {
          out.banquets[key] = JSON.parse(JSON.stringify(value));
        }
      });
    }
    if (raw.plans && typeof raw.plans === 'object') out.plans = JSON.parse(JSON.stringify(raw.plans));
    if (Array.isArray(raw.juryClips)) out.juryClips = JSON.parse(JSON.stringify(raw.juryClips));
    const honors = raw.honors && typeof raw.honors === 'object' ? raw.honors : {};
    const stat = honors.stat && typeof honors.stat === 'object' ? honors.stat : {};
    Object.keys(stat).forEach((key) => {
      const value = Number(stat[key]);
      if (STAT_KEY_SET[key] && Number.isFinite(value) && value >= 0) out.stats[key] = Math.floor(value);
    });
    out.stats.replays = Math.max(Number(out.stats.replays) || 0, Math.max(0, (Number(raw.clears) || 0) - cleared));
    out.studiedRecipes = Object.keys(honors.studied && typeof honors.studied === 'object' ? honors.studied : {})
      .map(Number).filter(validRecipeId);
    if (honors.dressed && typeof honors.dressed === 'object') {
      for (let n = 0; n < 4; n += 1) {
        if (honors.dressed[n] && out.wear[n]) out.lastNonDefaultWear[n] = out.wear[n];
      }
    }
    if (honors.got && typeof honors.got === 'object') {
      Object.keys(honors.got).forEach((key) => {
        const id = Number(key);
        if (MEDAL_BY_ID[id] && honors.got[key] === 2) out.medalsClaimed[id] = true;
      });
    }
    if (Number.isInteger(honors.pin)) out.pinMedal = honors.pin;
    if (raw.daily && typeof raw.daily === 'object') {
      out.daily = { day: raw.daily.day, ms: raw.daily.ms, online24: raw.daily.online24,
        paid: !!raw.daily.paid, loginDay: raw.daily.loginDay || '', loginClaimed: !!raw.daily.loginClaimed,
        streak: Number(raw.daily.streak) || 0, clears: Number(raw.daily.clears) || 0 };
    }
    out.settings = { sfx: raw.sfx !== false, music: raw.music !== false,
      volume: Number.isFinite(raw.bgmLevel) ? Math.max(0, Math.min(100, Math.floor(raw.bgmLevel))) : 40 };
    return out;
  }

  function normalizeProfile(raw) {
    if (raw && typeof raw === 'object' && (raw.v === 3 || (Array.isArray(raw.best) && raw.honors))) {
      raw = fromReferenceProfile(raw);
    }
    extendFromTrustedBest(raw);
    const profile = createProfile();
    if (!raw || typeof raw !== 'object') {
      return profile;
    }
    if (Number.isInteger(raw.unlocked)) {
      profile.unlocked = Math.min(currentLevelCount(), Math.max(1, raw.unlocked));
    }
    if (raw.best && typeof raw.best === 'object') {
      for (let i = 0; i < currentLevelCount(); i += 1) {
        const value = raw.best[i];
        if (value === 1 || value === 2) {
          profile.best[i] = value;
        }
      }
    }
    const shifts = NODE_SPECIAL || root.KitchenSpecial;
    if (shifts && typeof shifts.normalizeShiftDecks === 'function') {
      profile.shiftDecks = shifts.normalizeShiftDecks(raw.shiftDecks);
    }
    if (Number.isFinite(raw.coins) && raw.coins >= 0) {
      profile.coins = Math.floor(raw.coins);
    }
    if (Number.isFinite(raw.diamonds) && raw.diamonds >= 0) {
      profile.diamonds = Math.floor(raw.diamonds);
    }
    if (Array.isArray(raw.owned)) {
      raw.owned.forEach((id) => {
        const meta = OUTFIT_BY_ID[id];
        if (meta && meta.rarity >= 0 && !profile.owned.includes(id)) {
          profile.owned.push(id);
        }
      });
    }
    if (raw.pieces && typeof raw.pieces === 'object') {
      Object.keys(raw.pieces).forEach((key) => {
        const id = Number(key);
        const count = Math.floor(Number(raw.pieces[key]));
        if (OUTFIT_BY_ID[id] && OUTFIT_BY_ID[id].rarity >= 0 && count > 0) {
          profile.pieces[id] = count;
          if (!profile.owned.includes(id)) {
            profile.owned.push(id);
          }
        }
      });
    }
    if (Array.isArray(raw.wear) && raw.wear.length === 4) {
      for (let n = 0; n < 4; n += 1) {
        const slot = Number(raw.wear[n]);
        if (Number.isInteger(slot) && slot >= 0 && slot < LOOKS[n].length) {
          if (slot === 0 || profile.owned.includes(n * 100 + slot)) {
            profile.wear[n] = slot;
          }
        }
      }
    }
    // 旧档只认当前有效穿搭，不能从衣橱库存或换装次数推断谁穿过新衣。
    const history = Array.isArray(raw.lastNonDefaultWear) ? raw.lastNonDefaultWear : [];
    profile.lastNonDefaultWear = profile.wear.map((current, n) => {
      const slot = current || history[n];
      const look = Number.isInteger(slot) && LOOKS[n][slot];
      return look && slot > 0 && ownsOutfit(profile, look.id) ? slot : 0;
    });
    if (Number.isInteger(raw.totalDraws) && raw.totalDraws >= 0) {
      profile.totalDraws = raw.totalDraws;
    }
    if (Array.isArray(raw.recentPulls)) {
      profile.recentPulls = raw.recentPulls.slice(0, 30);
    }
    restorePity(profile, raw, 'outfit', profile.recentPulls);
    if (raw.furnitureCounts && typeof raw.furnitureCounts === 'object') {
      Object.keys(raw.furnitureCounts).forEach((key) => {
        const id = Number(key);
        const count = Math.floor(Number(raw.furnitureCounts[key]));
        if (CATALOG_BY_ID[id] && count > 0) {
          profile.furnitureCounts[id] = count;
        }
      });
    }
    if (Number.isInteger(raw.furnitureTotal) && raw.furnitureTotal >= 0) {
      profile.furnitureTotal = raw.furnitureTotal;
    }
    if (Array.isArray(raw.furnitureRecent)) {
      profile.furnitureRecent = raw.furnitureRecent.slice(0, 30);
    }
    restorePity(profile, raw, 'furniture', profile.furnitureRecent);
    if (raw.home && typeof raw.home === 'object') {
      const normalizeLayout = (layout, used) => {
        if (!Array.isArray(layout)) return [];
        const result = [];
        for (const item of layout) {
          let rawId = item;
          if (item && typeof item === 'object' && !Array.isArray(item)
            && Object.prototype.hasOwnProperty.call(item, 'id')) {
            rawId = item.id;
          }
          let id = NaN;
          if (Number.isInteger(rawId)) {
            id = rawId;
          } else if (typeof rawId === 'string' && /^\d+$/.test(rawId.trim())) {
            id = Number(rawId.trim());
          }
          if (!CATALOG_BY_ID[id]) continue;
          const count = Number(profile.furnitureCounts[id]) || 0;
          if ((used[id] || 0) >= count) continue;
          used[id] = (used[id] || 0) + 1;
          result.push(id);
          if (result.length >= 16) break;
        }
        return result;
      };
      const layoutUsed = {};
      const savedLayoutUsed = {};
      for (let n = 0; n < 4; n += 1) {
        const lot = raw.home.lots && raw.home.lots[n];
        const end = raw.home.ends && raw.home.ends[n];
        const layout = raw.home.layouts && raw.home.layouts[n];
        const savedLayout = raw.home.savedLayouts && raw.home.savedLayouts[n];
        if (Number.isInteger(lot) && lot >= 0 && lot <= 5) {
          profile.home.lots[n] = lot;
        }
        if (Number.isFinite(end) && end > 0) {
          profile.home.ends[n] = end;
        }
        const discoveries = raw.home.discoveries?.[n];
        if (profile.home.lots[n] && Number.isInteger(discoveries) && discoveries > 0 && discoveries <= 7) {
          (profile.home.discoveries ||= [0, 0, 0, 0])[n] = discoveries;
        }
        if (profile.home.lots[n] > 0 && Array.isArray(layout)) {
          profile.home.layouts[n] = normalizeLayout(layout, layoutUsed);
        }
        if (profile.home.lots[n] > 0 && Array.isArray(savedLayout)) {
          profile.home.savedLayouts[n] = normalizeLayout(savedLayout, savedLayoutUsed);
        }
      }
    }
    if (raw.banquets && typeof raw.banquets === 'object') {
      Object.keys(raw.banquets).forEach((key) => {
        const value = raw.banquets[key];
        if (value && Number.isFinite(value.score)) {
          const saved = { score: Math.max(0, Math.floor(value.score)) };
          if (Number.isInteger(value.count) && value.count >= 0 && value.count <= CHARACTER_NAMES.length) {
            saved.count = value.count;
          }
          if (value.full === true) {
            saved.full = true;
          }
          if (Array.isArray(value.wear) && value.wear.length === 4
            && value.wear.every((slot, n) => Number.isInteger(slot) && slot >= 0 && slot < LOOKS[n].length)) {
            saved.wear = value.wear.slice();
          }
          if (Array.isArray(value.votes) && value.votes.length === 3
            && value.votes.every((vote) => Number.isInteger(vote) && vote >= 0 && vote <= 100)) {
            saved.votes = value.votes.slice();
          }
          profile.banquets[key] = saved;
        }
      });
    }
    if (raw.plans && typeof raw.plans === 'object') {
      Object.keys(raw.plans).forEach((key) => {
        const index = Number(key);
        const wear = raw.plans[key];
        if (!Number.isInteger(index) || index < 0 || !Array.isArray(wear) || wear.length !== CHARACTER_NAMES.length) return;
        if (wear.every((slot, n) => Number.isInteger(slot) && LOOKS[n][slot]
          && ownsOutfit(profile, LOOKS[n][slot].id))) {
          profile.plans[index] = wear.slice();
        }
      });
    }
    if (Array.isArray(raw.juryClips)) {
      const seen = new Set();
      for (const clip of raw.juryClips) {
        if (!clip || !Number.isInteger(clip.code) || seen.has(clip.code)) continue;
        const look = OUTFIT_BY_ID[clip.code];
        if (!look || look.rarity !== 4 || !profile.owned.includes(clip.code)) continue;
        if (!Array.isArray(clip.votes) || clip.votes.length !== 3
          || !clip.votes.every((vote) => Number.isInteger(vote) && vote >= 10 && vote <= 100)) continue;
        seen.add(clip.code);
        profile.juryClips.push({ code: clip.code, votes: clip.votes.slice() });
      }
    }
    if (raw.medalsClaimed && typeof raw.medalsClaimed === 'object') {
      Object.keys(raw.medalsClaimed).forEach((key) => {
        if (raw.medalsClaimed[key] && MEDAL_BY_ID[Number(key)]) {
          profile.medalsClaimed[Number(key)] = true;
        }
      });
    }
    if (Number.isInteger(raw.pinMedal) && profile.medalsClaimed[raw.pinMedal]) {
      profile.pinMedal = raw.pinMedal;
    }
    if (raw.stats && typeof raw.stats === 'object') {
      Object.keys(profile.stats).forEach((key) => {
        const value = Number(raw.stats[key]);
        if (Number.isFinite(value) && value >= 0) {
          profile.stats[key] = Math.floor(value);
        }
      });
      // 旧档只补记现有计数能证明的平衡，不从不相等的计数猜过去达成过。
      recordExactFair(profile, profile.stats);
    }
    if (Array.isArray(raw.studiedRecipes)) {
      profile.studiedRecipes = [...new Set(raw.studiedRecipes.filter(validRecipeId))];
    }
    if (raw.daily && typeof raw.daily === 'object') {
      if (typeof raw.daily.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.daily.day)) {
        profile.daily.day = raw.daily.day;
        // An older save proves the last visit, not a chain of earlier days or
        // the dates of historical wins. Do not infer either from totals.
        const { streak, clears } = raw.daily;
        profile.daily.streak = Number.isSafeInteger(streak) && streak > 0 && streak <= profile.stats.visits ? streak : 1;
        profile.daily.clears = Number.isSafeInteger(clears) && clears > 0 && clears <= Object.keys(profile.best).length ? clears : 0;
      }
      if (Number.isFinite(raw.daily.ms)) {
        profile.daily.ms = Math.max(0, Math.min(600000, Math.floor(raw.daily.ms)));
      }
      // 跨零的片段只有当天部分计入 #234；保留显式计时（含 0 和小数毫秒）。
      // 旧档没有独立计数时，才退回已校验的十分钟计时。
      profile.daily.online24 = Number.isFinite(raw.daily.online24)
        ? Math.min(1800000, Math.max(0, raw.daily.online24))
        : profile.daily.ms;
      profile.daily.paid = !!raw.daily.paid;
      if (typeof raw.daily.loginDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.daily.loginDay)) {
        profile.daily.loginDay = raw.daily.loginDay;
      }
      profile.daily.loginClaimed = !!raw.daily.loginClaimed;
    }
    if (raw.settings && typeof raw.settings === 'object') {
      profile.settings.sfx = raw.settings.sfx !== false;
      profile.settings.music = raw.settings.music !== false;
      if (Number.isFinite(raw.settings.volume)) {
        profile.settings.volume = Math.max(0, Math.min(100, Math.floor(raw.settings.volume)));
      }
    }
    if (Array.isArray(raw.mailRead)) {
      profile.mailRead = raw.mailRead.filter((id) => typeof id === 'string').slice(0, 1000);
    }
    if (Array.isArray(raw.mailClaimed)) {
      profile.mailClaimed = raw.mailClaimed.filter((id) => typeof id === 'string').slice(0, 1000);
    }
    if (Array.isArray(raw.redeemed)) {
      profile.redeemed = raw.redeemed.filter((id) => typeof id === 'string').slice(0, 100);
    }
    if (Array.isArray(raw.news)) {
      profile.news = raw.news
        .filter((item) => item && typeof item === 'object')
        .slice(0, 20);
    }
    if (raw.giftClaimed && typeof raw.giftClaimed === 'object') {
      Object.keys(raw.giftClaimed).forEach((key) => {
        if (GIFT_BOX_BY_ID[key] && raw.giftClaimed[key]) {
          profile.giftClaimed[key] = true;
        }
      });
    }
    if (Object.prototype.hasOwnProperty.call(raw, 'spirit')) {
      profile.spirit = normalizeSpiritHome(raw.spirit);
    }
    return profile;
  }

  /** 固定 UTC+8 的每日 300 金币；时钟回拨不另发。 */
  function applyDaily(profile, now) {
    const day = dayKey(now);
    if (day > profile.daily.day) {
      const consecutive = Date.parse(day) - Date.parse(profile.daily.day) === 86400000;
      profile.daily.streak = consecutive ? (profile.daily.streak || 1) + 1 : 1;
      profile.daily.clears = 0;
      recordMaxStat(profile, 'bestStreakDays', profile.daily.streak);
      profile.daily.day = day;
      profile.daily.ms = 0;
      profile.daily.online24 = 0;
      profile.daily.paid = false;
      profile.coins += 300;
      recordStat(profile, 'visits', 1);
      return 300;
    }
    return 0;
  }

  /** 当天累计玩满 10 分钟再 +500；返回本次新增金币数。 */
  function addPlayTime(profile, ms, now = Date.now()) {
    if (!Number.isFinite(ms) || ms <= 0) {
      return 0;
    }
    const day = dayKey(now);
    if (profile.daily.day !== day) {
      applyDaily(profile, now);
    }
    if (!day || profile.daily.day !== day) return 0;
    // 独立于十分钟奖励，满半小时后仍须在目标时段有一次有效在线计时。
    const daily = profile.daily;
    const elapsedToday = Math.min(ms, Math.max(0, (now + UTC8_OFFSET_MS) % 86400000));
    daily.online24 = Math.min(1800000, (daily.online24 ?? daily.ms ?? 0) + elapsedToday);
    if (daily.online24 === 1800000 && !profile.stats.late24 &&
        new Date(new Date(now).getTime() + UTC8_OFFSET_MS).getUTCHours() === 2) {
      recordMaxStat(profile, 'late24', 1);
    }
    profile.daily.ms = Math.min(600000, (profile.daily.ms || 0) + ms);
    if (!profile.daily.paid && profile.daily.ms >= 600000) {
      profile.daily.paid = true;
      profile.coins += 500;
      recordStat(profile, 'dailyGift', 1);
      return 500;
    }
    return 0;
  }

  /** 每日 2000 金币登录礼：固定 UTC+8，每天可领一次，与每日 300 金币独立。 */
  function loginGiftAvailable(profile, now) {
    const day = dayKey(now);
    return !!day && (!profile.daily || day > (profile.daily.loginDay || ''));
  }

  function claimLoginGift(profile, now) {
    const day = dayKey(now);
    if (!profile.daily) {
      profile.daily = { day: '', ms: 0, paid: false, loginDay: '', loginClaimed: false };
    }
    if (!loginGiftAvailable(profile, now)) {
      return { ok: false, error: 'claimed', day, coins: 0 };
    }
    profile.daily.loginDay = day;
    profile.daily.loginClaimed = true;
    profile.coins += 2000;
    return { ok: true, coins: 2000, day };
  }

  // 旧页面会在 finishLevel 后再发一份含速度/上滑等字段的 level-win；只消费一次，不写进存档。
  const pendingWins = new WeakMap();

  function recordResults36(profile, state, { fixedOrders, perfect, firstClear, isGem }) {
    const special = state.special;
    const proof = state.proof36 || {};
    const path = typeof proof.path === 'string' ? proof.path : '';
    // 失手本身不是重做证据；引擎核对过合成来源、菜、客人和 5 秒时限后才会置位。
    if (fixedOrders && proof.remade === true) recordMaxStat(profile, 'remake36', 1);
    if (fixedOrders && !special?.isSpecial && !isGem) {
      if (proof.ready === true) recordMaxStat(profile, 'pantry36', 1);
      if (path.length === state.totalOrders && path.includes('1') && path.includes('2') && path.endsWith('00')) {
        recordMaxStat(profile, 'lastBat36', 1);
      }
      if (state.totalOrders === 6 && path === '210012') recordMaxStat(profile, 'mirror36', 1);
      if (perfect && Array.isArray(proof.berries) && proof.berries.some(i => state.board?.[i]?.foodId === 0)) {
        recordMaxStat(profile, 'berry36', 1);
      }
    }
    if (!firstClear || !special?.isSpecial) return;
    const mini = special.mini;
    if (fixedOrders && special.kind === 'ice' && special.melted && special.noBlow36 === true && special.ice?.length === 0) {
      recordMaxStat(profile, 'manualIce36', 1);
    } else if (fixedOrders && special.kind === 'rain' && special.wiped36 === true) {
      recordMaxStat(profile, 'rainPair36', 1);
    } else if (special.kind === 'treasure' && special.manual36 === true && special.shells36 === 10
      && mini?.score === 100 && mini.errors === 0) {
      recordMaxStat(profile, 'shells36', 1);
    } else if (special.kind === 'cake' && mini?.layers === 8 && mini.drops === 0 && mini.goldHits === 0) {
      recordMaxStat(profile, 'crooked36', 1);
    } else if (special.kind === 'night' && mini?.step === 5 && mini.peeks === 1 && mini.errors === 2 && special.first36 === 2) {
      recordMaxStat(profile, 'quiz36', 1);
    } else if (special.kind === 'feast' && special.manual36 === true && special.served === 15
      && path.length === 15 && ['0', '1', '2'].every(guest => path.split(guest).length === 6)) {
      recordMaxStat(profile, 'equal36', 1);
    }
  }

  /** 逐步记账的调用方传 actionsCounted；旧调用方仍在结算时汇总合成、上菜次数。 */
  function finishLevel(profile, levelIndex, result, state, options = {}) {
    if (state.status && state.status !== 'won') {
      return { firstClear: false, fixedOrders: false, perfect: false, base: 0, bonus: 0, coins: 0, diamonds: 0 };
    }
    if (state && state.status === 'won' && CORE && typeof CORE.ensureLevel === 'function'
      && Number.isInteger(levelIndex) && (levelIndex + 1) % SEGMENT_SIZE === 0) {
      CORE.ensureLevel(levelIndex + 1);
    }
    const levelLimit = currentLevelCount();
    const prevBest = profile.best[levelIndex] || 0;
    const firstClear = prevBest === 0 && !state.special?.replay;
    const isGem = CORE && CORE.isGemLevel ? CORE.isGemLevel(levelIndex) : (levelIndex + 1) % 5 === 0;
    const perfect = !!result.perfect;
    const left = Number.isFinite(result.timeLeftMs) ? result.timeLeftMs : (state.timeLeftMs || 0);
    const coins = CORE.CLEAR_COINS;
    const diamonds = firstClear && isGem ? 5 : 0;

    profile.coins += coins;
    profile.diamonds += diamonds;
    profile.best[levelIndex] = Math.max(prevBest, perfect ? 2 : 1);
    profile.unlocked = Math.max(profile.unlocked, Math.min(levelLimit, levelIndex + 2));
    if (!state.actionsCounted && !(options && options.actionsCounted)) {
      recordStat(profile, 'merges', state.merges || 0);
      recordStat(profile, 'served', state.servedCount || 0);
    }
    // Filling a gap in a closed shift adds a new best entry (already counted as a win).
    if (prevBest) {
      profile.stats.replays += 1;
    }
    const special = state.special;
    // 固定订单包含冰雨等营业；狂欢即使送满 24 盘也和其他小游戏一样单独结算。
    const fixedOrders = state.status === 'won' && !special?.mini
      && !['feast', 'treasure', 'cake', 'night'].includes(special?.kind || result.specialKind)
      && Number.isInteger(state.totalOrders) && state.totalOrders > 0 && state.servedCount === state.totalOrders;
    if (state.status === 'won') {
      // 最后一盘可能先于午夜后的第一次计时刷新。已开灶的档按结算时刻日切，
      // 出勤奖励独立入账，不计入关卡收据；纯回合调用不替未开灶的档签到。
      const now = options?.now ?? Date.now();
      const day = dayKey(now);
      if (profile.daily.day && day > profile.daily.day) applyDaily(profile, now);
      if (firstClear && profile.daily.day && profile.daily.day === day) {
        profile.daily.clears = (profile.daily.clears || 0) + 1;
        recordMaxStat(profile, 'sprintBest', profile.daily.clears);
      }
      pendingWins.set(profile, { fixedOrders, airCount: options?.airCount });
      recordResults36(profile, state, { fixedOrders, perfect, firstClear, isGem });
      if (special?.kind === 'feast') recordStat(profile, 'cleanRun24', 0, 'set');
    }
    if (fixedOrders) {
      recordMaxStat(profile, 'orders', state.totalOrders);
      const clean = state.board?.length === CORE.BOARD_SIZE && state.board.every(cell => cell.empty || cell.isAha);
      if (clean) recordMaxStat(profile, 'clean24', recordStat(profile, 'cleanRun24', 1));
      else recordStat(profile, 'cleanRun24', 0, 'set');
      if (Number.isFinite(left) && left > 0) {
        if (state.totalTimeMs > 0 && left >= state.totalTimeMs / 2) recordStat(profile, 'fast', 1);
        if (left <= 1000) recordMaxStat(profile, 'buzzer', 1);
        if (left <= 500) recordMaxStat(profile, 'halfBeat', 1);
      }
      if (Number.isInteger(options?.airCount) && options.airCount >= 0 && options.airCount <= state.totalOrders) {
        recordMaxStat(profile, 'airCount', options.airCount);
        if (options.airCount === state.totalOrders) {
          recordStat(profile, 'air', 1);
          if (perfect && state.totalOrders >= 6) recordMaxStat(profile, 'sixAir', 1);
        }
      }
    }
    // 普通关的捣乱与喂食：只在真实通关结算时记通关类成就，重玩可再触发仍照常累计。
    if (fixedOrders && special?.isPrank && !special.isSpecial) {
      const bites = Number(special.bites) || 0;
      if (special.kind === 'peek') {
        recordMaxStat(profile, 'peekWin', 1);
        // 馋嘴关零喂食与传菜时护菜命中是两项独立成就。
        if (special.bites === 0) recordStat(profile, 'guard', 1);
      }
      if (special.kind === 'sneeze' && special.pranked === true && Array.isArray(special.effects) && special.effects.includes('sneeze')) {
        recordMaxStat(profile, 'wind', 1);
      }
      if (special.oops === true) {
        recordMaxStat(profile, 'oops', 1);
      }
      if (bites >= 3) {
        recordMaxStat(profile, 'buffet', 1);
      }
    }
    return { firstClear, fixedOrders, perfect, base: coins, bonus: 0, coins, diamonds };
  }

  /** 超时只差最后一道且案板上已有该菜。此路径不发奖励或更新关卡进度。 */
  function finishLoss(profile, state) {
    if (state && state.status === 'lost') {
      pendingWins.delete(profile);
      recordStat(profile, 'cleanRun24', 0, 'set');
      const specialGuard = state.special && state.special.guard;
      const round = Object.assign({}, state, {
        guardOutcome: state.guardOutcome || (specialGuard && specialGuard.outcome),
        interruption: state.interruption || (specialGuard && specialGuard.pending),
      });
      const rules = createMedalRules(profile, round);
      if (rules && typeof rules.kitchen46 === 'function') rules.kitchen46('lost');
    }
    if (!state || state.status !== 'lost' || state.timeLeftMs !== 0 || state.special?.mini
      || state.servedCount !== state.totalOrders - 1) return;
    const waiting = state.guests.find((guest) => guest.hasDish);
    if (waiting && state.board.some((cell) => cell.foodId === waiting.dishId)) {
      recordMaxStat(profile, 'late', 1);
    }
  }

  /** 创建 51.0 成就规则上下文；第二参数为 round，第三参数可显式传入原版适配器。 */
  function createMedalRules(profile, round, adapters) {
    if (!DATA || typeof DATA.createMedalRules !== 'function' || !profile) return null;
    return DATA.createMedalRules(profile, adapters || null, round || null);
  }

  function abandonRound(profile, state) {
    if (!profile) return false;
    pendingWins.delete(profile);
    recordStat(profile, 'cleanRun24', 0, 'set');
    const source = state || {};
    const specialGuard = source.special && source.special.guard;
    const round = Object.assign({}, source, {
      guardOutcome: source.guardOutcome || (specialGuard && specialGuard.outcome),
      interruption: source.interruption || (specialGuard && specialGuard.pending),
    });
    const rules = createMedalRules(profile, round);
    if (rules && typeof rules.kitchen46 === 'function') {
      rules.kitchen46('new', { abandon: true });
    }
    return true;
  }

  function pickTier(pity, random) {
    // 只抽一次自然稀有度，再取最高到期下限；不重抽，也不覆盖更高的自然结果。
    let draw = Math.floor(randomBound(random) * 10000);
    let tier = 0;
    while (tier < 4 && draw >= WEIGHTS[tier]) {
      draw -= WEIGHTS[tier];
      tier += 1;
    }
    const misses = Array.isArray(pity) ? pity : [pity];
    const natural = tier;
    PITY_RULES.forEach((rule, i) => {
      if (misses[i] >= rule.limit - 1) tier = Math.max(tier, rule.tier);
    });
    return { tier, safe: tier > natural };
  }

  function drawTier(profile, pool, random) {
    const misses = PITY_RULES.map(rule => profile[rule[pool]] || 0);
    const picked = pickTier(misses, random);
    PITY_RULES.forEach((rule, i) => {
      profile[rule[pool]] = picked.tier >= rule.tier ? 0 : misses[i] + 1;
    });
    return picked;
  }

  function poolId(random, pool) {
    return pool[pickIndex(random, pool.length)];
  }

  function outfitView(id) {
    const look = OUTFIT_BY_ID[id];
    if (!look) {
      return null;
    }
    return {
      id,
      n: look.n,
      x: look.x,
      name: look.name,
      theme: look.theme,
      themeName: THEMES[look.theme],
      rarity: look.rarity,
      rarityName: rarityName(look.rarity),
      characterName: look.characterName,
    };
  }

  function rollOutfits(profile, count, random) {
    const times = count === 10 ? 10 : 1;
    const cost = times * 100;
    if (profile.coins < cost) {
      return { ok: false, error: 'coins', cost, coins: profile.coins };
    }
    profile.coins -= cost;
    const results = [];
    for (let i = 0; i < times; i += 1) {
      const picked = drawTier(profile, 'outfit', random);
      const id = poolId(random, OUTFIT_POOLS[picked.tier]);
      const look = OUTFIT_BY_ID[id];
      const prevCount = profile.pieces[id] || 0;
      let refund = 0;
      let newCount = prevCount + 1;
      let isNew = false;
      if (prevCount >= MARKS[4]) {
        refund = 20;
        profile.coins += refund;
        newCount = prevCount;
      } else {
        profile.pieces[id] = newCount;
        if (prevCount === 0) {
          isNew = true;
          if (!profile.owned.includes(id)) {
            profile.owned.push(id);
          }
        }
      }
      profile.totalDraws += 1;
      const grade = gradeFor(newCount);
      const result = {
        id,
        name: look.name,
        characterName: look.characterName,
        theme: look.theme,
        themeName: THEMES[look.theme],
        rarity: look.rarity,
        rarityName: rarityName(look.rarity),
        tier: picked.tier,
        safe: picked.safe,
        isNew,
        count: newCount,
        grade,
        frameName: frameName(grade),
        refund,
      };
      results.push(result);
      profile.recentPulls.unshift({
        id,
        tier: picked.tier,
        safe: picked.safe,
        isNew,
        count: newCount,
        refund,
      });
      if (profile.recentPulls.length > 30) {
        profile.recentPulls.length = 30;
      }
    }
    if (times === 10) {
      // 本次十连是唯一的分组依据，不能把十次单抽或跨批的近期记录拼在一起。
      const copies = new Map();
      for (const { id } of results) copies.set(id, (copies.get(id) || 0) + 1);
      recordStat(profile, 'packs', 1);
      recordMaxStat(profile, 'triplet', Math.max(...copies.values()));
      if (copies.size === times) recordMaxStat(profile, 'tenUnique', 1);
      if (results[0].id === results[times - 1].id) recordMaxStat(profile, 'again36', 1);
    }
    // A single pull can complete a wardrobe. Only the ten-card rule counts packs.
    const rules = createMedalRules(profile, null);
    rules?.home46('draw', { cards: results.map(({ id, count, refund }) => ({ code: id, count, refund })) });
    return { ok: true, cost, results, coins: profile.coins, pity: profile.pity };
  }

  function furnitureView(id) {
    const item = CATALOG_BY_ID[id];
    if (!item) {
      return null;
    }
    return {
      id,
      name: item.name,
      t: item.t,
      tierName: rarityName(item.t),
      type: item.type,
      rug: !!item.rug,
    };
  }

  function rollFurniture(profile, count, random) {
    const times = count === 10 ? 10 : 1;
    const cost = times * 100;
    if (profile.coins < cost) {
      return { ok: false, error: 'coins', cost, coins: profile.coins };
    }
    profile.coins -= cost;
    const results = [];
    for (let i = 0; i < times; i += 1) {
      const picked = drawTier(profile, 'furniture', random);
      const id = poolId(random, FURNITURE_POOLS[picked.tier]);
      const item = CATALOG_BY_ID[id];
      const prev = profile.furnitureCounts[id] || 0;
      profile.furnitureCounts[id] = prev + 1;
      profile.furnitureTotal += 1;
      const result = {
        id,
        name: item.name,
        tier: picked.tier,
        tierName: rarityName(picked.tier),
        safe: picked.safe,
        type: item.type,
        rug: !!item.rug,
        isNew: prev === 0,
        count: prev + 1,
      };
      results.push(result);
      profile.furnitureRecent.unshift({
        id,
        tier: picked.tier,
        safe: picked.safe,
        isNew: prev === 0,
        count: prev + 1,
      });
      if (profile.furnitureRecent.length > 30) {
        profile.furnitureRecent.length = 30;
      }
    }
    if (times === 10) {
      const rules = createMedalRules(profile, null);
      if (rules && typeof rules.pack46 === 'function') {
        rules.pack46(results.map((item) => ({ id: item.id })), true);
      }
    }
    return { ok: true, cost, results, coins: profile.coins, pity: profile.furniturePity };
  }

  function ownsOutfit(profile, id) {
    const look = OUTFIT_BY_ID[id];
    return !!look && (look.x === 0 || profile.owned.includes(id));
  }

  // Validate the whole selection first. One click on a group outfit should
  // never earn a medal for a transient mix of old and new slots.
  function equipSelection(profile, slots) {
    if (!Array.isArray(slots) || slots.length !== CHARACTER_NAMES.length) return 0;
    for (let n = 0; n < slots.length; n++) {
      const slot = slots[n];
      if (!Number.isInteger(slot) || !LOOKS[n][slot] || !ownsOutfit(profile, LOOKS[n][slot].id)) return 0;
    }
    let changed = 0;
    slots.forEach((slot, n) => {
      if (profile.wear[n] === slot) return;
      profile.wear[n] = slot;
      if (slot !== 0) profile.lastNonDefaultWear[n] = slot;
      changed++;
    });
    if (changed) {
      profile.stats.changed = (profile.stats.changed || 0) + changed;
      createMedalRules(profile, null)?.outfit46();
    }
    return changed;
  }

  function equipOutfit(profile, n, slot) {
    if (!Number.isInteger(n) || n < 0 || n > 3) {
      return { ok: false };
    }
    if (!Number.isInteger(slot) || slot < 0 || slot >= LOOKS[n].length) {
      return { ok: false };
    }
    const id = n * 100 + slot;
    if (!ownsOutfit(profile, id)) {
      return { ok: false, error: 'locked' };
    }
    if (profile.wear[n] !== slot) {
      const slots = profile.wear.slice();
      slots[n] = slot;
      if (!equipSelection(profile, slots)) return { ok: false, error: 'locked' };
    }
    return { ok: true, id, slot };
  }

  function banquetResult(profile, index, wear) {
    const originalIndex = Number.isInteger(index) ? index : 0;
    const safeIndex = ((originalIndex % BANQUET_COUNT) + BANQUET_COUNT) % BANQUET_COUNT;
    const info = BANQUETS[safeIndex];
    const theme = info[1];
    const useWear = Array.isArray(wear) ? wear : profile.wear;
    const view = Object.assign(Object.create(profile), { parties: profile.banquets });
    const original = DATA.rules51 && typeof DATA.rules51.evaluate === 'function'
      ? DATA.rules51.evaluate(view, originalIndex, useWear)
      : null;
    if (original) {
      const perfect = original.count === 4 && original.style === TOP_STYLE[theme];
      return {
        index: originalIndex,
        name: info[0],
        theme,
        themeName: THEMES[theme],
        description: info[2],
        quote: info[3],
        count: original.count,
        perfect,
        votes: original.votes.slice(),
        rating: original.rating,
        total: original.total,
        style: original.style,
        previous: original.paid,
        full: original.count === CHARACTER_NAMES.length,
        pay: original.pay,
        judges: JUDGES,
        clips: original.clips ? original.clips.slice() : [],
      };
    }
    let count = 0;
    let style = 0;
    for (let n = 0; n < 4; n += 1) {
      const slot = useWear[n] || 0;
      const look = LOOKS[n][slot];
      if (!look) {
        continue;
      }
      if (slot !== 0 && look.theme === theme) {
        count += 1;
      }
      if (look.rarity >= 0) {
        style += OUTFIT_POINTS[look.rarity + 1];
      }
    }
    const perfect = count === 4 && style === TOP_STYLE[theme];
    const fashion = Math.min(style, 40) / 40;
    const votes = JUDGES.map((judge) => {
      if (perfect) {
        return 100;
      }
      return Math.min(99, 10 + judge.theme * count + Math.round(judge.fashion * fashion));
    });
    const rating = Math.round(votes.reduce((sum, v) => sum + v, 0) / votes.length);
    const total = rating * 10;
    const previous = profile.banquets[index] && profile.banquets[index].score ? profile.banquets[index].score : 0;
    return {
      index,
      name: info[0],
      theme,
      themeName: THEMES[theme],
      description: info[2],
      quote: info[3],
      count,
      style,
      perfect,
      votes,
      rating,
      total,
      previous,
      full: count === CHARACTER_NAMES.length,
      pay: Math.max(0, total - previous),
      judges: JUDGES,
    };
  }

  // 51.0 matchAll(): per partner only the strongest matching and strongest
  // non-matching look can win; enumerate those candidates and rank by
  // rating, then matched partners, then style.  This computes a plan only and
  // never changes profile.wear or profile.stats.
  function autoBanquetPlan(profile, index) {
    const originalIndex = Number.isInteger(index) ? index : 0;
    const safeIndex = ((originalIndex % BANQUET_COUNT) + BANQUET_COUNT) % BANQUET_COUNT;
    const theme = BANQUETS[safeIndex][1];
    const current = (profile && profile.wear ? profile.wear : [0, 0, 0, 0]).slice();
    const choices = CHARACTER_NAMES.map((_, n) => {
      const set = Array.from(new Set([0, ...((profile && profile.owned) || [])
        .filter((code) => Math.floor(code / 100) === n)
        .map((code) => code % 100)]));
      const weight = (x) => (LOOKS[n][x].rarity + 1) * 12
        + gradeFor((profile && profile.pieces && profile.pieces[LOOKS[n][x].id]) || 0) * 2
        + Number(current[n] === x);
      const sorted = set.filter((x) => !!LOOKS[n][x]).sort((a, b) => weight(b) - weight(a));
      return [
        sorted.find((x) => LOOKS[n][x].theme === theme),
        sorted.find((x) => LOOKS[n][x].theme !== theme),
      ].filter(Number.isInteger);
    });
    let best = null;
    function walk(wear) {
      if (wear.length === 4) {
        const result = banquetResult(profile, originalIndex, wear);
        if (!result) return;
        const key = result.rating * 1000 + result.count * 100 + result.style;
        if (!best || key > best.key) best = { key, wear: wear.slice() };
        return;
      }
      for (const x of choices[wear.length]) walk(wear.concat(x));
    }
    walk([]);
    return best ? best.wear : null;
  }

  // 只在正式赴宴时记账；预览不算，低分重赛也有自己的穿搭和评委票。
  function recordBanquetMedals(profile, result, prior) {
    const looks = LOOKS.map((row, n) => row[profile.wear[n]]);
    if (looks.some(look => !look || !ownsOutfit(profile, look.id))) return;

    // 糯糯戴着樱桃花环参加软糖主题茶会。
    if (result.theme === 1 && looks[1].id === 102) recordMaxStat(profile, 'frog', 1);
    if (looks.every(look => look.ownedDefault)) recordMaxStat(profile, 'nobody', 1);
    if (result.count === 0 && looks.every(look => !look.ownedDefault)) recordMaxStat(profile, 'wrong', 1);
    if (result.count === 1 && looks[3].theme === result.theme) recordMaxStat(profile, 'ghostOnly', 1);
    if (result.full) {
      if (prior?.score > 0 && prior.count === 0) recordMaxStat(profile, 'revenge', 1);
      if (looks.every(look => look.rarity === 0)) recordMaxStat(profile, 'plain36', 1);
    }
    if (result.votes.length === 3 && result.votes.every(vote => vote === 99)) recordMaxStat(profile, 'call36', 1);
  }

  function applyBanquet(profile, index, wear) {
    const originalIndex = Number.isInteger(index) ? index : 0;
    const safeIndex = ((originalIndex % BANQUET_COUNT) + BANQUET_COUNT) % BANQUET_COUNT;
    const planned = Array.isArray(wear) ? wear : (profile.plans && profile.plans[originalIndex]);
    const useWear = Array.isArray(planned) && planned.length === CHARACTER_NAMES.length
      && planned.every((slot, n) => Number.isInteger(slot) && LOOKS[n][slot]
        && ownsOutfit(profile, LOOKS[n][slot].id))
      ? planned.slice() : profile.wear.slice();
    const result = banquetResult(profile, originalIndex, useWear);
    // Formal entry commits the chosen plan to the wardrobe, matching 51.0
    // enter(); previewing/auto-fitting itself must not change wear or stats.
    profile.wear = useWear.slice();
    const prior = profile.banquets[result.index];
    recordBanquetMedals(profile, result, prior);
    const rules = createMedalRules(profile, null);
    if (rules && typeof rules.banquet46 === 'function') {
      rules.banquet46(result.index, profile.wear.slice(), result.votes.slice(), prior);
    }
    const full = !!(prior && (prior.full === true || prior.count === CHARACTER_NAMES.length)) || result.full;
    if (result.total >= result.previous) {
      profile.coins += result.pay;
      profile.banquets[result.index] = {
        score: result.total,
        count: result.count,
        full,
        wear: profile.wear.slice(),
        votes: result.votes.slice(),
      };
      recordMaxStat(profile, 'score', result.total);
    } else if (prior && full && prior.full !== true) {
      // Preserve genuine all-four theme evidence even after a lower-scoring replay.
      prior.full = true;
    }
    const clips = profile.juryClips || (profile.juryClips = []);
    for (const code of result.clips || []) {
      const look = OUTFIT_BY_ID[code];
      if (!look || look.rarity !== 4) continue;
      if (!clips.some((clip) => clip.code === code)) {
        clips.push({ code, votes: result.votes.slice() });
      }
    }
    if (profile.plans) delete profile.plans[result.index];
    if (rules && typeof rules.album46 === 'function') rules.album46(result.index);
    if (rules && typeof rules.outfit46 === 'function') rules.outfit46();
    return result;
  }

  function banquetUnlocked(profile, index) {
    return !!profile.best[(index + 1) * SEGMENT_SIZE - 1];
  }

  function computedStats(profile) {
    const cleared = Object.keys(profile.best).filter((key) => profile.best[key] > 0);
    const perfect = cleared.filter((key) => profile.best[key] === 2);
    const maxLevel = cleared.reduce((max, key) => Math.max(max, Number(key) + 1), 0);
    const ownedLooks = profile.owned.map((id) => OUTFIT_BY_ID[id]).filter(Boolean);
    const themeCounts = [0, 0, 0, 0, 0, 0, 0];
    const rarityCounts = [0, 0, 0, 0, 0];
    const frameCounts = [0, 0, 0, 0, 0];
    const outfitsPerCharacter = [0, 0, 0, 0];
    const themeOwners = themeCounts.map(() => new Set());
    const dressed = profile.wear.filter((slot, n) => slot || profile.lastNonDefaultWear?.[n]).length;
    ownedLooks.forEach((look) => {
      themeCounts[look.theme] += 1;
      outfitsPerCharacter[look.n] += 1;
      themeOwners[look.theme].add(look.n);
      rarityCounts[look.rarity] += 1;
      const grade = gradeFor(profile.pieces[look.id] || 0);
      frameCounts[grade] += 1;
    });
    const banquets = Object.keys(profile.banquets).filter((key) => profile.banquets[key].score > 0);
    const banquetThemes = new Set(banquets.map(key => BANQUETS[Number(key) % BANQUET_COUNT]?.[1])
      .filter(theme => theme != null));
    const dishes = STANDARD_DISH_IDS.filter(id => profile.stats['dish' + id] > 0);
    const furniture = CATALOG.filter(item => profile.furnitureCounts[item.id] > 0);
    const savedLayoutStats = homeLayoutStats(profile);
    const derived = {
      level: maxLevel,
      wins: cleared.length + (profile.stats.replays || 0),
      perfect: perfect.length,
      // fast 和 orders 只读实测事件：完美并不等于余时过半，累计上菜也不是单局纪录。
      fair: Math.min(...[0, 1, 2].map((guest) => profile.stats['served' + guest] || 0)),
      families: ['sweet', 'bread', 'fish', 'tea'].filter((key) => profile.stats[key] > 0).length,
      variety: dishes.length,
      mix0: dishes.filter(id => Math.floor(id / 4) === 0).length,
      mix1: dishes.filter(id => Math.floor(id / 4) === 1).length,
      mix2: dishes.filter(id => Math.floor(id / 4) === 2).length,
      mix3: dishes.filter(id => Math.floor(id / 4) === 3).length,
      signatures: dishes.filter(id => id % 4 === 3).length,
      clothes: profile.owned.length,
      each: Math.min(...outfitsPerCharacter),
      sets: themeOwners.filter(owners => owners.size === CHARACTER_NAMES.length).length,
      pulls: profile.totalDraws || 0,
      feasts: banquets.length,
      partyKinds: banquetThemes.size,
      themeWins: banquets.filter((key) => {
        const record = profile.banquets[key];
        return !!record && (record.full === true || record.count === CHARACTER_NAMES.length);
      }).length,
      score: Math.max(0, ...banquets.map(key => profile.banquets[key].score)),
      dressed,
      themes: themeCounts.filter((c) => c > 0).length,
      theme1: themeCounts[1],
      theme2: themeCounts[2],
      theme3: themeCounts[3],
      theme4: themeCounts[4],
      theme5: themeCounts[5],
      theme6: themeCounts[6],
      sr: rarityCounts[1] + rarityCounts[2] + rarityCounts[3] + rarityCounts[4],
      ssr: rarityCounts[2] + rarityCounts[3] + rarityCounts[4],
      hr: rarityCounts[3] + rarityCounts[4],
      secrets: rarityCounts[4],
      bronze: frameCounts[1] + frameCounts[2] + frameCounts[3] + frameCounts[4],
      silver: frameCounts[2] + frameCounts[3] + frameCounts[4],
      gold: frameCounts[3] + frameCounts[4],
      rainbow: frameCounts[4],
      nestHomes: profile.home.lots.filter((level) => level > 0).length,
      nestEach: profile.home.lots.filter(level => level > 1).length,
      nestUp: profile.home.lots.reduce((sum, level) => sum + Math.max(0, level - 1), 0),
      nestDraw: profile.furnitureTotal || 0,
      nestCount: furniture.length,
      nestDup: Math.max(0, ...furniture.map(item => profile.furnitureCounts[item.id])),
      nestBoxes: new Set(furniture.map(item => item.type)).size,
      nestRare: furniture.filter(item => item.t >= 2).length,
      nestHide: furniture.filter(item => item.t === 4).length,
      nestPlaced: savedLayoutStats.nestPlaced,
      nestFurnished: savedLayoutStats.nestFurnished,
      nestKinds: savedLayoutStats.nestKinds,
      nestSame: savedLayoutStats.nestSame,
      replays: profile.stats.replays || 0,
      changed: profile.stats.changed || 0,
      packs: profile.stats.packs || 0,
    };
    // 旧版派生值继续生效；事件 API 记下的值若更高则采用记录值，保证每个键都能增长。
    const s = Object.assign({}, profile.stats);
    Object.keys(derived).forEach((key) => {
      s[key] = Math.max(Number(derived[key]) || 0, Number(profile.stats[key]) || 0);
    });
    // 不从旧档的通用计数反推看过哪些菜；实际查看的编号才是去重依据。
    s.study = profile.studiedRecipes ? profile.studiedRecipes.length : 0;
    return s;
  }

  function ensureStats(profile) {
    if (!profile.stats || typeof profile.stats !== 'object') {
      profile.stats = createStats();
    }
    return profile.stats;
  }

  /**
   * 通用成就统计 API。
   * mode: 'add'（默认，累加）/ 'max'（取最大值，适合单局/最高分）/ 'set'（覆盖）。
   * 返回记录后的数值，键非法返回 null。
   */
  function recordStat(profile, key, amount, mode) {
    if (!profile || typeof key !== 'string') {
      return null;
    }
    if (!STAT_KEY_SET[key]) {
      return null;
    }
    const stats = ensureStats(profile);
    if (!Object.prototype.hasOwnProperty.call(stats, key)) {
      stats[key] = 0;
    }
    const n = Number(amount);
    if (!Number.isFinite(n)) {
      return null;
    }
    const value = Math.max(0, Math.floor(n));
    if (mode === 'max') {
      stats[key] = Math.max(Number(stats[key]) || 0, value);
    } else if (mode === 'set') {
      stats[key] = value;
    } else {
      stats[key] = (Number(stats[key]) || 0) + value;
    }
    return stats[key];
  }

  function recordMaxStat(profile, key, value) {
    return recordStat(profile, key, value, 'max');
  }

  function recordExactFair(profile, { served0, served1, served2 }) {
    if (served0 >= 30 && served0 === served1 && served0 === served2) {
      recordMaxStat(profile, 'exactFair', 1);
    }
  }

  function validRecipeId(id) {
    return Number.isInteger(id) && id >= 0 && id < 16;
  }

  function recordStats(profile, deltas) {
    const out = {};
    if (deltas && typeof deltas === 'object') {
      Object.keys(deltas).forEach((key) => {
        out[key] = recordStat(profile, key, deltas[key], 'add');
      });
    }
    return out;
  }

  /**
   * 常见事件到统计键的便捷映射；调用方只需传真实事件载荷。
   * 说明：merges/served 由逐步记账或 finishLevel 统计，replays 由 finishLevel 统计。
   */
  function recordEvent(profile, event, payload) {
    const p = payload && typeof payload === 'object' ? payload : {};
    if (event === 'study') {
      if (!validRecipeId(p.dishId)) return { ok: false, event };
      const seen = profile.studiedRecipes || (profile.studiedRecipes = []);
      if (!seen.includes(p.dishId)) seen.push(p.dishId);
      return { ok: true, event };
    }
    if (event === 'stat') {
      return { ok: true, event, value: recordStat(profile, p.key, p.amount == null ? 1 : p.amount, p.mode) };
    }
    if (event === 'level-win') {
      const settled = pendingWins.get(profile);
      pendingWins.delete(profile);
      recordStat(profile, 'wins', 1);
      if (Number.isFinite(p.streak)) recordMaxStat(profile, 'streak', p.streak);
      if (settled?.fixedOrders !== false && p.fixedOrders !== false) {
        if (p.firstClear && Number.isInteger(p.firstGuest) && p.firstGuest >= 0 && p.firstGuest <= 2) {
          recordStat(profile, 'first' + p.firstGuest, 1);
        }
        // 兼容只发事件的旧入口；已结算的字段以引擎状态为准。
        if (!settled) {
          if (p.fast) recordStat(profile, 'fast', 1);
          if (p.guard) recordStat(profile, 'guard', 1);
          if (Number.isFinite(p.orders)) recordMaxStat(profile, 'orders', p.orders);
        }
        if (settled?.airCount == null) {
          if (Number.isFinite(p.airCount)) recordMaxStat(profile, 'airCount', p.airCount);
          if (p.airOnly) recordStat(profile, 'air', 1);
        }
      }
      if (Number.isFinite(p.threw)) recordStat(profile, 'throws', p.threw);
      if (p.extra && typeof p.extra === 'object') recordStats(profile, p.extra);
      return { ok: true, event };
    }
    if (event === 'serve') {
      const count = Number.isFinite(Number(p.count)) && Number(p.count) > 0 ? Math.floor(Number(p.count)) : 1;
      if (Number.isInteger(p.guest) && p.guest >= 0 && p.guest <= 2) {
        recordStat(profile, 'served' + p.guest, count);
        recordExactFair(profile, profile.stats);
      }
      if (typeof p.kind === 'string') recordStat(profile, p.kind, count);
      if (Array.isArray(p.kinds)) {
        p.kinds.forEach((kind) => {
          if (typeof kind === 'string') recordStat(profile, kind, count);
        });
      }
      if (p.top) recordStat(profile, 'topDish', count);
      if (Number.isInteger(p.dish)) recordStat(profile, 'dish' + p.dish, count);
      if (p.extra && typeof p.extra === 'object') recordStats(profile, p.extra);
      return { ok: true, event };
    }
    if (p.extra && typeof p.extra === 'object') {
      recordStats(profile, p.extra);
    }
    if (typeof p.key === 'string') {
      recordStat(profile, p.key, p.amount == null ? 1 : p.amount, p.mode);
    }
    return { ok: true, event };
  }

  /**
   * 动作级成就统计：主界面每次真实动作后调用，只消费引擎实际返回的字段。
   * 喷嚏通关、oops 与 buffet 等需要通关结果的项目在 finishLevel 里结算。
   */
  function recordAction(profile, result) {
    if (!profile || !result || typeof result !== 'object') {
      return { ok: false };
    }
    if (result.kind === 'bite') {
      recordStat(profile, 'fed', 1);
      const food = Number(result.foodId);
      const validFood = Number.isInteger(food) && food >= 0 && food < 16;
      if (validFood) {
        if (result.afterGift === true) recordMaxStat(profile, 'lastGhost', 1);
        if (food % 4 === 3) {
          recordMaxStat(profile, 'premium', 1);
        }
        const families = Array.isArray(result.fedKinds) ? result.fedKinds.filter(Number.isInteger) : [Math.floor(food / 4)];
        const kinds = new Set(families);
        if (kinds.size) {
          recordMaxStat(profile, 'feedKinds', kinds.size);
        }
        const rich = Number(result.rich);
        if (Number.isFinite(rich) && rich > 0) {
          recordMaxStat(profile, 'richFeed', Math.floor(rich));
        }
      }
      if (Number(result.bites) >= 3) {
        recordMaxStat(profile, 'full', 1);
      }
      return { ok: true, event: 'bite' };
    }
    if (result.kind === 'merge' && result.prank === 'judge') {
      recordMaxStat(profile, 'judge', 1);
      return { ok: true, event: 'judge' };
    }
    if (result.kind === 'stocked' && result.fromRecipe === true && result.count > 0) {
      recordMaxStat(profile, 'supplied', 1);
    }
    return { ok: true, event: result.kind || '' };
  }

  function medalProgress(profile, medal, stats = computedStats(profile)) {
    if (medal && Object.prototype.hasOwnProperty.call(stats, medal.key)) {
      return Math.max(0, stats[medal.key] || 0);
    }
    return 0;
  }

  function claimMedal(profile, id) {
    const medal = medalById(id);
    if (!medal) {
      return { ok: false, error: 'not-found' };
    }
    if (profile.medalsClaimed[id]) {
      return { ok: false, error: 'claimed' };
    }
    const progress = medalProgress(profile, medal);
    if (progress < medal.goal) {
      return { ok: false, error: 'locked', progress, goal: medal.goal };
    }
    profile.medalsClaimed[id] = true;
    profile.coins += medal.prize;
    return { ok: true, prize: medal.prize, medal };
  }

  function pinMedal(profile, id) {
    const medal = medalById(id);
    if (!medal || !profile.medalsClaimed[medal.id]) {
      return false;
    }
    // 51.0 pinMedal(): clicking the same badge again takes it off.
    profile.pinMedal = profile.pinMedal === medal.id ? 0 : medal.id;
    return true;
  }

  function medalSummary(profile, stats = computedStats(profile)) {
    let claimed = 0;
    let claimable = 0;
    MEDALS.forEach((medal) => {
      if (profile.medalsClaimed[medal.id]) {
        claimed += 1;
      } else if (medalProgress(profile, medal, stats) >= medal.goal) {
        claimable += 1;
      }
    });
    return { claimed, claimable, total: MEDALS.length };
  }

  // Three repeatable interactions per house; each discovery only counts once.
  function discoverHome(profile, home, action, itemId) {
    if (!Number.isInteger(home) || !profile.home.lots[home]) return false;
    const bit = action === 'play' ? 1 : action === 'mail' ? 2 : action === 'item' ? 4 : 0;
    if (!bit || (bit === 4 && (!profile.home.layouts[home].includes(itemId) ||
        CATALOG_BY_ID[itemId]?.type !== [2, 1, 0, 3][home]))) return false;
    const masks = profile.home.discoveries ||= [0, 0, 0, 0];
    if (masks[home] & bit) return false;
    masks[home] |= bit;
    const count = mask => masks.filter(value => (value & mask) === mask).length;
    recordMaxStat(profile, 'nestEgg', count(1) + count(2) + count(4));
    recordMaxStat(profile, 'nestMail', count(2));
    recordMaxStat(profile, 'nestFav', count(4));
    recordMaxStat(profile, 'nestFull', count(7));
    return true;
  }

  function settleHomes(profile, now) {
    const done = [];
    for (let i = 0; i < 4; i += 1) {
      if (profile.home.ends[i] > 0 && profile.home.ends[i] <= now) {
        profile.home.lots[i] = Math.min(5, profile.home.lots[i] + 1);
        profile.home.ends[i] = 0;
        done.push(i);
      }
    }
    return done;
  }

  function startBuild(profile, index, now) {
    if (!Number.isInteger(index) || index < 0 || index > 3) {
      return { ok: false, error: 'index' };
    }
    if (profile.home.ends[index] > 0) {
      return { ok: false, error: 'building' };
    }
    const level = profile.home.lots[index];
    if (level >= 5) {
      return { ok: false, error: 'max' };
    }
    const cost = BUILD_COSTS[level];
    if (profile.diamonds < cost) {
      return { ok: false, error: 'diamonds', cost, diamonds: profile.diamonds };
    }
    profile.diamonds -= cost;
    if (level === 0) {
      profile.home.lots[index] = 1;
    } else {
      profile.home.ends[index] = now + BUILD_MINUTES[level] * 60000;
    }
    return { ok: true, cost, level: profile.home.lots[index], ends: profile.home.ends[index] };
  }

  function furnitureCount(profile) {
    return Object.keys(profile.furnitureCounts).filter((key) => profile.furnitureCounts[key] > 0).length;
  }

  // Saved room snapshots are evidence, not extra furniture.  Reconcile them
  // against the shared inventory so old/buggy snapshots cannot count one
  // physical piece in several rooms at once.  Keep the original saved slot so
  // a caller that also owns savedDecorData can still resolve its transform.
  function savedHomeInventory(profile) {
    const raw = profile && profile.home && Array.isArray(profile.home.savedLayouts)
      ? profile.home.savedLayouts : [[], [], [], []];
    const remaining = Object.assign({}, profile && profile.furnitureCounts || {});
    return Array.from({ length: 4 }, (_, home) => {
      const layout = Array.isArray(raw[home]) ? raw[home] : [];
      const items = [];
      for (let slot = 0; slot < layout.length && items.length < 16; slot += 1) {
        const id = Number(layout[slot]);
        if (!CATALOG_BY_ID[id] || (remaining[id] || 0) <= 0) continue;
        remaining[id] -= 1;
        items.push({ id, slot });
      }
      return items;
    });
  }

  function savedHomeLayouts(profile) {
    return savedHomeInventory(profile).map((room) => room.map((item) => item.id));
  }

  function homeLayoutStats(profile) {
    const layouts = savedHomeLayouts(profile);
    const nestPlaced = layouts.reduce((sum, layout) => sum + layout.length, 0);
    const nestFurnished = layouts.filter((layout) => layout.length > 0).length;
    const nestKinds = Math.max(0, ...layouts.map((layout) => new Set(
      layout.map((id) => CATALOG_BY_ID[id].type)
    ).size));
    const nestSame = Math.max(0, ...CATALOG.map((item) => layouts.filter(
      (layout) => layout.includes(item.id)
    ).length));
    return { nestPlaced, nestFurnished, nestKinds, nestSame };
  }

  function placeFurniture(profile, homeIndex, furnitureId) {
    if (!Number.isInteger(homeIndex) || homeIndex < 0 || homeIndex > 3) {
      return { ok: false, error: 'index' };
    }
    if (!profile.home.lots[homeIndex]) {
      return { ok: false, error: 'no-home' };
    }
    if (!CATALOG_BY_ID[furnitureId]) {
      return { ok: false, error: 'item' };
    }
    const layout = profile.home.layouts[homeIndex];
    if (layout.length >= 16) {
      return { ok: false, error: 'full' };
    }
    const used = profile.home.layouts.reduce((sum, current) => sum
      + current.filter((id) => id === furnitureId).length, 0);
    if ((profile.furnitureCounts[furnitureId] || 0) <= used) {
      return { ok: false, error: 'not-enough' };
    }
    layout.push(furnitureId);
    return { ok: true };
  }

  function removeFurniture(profile, homeIndex, layoutIndex) {
    if (!Number.isInteger(homeIndex) || homeIndex < 0 || homeIndex > 3) {
      return { ok: false, error: 'index' };
    }
    const layout = profile.home.layouts[homeIndex];
    if (!Array.isArray(layout) || layoutIndex < 0 || layoutIndex >= layout.length) {
      return { ok: false, error: 'layout' };
    }
    layout.splice(layoutIndex, 1);
    return { ok: true };
  }

  function saveFurnitureLayout(profile, homeIndex) {
    if (!Number.isInteger(homeIndex) || homeIndex < 0 || homeIndex > 3) {
      return { ok: false, error: 'index' };
    }
    if (!profile.home || !profile.home.lots[homeIndex]) {
      return { ok: false, error: 'no-home' };
    }
    if (!profile.home || !Array.isArray(profile.home.layouts[homeIndex])) {
      return { ok: false, error: 'layout' };
    }
    const candidate = profile.home.layouts[homeIndex].slice(0, 16);
    const used = {};
    for (let n = 0; n < 4; n += 1) {
      const layout = n === homeIndex
        ? candidate
        : (Array.isArray(profile.home.savedLayouts && profile.home.savedLayouts[n])
          ? profile.home.savedLayouts[n] : []);
      for (const raw of layout) {
        const id = Number(raw);
        if (!CATALOG_BY_ID[id]) continue;
        used[id] = (used[id] || 0) + 1;
        if (used[id] > (profile.furnitureCounts[id] || 0)) {
          return { ok: false, error: 'inventory-conflict' };
        }
      }
    }
    if (!Array.isArray(profile.home.savedLayouts)) {
      profile.home.savedLayouts = [[], [], [], []];
    }
    profile.home.savedLayouts[homeIndex] = candidate;
    const stats = homeLayoutStats(profile);
    recordMaxStat(profile, 'nestPlaced', stats.nestPlaced);
    recordMaxStat(profile, 'nestFurnished', stats.nestFurnished);
    recordMaxStat(profile, 'nestKinds', stats.nestKinds);
    recordMaxStat(profile, 'nestSame', stats.nestSame);
    return { ok: true, layout: profile.home.savedLayouts[homeIndex].slice() };
  }

  function reorderFurniture(profile, homeIndex, layoutIndex, delta) {
    const layout = profile.home.layouts[homeIndex];
    if (!Array.isArray(layout)) {
      return false;
    }
    const to = layoutIndex + delta;
    if (layoutIndex < 0 || layoutIndex >= layout.length || to < 0 || to >= layout.length) {
      return false;
    }
    const tmp = layout[layoutIndex];
    layout[layoutIndex] = layout[to];
    layout[to] = tmp;
    return true;
  }

  // ---------------------------- 离线礼盒 / 喜报 / 动态邮箱 ----------------------------

  function giftBoxState(profile) {
    return GIFT_BOXES.map((box) => Object.assign({}, box, {
      claimed: !!(profile.giftClaimed && profile.giftClaimed[box.id]),
    }));
  }

  function claimGiftBox(profile, boxId) {
    const box = GIFT_BOX_BY_ID[boxId];
    if (!box) {
      return { ok: false, error: 'not-found' };
    }
    if (!profile.giftClaimed) {
      profile.giftClaimed = {};
    }
    if (profile.giftClaimed[boxId]) {
      return { ok: false, error: 'claimed', box };
    }
    profile.giftClaimed[boxId] = true;
    if (!profile.owned.includes(box.lookId)) {
      profile.owned.push(box.lookId);
    }
    profile.pieces[box.lookId] = (profile.pieces[box.lookId] || 0) + 1;
    createMedalRules(profile, null)?.outfit46();
    return { ok: true, box, outfit: outfitView(box.lookId) };
  }

  function claimAllGiftBoxes(profile) {
    const results = GIFT_BOXES.map((box) => claimGiftBox(profile, box.id));
    return { ok: true, claimed: results.filter((r) => r.ok).length, results };
  }

  /** 生成本地匿名喜报（不联网、不存昵称）。kind = 'outfit' | 'furniture'。 */
  function makeBroadcast(kind, itemId, now) {
    const isOutfit = kind === 'outfit' || kind === 'clothes';
    const isFurniture = kind === 'furniture';
    if (!isOutfit && !isFurniture) {
      return null;
    }
    const item = isOutfit ? OUTFIT_BY_ID[itemId] : CATALOG_BY_ID[itemId];
    if (!item) {
      return null;
    }
    const secret = isOutfit ? item.rarity >= 4 : item.t >= 4;
    const day = dayKey(now == null ? Date.now() : now);
    const source = isOutfit ? '云朵衣橱' : '家具抽卡';
    return {
      id: 'fk-news-' + day + '-' + (isOutfit ? 'outfit' : 'furniture') + '-' + itemId,
      day,
      kind: isOutfit ? 'outfit' : 'furniture',
      itemId: item.id,
      itemName: item.name,
      secret,
      anonymous: true,
      text: '本机喜报 · 有位匿名小厨在「' + source + '」抽中了' + (secret ? '超级隐藏款' : '好物') + '「' + item.name + '」，一起来沾沾喜气！',
    };
  }

  function pushBroadcast(profile, kind, itemId, now) {
    const message = makeBroadcast(kind, itemId, now);
    if (!message || !message.secret) {
      return null;
    }
    if (!Array.isArray(profile.news)) {
      profile.news = [];
    }
    profile.news.unshift(message);
    profile.news = profile.news.slice(0, 20);
    return message;
  }

  function collectMails(profile, now) {
    const day = dayKey(now == null ? Date.now() : now);
    const mails = LEGACY_MAILS.map((mail) => Object.assign({}, mail, {
      reward: Object.assign({}, mail.reward),
    }));
    PROGRESS_MAILS.concat([finalProgressMail()]).forEach((mail) => {
      if (!(profile.unlocked >= mail.minUnlocked)) return;
      if (mail.requiresClear && !(profile.best && profile.best[mail.minUnlocked - 1] > 0)) return;
      mails.push(Object.assign({}, mail, { reward: Object.assign({}, mail.reward) }));
    });
    mails.push({
      id: 'fk-mail-daily-' + day,
      from: '云朵邮差',
      icon: '☁️',
      title: '今日的小纸条',
      body: '今天的云朵邮差带来一张小纸条：记得按时吃饭，也要记得开灶呀。',
      reward: { coins: 60 },
      daily: true,
    });
    const claimed = Array.isArray(profile.mailClaimed) ? profile.mailClaimed : [];
    const read = Array.isArray(profile.mailRead) ? profile.mailRead : [];
    return mails.map((mail) => Object.assign({}, mail, {
      claimed: claimed.includes(mail.id),
      read: read.includes(mail.id),
    }));
  }

  function markMailRead(profile, id) {
    if (!Array.isArray(profile.mailRead)) {
      profile.mailRead = [];
    }
    if (!profile.mailRead.includes(id)) {
      profile.mailRead.unshift(id);
      profile.mailRead = profile.mailRead.slice(0, 1000);
    }
    return true;
  }

  function claimMail(profile, id, now) {
    const mail = collectMails(profile, now).find((item) => item.id === id);
    if (!mail) {
      return { ok: false, error: 'not-found' };
    }
    if (mail.claimed) {
      return { ok: false, error: 'claimed', mail };
    }
    if (!Array.isArray(profile.mailClaimed)) {
      profile.mailClaimed = [];
    }
    if (!Array.isArray(profile.mailRead)) {
      profile.mailRead = [];
    }
    profile.mailClaimed.push(id);
    if (!profile.mailRead.includes(id)) {
      profile.mailRead.push(id);
    }
    const reward = mail.reward || {};
    const parts = [];
    if (reward.coins) {
      profile.coins += reward.coins;
      parts.push('🪙 ' + reward.coins + ' 金币');
    }
    if (reward.diamonds) {
      profile.diamonds += reward.diamonds;
      parts.push('💎 ' + reward.diamonds + ' 钻石');
    }
    if (reward.outfit) {
      const pool = OUTFIT_POOLS[0] || [];
      let oid = pool.find((candidate) => !profile.owned.includes(candidate));
      if (oid == null) oid = pool[0];
      if (oid != null) {
        if (!profile.owned.includes(oid)) profile.owned.push(oid);
        profile.pieces[oid] = (profile.pieces[oid] || 0) + 1;
        createMedalRules(profile, null)?.outfit46();
        const look = OUTFIT_BY_ID[oid];
        parts.push('👗 ' + (look ? look.name : '新造型'));
      }
    }
    if (reward.furniture) {
      let item = CATALOG.find((candidate) => !profile.furnitureCounts[candidate.id]);
      if (!item) item = CATALOG[0];
      if (item) {
        profile.furnitureCounts[item.id] = (profile.furnitureCounts[item.id] || 0) + 1;
        parts.push('🪑 ' + item.name);
      }
    }
    return { ok: true, mail, reward, parts, coins: profile.coins, diamonds: profile.diamonds };
  }

  function claimAllMails(profile, now) {
    const results = collectMails(profile, now)
      .filter((mail) => !mail.claimed)
      .map((mail) => claimMail(profile, mail.id, now));
    return { ok: true, count: results.filter((r) => r.ok).length, results };
  }

  function mailSummary(profile, now) {
    const mails = collectMails(profile, now);
    return {
      total: mails.length,
      unclaimed: mails.filter((mail) => !mail.claimed).length,
      unread: mails.filter((mail) => !mail.read).length,
    };
  }

  const debug = {
    WEIGHTS,
    RANKS,
    FRAMES,
    MARKS,
    THEMES,
    LOOKS,
    CATALOG,
    MEDALS,
    MEDAL_TIERS,
    MEDAL_PRIZES,
    BANQUETS,
    JUDGES,
    BGM,
    CHARACTER_NAMES,
    STAT_KEYS,
    GIFT_BOXES,
    LEGACY_MAILS,
    PROGRESS_MAILS,
    OUTFIT_BY_ID,
    OUTFIT_POOLS,
    FURNITURE_POOLS,
    MEDAL_BY_ID,
    TOP_STYLE,
    OUTFIT_POINTS,
    BUILD_COSTS,
    BUILD_MINUTES,
    dayKey,
    gradeFor,
    frameName,
    rarityName,
    createMedalRules,
    abandonRound,
    pickTier,
    outfitView,
    furnitureView,
    computedStats,
    recordStat,
    recordMaxStat,
    recordStats,
    recordEvent,
    recordAction,
    loginGiftAvailable,
    claimLoginGift,
    makeBroadcast,
    pushBroadcast,
    giftBoxState,
    claimGiftBox,
    claimAllGiftBoxes,
    collectMails,
    markMailRead,
    claimMail,
    claimAllMails,
    mailSummary,
  };

  const api = {
    get LEVEL_COUNT() { return currentLevelCount(); },
    SEGMENT_SIZE,
    get SEGMENT_COUNT() { return currentSegmentCount(); },
    WEIGHTS,
    PITY_RULES,
    RANKS,
    FRAMES,
    MARKS,
    THEMES,
    LOOKS,
    CATALOG,
    MEDALS,
    MEDAL_TIERS,
    MEDAL_PRIZES,
    BANQUETS,
    JUDGES,
    BGM,
    CHARACTER_NAMES,
    STAT_KEYS,
    GIFT_BOXES,
    LEGACY_MAILS,
    PROGRESS_MAILS,
    BUILD_COSTS,
    BUILD_MINUTES,
    OUTFIT_BY_ID,
    OUTFIT_POOLS,
    FURNITURE_POOLS,
    createProfile,
    normalizeProfile,
    dayKey,
    applyDaily,
    addPlayTime,
    finishLevel,
    finishLoss,
    abandonRound,
    createMedalRules,
    rollOutfits,
    rollFurniture,
    ownsOutfit,
    equipOutfit,
    equipSelection,
    outfitView,
    furnitureView,
    gradeFor,
    frameName,
    rarityName,
    banquetResult,
    autoBanquetPlan,
    applyBanquet,
    banquetUnlocked,
    medalById,
    medalProgress,
    claimMedal,
    pinMedal,
    medalSummary,
    computedStats,
    recordStat,
    recordMaxStat,
    recordStats,
    recordEvent,
    recordAction,
    loginGiftAvailable,
    claimLoginGift,
    makeBroadcast,
    pushBroadcast,
    giftBoxState,
    claimGiftBox,
    claimAllGiftBoxes,
    collectMails,
    markMailRead,
    claimMail,
    claimAllMails,
    mailSummary,
    discoverHome,
    settleHomes,
    startBuild,
    furnitureCount,
    savedHomeInventory,
    savedHomeLayouts,
    placeFurniture,
    removeFurniture,
    saveFurnitureLayout,
    reorderFurniture,
    debug,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.KitchenMeta = api;
})(typeof window !== 'undefined' ? window : globalThis);
