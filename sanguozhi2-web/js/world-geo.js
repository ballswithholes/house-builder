'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 世界地理
   投影、地区与各城在地图上的位置。纯数据与数学，不依赖 THREE / DOM，Node 下也可载入（紧跟 core.js）。
   海岸、江河、山势、气候取自真实的地理资料，烘成控制图（art/land/china.js、world.js，见 js/land.js）；
   城的位置在真实经纬度附近微调过：不压着河、不挨着邻城。

     SG.project(lon, lat)  → { x, y }    经纬度 → 地图坐标。分段线性、单调、连续：x 只取决于经度；y 是两条「纬度剖面」
         按经度线性混合（东经 62° 以西用西方剖面，97° 以东用中国剖面）。中国本部（东经 97°–126°，北纬 18°–42°）：
         x = (lon − 100) × 7.5，y = (lat − 23) × 8.4。
     SG.unproject(x, y)    → { lon, lat } 上式的精确逆变换。
     SG.World              { lon0, lon1, lat0, lat1, x0, y0, x1, y1, W, H, china, regions: { key: { name, …, cx, cy } }, regionRect(键或方框) }
     SG.Places             { pos: { 城键: [x, y] }, ports: { 城键: [x, y, 朝向, 1 = 海] } }
         朝向：0 = 水在北，每 +1 向西转 45°（样子见 js/ports.js）
   ========================================================================== */
(function () {
  const SG = (window.SG = window.SG || {});

  // ------------------------------------------------------------------ 投影 --
  // 经度分段：[起点经度, 向东每度的地图单位]。中国本部 97°–126°E 每度 7.5（锚点 100°E → x = 0），往西逐级压缩，往东朝鲜、日本也略压
  const LON_SEG = [[-10, 3.4], [24, 3.7], [44, 3.8], [60, 4.2], [74, 4.8], [88, 5.7], [97, 7.5], [126, 6.6], [131, 5.7], [138, 3.9], [146, 3.9]];
  const LON_BP = [], X_BP = [];
  (function () {
    // 以 97°E → x = −22.5 为锚，向两侧累加
    const n = LON_SEG.length;
    const k97 = LON_SEG.findIndex(s => s[0] === 97);
    for (let i = 0; i < n; i++) LON_BP.push(LON_SEG[i][0]);
    X_BP.length = n;
    X_BP[k97] = -22.5;
    for (let i = k97 + 1; i < n; i++) X_BP[i] = X_BP[i - 1] + (LON_BP[i] - LON_BP[i - 1]) * LON_SEG[i - 1][1];
    for (let i = k97 - 1; i >= 0; i--) X_BP[i] = X_BP[i + 1] - (LON_BP[i + 1] - LON_BP[i]) * LON_SEG[i][1];
  })();
  const SLOPE_W = LON_SEG[0][1], SLOPE_E = LON_SEG[LON_SEG.length - 1][1];

  // 分段线性函数（断点升序，两端按端段斜率外推）
  function pl(bx, by, v) {
    const n = bx.length;
    if (v <= bx[0]) return by[0] + (v - bx[0]) * (by[1] - by[0]) / (bx[1] - bx[0]);
    if (v >= bx[n - 1]) return by[n - 1] + (v - bx[n - 1]) * (by[n - 1] - by[n - 2]) / (bx[n - 1] - bx[n - 2]);
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (bx[m] <= v) lo = m; else hi = m; }
    return by[lo] + (v - bx[lo]) * (by[hi] - by[lo]) / (bx[hi] - bx[lo]);
  }
  function lonToX(lon) {
    if (lon <= LON_BP[0]) return X_BP[0] + (lon - LON_BP[0]) * SLOPE_W;
    const n = LON_BP.length;
    if (lon >= LON_BP[n - 1]) return X_BP[n - 1] + (lon - LON_BP[n - 1]) * SLOPE_E;
    return pl(LON_BP, X_BP, lon);
  }
  function xToLon(x) {
    if (x <= X_BP[0]) return LON_BP[0] + (x - X_BP[0]) / SLOPE_W;
    const n = X_BP.length;
    if (x >= X_BP[n - 1]) return LON_BP[n - 1] + (x - X_BP[n - 1]) / SLOPE_E;
    return pl(X_BP, LON_BP, x);
  }

  // 纬度剖面：[纬度, y] 断点（两端外推）。
  // 中国剖面：18°–42°N 每度 8.4（23°N → y = 0）；以北 6.3、50°N 以北 4.5；以南每度 6.0。
  const LAT_CHINA = [[-10, -210], [0, -150], [18, -42], [42, 159.6], [50, 210], [60, 255], [80, 345]];
  // 西方剖面（地中海、中东、欧洲、北非）：每度 5.8，30°N 与中国剖面同高（y = 58.8），
  // 东经 62°–97° 之间（伊朗东部、中亚、印度、塔里木）两剖面线性过渡。
  const LAT_WEST = [[-10, -173.2], [80, 348.8]];
  const TRANS_LON0 = 62, TRANS_LON1 = 97;
  // 两剖面合并后的断点（逆变换用）
  const LAT_BP = Array.from(new Set(LAT_CHINA.map(p => p[0]).concat(LAT_WEST.map(p => p[0])))).sort((a, b) => a - b);
  const CH_X = LAT_CHINA.map(p => p[0]), CH_Y = LAT_CHINA.map(p => p[1]);
  const WE_X = LAT_WEST.map(p => p[0]), WE_Y = LAT_WEST.map(p => p[1]);
  function blendT(lon) { return lon <= TRANS_LON0 ? 0 : lon >= TRANS_LON1 ? 1 : (lon - TRANS_LON0) / (TRANS_LON1 - TRANS_LON0); }
  function latToY(lat, t) {
    if (t >= 1) return pl(CH_X, CH_Y, lat);
    if (t <= 0) return pl(WE_X, WE_Y, lat);
    return (1 - t) * pl(WE_X, WE_Y, lat) + t * pl(CH_X, CH_Y, lat);
  }
  function yToLat(y, t) {
    // 混合剖面在合并断点之间是线性的：先求各断点处的 y，再二分
    const n = LAT_BP.length;
    let prevLat = LAT_BP[0], prevY = latToY(prevLat, t);
    if (y <= prevY) { const y1 = latToY(LAT_BP[1], t); return prevLat + (y - prevY) * (LAT_BP[1] - prevLat) / (y1 - prevY); }
    for (let i = 1; i < n; i++) {
      const la = LAT_BP[i], ya = latToY(la, t);
      if (y <= ya) return prevLat + (y - prevY) * (la - prevLat) / (ya - prevY);
      prevLat = la; prevY = ya;
    }
    const la0 = LAT_BP[n - 2], y0 = latToY(la0, t);
    return prevLat + (y - prevY) * (prevLat - la0) / (prevY - y0);
  }

  SG.project = function (lon, lat) {
    return { x: lonToX(lon), y: latToY(lat, blendT(lon)) };
  };
  SG.unproject = function (x, y) {
    const lon = xToLon(x);
    return { lon, lat: yToLat(y, blendT(lon)) };
  };

  // ---------------------------------------------------------------- 范围 --
  const World = {
    lon0: -10, lon1: 146, lat0: 0, lat1: 60,
    china: { xMin: 0, yMin: 0, xMax: 168, yMax: 150 },
  };
  World.x0 = lonToX(World.lon0); World.x1 = lonToX(World.lon1);
  World.y0 = Math.min(latToY(World.lat0, 0), latToY(World.lat0, 1));
  World.y1 = Math.max(latToY(World.lat1, 0), latToY(World.lat1, 1));
  World.W = World.x1 - World.x0; World.H = World.y1 - World.y0;
  // 经纬度方框 → 地图坐标外接矩形（投影非可分离，沿四边取样）
  World.regionRect = function (r) {
    if (typeof r === 'string') r = World.regions[r];
    if (!r) return null;
    if (r.xMin !== undefined && r.lon0 === undefined) return { xMin: r.xMin, yMin: r.yMin, xMax: r.xMax, yMax: r.yMax };
    let xMin = Infinity, yMin = Infinity, xMax = -Infinity, yMax = -Infinity;
    const N = 16;
    for (let i = 0; i <= N; i++) {
      const lo = r.lon0 + (r.lon1 - r.lon0) * i / N;
      for (const la of [r.lat0, r.lat1]) {
        const p = SG.project(lo, la);
        xMin = Math.min(xMin, p.x); xMax = Math.max(xMax, p.x); yMin = Math.min(yMin, p.y); yMax = Math.max(yMax, p.y);
      }
    }
    return { xMin, yMin, xMax, yMax };
  };
  // 镜头飞行用的地区（经纬度方框）
  const REGIONS = {
    world: ['世界', -10, 146, 0, 60],
    china: ['中原', 100, 122.4, 23, 40.9],
    europe: ['欧洲', -10, 30, 36, 58],
    med: ['地中海·中东', 8, 50, 26, 43],
    arabia: ['阿拉伯·阿克苏姆', 32, 60, 10, 30],
    iran: ['伊朗·中亚', 44, 75, 25, 47],
    india: ['印度·贵霜', 62, 92, 6, 37],
    tarim: ['西域·蒙古', 74, 122, 36, 54],
    korea: ['朝鲜·日本', 118, 146, 30, 46],
    seasia: ['东南亚', 92, 124, 0, 24],
  };
  World.regions = {};
  for (const k in REGIONS) {
    const a = REGIONS[k];
    const reg = { key: k, name: a[0], lon0: a[1], lon1: a[2], lat0: a[3], lat1: a[4] };
    Object.assign(reg, World.regionRect(reg));
    if (k === 'china') Object.assign(reg, World.china);
    if (k === 'world') Object.assign(reg, { xMin: World.x0, yMin: World.y0, xMax: World.x1, yMax: World.y1 });
    reg.cx = (reg.xMin + reg.xMax) / 2; reg.cy = (reg.yMin + reg.yMax) / 2;
    World.regions[k] = reg;
  }
  SG.World = World;

  SG.Places = {
    pos: {
    beiping: [123.0, 141.96], nanpi: [125.25, 126.0], jinyang: [93.75, 125.16], ye: [107.25, 111.72], pingyuan: [123.0, 119.28], beihai: [141.0, 115.08],
    puyang: [112.5, 106.68], chenliu: [109.5, 99.12], xiaopei: [126.75, 98.28], xiapi: [135.0, 94.92], xuchang: [103.5, 92.4], luoyang: [93.0, 97.44],
    changan: [66.75, 94.92], tianshui: [42.75, 97.44], wuwei: [19.5, 125.16], hanzhong: [52.5, 84.84], wan: [93.75, 84.0], runan: [108.0, 84.0],
    shouchun: [126.0, 80.64], guangling: [146.09, 79.4], lujiang: [128.71, 70.23], jianye: [140.41, 75.16], wu: [155.42, 70.39], kuaiji: [154.22, 57.96],
    xiangyang: [90.75, 75.6], jiangxia: [107.25, 63.84], jiangling: [91.5, 61.32], changsha: [97.5, 43.68], wuling: [87.75, 50.4], lingling: [87.0, 28.56],
    guiyang: [97.5, 23.52], yuzhang: [119.25, 47.88], zitong: [38.25, 72.24], chengdu: [30.75, 64.68], jiangzhou: [48.75, 55.44], yongan: [71.25, 67.2],
    jianning: [28.5, 21.0], yunnan: [11.25, 12.6], xiangping: [173.18, 152.67], xuantu: [177.22, 158.13], lelang: [193.27, 134.32], guonei: [196.19, 152.29],
    okjeo: [204.68, 142.97], fuyu: [198.96, 171.25], dongye: [212.8, 122.81], wirye: [202.53, 122.74], mokji: [202.84, 115.46], seorabeol: [214.88, 110.88],
    geumgwan: [213.7, 103.67], ito: [224.93, 87.49], touma: [243.58, 98.99], yamatai: [255.59, 97.02], kuna: [261.47, 103.49], taiwan: [160.82, 16.18],
    danhan: [104.25, 152.88], raole: [142.5, 167.79], liucheng: [153.0, 155.4], ningcheng: [111.75, 148.68], meiji: [82.5, 140.28], pingyang: [86.25, 110.04],
    yinshan: [75.0, 156.24], dingling: [56.25, 214.5], jiankun: [-53.85, 221.87], dunhuang: [-35.61, 141.91], yiwu: [-42.45, 161.48], loulan: [-63.43, 141.63],
    shanshan: [-72.66, 128.52], jingjue: [-99.24, 117.5], yutian: [-112.68, 109.42], shule: [-131.4, 123.78], qiuci: [-97.8, 144.91], yanqi: [-81.0, 150.24],
    jiaohe: [-67.65, 157.69], wutugu: [-66.84, 164.84], wusun: [-118.47, 145.1], kangju: [-161.16, 130.38], dayuan: [-151.5, 131.66], panyu: [98.4, 1.36],
    cangwu: [84.83, 4.03], hepu: [69.05, -9.99], jiaozhi: [45.37, -16.46], jiuzhen: [42.37, -26.15], rinan: [52.24, -50.02], xianglin: [60.8, -56.06],
    temu: [40.63, -81.5], oceo: [39.65, -88.67], dunxun: [-7.45, -86.0], jinlin: [-0.82, -63.78], langyaxiu: [9.71, -110.62], purushapura: [-152.14, 85.15],
    bactra: [-170.82, 100.47], kapisa: [-160.74, 90.51], taxila: [-144.98, 83.33], mathura: [-123.38, 41.32], samarkand: [-170.48, 118.46], ujjain: [-132.46, 12.26],
    barygaza: [-143.6, 4.34], ctesiphon: [-258.4, 76.72], ecbatana: [-243.42, 86.64], hecatompylos: [-222.33, 93.37], merv: [-190.6, 103.34], susa: [-244.41, 71.5],
    charax: [-247.0, 63.96], arbela: [-259.5, 95.45], istakhr: [-226.74, 58.68], darabgerd: [-220.81, 51.38], artaxata: [-258.43, 116.1], hatra: [-265.74, 91.1],
    edessa: [-279.88, 100.33], mtskheta: [-257.86, 127.47], marib: [-256.16, -25.74], zafar: [-259.08, -32.78], shabwa: [-248.55, -26.08], aksum: [-280.27, -33.75],
    roma: [-372.47, 128.47], lugdunum: [-399.78, 150.21], colonia: [-392.54, 180.25], londinium: [-416.51, 183.56], eboracum: [-419.87, 197.77], carnuntum: [-358.98, 163.78],
    sirmium: [-350.14, 145.78], byzantium: [-319.23, 124.15], ancyra: [-301.82, 116.45], ephesus: [-320.34, 105.38], antioch: [-288.2, 94.73], palmyra: [-281.29, 85.1],
    alexandria: [-311.37, 63.78], carthago: [-383.15, 97.43], tarraco: [-412.7, 125.04], caledonia: [-428.49, 213.45], marcomannia: [-367.24, 175.38], quadia: [-352.93, 167.09],
    iazyges: [-347.97, 154.1], gothia: [-335.04, 178.86], costoboci: [-326.46, 160.88], panticapaeum: [-289.93, 147.05], yancai: [-260.6, 150.44], emerita: [-437.76, 110.54],
    corduba: [-432.45, 104.5], narbo: [-407.12, 135.92], mogontiacum: [-388.08, 174.8], aquincum: [-351.63, 160.34], viminacium: [-343.47, 144.14], apulum: [-336.06, 152.01],
    novae: [-329.49, 137.8], philippopolis: [-331.83, 129.27], aquileia: [-370.91, 152.2], lepcis: [-368.83, 72.55], cirta: [-393.73, 95.69], iol: [-408.47, 94.99],
    tingis: [-434.92, 89.02], baquates: [-432.86, 79.68], thebes: [-302.63, 33.86], mazaca: [-292.12, 109.38], bostra: [-285.5, 73.56], caesarea: [-292.31, 72.52],
    emesa: [-288.05, 86.33], nisibis: [-270.89, 99.81], tara: [-439.53, 195.36], vandalia: [-339.02, 164.36], rhagae: [-232.37, 91.28], nisa: [-206.64, 105.03],
    kerman: [-210.9, 60.42], spahan: [-231.45, 74.17], zarang: [-191.99, 64.37], qaryat: [-256.19, -0.53], adulis: [-278.43, -26.79], meroe: [-298.53, -16.95],
    napata: [-305.59, -7.73], karanog: [-304.89, 16.75], kabalaka: [-246.67, 121.07], pratishthana: [-134.38, -12.67], nashik: [-142.05, -8.33], amaravati: [-110.47, -35.61],
    uraiyur: [-121.25, -65.96], puhar: [-114.96, -69.27], kanchi: [-113.64, -57.09], madurai: [-121.22, -73.58], muziris: [-128.29, -68.82], anuradhapura: [-110.28, -84.31],
    junagadh: [-155.87, 4.29], paradan: [-163.68, 61.13], kandahar: [-175.99, 68.52], baghlan: [-163.76, 96.72], kashmir: [-137.16, 86.34], kausambi: [-105.53, 25.06],
    pataliputra: [-87.53, 25.79], tamralipti: [-74.81, 0.02], mahagama: [-106.67, -95.82], barbaricum: [-167.41, 26.22], tsushima: [216.63, 94.87], bukokjeo: [223.78, 165.08],
    yilou: [233.41, 170.94], halin: [-29.23, -3.79], beikthano: [-31.73, -24.0], srikshetra: [-32.25, -33.86], cyrene: [-341.88, 73.36], garama: [-371.8, 38.73],
    berenice: [-294.49, 22.67], malao: [-256.64, -56.65], opone: [-235.78, -54.08], damascus: [-289.25, 79.42], petra: [-292.27, 60.71], dura: [-271.0, 86.19],
    trapezus: [-276.78, 120.57], salamis: [-300.43, 87.84], hegra: [-282.99, 40.18], gerrha: [-242.66, 40.65], tanais: [-277.64, 160.75], derbent: [-245.97, 127.79],
    olbia: [-306.95, 157.31], chersonesus: [-297.05, 146.06], athens: [-337.99, 107.81], thessalonica: [-338.21, 122.47], syracuse: [-366.98, 101.89], mediolanum: [-384.95, 148.47],
    lutetia: [-407.02, 169.23], burdigala: [-416.31, 146.7], olisipo: [-445.68, 112.03], uppakra: [-370.2, 208.95],
    },
    ports: {
    pingyuan: [124.2, 116.6, 5, 0], beihai: [143.0, 119.4, 7, 1], puyang: [113.4, 104.6, 5, 0], luoyang: [93.4, 99.8, 0, 0], hanzhong: [52.6, 87.0, 0, 0], wan: [94.2, 81.0, 5, 0],
    runan: [108.6, 81.4, 4, 0], shouchun: [125.0, 82.6, 1, 0], guangling: [144.6, 77.8, 3, 0], lujiang: [130.6, 68.2, 5, 0], jianye: [138.2, 75.0, 2, 0], wu: [153.8, 68.6, 3, 1],
    kuaiji: [155.4, 59.8, 7, 1], xiangyang: [93.0, 75.8, 6, 0], jiangxia: [109.0, 65.0, 7, 0], jiangling: [89.8, 59.8, 3, 0], changsha: [96.6, 41.8, 3, 0], wuling: [85.8, 51.0, 1, 0],
    lingling: [85.0, 28.2, 2, 0], yuzhang: [117.8, 49.4, 1, 0], jiangzhou: [49.0, 57.4, 7, 0], yongan: [69.8, 65.8, 3, 0], xiangping: [171.0, 154.2, 2, 0], lelang: [191.4, 132.2, 2, 1],
    guonei: [193.8, 152.6, 2, 0], okjeo: [205.4, 141.0, 5, 1], fuyu: [196.6, 171.4, 2, 0], dongye: [214.2, 124.2, 7, 1], wirye: [200.2, 121.8, 2, 1], mokji: [201.0, 117.0, 1, 1],
    seorabeol: [217.4, 111.0, 6, 1], geumgwan: [213.0, 101.4, 4, 1], ito: [223.4, 89.0, 1, 1], touma: [243.4, 96.6, 4, 1], yamatai: [253.0, 97.0, 2, 1], kuna: [261.0, 101.0, 4, 1],
    taiwan: [160.2, 18.2, 1, 1], loulan: [-65.0, 140.2, 3, 0], panyu: [100.6, 0.6, 5, 1], hepu: [68.2, -11.8, 3, 1], jiaozhi: [49.8, -16.6, 5, 1], jiuzhen: [43.8, -27.8, 5, 1],
    rinan: [53.8, -48.6, 7, 1], xianglin: [63.0, -55.0, 7, 1], temu: [39.0, -79.8, 1, 0], oceo: [37.8, -89.8, 2, 1], dunxun: [-5.4, -86.6, 5, 1], jinlin: [1.0, -69.0, 5, 1],
    langyaxiu: [9.8, -108.6, 0, 1], purushapura: [-151.4, 87.4, 0, 0], bactra: [-169.8, 102.6, 0, 0], mathura: [-123.0, 39.0, 4, 0], ujjain: [-132.6, 9.0, 4, 0], barygaza: [-145.8, 4.2, 2, 1],
    ctesiphon: [-257.8, 79.0, 0, 0], charax: [-245.0, 59.0, 6, 1], zafar: [-263.4, -34.2, 2, 1], roma: [-374.6, 127.4, 3, 0], lugdunum: [-397.8, 149.4, 5, 0], colonia: [-390.6, 181.0, 6, 0],
    londinium: [-415.4, 181.8, 5, 0], eboracum: [-417.8, 196.2, 6, 1], carnuntum: [-358.6, 165.8, 0, 0], sirmium: [-349.8, 147.8, 0, 0], byzantium: [-318.2, 125.8, 7, 1], ephesus: [-322.6, 105.0, 3, 1],
    antioch: [-290.2, 93.8, 2, 1], alexandria: [-312.6, 65.8, 1, 1], carthago: [-381.0, 98.2, 7, 1], tarraco: [-412.2, 123.0, 5, 1], caledonia: [-426.2, 211.8, 5, 1], marcomannia: [-365.4, 177.0, 7, 0],
    quadia: [-353.0, 164.6, 4, 0], iazyges: [-345.8, 153.0, 5, 0], panticapaeum: [-291.0, 149.0, 1, 1], emerita: [-438.6, 107.8, 4, 0], corduba: [-433.4, 102.6, 3, 0], narbo: [-405.4, 134.6, 5, 1],
    mogontiacum: [-386.6, 176.2, 7, 0], aquincum: [-350.6, 158.6, 5, 0], viminacium: [-344.6, 145.8, 1, 0], novae: [-329.4, 139.8, 0, 0], aquileia: [-369.8, 150.2, 3, 1], lepcis: [-368.2, 74.6, 7, 1],
    iol: [-409.0, 97.0, 0, 1], tingis: [-433.0, 89.8, 7, 1], baquates: [-439.0, 82.6, 1, 1], thebes: [-303.8, 32.2, 3, 0], caesarea: [-294.2, 73.4, 2, 1], tara: [-437.4, 196.6, 6, 1],
    adulis: [-276.6, -25.8, 7, 1], meroe: [-300.6, -15.8, 1, 0], napata: [-303.8, -8.6, 5, 0], karanog: [-303.0, 17.4, 6, 0], pratishthana: [-135.8, -14.6, 3, 0], amaravati: [-110.2, -39.4, 6, 1],
    uraiyur: [-113.8, -65.8, 5, 1], puhar: [-113.0, -68.2, 6, 1], kanchi: [-111.0, -57.0, 6, 1], muziris: [-130.6, -69.4, 2, 1], anuradhapura: [-113.0, -84.2, 2, 1], kashmir: [-135.4, 88.2, 7, 0],
    kausambi: [-104.6, 27.0, 7, 0], pataliputra: [-85.4, 26.6, 6, 0], tamralipti: [-73.0, -1.8, 5, 1], mahagama: [-105.4, -97.4, 5, 1], barbaricum: [-169.4, 25.4, 2, 1], tsushima: [215.4, 96.2, 1, 1],
    bukokjeo: [225.8, 163.8, 5, 1], yilou: [233.4, 167.8, 4, 1], halin: [-27.8, -2.2, 7, 0], beikthano: [-33.8, -23.8, 2, 0], srikshetra: [-33.8, -32.6, 1, 0], cyrene: [-343.4, 75.0, 1, 1],
    berenice: [-292.2, 23.0, 6, 1], malao: [-257.0, -54.6, 0, 1], opone: [-234.2, -55.4, 5, 1], dura: [-271.0, 84.2, 4, 0], trapezus: [-276.6, 122.6, 0, 1], salamis: [-299.0, 86.6, 5, 1],
    gerrha: [-240.2, 42.6, 7, 1], tanais: [-277.8, 158.6, 4, 1], derbent: [-244.6, 129.4, 7, 1], olbia: [-305.4, 156.2, 5, 1], chersonesus: [-299.0, 145.4, 2, 1], athens: [-339.8, 107.0, 3, 1],
    thessalonica: [-338.2, 120.2, 4, 1], syracuse: [-367.8, 99.8, 3, 1], lutetia: [-408.6, 167.8, 3, 0], burdigala: [-418.2, 145.8, 2, 0], olisipo: [-447.8, 112.2, 2, 1], uppakra: [-372.2, 208.2, 3, 1],
    },
  };
})();
