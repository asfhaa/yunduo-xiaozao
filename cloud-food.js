/* 云朵小灶 · 离线食物图标
 *
 * 这是一个不依赖 DOM、字体或外部资源的 SVG 工厂。每次调用都会返回一段
 * 可以直接塞进 innerHTML 的内联 SVG，菜单与 foodId 的排列和 kitchen-core
 * 的 4 族 × 4 级保持一致。
 */
(function (root) {
  'use strict';

  var menus = [
    [
      ['草莓', '草莓酱', '草莓蛋糕', '生日蛋糕'],
      ['面包', '黄油吐司', '三明治', '汉堡'],
      ['小鱼', '饭团', '寿司', '海鲜饭'],
      ['茶叶', '热茶', '抹茶奶茶', '抹茶圣代']
    ],
    [
      ['云朵苹果', '云朵果片', '云朵果挞', '云朵果派'],
      ['棉花蜂巢', '棉花蜜罐', '棉花松饼', '棉花松饼塔'],
      ['软糖牛油果', '软糖果片', '软糖吐司', '软糖蛋吐司'],
      ['云朵蓝莓', '云朵莓酱', '云朵莓酸奶', '云朵莓芭菲']
    ]
  ];

  var stroke = '#68483b';
  var cream = '#fff4da';
  var honey = '#f5b84e';
  var strawberry = '#ef6f76';
  var mint = '#9edfc1';
  var cocoa = '#aa6b4d';
  var berryPurple = '#7f6cb5';
  var leaf = '#71b986';
  var callSerial = 0;

  function esc(value) {
    return String(value).replace(/[&<>"']/g, function (character) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character];
    });
  }

  function defs(key) {
    return '<defs>' +
      '<linearGradient id="' + key + '-cream" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#fffdf2"/><stop offset="1" stop-color="#f4d9ad"/></linearGradient>' +
      '<linearGradient id="' + key + '-pink" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="#ffb2a8"/><stop offset="1" stop-color="#e76570"/></linearGradient>' +
      '<linearGradient id="' + key + '-gold" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#ffe19a"/><stop offset="1" stop-color="#eea63d"/></linearGradient>' +
      '<linearGradient id="' + key + '-mint" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="#d7f5d8"/><stop offset="1" stop-color="#81cda9"/></linearGradient>' +
      '<filter id="' + key + '-shadow" x="-25%" y="-25%" width="150%" height="160%">' +
      '<feDropShadow dx="0" dy="2" stdDeviation="1.35" flood-color="#6b493c" flood-opacity=".22"/>' +
      '</filter>' +
      '</defs>';
  }

  function svg(menuIndex, foodId, title, body) {
    var key = 'cf-' + menuIndex + '-' + foodId + '-' + (++callSerial);
    var drawn = body.replace(/cf-\d+-\d+-/g, key + '-');
    return '<svg class="cloud-food" viewBox="0 0 64 64" role="img" aria-label="' + esc(title) + '">' +
      '<title>' + esc(title) + '</title>' + defs(key) +
      '<g stroke="' + stroke + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" filter="url(#' + key + '-shadow)">' + drawn + '</g>' +
      '</svg>';
  }

  function plate(fill) {
    return '<ellipse cx="32" cy="53" rx="23" ry="5" fill="' + (fill || '#f8dfb9') + '" stroke="' + stroke + '"/>' +
      '<path d="M12 52c2.5 3.7 37.5 3.7 40 0" fill="none" stroke="#e8bd83"/>';
  }

  function shine(x, y, r) {
    return '<ellipse cx="' + x + '" cy="' + y + '" rx="' + r + '" ry="' + (r * 0.48) + '" fill="#fffdf4" stroke="none" opacity=".78"/>';
  }

  function leafShape(x, y, rotate, size) {
    var s = size || 1;
    return '<path d="M' + x + ' ' + y + 'c' + (6 * s) + ' ' + (-8 * s) + ' ' + (12 * s) + ' ' + (-6 * s) + ' ' + (9 * s) + ' ' + (2 * s) + 'c' + (-3 * s) + ' ' + (5 * s) + ' ' + (-8 * s) + ' ' + (6 * s) + ' ' + (-9 * s) + ' ' + (4 * s) + 'z" fill="' + leaf + '" transform="rotate(' + (rotate || 0) + ' ' + x + ' ' + y + ')"/>';
  }

  function berryShape(x, y, size, color) {
    var s = size || 1;
    return '<path d="M' + x + ' ' + (y + 5 * s) + 'c-6 ' + (-8 * s) + ' 5 ' + (-13 * s) + ' 10 ' + (-6 * s) + 'c5 ' + (-7 * s) + ' 16 ' + (-2 * s) + ' 9 ' + (7 * s) + 'c-2 ' + (8 * s) + ' -14 ' + (10 * s) + ' -19 ' + (-1 * s) + 'z" fill="' + (color || strawberry) + '"/>' +
      '<path d="M' + (x + 7 * s) + ' ' + (y - 2 * s) + 'l-2 ' + (-4 * s) + 'm2 ' + (4 * s) + 'l5 ' + (-4 * s) + 'm-5 ' + (4 * s) + 'l-6 ' + (-1 * s) + '" fill="none" stroke="' + leaf + '"/>';
  }

  function sparkle(x, y, size) {
    var s = size || 1;
    return '<path d="M' + x + ' ' + (y - 4 * s) + 'v' + (8 * s) + 'M' + (x - 4 * s) + ' ' + y + 'h' + (8 * s) + '" fill="none" stroke="#e6a53e"/>';
  }

  function steam(x, y) {
    return '<path d="M' + x + ' ' + y + 'c-4 -4 4 -7 0 -12M' + (x + 8) + ' ' + (y + 2) + 'c-4 -4 4 -7 0 -12" fill="none" stroke="#d9a87e" opacity=".84"/>';
  }

  function signature(family, tier) {
    var b = '';
    if (family === 0 && tier === 0) {
      b = plate() + berryShape(20, 29, .8) + berryShape(32, 25, .9) + berryShape(40, 33, .62) + shine(34, 25, 3);
    } else if (family === 0 && tier === 1) {
      b = plate() + '<path d="M19 24h26l-2 24H21z" fill="url(#cf-0-1-pink)"/>' +
        '<path d="M18 24h28v6H18z" fill="url(#cf-0-1-gold)"/>' + '<path d="M22 20h20" fill="none" stroke-width="3"/>' +
        berryShape(28, 34, .47) + berryShape(37, 38, .39) + shine(26, 29, 2.3);
    } else if (family === 0 && tier === 2) {
      b = plate() + '<path d="M16 43l3-21h26l3 21z" fill="url(#cf-0-2-cream)"/>' +
        '<path d="M18 30h28v7H18z" fill="url(#cf-0-2-pink)"/>' + '<path d="M20 21c6-5 18-5 24 0" fill="none" stroke="#f5aaa0" stroke-width="4"/>' +
        berryShape(26, 20, .45) + berryShape(38, 19, .48) + shine(23, 26, 2);
    } else if (family === 0 && tier === 3) {
      b = plate() + '<path d="M17 44h30l-3-21H20z" fill="url(#cf-0-3-cream)"/>' +
        '<path d="M19 33h26" fill="none" stroke="' + strawberry + '" stroke-width="4"/>' + '<path d="M20 23c5-6 19-6 24 0" fill="none" stroke="' + strawberry + '" stroke-width="4"/>' +
        berryShape(25, 20, .4) + berryShape(38, 19, .38) + '<path d="M25 16v-7M32 16V7M39 17v-8" fill="none" stroke="#e9a23f"/><path d="M23 8h4M30 7h4M37 9h4" fill="none" stroke="#f5d27b"/>' + sparkle(15, 16, .6) + sparkle(48, 17, .65);
    } else if (family === 1 && tier === 0) {
      b = plate() + '<path d="M16 40c0-11 7-19 16-19s16 8 16 19c0 4-4 6-8 6H24c-4 0-8-2-8-6z" fill="url(#cf-1-0-gold)"/>' +
        '<path d="M24 27l-2 7m10-9v8m9-6l-2 7" fill="none" stroke="#d48842"/>' + shine(27, 27, 3);
    } else if (family === 1 && tier === 1) {
      b = plate() + '<path d="M18 45V25c0-3 2-5 5-5h18c3 0 5 2 5 5v20z" fill="url(#cf-1-1-cream)"/>' +
        '<path d="M19 32h26" fill="none" stroke="#e4b878"/>' + '<rect x="30" y="32" width="12" height="9" rx="2" fill="url(#cf-1-1-gold)"/>' + shine(23, 25, 2.5);
    } else if (family === 1 && tier === 2) {
      b = plate() + '<path d="M15 42h34l-4-8H19z" fill="url(#cf-1-2-gold)"/><path d="M19 34l4-9h18l4 9z" fill="url(#cf-1-2-cream)"/>' +
        '<path d="M20 31h24" fill="none" stroke="' + leaf + '" stroke-width="3"/><path d="M22 35h20" fill="none" stroke="' + strawberry + '" stroke-width="3"/>' + shine(26, 27, 2);
    } else if (family === 1 && tier === 3) {
      b = plate() + '<path d="M14 27c3-5 33-5 36 0l-2 6H16z" fill="url(#cf-1-3-gold)"/>' + '<path d="M17 33h30l-3 6H20z" fill="' + leaf + '"/>' + '<path d="M18 39h28l-3 7H21z" fill="#8a5a42"/>' + '<path d="M17 25c4-8 26-8 30 0" fill="url(#cf-1-3-cream)"/>' + shine(24, 20, 3);
    } else if (family === 2 && tier === 0) {
      b = plate() + '<path d="M14 34c8-10 24-11 32 0l7-5-2 8 2 8-7-5c-8 10-24 10-32 0l-7 5 2-8-2-8z" fill="url(#cf-2-0-mint)"/>' +
        '<circle cx="36" cy="34" r="2" fill="' + stroke + '" stroke="none"/>' + '<path d="M20 38c6 2 12 2 18 0" fill="none" stroke="#68a889"/>' + shine(28, 31, 2);
    } else if (family === 2 && tier === 1) {
      b = plate() + '<path d="M17 27l15-9 15 9-15 19z" fill="url(#cf-2-1-cream)"/>' + '<path d="M19 29h26" fill="none" stroke="#283d39" stroke-width="4"/>' + '<path d="M31 21l-4 4m10-4l-4 4" fill="none" stroke="#e4c28c"/>' + shine(28, 28, 2.4);
    } else if (family === 2 && tier === 2) {
      b = plate() + '<ellipse cx="32" cy="39" rx="22" ry="8" fill="#efe0bd"/><path d="M14 36h36" fill="none" stroke="#d3976e"/>' +
        '<ellipse cx="22" cy="34" rx="6" ry="8" fill="#f6f0d7"/><ellipse cx="22" cy="34" rx="3" ry="5" fill="#ef8b72"/>' + '<ellipse cx="33" cy="34" rx="6" ry="8" fill="#f6f0d7"/><ellipse cx="33" cy="34" rx="3" ry="5" fill="#9dcda9"/>' + '<ellipse cx="44" cy="34" rx="6" ry="8" fill="#f6f0d7"/><ellipse cx="44" cy="34" rx="3" ry="5" fill="#ef8b72"/>' + shine(19, 31, 1.7);
    } else if (family === 2 && tier === 3) {
      b = plate() + '<path d="M14 34c5-3 31-3 36 0v10c-5 7-31 7-36 0z" fill="url(#cf-2-3-cream)"/>' + '<path d="M14 35c8 5 28 5 36 0" fill="none" stroke="#d59f70"/>' +
        '<path d="M20 31c2-8 11-8 14-2 4-8 13-4 12 4" fill="' + strawberry + '"/>' + '<path d="M25 27c-3-4-7-3-8 1 4 3 7 3 8-1z" fill="' + leaf + '"/><path d="M38 28c4-4 8-2 8 2-4 2-7 1-8-2z" fill="' + leaf + '"/>' + shine(23, 39, 2.5);
    } else if (family === 3 && tier === 0) {
      b = plate() + leafShape(20, 39, -25, .9) + leafShape(29, 31, 12, .82) + leafShape(39, 40, 34, .92) + '<path d="M20 43c8-8 16-14 24-18" fill="none" stroke="#78ae7d"/>' + shine(29, 31, 2);
    } else if (family === 3 && tier === 1) {
      b = plate() + '<path d="M18 30h28v13c-3 5-25 5-28 0z" fill="url(#cf-3-1-cream)"/>' + '<path d="M18 30h28" fill="none" stroke="#d58f62" stroke-width="3"/>' + steam(26, 24) + '<path d="M20 27c-2 0-4 2-4 4m28-4c2 0 4 2 4 4" fill="none"/>' + shine(24, 33, 2.5);
    } else if (family === 3 && tier === 2) {
      b = plate() + '<path d="M21 18h22l-2 31H23z" fill="url(#cf-3-2-mint)"/>' + '<path d="M24 18h16l3-5H27z" fill="url(#cf-3-2-gold)"/>' + '<path d="M28 23v-9" fill="none" stroke="#d58f62" stroke-width="3"/>' + '<circle cx="28" cy="42" r="3" fill="#694a62"/><circle cx="37" cy="43" r="3" fill="#694a62"/><circle cx="31" cy="35" r="3" fill="#694a62"/><circle cx="40" cy="34" r="3" fill="#694a62"/>' + shine(26, 26, 2.1);
    } else {
      b = plate() + '<path d="M20 40c0-9 5-14 12-14s12 5 12 14z" fill="url(#cf-3-3-mint)"/>' + '<circle cx="32" cy="25" r="10" fill="#b9e8ca"/><circle cx="32" cy="23" r="7" fill="#7cbf9d"/>' + leafShape(37, 19, 24, .55) + sparkle(19, 24, .55) + shine(29, 20, 2.4);
    }
    return b;
  }

  function picnic(family, tier) {
    var b = '';
    if (family === 0 && tier === 0) {
      b = plate() + '<path d="M18 40c0-10 6-18 14-18s14 8 14 18c-3 4-25 4-28 0z" fill="url(#cf-0-0-mint)"/>' + '<path d="M32 22c-2-5 2-8 5-9" fill="none" stroke="' + leaf + '" stroke-width="3"/><path d="M35 15c5-3 9-1 8 4-4 2-7 1-8-4z" fill="' + leaf + '"/>' + '<path d="M28 28c4-3 7-3 10 0m-13 6c5-3 9-3 14 0" fill="none" stroke="#8bb878"/>' + shine(27, 27, 2.5);
    } else if (family === 0 && tier === 1) {
      b = plate() + '<path d="M17 41c3-8 9-12 15-12s12 4 15 12c-7 5-23 5-30 0z" fill="url(#cf-0-1-cream)"/>' + '<path d="M22 37c3 1 17 1 20 0" fill="none" stroke="#e3a057" stroke-width="4"/>' + '<path d="M31 29V18" fill="none" stroke="#8e9d67"/><path d="M31 19c-2-4 3-7 6-5-1 5-3 6-6 5z" fill="' + leaf + '"/>' + shine(25, 35, 2.1);
    } else if (family === 0 && tier === 2) {
      b = plate() + '<path d="M15 42c2-13 9-20 17-20s15 7 17 20z" fill="url(#cf-0-2-gold)"/>' + '<path d="M16 42h32" fill="none" stroke="#e37b63" stroke-width="3"/>' + berryShape(23, 26, .45, '#f28c70') + berryShape(36, 25, .42, '#f28c70') + '<path d="M21 38c7 3 16 3 23 0" fill="none" stroke="#f9e4b5" stroke-width="3"/>' + shine(27, 29, 2);
    } else if (family === 0 && tier === 3) {
      b = plate() + '<path d="M14 41c3-14 10-21 18-21s15 7 18 21c-8 5-28 5-36 0z" fill="url(#cf-0-3-pink)"/>' + '<path d="M17 37c8 4 22 4 30 0M20 30c7 3 17 3 24 0" fill="none" stroke="#fff0cf" stroke-width="3"/>' + '<path d="M20 42c8-2 16-2 24 0" fill="none" stroke="#d9546c" stroke-width="3"/>' + shine(26, 27, 2.5) + sparkle(48, 20, .6);
    } else if (family === 1 && tier === 0) {
      b = plate() + '<path d="M18 42V29c0-6 5-10 14-10s14 4 14 10v13c-6 5-22 5-28 0z" fill="url(#cf-1-0-gold)"/>' + '<path d="M22 28c7 3 13 3 20 0" fill="none" stroke="#d68c3e"/>' + '<path d="M26 34c2-2 4-2 6 0m5-4c2-2 4-2 6 0m-16 8c2-2 4-2 6 0" fill="none" stroke="#f8d26f"/>' + shine(25, 24, 2.5);
    } else if (family === 1 && tier === 1) {
      b = plate() + '<path d="M20 26c2-6 22-6 24 0v18c-7 4-17 4-24 0z" fill="url(#cf-1-1-gold)"/>' + '<path d="M20 27h24" fill="none" stroke="#d8903c" stroke-width="3"/>' + '<path d="M26 31c3 3 9 3 12 0" fill="none" stroke="#fff4c8" stroke-width="3"/>' + shine(25, 29, 2.5);
    } else if (family === 1 && tier === 2) {
      b = plate() + '<path d="M15 41c3-4 31-4 34 0v5H15z" fill="url(#cf-1-2-gold)"/>' + '<path d="M18 35c3-4 25-4 28 0v6H18z" fill="#f9dd8a"/>' + '<path d="M21 29c3-4 19-4 22 0v6H21z" fill="url(#cf-1-2-cream)"/>' + '<circle cx="25" cy="34" r="1.2" fill="#d68a42" stroke="none"/><circle cx="37" cy="40" r="1.2" fill="#d68a42" stroke="none"/>' + shine(25, 27, 2);
    } else if (family === 1 && tier === 3) {
      b = plate() + '<path d="M15 42c3-5 31-5 34 0v5H15z" fill="url(#cf-1-3-gold)"/>' + '<path d="M18 35c3-5 25-5 28 0v7H18z" fill="#f7d67b"/>' + '<path d="M21 28c3-5 19-5 22 0v7H21z" fill="url(#cf-1-3-cream)"/>' + '<path d="M25 22v-5m7 5v-7m7 7v-5" fill="none" stroke="#e1a048"/><circle cx="25" cy="15" r="2" fill="#ef8d68"/><circle cx="32" cy="13" r="2" fill="#9edfc1"/><circle cx="39" cy="15" r="2" fill="#ef8d68"/>' + shine(25, 25, 2);
    } else if (family === 2 && tier === 0) {
      b = plate() + '<path d="M19 42c-1-12 5-22 13-22s14 10 13 22c-7 5-19 5-26 0z" fill="url(#cf-2-0-mint)"/>' + '<path d="M32 20c-2-5 2-7 5-8" fill="none" stroke="#78a86d" stroke-width="3"/><path d="M36 13c5-2 8 1 7 5-4 2-7 0-7-5z" fill="' + leaf + '"/>' + '<path d="M27 27c-5 8-4 14 0 18m8-18c5 8 4 14 0 18" fill="none" stroke="#74a97f"/>' + shine(28, 25, 2.3);
    } else if (family === 2 && tier === 1) {
      b = plate() + '<path d="M14 36c8-10 28-10 36 0l-3 10H17z" fill="url(#cf-2-1-cream)"/>' + '<path d="M17 34c8 4 22 4 30 0" fill="none" stroke="#e09a61" stroke-width="3"/>' + leafShape(25, 35, -20, .5) + leafShape(36, 37, 30, .52) + '<circle cx="31" cy="32" r="4" fill="#f4b85e"/>' + shine(21, 34, 2.2);
    } else if (family === 2 && tier === 2) {
      b = plate() + '<path d="M15 38h34l-3 8H18z" fill="url(#cf-2-2-gold)"/>' + '<path d="M18 37c3-8 25-8 28 0z" fill="url(#cf-2-2-cream)"/>' + '<path d="M22 34c6-4 14-4 20 0" fill="none" stroke="#7fbd8d" stroke-width="4"/>' + '<path d="M27 30l4-6 4 6" fill="#9edfc1"/><circle cx="32" cy="27" r="1.6" fill="#f5b84e" stroke="none"/>' + shine(23, 31, 2.3);
    } else if (family === 2 && tier === 3) {
      b = plate() + '<path d="M14 39h36l-4 8H18z" fill="url(#cf-2-3-gold)"/>' + '<path d="M18 38c3-8 25-8 28 0z" fill="url(#cf-2-3-cream)"/>' + '<path d="M23 34c4-5 14-5 18 0" fill="none" stroke="#7fbd8d" stroke-width="4"/>' + '<ellipse cx="32" cy="27" rx="8" ry="6" fill="#f9e4b5"/><circle cx="32" cy="27" r="4" fill="#f2b65c"/>' + shine(24, 31, 2.2) + sparkle(47, 22, .55);
    } else if (family === 3 && tier === 0) {
      b = plate() + '<circle cx="22" cy="35" r="8" fill="url(#cf-3-0-pink)"/><circle cx="32" cy="29" r="9" fill="url(#cf-3-0-pink)"/><circle cx="42" cy="36" r="8" fill="url(#cf-3-0-pink)"/>' + '<path d="M28 22c2-4 5-5 8-4" fill="none" stroke="#7ca66f" stroke-width="3"/>' + shine(29, 26, 2.2);
    } else if (family === 3 && tier === 1) {
      b = plate() + '<path d="M19 25h26v20c-5 4-21 4-26 0z" fill="url(#cf-3-1-pink)"/>' + '<path d="M18 25h28v6H18z" fill="url(#cf-3-1-gold)"/>' + '<circle cx="27" cy="38" r="4" fill="#7f6cb5"/><circle cx="38" cy="37" r="3" fill="#7f6cb5"/>' + shine(24, 29, 2.3);
    } else if (family === 3 && tier === 2) {
      b = plate() + '<path d="M17 39c2-11 9-17 15-17s13 6 15 17H17z" fill="url(#cf-3-2-cream)"/>' + '<path d="M18 36c8-4 20-4 28 0" fill="none" stroke="#d0a173" stroke-width="3"/>' + '<circle cx="25" cy="31" r="4" fill="#7f6cb5"/><circle cx="34" cy="28" r="4" fill="#7f6cb5"/><circle cx="41" cy="32" r="3.5" fill="#7f6cb5"/>' + shine(27, 26, 2.1);
    } else {
      b = plate() + '<path d="M18 44c2-17 8-25 14-25s12 8 14 25z" fill="url(#cf-3-3-cream)"/>' + '<path d="M18 38c8 4 20 4 28 0M20 31c7 4 17 4 24 0" fill="none" stroke="#d99967" stroke-width="3"/>' + '<circle cx="26" cy="34" r="4" fill="#7f6cb5"/><circle cx="38" cy="27" r="4" fill="#7f6cb5"/><circle cx="34" cy="40" r="4" fill="#7f6cb5"/>' + leafShape(39, 18, 18, .52) + sparkle(16, 20, .55) + shine(27, 24, 2.2);
    }
    return b;
  }

  function icon(menuIndex, foodId) {
    if (menuIndex >= 2) {
      const food = root.KitchenCore?.MENUS[menuIndex]?.foods[foodId];
      if (!food) return '';
      return svg(menuIndex, foodId, food.name, plate(menuIndex === 2 ? '#c3eff6' : '#ffe1cd') +
        '<text x="50%" y="60%" text-anchor="middle" font-size="42">' + food.emoji + '</text>');
    }
    var menu = Number.isInteger(menuIndex) && menuIndex >= 0 && menuIndex < menus.length ? menuIndex : 0;
    var id = Number.isInteger(foodId) && foodId >= 0 && foodId < 16 ? foodId : 0;
    var family = Math.floor(id / 4);
    var tier = id % 4;
    var title = menus[menu][family][tier];
    return svg(menu, id, title, menu === 0 ? signature(family, tier) : picnic(family, tier));
  }

  root.CloudFood = { icon: icon };
}(typeof window !== 'undefined' ? window : globalThis));
