/**
 * 云朵小灶 · 抽卡翻牌揭晓状态持久化模块（纯逻辑，无 UI、无网络）
 *
 * 解决的问题：
 *   服装/家具抽卡结果只存在于 kitchen-panels.js 的内存 ui.gachaResult / ui.furnResult。
 *   刷新页面或关闭弹窗后，尚未翻开的牌、已翻开状态全部丢失。
 *
 * 本模块只负责“已经抽出来的结果卡面 + 翻牌状态”的序列化/恢复/过期清理：
 *   - 抽卡当下仍由 META.rollOutfits / META.rollFurniture 扣币并立即把奖励写进 profile；
 *     这里不抽卡、不扣币、不发放任何奖励，恢复后也绝不再次发奖。
 *   - 两套独立手牌分别存在 outfit 与 furniture 两个 entry 下，互不覆盖。
 *   - 全部翻开、超过 TTL（默认 24 小时）或数据损坏时自动清理。
 *   - localStorage 不可用或 setItem 失败时安全降级（不抛错），页面仍可正常玩。
 *
 * 存储键：`fk_gacha_pending_v1`（与现有存档/装饰/新闻/备份等键不冲突）。
 *
 * 浏览器：<script src="kitchen-gacha-state.js"></script> 后使用 window.KitchenGachaState。
 * Node：const gs = require('./kitchen-gacha-state.js')。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(root);
  } else {
    root.KitchenGachaState = factory(root);
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function (root) {
  'use strict';

  var KEY = 'fk_gacha_pending_v1';
  var VERSION = 1;
  var DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
  var MAX_CARDS = 10;
  var KINDS = ['outfit', 'furniture'];
  var PROBE_KEY = '__fk_gacha_state_probe__';
  var MAX_CARD_JSON = 40000;

  function isKind(kind) {
    return KINDS.indexOf(kind) !== -1;
  }

  function isFiniteNumber(value) {
    return typeof value === 'number' && isFinite(value);
  }

  function nowMs(options) {
    if (options && isFiniteNumber(options.now)) return options.now;
    return Date.now();
  }

  function emptyState() {
    return { version: VERSION, entries: {} };
  }

  function getStorage(options) {
    options = options || {};
    if (Object.prototype.hasOwnProperty.call(options, 'storage')) {
      return options.storage || null;
    }
    try {
      return root && root.localStorage ? root.localStorage : null;
    } catch (err) {
      return null;
    }
  }

  function isStorageAvailable(options) {
    var storage = getStorage(options);
    if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
      return false;
    }
    try {
      storage.setItem(PROBE_KEY, '1');
      storage.removeItem(PROBE_KEY);
      return true;
    } catch (err) {
      return false;
    }
  }

  /**
   * 只接受 JSON 可表达的普通对象数组（最多 10 张）。
   * 不合法返回 null；合法返回深拷贝，调用方不能通过改返回值影响入参。
   */
  function cloneResults(results) {
    if (!Array.isArray(results) || results.length < 1 || results.length > MAX_CARDS) return null;
    var out = [];
    for (var i = 0; i < results.length; i += 1) {
      var item = results[i];
      if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
      var json;
      try {
        json = JSON.stringify(item);
      } catch (err) {
        return null;
      }
      if (typeof json !== 'string' || json.length > MAX_CARD_JSON) return null;
      var copy;
      try {
        copy = JSON.parse(json);
      } catch (err) {
        return null;
      }
      if (!copy || typeof copy !== 'object' || Array.isArray(copy)) return null;
      out.push(copy);
    }
    return out;
  }

  /**
   * 归一化单个池的待翻牌条目。
   * entry 结构：{kind, results, revealed[], drawnAt, savedAt, updatedAt, ttlMs, version}
   * 旧/缺字段：revealed 缺省全 false；时间戳缺省按 options.now 或当前时间补齐。
   */
  function normalizeEntry(entry, kind, options) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
    var resolvedKind = kind || entry.kind;
    if (!isKind(resolvedKind)) return null;
    if (entry.kind != null && entry.kind !== resolvedKind) return null;

    var results = cloneResults(entry.results);
    if (!results) return null;

    var revealed = [];
    var srcRevealed = Array.isArray(entry.revealed) ? entry.revealed : [];
    for (var i = 0; i < results.length; i += 1) {
      revealed.push(srcRevealed[i] === true);
    }

    var now = nowMs(options);
    var drawnAt = isFiniteNumber(entry.drawnAt) ? entry.drawnAt : null;
    var savedAt = isFiniteNumber(entry.savedAt) ? entry.savedAt : null;
    if (savedAt === null) savedAt = drawnAt === null ? now : drawnAt;
    if (drawnAt === null) drawnAt = savedAt;
    var updatedAt = isFiniteNumber(entry.updatedAt) ? entry.updatedAt : savedAt;

    var ttlMs = isFiniteNumber(entry.ttlMs) && entry.ttlMs >= 0 ? entry.ttlMs : null;
    if (ttlMs === null) ttlMs = options && isFiniteNumber(options.ttlMs) && options.ttlMs >= 0 ? options.ttlMs : DEFAULT_TTL_MS;

    // The reveal mask alone cannot prove a manual order or a pause/resume.
    // Old partial hands remain playable, without inventing missing evidence.
    return {
      kind: resolvedKind,
      results: results,
      revealed: revealed,
      revealLog: normalizeLog(resolvedKind, revealed, entry.revealLog),
      drawnAt: drawnAt,
      savedAt: savedAt,
      updatedAt: updatedAt,
      ttlMs: ttlMs,
      version: VERSION,
    };
  }

  function normalizeLog(kind, revealed, log) {
    if (kind !== 'outfit' || revealed.length !== 10 || !log || !Array.isArray(log.opened) ||
        log.opened.length !== revealed.filter(Boolean).length || new Set(log.opened).size !== log.opened.length ||
        !log.opened.every(function (i) { return Number.isInteger(i) && revealed[i] === true; })) return null;
    var midway = log.opened.length > 0 && log.opened.length < 10;
    return { opened: log.opened.slice(), auto46: log.auto46 === true, slow: log.slow === true,
      paused46: midway && log.paused46 === true && log.slow !== true,
      resumed46: log.opened.length > 0 && log.resumed46 === true };
  }

  /**
   * 归一化整份存储状态。
   * 接受：{version, entries:{outfit, furniture}}；也容忍直接传 {outfit, furniture}
   * 或传入单个 entry（带 kind + results）以便工具调用。
   */
  function normalize(state, options) {
    var out = emptyState();
    if (!state || typeof state !== 'object' || Array.isArray(state)) return out;

    // 单个 entry：{kind:'outfit', results:[...], revealed:[...]}
    if (isKind(state.kind) && Array.isArray(state.results)) {
      var single = normalizeEntry(state, state.kind, options);
      if (single) out.entries[single.kind] = single;
      return out;
    }

    var src = state.entries;
    if (!src || typeof src !== 'object' || Array.isArray(src)) {
      // 容忍扁平 {outfit: entry, furniture: entry}，但绝不误认无关对象。
      if (Object.prototype.hasOwnProperty.call(state, 'outfit') || Object.prototype.hasOwnProperty.call(state, 'furniture')) {
        src = state;
      } else {
        return out;
      }
    }

    for (var i = 0; i < KINDS.length; i += 1) {
      var kind = KINDS[i];
      var entry = normalizeEntry(src[kind], kind, options);
      if (entry) out.entries[kind] = entry;
    }
    return out;
  }

  function entrySavedAt(entry) {
    if (isFiniteNumber(entry.savedAt)) return entry.savedAt;
    if (isFiniteNumber(entry.updatedAt)) return entry.updatedAt;
    if (isFiniteNumber(entry.drawnAt)) return entry.drawnAt;
    return null;
  }

  function entryExpired(entry, now, ttlMs) {
    if (!entry) return true;
    var t = isFiniteNumber(now) ? now : Date.now();
    var ttl = isFiniteNumber(ttlMs) && ttlMs >= 0 ? ttlMs : (isFiniteNumber(entry.ttlMs) && entry.ttlMs >= 0 ? entry.ttlMs : DEFAULT_TTL_MS);
    var at = entrySavedAt(entry);
    if (at === null) return true;
    return (t - at) >= ttl;
  }

  /**
   * 是否过期。可直接传 entry，也可传整份 state（所有存在的 entry 都过期才算 true）。
   * 参数：(input, now?, ttlMs?)；now 省略时用 Date.now()。
   */
  function isExpired(input, now, ttlMs) {
    if (now && typeof now === 'object') {
      ttlMs = now.ttlMs;
      now = now.now;
    }
    if (input && typeof input === 'object' && !Array.isArray(input)
      && (Array.isArray(input.results) || isKind(input.kind) || Object.prototype.hasOwnProperty.call(input, 'results'))) {
      var normalizedEntry = normalizeEntry(input, input.kind, { now: nowMs({ now: now }) });
      if (!normalizedEntry) return true;
      return entryExpired(normalizedEntry, isFiniteNumber(now) ? now : Date.now(), ttlMs);
    }
    var st = normalize(input, { now: isFiniteNumber(now) ? now : undefined });
    var kinds = Object.keys(st.entries);
    if (!kinds.length) return false;
    for (var i = 0; i < kinds.length; i += 1) {
      if (!entryExpired(st.entries[kinds[i]], isFiniteNumber(now) ? now : Date.now(), ttlMs)) return false;
    }
    return true;
  }

  /**
   * 是否全部翻开。可传 entry 或整份 state（state 至少要有一个 entry 且全部翻开才 true）。
   */
  function allRevealed(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
    if (Array.isArray(input.results)) {
      if (!Array.isArray(input.revealed)) return false;
      if (input.results.length < 1 || input.revealed.length < input.results.length) return false;
      for (var i = 0; i < input.results.length; i += 1) {
        if (input.revealed[i] !== true) return false;
      }
      return true;
    }
    var st = normalize(input);
    var kinds = Object.keys(st.entries);
    if (!kinds.length) return false;
    for (var j = 0; j < kinds.length; j += 1) {
      if (!allRevealed(st.entries[kinds[j]])) return false;
    }
    return true;
  }

  function revealedCount(entry) {
    if (!entry || !Array.isArray(entry.revealed)) return 0;
    var n = 0;
    for (var i = 0; i < entry.revealed.length; i += 1) {
      if (entry.revealed[i] === true) n += 1;
    }
    return n;
  }

  function remainingCount(entry) {
    if (!entry || !Array.isArray(entry.results)) return 0;
    return Math.max(0, entry.results.length - revealedCount(entry));
  }

  /**
   * 清理：丢弃过期、全部翻开、结构无效的 entry，返回全新的 state。
   */
  function prune(state, options) {
    options = options || {};
    var norm = normalize(state, options);
    var out = emptyState();
    var now = nowMs(options);
    var forcedTtl = isFiniteNumber(options.ttlMs) && options.ttlMs >= 0 ? options.ttlMs : null;
    for (var i = 0; i < KINDS.length; i += 1) {
      var entry = norm.entries[KINDS[i]];
      if (!entry) continue;
      if (allRevealed(entry)) continue;
      if (entryExpired(entry, now, forcedTtl)) continue;
      out.entries[KINDS[i]] = entry;
    }
    return out;
  }

  function hasEntries(state) {
    var st = normalize(state);
    return Object.keys(st.entries).length > 0;
  }

  function writeRaw(storage, raw) {
    try {
      storage.setItem(KEY, raw);
      return true;
    } catch (err) {
      return false;
    }
  }

  function removeKey(storage) {
    if (!storage) return false;
    try {
      if (typeof storage.removeItem === 'function') {
        storage.removeItem(KEY);
      } else if (typeof storage.setItem === 'function') {
        storage.setItem(KEY, '');
      }
      return true;
    } catch (err) {
      return false;
    }
  }

  /**
   * 读取待翻牌状态。永不抛错：
   *   - 坏 JSON / 非法结构：尽量清掉坏键并返回空 state；
   *   - 过期或全部翻开的 entry：清理后返回；
   *   - localStorage 不可用：返回空 state。
   */
  function loadPending(options) {
    options = options || {};
    var storage = getStorage(options);
    if (!storage || typeof storage.getItem !== 'function') return emptyState();

    var raw;
    try {
      raw = storage.getItem(KEY);
    } catch (err) {
      return emptyState();
    }
    if (raw === null || raw === undefined || raw === '') return emptyState();

    var parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      removeKey(storage);
      return emptyState();
    }

    var norm = normalize(parsed, options);
    var cleaned = prune(norm, options);
    var hasAny = Object.keys(cleaned.entries).length > 0;
    if (hasAny) {
      var serialized = JSON.stringify(cleaned);
      // 只有内容确实变化时才写回，避免每次渲染触发无意义的 localStorage 写入。
      if (serialized !== raw) writeRaw(storage, serialized);
    } else {
      removeKey(storage);
    }
    return cleaned;
  }

  /**
   * 保存状态并返回清理后的 state。自动丢弃过期/全部翻开的 entry；
   * 为空则删除存储键。无 localStorage 或写入失败时不抛错，返回值仍是清理后的 state。
   */
  function savePending(state, options) {
    options = options || {};
    var cleaned = prune(state, options);
    var storage = getStorage(options);
    if (storage && typeof storage.setItem === 'function') {
      if (Object.keys(cleaned.entries).length > 0) {
        writeRaw(storage, JSON.stringify(cleaned));
      } else {
        removeKey(storage);
      }
    }
    return cleaned;
  }

  /**
   * 清除：clearPending() 清掉两套池；clearPending('outfit') 只清服装；默认返回清理后的 state。
   */
  function clearPending(kind, options) {
    if (kind && typeof kind === 'object') {
      options = kind;
      kind = undefined;
    }
    options = options || {};
    var storage = getStorage(options);
    if (!kind) {
      removeKey(storage);
      return emptyState();
    }
    if (!isKind(kind)) return loadPending(options);
    var state = loadPending(options);
    delete state.entries[kind];
    return savePending(state, options);
  }

  function getPending(state, kind) {
    if (!isKind(kind)) return null;
    var st = normalize(state);
    return st.entries[kind] || null;
  }

  function getCards(state, kind) {
    var entry = getPending(state, kind);
    if (!entry) return null;
    return {
      kind: entry.kind,
      results: entry.results,
      revealed: entry.revealed,
      remaining: remainingCount(entry),
      allRevealed: allRevealed(entry),
    };
  }

  function makeEntry(kind, results, options) {
    options = options || {};
    if (!isKind(kind) || !Array.isArray(results)) return null;
    var now = nowMs(options);
    var revealed = [];
    for (var i = 0; i < results.length; i += 1) revealed.push(false);
    return normalizeEntry({
      kind: kind,
      results: results,
      revealed: revealed,
      revealLog: { opened: [] },
      drawnAt: now,
      savedAt: now,
      updatedAt: now,
      ttlMs: isFiniteNumber(options.ttlMs) && options.ttlMs >= 0 ? options.ttlMs : DEFAULT_TTL_MS,
    }, kind, options);
  }

  /**
   * 把一个池的新手牌放进 state（纯函数，不写盘）。
   * 同池旧手牌会被新结果替换；另一池不受影响；过期的另一池 entry 会被清掉。
   * 新抽的牌必须全部未翻开，因此不会立刻被“全翻开清理”丢掉。
   */
  function setPending(state, kind, results, options) {
    options = options || {};
    var next = prune(state, options);
    var entry = makeEntry(kind, results, options);
    if (!entry) return next;
    next.entries[entry.kind] = entry;
    return next;
  }

  /**
   * 纯函数标记某张牌翻开/未翻开；返回新的 state，不改入参。
   * 非法 kind/index 时返回 normalize 后的 state（不改动）。
   * 不更新翻转次数，只更新 updatedAt/savedAt。
   */
  function markRevealed(state, kind, index, value, options) {
    options = options || {};
    if (typeof value === 'object' && value !== null) {
      options = value;
      value = true;
    }
    var next = normalize(state, options);
    var entry = next.entries[kind];
    if (!entry) return next;
    if (!isFiniteNumber(index) || Math.floor(index) !== index || index < 0 || index >= entry.results.length) {
      return next;
    }
    entry.revealed[index] = value === undefined ? true : value === true;
    entry.revealLog = normalizeLog(kind, entry.revealed, options.revealLog || entry.revealLog);
    var now = nowMs(options);
    entry.updatedAt = now;
    entry.savedAt = now;
    return next;
  }

  /**
   * 便捷：保存一个新抽出的池手牌（读-改-写）。返回规范化 entry；写入失败仍返回 entry。
   */
  function saveEntry(kind, results, options) {
    options = options || {};
    if (!isKind(kind)) return null;
    var entry = makeEntry(kind, results, options);
    if (!entry) return null;
    var current = loadPending(options);
    current.entries[kind] = entry;
    savePending(current, options);
    return entry;
  }

  /**
   * 便捷：读取一个池的 pending entry；无则 null。
   */
  function loadEntry(kind, options) {
    if (!isKind(kind)) return null;
    var st = loadPending(options);
    return st.entries[kind] || null;
  }

  /**
   * 便捷：翻开某池某张牌并立即持久化。
   * 返回 {ok, reason?, alreadyRevealed?, allRevealed, remaining, entry, state}
   * 当这是最后一张未翻开的牌时：allRevealed=true，entry 为翻完后的快照，state 已不含该池（已清理）。
   * 注意：entry 仅用于展示；不要根据它再次发奖。
   */
  function revealEntry(kind, index, options) {
    options = options || {};
    if (!isKind(kind)) {
      return { ok: false, reason: 'invalid_kind', entry: null, state: emptyState() };
    }
    var state = loadPending(options);
    var entry = state.entries[kind] || null;
    if (!entry) {
      return { ok: false, reason: 'no_pending', entry: null, state: state };
    }
    if (!isFiniteNumber(index) || Math.floor(index) !== index || index < 0 || index >= entry.results.length) {
      return { ok: false, reason: 'invalid_index', entry: entry, state: state };
    }
    if (entry.revealed[index] === true) {
      return {
        ok: true,
        alreadyRevealed: true,
        allRevealed: allRevealed(entry),
        remaining: remainingCount(entry),
        entry: entry,
        state: state,
      };
    }
    var next = markRevealed(state, kind, index, true, options);
    var after = next.entries[kind] || entry;
    var complete = allRevealed(after);
    var saved = savePending(next, options);
    return {
      ok: true,
      alreadyRevealed: false,
      allRevealed: complete,
      remaining: remainingCount(after),
      entry: after,
      state: saved,
    };
  }

  return {
    KEY: KEY,
    VERSION: VERSION,
    DEFAULT_TTL_MS: DEFAULT_TTL_MS,
    TTL_MS: DEFAULT_TTL_MS,
    MAX_CARDS: MAX_CARDS,
    KINDS: KINDS,
    emptyState: emptyState,
    isKind: isKind,
    normalize: normalize,
    isExpired: isExpired,
    allRevealed: allRevealed,
    revealedCount: revealedCount,
    remainingCount: remainingCount,
    prune: prune,
    hasEntries: hasEntries,
    makeEntry: makeEntry,
    setPending: setPending,
    markRevealed: markRevealed,
    getPending: getPending,
    getCards: getCards,
    loadPending: loadPending,
    savePending: savePending,
    clearPending: clearPending,
    isStorageAvailable: isStorageAvailable,
    saveEntry: saveEntry,
    loadEntry: loadEntry,
    revealEntry: revealEntry,
  };
});
