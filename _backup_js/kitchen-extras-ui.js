/**
 * 云朵小灶 · 本地附加界面模块（独立、UMD、无网络）
 *  - 本地全服喜报：受 settings 里 fk_panel_news_v1 开关控制，toast 展示并保存最近历史
 *  - 每日 2000 金币登录礼：按 UTC+8 每天一次（沿用 KitchenMeta.loginGiftAvailable / claimLoginGift）
 *  - 限时四套 SSR 礼盒：离线逐套领取（沿用 KitchenMeta.giftBoxState / claimGiftBox）
 *
 * 不自动运行；只暴露 API，由集成层在用户点击/抽奖事件中调用。
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.KitchenExtrasUI = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  var NEWS_KEY = 'fk_panel_news_v1';
  var NEWS_HISTORY_KEY = 'fk_extras_news_history_v1';
  var STYLE_ID = 'fk-extras-style';
  var DAILY_COINS = 2000;
  var activeOverlay = null;

  function hasDoc() {
    return typeof root.document !== 'undefined' && !!root.document && !!root.document.createElement;
  }

  function storageGet(key) {
    try {
      var ls = root.localStorage;
      if (!ls) return null;
      var raw = ls.getItem(key);
      if (raw == null) return null;
      try { return JSON.parse(raw); } catch (e) { return raw; }
    } catch (e) {
      return null;
    }
  }

  function storageSet(key, value) {
    try {
      var ls = root.localStorage;
      if (!ls) return false;
      ls.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  // ------------------------------ news ------------------------------

  function newsEnabled() {
    var value = storageGet(NEWS_KEY);
    return value === true || value === 1 || value === 'true' || value === '1';
  }

  function setNewsEnabled(enabled) {
    return storageSet(NEWS_KEY, !!enabled);
  }

  function normalizeNews(input, opts) {
    opts = opts || {};
    var item;
    if (typeof input === 'string') {
      item = { text: input };
    } else if (input && typeof input === 'object') {
      item = {};
      Object.keys(input).forEach(function (key) { item[key] = input[key]; });
      if (!item.text) item.text = item.message || item.title || '';
    } else {
      return null;
    }
    item.text = String(item.text || '').trim();
    if (!item.text) return null;
    item.anonymous = true;
    item.localOnly = true;
    item.time = opts.now == null ? Date.now() : opts.now;
    if (!item.id) item.id = 'fk-news-' + item.time;
    return item;
  }

  function getNewsHistory() {
    var history = storageGet(NEWS_HISTORY_KEY);
    return Array.isArray(history) ? history : [];
  }

  function saveNewsHistory(item) {
    var history = getNewsHistory();
    history.unshift(item);
    history = history.slice(0, 20);
    storageSet(NEWS_HISTORY_KEY, history);
    return history;
  }

  function clearNewsHistory() {
    return storageSet(NEWS_HISTORY_KEY, []);
  }

  function ensureStyle() {
    if (!hasDoc()) return;
    var doc = root.document;
    if (doc.getElementById(STYLE_ID)) return;
    var style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '#fk-extras-news-root{position:fixed;left:0;right:0;top:8px;z-index:2147483001;display:flex;flex-direction:column;align-items:center;gap:6px;pointer-events:none;padding:0 10px;box-sizing:border-box}',
      '.fk-extras-news-toast{pointer-events:auto;max-width:min(360px,calc(100vw - 20px));box-sizing:border-box;display:flex;align-items:flex-start;gap:7px;padding:9px 10px 9px 12px;border:2px solid #b96a3c;border-radius:16px;background:linear-gradient(#fffdf3,#ffe6ae);box-shadow:0 4px 12px rgba(105,55,20,.28);color:#5b2b15;font:700 13px/1.45 "PingFang SC","Microsoft YaHei",sans-serif;animation:fkExtrasSlideIn .28s ease-out}',
      '.fk-extras-news-mark{flex:0 0 auto;font-size:15px;line-height:1.3}',
      '.fk-extras-news-text{flex:1 1 auto;min-width:0;word-break:break-word}',
      '.fk-extras-news-x{flex:0 0 auto;border:0;background:transparent;color:#8a4b2c;font:700 18px/1 sans-serif;padding:0 2px;cursor:pointer}',
      '@keyframes fkExtrasSlideIn{from{opacity:0;transform:translateY(-10px)}to{opacity:1;transform:translateY(0)}}',
      '.fk-extras-overlay{position:fixed;inset:0;margin:auto;max-width:100vw;max-height:100dvh;border:0;padding:16px;box-sizing:border-box;overflow-y:auto;background:rgba(55,30,15,.56);font-family:"PingFang SC","Microsoft YaHei",sans-serif}',
      '.fk-extras-overlay[open]{display:flex;align-items:center;justify-content:center}',
      '.fk-extras-overlay::backdrop{background:rgba(55,30,15,.45)}',
      '.fk-extras-card{position:relative;box-sizing:border-box;width:100%;max-width:350px;max-height:calc(100dvh - 28px);overflow-y:auto;padding:22px 16px 16px;border:3px solid #824322;border-radius:26px;background:linear-gradient(#fffdf4,#ffedc4);box-shadow:0 6px 0 #a15b25,0 12px 28px rgba(65,32,12,.35);color:#5a2b17;text-align:center}',
      '.fk-extras-x{position:absolute;top:8px;right:10px;width:32px;height:32px;border:2px solid #b96a3c;border-radius:50%;background:#fff8e4;color:#7a3a1c;font:900 21px/26px sans-serif;cursor:pointer;padding:0}',
      '.fk-extras-eyebrow{font-size:12px;font-weight:800;letter-spacing:.08em;color:#a46135;margin:2px 0 4px}',
      '.fk-extras-title{margin:4px 0 8px;font-size:23px;line-height:1.25;color:#5a2b17}',
      '.fk-extras-big{font-size:34px;font-weight:900;color:#d56b12;margin:9px 0 8px;line-height:1.1}',
      '.fk-extras-note{font-size:13px;line-height:1.65;color:#7a4a2c;margin:8px 0 12px}',
      '.fk-extras-btn{display:block;box-sizing:border-box;width:100%;margin:10px 0 0;padding:11px 14px;border:3px solid #824322;border-radius:999px;background:linear-gradient(#ffd36a,#ff9f43);box-shadow:0 3px 0 #a15b25;color:#4b1e09;font:900 17px/1.25 "PingFang SC","Microsoft YaHei",sans-serif;cursor:pointer;text-align:center}',
      '.fk-extras-btn:active{transform:translateY(2px);box-shadow:0 1px 0 #a15b25}',
      '.fk-extras-btn[disabled]{opacity:.55;cursor:default;transform:none}',
      '.fk-extras-btn-ghost{background:#fff8e4;color:#7a3a1c;border-color:#c98a4f;box-shadow:0 3px 0 #d9ad7c;font-size:15px;font-weight:800}',
      '.fk-extras-btn-small{padding:8px 6px;margin-top:7px;font-size:13px;border-width:2px;box-shadow:0 2px 0 #a15b25}',
      '.fk-extras-gifts{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin:13px 0 4px}',
      '.fk-extras-gift{min-width:0;box-sizing:border-box;display:flex;flex-direction:column;padding:10px 7px 8px;border:2px solid #d2a66c;border-radius:16px;background:#fffdf4;text-align:center}',
      '.fk-extras-gift.is-claimed{opacity:.62;background:#f7ecd4}',
      '.fk-extras-gift-name{display:block;min-height:2.8em;font-size:14px;font-weight:900;line-height:1.4;word-break:break-word;color:#5a2b17}',
      '.fk-extras-gift-sub{display:block;margin-top:2px;min-height:1.4em;font-size:11px;line-height:1.4;color:#996b4d}',
      '.fk-extras-gift-rarity{display:inline-block;margin:4px auto 0;padding:1px 8px;border-radius:999px;background:#ffe0a3;border:1px solid #d9a347;font-size:11px;font-weight:900;color:#8a4a12}',
      '.fk-extras-gift .fk-extras-btn{margin-top:7px;flex:1 1 auto}',
      '.fk-extras-gift.is-claimed .fk-extras-btn{background:#f2e3c1;border-color:#c9ac80;box-shadow:none;color:#947454}',
      '@media (max-width:340px){.fk-extras-card{padding-left:12px;padding-right:12px}.fk-extras-title{font-size:21px}.fk-extras-gifts{gap:7px}}'
    ].join('\n');
    (doc.head || doc.documentElement).appendChild(style);
  }

  function renderNewsToast(item, opts) {
    if (!hasDoc()) return false;
    ensureStyle();
    var doc = root.document;
    var host = doc.getElementById('fk-extras-news-root');
    if (!host) {
      host = doc.createElement('div');
      host.id = 'fk-extras-news-root';
      (doc.body || doc.documentElement).appendChild(host);
    }
    var toast = doc.createElement('div');
    toast.className = 'fk-extras-news-toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    toast.innerHTML = '<span class="fk-extras-news-mark" aria-hidden="true">📣</span>' +
      '<span class="fk-extras-news-text">' + esc(item.text) + '</span>' +
      '<button type="button" class="fk-extras-news-x" data-fk-extras="news-close" aria-label="关闭喜报">×</button>';
    var remove = function () {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    };
    var closeBtn = toast.querySelector('[data-fk-extras="news-close"]');
    if (closeBtn) closeBtn.addEventListener('click', remove);
    host.appendChild(toast);
    while (host.children.length > 3) host.removeChild(host.firstChild);
    var duration = opts && Number.isFinite(opts.duration) ? opts.duration : 6000;
    if (duration > 0) root.setTimeout(remove, duration);
    return true;
  }

  /**
   * 显示一条本地匿名喜报。开关关闭时不会显示也不会写入历史。
   * @param {string|object} message 文本或 {text,id,kind,itemName,...}
   * @param {{duration?:number, now?:number}} [opts]
   */
  function showNews(message, opts) {
    opts = opts || {};
    if (!newsEnabled()) return { shown: false, reason: 'disabled', history: getNewsHistory() };
    var item = normalizeNews(message, opts);
    if (!item) return { shown: false, reason: 'empty', history: getNewsHistory() };
    var history = saveNewsHistory(item);
    var rendered = renderNewsToast(item, opts);
    return { shown: true, rendered: rendered, item: item, history: history };
  }

  /** 集成点别名：抽到超级隐藏时调用 pushNews(KitchenMeta.makeBroadcast(...)) */
  function pushNews(message, opts) {
    return showNews(message, opts);
  }

  // ------------------------------ daily gift ------------------------------

  function fallbackDayKey(now) {
    var d = new Date(new Date(now == null ? Date.now() : now).getTime() + 8 * 60 * 60 * 1000);
    return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : '';
  }

  function dayKey(now) {
    if (root.KitchenMeta && typeof root.KitchenMeta.dayKey === 'function') {
      return root.KitchenMeta.dayKey(now);
    }
    return fallbackDayKey(now);
  }

  function dailyGiftAvailable(profile, now) {
    if (now == null) now = Date.now();
    if (root.KitchenMeta && typeof root.KitchenMeta.loginGiftAvailable === 'function') {
      return !!root.KitchenMeta.loginGiftAvailable(profile, now);
    }
    var day = dayKey(now);
    return !!day && (!profile || !profile.daily || day > (profile.daily.loginDay || ''));
  }

  function claimDailyGift(profile, now) {
    if (now == null) now = Date.now();
    if (root.KitchenMeta && typeof root.KitchenMeta.claimLoginGift === 'function') {
      return root.KitchenMeta.claimLoginGift(profile, now);
    }
    if (!profile) return { ok: false, error: 'no-profile', coins: 0 };
    if (!profile.daily) profile.daily = { day: '', ms: 0, paid: false, loginDay: '', loginClaimed: false };
    var day = dayKey(now);
    if (!dailyGiftAvailable(profile, now)) {
      return { ok: false, error: 'claimed', day: day, coins: 0 };
    }
    profile.daily.loginDay = day;
    profile.daily.loginClaimed = true;
    profile.coins = (profile.coins || 0) + DAILY_COINS;
    return { ok: true, coins: DAILY_COINS, day: day };
  }

  // ------------------------------ limited SSR gift boxes ------------------------------

  function giftBoxes(profile) {
    var meta = root.KitchenMeta;
    if (meta && typeof meta.giftBoxState === 'function') {
      var state = meta.giftBoxState(profile);
      return Array.isArray(state) ? state : [];
    }
    // 回退：仅从 KitchenMeta.GIFT_BOXES 读数据（没有 meta 时为空）
    if (meta && Array.isArray(meta.GIFT_BOXES)) {
      return meta.GIFT_BOXES.map(function (box) {
        return Object.assign({}, box, {
          claimed: !!(profile && profile.giftClaimed && profile.giftClaimed[box.id])
        });
      });
    }
    return [];
  }

  function claimGiftBox(profile, boxId) {
    var meta = root.KitchenMeta;
    if (meta && typeof meta.claimGiftBox === 'function') {
      return meta.claimGiftBox(profile, boxId);
    }
    var boxes = giftBoxes(profile);
    var box = boxes.filter(function (item) { return item.id === boxId; })[0];
    if (!box) return { ok: false, error: 'not-found' };
    if (!profile.giftClaimed) profile.giftClaimed = {};
    if (profile.giftClaimed[boxId]) return { ok: false, error: 'claimed', box: box };
    profile.giftClaimed[boxId] = true;
    return { ok: true, box: box };
  }

  // ------------------------------ overlay plumbing ------------------------------

  function closeExtras(callCallback) {
    var current = activeOverlay;
    activeOverlay = null;
    if (current && current.el && current.el.parentNode) {
      if (typeof current.el.close === 'function' && current.el.open) {
        try { current.el.close(); } catch (e) {}
      }
      current.el.parentNode.removeChild(current.el);
    }
    if (current && callCallback !== false && typeof current.onClose === 'function') {
      try { current.onClose(); } catch (e) {}
    }
  }

  function isOpen() {
    return !!(activeOverlay && activeOverlay.el);
  }

  function makeOverlay(html, opts, handlers) {
    if (!hasDoc()) return null;
    ensureStyle();
    closeExtras(true);
    var doc = root.document;
    var overlay = doc.createElement('dialog');
    overlay.className = 'fk-extras-overlay';
    overlay.id = 'fk-extras-overlay';
    overlay.setAttribute('data-fk-extras-root', '1');
    overlay.innerHTML = '<div class="fk-extras-card" role="dialog" aria-modal="true">' + html + '</div>';
    overlay.addEventListener('click', function (ev) {
      if (ev.target === overlay) {
        closeExtras(true);
        return;
      }
      var target = ev.target && ev.target.closest ? ev.target.closest('[data-fk-extras]') : null;
      if (!target) return;
      var action = target.getAttribute('data-fk-extras');
      if (action === 'close') {
        ev.preventDefault();
        closeExtras(true);
        return;
      }
      if (handlers && typeof handlers[action] === 'function') {
        ev.preventDefault();
        handlers[action](target);
      }
    });
    overlay.addEventListener('cancel', function (ev) {
      if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
      closeExtras(true);
    });
    (doc.body || doc.documentElement).appendChild(overlay);
    if (typeof overlay.showModal === 'function') {
      try { overlay.showModal(); } catch (e) { overlay.setAttribute('open', ''); }
    } else {
      overlay.setAttribute('open', '');
    }
    activeOverlay = { el: overlay, onClose: opts.onClose };
    return overlay;
  }

  function updateOverlayContent(html) {
    if (!activeOverlay || !activeOverlay.el) return;
    var card = activeOverlay.el.querySelector('.fk-extras-card');
    if (card) card.innerHTML = html;
  }

  // Snapshot only the flat fields the claim touches, at tap time (not when
  // opening the dialog). Online time may have advanced while it was open.
  function claimAndSave(opts, fields, claim) {
    var profile = opts.profile;
    var before = {};
    if (opts.save) fields.forEach(function (key) {
      var value = profile[key];
      before[key] = Array.isArray(value) ? value.slice() :
        value && typeof value === 'object' ? Object.assign({}, value) : value;
    });
    var result = claim();
    if (!result || !result.ok) return;
    if (opts.save && opts.save() === false) {
      Object.assign(profile, before);
      return;
    }
    if (typeof opts.onClaim === 'function') {
      try { opts.onClaim(result); } catch (e) {}
    }
  }

  // ------------------------------ daily gift overlay ------------------------------

  function dailyGiftHtml() {
    return '<button type="button" class="fk-extras-x" data-fk-extras="close" aria-label="关闭">×</button>' +
      '<div class="fk-extras-eyebrow">云朵小灶 · 每日登录礼</div>' +
      '<h2 class="fk-extras-title"></h2>' +
      '<div class="fk-extras-big">🪙 ' + DAILY_COINS + ' 金币</div>' +
      '<p class="fk-extras-note" data-fk-daily-note></p>' +
      '<button type="button" class="fk-extras-btn fk-extras-btn-ghost" data-fk-extras="close"></button>' +
      '<p class="fk-extras-note" data-fk-extras-balance="1"></p>';
  }

  function refreshDailyGift(now) {
    // Only daily overlays own a dailyProfile. Never rebuild a limited gift card.
    if (!activeOverlay || !activeOverlay.dailyProfile) return;
    var profile = activeOverlay.dailyProfile;
    var el = activeOverlay.el;
    var available = dailyGiftAvailable(profile, now);
    var close = el.querySelector('.fk-extras-btn-ghost');
    var claim = el.querySelector('[data-fk-extras="daily-claim"]');
    el.querySelector('[data-fk-extras-balance]').textContent = '当前金币：' + (Number(profile.coins) || 0);
    el.querySelector('.fk-extras-title').textContent = available ? '今天的登录礼到啦' : '今天已经领过啦';
    el.querySelector('[data-fk-daily-note]').textContent = available
      ? '按 UTC+8 每天可领一次，和每日 300 金币、在线 10 分钟 500 金币互不影响。'
      : '明天再来领取新的 2000 金币吧。';
    close.textContent = available ? '稍后再领，关闭' : '关闭';
    if (available && !claim) {
      close.insertAdjacentHTML('beforebegin', '<button type="button" class="fk-extras-btn" data-fk-extras="daily-claim">领取 2000 金币</button>');
    } else if (!available && claim) {
      claim.remove();
    }
  }

  /**
   * 打开每日 2000 金币登录礼浮层；不自动聚焦。
   * @param {{profile:object,save?:function,onClaim?:function,onClose?:function,now?:number}} opts
   */
  function openDailyGift(opts) {
    opts = opts || {};
    if (!hasDoc()) return null;
    var profile = opts.profile;
    if (!profile) return null;
    var handlers = {
      'daily-claim': function () {
        claimAndSave(opts, ['daily', 'coins'], function () { return claimDailyGift(profile, opts.now); });
        refreshDailyGift(opts.now);
      }
    };
    var overlay = makeOverlay(dailyGiftHtml(), opts, handlers);
    activeOverlay.dailyProfile = profile;
    refreshDailyGift(opts.now);
    return overlay;
  }

  // ------------------------------ limited SSR gift overlay ------------------------------

  function limitedGiftHtml(profile) {
    var boxes = giftBoxes(profile);
    var claimedCount = boxes.filter(function (box) { return box.claimed; }).length;
    var cards = boxes.map(function (box) {
      return '<div class="fk-extras-gift' + (box.claimed ? ' is-claimed' : '') + '">' +
        '<span class="fk-extras-gift-name">' + esc(box.name) + '</span>' +
        '<span class="fk-extras-gift-sub">' + esc(box.characterName || '') + '</span>' +
        '<span class="fk-extras-gift-rarity">' + esc(box.rarityName || 'SSR') + '</span>' +
        (box.claimed
          ? '<button type="button" class="fk-extras-btn fk-extras-btn-small" disabled>已领取</button>'
          : '<button type="button" class="fk-extras-btn fk-extras-btn-small" data-fk-extras="gift-claim" data-box-id="' + esc(box.id) + '">领取</button>') +
        '</div>';
    }).join('');
    return '<button type="button" class="fk-extras-x" data-fk-extras="close" aria-label="关闭">×</button>' +
      '<div class="fk-extras-eyebrow">云朵小灶 · 限时离线礼盒</div>' +
      '<h2 class="fk-extras-title">四套 SSR 小惊喜</h2>' +
      '<p class="fk-extras-note">' +
      (boxes.length === 0
        ? '礼盒数据暂时没有加载出来。'
        : (claimedCount >= boxes.length
          ? '四套礼盒都领完啦，去衣橱换上新造型吧！'
          : '每套 SSR 礼盒可领一次；领取后可在衣橱换装。')) +
      '</p>' +
      '<div class="fk-extras-gifts">' + (cards || '') + '</div>' +
      '<button type="button" class="fk-extras-btn fk-extras-btn-ghost" data-fk-extras="close">' + (claimedCount >= boxes.length ? '关闭' : '先跳过，关闭') + '</button>';
  }

  /**
   * 打开限时四套 SSR 礼盒浮层；每套一次，可跳过。
   * @param {{profile:object,save?:function,onClaim?:function,onClose?:function,now?:number}} opts
   */
  function openLimitedGift(opts) {
    opts = opts || {};
    if (!hasDoc()) return null;
    var profile = opts.profile;
    if (!profile) return null;
    var handlers = {
      'gift-claim': function (target) {
        var boxId = target.getAttribute('data-box-id');
        claimAndSave(opts, ['giftClaimed', 'owned', 'pieces', 'stats'], function () { return claimGiftBox(profile, boxId); });
        updateOverlayContent(limitedGiftHtml(profile));
      }
    };
    return makeOverlay(limitedGiftHtml(profile), opts, handlers);
  }

  return {
    NEWS_KEY: NEWS_KEY,
    NEWS_HISTORY_KEY: NEWS_HISTORY_KEY,
    DAILY_COINS: DAILY_COINS,
    newsEnabled: newsEnabled,
    setNewsEnabled: setNewsEnabled,
    normalizeNews: normalizeNews,
    showNews: showNews,
    pushNews: pushNews,
    getNewsHistory: getNewsHistory,
    clearNewsHistory: clearNewsHistory,
    dailyGiftAvailable: dailyGiftAvailable,
    claimDailyGift: claimDailyGift,
    openDailyGift: openDailyGift,
    refreshDailyGift: refreshDailyGift,
    giftBoxes: giftBoxes,
    claimGiftBox: claimGiftBox,
    openLimitedGift: openLimitedGift,
    closeExtras: closeExtras,
    isOpen: isOpen
  };
});
