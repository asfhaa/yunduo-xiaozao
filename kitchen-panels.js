/**
 * 云朵小灶 · 外围面板 UI（纯离线，无网络请求、无排行榜、无外部素材）
 *
 * 依赖顺序：关卡数据 / 核心 → 元数据 / 元系统 → 特殊排班 → 面板
 * 接入方式：
 *   window.KitchenPanels.mount({
 *     meta, getProfile, save, openDialog, closeDialog, toast,
 *     startLevel, getLevelIndex, refresh, snapshot
 *   });
 *   window.KitchenPanels.open('map');
 *
 * 所有交互通过 #sheet 内单一事件委托绑定 data-act；回调内重取 ctx.getProfile()。
 */
(function (root) {
  'use strict';

  const META = (typeof window !== 'undefined' && window.KitchenMeta)
    || (typeof globalThis !== 'undefined' && globalThis.KitchenMeta)
    || (typeof module !== 'undefined' && module.exports ? require('./kitchen-meta.js') : null);
  function optionalModule(globalName, fileName) {
    try {
      if (root[globalName]) return root[globalName];
      if (typeof require === 'function') return require(fileName);
    } catch (err) { /* 模块未加载时由调用点降级 */ }
    return null;
  }
  const CORE = optionalModule('KitchenCore', './kitchen-core.js');
  const SPECIAL = optionalModule('KitchenSpecial', './kitchen-special.js');
  const KSAVE = optionalModule('KitchenSave', './kitchen-save.js');
  const KGACHA = optionalModule('KitchenGachaState', './kitchen-gacha-state.js');
  const KNEWS = optionalModule('KitchenNews', './kitchen-news.js');
  const KEXTRAS = optionalModule('KitchenExtrasUI', './kitchen-extras-ui.js');
  const KSPIRIT = optionalModule('KitchenSpirit', './kitchen-spirit.js');
  const KSPIRITUI = optionalModule('KitchenSpiritUI', './kitchen-spirit-ui.js');
  // 51.0 成就判定只接入本地纯逻辑；不引入原站画面、资源或联网代码。
  const MEDAL_DATA = optionalModule('KitchenMetaData', './kitchen-meta-data.js');

  const CHAR_NAMES = META ? META.CHARACTER_NAMES : ['绒绒', '糯糯', '啾啾', '嘟嘟'];
  const CHAR_EMOJI = ['🐱', '🐰', '🐻', '🐾'];
  const CHAR_COLOR = ['#ccece0', '#ffd7c8', '#ffe6aa', '#dcdcf3'];
  const HOME_NAMES = ['橡果小屋', '莓果小屋', '贝壳小屋', '星夜小屋'];
  const FURN_EMOJI = ['🪑', '🛋️', '🛏️', '🪴', '🧶'];
  const RULES = MEDAL_DATA.rules51;
  function specialLabel(index, profile) {
    if (!SPECIAL || typeof SPECIAL.shiftAt !== 'function') return '';
    if (!SPECIAL.isSpecialLevel(index) || SPECIAL.isReplay(profile, index)) return '';
    const kind = SPECIAL.shiftAt(index, profile);
    if (!kind) return '特殊营业';
    const shift = (SPECIAL.SPECIAL_BY_KIND && SPECIAL.SPECIAL_BY_KIND[kind])
      || (SPECIAL.SPECIAL_KINDS || []).find((entry) => entry.kind === kind);
    return shift ? shift.name : '';
  }
  const DECOR_KEY = 'fk_panel_decor_v1';
  const SAVED_DECOR_KEY = 'fk_panel_saved_decor_v1';
  const NEWS_KEY = 'fk_panel_news_v1';
  const BACKUP_KEY = 'fk_panel_backup_v1';

  const MAIL = [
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

  const CODES = {
    WELCOME: { label: '开张见面礼', reward: { coins: 200, diamonds: 5 } },
    FOREST: { label: '云朵新衣礼', reward: { coins: 100, outfit: true } },
    KITCHEN: { label: '厨房家具礼', reward: { coins: 100, furniture: true } },
    ACORN: { label: '橡果心意', reward: { diamonds: 10 } },
    BANQUET: { label: '宴会准备金', reward: { coins: 300 } },
  };

  const TALK = {
    window: [
      '窗外的松鼠踮着脚数你摆了几件家具，数到一半又从头数起。',
      '窗外的风掀起窗帘，带来一点烤面包和松针的香味。',
      '月光贴在玻璃上，远处传来啾啾练歌跑调的声音。',
      '下雨了，雨点敲着窗沿，像有人轻轻在打拍子。',
    ],
    owner: [
      '「把桌子挪到窗边吧，吃饭的时候能看见整片林子。」',
      '「今天也谢谢你把食堂打理得这么暖和。」',
      '「嘟嘟又偷偷多放了一个靠枕……算了，挺舒服的。」',
      '「等宴会那天，我要请三位评委都坐这里喝茶。」',
    ],
    baby: [
      '嘟嘟把靠枕堆成小山，一头扎进去，只露出两只耳朵。',
      '宝贝抱着小木凳转了一圈，认真宣布：「这是宝座！」',
      '它趴在地毯上画了四个歪歪扭扭的小人，说这就是大家。',
      '嘟嘟把一块饼干塞进抽屉，回头装作什么都没发生。',
    ],
  };

  let ctx = null;
  let boundSheet = null;
  let dragCleanup = null;
  let activeTx = null;
  let suspended = false;
  let viewportW = 0, viewportH = 0, viewportBound = false;

  function onViewportResize() {
    const w = window.innerWidth || 0, h = window.innerHeight || 0;
    // Ignore small visual-viewport jitter (address bar); cancel stale drags on rotation/resize.
    if (viewportW && Math.abs(w - viewportW) < 60 && Math.abs(h - viewportH) < 160) return;
    viewportW = w;
    viewportH = h;
    if (dragCleanup) dragCleanup();
  }

  const ui = {
    name: '',
    arg: null,
    rulesTab: 'core',
    mapSeg: 0,
    gachaResult: null,
    furnResult: null,
    gachaRevealed: [],
    revealLog: null,
    flipTimer: null,
    furnRevealed: [],
    furnFilter: 'all',
    closetChar: -1,
    closetTheme: -1,
    closetOwn: 'all',
    tried46: [],
    portrait46: null,
    viewingArt: false,
    albumVotes: -1,
    banquetIndex: 0,
    banquetResult: null,
    villageHome: -1,
    villageDecor: false,
    villageSelected: -1,
    villageGathered: false,
    villageDark: {},
    villageDived: false,
    villageUndoStack: [],
    villageUndo: false,
    villageReplyTurn: {},
    furnDetail: -1,
    medalRules: null,
    medalProfile: null,
    talk: null,
    talkCount: 0,
    medalsTier: -1,
    medalsState: 'all',
    settingsConfirm: false,
    fields: { pass: '', importText: '', gift: '' },
    suppressClick: false,
  };

  // ---------------------------- basic helpers ----------------------------

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function btn(act, label, opts) {
    opts = opts || {};
    const attrs = [
      'type="button"',
      'class="fk-btn ' + (opts.cls || '') + '"',
      'data-act="' + esc(act) + '"',
    ];
    if (opts.data) {
      Object.keys(opts.data).forEach((key) => {
        attrs.push('data-' + key + '="' + esc(opts.data[key]) + '"');
      });
    }
    if (opts.disabled) attrs.push('disabled');
    if (opts.style) attrs.push('style="' + esc(opts.style) + '"');
    const classes = (opts.cls || '').split(' ');
    if (classes.includes('fk-tab')) attrs.push('aria-pressed="' + classes.includes('on') + '"');
    attrs.push('aria-label="' + esc(opts.label || label.replace(/<[^>]*>/g, '')) + '"');
    return '<button ' + attrs.join(' ') + '>' + label + '</button>';
  }

  function pct(weight) {
    return String(weight / 100).replace(/0+$/, '').replace(/\.$/, '') + '%';
  }

  function fmtClock(ms) {
    const total = Math.max(0, Math.ceil((ms || 0) / 1000));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return m + ' 分 ' + (s < 10 ? '0' : '') + s + ' 秒';
  }

  function readStore(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (err) {
      return fallback;
    }
  }

  function writeStore(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      return false;
    }
  }

  // Panel actions mutate profile/decor/aux storage before saving. On a failed
  // save these snapshots let the action disappear as one unit, so a later
  // unrelated save cannot silently commit a transaction the user was told failed.
  const TX_UI_KEYS = [
    'gachaResult', 'furnResult', 'gachaRevealed', 'revealLog', 'furnRevealed',
    'banquetResult', 'villageHome', 'villageDecor', 'villageSelected', 'villageGathered',
    'villageDark', 'villageDived', 'villageUndoStack', 'villageUndo', 'villageReplyTurn',
    'talk', 'talkCount', 'settingsConfirm', 'fields',
  ];
  function cloneJson(value) {
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  }
  function rawStoreGet(key) {
    try { return localStorage.getItem(key); } catch (err) { return undefined; }
  }
  function rawStoreRestore(key, value) {
    try {
      if (value === undefined) return;
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch (err) { /* the original write may have been blocked by quota */ }
  }
  function storageSnapshot() {
    const keys = [DECOR_KEY, SAVED_DECOR_KEY, NEWS_KEY, BACKUP_KEY];
    if (KGACHA && KGACHA.KEY) keys.push(KGACHA.KEY);
    if (KNEWS) {
      if (KNEWS.HISTORY_KEY) keys.push(KNEWS.HISTORY_KEY);
      if (KNEWS.SWITCH_KEY) keys.push(KNEWS.SWITCH_KEY);
    }
    const snap = {};
    keys.forEach((key) => { snap[key] = rawStoreGet(key); });
    return snap;
  }
  function beginTx(profile) {
    const uiSnap = {};
    TX_UI_KEYS.forEach((key) => { if (key in ui) uiSnap[key] = cloneJson(ui[key]); });
    const tx = {
      profile: cloneJson(profile),
      decorData: cloneJson(decorData),
      savedDecorData: cloneJson(savedDecorData),
      storage: storageSnapshot(),
      ui: uiSnap,
      failed: false,
    };
    activeTx = tx;
    return tx;
  }
  function finishTx(tx, profile) {
    if (activeTx === tx) activeTx = null;
    if (!tx || !tx.failed) return false;
    Object.keys(profile).forEach((key) => { delete profile[key]; });
    Object.assign(profile, cloneJson(tx.profile));
    decorData = cloneJson(tx.decorData) || {};
    savedDecorData = cloneJson(tx.savedDecorData) || {};
    Object.keys(tx.storage).forEach((key) => { rawStoreRestore(key, tx.storage[key]); });
    Object.keys(tx.ui).forEach((key) => { ui[key] = cloneJson(tx.ui[key]); });
    if (ctx.refresh) ctx.refresh();
    render(true);
    ctx.toast('保存失败，请检查浏览器存储空间并先导出存档');
    return true;
  }

  let decorData = readStore(DECOR_KEY, {}) || {};
  let savedDecorData = readStore(SAVED_DECOR_KEY, {}) || {};
  function styleFor(home, index) {
    const saved = decorData[home] && decorData[home][index];
    if (saved && typeof saved === 'object') {
      return {
        x: Number.isFinite(saved.x) ? saved.x : 50,
        y: Number.isFinite(saved.y) ? saved.y : 50,
        s: Number.isFinite(saved.s) ? saved.s : 100,
        f: !!saved.f,
        l: Number.isInteger(saved.l) ? saved.l : null,
      };
    }
    return { x: 18 + (index % 4) * 21, y: 26 + Math.floor(index / 4) * 22, s: 100, f: false, l: null };
  }

  function setStyle(home, index, style) {
    if (!decorData[home]) decorData[home] = {};
    decorData[home][index] = style;
  }

  function saveDecor() {
    if (!writeStore(DECOR_KEY, decorData) && activeTx) activeTx.failed = true;
  }

  function decorBackup() {
    return { ...decorData, saved: savedDecorData };
  }

  function restoreDecor(decor) {
    decorData = decor || {};
    savedDecorData = decorData.saved || {};
    delete decorData.saved;
    saveDecor();
    if (!writeStore(SAVED_DECOR_KEY, savedDecorData) && activeTx) activeTx.failed = true;
    if (KGACHA) KGACHA.clearPending();
  }

  function decorTransform(st) {
    return 'translate(-50%,-50%) scale(' + (st.s / 100) + ')';
  }

  function saveDecorSnapshot(home, layout) {
    savedDecorData[home] = {};
    (layout || []).forEach((_, index) => {
      savedDecorData[home][index] = Object.assign({}, styleFor(home, index));
    });
    if (!writeStore(SAVED_DECOR_KEY, savedDecorData) && activeTx) activeTx.failed = true;
  }

  function homeOwnerType(home) {
    return [2, 1, 0, 3][home] == null ? -1 : [2, 1, 0, 3][home];
  }

  // The active draft must never supply missing evidence for a saved layout.
  function medalFurnitureObject(home, index, id) {
    const st = savedDecorData[home]?.[index] || { x: 50, y: 50, s: 100 };
    const item = { id: Number(id), x: st.x, y: st.y, scale: st.s, flip: !!st.f };
    if (Number.isInteger(st.l) && st.l !== 0) item.layer31 = st.l;
    return item;
  }

  // 本地画布以中心定位（translate -50%, -50%）。按家具尺寸排除挤在
  // 桌心或离桌太远的凳子，近似同向只算一把，不能全在桌子一侧。
  function seatsSurround(table, stools) {
    const directions = [];
    const width = RULES.furnitureSize(table).width;
    for (const stool of stools) {
      const dx = stool.x - table.x, dy = stool.y - table.y;
      const distance = Math.hypot(dx, dy);
      const reach = (width + RULES.furnitureSize(stool).width) / 2;
      if (!(distance >= Math.max(3, 0.26 * reach) && distance <= Math.max(24, 1.85 * reach))) continue;
      const angle = Math.atan2(dy, dx);
      if (directions.every(other => Math.cos(other - angle) <= 0.94)) directions.push(angle);
    }
    if (directions.length < 4) return false;
    directions.sort((a, b) => a - b);
    let previous = directions.at(-1) - 2 * Math.PI;
    for (const angle of directions) {
      if (angle - previous >= Math.PI + 0.01) return false;
      previous = angle;
    }
    return true;
  }

  function checkSavedDecor(profile, home) {
    const ids = profile.home.savedLayouts[home];
    if (home === 1) {
      const groups = new Map();
      for (const [i, id] of ids.entries()) {
        const scale = RULES.decorScale(medalFurnitureObject(home, i, id).scale);
        if (!groups.has(id)) groups.set(id, new Set());
        groups.get(id).add(Math.sign(scale - 100));
        if (groups.get(id).size === 3) return META.recordMaxStat(profile, 'nestSizes36', 1);
      }
    } else if (home === 2) {
      const lamps = new Set(ids.filter(id => META.CATALOG[id]?.name.endsWith('灯')));
      if (lamps.size >= 3 && ids.some(id => [4,12,18,20].includes(id))) META.recordMaxStat(profile, 'nestLight36', 1);
    } else if (home === 3) {
      const items = ids.map((id, i) => medalFurnitureObject(home, i, id));
      const stools = items.filter(item => item.id === 0);
      if (stools.length >= 4 && items.some(item => item.id === 6 && seatsSurround(item, stools))) {
        META.recordMaxStat(profile, 'nestSeat36', 1);
      }
    }
  }

  function medalAdapters() {
    return {
      forestSave: function (s) { return s.home; },
      furnishings: function (s) {
        const home = s.home || {};
        let layouts;
        if (Array.isArray(home.savedLayouts) && META.savedHomeInventory) {
          layouts = META.savedHomeInventory(s).map((room, n) =>
            room.map(({ id, slot }) => medalFurnitureObject(n, slot, id)));
        } else {
          const source = Array.isArray(home.savedLayouts) ? home.savedLayouts : home.layouts;
          layouts = (source || [[], [], [], []]).map((layout, n) =>
            (Array.isArray(layout) ? layout : []).map((id, i) => medalFurnitureObject(n, i, id)));
        }
        return { layouts, counts: s.furnitureCounts || {}, total: s.furnitureTotal || 0 };
      },
    };
  }

  function getMedalRules() {
    if (!MEDAL_DATA || typeof MEDAL_DATA.createMedalRules !== 'function' || !ctx) return null;
    const profile = ctx.getProfile();
    if (!ui.medalRules || ui.medalProfile !== profile) {
      ui.medalProfile = profile;
      ui.medalRules = MEDAL_DATA.createMedalRules(profile, medalAdapters());
    }
    return ui.medalRules;
  }

  function gardenAction(action) {
    if (action.op === 'enter') ui.villageDived = false;
    if (['play', 'mail', 'item', 'window'].includes(action.op)) {
      META.discoverHome(ctx.getProfile(), action.n, action.op === 'window' ? 'play' : action.op, action.id);
    }
    // 点窗只发现互动彩蛋。和糯糯玩仍计四屋串门，但不能代替本次进屋的潜水动作。
    const boxWithoutDive = action.op === 'item' && action.n === 1 && action.id === 37 && !ui.villageDived;
    if (action.op !== 'window' && !boxWithoutDive) getMedalRules()?.home46?.('garden46', action);
    if (action.op !== 'open' && action.op !== 'gather') ctx.save();
  }

  function homeAction(action) {
    const rules = getMedalRules();
    if (rules && typeof rules.home46 === 'function') {
      rules.home46('home', action || {});
    }
  }

  function getLevels() {
    return (CORE && CORE.LEVELS) || root.KitchenLevels || [];
  }

  function getFoods(levelIndex) {
    if (CORE && CORE.getFoodsForLevel) return CORE.getFoodsForLevel(levelIndex);
    return (CORE && CORE.FOODS) || [];
  }

  function icon(key, fallback) {
    return root.CloudArt && root.CloudArt.icon ? root.CloudArt.icon(key) : fallback;
  }

  function portrait(n) {
    if (n === 3) return icon('prank', CHAR_EMOJI[n]);
    return root.CloudArt && root.CloudArt.guest ? root.CloudArt.guest(n) : CHAR_EMOJI[n];
  }

  function foodIcon(menuIndex, food) {
    return root.CloudFood && root.CloudFood.icon ? root.CloudFood.icon(menuIndex, food.id) : food.emoji;
  }

  function tierBadge(rarity, text) {
    const label = text || (META.RANKS[rarity] || '初始');
    return '<span class="fk-badge fk-rarity-' + rarity + '">' + esc(label) + '</span>';
  }

  function pitySummary(p, pool) {
    return '<div class="fk-summary" aria-label="保底剩余抽数">' + META.PITY_RULES.map(rule => {
      const name = META.RANKS[rule.tier] + (rule.tier < 4 ? '+' : '');
      const left = rule.limit - (p[rule[pool]] || 0);
      return '<span>' + esc(name) + '<br><b>' + left + '</b> 抽内必出</span>';
    }).join('') + '</div>';
  }

  function probTable() {
    const limits = META.PITY_RULES.map(rule => rule.limit + ' 抽必出 ' + META.RANKS[rule.tier] + (rule.tier < 4 ? ' 或以上' : ''));
    const rules = '<p class="fk-p">' + limits.join('，') + '。单抽、十连一起累计，服装和家具分开算。抽到对应档或更高档，重置该档计数。</p>';
    return rules + '<div class="fk-table" role="table" aria-label="抽卡概率表">' +
      '<div class="fk-tr fk-th" role="row"><span role="columnheader">稀有度</span><span role="columnheader">基础概率</span><span role="columnheader">说明</span></div>' +
      META.RANKS.map((name, i) => (
        '<div class="fk-tr" role="row"><span>' + esc(name) + '</span><span>' + esc(pct(META.WEIGHTS[i])) +
        '</span><span>' + (i === 0 ? '常见' : i === 4 ? '超级隐藏款' : '稀有') + '</span></div>'
      )).join('') +
      '</div>';
  }

  function frame(title, subtitle, body, footer) {
    const p = ctx.getProfile();
    return '<div class="fk-panel">' +
      '<div class="fk-status">' +
        '<span class="fk-status-note fk-dialog-sub">' + esc(subtitle || '') + '</span>' +
        '<span class="fk-wallet">' +
          '<span class="fk-chip fk-chip-coin" aria-label="金币 ' + p.coins + '">' + icon('coin', '🪙') + ' <span data-fk-coins>' + p.coins + '</span></span>' +
          '<span class="fk-chip fk-chip-gem" aria-label="钻石 ' + p.diamonds + '">' + icon('gem', '💎') + ' ' + p.diamonds + '</span>' +
        '</span>' +
      '</div>' +
      '<div class="fk-scroll" tabindex="0" aria-label="' + esc(title) + '内容">' + body + '</div>' +
      (footer ? '<div class="fk-foot">' + footer + '</div>' : '') +
      '</div>';
  }

  function card(title, body, extra) {
    return '<section class="fk-card ' + (extra || '') + '">' +
      (title ? '<h3 class="fk-card-title">' + title + '</h3>' : '') + body + '</section>';
  }

  function saveGift() {
    if (ctx.save() !== false) return true;
    ctx.toast('保存失败，奖励未领取，请清理浏览器存储空间后重试');
    return false;
  }

  function commit(message, keepScroll, rollback) {
    const saved = ctx.save();
    if (saved === false) {
      if (rollback) rollback();
      // The surrounding click/input transaction restores profile, decor, aux
      // storage and UI, then repaints and shows the one failure notice.
      if (activeTx) return false;
      if (ctx.refresh) ctx.refresh();
      render(keepScroll !== false);
      ctx.toast('保存失败，请检查浏览器存储空间并先导出存档');
      return false;
    }
    if (ctx.refresh) ctx.refresh();
    if (message) ctx.toast(message);
    render(keepScroll !== false);
    return true;
  }

  function render(keepScroll) {
    if (!ctx || !ui.name || !BUILDERS[ui.name]) return null;
    if (dragCleanup) dragCleanup();
    const view = BUILDERS[ui.name](ui.arg);
    if (!view) return null;
    const sheet = document.getElementById('sheet');
    let existing = sheet && sheet.querySelector('.fk-panel .fk-panel');
    if (!existing && sheet) {
      const candidate = sheet.querySelector('.fk-panel');
      if (candidate && candidate.querySelector('.fk-scroll')) existing = candidate;
    }
    if (existing && keepScroll !== false) {
      const scroller = existing.querySelector('.fk-scroll');
      const top = scroller ? scroller.scrollTop : 0;
      const holder = document.createElement('div');
      holder.innerHTML = view.html;
      const next = holder.firstElementChild;
      if (next) {
        const title = sheet.querySelector('.fk-dialog-head .fk-title');
        if (title) title.textContent = view.title;
        existing.replaceWith(next);
        const nextScroller = next.querySelector('.fk-scroll');
        if (nextScroller) nextScroller.scrollTop = top;
        bindSheet(sheet);
        return sheet;
      }
    }
    const opened = ctx.openDialog(view.title, view.html, view.footer || '');
    bindSheet(opened);
    return opened;
  }

  function resetState() {
    stopSlowFlip();
    ui.revealLog = null;
    ui.tried46 = [];
    ui.portrait46 = null;
    ui.viewingArt = false;
    ui.albumVotes = -1;
    ui.rulesTab = 'core';
    ui.banquetOpen = false;
    ui.gachaResult = null;
    ui.furnResult = null;
    ui.gachaRevealed = [];
    ui.furnRevealed = [];
    ui.furnFilter = 'all';
    ui.closetChar = -1;
    ui.closetTheme = -1;
    ui.closetOwn = 'all';
    ui.banquetResult = null;
    ui.villageHome = -1;
    ui.villageDecor = false;
    ui.villageSelected = -1;
    ui.villageGathered = false;
    ui.villageDark = {};
    ui.villageUndoStack = [];
    ui.villageUndo = false;
    ui.villageReplyTurn = {};
    ui.furnDetail = -1;
    ui.medalRules = null;
    ui.medalProfile = null;
    ui.talk = null;
    ui.medalsTier = -1;
    ui.medalsState = 'all';
    ui.settingsConfirm = false;
    ui.suppressClick = false;
  }

  function open(name, arg) {
    if (!ctx || !BUILDERS[name]) return;
    if (dragCleanup) dragCleanup();
    resetState();
    ui.name = name;
    ui.arg = arg == null ? null : arg;
    const p = ctx.getProfile();
    if (name === 'map') {
      ui.mapSeg = Math.min(META.SEGMENT_COUNT - 1, Math.max(0, Math.floor((p.unlocked - 1) / META.SEGMENT_SIZE)));
    }
    if (name === 'banquet') {
      ui.banquetOpen = Number.isInteger(arg) && arg >= 0 && arg < banquetCount(p);
      ui.banquetIndex = ui.banquetOpen ? arg : 0;
    }
    if (name === 'village') {
      const done = META.settleHomes(p, Date.now());
      if (done.length) ctx.save();
      gardenAction({ op: 'open' });
    }
    render(false);
  }

  // ---------------------------- shared rewards ----------------------------

  function grantReward(profile, reward) {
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
      const pool = META.OUTFIT_POOLS[0] || [];
      let id = pool.find((candidate) => !profile.owned.includes(candidate));
      if (id == null) id = pool[0];
      if (id != null) {
        if (!profile.owned.includes(id)) profile.owned.push(id);
        profile.pieces[id] = (profile.pieces[id] || 0) + 1;
        getMedalRules().outfit46();
        const look = META.OUTFIT_BY_ID[id];
        parts.push('👗 ' + (look ? look.name : '新造型'));
      }
    }
    if (reward.furniture) {
      const catalog = META.CATALOG || [];
      let item = catalog.find((candidate) => !profile.furnitureCounts[candidate.id]);
      if (!item) item = catalog[0];
      if (item) {
        profile.furnitureCounts[item.id] = (profile.furnitureCounts[item.id] || 0) + 1;
        parts.push('🪑 ' + item.name);
      }
    }
    return parts.join('、') || '礼物';
  }

  // ---------------------------- 1. rules ----------------------------------

  const RULE_TABS = [
    { key: 'core', label: '合成与上菜' },
    { key: 'gacha', label: '抽卡与概率' },
    { key: 'social', label: '换装 · 宴会 · 家园' },
    { key: 'extra', label: '成就与离线' },
  ];

  function chainSummary(foods) {
    return [0, 1, 2, 3].map((family) => '<li>' + foods
      .filter((f) => f.family === family)
      .sort((a, b) => a.tier - b.tier)
      .map((f) => esc(f.name))
      .join(' → ') + '</li>').join('');
  }

  function buildRules() {
    let body = '<div class="fk-tabs">' + RULE_TABS.map((tab) =>
      btn('rules-tab', tab.label, { cls: 'fk-tab' + (ui.rulesTab === tab.key ? ' on' : ''), data: { tab: tab.key } })
    ).join('') + '</div>';

    if (ui.rulesTab === 'core') {
      body += card('🍳 合成第一份早餐',
        '<p class="fk-p">案板有 4 列 × 5 行。依次点两份相同食材，或把一份拖到另一份上，就能合成下一级。每种食材都有 4 级。</p>' +
        '<p class="fk-p">照着气泡做菜，点客人或把菜拖给客人。上齐所有订单就能过关。</p>' +
        '<div class="fk-actions">' + btn('open', '查看本关食谱', { cls: 'fk-btn-warm', data: { panel: 'book' } }) + '</div>');
      body += card('⏱ 限时与完美',
        '<p class="fk-p">第一次有效操作后开始倒计时：普通关 30 秒，每 5 关是 55 秒钻石关。普通关 20 秒内、钻石关 40 秒内上齐算「完美」。</p>' +
        '<p class="fk-p">每次通关固定获得 ' + CORE.CLEAR_COINS + ' 金币，特殊营业和重玩也一样。完美、速度和关内得分不影响金币；钻石关首次通关额外 +5 💎。</p>');
      body += card('🥬 取食材与撤下',
        '<p class="fk-p">「取食材」免费补当前订单需要的基础食材；案板满了先选中多余食材点「撤下选中」。点空位可移动已选食材，也支持拖拽交换。</p>');
      if (CORE && CORE.MENUS) {
        CORE.MENUS.forEach((menu, n) => {
          const first = n * CORE.MENU_SIZE + 1;
          const last = (n + 1) * CORE.MENU_SIZE;
          body += card(esc(menu.title) + ' · 第 ' + first + '–' + last + ' 关',
            '<ul class="fk-menu-lines">' + chainSummary(menu.foods) + '</ul>');
        });
      }
    } else if (ui.rulesTab === 'gacha') {
      body += card('👗 服装抽卡',
        '<p class="fk-p">单抽 100 金币，十连 1000 金币。重复抽到同款会自动合成更高框等级，满 50 件后再抽到返 20 金币。</p>' +
        '<p class="fk-p">同款件数 1 / 3 / 10 / 20 / 50 对应 ' + META.FRAMES.join(' / ') + '。已拥有款可在衣橱里给 4 位角色换装。</p>' +
        probTable());
      body += card('🪑 家具抽卡',
        '<p class="fk-p">单抽 100 金币，十连 1000 金币。重复家具会保留件数，同一件家具可以在不同小屋各摆一份，也可在同一屋摆多件。</p>' +
        probTable());
      body += card('🎴 翻牌结算',
        '<p class="fk-p">十连可逐张点开，或选择慢慢翻开，随时暂停、继续。最近 30 抽记录留在抽卡页。</p>');
    } else if (ui.rulesTab === 'social') {
      body += card('🧥 换装与衣橱',
        '<p class="fk-p">4 位角色（' + CHAR_NAMES.join('、') + '）共 ' + Object.keys(META.OUTFIT_BY_ID).length + ' 套造型，按角色、主题筛选。点击已拥有款即可换上，初始造型随时可换回。宴会评分会按 4 人当前穿着与主题契合度计算。</p>');
      body += card('🎉 云朵茶会',
        '<p class="fk-p">每 ' + META.SEGMENT_SIZE + ' 关一次，通关该段最后一关解锁。按主题给 4 位角色搭装，棉花龙 / 布丁团 / 彩虹蟹 3 位评委各打 10–100 分，平均评级 ×10 为金币奖励；重赛只补与历史最高分之间的差额。</p>' +
        '<p class="fk-p">' + META.JUDGES.map((j) => esc(j.name) + '（' + esc(j.taste) + '）').join('；') + '。</p>');
      body += card('🏡 家园与家具布置',
        '<p class="fk-p">通过第 50 关解锁。4 块地各 5 级，建造 / 升级消耗 💎 ' + META.BUILD_COSTS.join(' / ') + '，施工倒计时按本机时间离线结算（' + META.BUILD_MINUTES.map((m) => m + ' 分钟').join(' / ') + '，第 1 级立即完成）。</p>' +
        '<p class="fk-p">进屋点「布置」打开家具仓库，每屋最多 16 件；可拖动改位置、滑杆缩放、镜像、收回、调整图层前后或置顶置底、一键自动排序并保存。点窗户 / 主人 / 宝贝还有家园小对话。</p>');
    } else {
      body += card('🏅 成就册',
        '<p class="fk-p">通过第 20 关解锁，共 ' + META.MEDALS.length + ' 项成就，分 ' + META.MEDAL_TIERS.join(' / ') + ' 四档，按档位与状态筛选。达成后可领取金币奖励（' + META.MEDAL_PRIZES.join(' / ') + ' 金币），已领取徽章可佩戴展示。</p>');
      body += card('✉️ 邮箱与兑换码',
        '<p class="fk-p">游戏内有本地预置礼物信与几个离线兑换码，均可一次性领取，不联网、不校验账号。</p>');
      body += card('🔌 离线说明',
        '<p class="fk-p">本版为纯本地离线版：金币钻石、抽卡、换装、宴会、家园、成就与相册全部保存在本机浏览器；不含全服排行榜、联网精灵奖励与实时活动。暂停与设置里可导出加密存档或做本机备份。</p>');
    }

    body += '<div class="fk-actions">' +
      btn('open', '📖 云朵食谱', { cls: 'fk-btn-ghost', data: { panel: 'book' } }) +
      btn('open', '🗺 选关日历', { cls: 'fk-btn-ghost', data: { panel: 'map' } }) +
      '</div>';
    return {
      title: '玩法说明',
      html: frame('玩法说明', '云朵小灶 · 离线版规则', body),
    };
  }

  // ---------------------------- 2. map -----------------------------------

  function buildMap() {
    const p = ctx.getProfile();
    const levels = getLevels();
    const cleared = Object.keys(p.best).filter((k) => p.best[k] > 0).length;
    const perfect = Object.keys(p.best).filter((k) => p.best[k] === 2).length;
    const seg = ui.mapSeg;
    const { LEVEL_COUNT, SEGMENT_COUNT, SEGMENT_SIZE } = META;
    const from = seg * SEGMENT_SIZE;
    const to = Math.min(LEVEL_COUNT, from + SEGMENT_SIZE);

    let body = '<div class="fk-summary">' +
      '<span>已通关 <b>' + cleared + '</b> / ' + LEVEL_COUNT + '</span>' +
      '<span>⭐ 完美 <b>' + perfect + '</b></span>' +
      '<span>已解锁 <b>' + p.unlocked + '</b> 关</span>' +
      '</div>';
    body += '<div class="fk-tabs fk-tabs-scroll fk-map-tabs">' + Array.from({ length: SEGMENT_COUNT }, (_, n) => {
      const first = n * SEGMENT_SIZE + 1;
      const last = Math.min(LEVEL_COUNT, (n + 1) * SEGMENT_SIZE);
      return btn('map-seg', first + '–' + last, {
        cls: 'fk-tab' + (seg === n ? ' on' : ''), data: { seg: n },
        label: '第 ' + first + ' 到 ' + last + ' 关',
      });
    }).join('') + '</div>';
    body += '<p class="fk-legend">✅ 通关　⭐ 完美　💎 钻石　🎉 茶会　✨ 特殊　🔒 未解锁</p>';

    body += '<div class="fk-map-grid">';
    for (let i = from; i < to; i += 1) {
      const num = i + 1;
      const lv = levels[i] || { name: '', seconds: 30 };
      const best = p.best[i] || 0;
      const locked = i >= p.unlocked;
      const gem = CORE && CORE.isGemLevel ? CORE.isGemLevel(i) : num % 5 === 0;
      const feast = num % SEGMENT_SIZE === 0;
      const special = specialLabel(i, p);
      const marks = [];
      if (best === 2) marks.push('⭐');
      else if (best === 1) marks.push('✅');
      if (feast) marks.push('🎉');
      else if (gem) marks.push('💎');
      if (special) marks.push('✨');
      if (locked) marks.push('🔒');
      const cls = 'fk-map-cell' + (locked ? ' locked' : '') + (best === 2 ? ' perfect' : best === 1 ? ' cleared' : '') +
        (feast ? ' feast' : gem ? ' gem' : '') + (special ? ' shift' : '') + (num === p.unlocked && !best ? ' next' : '');
      const label = '第 ' + num + ' 关，' + lv.name + (locked ? '，未解锁' : best === 2 ? '，完美通关' : best === 1 ? '，已通关' : '，未通关') +
        (gem ? '，钻石关' : '') + (feast ? '，云朵茶会' : '') + (special ? '，特殊关 ' + special : '');
      body += btn('map-level',
        '<span class="fk-map-num">' + num + '</span>' +
        '<span class="fk-map-marks">' + marks.join('') + '</span>' +
        '<span class="fk-map-name">' + esc(special || lv.name) + '</span>',
        { cls: cls, data: { index: i }, disabled: locked, label: label });
    }
    body += '</div>';
    body += '<p class="fk-note">✨ 标的是首次挑战的特殊排班。已通关的关卡重玩时为普通营业。</p>';
    return {
      title: '选关日历',
      html: frame('选关日历', LEVEL_COUNT + ' 关 · 每 ' + SEGMENT_SIZE + ' 关一段', body),
    };
  }

  // ---------------------------- 3. book ----------------------------------

  function buildBook() {
    const levels = getLevels();
    const levelIndex = ctx.getLevelIndex ? ctx.getLevelIndex() : 0;
    const foods = getFoods(levelIndex);
    const menu = CORE && CORE.getMenuForLevel ? CORE.getMenuForLevel(levelIndex) : { index: 0, title: '' };
    const lv = levels[levelIndex] || levels[0] || { name: '', orders: [], seconds: 30 };
    const foodById = {};
    foods.forEach((f) => { foodById[f.id] = f; });
    const familyNames = [0, 1, 2, 3].map((family) => {
      const first = foods.find((f) => f.family === family && f.tier === 0) || foods.find((f) => f.family === family);
      return (first && (first.familyLabel || first.name)) || '';
    });

    let body = card('📖 四条合成链',
      '<p class="fk-p">两颗相同食材合成下一级，最高级用来上菜。点「取食材」免费补当前订单缺的基础食材。</p>' +
      [0, 1, 2, 3].map((family) => {
        const chain = foods.filter((f) => f.family === family).sort((a, b) => a.tier - b.tier);
        return '<div class="fk-chain"><div class="fk-chain-title">' + esc(familyNames[family]) + '</div><div class="fk-chain-row">' +
          chain.map((f, i) => (
            '<span class="fk-chain-step"><span aria-hidden="true" class="fk-chain-emoji">' + foodIcon(menu.index, f) + '</span>' +
            '<span class="fk-chain-name">' + esc(f.name) + '</span></span>' +
            (i < chain.length - 1 ? '<span class="fk-chain-arrow">→</span>' : '')
          )).join('') + '</div></div>';
      }).join(''));

    const orders = (lv.orders || []).map((id) => {
      const f = foodById[id];
      return f ? '<span class="fk-order-chip">' + foodIcon(menu.index, f) + ' ' + esc(f.name) + '</span>' : '';
    }).join('');
    body += card('🍽 当前菜单 · 第 ' + (levelIndex + 1) + ' 关',
      '<p class="fk-p"><b>' + esc(lv.name) + '</b> · ' + lv.seconds + ' 秒' +
      ((levelIndex + 1) % 5 === 0 ? ' · 💎 钻石关' : '') + '</p>' +
      '<div class="fk-order-list">' + orders + '</div>' +
      '<div class="fk-actions">' +
      btn('open', '🗺 选关日历', { cls: 'fk-btn-ghost', data: { panel: 'map' } }) +
      btn('close', '返回食堂') +
      '</div>');
    return {
      title: '云朵食谱',
      html: frame('云朵食谱', '4 条合成链 · ' + (menu.title || '当前菜单') + ' · 第 ' + (levelIndex + 1) + ' 关', body),
    };
  }

  // ---------------------------- 4. gacha ---------------------------------

  function flipCards(results, act, revealed) {
    if (!results || !results.length) return '';
    return '<div class="fk-flip-grid">' + results.map((r, i) => {
      const emoji = r.type === undefined ? '👗' : (r.rug ? '🧶' : FURN_EMOJI[r.type] || '🪑');
      const duplicate = r.type === undefined ? '合框' : '重复';
      const badge = r.isNew ? '<span class="fk-tag-new">NEW</span>' : '<span class="fk-tag-dup">' + duplicate + '</span>';
      const refund = r.refund ? '<span class="fk-tag-refund">满框返 +' + r.refund + '</span>' : '';
      return btn(act,
        '<span class="fk-flip-inner">' +
          '<span class="fk-flip-face fk-flip-back">' + icon('gacha', '🎁') + '<small>点我翻牌</small></span>' +
          '<span class="fk-flip-face fk-flip-front fk-rarity-bg-' + (r.rarity == null ? r.tier : r.rarity) + '">' +
            '<span class="fk-flip-emoji">' + emoji + '</span>' +
            '<span class="fk-flip-name">' + esc(r.name) + '</span>' +
            '<span class="fk-flip-meta">' + tierBadge(r.rarity == null ? r.tier : r.rarity) + ' ' + badge + '</span>' +
            '<small>' + esc(r.frameName || r.tierName || '') + (r.safe ? ' · 保底' : '') + (r.count ? ' · ' + r.count + ' 件' : '') + '</small>' + refund +
          '</span>' +
        '</span>',
        { cls: 'fk-flip-card' + (revealed && revealed[i] ? ' flipped' : ''), data: { i: i }, label: '翻开第 ' + (i + 1) + ' 张卡片' });
    }).join('') + '</div>';
  }

  function flipControls() {
    if (ui.gachaResult?.length !== 10) return '';
    const opened = ui.gachaRevealed.filter(Boolean).length;
    const action = ui.flipTimer !== null ? btn('gacha-pause', '暂停翻牌')
      : opened || ui.revealLog?.slow ? btn('gacha-resume', '继续慢翻') : btn('gacha-slow', '慢慢翻开');
    return '<span role="status">' + opened + ' / 10</span>' + (opened === 10 ? ' · 已全部翻开' : action);
  }

  function updateFlipControls() {
    const controls = boundSheet?.querySelector('.fk-flip-controls');
    if (controls) controls.innerHTML = flipControls();
  }

  function stopSlowFlip() {
    if (ui.flipTimer !== null) clearTimeout(ui.flipTimer);
    ui.flipTimer = null;
  }

  function drawPending(results, revealed) {
    if (!Array.isArray(results) || !results.length) return false;
    return !Array.isArray(revealed) || revealed.length !== results.length
      || revealed.some((value) => value !== true);
  }

  function hasPendingDraw() {
    // 51.0 s.pending 是服装待翻手牌；服装与家具抽卡入口都受它约束，
    // 家具自己的翻牌手牌不阻塞下一次家具抽卡。
    if (drawPending(ui.gachaResult, ui.gachaRevealed)) return true;
    if (KGACHA) {
      const entry = KGACHA.loadEntry('outfit');
      if (entry && drawPending(entry.results, entry.revealed)) return true;
    }
    return false;
  }

  function scheduleFlip() {
    stopSlowFlip();
    if (suspended) return;
    const hand = KGACHA && rawStoreGet(KGACHA.KEY);
    ui.flipTimer = setTimeout(() => {
      ui.flipTimer = null;
      // A storage event can still be queued when this timer becomes runnable.
      if (suspended || (KGACHA && rawStoreGet(KGACHA.KEY) !== hand)) return;
      const dialog = document.getElementById('dialog');
      if (ui.name !== 'gacha' || (dialog && (!dialog.hasAttribute('open') || !boundSheet.querySelector('.fk-flip-controls')))) return;
      if (document.hidden) { updateFlipControls(); return; }
      const i = ui.gachaRevealed.indexOf(false);
      if (i >= 0) flipOutfit(i, true);
    }, 650);
  }

  // Only an explicit pause midway through this hand is a pause for medal 72.
  // Closing the panel, hiding the page and reloading do not invent a pause.
  function setSlowFlip(active) {
    if (ui.name !== 'gacha' || ui.gachaResult?.length !== 10 || !ui.gachaRevealed.includes(false)) return;
    if (active === (ui.flipTimer !== null)) return;
    const log = ui.revealLog;
    if (log) {
      if (active && log.paused46) { log.resumed46 = true; log.paused46 = false; }
      if (!active && log.opened.length) log.paused46 = true;
      log.slow = active;
      if (KGACHA) {
        const state = KGACHA.loadPending();
        if (state.entries.outfit) {
          state.entries.outfit.revealLog = log;
          KGACHA.savePending(state);
        }
      }
    }
    if (active) scheduleFlip(); else stopSlowFlip();
    updateFlipControls();
  }

  function flipOutfit(i, auto, target) {
    if (ui.name !== 'gacha' || !Number.isInteger(i) || ui.gachaRevealed[i] !== false) return;
    stopSlowFlip();
    const log = ui.revealLog;
    if (log) RULES.recordFlip(log, i, auto);
    ui.gachaRevealed[i] = true;
    if (KGACHA) KGACHA.revealEntry('outfit', i, { revealLog: log });
    const card = target || boundSheet.querySelector('[data-act="gacha-flip"][data-i="' + i + '"]');
    if (card) card.classList.add('flipped');
    if (ui.gachaRevealed.every(Boolean)) {
      if (log) {
        getMedalRules().home46('finishFlip46', log);
        ctx.save();
        if (ctx.refresh) ctx.refresh();
      }
    } else if (auto) scheduleFlip();
    updateFlipControls();
  }

  function buildGacha() {
    const p = ctx.getProfile();
    if (!ui.gachaResult && KGACHA) {
      const pending = KGACHA.loadEntry('outfit');
      if (pending) {
        ui.gachaResult = pending.results;
        ui.gachaRevealed = pending.revealed.slice();
        ui.revealLog = pending.revealLog;
      }
    }
    const totalLooks = Object.keys(META.OUTFIT_BY_ID).length;
    let body = '<div class="fk-summary">' +
      '<span>累计 <b>' + (p.totalDraws || 0) + '</b> 抽</span>' +
      '<span>收集 <b>' + p.owned.length + '</b> / ' + (totalLooks - 4) + '</span>' +
      '</div>' + pitySummary(p, 'outfit');
    body += '<div class="fk-actions fk-actions-main">' +
      btn('gacha-draw', '✨ 单抽 100 🪙', { cls: 'fk-btn-primary', data: { count: 1 } }) +
      btn('gacha-draw', '🎁 十连 1000 🪙', { cls: 'fk-btn-warm', data: { count: 10 } }) +
      '</div>';
    if (ui.gachaResult) {
      body += card('🎴 翻牌结算',
        (ui.gachaResult.length === 10 ? '<div class="fk-actions fk-flip-controls">' + flipControls() + '</div>' : '') +
        flipCards(ui.gachaResult, 'gacha-flip', ui.gachaRevealed) +
        '<p class="fk-note">点击卡片逐一翻开；重复同款自动升框，满 50 件后再抽返 20 金币。</p>');
    }
    body += card('📊 概率与保底',
      '<p class="fk-p">同款件数达到 ' +
      META.MARKS.join(' / ') + ' 件分别升级为 ' + META.FRAMES.join(' / ') + '；满 ' + META.MARKS[4] + ' 件后再抽中该款返 20 金币。</p>' +
      probTable());
    body += card('🕒 最近 30 抽',
      p.recentPulls && p.recentPulls.length
        ? '<div class="fk-recent">' + p.recentPulls.map((r) => {
          const look = META.OUTFIT_BY_ID[r.id];
          return '<span class="fk-recent-item fk-rarity-bg-' + r.tier + '">' +
            esc(look ? look.name : '#' + r.id) + ' · ' + esc(META.RANKS[r.tier] || '') +
            (r.safe ? ' · 保底' : '') + (r.refund ? ' · +20' : '') + '</span>';
        }).join('') + '</div>'
        : '<p class="fk-note">还没有抽过，先来一次单抽吧。</p>');
    body += '<div class="fk-actions">' +
      btn('open', '👗 打开衣橱', { cls: 'fk-btn-ghost', data: { panel: 'closet' } }) +
      btn('open', '📜 抽卡规则', { cls: 'fk-btn-ghost', data: { panel: 'rules' } }) +
      '</div>';
    return {
      title: '服装抽卡',
      html: frame('服装抽卡', '单抽 100 / 十连 1000 · 独立保底', body),
    };
  }

  // ---------------------------- 5. furniture -----------------------------

  function buildFurniture() {
    const p = ctx.getProfile();
    if (!ui.furnResult && KGACHA) {
      const pending = KGACHA.loadEntry('furniture');
      if (pending) { ui.furnResult = pending.results; ui.furnRevealed = pending.revealed.slice(); }
    }
    let body = '<div class="fk-summary">' +
      '<span>累计 <b>' + (p.furnitureTotal || 0) + '</b> 抽</span>' +
      '<span>图鉴 <b>' + META.furnitureCount(p) + '</b> / ' + META.CATALOG.length + '</span>' +
      '</div>' + pitySummary(p, 'furniture');
    body += '<div class="fk-actions fk-actions-main">' +
      btn('furn-draw', '✨ 单抽 100 🪙', { cls: 'fk-btn-primary', data: { count: 1 } }) +
      btn('furn-draw', '🎁 十连 1000 🪙', { cls: 'fk-btn-warm', data: { count: 10 } }) +
      '</div>';
    if (ui.furnResult) {
      body += card('🎴 翻牌结算', flipCards(ui.furnResult, 'furn-flip', ui.furnRevealed));
    }
    body += card('📊 概率与保底',
      '<p class="fk-p">重复家具会保留件数，可在家园中摆放多件同一家具，或分放在不同小屋。</p>' +
      probTable());
    const detailItem = ui.furnDetail >= 0 ? META.CATALOG.find((item) => item.id === ui.furnDetail) : null;
    body += card('📚 家具图鉴（' + META.CATALOG.length + ' 件）',
      '<div class="fk-tabs fk-tabs-scroll">' +
      ['all', 0, 1, 2, 3, 4].map((tier) => btn('furn-filter', tier === 'all' ? '全部' : META.RANKS[tier], {
        cls: 'fk-tab' + (String(ui.furnFilter) === String(tier) ? ' on' : ''), data: { tier: tier },
      })).join('') + '</div>' +
      '<div class="fk-catalog-grid">' + META.CATALOG.filter((item) => ui.furnFilter === 'all' || item.t === Number(ui.furnFilter))
        .map((item) => {
          const count = p.furnitureCounts[item.id] || 0;
          const content = '<span class="fk-catalog-emoji">' + (item.rug ? '🧶' : FURN_EMOJI[item.type] || '🪑') + '</span>' +
            '<span class="fk-catalog-name">' + esc(item.name) + '</span>' +
            '<span class="fk-catalog-meta">' + esc(META.RANKS[item.t]) + ' · ×' + count + '</span>';
          if (count) {
            return btn('furn-detail', content, {
              cls: 'fk-catalog-cell fk-rarity-bg-' + item.t + ' owned', data: { id: item.id },
              label: '查看已拥有的' + item.name,
            });
          }
          return '<div class="fk-catalog-cell fk-rarity-bg-' + item.t + '">' + content + '</div>';
        }).join('') + '</div>');
    if (detailItem) {
      const owner = homeOwnerType(detailItem.type);
      body += card('🔎 ' + esc(detailItem.name),
        '<p class="fk-p">' + esc(META.RANKS[detailItem.t]) + ' · 已拥有 ×' + (p.furnitureCounts[detailItem.id] || 0) + '</p>' +
        '<p class="fk-note">' + esc(CHAR_NAMES[owner]) + '喜欢这类家具。</p>' +
        '<div class="fk-actions">' + btn('furn-visit', p.home.lots[owner] ? '🏡 直接去喜欢它的伙伴家' : '请先建造' + HOME_NAMES[owner], {
          cls: 'fk-btn-primary', disabled: !p.home.lots[owner], data: { id: detailItem.id, home: owner },
        }) + '</div>');
    }
    body += '<div class="fk-actions">' +
      btn('open', '🏡 去家园布置', { cls: 'fk-btn-ghost', data: { panel: 'village' } }) +
      btn('open', '📜 抽卡规则', { cls: 'fk-btn-ghost', data: { panel: 'rules' } }) +
      '</div>';
    return {
      title: '家具抽卡',
      html: frame('家具抽卡', '单抽 100 / 十连 1000 · 独立保底', body),
    };
  }

  // ---------------------------- 6. closet --------------------------------

  function buildPortrait(look, worn) {
    const accent = ['#b87750', '#e46e87', '#599e72', '#4587c4', '#7369aa', '#ce8429', '#b05295'][look.theme];
    const badge = ['✦', '❀', '☾', '♢', '♡', '✿'][look.x % 6];
    const art = '<div class="fk-photo fk-portrait" style="--accent:' + accent + '">' +
      '<div class="fk-photo-deco">✦　' + esc(META.THEMES[look.theme]) + '　✦</div>' +
      '<span class="fk-look-avatar">' + portrait(look.n) + '</span>' +
      '<span class="fk-portrait-coat" aria-hidden="true">' + badge + '</span>' +
      '<b>' + esc(CHAR_NAMES[look.n]) + ' · ' + esc(look.name) + '</b>' + tierBadge(look.rarity) + '</div>' +
      '<div class="fk-actions">' + btn('closet-art-back', '返回衣橱', { cls: 'fk-btn-ghost' }) +
      btn('closet-art-wear', worn ? '穿着中' : '穿上这套', { cls: 'fk-btn-primary', disabled: worn }) + '</div>';
    return { title: '造型立绘', html: frame('造型立绘', '衣橱 · 收藏回看', art) };
  }

  function buildCloset() {
    const p = ctx.getProfile();
    if (ui.viewingArt) {
      const look = META.OUTFIT_BY_ID[ui.portrait46];
      if (look && META.ownsOutfit(p, look.id)) return buildPortrait(look, p.wear[look.n] === look.x);
    }
    const all = [];
    META.LOOKS.forEach((row, n) => row.forEach((look) => all.push(Object.assign({}, look, { n: n }))));
    const ownedCount = p.owned.length;
    const filtered = all.filter((look) => {
      if (ui.closetChar >= 0 && look.n !== ui.closetChar) return false;
      if (ui.closetTheme >= 0 && look.theme !== ui.closetTheme) return false;
      const owns = META.ownsOutfit(p, look.id);
      if (ui.closetOwn === 'owned' && !owns) return false;
      if (ui.closetOwn === 'locked' && owns) return false;
      return true;
    });

    let body = '<div class="fk-summary">' +
      '<span>已收集 <b>' + ownedCount + '</b> / ' + (all.length - 4) + ' 套</span>' +
      '<span>含初始共 <b>' + all.length + '</b> 套</span>' +
      '</div>';
    body += '<div class="fk-actions">' + btn('closet-best', '✨ 全员穿最稀有', { cls: 'fk-btn-warm' }) + '</div>';
    body += '<div class="fk-filter-label">角色</div><div class="fk-tabs fk-tabs-scroll">' +
      [{ id: -1, name: '全部' }].concat(CHAR_NAMES.map((name, i) => ({ id: i, name: name }))).map((c) =>
        btn('closet-char', c.name, { cls: 'fk-tab' + (ui.closetChar === c.id ? ' on' : ''), data: { char: c.id } })
      ).join('') + '</div>';
    body += '<div class="fk-filter-label">主题</div><div class="fk-tabs fk-tabs-scroll">' +
      [{ id: -1, name: '全部主题' }].concat(META.THEMES.map((name, i) => ({ id: i, name: name }))).map((t) =>
        btn('closet-theme', t.name, { cls: 'fk-tab' + (ui.closetTheme === t.id ? ' on' : ''), data: { theme: t.id } })
      ).join('') + '</div>';
    body += '<div class="fk-tabs">' +
      [['all', '全部'], ['owned', '已拥有'], ['locked', '未拥有']].map((s) =>
        btn('closet-own', s[1], { cls: 'fk-tab' + (ui.closetOwn === s[0] ? ' on' : ''), data: { own: s[0] } })
      ).join('') + '</div>';

    body += '<div class="fk-closet-grid">' + filtered.map((look) => {
      const owns = META.ownsOutfit(p, look.id);
      const worn = p.wear[look.n] === look.x;
      const grade = META.gradeFor(p.pieces[look.id] || 0);
      const cls = 'fk-look' + (owns ? ' owned' : ' locked') + (worn ? ' wearing' : '');
      const equip = btn('closet-equip',
        '<span class="fk-look-avatar" style="background:' + CHAR_COLOR[look.n] + '">' + portrait(look.n) + '</span>' +
        '<span class="fk-look-name">' + esc(look.name) + '</span>' +
        '<span class="fk-look-meta">' + tierBadge(look.rarity) +
          (owns ? '<span class="fk-frame">' + esc(META.FRAMES[grade]) + '</span>' : '<span class="fk-lock">🔒</span>') +
          (worn ? '<span class="fk-wearing">穿着中</span>' : '') + '</span>' +
        '<small>' + esc(CHAR_NAMES[look.n]) + ' · ' + esc(META.THEMES[look.theme]) + '</small>',
        { cls: cls, data: { n: look.n, x: look.x, id: look.id },
          label: CHAR_NAMES[look.n] + '的' + look.name + '，' + META.rarityName(look.rarity) +
            (owns ? (worn ? '，穿着中' : '，点击换装') : '，未拥有') });
      if (!owns || look.rarity < 2) return equip;
      return '<div class="fk-look-pair">' + equip + btn('closet-art', '回看立绘', {
        cls: 'fk-btn-small fk-btn-ghost', data: { n: look.n, x: look.x, id: look.id }, label: '回看' + look.name + '立绘',
      }) + '</div>';
    }).join('') + '</div>';
    if (!filtered.length) body += '<p class="fk-note">这个筛选下暂无造型。</p>';
    body += '<div class="fk-actions">' +
      btn('open', '✨ 服装抽卡', { cls: 'fk-btn-ghost', data: { panel: 'gacha' } }) +
      btn('open', '🎉 云朵茶会', { cls: 'fk-btn-ghost', data: { panel: 'banquet' } }) +
      '</div>';
    return {
      title: '云朵衣橱',
      html: frame('云朵衣橱', '4 位角色 · 共 ' + all.length + ' 套造型', body),
    };
  }

  // ---------------------------- 7. banquet -------------------------------

  function themeScene(theme) {
    const palette = [
      ['#fff3e2', '#ffd8b5', '🌳'], ['#ffe9f0', '#ffc4d8', '🍓'], ['#eaf8e6', '#c5eccd', '🌼'],
      ['#e6f5ff', '#bce0ff', '🐚'], ['#eeecff', '#d4ccff', '🌙'], ['#fff1d8', '#ffe0a8', '👑'], ['#f3eaff', '#e5ccff', '🎈'],
    ];
    const c = palette[theme] || palette[0];
    return '<span style="background:linear-gradient(140deg,' + c[0] + ',' + c[1] + ')">' + c[2] + '</span>';
  }

  function photoScene(theme, wear) {
    const palette = [
      ['#fff3e2', '#ffd8b5'], ['#ffe9f0', '#ffc4d8'], ['#eaf8e6', '#c5eccd'],
      ['#e6f5ff', '#bce0ff'], ['#eeecff', '#d4ccff'], ['#fff1d8', '#ffe0a8'], ['#f3eaff', '#e5ccff'],
    ];
    const c = palette[theme] || palette[0];
    return '<div class="fk-photo" style="background:linear-gradient(150deg,' + c[0] + ',' + c[1] + ')">' +
      '<div class="fk-photo-deco">✦　☁　✦</div>' +
      '<div class="fk-photo-cast">' + CHAR_NAMES.map((name, n) => {
        const look = META.LOOKS[n][(wear && wear[n]) || 0];
        return '<div class="fk-photo-person"><span class="fk-photo-face" style="background:' + CHAR_COLOR[n] + '">' +
          portrait(n) + '</span><small>' + esc(look ? look.name : name) + '</small></div>';
      }).join('') + '</div>' +
      '<div class="fk-photo-caption">' + esc(META.THEMES[theme]) + ' · 云朵小灶合影</div>' +
      '</div>';
  }

  function banquetCount(p) {
    // The six names repeat. A saved index identifies a specific event, not a theme.
    let count = Math.max(META.BANQUETS.length, Math.ceil(p.unlocked / META.SEGMENT_SIZE));
    for (const key of Object.keys(p.banquets)) {
      const i = Number(key);
      if (Number.isInteger(i) && i >= 0 && i < META.SEGMENT_COUNT) count = Math.max(count, i + 1);
    }
    return Math.min(count, META.SEGMENT_COUNT);
  }

  function buildBanquet() {
    const p = ctx.getProfile();
    const idx = ui.banquetIndex;
    const info = RULES.banquet(idx);
    const unlocked = META.banquetUnlocked(p, idx);
    const bestScore = (p.banquets[idx] && p.banquets[idx].score) || 0;

    if (!ui.banquetOpen) {
      let body = '<p class="fk-p">每 ' + META.SEGMENT_SIZE + ' 关举办一次云朵茶会。按主题给 4 位朋友搭装，3 位评委各打 10–100 分，平均评级 ×10 换金币；重赛只补差额。</p>';
      body += '<div class="fk-banquet-list">' + Array.from({ length: banquetCount(p) }, (_, i) => {
        const item = RULES.banquet(i);
        const open = META.banquetUnlocked(p, i);
        const score = (p.banquets[i] && p.banquets[i].score) || 0;
        return '<div class="fk-banquet-item ' + (open ? '' : 'locked') + '">' +
          '<div class="fk-banquet-icon">' + themeScene(item[1]) + '</div>' +
          '<div class="fk-banquet-info"><b>第 ' + (i + 1) + ' 场 · ' + esc(item[0]) + '</b>' +
          '<small>' + esc(META.THEMES[item[1]]) + ' · 第 ' + ((i + 1) * META.SEGMENT_SIZE) + ' 关后解锁</small>' +
          '<small>' + (score ? '最佳 ' + score + ' 分' : open ? '尚未参加' : '🔒 未解锁') + '</small></div>' +
          btn('banquet-select', open ? '进入' : '锁定', {
            cls: 'fk-btn-small' + (open ? ' fk-btn-warm' : ''), data: { index: i },
            disabled: !open, label: (open ? '进入' : '锁定') + item[0],
          }) + '</div>';
      }).join('') + '</div>';
      body += '<div class="fk-actions">' +
        btn('open', '📷 宴会相册', { cls: 'fk-btn-ghost', data: { panel: 'album' } }) +
        btn('open', '👗 云朵衣橱', { cls: 'fk-btn-ghost', data: { panel: 'closet' } }) +
        '</div>';
      return { title: '云朵茶会', html: frame('云朵茶会', '每 ' + META.SEGMENT_SIZE + ' 关一次 · 3 位评委打分', body) };
    }

    const planned = p.plans && Array.isArray(p.plans[idx]) ? p.plans[idx] : null;
    const previewWear = planned || p.wear;
    const res = META.banquetResult(p, idx, previewWear);
    let body = '<div class="fk-actions">' +
      btn('banquet-back', '← 返回宴会列表', { cls: 'fk-btn-ghost' }) +
      '</div>';
    body += card((themeScene(info[1]) + ' ' + esc(info[0])),
      '<p class="fk-p">' + esc(info[2]) + '</p>' +
      '<p class="fk-quote">「' + esc(info[3]) + '」</p>' +
      '<p class="fk-note">主题：' + esc(META.THEMES[info[1]]) + ' · 历史最佳 ' + bestScore + ' 分' + (unlocked ? '' : ' · 未解锁') + '</p>');

    body += card('👗 四人搭装',
      '<div class="fk-dress-list">' + CHAR_NAMES.map((name, n) => {
        const look = META.LOOKS[n][previewWear[n] || 0];
        const themed = look && look.theme === info[1] && previewWear[n] !== 0;
        return '<div class="fk-dress-row"><span class="fk-dress-face" style="background:' + CHAR_COLOR[n] + '">' + portrait(n) + '</span>' +
          '<span class="fk-dress-text"><b>' + name + '</b> · ' + esc(look ? look.name : '初始') +
          (themed ? ' <span class="fk-match">契合主题</span>' : '') + '</span>' +
          tierBadge(look ? look.rarity : -1) + '</div>';
      }).join('') + '</div>' +
      '<div class="fk-actions">' +
      btn('banquet-auto', '✨ 按评分推荐搭装', { cls: 'fk-btn-ghost', data: { index: idx } }) +
      btn('open', '👗 去衣橱手动换', { cls: 'fk-btn-ghost', data: { panel: 'closet' } }) +
      '</div>');

    body += card('⚖️ 评委预览',
      '<div class="fk-judges">' + res.judges.map((judge, j) =>
        '<div class="fk-judge-row"><span><b>' + esc(judge.name) + '</b><small>' + esc(judge.taste) + '</small></span>' +
        '<span class="fk-score">' + res.votes[j] + ' 分</span>' +
        '<span class="fk-score-bar"><i style="width:' + res.votes[j] + '%"></i></span></div>'
      ).join('') + '</div>' +
      '<p class="fk-note">当前预估 ' + res.rating + ' 分 · 可换 ' + res.total + ' 金币' +
      (res.previous ? '（重赛补差额 +' + res.pay + ' 金币）' : '') +
      (res.perfect ? ' · 🎉 完美搭配！' : '') + '</p>' +
      '<div class="fk-actions">' +
      btn('banquet-go', '🎉 ' + (bestScore ? '重赛补差额' : '开始宴会'), {
        cls: 'fk-btn-primary', data: { index: idx }, disabled: !unlocked,
      }) +
      '</div>');

    if (ui.banquetResult) {
      const r = ui.banquetResult;
      body += card('📷 宴会合影与结果',
        photoScene(info[1], r.wear) +
        (r.perfect ? '<p class="fk-perfect">🌟 完美主题搭配，三位评委全给 100 分！</p>' : '') +
        '<p class="fk-p">评委打分：' + r.votes.map((v, j) => esc(r.judges[j].name) + ' ' + v + ' 分').join(' · ') + '</p>' +
        '<p class="fk-p">平均 <b>' + r.rating + '</b> 分 · 本次入账 <b>🪙 ' + r.pay + '</b> 金币' +
        (r.previous ? '（原纪录 ' + r.previous + ' 分，只补差额）' : '') + '</p>' +
        '<p class="fk-quote">花絮：「' + esc(info[3]) + '」</p>' +
        '<div class="fk-actions">' +
        btn('open', '📷 查看宴会相册', { cls: 'fk-btn-ghost', data: { panel: 'album' } }) +
        ((idx + 1) * META.SEGMENT_SIZE < p.unlocked ? btn('map-level', '继续第 ' + ((idx + 1) * META.SEGMENT_SIZE + 1) + ' 关', {
          cls: 'fk-btn-primary', data: { index: (idx + 1) * META.SEGMENT_SIZE },
        }) : '') +
        '</div>');
    }
    return {
      title: info[0],
      html: frame(info[0], '第 ' + (idx + 1) + ' 场 · 主题：' + META.THEMES[info[1]], body),
    };
  }

  // ---------------------------- 8. village -------------------------------

  function buildVillage() {
    const p = ctx.getProfile();
    if (!p.best[49]) {
      return {
        title: '云朵家园',
        html: frame('云朵家园', '第 50 关解锁',
          card('🔒 还在路上',
            '<p class="fk-p">通过第 50 关即可开启 4 块地，盖起属于朋友们的小屋、抽家具、自由布置房间。</p>' +
            '<p class="fk-note">当前已解锁 ' + p.unlocked + ' / 50 关。</p>' +
            '<div class="fk-actions">' + btn('open', '🗺 去选关日历', { cls: 'fk-btn-primary', data: { panel: 'map' } }) + '</div>')),
      };
    }

    if (ui.villageHome >= 0) return buildVillageRoom(p, ui.villageHome);

    let body = '<p class="fk-p">4 块地各可建造 / 升级 5 次，消耗 💎 ' + META.BUILD_COSTS.join(' / ') +
      '；施工按本机时间倒计时，离线也会结算。第 1 级立即完成，之后分别需要 ' +
      META.BUILD_MINUTES.slice(1).map((m) => m + ' 分钟').join(' / ') + '。</p>';
    body += card('🌱 草坪集合',
      '<p class="fk-p">先点「集合」，再依次和四小只打招呼。</p>' +
      (ui.talk ? '<p class="fk-dialogue" role="status">' + esc(ui.talk) + '</p>' : '') +
      '<div class="fk-actions">' +
      btn('village-gather', ui.villageGathered ? '✅ 已集合' : '📣 集合', { cls: 'fk-btn-primary', disabled: ui.villageGathered }) +
      CHAR_NAMES.map((name, n) => btn('village-greet', '和' + name + '打招呼', {
        cls: 'fk-btn-small fk-btn-ghost', data: { n: n }, disabled: !ui.villageGathered,
      })).join('') + '</div>');
    const now = Date.now();
    body += '<div class="fk-home-list">' + HOME_NAMES.map((name, i) => {
      const lv = p.home.lots[i] || 0;
      const end = p.home.ends[i] || 0;
      // Only settleHomes can release this button, never the wall clock alone.
      const building = end > 0;
      const cost = META.BUILD_COSTS[lv];
      const placed = (p.home.layouts[i] || []).length;
      return '<div class="fk-home-card">' +
        '<div class="fk-home-art ' + (lv ? 'lv-' + lv : 'empty') + '">' + (lv ? ['🌱', '🏠', '🏡', '🏘️', '🏰', '✨'][lv] : '🪵') + '</div>' +
        '<div class="fk-home-info"><b>' + esc(name) + '</b>' +
        '<small>等级 ' + lv + ' / 5' + (lv ? ' · 家具 ' + placed + '/16' : ' · 空地') + '</small>' +
        '<small>' + (building ? '🔨 施工中 ' + fmtClock(end - now) : lv >= 5 ? '已升至满级' : lv === 0 ? '建造需 💎 ' + cost : '升级需 💎 ' + cost + '（' + META.BUILD_MINUTES[lv] + ' 分钟）') + '</small></div>' +
        '<div class="fk-home-btns">' +
        btn('village-build', building ? '施工中' : lv >= 5 ? '已满级' : lv === 0 ? '建造' : '升级', {
          cls: 'fk-btn-small fk-btn-warm', data: { home: i },
          disabled: building || lv >= 5, label: name + (lv >= 5 ? '已满级' : '建造或升级'),
        }) +
        (lv ? btn('village-home', '进屋', { cls: 'fk-btn-small fk-btn-ghost', data: { home: i }, label: '进入' + name }) : '') +
        '</div></div>';
    }).join('') + '</div>';
    body += '<div class="fk-actions">' +
      btn('open', '🛋 家具抽卡', { cls: 'fk-btn-ghost', data: { panel: 'furniture' } }) +
      btn('open', '📜 玩法说明', { cls: 'fk-btn-ghost', data: { panel: 'rules' } }) +
      '</div>';
    const inviteCount = KSPIRIT && typeof KSPIRIT.inviteCount === 'function' ? KSPIRIT.inviteCount(p.spirit) : 0;
    const spiritReceipt = !!(p.spirit && p.spirit.receipt);
    body += card('🍡 精灵奖励关',
      '<p class="fk-p">首次通过第 100 关可收到一张精灵邀请，留在家园里慢慢玩。6 列 × 7 行、20 秒，点击相邻同类点心消除，最高 1000 金币。</p>' +
      '<div class="fk-actions">' +
      btn('spirit-open', inviteCount ? '🍡 去玩精灵关（' + inviteCount + ' 张邀请）' : spiritReceipt ? '🍡 领取精灵结算奖励' : '🍡 精灵关 · 暂无邀请', {
        cls: 'fk-btn-primary', disabled: (!inviteCount && !spiritReceipt) || !KSPIRITUI,
      }) + '</div>');
    return {
        title: '云朵家园',
        html: frame('云朵家园', '4 块地 · 离线施工计时', body),
    };
  }

  function refreshHomes(now, completed) {
    if (!ctx || suspended || ui.name !== 'village') return;
    const p = ctx.getProfile();
    if (ui.villageHome >= 0) {
      // Do not interrupt furniture dragging or replace any editing controls.
      if (completed.includes(ui.villageHome) && boundSheet.querySelector('.fk-room')) {
        boundSheet.querySelector('.fk-status-note').textContent = roomLevel(p, ui.villageHome);
      }
      return;
    }
    const list = boundSheet.querySelector('.fk-home-list');
    if (!list) return;
    if (completed.length) {
      const view = document.createElement('div');
      view.innerHTML = buildVillage().html;
      const next = view.querySelector('.fk-home-list');
      for (const i of completed) list.children[i].replaceWith(next.children[i].cloneNode(true));
    }
    p.home.ends.forEach((end, i) => {
      if (!end) return;
      const detail = list.children[i].querySelector('.fk-home-info small:last-child');
      const text = '🔨 施工中 ' + fmtClock(end - now);
      if (detail.textContent !== text) detail.textContent = text;
    });
  }

  function roomLevel(p, home) {
    return '等级 ' + p.home.lots[home] + ' / 5' + (ui.villageDecor ? ' · 布置模式' : '');
  }

  function buildVillageRoom(p, home) {
    const name = HOME_NAMES[home];
    const layout = p.home.layouts[home] || [];
    const found = p.home.discoveries?.[home] || 0;
    let body = '<div class="fk-actions">' +
      btn('village-back', '← 返回家园', { cls: 'fk-btn-ghost' }) +
      btn('village-decor', ui.villageDecor ? '完成布置' : '🛋 布置', {
        cls: 'fk-btn-small ' + (ui.villageDecor ? 'fk-btn-primary' : 'fk-btn-warm'),
      }) +
      '</div>';
    body += '<div class="fk-room ' + (ui.villageDecor ? 'decorating' : '') + (ui.villageDark[home] ? ' dark' : '') + '" data-home="' + home + '">' +
      '<div class="fk-room-wall">🌿 🍃 🌿</div>' +
      btn('village-talk', '<span>🪟</span>', { cls: 'fk-room-window', data: { who: 'window' }, label: '点窗户触发对话' }) +
      '<div class="fk-room-people">' +
      btn('village-talk', portrait(home) + '<small>主人</small>', {
        cls: 'fk-room-owner', data: { who: 'owner' }, label: '点小屋主人触发对话',
      }) +
      btn('village-talk', '🐾<small>宝贝</small>', {
        cls: 'fk-room-baby', data: { who: 'baby' }, label: '点宝贝触发对话',
      }) + '</div>' +
      '<div class="fk-room-actions">' +
      (home === 0 ? btn('village-light', ui.villageDark[home] ? '💡 点亮月灯' : '🌙 熄灭月灯', {
        cls: 'fk-btn-small fk-btn-ghost', label: ui.villageDark[home] ? '点亮月灯' : '熄灭月灯',
      }) + btn('village-mail', '✉️ 打开月牙信箱', { cls: 'fk-btn-small fk-btn-ghost' }) : '') +
      (home === 1 ? btn('village-dive', '🤿 潜水寻宝', { cls: 'fk-btn-small fk-btn-ghost' }) +
        btn('village-mail', '✉️ 读漂流信', { cls: 'fk-btn-small fk-btn-ghost' }) : '') +
      (home === 2 ? btn('village-mail', '✉️ 读小纸条', { cls: 'fk-btn-small fk-btn-ghost' }) : '') +
      (home === 3 ? btn('village-mail', '🌸 看看花瓶', { cls: 'fk-btn-small fk-btn-ghost' }) : '') +
      '</div>' +
      '<div class="fk-room-floor"></div>' +
      (ui.villageDecor
          ? '<div class="fk-decor-canvas" aria-label="家具布置画布">' + layout.map((id, i) => {
          const item = META.CATALOG_BY_ID ? META.CATALOG_BY_ID[id] : META.CATALOG.find((c) => c.id === id);
          const st = styleFor(home, i);
          const emoji = item && item.rug ? '🧶' : FURN_EMOJI[item ? item.type : 0] || '🪑';
          return btn('village-pick',
            '<span class="fk-decor-emoji"' + (st.f ? ' style="transform:scaleX(-1)"' : '') + '>' + emoji + '</span>' +
            '<small>' + esc(item ? item.name : '') + '</small>',
            {
              cls: 'fk-decor-item' + (ui.villageSelected === i ? ' selected' : ''),
              style: 'left:' + st.x + '%;top:' + st.y + '%;transform:' + decorTransform(st) + ';z-index:' + (i + 1),
              data: { index: i },
              label: '家具 ' + (item ? item.name : id) + '，第 ' + (i + 1) + ' 层，拖动可改位置',
            });
        }).join('') + '</div>'
          : '<div class="fk-room-placed">' + (layout.length
          ? layout.map((id, i) => {
            const item = META.CATALOG.find((c) => c.id === id);
            return btn('village-item', (item && item.rug ? '🧶' : '🪑') + ' ' + esc(item ? item.name : '#' + id), {
              cls: 'fk-placed-tag', data: { id: id, index: i },
              label: '点击家具 ' + (item ? item.name : id),
            });
          }).join('')
          : '<span class="fk-note">屋里还空空的，点「布置」放点家具吧。</span>') + '</div>') +
      '</div>';

    if (!ui.villageDecor) {
      body += '<p class="fk-note" data-home-discoveries="' + found + '">小屋彩蛋 · ' +
        ['互动', '读信', '偏好家具'].map((label, i) => (found & (1 << i) ? '✓ ' : '○ ') + label).join('　') + '</p>';
    }
    if (ui.talk) {
      body += '<div class="fk-dialogue" role="status">' + esc(ui.talk) + '</div>';
    }

    if (ui.villageDecor) {
      const sel = ui.villageSelected;
      const canEdit = sel >= 0 && sel < layout.length;
      const selItem = canEdit ? META.CATALOG.find((c) => c.id === layout[sel]) : null;
      const st = canEdit ? styleFor(home, sel) : null;
      body += card('🎛 家具调整 · ' + layout.length + ' / 16 件',
        (canEdit
          ? '<p class="fk-p">选中：<b>' + esc(selItem ? selItem.name : '') + '</b>（第 ' + (sel + 1) + ' 层）</p>' +
            '<label class="fk-range-label"><span>缩放 ' + st.s + '%</span>' +
            '<input type="range" class="fk-range" min="50" max="200" step="5" value="' + st.s + '"' +
              ' data-act="village-scale" aria-label="缩放选中的家具"></label>' +
            '<div class="fk-toolbar">' +
            btn('village-flip', '🪞 镜像', { cls: 'fk-btn-small fk-btn-ghost' }) +
            btn('village-remove', '📦 收回', { cls: 'fk-btn-small fk-btn-ghost' }) +
            btn('village-layer', '⬆ 前移', { cls: 'fk-btn-small fk-btn-ghost', data: { dir: 'up' } }) +
            btn('village-layer', '⬇ 后移', { cls: 'fk-btn-small fk-btn-ghost', data: { dir: 'down' } }) +
            btn('village-layer', '⤒ 置顶', { cls: 'fk-btn-small fk-btn-ghost', data: { dir: 'top' } }) +
            btn('village-layer', '⤓ 置底', { cls: 'fk-btn-small fk-btn-ghost', data: { dir: 'bottom' } }) +
            btn('village-undo', '↩ 撤销', { cls: 'fk-btn-small fk-btn-ghost', disabled: !ui.villageUndoStack.length }) +
            '</div>'
          : '<p class="fk-note">点屋里的家具选中，再从下方仓库摆放新家具。</p>') +
        '<div class="fk-toolbar">' +
        btn('village-sort', '🔢 自动排序', { cls: 'fk-btn-small fk-btn-ghost' }) +
        btn('village-save', '💾 保存布置', { cls: 'fk-btn-small fk-btn-primary' }) +
        '</div>');

      const warehouse = META.CATALOG.filter((item) => (p.furnitureCounts[item.id] || 0) > 0);
      body += card('📦 家具仓库',
        warehouse.length
          ? '<div class="fk-warehouse">' + warehouse.map((item) => {
            const used = p.home.layouts.reduce((sum, placed) => sum
              + placed.filter((id) => id === item.id).length, 0);
            const free = (p.furnitureCounts[item.id] || 0) - used;
            return '<div class="fk-warehouse-row"><span class="fk-warehouse-emoji fk-rarity-bg-' + item.t + '">' +
              (item.rug ? '🧶' : FURN_EMOJI[item.type] || '🪑') + '</span>' +
              '<span><b>' + esc(item.name) + '</b><small>' + esc(META.RANKS[item.t]) + ' · 可用 ' + free + ' / ' + p.furnitureCounts[item.id] + '</small></span>' +
              btn('village-add', '摆放', {
                cls: 'fk-btn-small fk-btn-warm', data: { id: item.id },
                disabled: free <= 0 || layout.length >= 16, label: '摆放' + item.name,
              }) + '</div>';
          }).join('') + '</div>'
          : '<p class="fk-note">仓库还是空的，去家具抽卡或邮箱领一件吧。</p>' +
            '<div class="fk-actions">' + btn('open', '🛋 家具抽卡', { cls: 'fk-btn-warm', data: { panel: 'furniture' } }) + '</div>');
    }
    return {
      title: name,
      html: frame(name, roomLevel(p, home), body),
    };
  }

  // ---------------------------- 9. medals --------------------------------

  function medalClaimableSum(profile, stats) {
    return META.MEDALS.reduce((sum, medal) => {
      if (!profile.medalsClaimed[medal.id] && META.medalProgress(profile, medal, stats) >= medal.goal) {
        return sum + medal.prize;
      }
      return sum;
    }, 0);
  }

  function isHomeMedal(medal) {
    return medal.key.startsWith('nest') || medal.id === 326
      || (medal.id >= 332 && medal.id <= 352);
  }

  function buildMedals() {
    const p = ctx.getProfile();
    if (!p.best[19]) {
      return {
        title: '成就册',
        html: frame('成就册', '第 20 关解锁',
          card('🔒 还没到的时候',
            '<p class="fk-p">通过第 20 关解锁成就册，共 ' + META.MEDALS.length + ' 项铜 / 银 / 金 / 彩色徽章等待领取。</p>' +
            '<p class="fk-note">当前已解锁 ' + p.unlocked + ' / 20 关。</p>' +
            '<div class="fk-actions">' + btn('open', '🗺 去选关日历', { cls: 'fk-btn-primary', data: { panel: 'map' } }) + '</div>')),
      };
    }
    const stats = META.computedStats(p);
    const summary = META.medalSummary(p, stats);
    const pinned = META.medalById(p.pinMedal);
    let body = '<div class="fk-summary">' +
      '<span>已领取 <b>' + summary.claimed + '</b> / ' + summary.total + '</span>' +
      '<span>可领取 <b>' + summary.claimable + '</b></span>' +
      '<span>佩戴 <b>' + (pinned ? esc(pinned.name) : '无') + '</b></span>' +
      (summary.claimable
        ? btn('medals-claim-all', '一键领取 🪙 +' + medalClaimableSum(p, stats), { cls: 'fk-btn-small fk-btn-primary' })
        : '') +
      '</div>';
    body += '<div class="fk-filter-label">档位</div><div class="fk-tabs">' +
      [{ t: -1, name: '全部' }].concat(META.MEDAL_TIERS.map((name, t) => ({ t: t, name: name }))).map((t) =>
        btn('medals-tier', t.name, { cls: 'fk-tab' + (ui.medalsTier === t.t ? ' on' : ''), data: { tier: t.t } })
      ).join('') + '</div>';
    body += '<div class="fk-tabs">' +
      [['all', '全部'], ['claimed', '已获得'], ['locked', '未完成'], ['claimable', '待领 ' + summary.claimable], ['home', '家园'], ['new', '上新']].map((s) =>
        btn('medals-state', s[1], { cls: 'fk-tab' + (ui.medalsState === s[0] ? ' on' : ''), data: { state: s[0] } })
      ).join('') + '</div>';

    const list = META.MEDALS.filter((medal) => {
      if (ui.medalsTier >= 0 && medal.t !== ui.medalsTier) return false;
      const progress = META.medalProgress(p, medal, stats);
      const claimed = !!p.medalsClaimed[medal.id];
      if (ui.medalsState === 'claimable' && (claimed || progress < medal.goal)) return false;
      if (ui.medalsState === 'claimed' && !claimed) return false;
      if (ui.medalsState === 'locked' && (claimed || progress >= medal.goal)) return false;
      if (ui.medalsState === 'home' && !isHomeMedal(medal)) return false;
      if (ui.medalsState === 'new' && medal.id <= 252) return false;
      return true;
    });
    const medalOrder = (medal) => {
      const claimed = !!p.medalsClaimed[medal.id];
      const ready = !claimed && META.medalProgress(p, medal, stats) >= medal.goal;
      return ready ? -4 : claimed ? -2 : 0;
    };
    list.sort((a, b) => medalOrder(a) - medalOrder(b) || a.id - b.id);

    body += '<div class="fk-medal-list">' + list.map((medal) => {
      const progress = META.medalProgress(p, medal, stats);
      const claimed = !!p.medalsClaimed[medal.id];
      const ready = !claimed && progress >= medal.goal;
      const ratio = Math.min(100, Math.round((progress / Math.max(1, medal.goal)) * 100));
      return '<div class="fk-medal ' + (claimed ? 'claimed' : ready ? 'ready' : '') + '" data-medal-id="' + medal.id + '">' +
        '<span class="fk-medal-icon fk-medal-tier-' + medal.t + '">' + ['🥉', '🥈', '🥇', '🌈'][medal.t] + '</span>' +
        '<div class="fk-medal-main"><div class="fk-medal-head"><b>' + esc(medal.name) + '</b>' +
        '<span class="fk-medal-prize">🪙 ' + medal.prize + '</span></div>' +
        (medal.desc ? '<small>' + esc(medal.desc) + '</small>' : '') +
        '<div class="fk-progress"><i style="width:' + ratio + '%"></i></div>' +
        '<small>' + Math.min(progress, medal.goal) + ' / ' + medal.goal +
        (p.pinMedal === medal.id ? ' · 📌 佩戴中' : '') + '</small></div>' +
        (ready
          ? btn('medal-claim', '领取', { cls: 'fk-btn-small fk-btn-primary', data: { id: medal.id }, label: '领取成就 ' + medal.name + ' 奖励' })
          : claimed
            ? btn('medal-pin', p.pinMedal === medal.id ? '已佩戴' : '佩戴', {
              cls: 'fk-btn-small fk-btn-ghost', data: { id: medal.id }, label: '佩戴徽章 ' + medal.name,
            })
            : '<span class="fk-medal-lock">未达成</span>') +
        '</div>';
    }).join('') + '</div>';
    if (!list.length) body += '<p class="fk-note">这个筛选下暂无成就。</p>';
    return {
      title: '成就册',
      html: frame('成就册', META.MEDALS.length + ' 项 · 铜 / 银 / 金 / 彩色', body),
    };
  }

  // Update only the live data. Keep the sheet, scroller, filter controls and
  // unchanged cards (including a focused claim button) in the document.
  function refreshMedals() {
    const list = boundSheet.querySelector('.fk-medal-list');
    if (!list) return; // locked book or a different dialog using the sheet
    const scroller = list.closest('.fk-scroll');
    const top = scroller.scrollTop;
    const view = document.createElement('div');
    view.innerHTML = buildMedals().html;
    const summary = scroller.querySelector('.fk-summary');
    const nextSummary = view.querySelector('.fk-summary');
    if (!summary.isEqualNode(nextSummary)) {
      const oldButton = summary.querySelector('button');
      const newButton = nextSummary.querySelector('button');
      if (oldButton && newButton) {
        oldButton.textContent = newButton.textContent;
        oldButton.setAttribute('aria-label', newButton.getAttribute('aria-label'));
        summary.querySelector('span:nth-child(2) b').textContent = nextSummary.querySelector('span:nth-child(2) b').textContent;
      } else summary.replaceWith(nextSummary);
    }
    const filter = '[data-act="medals-state"][data-state="claimable"]';
    const tab = scroller.querySelector(filter);
    tab.textContent = view.querySelector(filter).textContent;
    tab.setAttribute('aria-label', tab.textContent);

    const cards = new Map(Array.from(list.children, card => [card.dataset.medalId, card]));
    const nextList = view.querySelector('.fk-medal-list');
    let cursor = list.firstElementChild;
    for (const card of Array.from(nextList.children)) {
      const old = cards.get(card.dataset.medalId);
      cards.delete(card.dataset.medalId);
      if (old && old.isEqualNode(card)) {
        cursor = old.nextElementSibling;
      } else {
        if (old === cursor) cursor = old.nextElementSibling;
        old?.remove();
        list.insertBefore(card, cursor);
      }
    }
    for (const old of cards.values()) old.remove();
    list.nextElementSibling?.remove();
    if (nextList.nextElementSibling) list.after(nextList.nextElementSibling);
    scroller.scrollTop = top;
  }

  // ---------------------------- 10. settings -----------------------------

  function bytesToB64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 1) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }

  function b64ToBytes(str) {
    const s = atob(str);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i += 1) out[i] = s.charCodeAt(i);
    return out;
  }

  function xorCrypt(bytes, pass) {
    const enc = new TextEncoder();
    const key = enc.encode(pass || 'forest');
    const out = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i += 1) out[i] = bytes[i] ^ key[i % key.length];
    return out;
  }

  async function deriveKey(pass, salt) {
    const enc = new TextEncoder();
    const base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: salt, iterations: 60000, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
    );
  }

  async function encryptSave(profile, pass) {
    const payload = new TextEncoder().encode(JSON.stringify(profile));
    if (root.crypto && root.crypto.subtle) {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const key = await deriveKey(pass, salt);
      const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, payload);
      return 'FK1.' + bytesToB64(salt) + '.' + bytesToB64(iv) + '.' + bytesToB64(new Uint8Array(cipher));
    }
    return 'FK0.' + bytesToB64(xorCrypt(payload, pass));
  }

  async function decryptSave(text, pass) {
    const parts = String(text || '').trim().split('.');
    const enc = new TextEncoder();
    let plain;
    if (parts[0] === 'FK1' && root.crypto && root.crypto.subtle && parts.length === 4) {
      const salt = b64ToBytes(parts[1]);
      const iv = b64ToBytes(parts[2]);
      const cipher = b64ToBytes(parts[3]);
      const key = await deriveKey(pass, salt);
      plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, cipher));
    } else if (parts[0] === 'FK0' && parts.length === 2) {
      plain = xorCrypt(b64ToBytes(parts[1]), pass);
    } else {
      throw new Error('存档格式不对');
    }
    return JSON.parse(new TextDecoder().decode(plain));
  }

  function dailyButtonState(profile, now) {
    const ready = META.loginGiftAvailable?.(profile, now);
    return {
      label: ready ? '领取 2000 金币' : '今天已领取',
      cls: 'fk-btn-small ' + (ready ? 'fk-btn-primary' : 'fk-btn-ghost'),
      disabled: !ready,
    };
  }

  // A full render replaces the form, losing focus, selection and in-progress edits.
  function refreshDailySettings(now) {
    if (ui.name !== 'settings' || !document.getElementById('dialog')?.hasAttribute('open')) return;
    const button = boundSheet?.querySelector('[data-act="settings-daily"]');
    if (!button) return;
    const p = ctx.getProfile();
    const daily = dailyButtonState(p, now);
    button.textContent = daily.label;
    button.setAttribute('aria-label', daily.label);
    button.className = 'fk-btn ' + daily.cls;
    button.disabled = daily.disabled;
    refreshWallet(p);
  }

  function refreshWallet(p) {
    const chip = boundSheet?.querySelector('.fk-chip-coin');
    if (!chip) return;
    chip.setAttribute('aria-label', '金币 ' + p.coins);
    chip.querySelector('[data-fk-coins]').textContent = p.coins;
  }

  function buildSettings() {
    const p = ctx.getProfile();
    const news = readStore(NEWS_KEY, false);
    const s = p.settings || { sfx: true, music: true, volume: 40 };
    const mails = META.mailSummary ? META.mailSummary(p, Date.now()) : { unclaimed: 0, unread: 0 };
    const daily = dailyButtonState(p);
    const giftBoxes = META.giftBoxState ? META.giftBoxState(p) : [];
    const giftLeft = giftBoxes.filter((box) => !box.claimed).length;
    let body = card('🔊 声音',
      '<div class="fk-setting-row"><span>音效开关</span>' +
      btn('settings-toggle', s.sfx ? '开' : '关', { cls: 'fk-btn-small ' + (s.sfx ? 'fk-btn-primary' : 'fk-btn-ghost'), data: { key: 'sfx' } }) + '</div>' +
      '<div class="fk-setting-row"><span>音乐开关</span>' +
      btn('settings-toggle', s.music ? '开' : '关', { cls: 'fk-btn-small ' + (s.music ? 'fk-btn-primary' : 'fk-btn-ghost'), data: { key: 'music' } }) + '</div>' +
      '<label class="fk-range-label">音乐音量 <span id="fkVolLabel">' + s.volume + '%</span>' +
      '<input type="range" class="fk-range" min="0" max="100" step="5" value="' + s.volume + '"' +
      ' data-act="settings-volume" aria-label="音乐音量"></label>');

    body += card('🎵 云朵点唱机（仅本地曲目提示）',
      '<div class="fk-bgm-list">' + META.BGM.map((track, i) =>
        '<div class="fk-bgm-row"><span>🎶 <b>' + esc(track.title) + '</b><small>' + track.seconds + ' 秒 · 离线曲目</small></span>' +
        btn('settings-bgm', '本地提示', { cls: 'fk-btn-small fk-btn-ghost', data: { i: i }, label: '查看曲目 ' + track.title + ' 的本地提示' }) +
        '</div>'
      ).join('') + '</div><p class="fk-note">离线版不含音频文件，只保留曲目清单与提示。</p>');

    body += card('🧭 快捷入口',
      '<div class="fk-link-grid">' +
      btn('open', '📜 重看玩法', { cls: 'fk-btn-ghost', data: { panel: 'rules' } }) +
      btn('open', '📖 云朵食谱', { cls: 'fk-btn-ghost', data: { panel: 'book' } }) +
      btn('open', '🏅 成就册', { cls: 'fk-btn-ghost', data: { panel: 'medals' } }) +
      btn('open', '📷 宴会相册', { cls: 'fk-btn-ghost', data: { panel: 'album' } }) +
      btn('open', '✉️ 食堂邮箱' + (mails.unclaimed ? ' · ' + mails.unclaimed + ' 封待领' : (mails.unread ? ' · ' + mails.unread + ' 封未读' : '')), { cls: 'fk-btn-ghost', data: { panel: 'mail' } }) +
      btn('open', '🎁 兑换码', { cls: 'fk-btn-ghost', data: { panel: 'gift' } }) +
      '</div>');

    body += card('🎁 每日与限时好礼',
      '<div class="fk-setting-row"><span>每日登录礼 <b>2000</b> 金币</span>' +
      btn('settings-daily', daily.label, daily) + '</div>' +
      '<div class="fk-setting-row"><span>限时四套 SSR 礼盒' + (giftLeft ? '（还有 ' + giftLeft + ' 套可领）' : '（已全部领取）') + '</span>' +
      btn('settings-limited-gift', giftLeft ? '打开礼盒' : '已全部领取', {
        cls: 'fk-btn-small ' + (giftLeft ? 'fk-btn-warm' : 'fk-btn-ghost'),
        disabled: !giftLeft,
      }) + '</div>' +
      '<p class="fk-note">每日登录礼按 UTC+8 每天一次，与每日 300 金币及在线 10 分钟 500 金币互不影响。</p>');

    body += card('💾 存档导出 / 导入',
      '<p class="fk-p">设置密码后可导出加密存档字符串；导入会覆盖本机进度，请留好备份。</p>' +
      '<input class="fk-input" type="password" placeholder="存档密码" data-act="settings-pass" value="' + esc(ui.fields.pass) + '" aria-label="存档密码">' +
      '<div class="fk-actions">' +
      btn('settings-export', '导出加密存档', { cls: 'fk-btn-small fk-btn-warm' }) +
      btn('settings-copy', '复制存档', { cls: 'fk-btn-small fk-btn-ghost' }) +
      '</div>' +
      '<textarea class="fk-textarea" rows="3" placeholder="把加密存档粘贴到这里" data-act="settings-import-text" aria-label="加密存档文本">' + esc(ui.fields.importText) + '</textarea>' +
      '<div class="fk-actions">' + btn('settings-import', '导入存档', { cls: 'fk-btn-small fk-btn-primary' }) + '</div>');

    body += card('🗂 本机备份与开关',
      '<div class="fk-setting-row"><span>全服喜报本地开关</span>' +
      btn('settings-news', news ? '开' : '关', { cls: 'fk-btn-small ' + (news ? 'fk-btn-primary' : 'fk-btn-ghost') }) + '</div>' +
      '<div class="fk-actions">' +
      btn('settings-backup', '📦 保存本机备份', { cls: 'fk-btn-small fk-btn-ghost' }) +
      btn('settings-restore', '♻️ 恢复本机备份', { cls: 'fk-btn-small fk-btn-ghost' }) +
      '</div>');

    body += card('🔄 重新开始',
      '<p class="fk-p">清空本机金币、关卡、抽卡、衣橱、家园与成就进度，回到第 1 关。</p>' +
      (ui.settingsConfirm
        ? '<div class="fk-actions">' +
          btn('settings-reset', '确认清空并重新开始', { cls: 'fk-btn-small fk-btn-danger', data: { yes: 1 } }) +
          btn('settings-reset', '再想想', { cls: 'fk-btn-small fk-btn-ghost', data: { yes: 0 } }) +
          '</div>'
        : btn('settings-reset', '重新开始', { cls: 'fk-btn-small fk-btn-ghost' })));

    return {
      title: '暂停与设置',
      html: frame('暂停与设置', '纯离线存档 · 无联网请求', body),
    };
  }

  // ---------------------------- 11. mail ---------------------------------

  function buildMail() {
    const p = ctx.getProfile();
    const mails = META.collectMails(p, Date.now());
    const left = mails.filter((m) => !m.claimed).length;
    const unread = mails.filter((m) => !m.read).length;
    let body = '<div class="fk-summary"><span>未领礼物 <b>' + left + '</b> / ' + mails.length + '</span><span>未读 <b>' + unread + '</b></span></div>';
    body += '<div class="fk-mail-list">' + mails.map((m) => {
      const got = m.claimed;
      return '<div class="fk-mail ' + (got ? 'claimed' : '') + '">' +
        '<div class="fk-mail-icon">' + m.icon + '</div>' +
        '<div class="fk-mail-info"><b>' + esc(m.title) + '</b><small>来自 ' + esc(m.from) + '</small>' +
        '<p>' + esc(m.body) + '</p><small>礼物：' + esc(grantRewardPreview(m.reward)) + '</small></div>' +
        (got
          ? '<span class="fk-tag-done">已领取</span>'
          : btn('mail-claim', '领取', { cls: 'fk-btn-small fk-btn-primary', data: { id: m.id }, label: '领取 ' + m.title + ' 的礼物' })) +
        '</div>';
    }).join('') + '</div>';
    if (left) body += '<div class="fk-actions">' + btn('mail-all', '一键领取全部', { cls: 'fk-btn-warm' }) + '</div>';
    return {
      title: '食堂邮箱',
      html: frame('食堂邮箱', '本地动态收件箱 · 进度信 / 每日信 · 每封限领一次', body),
    };
  }

  function grantRewardPreview(reward) {
    const parts = [];
    if (reward.coins) parts.push('🪙 ' + reward.coins + ' 金币');
    if (reward.diamonds) parts.push('💎 ' + reward.diamonds + ' 钻石');
    if (reward.outfit) parts.push('👗 随机新造型');
    if (reward.furniture) parts.push('🪑 随机新家具');
    return parts.join('、');
  }

  // ---------------------------- 12. gift ---------------------------------

  function buildGift() {
    const p = ctx.getProfile();
    const used = p.redeemed || [];
    let body = card('🎁 输入兑换码',
      '<input class="fk-input" type="text" placeholder="例如 WELCOME" data-act="gift-input" value="' + esc(ui.fields.gift) + '" aria-label="离线兑换码">' +
      '<div class="fk-actions">' + btn('gift-redeem', '立即兑换', { cls: 'fk-btn-primary' }) + '</div>' +
      '<p class="fk-note">离线内置兑换码，不联网，每个码只能使用一次。</p>');
    body += card('📋 本地可用兑换码',
      '<div class="fk-code-list">' + Object.keys(CODES).map((code) =>
        '<div class="fk-code-row"><div><b>' + esc(code) + '</b><small>' + esc(CODES[code].label) + ' · ' +
        esc(grantRewardPreview(CODES[code].reward)) + '</small></div>' +
        (used.includes(code)
          ? '<span class="fk-tag-done">已兑换</span>'
          : btn('gift-fill', '填入', { cls: 'fk-btn-small fk-btn-ghost', data: { code: code }, label: '填入兑换码 ' + code })) +
        '</div>'
      ).join('') + '</div>');
    return {
      title: '离线兑换码',
      html: frame('离线兑换码', '内置本地码 · 一次性领取', body),
    };
  }

  // ---------------------------- 13. album --------------------------------

  function buildAlbum() {
    const p = ctx.getProfile();
    const count = banquetCount(p);
    const entries = Object.keys(p.banquets)
      .map((key) => ({ index: Number(key), score: p.banquets[key].score }))
      .filter((e) => Number.isInteger(e.index) && e.index >= 0 && e.index < count && e.score > 0)
      .sort((a, b) => b.score - a.score);
    let body = '<div class="fk-summary"><span>已参加 <b>' + entries.length + '</b> / ' + count + ' 场宴会</span></div>';
    if (!entries.length) {
      body += card('📷 相册还是空的',
        '<p class="fk-p">每 ' + META.SEGMENT_SIZE + ' 关解锁一场云朵茶会。参加后，这里会留下最佳成绩和花絮。</p>' +
        '<div class="fk-actions">' + btn('open', '🎉 去云朵茶会', { cls: 'fk-btn-primary', data: { panel: 'banquet' } }) + '</div>');
    } else {
      body += entries.map((e) => {
        const info = RULES.banquet(e.index);
        const record = p.banquets[e.index];
        const replay = record.wear && record.votes?.length === 3;
        return card('第 ' + (e.index + 1) + ' 场 · ' + esc(info[0]),
          photoScene(info[1], record.wear || p.wear) +
          (!record.wear ? '<p class="fk-note">旧档没有合影，暂用当前穿搭展示。</p>' : '') +
          '<p class="fk-p">' + esc(info[2]) + ' · 主题：' + esc(META.THEMES[info[1]]) + '</p>' +
          '<p class="fk-p">最佳成绩 <b>' + e.score + '</b> 分' +
          (e.score === 1000 ? ' · 🌟 完美搭配' : '') + '</p>' +
          '<p class="fk-quote">花絮：「' + esc(info[3]) + '」</p>' +
          (replay && ui.albumVotes === e.index ? '<p class="fk-p" role="status">' + record.votes.map((v, j) =>
            esc(META.JUDGES[j].name) + ' ' + v + ' 分').join(' · ') + '</p>' : '') +
          '<div class="fk-actions">' +
          (replay ? btn('album-votes', '回看举牌', { cls: 'fk-btn-small fk-btn-warm', data: { index: e.index } }) : '') +
          btn('open', '🎉 回到这场宴会', { cls: 'fk-btn-small fk-btn-ghost', data: { panel: 'banquet', arg: e.index } }) +
          '</div>');
        }).join('');
    }
    if (Array.isArray(p.juryClips) && p.juryClips.length) {
      body += card('🎬 宴会花絮 · 超级隐藏纪念',
        '<div class="fk-medal-list">' + p.juryClips.map((clip) => {
          const look = META.OUTFIT_BY_ID[clip.code];
          return '<div class="fk-medal"><div class="fk-medal-main"><div class="fk-medal-head"><b>' +
            esc(look ? look.name : '超级隐藏') + '</b><span class="fk-medal-prize">' + esc(look ? look.characterName : '') + '</span></div>' +
            '<small>评委 ' + clip.votes.map(esc).join(' / ') + ' 分</small></div></div>';
        }).join('') + '</div><p class="fk-note">实际穿过的超级隐藏款只收录一次；低分重赛也会保留。</p>');
    }
    return {
      title: '宴会相册',
      html: frame('宴会相册', '最佳合影 · 历史成绩', body),
    };
  }

  const BUILDERS = {
    rules: buildRules,
    map: buildMap,
    book: buildBook,
    gacha: buildGacha,
    furniture: buildFurniture,
    closet: buildCloset,
    banquet: buildBanquet,
    village: buildVillage,
    medals: buildMedals,
    settings: buildSettings,
    mail: buildMail,
    gift: buildGift,
    album: buildAlbum,
  };

  // ---------------------------- event delegation -------------------------

  function openPanel(panel, arg) {
    const resolved = panel === 'banquet' && arg != null ? Number(arg) : arg;
    open(panel, resolved);
  }

  function banquetAuto(profile, index) {
    const plan = META.autoBanquetPlan(profile, index);
    if (!plan) return 0;
    const previous = Array.isArray(profile.plans && profile.plans[index]) ? profile.plans[index] : profile.wear;
    profile.plans = profile.plans || {};
    profile.plans[index] = plan.slice();
    return plan.filter((slot, n) => slot !== previous[n]).length;
  }

  function permuteLayout(profile, home, order) {
    const layout = profile.home.layouts[home];
    const oldStyles = layout.map((_, i) => Object.assign({}, styleFor(home, i)));
    const next = order.map((oldIdx) => layout[oldIdx]);
    for (let i = 0; i < layout.length; i += 1) layout[i] = next[i];
    decorData[home] = {};
    order.forEach((oldIdx, newIdx) => { decorData[home][newIdx] = oldStyles[oldIdx]; });
    ui.villageUndoStack = [];
    ui.villageUndo = false;
    saveDecor();
  }

  function pinLayerStyles(profile, home) {
    const layout = profile.home.layouts[home] || [];
    layout.forEach((_, index) => {
      const st = styleFor(home, index);
      // The last DOM item is the front-most one, as is the highest layer31.
      st.l = index + 1;
      setStyle(home, index, st);
    });
    saveDecor();
  }

  async function onSheetClick(e) {
    if (suspended) return;
    const target = e.target.closest('[data-act]');
    if (!target || target.disabled) return;
    const act = target.dataset.act;
    if (ui.suppressClick) {
      ui.suppressClick = false;
      if (act !== 'close') return;
    }
    const profile = ctx.getProfile();
    const d = target.dataset;
    const tx = beginTx(profile);
    try {

    switch (act) {
      case 'close':
        ctx.closeDialog();
        return;

      case 'open':
        if (d.panel === 'closet' && ui.name === 'banquet' && profile.plans && profile.plans[ui.banquetIndex]) {
          delete profile.plans[ui.banquetIndex];
          ctx.save();
        }
        openPanel(d.panel, d.arg);
        return;

      case 'rules-tab':
        ui.rulesTab = d.tab;
        render(true);
        return;

      case 'map-seg':
        ui.mapSeg = Number(d.seg);
        render(true);
        return;

      case 'map-level': {
        const index = Number(d.index);
        if (index >= profile.unlocked) { ctx.toast('先通关前面的关卡'); return; }
        // startLevel closes the dialog on success. A pending banquet replaces it
        // in place; a premature history.back() would dismiss that new dialog.
        ctx.startLevel(index);
        return;
      }

      case 'gacha-draw': {
        if (hasPendingDraw()) {
          ctx.toast('请先翻开当前手牌再继续抽卡');
          return;
        }
        const res = META.rollOutfits(profile, Number(d.count));
        if (!res.ok) { ctx.toast('金币不够啦'); return; }
        stopSlowFlip();
        ui.revealLog = res.results.length === 10 ? { opened: [] } : null;
        ui.gachaResult = res.results;
        ui.gachaRevealed = res.results.map(() => false);
        if (KGACHA) KGACHA.saveEntry('outfit', res.results);
        if (KNEWS && typeof KNEWS.onDraw === 'function') {
          const newsItems = KNEWS.onDraw(res.results, { kind: 'outfit' });
          if (KEXTRAS && typeof KEXTRAS.showNews === 'function' && newsItems && newsItems.length) {
            newsItems.forEach((item) => {
              const text = item && (item.text || item.message) ? (item.text || item.message) : '';
              if (text) KEXTRAS.showNews(text);
            });
          }
        }
        commit('抽到 ' + res.results.length + ' 件造型，点卡片翻牌');
        return;
      }
      case 'gacha-flip':
        flipOutfit(Number(d.i), false, target);
        return;
      case 'gacha-slow':
      case 'gacha-resume':
      case 'gacha-pause':
        setSlowFlip(act !== 'gacha-pause');
        return;

      case 'furn-draw': {
        if (hasPendingDraw()) {
          ctx.toast('请先翻开当前手牌再继续抽卡');
          return;
        }
        const res = META.rollFurniture(profile, Number(d.count));
        if (!res.ok) { ctx.toast('金币不够啦'); return; }
        ui.furnResult = res.results;
        ui.furnRevealed = res.results.map(() => false);
        if (KGACHA) KGACHA.saveEntry('furniture', res.results);
        if (KNEWS && typeof KNEWS.onDraw === 'function') {
          const newsItems = KNEWS.onDraw(res.results, { kind: 'furniture' });
          if (KEXTRAS && typeof KEXTRAS.showNews === 'function' && newsItems && newsItems.length) {
            newsItems.forEach((item) => {
              const text = item && (item.text || item.message) ? (item.text || item.message) : '';
              if (text) KEXTRAS.showNews(text);
            });
          }
        }
        commit('抽到 ' + res.results.length + ' 件家具，点卡片翻牌');
        return;
      }
      case 'furn-flip': {
        const fi = Number(d.i);
        if (ui.furnRevealed[fi]) return;
        if (KGACHA) {
          const fRes = KGACHA.revealEntry('furniture', fi);
          if (fRes && fRes.entry && Array.isArray(fRes.entry.revealed)) ui.furnRevealed = fRes.entry.revealed.slice();
          else ui.furnRevealed[fi] = true;
        } else {
          ui.furnRevealed[fi] = true;
        }
        target.classList.add('flipped');
        return;
      }
      case 'furn-filter':
        ui.furnFilter = d.tier === 'all' ? 'all' : Number(d.tier);
        render(true);
        return;
      case 'furn-detail':
        ui.furnDetail = Number(d.id);
        render(true);
        return;
      case 'furn-visit': {
        const home = Number(d.home);
        const item = META.CATALOG[ui.furnDetail];
        if (!item || item.id !== Number(d.id) || !profile.furnitureCounts[item.id] ||
            homeOwnerType(item.type) !== home || !profile.home.lots[home]) return;
        ui.name = 'village';
        ui.arg = null;
        ui.villageHome = home;
        ui.villageDecor = false;
        ui.villageSelected = -1;
        ui.talk = null;
        gardenAction({ op: 'open' });
        gardenAction({ op: 'enter', n: home, fromBook: true });
        render(false);
        return;
      }

      case 'closet-char':
        ui.closetChar = Number(d.char);
        render(true);
        return;
      case 'closet-theme':
        ui.closetTheme = Number(d.theme);
        render(true);
        return;
      case 'closet-own':
        ui.closetOwn = d.own;
        render(true);
        return;
      case 'closet-best': {
        // Select on a copy, then use the local equip API for wear history and counters.
        const choice = { owned: profile.owned, pieces: profile.pieces, wear: profile.wear.slice() };
        RULES.equipBest(choice);
        const changed = META.equipSelection(profile, choice.wear);
        if (!changed) { ctx.toast('大家已经穿着最稀有的造型啦'); return; }
        ui.tried46 = [];
        ui.portrait46 = null;
        getMedalRules().home46('change', { auto46: changed });
        commit('已给 ' + changed + ' 位伙伴换装');
        return;
      }
      case 'closet-art': {
        const look = META.OUTFIT_BY_ID[Number(d.id)];
        if (!look || look.rarity < 2 || !META.ownsOutfit(profile, look.id)) return;
        ui.portrait46 = look.id;
        ui.viewingArt = true;
        render(false);
        return;
      }
      case 'closet-art-back':
        ui.viewingArt = false;
        render(false);
        return;
      case 'closet-art-wear':
      case 'closet-equip': {
        const preview = act === 'closet-art-wear' ? META.OUTFIT_BY_ID[ui.portrait46] : null;
        if (act === 'closet-art-wear' && (!ui.viewingArt || !preview)) return;
        const n = preview ? preview.n : Number(d.n);
        const slot = preview ? preview.x : Number(d.x);
        const before = profile.wear[n];
        if (slot === before) return;
        const res = META.equipOutfit(profile, n, slot);
        if (!res.ok) { ctx.toast('还没抽到这件衣服，先去抽卡吧'); return; }
        getMedalRules().home46('change', { back46: ui.tried46[n] === slot, art46: ui.portrait46 === res.id });
        ui.tried46[n] = before;
        ui.portrait46 = null;
        ui.viewingArt = false;
        commit('已换上 ' + META.OUTFIT_BY_ID[res.id].name, !preview);
        return;
      }

      case 'album-votes': {
        const index = Number(d.index);
        const record = profile.banquets[index];
        if (ui.name !== 'album' || !record?.score || !record.wear || record.votes?.length !== 3 ||
            !RULES.evaluate({ owned: profile.owned, parties: profile.banquets }, index, record.wear)) return;
        ui.albumVotes = index;
        const rules = getMedalRules();
        rules.home46('replay46');
        rules.album46(index);
        commit();
        return;
      }
      case 'banquet-select':
        if (!META.banquetUnlocked(profile, Number(d.index))) return;
        ui.banquetIndex = Number(d.index);
        ui.banquetOpen = true;
        ui.banquetResult = null;
        render(true);
        return;
      case 'banquet-closet':
        if (profile.plans && profile.plans[ui.banquetIndex]) {
          delete profile.plans[ui.banquetIndex];
          ctx.save();
        }
        open('closet');
        return;
      case 'banquet-back':
        ui.banquetOpen = false;
        ui.banquetResult = null;
        render(true);
        return;
      case 'banquet-auto': {
        const changed = banquetAuto(profile, ui.banquetIndex);
        ui.banquetResult = null;
        commit(changed ? '已按评分推荐 ' + changed + ' 件搭配，入场后生效' : '当前已是评分最高的已拥有搭配');
        return;
      }
      case 'banquet-go': {
        if (!ui.banquetOpen || !META.banquetUnlocked(profile, ui.banquetIndex)) return;
        const res = META.applyBanquet(profile, ui.banquetIndex);
        ui.banquetResult = { ...res, wear: profile.wear.slice() };
        commit('宴会结算：' + res.rating + ' 分，获得 ' + res.pay + ' 金币');
        return;
      }

      case 'village-home':
        ui.villageHome = Number(d.home);
        ui.villageDecor = false;
        ui.villageSelected = -1;
        ui.talk = null;
        gardenAction({ op: 'enter', n: ui.villageHome });
        render(true);
        return;
      case 'village-gather':
        ui.villageGathered = true;
        gardenAction({ op: 'gather' });
        commit('四小只集合啦');
        return;
      case 'village-greet': {
        if (!ui.villageGathered) return;
        const n = Number(d.n);
        const lines = TALK.owner;
        const line = n === 0 ? ui.talkCount % 3 : 0;
        gardenAction({ op: 'hi', n: n, line: line });
        ui.talk = CHAR_NAMES[n] + '：' + lines[n === 0 ? line : n];
        ui.talkCount += 1;
        render(true);
        return;
      }
      case 'spirit-open': {
        if (!KSPIRITUI) { ctx.toast('精灵奖励关界面未加载'); return; }
        const inv = KSPIRIT && typeof KSPIRIT.inviteCount === 'function' ? KSPIRIT.inviteCount(profile.spirit) : 0;
        const hasReceipt = !!(profile.spirit && profile.spirit.receipt);
        if (!inv && !hasReceipt) { ctx.toast('还没有精灵邀请，通过第 100 关会收到哦'); return; }
        KSPIRITUI.openInvite({
          profile: profile,
          fromHome: true,
          // The spirit UI credits the profile and acknowledges the receipt before
          // invoking onSave. Never persist a credited but unacknowledged receipt.
          onSave: function () {
            const saved = ctx.save();
            if (saved !== false && ctx.refresh) ctx.refresh();
            return saved;
          },
          onClose: function () { ctx.save(); if (ctx.refresh) ctx.refresh(); render(true); },
        });
        return;
      }
      case 'village-back':
        ui.villageDark[ui.villageHome] = false;
        ui.villageUndoStack = [];
        ui.villageUndo = false;
        ui.villageHome = -1;
        ui.villageDecor = false;
        ui.talk = null;
        render(true);
        return;
      case 'village-build': {
        const home = Number(d.home);
        const res = META.startBuild(profile, home, Date.now());
        if (!res.ok) {
          ctx.toast(res.error === 'diamonds' ? '钻石不够啦，还差 ' + (res.cost - profile.diamonds) : '暂时不能建造');
          return;
        }
        commit(res.ends ? '开工啦，' + fmtClock(res.ends - Date.now()) + '后完工' : '新小屋建好啦，可以进屋啦');
        return;
      }
      case 'village-decor':
        ui.villageDecor = !ui.villageDecor;
        ui.villageSelected = -1;
        ui.villageUndoStack = [];
        ui.villageUndo = false;
        render(true);
        return;
      case 'village-talk': {
        const lines = TALK[d.who] || TALK.window;
        if (d.who === 'owner') {
          if (ui.villageHome === 0) ui.villageDark[0] = !ui.villageDark[0];
          gardenAction({ op: 'play', n: ui.villageHome });
        } else if (d.who === 'window') {
          gardenAction({ op: 'window', n: ui.villageHome });
        }
        ui.talk = lines[ui.talkCount % lines.length];
        ui.talkCount += 1;
        render(true);
        return;
      }
      case 'village-light':
        if (ui.villageHome !== 0) return;
        ui.villageDark[ui.villageHome] = !ui.villageDark[ui.villageHome];
        gardenAction({ op: 'play', n: ui.villageHome });
        ui.talk = ui.villageDark[ui.villageHome] ? '月牙灯熄灭啦。' : '月牙灯亮起来啦。';
        render(true);
        return;
      case 'village-mail':
        gardenAction({ op: 'mail', n: ui.villageHome });
        ui.talk = ['信箱里传来沙沙的声音。', '漂流瓶里装着一封海底来信。', '纸条上画着一盏小月灯。', '花瓶旁边有一张小纸条。'][ui.villageHome];
        render(true);
        return;
      case 'village-dive':
        if (ui.villageHome !== 1) return;
        ui.villageDived = true;
        gardenAction({ op: 'play', n: ui.villageHome });
        ui.talk = '水面下闪过一颗亮晶晶的小石头。';
        render(true);
        return;
      case 'village-item': {
        const home = ui.villageHome;
        const id = Number(d.id);
        const item = META.CATALOG.find((candidate) => candidate.id === id);
        if (!item) return;
        const preferred = item.type === homeOwnerType(home);
        const reply = preferred ? null : ((ui.villageReplyTurn[home] || 0) % 2);
        if (!preferred) ui.villageReplyTurn[home] = (ui.villageReplyTurn[home] || 0) + 1;
        gardenAction({ op: 'item', n: home, id: id, reply: reply });
        ui.talk = preferred ? '「这件摆件放在这里正合适！」' : (reply ? '「这件我也见过呀。」' : '「咦，这件不是我常用的那一类。」');
        render(true);
        return;
      }
      case 'village-pick':
        ui.villageSelected = Number(d.index);
        render(true);
        return;
      case 'village-add': {
        const home = ui.villageHome;
        const res = META.placeFurniture(profile, home, Number(d.id));
        if (!res.ok) {
          ctx.toast(res.error === 'full' ? '每间小屋最多摆 16 件家具' : '这件家具的件数已经用完啦');
          return;
        }
        ui.villageSelected = profile.home.layouts[home].length - 1;
        ui.villageUndo = false;
        commit('已摆上 ' + (META.CATALOG.find((c) => c.id === Number(d.id)) || {}).name);
        return;
      }
      case 'village-flip': {
        const home = ui.villageHome;
        const sel = ui.villageSelected;
        const st = styleFor(home, sel);
        st.f = !st.f;
        setStyle(home, sel, st);
        saveDecor();
        ui.villageUndo = false;
        render(true);
        return;
      }
      case 'village-remove': {
        const home = ui.villageHome;
        const sel = ui.villageSelected;
        if (!META.removeFurniture(profile, home, sel).ok) return;
        ui.villageUndoStack = [];
        const map = decorData[home] || {};
        for (let i = sel; i < profile.home.layouts[home].length; i += 1) {
          map[i] = map[i + 1] || styleFor(home, i + 1);
        }
        delete map[profile.home.layouts[home].length];
        decorData[home] = map;
        saveDecor();
        ui.villageSelected = -1;
        ui.villageUndo = false;
        commit('已收回家具');
        return;
      }
      case 'village-layer': {
        const home = ui.villageHome;
        const layout = profile.home.layouts[home];
        const sel = ui.villageSelected;
        if (sel < 0 || sel >= layout.length) return;
        const order = layout.map((_, i) => i);
        const dir = d.dir;
        if (dir === 'up' || dir === 'down') {
          const delta = dir === 'up' ? 1 : -1;
          const to = sel + delta;
          if (to < 0 || to >= layout.length) { ctx.toast(dir === 'up' ? '已经在最前层了' : '已经在最后层了'); return; }
          const tmp = order[sel]; order[sel] = order[to]; order[to] = tmp;
        } else if (dir === 'top') {
          order.push(order.splice(sel, 1)[0]);
        } else {
          order.unshift(order.splice(sel, 1)[0]);
        }
        permuteLayout(profile, home, order);
        pinLayerStyles(profile, home);
        ui.villageSelected = order.indexOf(sel);
        commit('图层顺序已调整');
        return;
      }
      case 'village-undo': {
        const last = ui.villageUndoStack.pop();
        if (!last) return;
        setStyle(last.home, last.index, Object.assign({}, last.style));
        saveDecor();
        ui.villageUndo = true;
        ui.villageSelected = last.index;
        render(true);
        return;
      }
      case 'village-sort': {
        const home = ui.villageHome;
        const layout = profile.home.layouts[home];
        const order = layout.map((_, i) => i).sort((a, b) => {
          const x = META.CATALOG.find((c) => c.id === layout[a]);
          const y = META.CATALOG.find((c) => c.id === layout[b]);
          const tx = x ? x.type : 0;
          const ty = y ? y.type : 0;
          if (tx !== ty) return tx - ty;
          if (x && y && x.t !== y.t) return x.t - y.t;
          return layout[a] - layout[b];
        });
        permuteLayout(profile, home, order);
        ui.villageSelected = order.indexOf(ui.villageSelected);
        layout.forEach((_, index) => { decorData[home][index].l = null; });
        saveDecor();
        commit('已自动排序');
        return;
      }
      case 'village-save': {
        const home = ui.villageHome;
        const res = META.saveFurnitureLayout(profile, home);
        if (!res.ok) {
          if (res.error === 'inventory-conflict') {
            ctx.toast('同一件家具仍在其他小屋的已保存布置中，请先到原屋保存收回');
          }
          return;
        }
        saveDecor();
        saveDecorSnapshot(home, profile.home.layouts[home]);
        checkSavedDecor(profile, home);
        homeAction({ saved46: home, undone46: !!ui.villageUndo });
        ui.villageUndo = false;
        ui.villageUndoStack = [];
        commit('布置已保存到本机');
        return;
      }

      case 'medals-tier':
        ui.medalsTier = d.tier === 'all' ? -1 : Number(d.tier);
        render(true);
        return;
      case 'medals-state':
        ui.medalsState = d.state;
        render(true);
        return;
      case 'medal-claim': {
        const res = META.claimMedal(profile, Number(d.id));
        if (!res.ok) { ctx.toast('暂时还不能领取'); return; }
        commit('领取成就奖励 🪙 +' + res.prize);
        return;
      }
      case 'medals-claim-all': {
        let total = 0;
        for (const medal of META.MEDALS) {
          const res = META.claimMedal(profile, medal.id);
          if (res.ok) total += res.prize;
        }
        if (total) commit('一键领取成就奖励 🪙 +' + total);
        return;
      }
      case 'medal-pin': {
        const medal = META.medalById(Number(d.id));
        if (medal && META.pinMedal(profile, medal.id)) {
          commit(profile.pinMedal === medal.id ? '已佩戴徽章 ' + medal.name : '已摘下成就');
        }
        return;
      }

      case 'settings-toggle': {
        const key = d.key;
        const previous = profile.settings[key];
        profile.settings[key] = !previous;
        commit(profile.settings[key] ? '已开启' : '已关闭', true, () => { profile.settings[key] = previous; });
        return;
      }
      case 'settings-bgm':
        ctx.toast('本地提示：《' + META.BGM[Number(d.i)].title + '》· 离线版不含音频文件');
        return;
      case 'settings-export': {
        const pass = (ui.fields.pass || '').trim();
        if (!pass) { ctx.toast('请先填一个存档密码'); return; }
        if (!KSAVE) { ctx.toast('存档模块未加载'); return; }
        try {
          const text = await KSAVE.encryptSave(profile, decorBackup(), pass);
          ui.fields.importText = text;
          const box = document.getElementById('sheet') && document.getElementById('sheet').querySelector('[data-act="settings-import-text"]');
          if (box) box.value = text;
          commit('加密存档已生成，记得复制保存');
        } catch (err) {
          ctx.toast('导出失败：' + err.message);
        }
        return;
      }
      case 'settings-copy': {
        const box = document.getElementById('sheet') && document.getElementById('sheet').querySelector('[data-act="settings-import-text"]');
        const text = box ? box.value : ui.fields.importText;
        if (!text) { ctx.toast('还没有可复制的存档'); return; }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          try {
            await navigator.clipboard.writeText(text);
            ctx.toast('存档已复制');
          } catch (err) {
            if (box) box.select();
            ctx.toast('请手动复制选中的存档文本');
          }
        } else if (box) {
          box.select();
          ctx.toast('请手动复制选中的存档文本');
        }
        return;
      }
      case 'settings-import': {
        const pass = (ui.fields.pass || '').trim();
        if (!pass) { ctx.toast('请先填导出时使用的密码'); return; }
        if (!ui.fields.importText) { ctx.toast('请先粘贴加密存档'); return; }
        if (!KSAVE) { ctx.toast('存档模块未加载'); return; }
        try {
          const dec = await KSAVE.decryptSave(ui.fields.importText, pass);
          if (suspended) return;
          const next = META.normalizeProfile(dec.profile);
          const applied = KSAVE.applyRestore(
            { profile: profile, decor: decorData },
            { profile: next, decor: dec.decor || {}, legacy: dec.legacy, warnings: dec.warnings || [] }
          );
          if (!applied.ok) throw new Error(applied.error && applied.error.message ? applied.error.message : '存档无法恢复');
          Object.keys(profile).forEach((key) => { delete profile[key]; });
          Object.assign(profile, applied.profile);
          restoreDecor(applied.decor);
          const saved = commit('存档导入成功' + (applied.warnings && applied.warnings.length ? '（副本不含家具布置，请留意）' : ''));
          if (saved !== false) ctx.profileReplaced?.();
        } catch (err) {
          ctx.toast('导入失败：' + (err && err.message ? err.message : '密码不对或存档损坏'));
        }
        return;
      }
      case 'settings-backup':
        if (!KSAVE) { ctx.toast('存档模块未加载'); return; }
        if (!writeStore(BACKUP_KEY, KSAVE.createBackup(profile, decorBackup()))) {
          ctx.toast('本机备份保存失败，请检查浏览器存储空间');
          return;
        }
        ctx.toast('本机备份已保存');
        return;
      case 'settings-restore': {
        if (!KSAVE) { ctx.toast('存档模块未加载'); return; }
        try {
          const saved = readStore(BACKUP_KEY, null);
          if (!saved) { ctx.toast('还没有本机备份'); return; }
          const parsed = KSAVE.parseBackup(saved);
          const next = META.normalizeProfile(parsed.profile);
          const applied = KSAVE.applyRestore(
            { profile: profile, decor: decorData },
            { profile: next, decor: parsed.decor || {}, legacy: parsed.legacy, warnings: parsed.warnings || [] }
          );
          if (!applied.ok) throw new Error(applied.error && applied.error.message ? applied.error.message : '本机备份损坏');
          Object.keys(profile).forEach((key) => { delete profile[key]; });
          Object.assign(profile, applied.profile);
          restoreDecor(applied.decor);
          const persisted = commit('已恢复本机备份' + (applied.warnings && applied.warnings.length ? '（旧备份不含家具布置）' : ''));
          if (persisted !== false) ctx.profileReplaced?.();
        } catch (err) {
          ctx.toast('恢复失败：' + (err && err.message ? err.message : '本机备份损坏'));
        }
        return;
      }
      case 'settings-news':
        if (!writeStore(NEWS_KEY, !readStore(NEWS_KEY, false))) {
          if (activeTx) activeTx.failed = true;
          return;
        }
        render(true);
        return;
      case 'settings-daily': {
        if (!KEXTRAS || typeof KEXTRAS.openDailyGift !== 'function') { ctx.toast('每日礼模块未加载'); return; }
        if (!META.loginGiftAvailable(profile)) { ctx.toast('今天的登录礼已经领过啦'); render(true); return; }
        KEXTRAS.openDailyGift({
          profile: profile,
          save: saveGift,
          onClaim: function (res) {
            if (ctx.refresh) ctx.refresh();
            refreshDailySettings();
            ctx.toast('领取成功：🪙 +' + (res && res.coins ? res.coins : 2000) + ' 金币');
          },
          onClose: function () {
            ctx.save();
            if (ctx.refresh) ctx.refresh();
            refreshDailySettings();
          },
        });
        return;
      }
      case 'settings-limited-gift': {
        if (!KEXTRAS || typeof KEXTRAS.openLimitedGift !== 'function') { ctx.toast('礼盒模块未加载'); return; }
        KEXTRAS.openLimitedGift({
          profile: profile,
          save: saveGift,
          onClaim: function (res) {
            if (ctx.refresh) ctx.refresh();
            render(true);
            var nm = res && res.outfit && res.outfit.name ? res.outfit.name : (res && res.box ? res.box.name : 'SSR 造型');
            ctx.toast('领取成功：' + nm);
          },
          onClose: function () {
            ctx.save();
            if (ctx.refresh) ctx.refresh();
            render(true);
          },
        });
        return;
      }
      case 'settings-reset':
        if (d.yes !== '1') {
          ui.settingsConfirm = d.yes !== '0';
          render(true);
          return;
        }
        ui.settingsConfirm = false;
        decorData = {};
        savedDecorData = {};
        saveDecor();
        if (!writeStore(SAVED_DECOR_KEY, savedDecorData) && activeTx) activeTx.failed = true;
        if (KGACHA && typeof KGACHA.clearPending === 'function') KGACHA.clearPending();
        Object.assign(profile, META.createProfile());
        const saved = commit('已重新开始，欢迎回到第 1 关', false);
        if (saved !== false) {
          ctx.profileReplaced?.();
          ctx.closeDialog();
        }
        return;

      case 'mail-claim': {
        const res = META.claimMail(profile, d.id, Date.now());
        if (!res.ok) { if (res.error === 'claimed') ctx.toast('这封信的礼物已经领过啦'); return; }
        commit('领取成功：' + (res.parts && res.parts.length ? res.parts.join('、') : '礼物已入账'));
        return;
      }
      case 'mail-all': {
        const res = META.claimAllMails(profile, Date.now());
        if (!res.count) { ctx.toast('没有待领取的礼物啦'); return; }
        commit('领取 ' + res.count + ' 封礼物信，奖励已入账');
        return;
      }

      case 'gift-fill':
        ui.fields.gift = d.code;
        render(true);
        return;
      case 'gift-redeem': {
        const code = (ui.fields.gift || '').trim().toUpperCase();
        if (!CODES[code]) { ctx.toast('兑换码不对，试试 WELCOME / FOREST / KITCHEN'); return; }
        if ((profile.redeemed || []).includes(code)) { ctx.toast('这个兑换码已经用过啦'); return; }
        profile.redeemed.push(code);
        ui.fields.gift = '';
        const got = grantReward(profile, CODES[code].reward);
        commit('兑换成功：' + got);
        return;
      }

      default:
        return;
    }
    } finally {
      finishTx(tx, profile);
    }
  }

  function onSheetInput(e) {
    if (suspended) return;
    const target = e.target.closest('[data-act]');
    if (!target) return;
    const act = target.dataset.act;
    const profile = ctx.getProfile();
    if (act === 'settings-pass') {
      ui.fields.pass = target.value;
    } else if (act === 'settings-import-text') {
      ui.fields.importText = target.value;
    } else if (act === 'gift-input') {
      ui.fields.gift = target.value;
    } else if (act === 'settings-volume' || act === 'village-scale') {
      const tx = beginTx(profile);
      try {
        if (act === 'settings-volume') {
          profile.settings.volume = Number(target.value);
          const label = document.getElementById('fkVolLabel');
          if (label) label.textContent = profile.settings.volume + '%';
          ctx.save();
        } else {
          const home = ui.villageHome;
          const sel = ui.villageSelected;
          if (sel < 0) return;
          const st = styleFor(home, sel);
          st.s = Number(target.value);
          setStyle(home, sel, st);
          const item = document.querySelector('#sheet .fk-decor-item.selected');
          if (item) {
            item.style.transform = decorTransform(st);
          }
          const label = target.previousElementSibling;
          if (label) label.firstChild.textContent = '缩放 ' + st.s + '%';
          saveDecor();
          ui.villageUndo = false;
        }
      } finally {
        finishTx(tx, profile);
      }
    }
  }

  function onSheetPointerDown(e) {
    if (suspended || dragCleanup || e.isPrimary === false || !ui.villageDecor || (e.button !== undefined && e.button !== 0)) return;
    const itemEl = e.target.closest('.fk-decor-item');
    const canvas = document.getElementById('sheet') && document.getElementById('sheet').querySelector('.fk-decor-canvas');
    if (!itemEl || !canvas || !canvas.contains(itemEl)) return;
    const pointerId = e.pointerId;
    const previous = canvas.querySelector('.fk-decor-item.selected');
    const index = Number(itemEl.dataset.index);
    const home = ui.villageHome;
    const st = styleFor(home, index);
    const rect = canvas.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const originX = st.x;
    const originY = st.y;
    const beforeStyle = Object.assign({}, st);
    let moved = false;

    function onMove(ev) {
      if (ev.pointerId !== pointerId) return;
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!moved) {
        if (Math.hypot(dx, dy) < 5) return;
        // Preview only. A tap selects via village-pick; only a completed drag
        // changes the selection, the undo stack and the persisted draft.
        moved = true;
        previous?.classList.remove('selected');
        itemEl.classList.add('selected');
      }
      ev.preventDefault();
      const x = Math.max(6, Math.min(94, originX + (dx / (rect.width || 1)) * 100));
      const y = Math.max(8, Math.min(92, originY + (dy / (rect.height || 1)) * 100));
      st.x = Math.round(x * 10) / 10;
      st.y = Math.round(y * 10) / 10;
      itemEl.style.left = st.x + '%';
      itemEl.style.top = st.y + '%';
    }

    function onUp(ev) {
      if (ev.pointerId !== pointerId) return;
      cleanup();
      if (moved) {
        const profile = ctx.getProfile();
        const tx = beginTx(profile);
        try {
          ui.suppressClick = true;
          setTimeout(() => { ui.suppressClick = false; }, 80);
          ui.villageUndo = false;
          ui.villageUndoStack.push({ home: home, index: index, style: beforeStyle });
          if (ui.villageUndoStack.length > 32) ui.villageUndoStack.shift();
          setStyle(home, index, st);
          saveDecor();
          ui.villageSelected = index;
          render(true);
        } finally {
          finishTx(tx, profile);
        }
      }
    }

    function cancel() {
      cleanup();
      if (!moved) return;
      itemEl.style.left = originX + '%';
      itemEl.style.top = originY + '%';
      itemEl.classList.remove('selected');
      previous?.classList.add('selected');
    }

    function onCancel(ev) {
      if (ev.pointerId === pointerId) cancel();
    }

    function cleanup() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('blur', cancel);
      dragCleanup = null;
    }

    dragCleanup = cancel;
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('blur', cancel);
  }

  function bindSheet(sheet) {
    const target = sheet || document.getElementById('sheet');
    if (!target || boundSheet === target) return target;
    if (boundSheet && boundSheet !== target && boundSheet.__fkPanelBound) {
      boundSheet.removeEventListener('click', onSheetClick);
      boundSheet.removeEventListener('input', onSheetInput);
      boundSheet.removeEventListener('pointerdown', onSheetPointerDown);
      boundSheet.__fkPanelBound = false;
    }
    target.addEventListener('click', onSheetClick);
    target.addEventListener('input', onSheetInput);
    target.addEventListener('pointerdown', onSheetPointerDown);
    target.__fkPanelBound = true;
    boundSheet = target;
    return target;
  }

  // ---------------------------- public API -------------------------------

  const api = {
    mount: function (context) {
      if (!context) return api;
      suspended = false;
      ctx = Object.assign({}, context);
      if (!viewportBound && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        viewportBound = true;
        viewportW = window.innerWidth || 0;
        viewportH = window.innerHeight || 0;
        window.addEventListener('resize', onViewportResize);
      }
      if (typeof context.save === 'function') {
        const rawSave = context.save;
        ctx.save = function () {
          if (activeTx && activeTx.failed) return false;
          const result = rawSave.apply(context, arguments);
          if (result === false && activeTx) activeTx.failed = true;
          return result;
        };
      }
      if (!META) {
        ctx.toast('脚本顺序不对：请先引入 kitchen-meta.js');
        return api;
      }
      if (!ctx.meta) ctx.meta = META;
      bindSheet(document.getElementById('sheet'));
      return api;
    },
    open: open,
    refreshHomes: refreshHomes,
    refreshDaily: function (now) {
      if (!ctx || suspended) return;
      refreshDailySettings(now);
      if ((ui.name === 'medals' || ui.name === 'village') && document.getElementById('dialog')?.hasAttribute('open')) {
        refreshWallet(ctx.getProfile());
        if (ui.name === 'medals') refreshMedals();
      }
      KEXTRAS?.refreshDailyGift?.(now);
    },
    suspend: function () {
      // Freeze auxiliary writes without closing the underlying modal, changing
      // browser history, or recording a player-initiated pause in the hand.
      suspended = true;
      stopSlowFlip();
      if (dragCleanup) dragCleanup();
    },
    close: function () {
      stopSlowFlip();
      if (dragCleanup) dragCleanup();
      if (ctx && ctx.closeDialog) ctx.closeDialog();
    },
    render: function () { return render(true); },
    getMeta: function () { return ctx && ctx.meta ? ctx.meta : META; },
    panels: Object.keys(BUILDERS),
  };

  root.KitchenPanels = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
