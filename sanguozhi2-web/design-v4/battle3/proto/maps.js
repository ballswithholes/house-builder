'use strict';
/* Battle prototype - hand-made battlefields, 22 x 16. Only the upper half is written down: the lower one is the same turned by 180 degrees, so both sides have equal ground.
   . plain  f forest  h hill  ^ mountain  ~ river  = bridge  o shallow ford (you can wade)                                                                                       */
(function () {
  const BP = window.BP, M = BP.MAPS = {
    ford: { kind: 'skirmish', zh: '长坂渡口', en: 'The ford at Changban', t: ['....ff......~~...ff...', '...fff.....~~....ff...', '...ff......~~.........', '..........~~~..h......', '...........oo..hh.....', '......ff...oo...h.....', '......ff...oo.........', '..........oo..........'] },
    meadow: { kind: 'skirmish', zh: '野战', en: 'Open meadow', t: ['..ff......hh.....ff...', '..fff.....hh....fff...', '...f..............f...', '......h...............', '......hh.......f......', '.......h......ff......', '..............f.......', '......................'] },
    island: { kind: 'field', zh: '河心洲', en: 'The island', t: ['...ff....h.~~....^^...', '..fff...hh.~~....^^...', '...f....hh.~~....h....', '........h..==....h....', '......ff...~~..ff.....', '.....fff~~~~~~.ff.....', '......f~~....~~.......', '.......oo.hh.oo.......'] },
    pass: { kind: 'field', zh: '隘口', en: 'The pass', t: ['....ff.^^^^^.....ff...', '...fff..^^^^......f...', '....f...^^^...........', '............^.hh......', '......h....^^^.h......', '......hh....^^........', '.....f......^..ff.....', '....ff.........ff.....'] },
    woods: { kind: 'field', zh: '密林', en: 'Deep woods', t: ['..ff....fff....ff.....', '..ff...ffff...fff.....', '........ff....ff......', '......................', '....ff......fff..h....', '....fff....ffff..hh...', '......f.....ff........', '.........h............'] },
    plain: { kind: 'field', zh: '原野', en: 'Wide plain', t: ['..........hh..........', '....h....hhh.....f....', '...hh.....h.....ff....', '...h..................', '........f......h......', '...............hh.....', '......f.......hh......', '........hh............'] },
  };
  const N = { '.': 0, f: 1, h: 2, '^': 3, '~': 4, '=': 0, o: 0 };
  for (const k in M) { const m = M[k], up = m.t; m.rows = up.concat(up.slice().reverse().map(r => r.split('').reverse().join(''))); if (m.rows.some(r => r.length !== 22) || m.rows.length !== 16) throw new Error('map ' + k); m.map = m.rows.join('').split('').map(c => N[c]); m.at = (c, r) => (c < 0 || r < 0 || c > 21 || r > 15 ? '' : m.rows[r][c]); }
})();
