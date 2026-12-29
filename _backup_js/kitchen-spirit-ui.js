/**
 * 云朵小灶 · 精灵奖励关「点心消消乐」独立 UI 模块
 *
 * 依赖：kitchen-spirit.js（全局 KitchenSpirit）
 * 导出：UMD，全局 KitchenSpiritUI；不修改任何现有页面、样式或面板。
 *
 * 集成调用：
   *   const control = KitchenSpiritUI.openInvite({
 *     profile,                 // 必需：profile.spirit（或 ctx.home）保存邀请/续局/回执
 *     onCoins(amount, receipt) { ... }, // 奖励入账；不传则直接加到 profile.coins
 *     onClose() { ... },
 *     onSave() { ... },        // 或 save
   *     stage: 100,              // 可选：指定邀请关卡
   *     fromHome: true,          // 可选：先显示“去消消乐 / 稍后再玩”邀请卡
 *   });
 *   control.close(); control.getState(); control.getGame(); control.overlay();
 *
 * 兑换与来源：KitchenSpirit.settle() 已经消耗邀请并生成 home.receipt；
 * 本模块展示结算时调用 onCoins 一次，再调用 KitchenSpirit.ackReceipt(home)。
 */
(function (root) {
  'use strict';

  const STYLE_ID = 'fk-spirit-style';
  const REASON_TEXT = { time: '时间到', cap: '达到 1000 金币上限', manual: '提前结算' };

  let active = null;
  let activeDoc = null;

  const CSS = [
    '.fk-spirit-overlay{position:fixed;inset:0;z-index:100000;display:none;align-items:center;justify-content:center;padding:10px;margin:0;border:0;width:100vw;height:100vh;max-width:none;max-height:none;background:transparent;color:#5b2c16;font-family:"Arial Rounded MT Bold","Nunito","PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif;font-weight:800;line-height:1.25;overflow:hidden;}',
    '.fk-spirit-overlay[open]{display:flex;}',
    '.fk-spirit-overlay::backdrop{background:rgba(78,37,13,.58);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);}',
    '.fk-spirit-overlay,.fk-spirit-overlay *{box-sizing:border-box;}',
    '.fk-spirit-overlay [hidden]{display:none !important;}',
    '.fk-spirit-card{position:relative;width:min(368px,100%);max-height:calc(100vh - 20px);max-height:calc(100dvh - 20px);overflow-x:hidden;overflow-y:auto;border:3px solid #9d5a2c;border-radius:24px;background:linear-gradient(180deg,#fff9e8 0%,#ffecc6 55%,#ffe1a9 100%);box-shadow:0 8px 0 #a7602d,0 16px 30px rgba(65,28,8,.38),inset 0 2px 0 #fffef6;padding:12px 13px 12px;color:#5b2c16;outline:none;-webkit-overflow-scrolling:touch;}',
    '.fk-spirit-top{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;}',
    '.fk-spirit-title{margin:0;padding:0;font-size:21px;line-height:1.1;font-weight:900;letter-spacing:.06em;color:#6b2f13;text-shadow:0 2px 0 #fff6d6;}',
    '.fk-spirit-sub{margin:3px 0 0;font-size:10.5px;line-height:1.2;color:#99643e;font-weight:800;letter-spacing:.04em;}',
    '.fk-spirit-close{flex:0 0 auto;width:32px;height:32px;padding:0;border:2px solid #a95a2a;border-radius:50%;background:linear-gradient(#fffdf1,#ffe2a6);box-shadow:0 2px 0 #bd783d;color:#7a3a16;font-size:15px;font-weight:900;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;}',
    '.fk-spirit-metarow{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:7px;}',
    '.fk-spirit-badge{display:inline-block;padding:3px 9px;border:2px solid #d6954f;border-radius:99px;background:#ffe3a6;color:#773815;font-size:11.5px;font-weight:900;white-space:nowrap;}',
    '.fk-spirit-score{font-size:12.5px;font-weight:900;color:#8a3f15;white-space:nowrap;font-variant-numeric:tabular-nums;}',
    '.fk-spirit-score b{display:inline-block;min-width:2.1em;text-align:right;margin:0 1px;font-size:23px;line-height:1;color:#e35224;font-weight:900;text-shadow:0 1px 0 #fff8d8;}',
    '.fk-spirit-score i{font-style:normal;font-size:11.5px;color:#a06a42;}',
    '.fk-spirit-timer{height:14px;margin-top:6px;border:2px solid #9d5a2c;border-radius:99px;background:#dfb883;box-shadow:inset 0 2px 3px rgba(90,40,10,.3);overflow:hidden;}',
    '.fk-spirit-timefill{height:100%;width:100%;border-radius:99px;background:linear-gradient(90deg,#91d44e,#f4d94e 62%,#ff9f45);transition:width .1s linear;}',
    '.fk-spirit-timefill.low{background:linear-gradient(90deg,#ff995c,#ef4c3e);}',
    '.fk-spirit-stats{display:flex;align-items:center;justify-content:space-between;gap:5px;margin-top:4px;font-size:11px;font-weight:800;color:#8a5634;white-space:nowrap;font-variant-numeric:tabular-nums;}',
    '.fk-spirit-stats b{color:#642d11;font-size:12.5px;font-weight:900;}',
    '.fk-spirit-legend{display:flex;align-items:center;justify-content:space-between;gap:3px;margin:6px 1px 5px;font-size:10px;line-height:1.2;color:#8e5b38;font-weight:800;white-space:nowrap;}',
    '.fk-spirit-legend span{display:inline-flex;align-items:center;gap:2px;}',
    '.fk-spirit-legend .fk-spirit-legend-emoji{font-size:13px;line-height:1;}',
    '.fk-spirit-board{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:4px;padding:7px;border:3px solid #a45c2c;border-radius:18px;background:linear-gradient(#f2d59d,#edc98a);box-shadow:inset 0 3px 6px rgba(110,58,20,.26),0 3px 0 #bd7b43;touch-action:manipulation;}',
    '.fk-spirit-board.armed{box-shadow:inset 0 3px 6px rgba(110,58,20,.26),0 0 0 3px #ffe36c,0 3px 0 #bd7b43;}',
    '.fk-spirit-cell{appearance:none;-webkit-appearance:none;display:flex;align-items:center;justify-content:center;min-width:0;width:100%;height:clamp(35px,10.2vw,46px);margin:0;padding:0;border:2px solid #c58d59;border-radius:12px;background:linear-gradient(#fffdf2,#ffe9b9);box-shadow:0 2px 0 #c58d59,inset 0 1px 0 #fffef7;color:inherit;font:inherit;line-height:1;cursor:pointer;font-size:clamp(21px,6.5vw,29px);transform:none;filter:none;transition:transform .07s ease,filter .07s ease;}',
    '.fk-spirit-cell:hover{filter:brightness(1.04);}',
    '.fk-spirit-cell:not(:disabled):active{transform:translateY(1px) scale(.96);filter:brightness(1.03);}',
    '.fk-spirit-cell.bad{animation:fk-spirit-shake .25s ease;border-color:#df6b46;background:#ffd7bd;}',
    '.fk-spirit-emoji{display:block;line-height:1;pointer-events:none;user-select:none;-webkit-user-select:none;filter:drop-shadow(0 1px 1px rgba(120,65,25,.16));}',
    '.fk-spirit-hint{display:flex;align-items:center;justify-content:center;min-height:33px;margin-top:7px;padding:5px 9px;border:2px dashed #d9a56b;border-radius:12px;background:#fff8e2;color:#7f4a26;font-size:11.5px;line-height:1.35;font-weight:800;text-align:center;}',
    '.fk-spirit-actions{display:flex;gap:8px;margin-top:8px;}',
    '.fk-spirit-btn{appearance:none;-webkit-appearance:none;flex:1;display:flex;align-items:center;justify-content:center;min-height:39px;margin:0;padding:7px 8px;border:2px solid #9d5a2c;border-radius:14px;background:linear-gradient(#fffdf3,#ffe1a5);box-shadow:0 3px 0 #b56f3b;color:#6b2f13;font:inherit;font-size:13.5px;line-height:1.1;font-weight:900;cursor:pointer;transition:transform .07s,filter .07s;}',
    '.fk-spirit-btn.primary{background:linear-gradient(#ffe878,#ffb13b);border-color:#b06a22;color:#63260a;box-shadow:0 3px 0 #bd7e2e;}',
    '.fk-spirit-btn:not(:disabled):active{transform:translateY(2px);box-shadow:0 1px 0 #b56f3b;filter:brightness(1.03);}',
    '.fk-spirit-btn:disabled{opacity:.42;cursor:not-allowed;filter:saturate(.6);}',
    '.fk-spirit-btn:focus-visible,.fk-spirit-close:focus-visible,.fk-spirit-back:focus-visible,.fk-spirit-cell:focus-visible{outline:3px solid #188e80;outline-offset:2px;}',
    '.fk-spirit-back{appearance:none;-webkit-appearance:none;display:flex;align-items:center;justify-content:center;width:100%;min-height:37px;margin:9px 0 0;padding:6px 8px;border:2px solid #8e4e25;border-radius:99px;background:linear-gradient(#fffdf3,#ffe6b6);box-shadow:0 3px 0 #b56f3b;color:#6b2f13;font:inherit;font-size:13.5px;font-weight:900;line-height:1.1;cursor:pointer;transition:transform .07s,filter .07s;}',
    '.fk-spirit-back:active{transform:translateY(2px);box-shadow:0 1px 0 #b56f3b;}',
    '.fk-spirit-result{padding:4px 0 0;text-align:center;}',
    '.fk-spirit-result-badge{display:inline-block;padding:4px 12px;border:2px solid #e6b36c;border-radius:99px;background:#fff3ce;color:#8b4b22;font-size:12px;font-weight:900;letter-spacing:.03em;}',
    '.fk-spirit-result-main{margin:10px 0 8px;padding:10px 8px 8px;border:2px solid #e0aa66;border-radius:18px;background:radial-gradient(circle at 50% 10%,#fffdf3 0%,#fff0c4 70%,#ffe2a4 100%);box-shadow:inset 0 2px 0 #fffef8;}',
    '.fk-spirit-result-label{font-size:12px;color:#97623d;font-weight:900;letter-spacing:.08em;}',
    '.fk-spirit-result-coins{display:flex;align-items:center;justify-content:center;gap:5px;margin-top:2px;color:#e55522;font-size:38px;line-height:1.05;font-weight:900;text-shadow:0 2px 0 #fff7d7;font-variant-numeric:tabular-nums;}',
    '.fk-spirit-coinmark{display:inline-flex;align-items:center;justify-content:center;width:1.02em;height:1.02em;border:2px solid #b9771e;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fffbd4 0%,#ffe06b 45%,#f2b431 75%,#d99520 100%);box-shadow:inset 0 1px 0 #fff6b5,0 2px 0 #a8651c;color:#8a4a11;font-size:.56em;font-weight:900;line-height:1;text-shadow:0 1px 0 #fff2b5;vertical-align:middle;}',
    '.fk-spirit-result-stats{display:flex;justify-content:space-around;gap:6px;margin:0 0 7px;padding:6px 4px;border-radius:12px;background:#fff7e0;border:2px solid #ecd0a0;}',
    '.fk-spirit-result-stats div{display:flex;flex-direction:column;align-items:center;gap:1px;}',
    '.fk-spirit-result-stats b{font-size:17px;line-height:1.1;color:#7a3a16;font-weight:900;font-variant-numeric:tabular-nums;}',
    '.fk-spirit-result-stats span{font-size:10px;color:#9b6c48;font-weight:800;}',
    '.fk-spirit-error{margin:5px 0;padding:6px 8px;border:2px solid #e08a72;border-radius:10px;background:#fff0e8;color:#a5341c;font-size:11.5px;font-weight:800;}',
    '.fk-spirit-again{margin-top:7px;}',
    '.fk-spirit-empty{padding:8px 2px 2px;text-align:center;}',
    '.fk-spirit-empty-icon{font-size:48px;line-height:1.1;filter:drop-shadow(0 3px 2px rgba(130,75,30,.18));}',
    '.fk-spirit-empty-title{margin:3px 0 0;padding:0;font-size:19px;line-height:1.2;font-weight:900;color:#6b2f13;letter-spacing:.03em;}',
    '.fk-spirit-empty-text{margin:7px 0 0;font-size:12.5px;line-height:1.55;color:#80502e;font-weight:800;}',
    '.fk-spirit-empty-text b{color:#d15222;font-weight:900;}',
     '.fk-spirit-empty-rule{margin:9px 0 0;padding:7px 9px;border:2px dashed #d9a56b;border-radius:12px;background:#fff8e2;color:#84512e;font-size:11.5px;line-height:1.45;font-weight:800;}',
     '.fk-spirit-welcome{padding:8px 2px 2px;text-align:center;}',
     '.fk-spirit-welcome-icon{font-size:52px;line-height:1.1;filter:drop-shadow(0 3px 2px rgba(130,75,30,.18));}',
     '.fk-spirit-welcome-title{margin:4px 0 0;padding:0;font-size:20px;line-height:1.2;font-weight:900;color:#6b2f13;}',
     '.fk-spirit-welcome-text{margin:8px 0 0;font-size:12.5px;line-height:1.55;color:#80502e;font-weight:800;}',
     '.fk-spirit-welcome-rule{margin:9px 0 0;padding:7px 9px;border:2px dashed #d9a56b;border-radius:12px;background:#fff8e2;color:#84512e;font-size:11.5px;line-height:1.45;font-weight:800;}',
    '@keyframes fk-spirit-shake{0%,100%{transform:translateX(0);}25%{transform:translateX(-3px);}75%{transform:translateX(3px);}}',
    '@media (max-width:340px){.fk-spirit-card{padding:10px 10px 10px;}.fk-spirit-title{font-size:18px;}.fk-spirit-legend{font-size:9px;}.fk-spirit-stats{font-size:10px;}.fk-spirit-cell{height:clamp(32px,10.2vw,42px);}}',
  ].join('\n');

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function ensureStyle(doc) {
    if (!doc) return;
    if (doc.getElementById(STYLE_ID)) return;
    const style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    (doc.head || doc.documentElement).appendChild(style);
  }

  function getSpirit(ctx) {
    let S = ctx && ctx.spirit;
    if (!S && root && root.KitchenSpirit) S = root.KitchenSpirit;
    if (!S && typeof require === 'function') {
      try { S = require('./kitchen-spirit.js'); } catch (e) { S = null; }
    }
    if (!S) throw new Error('KitchenSpirit 未加载：请先引入 kitchen-spirit.js');
    return S;
  }

  function resolveHome(S, ctx, profile) {
    let home = ctx && ctx.home;
    if (!home && profile) home = profile.spirit || (profile.home && profile.home.spirit) || null;
    if (!home) {
      home = S.createHomeState();
      if (profile) profile.spirit = home;
      if (ctx && !ctx.home) ctx.home = home;
    } else {
      S.normalizeHome(home);
    }
    return home;
  }

  function resolveFairRecorder(ctx, profile) {
    if (ctx && (ctx.medalRules || ctx.recordFair)) return ctx.medalRules || ctx.recordFair;
    const data = (ctx && (ctx.metaData || ctx.meta)) || (root && root.KitchenMetaData);
    if (data && typeof data.createMedalRules === 'function' && profile) {
      try { return data.createMedalRules(profile, ctx && ctx.adapters, ctx && ctx.round); } catch (e) { return null; }
    }
    return null;
  }

  function openOptions(ctx) {
    const out = {};
    if (!ctx) return out;
    if (ctx.options && typeof ctx.options === 'object') Object.assign(out, ctx.options);
    if (ctx.seed !== undefined) out.seed = ctx.seed;
    if (typeof ctx.random === 'function') out.random = ctx.random;
    if (Array.isArray(ctx.board)) out.board = ctx.board;
    if (ctx.autoSeed !== undefined) out.autoSeed = ctx.autoSeed;
    if (ctx.fromHome !== undefined) out.fromHome = !!ctx.fromHome;
    if (ctx.medalRules) out.medalRules = ctx.medalRules;
    if (ctx.recordFair) out.recordFair = ctx.recordFair;
    return out;
  }

  function pickStage(S, ctx, home) {
    // 51.0 fairyWelcome(): an unfinished run wins over a newly supplied
    // invitation or the oldest pending invite (which may be a lower stage).
    if (home && home.run && Number.isInteger(home.run.stage) && home.invites.indexOf(home.run.stage) !== -1) {
      return home.run.stage;
    }
    if (ctx && Number.isInteger(ctx.stage) && home.invites.indexOf(ctx.stage) !== -1) return ctx.stage;
    return home.invites.length ? home.invites[0] : null;
  }

  function nextInviteNumber(profile) {
    if (!profile) return null;
    const u = Number(profile.unlocked);
    if (!Number.isFinite(u)) return null;
    return Math.max(100, Math.ceil(Math.max(1, Math.floor(u)) / 100) * 100);
  }

  function openInvite(ctx) {
    ctx = ctx && typeof ctx === 'object' ? ctx : {};
    const doc = ctx.document || (ctx.window && ctx.window.document) || (root && root.document);
    if (!doc || !doc.body) throw new Error('KitchenSpiritUI: 需要浏览器 document');
    if (active && activeDoc === doc && active.overlay && active.overlay.parentNode) return active.api;

    const win = doc.defaultView || root;
    const S = getSpirit(ctx);
    const profile = ctx.profile || null;
    const home = resolveHome(S, ctx, profile);
    const fairRecorder = resolveFairRecorder(ctx, profile);
    const nowMs = typeof ctx.now === 'function'
      ? function () { return Number(ctx.now()); }
      : (win && win.performance && typeof win.performance.now === 'function'
        ? function () { return win.performance.now(); }
        : function () { return Date.now(); });

    ensureStyle(doc);

    // ---------- DOM skeleton ----------
    const overlay = doc.createElement('dialog');
    overlay.className = 'fk-spirit-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'fk-spirit-title');
    overlay.innerHTML =
      '<div class="fk-spirit-card" tabindex="-1">' +
        '<div class="fk-spirit-top">' +
          '<div><h2 class="fk-spirit-title" id="fk-spirit-title">精灵奖励关</h2><p class="fk-spirit-sub">点心消消乐 · 20 秒</p></div>' +
          '<button type="button" class="fk-spirit-close" data-act="close" aria-label="关闭精灵奖励关">✕</button>' +
        '</div>' +
        '<div class="fk-spirit-game" data-region="game">' +
          '<div class="fk-spirit-metarow">' +
            '<span class="fk-spirit-badge" data-hook="stage">精灵邀请</span>' +
            '<div class="fk-spirit-score"><span>得分</span> <b data-hook="score">100</b><i>/ 1000</i></div>' +
          '</div>' +
          '<div class="fk-spirit-timer" role="progressbar" aria-label="剩余时间" aria-valuemin="0" aria-valuemax="20" data-hook="timer"><div class="fk-spirit-timefill" data-hook="timefill"></div></div>' +
          '<div class="fk-spirit-stats">' +
            '<span>⏱ <b data-hook="time">20.0</b> 秒</span>' +
            '<span>消除 <b data-hook="cleared">0</b> 块</span>' +
            '<span>金币 <b data-hook="coins">100</b></span>' +
          '</div>' +
          '<div class="fk-spirit-legend" data-hook="legend" aria-label="点心种类"></div>' +
          '<div class="fk-spirit-board" data-hook="board" role="group" aria-label="点心棋盘"></div>' +
          '<div class="fk-spirit-hint" data-hook="hint" aria-live="polite"></div>' +
          '<div class="fk-spirit-actions">' +
            '<button type="button" class="fk-spirit-btn primary" data-act="toggle" data-hook="toggle">开始</button>' +
            '<button type="button" class="fk-spirit-btn" data-act="finish" data-hook="finish">提前结算</button>' +
          '</div>' +
        '</div>' +
         '<div class="fk-spirit-result" data-region="result" hidden></div>' +
         '<div class="fk-spirit-welcome" data-region="welcome" hidden></div>' +
         '<div class="fk-spirit-empty" data-region="empty" hidden></div>' +
        '<button type="button" class="fk-spirit-back" data-act="close">← 返回厨房</button>' +
      '</div>';

    const els = {
      card: overlay.querySelector('.fk-spirit-card'),
      game: overlay.querySelector('[data-region="game"]'),
      result: overlay.querySelector('[data-region="result"]'),
      welcome: overlay.querySelector('[data-region="welcome"]'),
      empty: overlay.querySelector('[data-region="empty"]'),
      stage: overlay.querySelector('[data-hook="stage"]'),
      score: overlay.querySelector('[data-hook="score"]'),
      timer: overlay.querySelector('[data-hook="timer"]'),
      timefill: overlay.querySelector('[data-hook="timefill"]'),
      time: overlay.querySelector('[data-hook="time"]'),
      cleared: overlay.querySelector('[data-hook="cleared"]'),
      coins: overlay.querySelector('[data-hook="coins"]'),
      legend: overlay.querySelector('[data-hook="legend"]'),
      board: overlay.querySelector('[data-hook="board"]'),
      hint: overlay.querySelector('[data-hook="hint"]'),
      toggle: overlay.querySelector('[data-hook="toggle"]'),
      finish: overlay.querySelector('[data-hook="finish"]'),
    };

    // Legend: names/emojis come from KitchenSpirit, never from original assets.
    els.legend.innerHTML = S.KIND_NAMES.map(function (name, i) {
      const emoji = S.KIND_EMOJIS[i] || '';
      return '<span><span class="fk-spirit-legend-emoji" aria-hidden="true">' + esc(emoji) + '</span>' + esc(name) + '</span>';
    }).join('');

    const ui = {
       mode: 'game',
      game: null,
      stage: null,
      home: home,
      result: null,
      awarded: false,
      error: '',
      hint: '',
      armed: false,
      bad: -1,
      closed: false,
    };
    let lastFrame = 0;
    let intervalId = 0;
    let badTimer = 0;
    let prevFocus = doc.activeElement;
    let prevBodyOverflow = '';
    try { prevBodyOverflow = doc.body.style.overflow; } catch (e) {}
    try { if (ctx.lockScroll !== false) doc.body.style.overflow = 'hidden'; } catch (e) {}

    function save() {
      var ok = true;
      const fns = [ctx.onSave, ctx.save, ctx.onPersist];
      for (let i = 0; i < fns.length; i += 1) {
        if (typeof fns[i] === 'function') {
          try { if (fns[i](profile, home) === false) ok = false; } catch (e) { ok = false; }
        }
      }
      return ok;
    }

    function cloneHome() {
      try { return JSON.parse(JSON.stringify(home)); } catch (e) { return null; }
    }

    function restoreHome(snapshot) {
      if (!snapshot || !home || typeof home !== 'object') return false;
      Object.keys(home).forEach(function (key) { delete home[key]; });
      const copy = JSON.parse(JSON.stringify(snapshot));
      Object.keys(copy).forEach(function (key) { home[key] = copy[key]; });
      const stage = ui.stage != null ? ui.stage : (home.run && home.run.stage);
      ui.game = stage != null
        ? S.openGame(home, stage, Object.assign(openOptions(ctx), { medalRules: fairRecorder }))
        : null;
      return !!ui.game;
    }

    function hintFor(st) {
      if (ui.hint) return ui.hint;
      if (!st) return '';
      if (st.status === 'ready') {
        return ui.armed ? '就绪！点两块相连的相同点心，计时随即开始～' : '点「开始」或直接点两块相连的相同点心，20 秒内消得越多金币越高！';
      }
      if (st.paused) return '已暂停，点「继续」接着玩～';
      if (st.status === 'finished') return '';
      return '消得越多金币越高，目标 1000 金币～';
    }

    function updateLive(st) {
      if (!st) return;
      els.stage.textContent = '第 ' + st.stage + ' 关邀请';
      els.score.textContent = String(st.coins);
      els.time.textContent = (Math.max(0, st.timeLeftMs) / 1000).toFixed(1);
      els.timefill.style.width = Math.max(0, Math.min(100, st.timePercent)) + '%';
      els.timefill.classList.toggle('low', st.timeLeftMs <= 5000);
      try {
        els.timer.setAttribute('aria-valuenow', String(Math.max(0, st.timeLeftMs / 1000).toFixed(1)));
      } catch (e) {}
      els.cleared.textContent = String(st.cleared);
      els.coins.textContent = String(st.coins);
      els.board.classList.toggle('armed', !!ui.armed && st.status === 'ready');
      const label = st.status === 'finished' ? '已完成' : (!st.started ? '开始' : (st.paused ? '继续' : '暂停'));
      els.toggle.textContent = label;
      els.toggle.disabled = st.status === 'finished';
      els.finish.disabled = !st.started || st.status === 'finished';
    }

    function renderBoard(st) {
      if (!st || !Array.isArray(st.board)) {
        els.board.innerHTML = '';
        return;
      }
      const parts = [];
      for (let r = 0; r < st.height; r += 1) {
        const row = st.board[r] || [];
        for (let c = 0; c < st.width; c += 1) {
          const kind = row[c];
          const emoji = S.KIND_EMOJIS[kind] || '';
          const name = S.KIND_NAMES[kind] || '点心';
          const index = r * st.width + c;
          const label = name + '，第 ' + (r + 1) + ' 行第 ' + (c + 1) + ' 列';
          parts.push(
            '<button type="button" class="fk-spirit-cell' + (ui.bad === index ? ' bad' : '') + '"' +
              ' data-row="' + r + '" data-col="' + c + '" data-kind="' + kind + '"' +
              ' aria-label="' + esc(label) + '" title="' + esc(name) + '">' +
              '<span class="fk-spirit-emoji" aria-hidden="true">' + esc(emoji) + '</span>' +
            '</button>'
          );
        }
      }
      els.board.innerHTML = parts.join('');
    }

    function renderGame() {
      els.game.hidden = false;
      els.result.hidden = true;
      els.welcome.hidden = true;
      els.empty.hidden = true;
      if (!ui.game) return;
      const st = ui.game.getState();
      renderBoard(st);
      updateLive(st);
      els.hint.textContent = hintFor(st);
    }

    function renderResult() {
      els.game.hidden = true;
      els.empty.hidden = true;
      els.welcome.hidden = true;
      els.result.hidden = false;
      const r = ui.result || {};
      const reason = REASON_TEXT[r.reason] || '结束';
      const nextStage = home.invites.length ? home.invites[0] : null;
      let html =
        '<div class="fk-spirit-result-badge">🎉 本局结束 · ' + esc(reason) + '</div>' +
        '<div class="fk-spirit-result-main">' +
          '<div class="fk-spirit-result-label">获得金币</div>' +
          '<div class="fk-spirit-result-coins"><span class="fk-spirit-coinmark" aria-hidden="true">币</span>' + esc(r.bonus || 0) + '</div>' +
        '</div>' +
        '<div class="fk-spirit-result-stats">' +
          '<div><b>' + esc(r.cleared || 0) + '</b><span>消除块数</span></div>' +
          '<div><b>' + esc(r.moves || 0) + '</b><span>消除次数</span></div>' +
          '<div><b>' + esc(r.stage || ui.stage || '') + '</b><span>邀请关卡</span></div>' +
        '</div>';
      if (ui.error) html += '<div class="fk-spirit-error">' + esc(ui.error) + '</div>';
      html += '<div class="fk-spirit-hint">' + (nextStage != null
        ? '还有 ' + home.invites.length + ' 张精灵邀请（下一张：第 ' + esc(nextStage) + ' 关）'
        : '邀请用完了～继续通关第 100、200… 关还会再收到邀请') + '</div>';
      if (nextStage != null && ui.awarded) {
        html += '<button type="button" class="fk-spirit-btn primary fk-spirit-again" data-act="again">再来一局 · 第 ' + esc(nextStage) + ' 关邀请</button>';
      }
      els.result.innerHTML = html;
    }

    function renderEmpty() {
      els.game.hidden = true;
      els.result.hidden = true;
      els.welcome.hidden = true;
      els.empty.hidden = false;
      const next = nextInviteNumber(profile);
      els.empty.innerHTML =
        '<div class="fk-spirit-empty-icon" aria-hidden="true">🧚</div>' +
        '<h3 class="fk-spirit-empty-title">还没有精灵邀请</h3>' +
        '<div class="fk-spirit-empty-text">通关第 <b>100、200、300…</b> 关后会收到一张邀请，可以先留着，回到家园再来找精灵玩「点心消消乐」。' +
          (next != null ? '<br>当前已解锁到第 <b>' + esc(Math.max(1, Math.floor(Number(profile.unlocked) || 1))) + '</b> 关，下一张邀请在第 <b>' + esc(next) + '</b> 关。' : '') +
        '</div>' +
        '<div class="fk-spirit-empty-rule">每消除一块点心 +5 金币，最高 1000 金币；20 秒内消得越多越好。</div>';
    }

    function renderWelcome() {
      els.game.hidden = true;
      els.result.hidden = true;
      els.empty.hidden = true;
      els.welcome.hidden = false;
      const stage = ui.stage || home.invites[0] || '';
      els.welcome.innerHTML =
        '<div class="fk-spirit-welcome-icon" aria-hidden="true">🧚</div>' +
        '<h3 class="fk-spirit-welcome-title">倪倪的精灵奖励关</h3>' +
        '<div class="fk-spirit-welcome-text">第 <b>' + esc(stage) + '</b> 关的邀请已经送到家园啦！<br>现在去玩一局「点心消消乐」，还是先把邀请留着？</div>' +
        '<div class="fk-spirit-welcome-rule">20 秒内点上下左右相连的同款点心；每消一块 +5 金币，最高 1000 金币。邀请会保留到你真正开始消除。</div>' +
        '<div class="fk-spirit-actions"><button type="button" class="fk-spirit-btn" data-act="later">稍后再玩</button><button type="button" class="fk-spirit-btn primary" data-act="go">去消消乐</button></div>';
    }

    function render() {
       if (ui.mode === 'result') renderResult();
       else if (ui.mode === 'welcome') renderWelcome();
       else if (ui.mode === 'empty') renderEmpty();
       else renderGame();
    }

    function finalizeReceipt(receipt) {
      if (!receipt) return;
      ui.mode = 'result';
      ui.result = receipt;
      lastFrame = 0;
      if (ui.awarded) {
        render();
        return;
      }
      const coinsBefore = profile && typeof profile === 'object' ? Number(profile.coins) || 0 : 0;
      const homeBefore = cloneHome();
      try {
        if (typeof ctx.onCoins === 'function') ctx.onCoins(receipt.bonus, receipt);
        else if (profile && typeof profile === 'object') profile.coins = (Number(profile.coins) || 0) + receipt.bonus;
        S.ackReceipt(home);
        ui.awarded = true;
        ui.error = '';
        if (save() === false) {
          if (profile && typeof profile === 'object') profile.coins = coinsBefore;
          restoreHome(homeBefore);
          ui.awarded = false;
          ui.error = '保存失败，金币奖励未入账，请清理浏览器存储空间后再试';
        }
      } catch (err) {
        ui.error = '金币奖励发放失败：' + (err && err.message ? err.message : String(err));
      }
      render();
    }

    function tick() {
      if (ui.closed || ui.mode !== 'game' || !ui.game) return;
      if (doc.hidden) return;
      const st = ui.game.getState();
      if (st.status !== 'playing' || st.paused) return;
      const now = nowMs();
      if (!lastFrame) { lastFrame = now; return; }
      const dt = Math.max(0, now - lastFrame);
      lastFrame = now;
      if (dt <= 0) return;
      ui.game.tick(dt);
      const st2 = ui.game.getState();
      if (st2.status === 'finished') {
        finalizeReceipt(st2.receipt || ui.game.getReceipt());
      } else {
        updateLive(st2);
      }
    }

    function startTicker() {
      stopTicker();
      if (win && typeof win.setInterval === 'function') intervalId = win.setInterval(tick, 100);
    }

    function stopTicker() {
      if (intervalId && win && typeof win.clearInterval === 'function') win.clearInterval(intervalId);
      intervalId = 0;
    }

    function close(reason) {
      if (ui.closed) return;
      if (ui.mode === 'welcome' && reason !== 'later' && ui.stage != null) {
        let deferred = false;
        if (typeof S.deferInvite === 'function') {
          deferred = !!S.deferInvite(home, ui.stage);
        } else {
          if (!home.deferred46 || typeof home.deferred46 !== 'object') home.deferred46 = {};
          home.deferred46[ui.stage] = 1;
          deferred = true;
        }
        if (deferred) {
          try { save(); } catch (e) {}
        }
      }
      ui.closed = true;
      try {
        if (ui.mode === 'game' && ui.game) {
          const st = ui.game.getState();
          if (st.status === 'playing' && !st.paused) ui.game.pause();
          save();
        }
      } catch (e) {}
      stopTicker();
      if (badTimer && win && typeof win.clearTimeout === 'function') win.clearTimeout(badTimer);
      badTimer = 0;
      try {
        if (typeof overlay.close === 'function' && overlay.open) overlay.close();
      } catch (e) {}
      try { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); } catch (e) {}
      try { doc.body.style.overflow = prevBodyOverflow; } catch (e) {}
      try {
        if (prevFocus && typeof prevFocus.focus === 'function' && prevFocus.isConnected) prevFocus.focus({ preventScroll: true });
      } catch (e) {}
      active = null;
      activeDoc = null;
      if (typeof ctx.onClose === 'function') {
        try { ctx.onClose(reason || 'close'); } catch (e) {}
      }
    }

    function onOverlayClick(e) {
      const target = e.target;
      if (!target || typeof target.closest !== 'function') return;
      const actEl = target.closest('[data-act]');
      if (actEl) {
        const act = actEl.getAttribute('data-act');
        if (act === 'close') { e.preventDefault(); close('button'); return; }
        if (act === 'toggle') { e.preventDefault(); togglePlay(); return; }
        if (act === 'finish') { e.preventDefault(); requestFinish(); return; }
        if (act === 'again') { e.preventDefault(); playAgain(); return; }
        if (act === 'go') { e.preventDefault(); goFair(); return; }
        if (act === 'later') { e.preventDefault(); laterFair(); return; }
        return;
      }
      const cell = target.closest('.fk-spirit-cell');
      if (cell && ui.mode === 'game' && ui.game) {
        e.preventDefault();
        if (ui.bad >= 0) { ui.bad = -1; }
        tapCell(Number(cell.getAttribute('data-row')), Number(cell.getAttribute('data-col')));
        return;
      }
      if (target === overlay) {
        // 点遮罩关闭；点卡片空白不会走到这里。
        close('backdrop');
      }
    }

    function togglePlay() {
      if (!ui.game || ui.mode !== 'game') return;
      const st = ui.game.getState();
      if (st.status === 'finished') return;
      if (!st.started) {
        ui.armed = true;
        ui.hint = '';
        lastFrame = 0;
        render();
        return;
      }
      if (st.paused) {
        ui.game.resume();
        lastFrame = 0;
        ui.hint = '';
        render();
        return;
      }
      if (st.status === 'playing') {
        ui.game.pause();
        lastFrame = 0;
        ui.hint = '';
        render();
      }
    }

    function requestFinish() {
      if (!ui.game || ui.mode !== 'game') return;
      const res = ui.game.finish();
      if (!res || !res.ok) {
        ui.hint = '至少消除一次后才能提前结算～';
        render();
        return;
      }
      finalizeReceipt(res.receipt || ui.game.getReceipt());
    }

    function tapCell(row, col) {
      if (!ui.game || ui.mode !== 'game') return;
      const st = ui.game.getState();
      if (st.status === 'finished') return;
      if (st.paused) {
        ui.hint = '已暂停，点「继续」接着玩～';
        render();
        return;
      }
      const homeBefore = cloneHome();
      // trySweet() advances the clock before resolving the tap. Without this
      // call, a tap between two 100ms ticks discarded elapsed time.
      tick();
      if (!ui.game || ui.mode !== 'game') return;
      if (ui.game.getState().status === 'finished') return;
      const res = ui.game.tap(row, col);
      if (!res.ok) {
        if (res.reason === 'single') {
          ui.hint = '至少两块上下左右相连的相同点心才能消除～';
          ui.bad = row * S.WIDTH + col;
        } else if (res.reason === 'paused') {
          ui.hint = '已暂停，点「继续」接着玩～';
        } else {
          ui.hint = '';
        }
        render();
        if (badTimer && win && typeof win.clearTimeout === 'function') win.clearTimeout(badTimer);
        badTimer = win && typeof win.setTimeout === 'function'
          ? win.setTimeout(function () {
              badTimer = 0;
              if (ui.bad === row * S.WIDTH + col) {
                ui.bad = -1;
                if (!ui.closed && ui.mode === 'game') render();
              }
            }, 280)
          : 0;
        return;
      }
      ui.armed = false;
      ui.bad = -1;
      ui.hint = '消除 ' + res.group.length + ' 块，金币 +' + res.gained;
      const after = ui.game.getState();
      if (after.status === 'finished') {
        finalizeReceipt(after.receipt || res.receipt || ui.game.getReceipt());
      } else {
        if (save() === false) {
          restoreHome(homeBefore);
          ui.armed = false;
          ui.bad = -1;
          ui.hint = '保存失败，本次消除未生效，请清理浏览器存储空间后再试';
        }
        render();
      }
    }

    function playAgain() {
      if (ui.mode !== 'result' || !ui.awarded) return;
      const stage = pickStage(S, ctx, home);
      if (stage == null) { ui.mode = 'empty'; render(); return; }
       const g = S.openGame(home, stage, Object.assign(openOptions(ctx), { fromHome: !!ctx.fromHome, medalRules: fairRecorder }));
      if (!g) {
        if (home.receipt) { finalizeReceipt(home.receipt); return; }
        ui.mode = home.invites.length ? 'game' : 'empty';
        if (ui.mode === 'empty') render();
        else { ui.game = null; ui.mode = 'empty'; render(); }
        return;
      }
      ui.game = g;
      ui.stage = stage;
      ui.mode = 'game';
      ui.result = null;
      ui.awarded = false;
      ui.error = '';
      ui.hint = '';
      ui.armed = false;
      ui.bad = -1;
      lastFrame = 0;
      render();
    }

    function goFair() {
      if (ui.mode !== 'welcome') return;
      const stage = pickStage(S, ctx, home);
      if (stage == null) { ui.mode = 'empty'; render(); return; }
      const g = S.openGame(home, stage, Object.assign(openOptions(ctx), { fromHome: !!ctx.fromHome, medalRules: fairRecorder }));
      if (!g) {
        if (home.receipt) { finalizeReceipt(home.receipt); return; }
        ui.mode = home.invites.length ? 'welcome' : 'empty';
        render();
        return;
      }
      ui.game = g;
      ui.stage = stage;
      ui.mode = 'game';
      ui.hint = '';
      lastFrame = 0;
      render();
    }

    function laterFair() {
      if (ui.mode !== 'welcome') return;
      const stage = pickStage(S, ctx, home);
      if (stage == null) { close('later'); return; }
      if (typeof S.deferInvite === 'function') S.deferInvite(home, stage);
      else {
        if (!home.deferred46 || typeof home.deferred46 !== 'object') home.deferred46 = {};
        home.deferred46[stage] = 1;
      }
      save();
      close('later');
    }

    function onCancel(e) {
      if (e && typeof e.preventDefault === 'function') e.preventDefault();
      close('escape');
    }
    function onKeyDown(e) {
      if (e && e.key === 'Escape') {
        e.preventDefault();
        close('escape');
      }
    }
    function onVisibility() {
      lastFrame = 0;
      if (doc.hidden && ui.game && ui.mode === 'game') {
        const st = ui.game.getState();
        if (st.status === 'playing' && !st.paused) {
          ui.game.pause();
          save();
          render();
        }
      } else if (!doc.hidden && ui.game && ui.mode === 'game') {
        render();
      }
    }

    overlay.addEventListener('click', onOverlayClick);
    overlay.addEventListener('cancel', onCancel);
    overlay.addEventListener('keydown', onKeyDown);
    doc.addEventListener('visibilitychange', onVisibility);

    // ---------- mount ----------
    doc.body.appendChild(overlay);
    try {
      if (typeof overlay.showModal === 'function') overlay.showModal();
      else overlay.setAttribute('open', '');
    } catch (e) {
      overlay.setAttribute('open', '');
    }
    try { els.card.focus({ preventScroll: true }); } catch (e) {}

    const control = {
      overlay: overlay,
      close: function () { close('api'); },
      getState: function () {
        return {
          mode: ui.mode,
          stage: ui.stage,
          open: !!(overlay && overlay.parentNode),
          awarded: !!ui.awarded,
          receipt: ui.result || null,
          hint: els.hint ? els.hint.textContent : '',
          invites: home.invites.slice(),
          deferred: Object.keys(home.deferred46 || {}).map(function (key) { return Number(key); }),
          finished: home.finished,
          game: ui.game ? ui.game.getState() : null,
        };
      },
      getGame: function () { return ui.game; },
      render: render,
    };

    active = {
      overlay: overlay,
      doc: doc,
      api: control,
      close: function () { close('replaced'); },
    };
    activeDoc = doc;

    // ---------- initial state ----------
       if (home.receipt) {
      // 上次结算后还没确认的回执：显示结算并发一次奖励。
      ui.mode = 'result';
      ui.result = home.receipt;
      render();
      finalizeReceipt(home.receipt);
       } else {
         const stage = pickStage(S, ctx, home);
         let game = null;
         // A refresh with an unfinished run resumes directly; only a fresh
         // home invitation shows the welcome choice card.
         if (stage != null && (home.run || !(ctx.fromHome || ctx.welcome))) {
           game = S.openGame(home, stage, Object.assign(openOptions(ctx), { medalRules: fairRecorder }));
         }
         if (game) {
        ui.mode = 'game';
        ui.game = game;
        ui.stage = stage;
        ui.hint = '';
        render();
         } else if (stage != null && (ctx.fromHome || ctx.welcome)) {
           ui.mode = 'welcome';
           ui.stage = stage;
           render();
         } else {
        ui.mode = 'empty';
        render();
      }
    }
    startTicker();
    return control;
  }

  function close() {
    if (active && typeof active.close === 'function') active.close();
  }
  function isOpen() {
    return !!(active && active.overlay && active.overlay.parentNode);
  }
  function getActive() {
    return active ? active.api : null;
  }

  const api = {
    openInvite: openInvite,
    open: openInvite,
    close: close,
    isOpen: isOpen,
    getActive: getActive,
    version: '1.0.0',
  };

  root.KitchenSpiritUI = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
