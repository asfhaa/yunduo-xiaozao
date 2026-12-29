(() => {
  'use strict';

  // Self-contained drawings: no shared SVG ids, even when a guest visits twice.
  function svg(title, drawing, viewBox = '0 0 48 48', weight = 1.9) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" role="img" focusable="false" fill="none" stroke="#603627" stroke-width="${weight}" stroke-linecap="round" stroke-linejoin="round"><title>${title}</title>${drawing}</svg>`;
  }

  function eyes(y, gap, blush) {
    return [-1, 1].map(side => `
      <g transform="translate(${60 + side * gap} ${y})" stroke="none">
        <ellipse cx="${side * 10}" cy="8" rx="6.7" ry="3.7" fill="${blush}"/>
        <ellipse rx="3.6" ry="5.1" fill="#47261f"/>
        <circle cx="-1.1" cy="-1.9" r="1.45" fill="#fffdf2"/>
      </g>`).join('');
  }

  function paws(fur, shade) {
    return [-1, 1].map(side => `
      <g transform="translate(${60 + side * 30} 89) scale(${side} 1)">
        <path fill="${fur}" d="M-12 1C-12-14 11-13 12 1Q12 8 5 8H-5Q-12 8-12 1Z"/>
        <path stroke="none" fill="${shade}" d="M-10 2Q0 7 10 0Q11 7 4 7H-5Q-10 7-10 2Z"/>
        <path stroke-width="1.5" d="M-4 7V3M3 7V3"/>
      </g>`).join('');
  }

  const guests = [
    svg('薄荷帽小橘猫', `
      <path fill="#64bfa8" d="M26 93Q25 65 60 64T94 93Q61 98 26 93Z"/>
      <path fill="#fff4cc" d="M36 71L47 88L60 79L73 88L84 71Z"/>
      <circle cx="60" cy="87" r="5.4" fill="#ffca4d"/>
      <path d="M58 89H62" stroke-width="1.6"/>
      <path fill="#ffb15d" d="M18 42C15 32 14 9 21 8Q28 5 44 21Q62 15 77 21Q94 6 100 10Q105 14 102 43C115 64 96 80 60 80S5 65 18 42Z"/>
      <path fill="#fb8979" stroke="#b86040" stroke-width="1.6" d="M24 35Q21 24 23 17L36 26ZM85 26L97 18Q99 27 96 35Z"/>
      <path fill="#da743a" stroke="none" d="M49 21Q49 34 55 32L57 20L61 20Q60 37 66 32L69 20ZM16 46Q38 48 16 53ZM17 57Q36 55 20 63ZM103 46Q83 48 104 53ZM103 57Q84 55 100 63Z"/>
      <path fill="#fff2cf" stroke="none" d="M23 65Q25 54 42 55C53 55 52 47 60 47S67 55 78 55Q95 54 97 65C85 82 35 83 23 65Z"/>
      ${eyes(48, 17, '#ff8e7c')}
      <path fill="#683627" stroke="none" d="M55 54Q60 51 65 54Q64 58 60 59Q56 58 55 54Z"/>
      <path d="M60 58V61M51 61Q55 68 60 61Q65 68 69 61M24 56L9 53M25 61L11 64M96 56L111 53M95 61L109 64" stroke-width="2"/>
      <g transform="rotate(-12 54 20)">
        <path fill="#478f82" d="M51 11Q47 2 54 3L58 12Z"/>
        <path fill="#74cbb1" d="M33 23C19 13 41 7 55 8C75 8 86 21 74 24Q50 20 33 23Z"/>
        <path fill="#469e8e" d="M33 22Q52 17 75 23L73 28Q53 23 34 27Z"/>
        <path stroke="#c2f1d5" d="M36 16Q41 13 47 13"/>
        <circle cx="70" cy="18" r="4" fill="#ffcf55" stroke-width="1.6"/>
      </g>
      ${paws('#fff0d2', '#efc08c')}`, '0 0 120 100', 2.55),

    svg('花朵奶油兔', `
      <path fill="#ee7770" d="M26 93Q28 67 60 67T94 93Q60 98 26 93Z"/>
      <path stroke="#ffb594" stroke-width="4" d="M46 81V92M74 81V92M39 88H81"/>
      <path fill="#fff7e4" d="M32 38C15 3 34-10 49 22L52 31Q60 29 68 31C79-12 104-2 88 38C116 69 91 81 60 81S4 69 32 38Z"/>
      <path fill="#ffb09b" stroke="none" d="M36 35C24 9 35 3 46 32ZM74 32C84 3 96 10 84 35Z"/>
      <path stroke="none" fill="#f4dab7" d="M24 63Q33 75 60 75T96 63Q91 80 60 80T24 63Z"/>
      ${eyes(54, 16, '#ffab9d')}
      <path fill="#e58272" stroke-width="1.6" d="M56 58Q60 56 64 58Q64 61 60 62Q56 61 56 58Z"/>
      <path d="M60 62V63M53 64Q56 68 60 63Q64 68 67 64" stroke-width="2"/>
      <path fill="#ef7b68" d="M60 85C41 72 40 97 51 93L60 89C79 102 80 77 69 81Z"/>
      <circle cx="60" cy="87" r="4.8" fill="#ffd363"/>
      <g transform="translate(82 33) rotate(12)">
        <path fill="#8bc675" d="M-5 1Q-18 2-16-12Q-4-11-5 1ZM4 4Q17-5 20 8Q10 14 4 4Z"/>
        <path fill="#ff9685" stroke-width="2.1" d="M-5-6C-6-16 6-16 5-6C14-12 18 0 8 2C16 10 5 16 0 7C-5 16-16 10-8 2C-18 0-14-12-5-6Z"/>
        <circle r="4.5" fill="#ffda57" stroke-width="1.7"/>
      </g>
      ${paws('#fff8e8', '#f1d6b9')}`, '0 0 120 100', 2.55),

    svg('圆眼镜蜂蜜熊', `
      <path fill="#e3a044" d="M25 93Q27 65 60 67Q93 65 95 93Q60 98 25 93Z"/>
      <circle cx="27" cy="28" r="16" fill="#ba7450"/>
      <circle cx="93" cy="28" r="16" fill="#ba7450"/>
      <g fill="#7c4636" stroke="none"><circle cx="27" cy="28" r="9"/><circle cx="93" cy="28" r="9"/></g>
      <path fill="#cf8555" d="M16 52C16 28 34 16 60 16S104 28 104 52Q104 80 60 80T16 52Z"/>
      <path fill="#ae6242" stroke="none" d="M18 55Q23 72 60 73T102 55Q100 79 60 79T18 55Z"/>
      <path stroke="#f7b378" stroke-width="3.3" d="M37 29Q42 25 48 25M33 33L32 34"/>
      ${eyes(47, 17, '#f49672')}
      <ellipse cx="60" cy="62" rx="18" ry="13.6" fill="#ffdfad" stroke="none"/>
      <g stroke="#432c2a" stroke-width="2.6">
        <circle cx="42" cy="47" r="13.2"/><circle cx="78" cy="47" r="13.2"/>
        <path d="M55 46Q60 42 65 46M29 44L19 40M91 44L101 40"/>
      </g>
      <path d="M34 43L38 39M70 43L74 39" stroke="#ffe6ba" stroke-width="2"/>
      <path fill="#4e2b25" d="M54 56Q60 53 66 56Q66 60 60 62Q54 60 54 56Z"/>
      <path d="M60 62V65M54 65Q60 70 66 65" stroke-width="2"/>
      <path fill="#679c9e" d="M31 75Q60 84 89 75L86 83Q61 92 34 83Z"/>
      <path fill="#94c7bd" d="M67 80L81 91L69 97L61 85Z"/>
      <g transform="translate(71 17) rotate(18)" stroke-width="1.8">
        <path fill="#fffcec" d="M0-3C-17-12-5-20 0-8C4-20 16-12 1-3Z"/>
        <ellipse rx="10.4" ry="7.2" fill="#ffcf48"/>
        <path stroke-width="3.8" d="M2-6Q-1 0 2 6M7-4Q5 0 7 4"/>
        <circle cx="-6" cy="-1" r="1.3" fill="#603627" stroke="none"/>
      </g>
      ${paws('#d99360', '#ae6242')}`, '0 0 120 100', 2.55)
  ];

  const icons = {
    brand: svg('云朵小灶', `
      <path fill="#fff8dd" d="M12 24C1 17 8 7 16 11C18 0 32 2 33 12C44 9 47 22 36 24Z"/>
      <path fill="#ffd177" d="M9 25H4C1 25 2 33 11 32M39 25H44C47 25 46 33 37 32"/>
      <path fill="#f27757" d="M8 24H40L38 36Q37 43 29 43H19Q11 43 10 36Z"/>
      <path fill="#c9533a" stroke="none" d="M12 36Q24 42 37 35Q36 42 29 42H19Q13 42 12 36Z"/>
      <rect x="6" y="20" width="36" height="6" rx="3" fill="#ffb351"/>
      <path fill="#83bf80" d="M24 20Q12 20 13 12Q22 11 24 20Q25 10 36 9Q34 20 24 20Z"/>
      <path stroke-width="3" d="M17 31V33M31 31V33"/><path d="M21 34Q24 38 27 34"/>`),

    village: svg('村庄', `
      <path fill="#94c568" d="M9 40C-1 40 1 29 6 27Q4 19 13 21L34 24Q43 18 42 29C49 32 46 41 39 40Z"/>
      <path fill="#ffe5a9" d="M10 20H38V41H10Z"/>
      <path fill="#db7952" d="M29 13V6H36V17Z"/>
      <path fill="#f48156" d="M4 20L21 6Q24 3 27 6L44 20Q45 25 39 24L24 12L9 24Q3 25 4 20Z"/>
      <path stroke="#ffd397" stroke-width="2.3" d="M12 16L22 8"/>
      <circle cx="24" cy="21" r="3.5" fill="#9bdee6"/>
      <path fill="#ab6a46" d="M18 41V34A6 6 0 0 1 30 34V41Z"/>
      <path d="M6 41H42M26 35H27"/>`),

    coin: svg('金币', `
      <circle cx="24" cy="25" r="20" fill="#db842c"/>
      <circle cx="24" cy="22.5" r="19.5" fill="#ffd34d"/>
      <circle cx="24" cy="22.5" r="14.7" stroke="#c97227" fill="#ffb134" stroke-width="1.6"/>
      <path fill="#ffed86" stroke="#ae5e23" stroke-width="1.6" d="M24 11L28 18L36 20L30 26L31 34L24 30L17 34L18 26L12 20L20 18Z"/>
      <path stroke="#fff3a1" stroke-width="2.8" d="M10 14Q14 8 21 6M7 21L7.5 19"/>`),

    gem: svg('宝石', `
      <path fill="#64d9e2" d="M3 19L13 7H35L45 19L24 43Z"/>
      <path stroke="none" fill="#3996ce" d="M4 19H44L24 42Z"/>
      <path stroke="none" fill="#b1fff3" d="M4 19L13 8H24L15 19Z"/>
      <path fill="#68ede6" stroke="#336b88" stroke-width="1.5" d="M24 8L15 19L24 42L33 19Z"/>
      <path d="M4 19H44M13 8L15 19M35 8L33 19" stroke="#336b88" stroke-width="1.5"/>
      <path stroke="#f8ffff" stroke-width="2.5" d="M12 12V19M8.5 15.5H15.5M19 23L22 30"/>`),

    timer: svg('计时器', `
      <path fill="#ffd160" d="M21 12V7H27V12M34 14L39 8L44 13L39 19"/>
      <rect x="17" y="3" width="14" height="6" rx="2" fill="#ffba51"/>
      <circle cx="24" cy="27" r="18.5" fill="#ef7652"/>
      <circle cx="24" cy="27" r="14" fill="#fff8d9"/>
      <path fill="#ffcf71" stroke="none" d="M24 14A13 13 0 0 1 37 27H24Z"/>
      <path d="M24 16V18M24 36V38M13 27H15M33 27H35M24 20V27L30 31" stroke-width="2.4"/>
      <circle cx="24" cy="27" r="2" fill="#ee6b47"/>`),

    plate: svg('餐盘', `
      <circle cx="24" cy="24" r="15.6" fill="#fffce9"/>
      <circle cx="24" cy="24" r="11.6" fill="#cce5d6" stroke="#67a799" stroke-width="1.5"/>
      <circle cx="25" cy="25.5" r="9.5" stroke="none" fill="#fff8df"/>
      <path fill="#ffca66" d="M2 8V18Q2 21 5 22L3.5 39Q5 44 8 40L7 22Q10 21 10 18V8M6 8V17M42 7Q38 10 38 21Q38 25 41 25L40 39Q42 44 45 39V9Q45 6 42 7Z"/>
      <path d="M2 16H10"/>`),

    moreGames: svg('更多游戏', `
      <path d="M24 16C22 3 33 12 34 4"/>
      <path fill="#a6a5ec" d="M14 12Q18 11 24 14Q30 11 34 12C41 14 47 34 44 40Q40 46 31 35H17Q8 46 4 40C1 34 7 14 14 12Z"/>
      <path fill="#d6ceff" stroke="none" d="M5 34Q8 13 16 13Q24 17 32 13Q39 13 43 33Q37 30 30 31H18Q9 30 5 34Z"/>
      <path fill="#fff9e1" d="M12 19H17V23H21V28H17V32H12V28H8V23H12Z"/>
      <circle cx="29" cy="27" r="3.3" fill="#ffcc55"/><circle cx="36" cy="22" r="3.3" fill="#fa7468"/>`),

    medals: svg('勋章', `
      <path fill="#ef6e5d" d="M13 23L6 42L15 39L20 45L25 28L29 45L35 39L43 42L35 23Z"/>
      <circle cx="24" cy="19.5" r="16.5" fill="#ffbe40"/>
      <circle cx="24" cy="19.5" r="12.5" fill="#ffe783" stroke="#c57a30" stroke-width="1.5"/>
      <path fill="#ffa740" stroke="#ad6028" stroke-width="1.5" d="M24 9L27 16L34 17L29 22L30 29L24 25L18 29L19 22L14 17L21 16Z"/>
      <path stroke="#fff8bf" stroke-width="2.4" d="M11 15Q13 9 19 6"/>`),

    supply: svg('补给篮', `
      <path fill="#ffad46" d="M12 31L6 16Q7 10 14 12L26 29ZM24 26L33 8C38 2 46 8 43 15L36 31Z"/>
      <path d="M33 11L37 14M30 17L34 20M9 20L13 18" stroke="#a45529"/>
      <path fill="#8bc260" d="M10 13C-2 12 4 2 9 8C8 0 19 3 12 13ZM24 25C8 18 16 7 21 13C24 3 34 11 27 17Q36 18 24 25Z"/>
      <path fill="#ed9d4d" d="M6 26H42L39 40Q38 44 34 44H14Q10 44 9 40Z"/>
      <path d="M17 31L18 39M24 31V39M31 31L30 39" stroke="#a05a33" stroke-width="2.5"/>
      <rect x="3" y="22" width="42" height="7" rx="3" fill="#ffce77"/>`),

    gacha: svg('扭蛋机', `
      <circle cx="24" cy="18" r="15" fill="#d4f6ef"/>
      <circle cx="17" cy="20" r="6" fill="#f88981"/><circle cx="31" cy="19" r="6.5" fill="#a7a4ed"/>
      <circle cx="24" cy="24" r="6" fill="#ffd260"/>
      <path stroke="#fff" stroke-width="3.2" d="M14 13Q16 9 20 8"/>
      <path fill="#ef7561" d="M11 27H37L41 42Q41 45 38 45H10Q7 45 7 42Z"/>
      <rect x="9" y="25" width="30" height="5" rx="2.5" fill="#ffc166"/>
      <path fill="#814139" d="M12 41V38Q12 33 17 33Q22 33 22 38V41Z"/>
      <circle cx="31" cy="37" r="5" fill="#fff4d4"/><path d="M29 39L33 35"/>`),

    closet: svg('衣橱', `
      <path d="M20 7C20 0 31 2 27 8L24 11V14M11 17L24 13L37 17" stroke-width="2.4"/>
      <path fill="#f695a6" d="M16 12L9 15L4 24L11 28L15 23L17 28L9 41Q24 47 39 41L31 28L33 23L37 28L44 24L39 15L32 12Q24 21 16 12Z"/>
      <path fill="#fff4d3" d="M15 13L17 10L24 16L31 10L33 13L29 21L24 17L19 21Z"/>
      <path fill="#ffcf62" d="M16 26H32V30H16Z"/>
      <path d="M20 33L18 38M28 33L30 38" stroke="#c0536a"/>
      <path d="M13 39Q24 43 35 39" stroke="#ffe8cd"/>`),

    prank: svg('恶作剧', `
      <path fill="#9c78c6" d="M10 22Q2 16 4 5Q11 12 19 10M38 22Q46 16 44 5Q37 12 29 10"/>
      <path fill="#c1a0ef" d="M7 25Q7 9 24 9Q41 9 41 25V37Q40 45 34 39Q31 36 28 41Q24 46 20 41Q17 36 14 39Q8 45 7 37Z"/>
      <path d="M13 19L20 22M35 19L28 22" stroke-width="2.6"/>
      <path d="M17 21V24M31 21V24" stroke-width="3.5"/>
      <path fill="#7d4060" d="M17 29Q24 32 32 27Q28 39 17 29Z"/>
      <path fill="#fa8592" stroke-width="1.5" d="M25 31Q30 29 32 33C35 38 25 40 25 31Z"/>
      <path stroke="#fff1df" d="M14 15L17 13"/>`),

    bun: svg('热包子', `
      <path stroke="#a86d47" stroke-width="2.2" d="M16 11C12 7 19 7 16 4M25 9C21 5 27 5 25 2M33 12C30 9 36 8 34 5"/>
      <path fill="#ffdda3" d="M4 31C4 21 13 18 18 14Q21 12 24 15Q27 12 31 15C35 19 44 21 44 31Q44 42 24 42T4 31Z"/>
      <path fill="#fff4d6" stroke="none" d="M5 29Q8 21 19 15L24 16L30 15Q44 23 42 31Q39 37 24 37T5 29Z"/>
      <path stroke="#b56d3e" stroke-width="1.7" d="M13 24L23 17L19 25M31 24L26 17L36 23"/>
      <path stroke="#fff" stroke-width="3" d="M10 29L12 27"/>`),

    tip: svg('小费', `
      <path fill="#ffca60" d="M17 15L11 6Q16 2 21 6Q25 1 29 6Q35 3 38 7L31 15C37 21 44 25 43 34Q42 44 24 44T5 34Q4 23 17 15Z"/>
      <path fill="#e3973b" stroke="none" d="M7 34Q21 43 41 33Q41 43 24 43T7 34Z"/>
      <path stroke="#b96b36" d="M21 8L23 14M29 8L27 14"/>
      <rect x="14" y="12" width="20" height="5" rx="2.5" fill="#ee7059"/>
      <path fill="#ef7354" d="M31 15Q47 10 41 18Q38 20 31 15L38 24"/>
      <circle cx="23" cy="29" r="9" fill="#ffeb88" stroke="#9e5d30"/>
      <path fill="#e5983b" d="M23 24L28 29L23 34L18 29Z" stroke="#b16d32" stroke-width="1.6"/>`)
  };

  window.CloudArt = {
    guest(index) {
      const i = Math.trunc(Number(index)) || 0;
      return guests[((i % guests.length) + guests.length) % guests.length] || guests[0];
    },
    icon(key) {
      return Object.prototype.hasOwnProperty.call(icons, key) ? icons[key] : icons.brand;
    }
  };
})();
