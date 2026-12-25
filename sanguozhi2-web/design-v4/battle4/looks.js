'use strict';
/* Who is who: colours, clothes, faces and weapons. A look: [cloth, cloth2, plate, trim, leather, skin, hair, steel, wood, coat, mane, tack, white, TEAM, dark, gem] as hex; TEAM is filled in by the side. */
(function () {
  const RT = window.RT, B = { skin: 0xe9b48c, hair: 0x2a1f22, steel: 0xdfe8f0, wood: 0x7c4a28, leather: 0x8a5230, dark: 0x2b2226, white: 0xf4efe4, gem: 0x2fd0a0, trim: 0xf0bf4a, coat: 0x8c5430, mane: 0x2a1c18, tack: 0x7a3a22 };
  const K = ['cloth', 'cloth2', 'plate', 'trim', 'leather', 'skin', 'hair', 'steel', 'wood', 'coat', 'mane', 'tack', 'white', 'team', 'dark', 'gem']; RT.palette = (o, team) => K.map(k => k === 'team' ? (o.team === undefined ? team : o.team) : o[k] === undefined ? (B[k] === undefined ? 0xffffff : B[k]) : o[k]);
  // faces: 0..5 soldiers, then the generals
  const F = RT.FACES = [
    { seed: 1, brow: [0.9, 0.15, 0.4, '#2a1c18'], eye: [0.95, 0.08, '#3c2415'], stubble: 0.25 }, { seed: 2, brow: [1.1, 0.35, 0.2, '#241815'], eye: [0.85, 0.12, '#33200f'], stubble: 0.7, age: 0.35 }, { seed: 3, brow: [0.8, 0.0, 0.7, '#33231c'], eye: [1.1, 0.04, '#46301c'], blush: 0.32, stern: 0 },
    { seed: 4, brow: [1.25, 0.45, 0.3, '#1e1614'], eye: [0.8, 0.16, '#2b1a10'], stubble: 0.5, scar: [[330, 236], [350, 290], [340, 340]] }, { seed: 5, brow: [0.95, 0.2, 0.5, '#5a4a42'], eye: [0.85, 0.05, '#3a2a1c'], age: 0.8 }, { seed: 6, brow: [1.0, 0.25, 0.6, '#2c1c14'], eye: [1.0, 0.14, '#4a2c14'], blush: 0.26 } ];
  // The generals follow their character art (heroes.js lays the painting on the body); the colours here serve trousers, skin, hair, tassels and the horse.
  const H = RT.HEROES = {
    guanyu: { zh: '关羽', en: 'Guan Yu', role: 'glaive', weapon: 'glaive', horse: 1, col: { cloth: 0x4f6f4c, cloth2: 0x4a4440, trim: 0xd9a63e, skin: 0xd9795a, hair: 0x2a2526, coat: 0xa23a26, bard: 0xa8894a, mane: 0x2a1212, tack: 0x5a2418, dark: 0xd8301c }, look: { brow: 1.2 } },
    zhangfei: { zh: '张飞', en: 'Zhang Fei', role: 'spear', weapon: 'serpent', horse: 1, col: { cloth: 0xc8321f, cloth2: 0x54484a, trim: 0xd9a03c, skin: 0xd99368, hair: 0x2c2424, coat: 0x2d2a30, bard: 0x4e484e, mane: 0x121012, tack: 0x8c2f22, dark: 0xd8301c }, look: { jaw: 1.10, nose: 1.15, brow: 1.4 } },
    zhaoyun: { zh: '赵云', en: 'Zhao Yun', role: 'spear', weapon: 'lance', horse: 1, col: { cloth: 0x7fb0dc, cloth2: 0xd6dbe2, trim: 0xd8b45a, skin: 0xf6d3b4, hair: 0x2a2628, coat: 0xf4f2ee, bard: 0xcfd6e0, mane: 0xd8dde4, tack: 0x5f94c4, white: 0xffffff, dark: 0xffffff }, look: { lean: 1.2 } },
    machao: { zh: '马超', en: 'Ma Chao', role: 'spear', weapon: 'lance', horse: 1, col: { cloth: 0xe8511c, cloth2: 0xe0501e, trim: 0xf0b437, skin: 0xf5c08c, hair: 0x6a4230, coat: 0xd9c9ae, bard: 0xcf9c3a, mane: 0xf6efe0, tack: 0xb8461e, white: 0xe2d8cc, dark: 0xe8561a }, look: {} },
    huangzhong: { zh: '黄忠', en: 'Huang Zhong', role: 'bow', weapon: 'arrow', off: 'bow', horse: 0, col: { cloth: 0xf08c12, cloth2: 0x5c4a46, trim: 0xe8ac38, skin: 0xe8a878, hair: 0xf0ece6, leather: 0x7a4a30 }, look: { brow: 1.3 } },
    liubei: { zh: '刘备', en: 'Liu Bei', role: 'dual', weapon: 'sword', off: 'sword2', horse: 1, col: { cloth: 0x3f7a56, cloth2: 0x4a4048, trim: 0xf0ba3c, skin: 0xf6c48e, hair: 0x2c2628, coat: 0xe6e0d6, bard: 0xb8954a, mane: 0x8a8480, tack: 0x3f7a56 }, look: {} },
    zhugeliang: { zh: '诸葛亮', en: 'Zhuge Liang', role: 'fan', weapon: 'fan', horse: 0, col: { cloth: 0xf2ece2, cloth2: 0x4a4650, trim: 0xd9b45c, skin: 0xf6d6b8, hair: 0x3a3030, white: 0xffffff }, look: { lean: 1.2 } },
    caocao: { zh: '曹操', en: 'Cao Cao', role: 'sword', weapon: 'sword', horse: 1, col: { cloth: 0x761a20, cloth2: 0x33333c, trim: 0xc9a04e, skin: 0xe2a67c, hair: 0x231e20, coat: 0x3a2622, bard: 0x45424a, mane: 0x15100f, tack: 0xa8822e, dark: 0x2c2628 }, look: { beard: 'short', notash: 1 } },
    xiahoudun: { zh: '夏侯惇', en: 'Xiahou Dun', role: 'glaive', weapon: 'halberd', horse: 1, col: { cloth: 0x38468a, cloth2: 0x4e4c52, trim: 0xc09a50, skin: 0xd99f74, hair: 0x221d20, wood: 0x4a4140, coat: 0x6a3a22, bard: 0x5c5a66, mane: 0x1a1210, tack: 0x3c4a8c, dark: 0x25316e }, look: { beard: 'short', notash: 1, brow: 1.3 } },
    zhangliao: { zh: '张辽', en: 'Zhang Liao', role: 'glaive', weapon: 'halberd', horse: 1, col: { cloth: 0x4d6a94, cloth2: 0x74604f, trim: 0xc9a04e, skin: 0xe6b088, hair: 0x242023, wood: 0x54463e, coat: 0x4a4650, bard: 0x5a5e6a, mane: 0x18161a, tack: 0x3c5c94, plate: 0x3b3e47, gem: 0x204a84, white: 0xa8a097, dark: 0x1d4078 }, look: { beard: 'goatee', notash: 1 } },
    simayi: { zh: '司马懿', en: 'Sima Yi', role: 'fan', weapon: 'fan', horse: 1, col: { cloth: 0x5a3a72, cloth2: 0x3c363e, trim: 0xb9b4b4, skin: 0xefcdb0, hair: 0x242024, steel: 0x76727e, plate: 0x25222b, coat: 0x2f2a30, bard: 0x514a5a, mane: 0x141216, tack: 0x5a3a72, dark: 0x3a3032 }, look: { beard: 'sage', notash: 1, lean: 1.4 } },
    dianwei: { zh: '典韦', en: 'Dian Wei', role: 'dual', weapon: 'hatchet', off: 'hatchet', horse: 0, col: { cloth: 0x46548c, cloth2: 0x5a5450, trim: 0xc99a48, skin: 0xe0a078, hair: 0x241e1e, wood: 0x3f3634, white: 0x8f867b }, look: { beard: 'short', notash: 1, jaw: 1.12, nose: 1.1, brow: 1.4, hair: 'bald' } },
    lubu: { zh: '吕布', en: 'Lü Bu', role: 'glaive', weapon: 'skypiercer', horse: 1, col: { cloth: 0xb8333e, cloth2: 0x2e2a2e, trim: 0xd9a850, skin: 0xf0bf9c, hair: 0x29252a, coat: 0xb03222, bard: 0x5a4042, mane: 0x3a0f0f, tack: 0x2a1a2a, gem: 0xff4060, white: 0xdcd2c8, dark: 0xd8303a }, look: { brow: 1.25 } }
  };
  // sashes: colour, second colour, how many ribbons, how long
  const SASH = { guanyu: [0xc8281c, 0x3c7a4c, 4, .95], zhangfei: [0xd0281a, 0x8c1c14, 4, .85], zhaoyun: [0x4f9ad8, 0xe8eef4, 5, 1.0], machao: [0xf0521a, 0xf2e8d8, 5, .95], huangzhong: [0xb8501e, 0xf0941a, 4, .90], liubei: [0x2f7a4c, 0xd8a838, 4, .95], zhugeliang: [0x2a9486, 0xf0ece2, 6, 1.15], caocao: [0xa01e24, 0x3a3c48, 4, .95], xiahoudun: [0x3a4a9c, 0x2a3468, 4, .95], zhangliao: [0x3c62a4, 0x5a6478, 4, .90], simayi: [0x6a4488, 0x8c8794, 5, 1.05], dianwei: [0x3c4c94, 0x6a6058, 4, .80], lubu: [0xc8283a, 0x7a1c2c, 5, 1.05] };
  // somebody in the body of another (h.as): his cloths and ribbons in colours of his own, turned by h.hue round the colour wheel
  const turn = (c, h) => { const a = h * 2 * Math.PI, k = Math.cos(a), s = Math.sin(a) * 0.57735, o = (1 - k) / 3, r = c >> 16, g = c >> 8 & 255, b = c & 255, q = v => Math.max(0, Math.min(255, Math.round(v))); return q(r * (k + o) + g * (o - s) + b * (o + s)) << 16 | q(r * (o + s) + g * (k + o) + b * (o - s)) << 8 | q(r * (o - s) + g * (o + s) + b * (k + o)); };
  RT.tint = h => Math.min(62, Math.round((h.hue || 0) * 64)) * 4 + (h.tone || 0);
  RT.heroPal = (h, team) => { const q = SASH[h.as || h.id], t = h.as ? c => turn(c, h.hue) : c => c; return RT.palette(Object.assign({}, h.col, { mane: t(q[0]), tack: t(q[1]) }, h.as ? { cloth: t(h.col.cloth), dark: h.col.dark === undefined ? undefined : t(h.col.dark), gem: h.col.gem === undefined ? undefined : t(h.col.gem) } : 0), team); };
  Object.keys(H).forEach(id => { const h = H[id]; h.sash = SASH[id]; h.id = id; h.look = Object.assign({ hero: 1, art: id, weapon: h.weapon, off: h.off, ride: h.horse, sash: h.sash }, h.look); });
  RT.RESERVE = [['machao', 'zhugeliang'], ['lubu']];                 // who is called when one more general is wanted; after them nameless captains
  // common soldiers: painted like the generals (one shared picture, skin/men.js); hd: whose head, so a troop is not ten twins
  const sold = (art, o, heads) => heads.map((h, i) => Object.assign({ art, hd: h, jaw: [1, 1.05, .97][i], nose: [1, 1.08, .95][i] }, o));
  RT.TROOPS = {
    spear: { zh: '枪兵', en: 'Spearmen', role: 'spear', col: { cloth: 0xffffff, cloth2: 0x5a4c40, trim: 0xe8c060 }, looks: sold('mspear', { weapon: 'spear' }, [0, 1, 0]) },
    shield: { zh: '刀盾兵', en: 'Shield men', role: 'sword', col: { cloth: 0xffffff, cloth2: 0x4a4038, trim: 0xe8c060, steel: 0xc8cdd4 }, looks: sold('mshield', { weapon: 'dao', off: 'tall' }, [1, 0, 1]) },
    crew: { zh: '工兵', en: 'Engineers', role: 'sword', col: { cloth: 0xffffff, cloth2: 0x4a4038, trim: 0xe8c060, steel: 0xc8cdd4 }, looks: sold('mshield', { weapon: 'dao' }, [0, 1, 1]) },
    bow: { zh: '弓兵', en: 'Archers', role: 'bow', col: { cloth: 0xffffff, cloth2: 0x5c5458, trim: 0xe0b060 }, looks: sold('mbow', { weapon: 'arrow', off: 'bow', lean: 1.1 }, [2, 2, 2]) },
    horse: { zh: '骑兵', en: 'Horsemen', role: 'spear', mount: 1, col: { cloth: 0xffffff, cloth2: 0x4e4238, trim: 0xf0c860 }, looks: sold('mhorse', { weapon: 'lance', ride: 1 }, [3, 1, 3]) }
  };
  // coats of the common horses: hide, mane, pattern (tools/horse.py)
  RT.COATS = [[0x8c5430, 0x1c1412, 'bay'], [0x5a3622, 0x15100e, 'bay'], [0xa8622e, 0xd8b888, 'sock'], [0x3a2e2c, 0x141012, 'sock'], [0x8f8c8a, 0x4a4648, 'dapple'], [0x7a4226, 0x2c1a14, 'pinto'], [0xb8925c, 0x241a14, 'dun'], [0x6c6468, 0x1c181a, 'roan']];
  /* the horses of the great: name, hide, mane, pattern; barding 1 breastplate, 2 armoured all over; mane: length, feather: long hair on the feet, big: size */
  RT.STEEDS = {
    guanyu: { zh: '赤兔', en: 'Red Hare', coat: 0x86281a, hair: 0x420c08, pat: 'pure', barding: 1, mane: 1.25, big: 1.05 }, zhangfei: { zh: '玉追', en: 'Jade Chaser', coat: 0x2a262b, hair: 0x100e10, pat: 'sock', barding: 1, feather: 1, big: 1.05 },
    zhaoyun: { zh: '照夜玉狮子', en: 'Jade Lion', coat: 0xf0ece6, hair: 0xf4f0ea, pat: 'pure', barding: 1, mane: 1.6 }, machao: { zh: '里飞沙', en: 'Sandstorm', coat: 0xc98f48, hair: 0xf2e4c4, pat: 'sand', barding: 1, mane: 1.3 },
    liubei: { zh: '的卢', en: 'Dilu', coat: 0x9a9694, hair: 0x3a3638, pat: 'dapple', barding: 1 }, caocao: { zh: '绝影', en: 'Shadowless', coat: 0x241d20, hair: 0x120e10, pat: 'pure', barding: 2 }, xiahoudun: { zh: '铁骢', en: 'Iron Roan', coat: 0x5c5a66, hair: 0x17141a, pat: 'roan', barding: 2 },
    zhangliao: { zh: '乌云', en: 'Storm Cloud', coat: 0x5a5c66, hair: 0x15141a, pat: 'dapple', barding: 1, mane: 1.2 }, simayi: { zh: '苍狼', en: 'Grey Wolf', coat: 0x8a7c66, hair: 0x181412, pat: 'dun', barding: 1 }, lubu: { zh: '嘶风', en: 'Windhowl', coat: 0x2c1c1e, hair: 0xa81c1c, pat: 'pure', barding: 2, mane: 1.5, big: 1.06 }
  };
  for (const k in RT.STEEDS) if (RT.HEROES[k]) Object.assign(RT.HEROES[k].col, { coat: RT.STEEDS[k].coat, mane: RT.STEEDS[k].hair });
})();
