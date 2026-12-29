(function () {
  'use strict';

  const core = window.KitchenCore;
  const meta = window.KitchenMeta;
  const special = window.KitchenSpecial;
  const panels = window.KitchenPanels;
  const interactions = window.KitchenInteractions || null;
  const spirit = window.KitchenSpirit || null;
  const art = window.CloudArt;
  const foodArt = window.CloudFood;
  if (!core || !meta) {
    return;
  }

  const STORAGE_KEY = 'forest_kitchen_offline_v1';
  const HAND_KEY = window.KitchenGachaState?.KEY;
  const GUEST_EMOJIS = ['🦇', '🦦', '🐰'];
  const SERVE_KINDS = { strawberry: 'sweet', bread: 'bread', fish: 'fish', tea: 'tea' };
  const ACTION_STATS = { merge: 'merges', stocked: 'baskets', expose: 'bun', gift: 'gift' };
  const $ = (id) => document.getElementById(id);
  const el = {
    scene: $('scene'),
    light: $('light'),
    brand: $('brand'),
    village: $('village'),
    walletGems: $('walletGems'),
    gold: $('gold'),
    purse: $('purse'),
    pause: $('pause'),
    diners: $('diners'),
    level: $('level'),
    map: $('map'),
    timer: $('timer'),
    bar: $('bar'),
    seconds: $('seconds'),
    num: $('num'),
    board: $('board'),
    hints: $('hints'),
    hint: $('hint'),
    moreGames: $('moreGames'),
    medals: $('medals'),
    supply: $('supply'),
    gacha: $('gacha'),
    closet: $('closet'),
    fx: $('fx'),
    dialog: $('dialog'),
    sheet: $('sheet'),
    snack: $('snack'),
  };

  let savedRound = null;
  let lastStored = null;
  let storageFailed = false;
  let storageConflict = false;
  let checkpointAt = 0;
  let profile = loadProfile();
  let levelIndex = 0;
  let game = null;
  let lastNow = 0;
  let miniFrame = 0;
  let miniNow = 0;
  let miniAdvancing = false;
  let toastTimer = 0;
  let suppressClickUntil = 0;
  let drag = null;
  let soundCtx = null;
  let guardMotion = null;
  let perfectStreak = 0;
  let runStats;
  let lastSettlement = null;

  function loadProfile() {
    let raw = null;
    try {
      lastStored = localStorage.getItem(STORAGE_KEY);
      raw = JSON.parse(lastStored || 'null');
      savedRound = raw?.activeRound;
    } catch (err) {
      raw = null;
    }
    const normalized = meta.normalizeProfile(raw);
    if (spirit && typeof spirit.createHomeState === 'function' && (!normalized.spirit || typeof normalized.spirit !== 'object')) {
      normalized.spirit = spirit.createHomeState();
    }
    return normalized;
  }

  function save() {
    if (storageConflict) return false;
    try {
      // Never let a late timer/pagehide from an older tab roll back a newer save.
      if (localStorage.getItem(STORAGE_KEY) !== lastStored) {
        markStorageConflict();
        return false;
      }
      const engine = game?.snapshot?.();
      const activeRound = engine ? { engine, runStats, perfectStreak, guardMotion } : undefined;
      // One atomic write: a receipt can never coexist with its pre-win board.
      // Keep the transient round out of portable progress backups.
      const text = JSON.stringify({ ...profile, activeRound });
      localStorage.setItem(STORAGE_KEY, text);
      lastStored = text;
      checkpointAt = performance.now() + 1000;
      storageFailed = false;
      return true;
    } catch (err) {
      if (!storageFailed) {
        storageFailed = true;
        toast('保存失败，请及时导出存档并检查浏览器存储空间');
      }
      return false;
    }
  }

  function markStorageConflict() {
    if (storageConflict) return;
    storageConflict = true;
    lastNow = performance.now();
    cleanupDrag();
    panels?.suspend?.();
    if (document.body && !document.querySelector('.fk-storage-conflict')) {
      // A body-level div cannot cover an open showModal() panel, even at a higher z-index.
      const overlay = document.createElement('dialog');
      overlay.className = 'fk-result-overlay fk-storage-conflict';
      overlay.setAttribute('role', 'alertdialog');
      overlay.setAttribute('aria-labelledby', 'fk-conflict-title');
      // Some browser close requests send a non-cancelable cancel event.
      overlay.setAttribute('closedby', 'none');
      overlay.innerHTML = '<div class="fk-result"><h2 id="fk-conflict-title">另一个窗口已更新存档</h2>' +
        '<p>当前窗口已停止保存，避免覆盖较新的进度。请读取最新存档后继续。</p>' +
        '<div class="fk-result-actions"><button type="button" class="fk-btn fk-btn-primary" data-conflict-reload>读取最新存档</button></div></div>';
      overlay.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') e.preventDefault();
      });
      overlay.addEventListener('cancel', (e) => e.preventDefault());
      overlay.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-conflict-reload]');
        if (btn) location.reload();
      });
      document.body.appendChild(overlay);
      if (typeof overlay.showModal === 'function') overlay.showModal();
      else overlay.setAttribute('open', '');
    }
  }

  function toast(message, notice) {
    if (storageConflict) return;
    // Nested gift/spirit dialogs are appended after the settings dialog.
    const dialogs = document.querySelectorAll('dialog[open]');
    const host = dialogs[dialogs.length - 1] || document.body;
    if (el.snack.parentNode !== host) host.appendChild(el.snack);
    el.snack.textContent = message;
    el.snack.classList.toggle('pinNotice', !!notice);
    el.snack.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.snack.classList.remove('on');
      if (el.snack.parentNode !== document.body) document.body.appendChild(el.snack);
    }, 1700);
  }

  function playTone(freq, duration) {
    if (!profile.settings.sfx) {
      return;
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        return;
      }
      if (!soundCtx) {
        soundCtx = new AudioCtx();
      }
      if (soundCtx.state === 'suspended') {
        soundCtx.resume();
      }
      const osc = soundCtx.createOscillator();
      const gain = soundCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.05, soundCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, soundCtx.currentTime + duration);
      osc.connect(gain);
      gain.connect(soundCtx.destination);
      osc.start();
      osc.stop(soundCtx.currentTime + duration);
    } catch (err) {
      // 浏览器禁用音频时忽略。
    }
  }

  function openDialog(title, html, footerHtml) {
    const wasOpen = el.dialog.open || el.dialog.hasAttribute('open');
    el.sheet.innerHTML =
      '<div class="fk-panel">' +
      '<div class="fk-dialog-head">' +
        (title ? '<h2 class="fk-title">' + title + '</h2>' : '<span class="fk-title">食堂</span>') +
      '</div>' +
      '<div class="fk-body">' + html + '</div>' +
      (footerHtml ? '<div class="fk-footer">' + footerHtml + '</div>' : '') +
      '<div class="fk-dialog-foot"><button type="button" class="fk-back-bottom" aria-label="返回厨房">← 返回厨房</button></div>' +
      '</div>';
    el.sheet.querySelectorAll('.fk-back-bottom').forEach((backBtn) => {
      // Keep the button under the finger until click; closing on pointerup
      // lets the browser retarget the touch click to the board below.
      backBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        closeDialog();
      }, { once: true });
    });
    if (typeof el.dialog.showModal === 'function') {
      if (!el.dialog.open) {
        el.dialog.showModal();
      }
    } else {
      el.dialog.setAttribute('open', '');
    }
    if (!wasOpen && !(history.state && history.state.fkPanel)) {
      try {
        history.pushState({ fkPanel: true }, '');
      } catch (err) {
        // 内嵌浏览器可能禁止 pushState；面板自身的返回按钮仍然可用。
      }
    }
    el.sheet.scrollTop = 0;
    return el.sheet;
  }

  function hideDialog() {
    try {
      if (typeof el.dialog.close === 'function' && el.dialog.open) {
        el.dialog.close();
      }
    } catch (err) {
      // 某些内嵌浏览器里 dialog.close() 可能抛异常；下面的 removeAttribute 仍能关掉弹层。
    }
    if (el.dialog.hasAttribute('open')) {
      el.dialog.removeAttribute('open');
    }
  }

  function closeDialog() {
    hideDialog();
    if (history.state && history.state.fkPanel) {
      history.back();
    }
  }

  function pickResumeLevel() {
    const max = Math.min(core.LEVEL_COUNT, Math.max(1, profile.unlocked));
    for (let i = 0; i < max; i += 1) {
      if (!profile.best[i]) {
        return core.pendingBanquet(profile, i) >= 0 ? i - 1 : i;
      }
    }
    return Math.max(0, max - 1);
  }

  function createGameFor(index) {
    if (special && special.createGame) {
      return special.createGame(index, { guardChance: 0.05, profile });
    }
    return core.createGame({ levelIndex: index });
  }

  function resumeRound(data) {
    if (!data?.engine || !special?.restoreGame) return false;
    const { engine, runStats: stats, guardMotion: motion, perfectStreak: streak } = data;
    const index = engine.levelIndex;
    if (!Number.isInteger(index) || index < 0 || index >= profile.unlocked || index >= core.LEVEL_COUNT ||
        core.pendingBanquet(profile, index) >= 0 || engine.presetOrders !== null) return false;
    const resumed = special.restoreGame(index, engine, { profile, guardChance: 0.05 });
    if (!resumed) return false;
    const state = resumed.getState();
    const validCount = n => Number.isSafeInteger(n) && n >= 0;
    if (!stats || !validCount(stats.thrown) || !validCount(stats.airCount) || stats.airCount > stats.thrown ||
        stats.thrown > state.servedCount || !validCount(streak) || streak > (profile.stats.streak || 0) ||
        (state.servedCount ? ![0, 1, 2].includes(stats.firstGuest) : stats.firstGuest !== null) ||
        ![null, 'tap', 'drag', 'swipe'].includes(stats.guardVia)) return false;
    if (state.special.guard.pending) {
      if (!stats.guardVia || !motion || !Number.isFinite(motion.elapsed) || motion.elapsed < 0 ||
          !Number.isFinite(motion.pos) || motion.pos < 0 || motion.pos > 1 || typeof motion.back46 !== 'boolean') return false;
      guardMotion = { pos: motion.pos, elapsed: motion.elapsed, back46: motion.back46 };
    }
    game = resumed;
    levelIndex = index;
    perfectStreak = streak;
    runStats = stats;
    miniNow = lastNow = performance.now();
    renderAll();
    if (state.started && state.special.mini && state.special.kind !== 'feast') miniFrame = requestAnimationFrame(onMiniFrame);
    if (state.started) toast('已继续第 ' + state.levelNumber + ' 关');
    save();
    return true;
  }

  function profileReplaced() {
    // Import, local restore and reset replace the profile in place. Do not
    // abandon the previous board against the newly installed statistics.
    game = null;
    perfectStreak = 0;
    startLevel(pickResumeLevel(), true);
  }

  function startLevel(index, keepDialog = false) {
    let next = Number(index);
    if (!Number.isInteger(next) || next < 0 || next >= core.LEVEL_COUNT) {
      next = 0;
    }
    if (next >= profile.unlocked) {
      toast('先通关前面的关卡');
      return;
    }
    const invitation = core.pendingBanquet(profile, next);
    if (invitation >= 0) {
      panels.open('banquet', invitation);
      return;
    }
    const previous = currentState();
    if (previous?.status === 'playing' && previous.started) meta.abandonRound(profile, previous);
    cleanupDrag();
    cancelAnimationFrame(miniFrame);
    miniFrame = 0;
    levelIndex = next;
    game = createGameFor(next);
    guardMotion = null;
    runStats = { thrown: 0, airCount: 0, firstGuest: null, guardVia: null };
    lastSettlement = null;
    lastNow = performance.now();
    suppressClickUntil = 0;
    if (!keepDialog) closeDialog();
    renderAll();
    save();
  }

  function currentState() {
    return game ? game.getState() : null;
  }

  function cloneData(value) {
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  }

  function captureGameTx() {
    if (!game) return null;
    try {
      return {
        profile: cloneData(profile),
        engine: game.snapshot(),
        levelIndex,
        runStats: cloneData(runStats),
        perfectStreak,
        guardMotion: guardMotion ? cloneData(guardMotion) : null,
        lastSettlement: lastSettlement ? cloneData(lastSettlement) : null,
      };
    } catch (err) {
      return null;
    }
  }

  function restoreGameTx(tx) {
    if (!tx) return false;
    Object.keys(profile).forEach((key) => { delete profile[key]; });
    Object.assign(profile, cloneData(tx.profile));
    runStats = cloneData(tx.runStats);
    perfectStreak = tx.perfectStreak;
    guardMotion = tx.guardMotion ? cloneData(tx.guardMotion) : null;
    lastSettlement = tx.lastSettlement ? cloneData(tx.lastSettlement) : null;
    levelIndex = tx.levelIndex;
    cancelAnimationFrame(miniFrame);
    miniFrame = 0;
    if (tx.engine) {
      const restored = special && typeof special.restoreGame === 'function'
        ? special.restoreGame(tx.levelIndex, tx.engine, { profile, guardChance: 0.05 })
        : null;
      if (!restored) return false;
      game = restored;
    } else {
      game = createGameFor(tx.levelIndex);
    }
    lastNow = miniNow = performance.now();
    const state = currentState();
    if (!miniAdvancing && state && state.started && state.special && state.special.mini && state.special.kind !== 'feast') {
      miniFrame = requestAnimationFrame(onMiniFrame);
    }
    renderAll();
    return true;
  }

  function actGame(call, via = 'tap') {
    const tx = captureGameTx();
    const res = call(game);
    handleAction(res, via, tx);
  }

  function icon(key, fallback) {
    return (art && typeof art.icon === 'function' && art.icon(key)) || fallback;
  }

  function foodIcon(state, id, fallback) {
    return (foodArt && typeof foodArt.icon === 'function' && foodArt.icon(state.menuIndex, id)) || fallback;
  }

  function buildIcons() {
    document.querySelectorAll('[data-cloud-icon]').forEach((slot) => {
      const svg = icon(slot.dataset.cloudIcon, '');
      if (svg) slot.innerHTML = svg;
    });
  }

  function buildLights() {
    el.light.innerHTML = '';
    for (let i = 0; i < 12; i += 1) {
      const dot = document.createElement('i');
      dot.style.left = (8 + ((i * 37) % 86)) + '%';
      dot.style.top = (6 + ((i * 53) % 82)) + '%';
      dot.style.animationDelay = (-(i * 0.8)) + 's';
      el.light.appendChild(dot);
    }
  }

  function renderHeader(state) {
    el.gold.textContent = String(profile.coins);
    const gems = profile.diamonds || 0;
    el.walletGems.innerHTML = gems > 0 ? icon('gem', '💎') + gems : '';
    const villageOpen = !!profile.best[49];
    const medalsOpen = !!profile.best[19];
    el.village.classList.toggle('locked', !villageOpen);
    el.village.setAttribute('aria-label', villageOpen ? '家园和钻石，' + gems + ' 钻石' : '通关第 50 关解锁家园');
    el.medals.classList.toggle('locked', !medalsOpen);
    el.medals.setAttribute('aria-label', medalsOpen ? '成就' : '通过第 20 关解锁成就册');
    const claimable = meta.medalSummary(profile).claimable;
    el.medals.classList.toggle('new', medalsOpen && claimable > 0);
    const canDraw = profile.coins >= 100;
    el.gacha.classList.toggle('new', canDraw);
    el.closet.classList.toggle('new', profile.owned.length > 0);
  }

  // 订单、格子和提示共用一次判定。冰冻食材能配对解冻，但不能直接上桌。
  function boardActions(state) {
    const sp = state.special || {};
    const active = state.status === 'playing' && !(sp.guard && sp.guard.pending) && (!sp.mini || sp.mini.kind === 'feast');
    const orders = new Set(state.guests.filter((g) => g.hasDish && !g.done).map((g) => g.dishId));
    const ready = new Set();
    const serve = new Set();
    const seen = new Set();
    const merge = new Set();
    let free = false;
    if (active) {
      for (const cell of state.board) {
        const { index, foodId } = cell;
        if (cell.isAha || (sp.puddles && sp.puddles[index])) continue;
        if (cell.empty) {
          free = true;
          continue;
        }
        if (orders.has(foodId) && !(sp.frozen && sp.frozen[index])) {
          ready.add(foodId);
          serve.add(index);
        }
        if (cell.tier < 3) {
          if (seen.has(foodId)) merge.add(foodId);
          seen.add(foodId);
        }
      }
    }
    return { active, ready, serve, merge, free, needsSupply: free && orders.size && !merge.size && !serve.size };
  }

  function renderDiners(state, actions) {
    el.diners.innerHTML = state.guests
      .map((guest, index) => {
        const avatar = (art && typeof art.guest === 'function' && art.guest(index)) || GUEST_EMOJIS[index];
        const wish = guest.hasDish
          ? '<span class="food-emoji">' + foodIcon(state, guest.dishId, guest.emoji) + '</span><b>' + guest.dishName + '</b>'
          : '<strong>✓</strong><b>吃饱啦</b>';
        const ready = guest.hasDish && !guest.done && actions.ready.has(guest.dishId);
        const cls = guest.done ? ' done' : ready ? ' ready' : '';
        return (
          '<div class="customer' + cls + '" data-guest="' + index + '" role="button" tabindex="0"' +
          ' aria-label="' + guest.name + (guest.hasDish ? '，想要' + guest.dishName : '，已吃饱') + (ready ? '，可上菜' : '') + '">' +
          '<div class="wish">' + wish + '</div>' +
          '<div class="avatar">' + avatar + '</div>' +
          '<span class="tag">' + guest.name + '</span>' +
          '</div>'
        );
      })
      .join('');
  }

  function renderRail(state) {
    el.map.textContent = '第 ' + state.levelNumber + ' 关';
    el.level.setAttribute('aria-label', '第 ' + state.levelNumber + ' 关 · ' + state.levelName + '，选择关卡');
    el.seconds.textContent = String(state.timeLeftSeconds);
    el.bar.innerHTML = '<i style="transform:scaleX(' + (state.timePercent / 100) + ')"></i><em></em>';
    el.timer.classList.toggle('low', state.status === 'playing' && state.timeLeftSeconds <= 10);
    el.timer.setAttribute(
      'aria-label',
      '剩余 ' + state.timeLeftSeconds + ' 秒，' + state.perfectLimitSeconds + ' 秒内上齐为完美'
    );
    el.num.querySelector('span').textContent = state.servedCount + '/' + state.totalOrders;
  }

  function cellIcon(state, cell) {
    if (!cell.isAha) return foodIcon(state, cell.foodId, cell.emoji);
    const sp = state.special || {};
    const disguised = sp.trio && sp.trio.find((t) => t.i === cell.index && t.hidden);
    if (disguised) return foodIcon(state, disguised.disguise, cell.emoji);
    return icon(sp.kind === 'bun' ? 'bun' : 'prank', cell.emoji);
  }

  function renderBoard(state, actions) {
    const sp = state.special || {};
    const iced = sp.frozen || [];
    const wet = sp.puddles || [];
    const selected = state.board[state.selected];
    el.board.innerHTML = state.board
      .map((cell) => {
        const cls = ['cell'];
        if (cell.empty) {
          cls.push('empty');
        }
        if (cell.selected) {
          cls.push('chosen');
        }
        if (iced[cell.index]) {
          cls.push('iced');
        }
        const warned = sp.warn === cell.index;
        if (warned) cls.push('ice-warning');
        if (wet[cell.index]) {
          cls.push('wet');
        }
        if (cell.isAha) {
          cls.push('ghost');
          if (sp.kind === 'bun') cls.push('bait');
        }
        const mergeable = actions.merge.has(cell.foodId);
        const servable = actions.serve.has(cell.index);
        if (mergeable) {
          cls.push('mergeable');
          if (selected && !cell.selected && selected.foodId === cell.foodId) cls.push('match');
        }
        if (servable) cls.push('servable', 'serve');
        const inside = cell.empty
          ? '<span class="cell-plus">+</span>'
          : '<span class="cell-tier">' + (cell.tierLabel || '') + '</span>' +
            '<span class="cell-emoji">' + cellIcon(state, cell) + '</span>' +
            '<span class="cell-name">' + cell.name + '</span>';
        const label = cell.empty ? (wet[cell.index] ? '积水' : '空位') : (cell.isAha ? sp.name : cell.name + '，' + cell.tierLabel) +
          (iced[cell.index] ? '，冰冻' : '') + (mergeable ? '，可合成' : '') + (servable ? '，可上菜' : '');
        return (
          '<button type="button" class="' + cls.join(' ') + '" data-index="' + cell.index + '"' +
          ' aria-label="' + label + (warned ? '，即将结冰' : '') + '" aria-pressed="' + (cell.selected ? 'true' : 'false') + '">' +
          inside + '</button>'
        );
      })
      .join('');
  }

  function buildHint(state, actions) {
    const sp = state.special || {};
    if (state.status === 'won') {
      return '上齐啦！';
    }
    if (state.status === 'lost') {
      return '时间到，重新挑战吧';
    }
    if (sp.guard && sp.guard.pending) return '点中绿条，帮客人护菜';
    if (sp.mini) return sp.mini.kind === 'feast' ? '' : sp.tip;
    if (state.selected >= 0) {
      const cell = state.board[state.selected];
      if (cell && !cell.empty) {
        const give = sp.canReturnGift ? '<button class="mini sub" data-h="return-gift">喂嘟嘟回礼</button>' : '';
        if (actions.serve.has(cell.index)) {
          return '<button class="mini good" data-h="serve">点一下上菜</button>' + give;
        }
        if (sp.frozen && sp.frozen[cell.index]) return '合成同款食材，或在旁边合成解冻';
        const discard = '<button class="mini sub" data-h="discard">撤下选中</button>';
        if (give) return give + discard;
        if (cell.tier === 3) return '已经是最高级啦' + discard;
        return (actions.merge.has(cell.foodId) ? '点同款合成' : actions.free ? '点空位移动' : '案板满了') + discard;
      }
    }
    if (sp.warn >= 0) return '雪花格即将结冰，在旁边合成可阻止';
    const rule = sp.active && sp.tip && !sp.pranked
      ? '<button class="mini sub" data-h="rule">' + sp.name + '</button>' : '';
    if (actions.serve.size) return '菜做好了，点客人上菜' + rule;
    if (actions.merge.size) return '点两份相同食材合成' + rule;
    if (!actions.free) return '案板满了，选中多余的食材撤下';
    return '点「取食材」补货' + rule;
  }

  function paintCake(box, mini) {
    const piece = box.querySelector('.fk-cake-piece');
    piece.style.left = mini.x + '%';
    piece.style.bottom = mini.y + '%';
    piece.style.transform = 'translateX(-50%) rotate(' + mini.angle + 'deg)';
    box.querySelector('.fk-swing-track i').style.left = mini.x + '%';
    const mode = mini.started ? mini.mode : 'idle';
    if (box.dataset.mode === mode && Number(box.dataset.layers) === mini.layers && Number(box.dataset.drops) === mini.drops) return;
    box.dataset.mode = mode;
    box.dataset.layers = mini.layers;
    box.dataset.drops = mini.drops;
    box.querySelector('.fk-special-score').textContent = '已叠 ' + mini.layers + '/' + mini.target +
      ' 层 · 掉 ' + mini.drops + '/' + mini.maxDrops + ' · 金心 ' + mini.goldHits + ' · 得分 ' + mini.score;
    box.querySelectorAll('.fk-cake-layer').forEach((node, i) => {
      node.hidden = i >= mini.layers;
      if (!node.hidden) node.style.left = mini.array[i] + '%';
    });
    const green = box.querySelector('.green'), gold = box.querySelector('.gold');
    green.style.left = mini.lo + '%';
    green.style.width = (mini.hi - mini.lo) + '%';
    gold.style.left = (mini.mid - mini.gold) + '%';
    gold.style.width = mini.gold * 2 + '%';
    const button = box.querySelector('[data-sp="act"]');
    button.disabled = mini.dropping || mini.timeLeftMs <= 0;
    button.textContent = { idle: '开始叠蛋糕', swing: '提前放手，飞一层', fall: '蛋糕落下中…', land: '蛋糕落稳中…', slip: '蛋糕滑落中…' }[mode];
  }

  function renderSpecialPanel(state) {
    const old = el.scene.querySelector('.fk-special-stage');
    if (old?.dataset.kind === 'cake' && state.special?.active && state.special.mini?.kind === 'cake') {
      paintCake(old, state.special.mini);
      return;
    }
    if (old) old.remove();
    const feast = el.hints.querySelector('.fk-feast');
    if (feast) feast.remove();
    const sp = state.special || {};
    const mini = sp.mini;
    if (!sp.active || !mini) {
      return;
    }
    const box = document.createElement('div');
    if (mini.kind === 'feast') {
      // 狂欢仍在普通案板操作，收工按钮放在提示行，不用悬浮小游戏面板。
      box.className = 'fk-feast';
      const selected = state.board[state.selected];
      const goal = mini.canFinish ? mini.perfectTarget + '份完美' : mini.target + '份过关';
      box.innerHTML = '<span>狂欢 ' + mini.served + '份 · ' + mini.score + '分</span>' +
        (selected && !selected.empty ? '<button class="mini sub" data-h="discard">撤下</button>' : '<span>' + goal + '</span>') +
        '<button type="button" class="mini good" data-sp="act"' + (mini.canFinish ? '' : ' disabled') + '>收工结算</button>';
      el.hints.appendChild(box);
      return;
    }
    const foods = state.foods || core.FOODS;
    box.className = 'fk-special-stage';
    box.dataset.kind = mini.kind;
    let body = '';
    let foot = '';
    if (mini.kind === 'treasure') {
      body = '<div class="fk-special-score">得分 ' + mini.score + ' / ' + mini.target +
        (mini.canFinish ? ' · 可收工' : '') + ' · 双收 ' + (mini.fastWaves || 0) + ' 波</div>' +
        '<div class="fk-special-grid">' + (mini.grid || []).map((token, i) =>
          '<button type="button" class="fk-special-cell" data-sp-cell="' + i + '" aria-label="' + (token ? token.name : '空位') + '">' +
          (token ? (token.value < 0 ? icon('prank', token.emoji) : token.emoji) : '') + '</button>').join('') + '</div>';
      if (!mini.started) {
        foot = '<button type="button" class="fk-btn" data-sp="act">开始藏宝</button>';
      } else if (mini.canFinish) {
        foot = '<button type="button" class="fk-btn" data-sp="act">收工结算</button>';
      }
    } else if (mini.kind === 'cake') {
      body = '<div class="fk-special-score" aria-live="polite"></div>' +
        '<div class="fk-cake" aria-hidden="true"><div class="fk-cake-stacks">' +
        Array.from({ length: mini.target }, (_, i) => '<div class="fk-cake-layer" style="bottom:' + (11 + 7.6 * i) + '%" hidden></div>').join('') +
        '<div class="fk-cake-piece"></div></div>' +
        '<div class="fk-swing-track"><i></i><b class="green"></b><b class="gold"></b></div></div>';
      foot = '<button type="button" class="fk-btn" data-sp="act"></button>';
    } else if (mini.kind === 'night') {
      const meal = (id) => foodIcon(state, id, foods[id].emoji);
      body = '<div class="fk-special-score">记 5 份餐点顺序 · 错 ' + mini.errors + '/' + mini.maxErrors +
        (mini.peekedSequence ? ' · 偷看了' : '') + '</div>' +
        '<div class="fk-night-order">' + (mini.list || new Array(5).fill(null)).map((id, i) =>
          '<span>' + (mini.started && i <= mini.show && id != null && foods[id] ? meal(id) : '？') + '</span>').join('') + '</div>' +
        '<div class="fk-night-input">' + new Array(5).fill(0).map((_, i) =>
          '<span>' + (i < mini.step && mini.sequence && foods[mini.sequence[i]] ? meal(mini.sequence[i]) : '') + '</span>').join('') + '</div>' +
        '<div class="fk-night-tools">' + (mini.options || []).map((id) => {
          const food = foods[id];
          return food ? '<button type="button" class="fk-special-cell" data-sp-cell="' + id + '" aria-label="' + food.name + '">' + meal(id) + '</button>' : '';
        }).join('') + '</div>';
      foot = !mini.started
        ? '<button type="button" class="fk-btn" data-sp="act">开始上菜</button>'
        : '<button type="button" class="fk-btn" data-sp="peek"' + (mini.peeks >= mini.maxPeeks || mini.show < 5 ? ' disabled' : '') + '>偷看一眼</button>';
    }
    box.innerHTML =
      '<div class="fk-special-head"><b>' + sp.name + '</b><span>' + (sp.tip || sp.rule || '') + '</span></div>' +
      '<div class="fk-special-body">' + body + '</div>' +
      (foot ? '<div class="fk-special-foot">' + foot + '</div>' : '');
    el.scene.appendChild(box);
    if (mini.kind === 'cake') paintCake(box, mini);
  }

  function renderGuard(state) {
    const old = el.scene.querySelector('.fk-guard');
    if (old) {
      old.remove();
    }
    const guard = state.special && state.special.guard;
    if (!guard || !guard.pending) {
      guardMotion = null;
      return;
    }
    const motion = guardMotion || { pos: 0, elapsed: 0, back46: false };
    guardMotion = motion;
    const pos = motion.pos;
    const box = document.createElement('div');
    box.className = 'fk-guard';
    box.innerHTML =
      '<div class="fk-guard-title">小心嘟嘟偷吃！点中绿条保住这道菜</div>' +
      '<div class="fk-guard-track" id="fkGuardTrack"><i style="left:' + (guard.lo * 100) + '%;width:' + ((guard.hi - guard.lo) * 100) + '%"></i><b id="fkGuardCursor" style="left:' + (pos * 100) + '%"></b></div>' +
      '<button type="button" class="fk-btn" data-guard="go">点一下上菜！</button>';
    el.scene.appendChild(box);
    const cursor = box.querySelector('#fkGuardCursor');
    const lowMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let last = 0;
    // Keep the 51.0 sweep and submit the last painted coordinate and direction together.
    function slide(now) {
      if (storageConflict || guardMotion !== motion || !box.isConnected) return;
      if (last && !document.hidden && !el.dialog.open) motion.elapsed += Math.max(0, Math.min(55, now - last));
      last = now;
      const phase = (Math.max(0, motion.elapsed - 250) / (lowMotion ? 2100 : 1600)) % 2;
      motion.back46 = phase > 1;
      motion.pos = phase <= 1 ? phase : 2 - phase;
      cursor.style.left = (motion.pos * 100) + '%';
      requestAnimationFrame(slide);
    }
    requestAnimationFrame(slide);
  }

  function renderPlayArea(state) {
    const actions = boardActions(state);
    renderDiners(state, actions);
    renderBoard(state, actions);
    el.hint.innerHTML = buildHint(state, actions);
    el.supply.classList.toggle('needed', actions.needsSupply);
    el.board.classList.toggle('locked', !actions.active);
    el.diners.classList.toggle('locked', !actions.active);
  }

  function renderAll() {
    const state = currentState();
    if (!state) {
      return;
    }
    renderHeader(state);
    renderRail(state);
    renderPlayArea(state);
    renderSpecialPanel(state);
    renderGuard(state);
  }

  function refreshUI() {
    const saved = save();
    renderAll();
    return saved;
  }

  function showResult(outcome, state) {
    if (document.querySelector('.fk-result-overlay')) {
      return;
    }
    const title = outcome === 'won'
      ? (state.result && state.result.perfect ? '完美上菜！' : '上齐啦！')
      : '时间到！';
    const seal = outcome === 'won' ? (state.result && state.result.perfect ? '完美' : '过关') : '再来';
    const sub = outcome === 'won'
      ? '用时 ' + (Math.ceil(state.spentMs / 100) / 10).toFixed(1) + ' 秒 · 第 ' + state.levelNumber + ' 关'
      : '已上 ' + state.servedCount + '/' + state.totalOrders + ' 份，差一点就上齐了';
    const detail = outcome === 'won' && lastSettlement
      ? '<div style="margin:10px 0 0;padding:8px 10px;border-radius:12px;background:#fff7df;color:#7a4a2a;font-size:13px;line-height:1.55;text-align:left">' +
          (Number.isFinite(state.result?.score) ? '<div>得分 ' + state.result.score + '</div>' : '') +
          '<div style="margin-top:3px;font-weight:900;color:#4c2e1c">合计 +' + lastSettlement.coins + ' 金币' +
            (lastSettlement.diamonds ? ' · +' + lastSettlement.diamonds + ' 钻石' : '') + '</div>' +
        '</div>'
      : '';
    const hasNext = state.levelIndex + 1 < core.LEVEL_COUNT;
    const party = outcome === 'won' && core.pendingBanquet(profile, state.levelIndex + 1) >= 0;
    const overlay = document.createElement('div');
    overlay.className = 'fk-result-overlay';
    overlay.innerHTML =
      '<div class="fk-result">' +
        '<div class="fk-result-seal">' + seal + '</div>' +
        '<h2>' + title + '</h2>' +
        '<p>' + sub + '</p>' +
        detail +
        '<div class="fk-result-actions">' +
          '<button type="button" class="fk-btn fk-btn-primary" data-res="next">' +
            (party ? '去云朵茶会' : outcome === 'won' ? (hasNext ? '下一关' : '从第一关再来') : '重新挑战') + '</button>' +
          '<button type="button" class="fk-btn" data-res="retry">重玩本关</button>' +
        '</div>' +
      '</div>';
    overlay.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-res]');
      if (!btn) {
        return;
      }
      overlay.remove();
      const act = btn.dataset.res;
      if (act === 'next') {
        startLevel(outcome === 'won' ? (hasNext ? state.levelIndex + 1 : 0) : state.levelIndex);
      } else {
        startLevel(state.levelIndex);
      }
    });
    document.body.appendChild(overlay);
  }

  function showRecipeForGuest(guestIndex) {
    if (!interactions || typeof interactions.getRecipeForGuest !== 'function') {
      toast('还没做好呢');
      return;
    }
    const state = currentState();
    const recipe = interactions.getRecipeForGuest(Number(guestIndex), state);
    if (!recipe || !recipe.ok) {
      toast(recipe && recipe.reason === 'guest-done' ? '这位客人已经吃饱啦' : '还没做好呢');
      return;
    }
    const chain = (recipe.chain || []).map((item) =>
      '<span style="display:inline-flex;flex-direction:column;align-items:center;min-width:58px;padding:5px 3px;border-radius:10px;background:' +
      (item.isGoal ? '#ffe0a0' : '#fff8e6') + ';border:1px solid #e7b66a;color:#5a3820;font-size:12px;' +
      (item.isFuture ? 'opacity:.42;' : '') + '">' +
      '<span style="width:32px;height:32px;font-size:22px;line-height:1.15">' + foodIcon(state, item.id, item.emoji) + '</span>' +
      '<b style="font-size:11px;white-space:nowrap">' + item.name + '</b></span>'
    ).join('<span style="color:#b27945;font-weight:900">→</span>');
    const steps = (recipe.steps || []).map((step) => '<div>· ' + step.text + '</div>').join('');
    const html =
      '<div style="padding:4px 2px 10px;color:#5a3820">' +
        '<p class="fk-p" style="margin:0 0 8px">' + (recipe.tip || recipe.rule || '') + '</p>' +
        '<div style="display:flex;align-items:center;justify-content:center;gap:4px;flex-wrap:wrap;margin:10px 0 12px">' + chain + '</div>' +
       '<div style="font-size:13px;line-height:1.7">' + steps + '</div>' +
       '<p class="fk-p" style="margin-top:10px;color:#8b6a50">' + (recipe.hasEnough ? '案板上的食材够啦，回去合成吧。' : (recipe.tip || '点「取食材」补一点基础食材。')) + '</p>' +
       '</div>';
    const recipeGame = game;
    const canStock = recipe.need > 0 && typeof recipeGame.restockForRecipe === 'function';
    const sheet = openDialog('做法 · ' + recipe.title, html, canStock
      ? '<div class="fk-actions"><button type="button" class="fk-btn fk-btn-primary" data-recipe-stock>取' + recipe.baseName + '</button></div>' : '');
    const tx = captureGameTx();
    recipeGame.studyGuest?.(recipe.guestIndex);
    meta.recordEvent(profile, 'study', { dishId: recipe.dishId });
    if (save() === false) {
      if (tx) restoreGameTx(tx);
      closeDialog();
      toast('保存失败，做法记录未保存，请检查浏览器存储空间', true);
      return;
    }
    if (canStock) {
      sheet.querySelector('[data-recipe-stock]').addEventListener('click', () => {
        if (game !== recipeGame || !(el.dialog.open || el.dialog.hasAttribute('open'))) return;
        const stockTx = captureGameTx();
        const res = recipeGame.restockForRecipe(recipe.guestIndex, recipe.dishId);
        closeDialog();
        if (res.kind === 'full') toast('案板满啦！选中多余的食物点「撤下」');
        if (res.kind === 'stocked') handleAction(res, 'tap', stockTx);
      });
    }
  }

  function handleLoss(state, tx = null) {
    perfectStreak = 0;
    lastSettlement = null;
    meta.finishLoss(profile, state);
    const saved = refreshUI();
    if (saved === false && tx && restoreGameTx(tx)) {
      toast('保存失败，本局超时未入账，请检查浏览器存储空间', true);
      return;
    }
    showResult('lost', state);
  }

  function handleAction(res, via = 'tap', tx = null) {
    if (storageConflict) return;
    if (!res) {
      return;
    }
    if (res.kind === 'invalid') {
      if (res.msg) {
        toast(res.msg);
      }
      if (res.reason === 'max') {
        toast('已经是最高级啦');
      } else if (res.reason === 'wrong-dish') {
        toast('这位客人点的是' + res.name);
      } else if (res.reason === 'guest-done') {
        toast('这位客人已经吃饱啦');
      } else if (res.reason === 'no-dish') {
        showRecipeForGuest(res.guestIndex);
      }
      return;
    }
    if (res.kind === 'guard') {
      runStats.guardVia = via;
      renderAll();
      if (save() === false && tx) {
        restoreGameTx(tx);
        toast('保存失败，本次护菜未生效，请检查浏览器存储空间', true);
      }
      return;
    }
    if (res.kind === 'guard-miss') {
      toast(res.msg || '点偏了，这道菜要重做');
      if (refreshUI() === false && tx) {
        restoreGameTx(tx);
        toast('保存失败，本次操作未生效，请检查浏览器存储空间', true);
      }
      return;
    }
    if (res.kind === 'special-start' && currentState().special.mini?.kind !== 'feast') {
      miniNow = performance.now();
      miniFrame = requestAnimationFrame(onMiniFrame);
    }
    playTone(res.kind === 'merge' ? 660 : res.kind === 'stocked' ? 440 : 520, 0.09);
    if (res.msg) {
      toast(res.msg);
    }
    // 喂食与监工等动作级成就走引擎实际返回字段；通关类成就在 finishLevel 结算。
    if (meta.recordAction) meta.recordAction(profile, res);
    const key = ACTION_STATS[res.kind];
    if (key) meta.recordStat(profile, key, 1);
    const { guestIndex: serveGuest, dishId } = res;
    if ((res.kind === 'served' || res.kind === 'won') && Number.isInteger(serveGuest) && Number.isInteger(dishId)) {
      meta.recordStat(profile, 'served', 1);
      if (meta.recordEvent) {
        const food = currentState().foods[dishId];
        // 两套菜单共用数字 ID；野餐菜不能误计为同编号的草莓、面包、鱼或茶。
        const kind = SERVE_KINDS[food.familyKey];
        meta.recordEvent(profile, 'serve', {
          guest: serveGuest,
          kind,
          dish: kind ? dishId : undefined,
          top: food.isMax,
        });
      }
      const method = res.viaGuard ? runStats.guardVia : via;
      if (method === 'drag' || method === 'swipe') {
        runStats.thrown += 1;
      }
      if (method === 'swipe' || method === 'drag') {
        runStats.airCount += 1;
      }
      if (runStats.firstGuest === null) {
        runStats.firstGuest = serveGuest;
      }
    }
    let inviteStage = null;
    if (res.kind === 'won') {
      const state = currentState();
      // 只在 finishLevel 入账，结算弹窗和首通提示共用实际收据。
      const payout = meta.finishLevel(profile, state.levelIndex, res, { ...state, actionsCounted: true }, { airCount: runStats.airCount });
      lastSettlement = payout;
      if (payout.firstClear) {
        toast('首通 +' + payout.coins + ' 金币' + (payout.diamonds ? ' · +' + payout.diamonds + ' 钻石' : ''));
      }
      if (res.perfect) {
        perfectStreak += 1;
      } else {
        perfectStreak = 0;
      }
      if (meta.recordEvent) {
        meta.recordEvent(profile, 'level-win', {
          fixedOrders: payout.fixedOrders,
          streak: perfectStreak,
          firstClear: payout.firstClear,
          firstGuest: runStats.firstGuest === null ? undefined : runStats.firstGuest,
          threw: runStats.thrown,
        });
      }
      if (payout.firstClear && state.levelNumber % 100 === 0 && profile.spirit && spirit && typeof spirit.awardForLevel === 'function') {
        try {
          spirit.awardForLevel(profile.spirit, state.levelNumber);
          if (profile.spirit.invites.includes(state.levelNumber)) inviteStage = state.levelNumber;
        } catch (err) {
          // 精灵邀请失败不影响过关结算。
        }
      }
    }
    if (res.kind === 'lost') {
      handleLoss(currentState(), tx);
      return;
    }
    if (refreshUI() === false) {
      if (tx) {
        restoreGameTx(tx);
        toast('保存失败，本次操作未生效，请检查浏览器存储空间', true);
      }
      return;
    }
    if (res.kind === 'won') {
      showResult('won', currentState());
      if (inviteStage && window.KitchenSpiritUI) {
        window.KitchenSpiritUI.openInvite({ profile, stage: inviteStage, welcome: true, onSave: save, onClose: refreshUI });
      }
    }
  }

  function onBoardClick(e) {
    if (!game || performance.now() < suppressClickUntil) {
      return;
    }
    const cellEl = e.target.closest('.cell');
    if (!cellEl || el.board.classList.contains('locked')) {
      return;
    }
    actGame((g) => g.tapCell(Number(cellEl.dataset.index)));
  }

  function onDinersClick(e) {
    if (!game || el.diners.classList.contains('locked')) {
      return;
    }
    const diner = e.target.closest('.customer');
    if (!diner) {
      return;
    }
    const guestIndex = Number(diner.dataset.guest);
    actGame((g) => g.tapGuest(guestIndex));
  }

  function onHintClick(e) {
    const btn = e.target.closest('[data-h]');
    if (!btn || !game) {
      return;
    }
    const state = currentState();
    if (btn.dataset.h === 'rule' && state.special) {
      toast(state.special.tip || state.special.rule);
    } else if (btn.dataset.h === 'return-gift' && state.special?.canReturnGift) {
      actGame((g) => g.returnGift());
    } else if (btn.dataset.h === 'discard') {
      if (state.selected >= 0) {
        const tx = captureGameTx();
        game.discard(state.selected);
        if (refreshUI() === false && tx) {
          restoreGameTx(tx);
          toast('保存失败，本次撤下未生效，请检查浏览器存储空间', true);
        }
      }
    } else if (btn.dataset.h === 'serve') {
      const cell = state.board[state.selected];
      if (!cell || cell.empty) return;
      const guest = state.guests.find((g) => g.hasDish && g.dishId === cell.foodId);
      if (guest) {
        actGame((g) => g.dropOnGuest(state.selected, guest.index));
      }
    }
  }

  function onSupply() {
    if (!game) {
      return;
    }
    const tx = captureGameTx();
    const res = game.restock();
    if (res.kind === 'full') {
      toast('案板满啦！选中多余的食物点「撤下」');
      return;
    }
    if (res.kind === 'stocked') {
      handleAction(res, 'tap', tx);
    }
  }

  function onPointerDown(e) {
    if (!game || e.isPrimary === false || (e.button !== undefined && e.button !== 0) || drag) {
      return;
    }
    if (currentState().status !== 'playing') {
      return;
    }
    const cellEl = e.target.closest('.cell');
    if (!cellEl || cellEl.classList.contains('empty')) {
      return;
    }
    drag = {
      pointerId: e.pointerId,
      from: Number(cellEl.dataset.index),
      x: e.clientX,
      y: e.clientY,
      active: false,
      cellEl,
      t: performance.now(),
    };
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('blur', cleanupDrag);
  }

  function onPointerMove(e) {
    if (!drag || e.pointerId !== drag.pointerId) {
      return;
    }
    if (!drag.active && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 10) {
      drag.active = true;
      drag.cellEl.classList.add('dragging');
    }
    if (drag.active) {
      e.preventDefault();
    }
  }

  function onPointerUp(e) {
    if (!drag || e.pointerId !== drag.pointerId) {
      return;
    }
    const current = drag;
    cleanupDrag();
    if (!current.active || !game) {
      return;
    }
    suppressClickUntil = performance.now() + 260;
    const st = currentState();
    if (interactions && typeof interactions.detectSwipeServe === 'function' && st) {
      const cell = st.board && st.board[current.from];
      const rect = el.board.getBoundingClientRect();
      const swipe = interactions.detectSwipeServe({
        startX: current.x,
        startY: current.y,
        endX: e.clientX,
        endY: e.clientY,
        startTime: current.t,
        endTime: performance.now(),
        sourceFoodId: cell && !cell.empty ? cell.foodId : null,
        sourceIndex: current.from,
        guestDishIds: st.guests.map((g) => (g.hasDish ? g.dishId : null)),
        iced: !!(st.special && st.special.frozen && st.special.frozen[current.from]),
        onGuest: false,
        pastEdge: e.clientY < rect.top,
        targetIndex: -1,
      });
      if (swipe && swipe.serve) {
        actGame((g) => g.dropOnGuest(current.from, swipe.guest, 'swipe'), 'swipe');
        return;
      }
    }
    const target = document.elementFromPoint(e.clientX, e.clientY);
    if (!target) {
      return;
    }
    const diner = target.closest('.customer');
    if (diner) {
      const guestIndex = Number(diner.dataset.guest);
      actGame((g) => g.dropOnGuest(current.from, guestIndex), 'drag');
      return;
    }
    const cellEl = target.closest('.cell');
    if (cellEl) {
      const to = Number(cellEl.dataset.index);
      if (to !== current.from) {
        actGame((g) => g.dragDrop(current.from, to));
      }
    }
  }

  function cleanupDrag() {
    if (!drag) {
      return;
    }
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerCancel);
    window.removeEventListener('blur', cleanupDrag);
    if (drag.cellEl) {
      drag.cellEl.classList.remove('dragging');
    }
    drag = null;
  }

  function onPointerCancel(e) {
    if (drag && e.pointerId === drag.pointerId) cleanupDrag();
  }

  function onTick() {
    if (storageConflict) {
      lastNow = performance.now();
      return;
    }
    if (!game || document.hidden) {
      lastNow = performance.now();
      return;
    }
    const now = performance.now();
    let delta = now - lastNow;
    lastNow = now;
    if (delta <= 0) {
      return;
    }
    if (delta > 1000) {
      delta = 1000;
    }
    const wallNow = Date.now();
    const daily = meta.applyDaily(profile, wallNow);
    const hadLate = profile.stats.late24;
    const bonus = meta.addPlayTime(profile, delta, wallNow);
    const completed = meta.settleHomes(profile, wallNow);
    if (daily || bonus || (!hadLate && profile.stats.late24) || completed.length) {
      renderHeader(currentState());
      const saved = save();
      panels?.refreshDaily?.(wallNow);
      if (daily || bonus) {
        toast(saved
          ? (daily ? '今日奖励' : '今日在线奖励') + ' +' + (daily + bonus) + ' 金币'
          : '保存失败，今日奖励未写入，请检查浏览器存储空间', !saved || !!daily);
      }
    }
    // Opening a panel pauses the board/timer in the offline adaptation, but
    // 51.0 rewardTime() keeps accumulating daily/online time while a dialog is
    // open.  Keep those clocks independent just like the reference.
    if (el.dialog.open) {
      panels?.refreshHomes?.(wallNow, completed);
      return;
    }
    // 高频小游戏独占回合时钟；在线奖励和计时栏仍只按常规频率刷新。
    if (miniFrame) renderRail(currentState());
    else advanceGame(delta);
    if (now >= checkpointAt) {
      const state = currentState();
      if (state.started && state.status === 'playing') save();
      else checkpointAt = now + 1000;
    }
  }

  function onMiniFrame() {
    if (storageConflict) { miniFrame = 0; return; }
    const now = performance.now();
    const delta = now - miniNow;
    miniNow = now;
    miniAdvancing = true;
    try {
      if (!document.hidden && !el.dialog.open) advanceGame(delta);
    } finally {
      miniAdvancing = false;
    }
    miniFrame = el.scene.querySelector('.fk-special-stage') ? requestAnimationFrame(onMiniFrame) : 0;
  }

  function advanceGame(delta) {
    const tx = captureGameTx();
    const res = game.tick(delta);
    if (res && res.changed) {
      if (res.status === 'won' || res.status === 'lost') {
        const st = currentState();
        if (res.status === 'won') {
          handleAction(Object.assign({ kind: 'won' }, st.result || {}), 'tap', tx);
          return;
        }
        handleLoss(st, tx);
      } else {
        if (miniFrame && !res.panelChanged && !el.scene.querySelector('.fk-cake')) return;
        const st = currentState();
        if (!miniFrame) renderRail(st);
        if (res.boardChanged) renderPlayArea(st);
        if (res.panelChanged || st.special?.mini?.kind === 'cake') renderSpecialPanel(st);
      }
    }
  }

  async function openMoreGames(event) {
    // Leave modified clicks alone. Only check the local hub on an explicit visit.
    if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.currentTarget;
    const url = link.href;
    if (url !== 'http://127.0.0.1:8788/' || !window.fetch || !window.AbortController) return;
    event.preventDefault();
    if (storageConflict || link.hasAttribute('aria-busy')) return;
    link.setAttribute('aria-busy', 'true');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    try {
      // The separate static server has no CORS headers. An opaque HEAD response
      // proves reachability only; do not read the hub or send any game data.
      await fetch(url, { method: 'HEAD', mode: 'no-cors', credentials: 'omit', referrerPolicy: 'no-referrer',
        cache: 'no-store', signal: controller.signal });
      if (!storageConflict && !document.hidden && !el.dialog.open) location.assign(url);
    } catch (err) {
      toast('更多游戏暂不可用，请确认本机 8788 服务已启动后重试');
    } finally {
      clearTimeout(timer);
      link.removeAttribute('aria-busy');
    }
  }

  function bindDialogInputs() {
    // A touch click can be hit-tested again after the dialog has gone away.
    // Keep ownership per pointer, including presses on the sheet or backdrop.
    const presses = new Map();
    window.addEventListener('pointerdown', (e) => {
      presses.delete(e.pointerId);
      if (el.dialog.contains(e.target)) {
        presses.set(e.pointerId, { panel: el.sheet.firstElementChild, target: e.target });
      }
    }, true);
    window.addEventListener('pointercancel', (e) => presses.delete(e.pointerId), true);
    window.addEventListener('pointerup', (e) => {
      const press = presses.get(e.pointerId);
      // A drag or a release on a disabled control may never produce a click.
      if (press) setTimeout(() => {
        if (presses.get(e.pointerId) === press) presses.delete(e.pointerId);
      }, 1000);
    }, true);
    window.addEventListener('click', (e) => {
      const press = presses.get(e.pointerId);
      if (!press) return;
      presses.delete(e.pointerId);
      if (el.dialog.hasAttribute('open') && press.panel === el.sheet.firstElementChild &&
          press.target.isConnected && el.dialog.contains(e.target)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }, true);

    el.dialog.addEventListener('cancel', (e) => {
      // Let popstate close the sheet only after its history entry is consumed.
      e.preventDefault();
      if (history.state?.fkPanel) history.back();
      else hideDialog();
    });
    el.dialog.addEventListener('click', (e) => {
      if (e.target === el.dialog) closeDialog();
    });
    window.addEventListener('popstate', hideDialog);
  }

  function bindEvents() {
    bindDialogInputs();
    el.board.addEventListener('click', onBoardClick);
    el.board.addEventListener('pointerdown', onPointerDown);
    el.diners.addEventListener('click', onDinersClick);
    el.hints.addEventListener('click', onHintClick);
    el.supply.addEventListener('click', onSupply);
    el.moreGames?.addEventListener('click', openMoreGames);
    el.brand.addEventListener('click', () => panels.open('rules'));
    el.pause.addEventListener('click', () => panels.open('settings'));
    el.purse.addEventListener('click', () => panels.open('gacha'));
    el.village.addEventListener('click', () => panels.open('village'));
    el.medals.addEventListener('click', () => panels.open('medals'));
    el.gacha.addEventListener('click', () => panels.open('gacha'));
    el.closet.addEventListener('click', () => panels.open('closet'));
    el.level.addEventListener('click', () => panels.open('map'));
    el.timer.addEventListener('click', () => panels.open('rules'));
    el.num.addEventListener('click', () => panels.open('rules'));
    // A wave replaces all nine buttons. Edge can deliver the old touch's click
    // to a new button in the same slot. Bind pointer activation to the node,
    // not its index; keyboard and other non-pointer clicks still work directly.
    const treasurePress = new WeakMap();
    const nightPress = new Map();
    el.scene.addEventListener('pointerdown', (e) => {
      const cell = e.target.closest('.fk-special-grid [data-sp-cell]');
      if (cell) {
        // A second contact on this prize must not displace a held pointer.
        if (!treasurePress.has(cell)) treasurePress.set(cell, new Set());
        treasurePress.get(cell).add(e.pointerId);
      }
      const nightCell = e.target.closest('.fk-night-tools [data-sp-cell]');
      // Peeking shows the order again without closing answers. Keep a valid
      // press on the same dish across that repaint, never one from memorization.
      if (nightCell && currentState()?.special?.mini?.show === 5) {
        nightPress.set(e.pointerId, nightCell.dataset.spCell);
      } else {
        nightPress.delete(e.pointerId);
      }
    });
    el.scene.addEventListener('pointercancel', (e) => {
      const cell = e.target.closest('.fk-special-grid [data-sp-cell]');
      if (cell) treasurePress.get(cell)?.delete(e.pointerId);
      nightPress.delete(e.pointerId);
    });
    el.scene.addEventListener('click', (e) => {
      const spCell = e.target.closest('[data-sp-cell]');
      if (spCell && game && game.tapSpecial) {
        if (e.pointerType && spCell.closest('.fk-special-grid')) {
          if (!treasurePress.get(spCell)?.has(e.pointerId)) return;
          // One activation consumes the slot for all contacts on this node.
          treasurePress.delete(spCell);
        }
        if (e.pointerType && spCell.closest('.fk-night-tools')) {
          const pressedDish = nightPress.get(e.pointerId);
          nightPress.delete(e.pointerId);
          if (pressedDish !== spCell.dataset.spCell) return;
        }
        actGame((g) => g.tapSpecial(Number(spCell.dataset.spCell)));
        return;
      }
      const spAct = e.target.closest('[data-sp="act"]');
      if (spAct && !spAct.disabled && game && game.tapSpecial) {
        const st = currentState();
        const mini = st && st.special && st.special.mini;
        const started = mini && mini.started;
        actGame((g) => g.tapSpecial(mini && mini.kind === 'cake' && started ? 0 : -1));
        return;
      }
      const spPeek = e.target.closest('[data-sp="peek"]');
      if (spPeek && game && game.peek) {
        actGame((g) => g.peek());
        return;
      }
      const guardBtn = e.target.closest('[data-guard]');
      if (guardBtn && game && game.guardAction && guardMotion && guardMotion.elapsed >= 245 && !document.hidden) {
        actGame((g) => g.guardAction(guardMotion.pos, guardMotion.back46));
      }
    });
    let boardViewportW = window.innerWidth || 0, boardViewportH = window.innerHeight || 0;
    window.addEventListener('resize', () => {
      const w = window.innerWidth, h = window.innerHeight;
      // Ignore small visual-viewport jitter (address bar); abort stale drags on rotation/resize.
      if (Math.abs(w - boardViewportW) < 60 && Math.abs(h - boardViewportH) < 160) return;
      boardViewportW = w;
      boardViewportH = h;
      cleanupDrag();
    });
    window.addEventListener('storage', (e) => {
      if (e.storageArea && e.storageArea !== localStorage) return;
      // Individual reveals (including the last card removing the hand) do
      // not necessarily change the profile, but invalidate this tab's UI.
      if (HAND_KEY && e.key === HAND_KEY) return markStorageConflict();
      if (e.key !== STORAGE_KEY && e.key !== null) return;
      if (e.newValue === lastStored) return;
      markStorageConflict();
    });
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) save();
      miniNow = lastNow = performance.now();
    });
  }

  function boot() {
    buildIcons();
    buildLights();
    const daily = meta.applyDaily(profile, Date.now());
    if (daily) {
      toast('今日奖励 +' + daily + ' 金币', true);
    }
    meta.settleHomes(profile, Date.now());
    if (panels && panels.mount) {
      panels.mount({
        meta,
        getProfile: () => profile,
        save,
        openDialog,
        closeDialog,
        toast,
        startLevel,
        profileReplaced,
        getLevelIndex: () => levelIndex,
        // Panel actions already save explicitly; a repaint must not retry a failed write.
        refresh: renderAll,
        snapshot: currentState,
      });
    }
    bindEvents();
    // 刷新会丢掉已打开面板的 DOM，但可能保留旧的 fkPanel 历史状态；启动时清掉，避免后续关闭面板时多退一层仍带 fkPanel。
    if (history.state && history.state.fkPanel) {
      try {
        history.replaceState(null, '');
      } catch (err) {
        // 内嵌浏览器可能禁止 replaceState；openDialog 仍会避免重复压栈。
      }
    }
    if (!resumeRound(savedRound)) startLevel(pickResumeLevel());
    savedRound = null;
    setInterval(onTick, 200);
  }

  boot();
})();
