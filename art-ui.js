// PNG view layer for the existing CloudArt / CloudFood slots. No game or save state.
(() => {
  'use strict';
  const png = key => `art/ui/${key}.webp?v=27`;
  const guests = ['rongrong', 'nuonuo', 'jiujiu', 'dudu'];
  const icons = new Set('brand village coin gem timer plate supply gacha closet medals moreGames pause down prank bun tip'.split(' '));
  window.CloudArt = {
    icon(key) {
      const name = icons.has(key) ? key : 'brand';
      return `<img class="ui-icon" src="${png('ui-' + name)}" alt="" draggable="false">`;
    },
    guest(i) {
      const name = guests[i] || guests[0];
      return `<img class="ui-guest" src="art/character-${name}-full.webp?v=26" alt="" draggable="false">`;
    }
  };
  window.CloudFood = {
    icon(menu, id) {
      const food = window.KitchenCore.MENUS[menu]?.foods[id];
      if (!food || !Number.isInteger(menu) || !Number.isInteger(id)) return '';
      const alt = food.name.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
      return `<img class="cloud-food" src="${png(`food-${menu}-${id}`)}" alt="${alt}" draggable="false">`;
    }
  };

  // Most panel pictograms share a text node with a price, label or countdown.
  // Keep that text intact for textContent comparisons, aria labels and copying.
  const symbols = {
    '🪙':'emoji-coin', '💎':'gem', '👗':'closet', '🥬':'supply', '🏅':'medals', '🎁':'gift',
    '⏱':'timer', '🍽':'plate', '🍳':'egg', '🎴':'cards', '🧥':'jacket', '🎉':'party',
    '🏡':'village', '🏠':'svg-cabin', '🏘':'houses', '🏰':'castle', '🪵':'log', '🌱':'sprout',
    '✉':'mail', '💌':'mail', '🔌':'plug', '📖':'book', '📚':'books', '🗺':'map',
    '⭐':'star', '🌟':'star', '✅':'check', '✓':'check', '✨':'sparkle', '🔒':'medal-lock',
    '📊':'chart', '🕒':'clock', '📜':'scroll', '🔎':'search', '✦':'sparkle', '❀':'flower',
    '☾':'moon', '♢':'crystal', '♡':'heart', '✿':'daisy', '🌳':'tree', '🌼':'daisy',
    '🐚':'shell', '🌙':'moon', '👑':'crown', '🎈':'balloon', '☁':'cloud', '📷':'camera',
    '⚖':'scale', '📣':'megaphone', '🔨':'build', '🍡':'skewer', '🌿':'herb', '🍃':'leaf',
    '🪟':'window', '🐾':'paw', '💡':'bulb', '🤿':'dive', '🌸':'flower', '○':'circle',
    '🎛':'sliders', '🪞':'mirror', '📦':'box', '⬆':'up', '⬇':'down', '⤒':'top', '⤓':'bottom',
    '↩':'undo', '🔢':'sort', '💾':'save', '🥉':'medal-tier-1', '🥈':'medal-tier-2',
    '🥇':'medal-tier-3', '🌈':'medal-tier-4', '📌':'pin', '🔊':'volume', '🎵':'music',
    '🎶':'music', '🧭':'compass', '🗂':'folder', '♻':'recycle', '🔄':'reload', '📋':'clipboard',
    '🎬':'movie', '🧶':'yarn', '🔘':'game', '🌰':'chestnut', '←':'left', '→':'right',
    '✕':'close', '🧚':'fairy', '🍩':'donut', '🍪':'cookie', '🍬':'candy', '🧁':'cupcake'
  };
  const furniture = new Map(window.KitchenMeta.CATALOG.map(({name, id}) => [name, id]));
  const defaults = {'🪑':0, '🛋':1, '🛏':4, '🪴':92, '🧶':75};
  const glyphs = new RegExp(`[${Object.keys(symbols).join('')}🪑🛋🛏🪴🍓]\\uFE0F?`, 'gu');

  function furnitureId(slot, glyph) {
    // Unowned and filtered catalog rows lack data-id. Never infer IDs from row order.
    if (slot.matches('.fk-placed-tag')) return Number(slot.dataset.id);
    if (slot.matches('.fk-warehouse-emoji')) return Number(slot.parentElement.querySelector('[data-act="village-add"]').dataset.id);
    if (slot.matches('.fk-catalog-emoji, .fk-decor-emoji, .fk-flip-emoji')) {
      const label = slot.nextElementSibling?.textContent;
      if (furniture.has(label)) return furniture.get(label);
    }
    return defaults[glyph];
  }

  function artKey(slot, glyph) {
    if (glyph === '🍓') return 'food-0-0';
    if (glyph in defaults) {
      const id = furnitureId(slot, glyph);
      if (glyph !== '🧶' || slot.matches('.fk-catalog-emoji, .fk-decor-emoji, .fk-flip-emoji, .fk-warehouse-emoji, .fk-placed-tag')) return `furniture-${id}`;
    }
    if (glyph === '🎉' && slot.dataset.panel === 'banquet') return 'ui-banquet';
    return `ui-${symbols[glyph]}`;
  }

  function illustrate(node) {
    const slot = node.parentElement;
    if (!slot || slot.matches('.ui-glyph, textarea, script, style, option') || slot.isContentEditable) return;
    const text = node.data;
    let start = 0;
    const parts = [];
    for (const match of text.matchAll(glyphs)) {
      const icon = document.createElement('span');
      icon.className = 'ui-glyph';
      icon.textContent = match[0];
      icon.style.backgroundImage = `url("${png(artKey(slot, match[0].replace('\uFE0F', '')))}")`;
      if (match.index > start) parts.push(text.slice(start, match.index));
      parts.push(icon);
      start = match.index + match[0].length;
    }
    if (start) node.replaceWith(...parts, text.slice(start));
  }

  // Only inspect newly rendered panel/overlay content, never the board or timer loop.
  function decorate(root) {
    if (root.nodeType === Node.TEXT_NODE) return illustrate(root);
    if (root.nodeType !== Node.ELEMENT_NODE || root.matches('.ui-glyph, script, style, img')) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(illustrate);
  }
  const watch = new MutationObserver(records => {
    for (const {addedNodes} of records) for (const node of addedNodes) {
      if (node.isConnected) decorate(node);
    }
  });
  const panel = {childList:true, subtree:true};
  for (const id of ['sheet', 'snack']) watch.observe(document.getElementById(id), panel);
  // The mini-games, news and gifts mount outside the regular dialog.
  const overlays = new MutationObserver(records => {
    for (const {addedNodes} of records) for (const node of addedNodes) {
      if (node.nodeType !== Node.ELEMENT_NODE || !node.isConnected || !node.matches('[class*="fk-"], [id^="fk-"]')) continue;
      decorate(node);
      watch.observe(node, panel);
    }
  });
  overlays.observe(document.body, {childList:true});
  overlays.observe(document.getElementById('scene'), {childList:true});
})();
