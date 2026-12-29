/**
 * 云朵小灶 · 本地全服喜报（纯离线）
 *
 * 不联网、不存玩家昵称。只在抽中超级隐藏款（服装 rarity === 4 / 家具 tier === 4）
 * 且本地开关开启时，生成一条匿名“本机喜报”，保存到本机历史里。
 *
 * 存储键（与现有设置保持一致）：
 *   fk_panel_news_v1    喜报开关，true/false；缺省 false（对应设置页默认“关”）
 *   fk_news_history_v1  本地喜报历史，最多 30 条，最新在前
 *
 * UMD：浏览器挂在 window.KitchenNews；Node 可 require。
 * 所有 localStorage 访问都包在 try/catch；不可用或写满时不抛错，退回内存。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(root);
  } else {
    root.KitchenNews = factory(root);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  var SWITCH_KEY = 'fk_panel_news_v1';
  var HISTORY_KEY = 'fk_news_history_v1';
  var MAX_HISTORY = 30;

  // 内存镜像：storage 不可用、或写入失败（例如配额满/隐私模式）时仍然能工作。
  var memEnabled = false;
  var memHistory = [];
  var memoryOnly = false;        // 历史是否只能留在内存
  var enabledWriteFailed = false; // 开关写入是否失败（失败后本会话以 memEnabled 为准）
  var storageOverride = null;
  var useCustomStorage = false;
  var seq = 0;
  var subscribers = [];
  var storageBound = false;

  function getStorage() {
    if (useCustomStorage) {
      return storageOverride;
    }
    try {
      if (root && root.localStorage) {
        return root.localStorage;
      }
    } catch (err) {
      // 某些浏览器在隐私模式/被禁用时会直接抛 SecurityError
    }
    return null;
  }

  function cloneItem(item) {
    if (!item || typeof item !== 'object') {
      return item;
    }
    try {
      return JSON.parse(JSON.stringify(item));
    } catch (err) {
      return Object.assign({}, item);
    }
  }

  function cloneItems(items) {
    return (Array.isArray(items) ? items : []).map(cloneItem);
  }

  function dayKey(ts) {
    var d = new Date(ts);
    if (isNaN(d.getTime())) {
      d = new Date();
    }
    var m = d.getMonth() + 1;
    var day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }

  function normalizeKind(kind) {
    if (kind === 'outfit' || kind === 'clothes' || kind === 'clothing') {
      return 'outfit';
    }
    if (kind === 'furniture' || kind === 'furn') {
      return 'furniture';
    }
    return null;
  }

  /**
   * 当前抽卡结果形状：
   *   服装 rollOutfits(): { id, name, rarity, rarityName, tier, ... }
   *   家具 rollFurniture(): { id, name, tier, tierName, type, rug, ... }
   * rarerity 与 tier 都可能是数字；4 / “超级隐藏”就是最高隐藏档。
   */
  function inferKind(result) {
    if (!result || typeof result !== 'object') {
      return null;
    }
    if (result.type !== undefined || result.rug !== undefined) {
      return 'furniture';
    }
    if (result.rarity !== undefined || result.rarityName !== undefined
      || result.characterName !== undefined || result.frameName !== undefined
      || result.theme !== undefined) {
      return 'outfit';
    }
    if (result.tierName !== undefined) {
      return 'furniture';
    }
    return null;
  }

  function isSecret(result, kind) {
    if (!result || typeof result !== 'object') {
      return false;
    }
    var tier = Number(result.tier);
    var rarity = Number(result.rarity);
    if (kind === 'outfit') {
      // 服装结果始终带 rarity；不拿 tier 兜底，避免把纯家具结果误判成服装
      return rarity === 4
        || (typeof result.rarityName === 'string' && result.rarityName.indexOf('超级隐藏') !== -1);
    }
    return tier === 4 || rarity === 4
      || (typeof result.tierName === 'string' && result.tierName.indexOf('超级隐藏') !== -1);
  }

  function lookupName(kind, id) {
    if (id === null || id === undefined) {
      return null;
    }
    var data = root && root.KitchenMetaData;
    if (!data) {
      try {
        if (typeof require === 'function') {
          data = require('./kitchen-meta-data.js');
        }
      } catch (err) {
        data = null;
      }
    }
    if (!data) {
      return null;
    }
    if (kind === 'outfit') {
      var rows = data.looks || [];
      for (var n = 0; n < rows.length; n += 1) {
        var row = rows[n] || [];
        for (var x = 0; x < row.length; x += 1) {
          if (row[x] && row[x].id === id) {
            return row[x].name || null;
          }
        }
      }
    } else if (kind === 'furniture') {
      var catalog = data.catalog || [];
      for (var i = 0; i < catalog.length; i += 1) {
        if (catalog[i] && catalog[i].id === id) {
          return catalog[i].name || null;
        }
      }
    }
    return null;
  }

  function readRawHistory() {
    var storage = getStorage();
    if (!storage || memoryOnly) {
      return memHistory.slice();
    }
    var raw;
    try {
      raw = storage.getItem(HISTORY_KEY);
    } catch (err) {
      memoryOnly = true;
      return memHistory.slice();
    }
    if (raw === null || raw === undefined || raw === '') {
      memHistory = [];
      return [];
    }
    var parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      repairHistory(storage);
      return [];
    }
    if (!Array.isArray(parsed)) {
      repairHistory(storage);
      return [];
    }
    var clean = [];
    for (var i = 0; i < parsed.length && clean.length < MAX_HISTORY; i += 1) {
      var item = sanitizeHistoryItem(parsed[i]);
      if (item) {
        clean.push(item);
      }
    }
    memHistory = clean;
    return memHistory.slice();
  }

  function repairHistory(storage) {
    memHistory = [];
    try {
      storage.setItem(HISTORY_KEY, '[]');
    } catch (err) {
      memoryOnly = true;
    }
  }

  function sanitizeHistoryItem(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return null;
    }
    var item = cloneItem(raw);
    if (!item.text && !item.itemName && item.itemId === undefined) {
      return null;
    }
    if (!item.kind) {
      item.kind = inferKind(item);
    } else {
      item.kind = normalizeKind(item.kind) || item.kind;
    }
    if (!item.itemName && item.name) {
      item.itemName = item.name;
    }
    if (!item.name && item.itemName) {
      item.name = item.itemName;
    }
    if (typeof item.ts !== 'number' || !isFinite(item.ts)) {
      var parsedAt = item.at ? Date.parse(item.at) : NaN;
      item.ts = isFinite(parsedAt) ? parsedAt : Date.now();
    }
    if (!item.at) {
      item.at = new Date(item.ts).toISOString();
    }
    if (!item.day) {
      item.day = dayKey(item.ts);
    }
    if (!item.id) {
      seq += 1;
      item.id = 'fk-news-' + item.ts + '-' + (item.kind || 'item') + '-' + seq;
    }
    if (item.anonymous === undefined) {
      item.anonymous = true;
    }
    if (item.secret === undefined) {
      item.secret = true;
    }
    return item;
  }

  function writeHistory(items) {
    memHistory = (Array.isArray(items) ? items : []).slice(0, MAX_HISTORY);
    var storage = getStorage();
    if (!storage) {
      memoryOnly = true;
      return false;
    }
    try {
      storage.setItem(HISTORY_KEY, JSON.stringify(memHistory));
      memoryOnly = false;
      return true;
    } catch (err) {
      memoryOnly = true;
      return false;
    }
  }

  function notify(reason) {
    var items = list();
    var meta = {
      reason: reason || 'update',
      enabled: isEnabled(),
      count: items.length,
    };
    var snapshot = subscribers.slice();
    for (var i = 0; i < snapshot.length; i += 1) {
      try {
        snapshot[i](items, meta);
      } catch (err) {
        // 一个订阅者出错不能影响其它订阅者或游戏流程
      }
    }
  }

  function bindStorageEvents() {
    if (storageBound) {
      return;
    }
    var win = (root && root.window) || (typeof window !== 'undefined' ? window : null);
    if (!win || typeof win.addEventListener !== 'function') {
      return;
    }
    try {
      win.addEventListener('storage', function (event) {
        if (!event || (event.key !== HISTORY_KEY && event.key !== SWITCH_KEY)) {
          return;
        }
        if (event.key === HISTORY_KEY) {
          // 另一个标签页改了历史：丢掉本页的 memoryOnly 缓存，重新读
          memoryOnly = false;
        }
        if (event.key === SWITCH_KEY) {
          enabledWriteFailed = false;
        }
        notify('storage');
      });
      storageBound = true;
    } catch (err) {
      // 绑定失败不影响本地内存模式
    }
  }

  // 保留一个测试入口：可以直接喂 storage 事件（Node 无 window 时也可用）。
  function handleStorageEvent(event) {
    if (!event || (event.key !== HISTORY_KEY && event.key !== SWITCH_KEY)) {
      return;
    }
    if (event.key === HISTORY_KEY) {
      memoryOnly = false;
    } else {
      enabledWriteFailed = false;
    }
    notify('storage');
  }

  // ------------------------------ 开关 ---------------------------------

  function isEnabled() {
    var storage = getStorage();
    if (!storage || enabledWriteFailed) {
      return !!memEnabled;
    }
    try {
      var raw = storage.getItem(SWITCH_KEY);
      if (raw === null || raw === undefined || raw === '') {
        return false;
      }
      var parsed = JSON.parse(raw);
      memEnabled = parsed === true;
      return memEnabled;
    } catch (err) {
      return !!memEnabled;
    }
  }

  function setEnabled(enabled) {
    var on = !!enabled;
    memEnabled = on;
    var storage = getStorage();
    if (!storage) {
      enabledWriteFailed = true;
    } else {
      try {
        storage.setItem(SWITCH_KEY, JSON.stringify(on));
        enabledWriteFailed = false;
      } catch (err) {
        enabledWriteFailed = true;
      }
    }
    notify('enabled');
    return on;
  }

  // --------------------------- 喜报生成 --------------------------------

  /**
   * 纯生成：不写历史。
   * 开关关闭、非超级隐藏、无法判断类型时返回 null。
   *
   * @param {object} result 抽卡结果（单条）
   * @param {object} [opts] { kind:'outfit'|'furniture', now:number, source:string, id:string }
   * @returns {object|null}
   */
  function buildLotteryNews(result, opts) {
    opts = opts || {};
    if (!isEnabled() || !result || typeof result !== 'object') {
      return null;
    }
    var kind = normalizeKind(opts.kind || result.kind || result.category) || inferKind(result);
    if (!kind || !isSecret(result, kind)) {
      return null;
    }
    var itemId = result.id !== undefined ? result.id
      : (result.itemId !== undefined ? result.itemId : null);
    var itemName = result.name || result.itemName;
    if (!itemName && itemId !== null) {
      itemName = lookupName(kind, itemId);
    }
    if (!itemName) {
      itemName = '神秘超级隐藏款';
    }
    var source = opts.source || (kind === 'outfit' ? '云朵衣橱' : '家具抽卡');
    var now = Number(opts.now);
    if (!isFinite(now) || now <= 0) {
      now = Date.now();
    }
    seq = (seq + 1) % 1000000;
    var id = opts.id || ('fk-news-' + now + '-' + kind + '-' + (itemId === null ? 'x' : itemId) + '-' + seq);
    var text = '本机喜报 · 有位匿名小厨在「' + source + '」抽中了超级隐藏款「' + itemName + '」，一起来沾沾喜气！';
    return {
      id: id,
      kind: kind,
      itemId: itemId,
      itemName: itemName,
      name: itemName,
      secret: true,
      anonymous: true,
      source: source,
      text: text,
      ts: now,
      at: new Date(now).toISOString(),
      day: dayKey(now),
    };
  }

  /**
   * 抽卡后调用：识别超级隐藏并写入历史。
   * - 单条结果：返回生成的 item 或 null
   * - 数组（十连）：返回生成的 item 数组（可能是 []）
   * - 开关关闭：单条返回 null，数组返回 []
   * - 普通款：不写历史、不通知订阅者
   */
  function onDraw(result, opts) {
    opts = opts || {};
    var isArray = Array.isArray(result);
    if (!isEnabled()) {
      return isArray ? [] : null;
    }
    var listInput = isArray ? result : [result];
    var baseNow = Number(opts.now);
    if (!isFinite(baseNow) || baseNow <= 0) {
      baseNow = Date.now();
    }
    var built = [];
    for (var i = 0; i < listInput.length; i += 1) {
      var oneOpts = Object.assign({}, opts, { now: baseNow + i });
      var builtOne = buildLotteryNews(listInput[i], oneOpts);
      if (builtOne) {
        built.push(builtOne);
      }
    }
    if (!built.length) {
      return isArray ? [] : null;
    }
    var current = readRawHistory();
    var next = built.concat(current).slice(0, MAX_HISTORY);
    writeHistory(next);
    notify('push');
    return isArray ? cloneItems(built) : cloneItem(built[0]);
  }

  // --------------------------- 历史与订阅 ------------------------------

  /** 读取历史（最新在前，深拷贝；每次重读存储，跨标签页一致）。 */
  function list() {
    return cloneItems(readRawHistory());
  }

  /**
   * 手动插入一条喜报；总开关关闭时拒绝（返回 null）。
   * 仍是纯本地内存/存储操作，不发任何网络请求。
   */
  function pushNews(item) {
    if (!isEnabled()) {
      return null;
    }
    var normalized = sanitizeHistoryItem(item);
    if (!normalized) {
      return null;
    }
    var current = readRawHistory();
    var next = [normalized].concat(current).slice(0, MAX_HISTORY);
    writeHistory(next);
    notify('push');
    return cloneItem(normalized);
  }

  function clear() {
    var storage = getStorage();
    memHistory = [];
    if (!storage) {
      memoryOnly = true;
    } else {
      try {
        storage.setItem(HISTORY_KEY, '[]');
        memoryOnly = false;
      } catch (err) {
        memoryOnly = true;
      }
    }
    notify('clear');
    return true;
  }

  /**
   * 订阅历史变化。会立即用当前列表回调一次。
   * 回调签名：(items, meta) => void，meta = {reason, enabled, count}。
   * 返回取消订阅函数；订阅者抛错不会传播。
   */
  function subscribe(fn, options) {
    if (typeof fn !== 'function') {
      return function () {};
    }
    bindStorageEvents();
    subscribers.push(fn);
    if (!options || options.immediate !== false) {
      var items = list();
      try {
        fn(items, { reason: 'subscribe', enabled: isEnabled(), count: items.length });
      } catch (err) {
        // 忽略首调错误
      }
    }
    var active = true;
    return function unsubscribe() {
      if (!active) {
        return;
      }
      active = false;
      var idx = subscribers.indexOf(fn);
      if (idx !== -1) {
        subscribers.splice(idx, 1);
      }
    };
  }

  /**
   * 测试/嵌入用：替换 localStorage 实现并清空内存镜像。
   * 传 null 可模拟“没有 localStorage”的降级场景。
   */
  function setStorage(storage) {
    useCustomStorage = true;
    storageOverride = storage || null;
    memEnabled = false;
    memHistory = [];
    memoryOnly = false;
    enabledWriteFailed = false;
    seq = 0;
  }

  return {
    SWITCH_KEY: SWITCH_KEY,
    HISTORY_KEY: HISTORY_KEY,
    MAX_HISTORY: MAX_HISTORY,
    isEnabled: isEnabled,
    setEnabled: setEnabled,
    buildLotteryNews: buildLotteryNews,
    onDraw: onDraw,
    pushNews: pushNews,
    list: list,
    clear: clear,
    subscribe: subscribe,
    handleStorageEvent: handleStorageEvent,
    setStorage: setStorage,
  };
});
