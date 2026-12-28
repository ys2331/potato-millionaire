/* ============================================================
 * 《削土豆削成了百万富翁》core.js
 * 纯逻辑层：不依赖 DOM / Canvas，可在 Node 里单测与跑数值模拟。
 * 沿用 v10 已验证的数值口径（Config.ts / GameCore.ts），
 * UI 与动画层全部重写。
 * ============================================================ */

(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PotatoCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ---------- 配置 ---------- */
  // 每完成一道工序，老板立刻结一次工钱（不是囤货再卖）
  const STAGES = [
    { id: 'peel',  name: '削土豆',   work: 1400, price: 4,  buffer: 5 },
    { id: 'chop',  name: '切菜',     work: 1800, price: 9,  buffer: 3 },
    { id: 'cook',  name: '炒菜',     work: 2100, price: 22, buffer: 2 },
    { id: 'serve', name: '上菜收银', work: 1600, price: 40, buffer: 0 },
  ];
  const STAGE_MAP = Object.fromEntries(STAGES.map(s => [s.id, s]));

  // 严格线性解锁链：水果刀是第一个够得着的小目标，菜刀往后遥遥无期
  // 招人不在这条链上 —— 必须「买下饭店」之后才开放
  const UNLOCK = {
    knife1: { cost: 120,  name: '水果刀',      desc: '刀变大 · 削皮范围 x1.25 · 手速 x1.15' },
    chop:   { cost: 900,  name: '菜刀 + 砧板', desc: '解锁切菜工位 · 刀再变大' },
    cook:   { cost: 3200, name: '炒锅上灶',    desc: '解锁炒菜工位 · 锅气升腾' },
    serve:  { cost: 9000, name: '上菜收银',    desc: '解锁前台工位' },
  };
  const CHAIN = ['knife1', 'chop', 'cook', 'serve'];

  const KNIVES = [
    { name: '削皮刀', rangeMul: 1,    speedMul: 1 },
    { name: '水果刀', rangeMul: 1.25, speedMul: 1.15 },
    { name: '菜刀',   rangeMul: 1.5,  speedMul: 1.3 },
  ];

  // 真人帮工（不用机器人 / 老鼠）
  const HELPERS = [
    { id: 'peeler',  stage: 'peel',  name: '后厨帮工', art: 'char-sakura',  rate: 0.25, hireCost: 350,  wagePerMin: 2,  story: '小樱 · 在后厨削了三年土豆，说每颗土豆都有自己的脾气。' },
    { id: 'chopper', stage: 'chop',  name: '切菜工',   art: 'char-chopper', rate: 0.27, hireCost: 700,  wagePerMin: 4,  story: '阿青 · 刀工比赛没拿过奖，但切出来的丝能穿针。' },
    { id: 'chef',    stage: 'cook',  name: '大厨',     art: 'char-chef',    rate: 0.24, hireCost: 1100, wagePerMin: 8,  story: '老周 · 只认锅气，颠勺时谁跟他说话都不理。' },
    { id: 'waiter',  stage: 'serve', name: '服务员·收银', art: 'char-waiter', rate: 0.30, hireCost: 1400, wagePerMin: 6, story: '小满 · 记得住每位熟客的口味，笑起来像樱花。' },
  ];
  const HELPER_MAP = Object.fromEntries(HELPERS.map(h => [h.id, h]));
  const HELPER_MAX_COUNT = 12;
  const HELPER_MAX_LEVEL = 10;

  const UPGRADES = [
    { id: 'peelRange',  name: '削皮范围', stage: 'peel',  baseCost: 80,  growth: 1.70, pct: 0.10, kind: 'speed' },
    { id: 'peelSpeed',  name: '削皮手速', stage: 'peel',  baseCost: 80,  growth: 1.70, pct: 0.08, kind: 'speed' },
    { id: 'chopSpeed',  name: '刀工速度', stage: 'chop',  baseCost: 180, growth: 1.70, pct: 0.08, kind: 'speed' },
    { id: 'cookQuality',name: '菜品品质', stage: 'cook',  baseCost: 300, growth: 1.75, pct: 0.12, kind: 'price' },
    { id: 'serveCharm', name: '服务魅力', stage: 'serve', baseCost: 260, growth: 1.75, pct: 0.12, kind: 'price' },
    { id: 'marketing',  name: '门口招牌', stage: 'serve', baseCost: 400, growth: 1.75, pct: 1,    kind: 'queue' },
    { id: 'storage',    name: '备料筐',   stage: 'peel',  baseCost: 260, growth: 1.80, pct: 30,   kind: 'stock' }, // 一次一客上菜快，筐就能花钱买大
  ];
  const UPGRADE_MAP = Object.fromEntries(UPGRADES.map(u => [u.id, u]));

  const SHOP_TIERS = [
    { name: '大排档打工', cost: 0,        priceMul: 1,   queue: 0,  art: 'shop-tier1', text: '老板管饭，土豆管够' },
    { name: '樱花小饭馆', cost: 20000,    priceMul: 1.5, queue: 4,  art: 'shop-tier1', text: '买下自己的店 · 才能开始招人' },
    { name: '小餐厅',     cost: 150000,   priceMul: 2.2, queue: 6,  art: 'shop-tier2', text: '售价 x1.5→x2.2 · 排队 4→6人' },
    { name: '大酒店',     cost: 1800000,  priceMul: 3.5, queue: 8,  art: 'shop-tier3', text: '售价 x2.2→x3.5 · 排队 6→8人' },
    { name: '餐饮帝国',   cost: 20000000, priceMul: 6,   queue: 10, art: 'shop-tier4', text: '售价 x3.5→x6 · 排队 8→10人' },
  ];

  const GOALS = [
    { title: '开局一个土豆', lifetime: 0,          text: '先削它，命运从土豆开始' },
    { title: '削土豆小工',   lifetime: 50,         text: '手起皮落，老板点头' },
    { title: '刀工入门',     lifetime: 400,        text: '菜刀在手' },
    { title: '小饭馆老板',   lifetime: 3000,       text: '自己的店，自己的规矩' },
    { title: '小餐厅掌柜',   lifetime: 30000,      text: '回头客比新客还多' },
    { title: '大酒店掌门',   lifetime: 300000,     text: '宴会排到明年' },
    { title: '百万富翁',     lifetime: 1500000,    text: '土豆削出了百万身家' },
    { title: '一方首富',     lifetime: 12000000,   text: '整条街都是你的店' },
    { title: '超越马斯克',   lifetime: 100000000,  text: '雷霆警告：土豆帝国降临' },
    { title: '买下月球',     lifetime: 1000000000, text: '月球改名：土豆星' },
  ];

  // 广告在「菜刀遥遥无期」的瓶颈期开放，才真的有加速意义
  const AD = { unlockAfterSec: 600, durationSec: 120, cooldownSec: 600, mockWatchSec: 3, dailyCap: 10, firstGateSec: 60 };
  const OFFLINE = { efficiency: 0.4, capSec: 8 * 3600, minSec: 300 };
  // 备料筐：终端成品小筐；一旦下游解锁，这一格就变成「原料筐」，容量随店面档位一起升级
  const STOCK_CAP = { base: 30, pipeline: 120, perTier: 60, perUpgrade: 30 };
  const DOWNSTREAM = { peel: 'chop', chop: 'cook', cook: 'serve', serve: null };
  // 前台食客：上菜必须有人在座，客人吃完离席、空位按节奏补客（画面里的人 = 能不能上菜）
  const GUEST = { base: 3, spawnSec: 1.05, spawnPerTier: 0.10, spawnPerMarketing: 0.07, minSpawnSec: 0.34, maxCap: 24 };
  const SPECIALS = [
    { stage: 'peel',  name: '今日时令 · 新土豆上市，削好售价 x1.5' },
    { stage: 'chop',  name: '今日时令 · 刀工节，切好售价 x1.5' },
    { stage: 'cook',  name: '今日时令 · 锅气日，菜品售价 x1.5' },
    { stage: 'serve', name: '今日时令 · 小费日，上菜收银 x1.5' },
  ];

  const ACHIEVEMENTS = [
    { id: 'peel1',      name: '第一颗土豆',     desc: '削好第 1 颗土豆',        metric: 'peeled',    target: 1,       reward: 2 },
    { id: 'peel100',    name: '土豆杀手',       desc: '累计削土豆 100 颗',      metric: 'peeled',    target: 100,     reward: 30 },
    { id: 'peel1000',   name: '帝国奠基人',     desc: '累计削土豆 1000 颗',     metric: 'peeled',    target: 1000,    reward: 300 },
    { id: 'fruitKnife', name: '水果刀到手',     desc: '买下水果刀',             metric: 'knifeLevel',target: 1,       reward: 20 },
    { id: 'chefKnife',  name: '菜刀解锁',       desc: '买下菜刀',               metric: 'knifeLevel',target: 2,       reward: 100 },
    { id: 'hire1',      name: '第一个员工',     desc: '招募第 1 位帮工',        metric: 'hires',     target: 1,       reward: 50 },
    { id: 'hire10',     name: '小团队成型',     desc: '累计招募 10 次',         metric: 'hires',     target: 10,      reward: 400 },
    { id: 'buyShop',    name: '自己的店',       desc: '买下小饭馆',             metric: 'shopTier',  target: 1,       reward: 500 },
    { id: 'hotel',      name: '大酒店掌门',     desc: '扩张到大酒店',           metric: 'shopTier',  target: 3,       reward: 10000 },
    { id: 'empire',     name: '餐饮帝国',       desc: '扩张到餐饮帝国',         metric: 'shopTier',  target: 4,       reward: 100000 },
    { id: 'ad1',        name: '广告初体验',     desc: '看完第 1 次激励视频',    metric: 'adsWatched',target: 1,       reward: 20 },
    { id: 'ad10',       name: '翻倍常客',       desc: '累计看广告 10 次',       metric: 'adsWatched',target: 10,      reward: 200 },
    { id: 'offline1',   name: '睡后收入',       desc: '第一次领取离线收益',     metric: 'offlineClaims', target: 1,    reward: 50 },
    { id: 'special3',   name: '时令行家',       desc: '经历 3 个时令菜单日',    metric: 'specialDays', target: 3,      reward: 100 },
    { id: 'rep70',      name: '口碑小店',       desc: '口碑达到 70',            metric: 'reputation',target: 70,      reward: 200 },
    { id: 'rep90',      name: '排队王',         desc: '口碑达到 90',            metric: 'reputation',target: 90,      reward: 1500 },
    { id: 'serve100',   name: '上菜如飞',       desc: '累计上菜 100 份',        metric: 'served',    target: 100,     reward: 300 },
    { id: 'hiddenMenu', name: '隐藏菜单',       desc: '集齐 3 条线索',          metric: 'hiddenClues',target: 3,      reward: 500 },
    { id: 'millionaire',name: '百万富翁',       desc: '累计收入达到 150 万',    metric: 'lifetime',  target: 1500000, reward: 5000 },
  ];

  const COMMENTS = {
    good: ['这土豆削得比我的人生还顺','锅气直冲天灵盖，值了','服务员笑得我多给了小费','隐藏菜单名不虚传','排队半小时，吃完觉得排得值','这刀工，土豆都自卑了','老板娘亲自削的土豆就是香','下次带全家来，把招牌吃个遍'],
    mid:  ['味道还行，就是等得有点久','土豆丝粗细不一，练练刀工','价格小贵，偶尔来一次','菜是好菜，店面再亮堂点就好了'],
    bad:  ['等了半天菜还没上，招个人吧','口碑都快跌没了还不整改','这上菜速度，土豆都发芽了','老板，员工工资发了吗？看着没精神'],
  };
  const THUNDER = [
    '一颗土豆，撬动了整条街的午饭生意。',
    '这不是削土豆，是把命运削成薄片，再下锅爆炒。',
    '宴会排到明年，雷霆警告：土豆帝国降临。',
    '恭喜，你的土豆帝国已完成对月球的实际控制。',
  ];

  /* ---------- 工具 ---------- */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function fmt(n) {
    if (n < 1000) return Math.floor(n).toString();
    if (n < 10000) return (n / 1000).toFixed(n < 1000 ? 2 : 1).replace(/\.0$/, '') + '千';
    if (n < 100000000) return (n / 10000).toFixed(n < 100000 ? 1 : 0).replace(/\.0$/, '') + '万';
    return (n / 100000000).toFixed(2).replace(/\.0+$/, '') + '亿';
  }
  function todayStr(d) { d = d || new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function dayIndex(str) { const p = str.split('-').map(Number); return Math.floor(Date.UTC(p[0], p[1] - 1, p[2]) / 86400000); }
  function checksum(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
  function b64encode(s) { return typeof btoa !== 'undefined' ? btoa(unescape(encodeURIComponent(s))) : Buffer.from(s, 'utf8').toString('base64'); }
  function b64decode(s) { return typeof atob !== 'undefined' ? decodeURIComponent(escape(atob(s))) : Buffer.from(s, 'base64').toString('utf8'); }

  /* ---------- 初始状态 ---------- */
  function freshState(now) {
    now = now || Date.now();
    return {
      v: 3,
      coins: 0, lifetime: 0,
      stock: { peel: 0, chop: 0, cook: 0, serve: 0 },
      work:  { peel: 0, chop: 0, cook: 0, serve: 0 },
      knifeLevel: 0,
      unlocks: { knife1: false, chop: false, cook: false, serve: false },
      helpers: { peeler: 0, chopper: 0, chef: 0, waiter: 0 },
      helperLevels: { peeler: 0, chopper: 0, chef: 0, waiter: 0 },
      upgrades: { peelRange: 0, peelSpeed: 0, chopSpeed: 0, cookQuality: 0, serveCharm: 0, marketing: 0, storage: 0 },
      shopTier: 0,
      reputation: 60,
      hiddenMenu: false,
      achievements: {},
      stats: { peeled: 0, chopped: 0, cooked: 0, served: 0, hires: 0, adsWatched: 0,
               offlineClaims: 0, specialDays: 1, hiddenClues: 0, cookSinceClue: 0,
               professionSwitches: 0, offlineEarned: 0 },
      ad: { date: todayStr(new Date(now)), used: 0, lastWatch: -1e12, buffUntil: 0, buffType: '' },
      specialDay: todayStr(new Date(now)),
      guests: Array.from({ length: GUEST.base }, () => ({ here: true, wait: 0 })),
      playSec: 0,
      startedAt: now,
      lastSeen: now,
      tutorialStep: 0,
      tutorialDone: false,
      ended: false,
      lightNext: 45,
      adUnlockShown: false,
    };
  }

  /* ---------- 核心 ---------- */
  class GameCore {
    constructor(opts) {
      opts = opts || {};
      this.storage = opts.storage || null;
      this.now = opts.now || (() => Date.now());
      // 抖音流量版：pace<1 全面加速解锁、noAd 关掉广告入口
      this.mode = { pace: opts.pace || 1, noAd: !!opts.noAd };
      this._ev = {};
      this.state = freshState(this.now());
      this._acc = { peel: 0, chop: 0, cook: 0, serve: 0 };
      this._wageAcc = 0;
      this._repAcc = 0;
      this._lastRevenue = 0;
      this._revenueWindow = 0;
      this.offlineReport = null;
      this.loadedFromSave = false;
      this.load();
    }

    on(ev, fn) { (this._ev[ev] = this._ev[ev] || []).push(fn); return this; }
    emit(ev, data) { (this._ev[ev] || []).forEach(fn => fn(data)); }

    /* --- 派生数值 --- */
    get knife() { return KNIVES[this.state.knifeLevel]; }
    get tier() { return SHOP_TIERS[this.state.shopTier]; }
    get nextTier() { return SHOP_TIERS[this.state.shopTier + 1] || null; }
    get special() { return SPECIALS[dayIndex(this.state.specialDay) % SPECIALS.length]; }
    get adBuffActive() { return this.now() < this.state.ad.buffUntil; }
    get adBuffType() { return this.adBuffActive ? this.state.ad.buffType : ''; }
    get goal() {
      const l = this.state.lifetime;
      let g = GOALS[0], n = null;
      for (let i = 0; i < GOALS.length; i++) { if (l >= GOALS[i].lifetime) { g = GOALS[i]; n = GOALS[i + 1] || null; } }
      return { cur: g, next: n, pct: n ? (l - g.lifetime) / (n.lifetime - g.lifetime) : 1 };
    }
    /* --- 前台食客：座位数、在座人数、补客节奏 --- */
    guestCap() {
      const cap = Math.min(GUEST.maxCap, GUEST.base + this.tier.queue + this.state.upgrades.marketing);
      return this.state.reputation < 20 ? Math.max(1, Math.floor(cap * 0.35)) : cap;
    }
    get queueCount() { return this.guestCap(); } // 经营页排队人数与前台座位口径统一
    /** 门口有人等位，空桌就被立刻填上；没人排队才按基础节奏慢慢等客 */
    guestSpawnSec() {
      const base = Math.max(GUEST.minSpawnSec,
        GUEST.spawnSec - GUEST.spawnPerTier * this.state.shopTier - GUEST.spawnPerMarketing * this.state.upgrades.marketing);
      const q = Math.min(6, this.guestWaiting());
      return Math.max(0.12, base / (1 + 0.45 * q));
    }
    /** 前台固定 3 张桌子 = 3 个可上菜座位；口碑差时冷清到 1~2 桌，店大也只能勉强留住熟客 */
    syncGuests() {
      const s = this.state;
      const cap = this.state.reputation < 20
        ? Math.max(1, Math.min(2, 1 + Math.floor(this.state.shopTier / 3))) : GUEST.base;
      if (!Array.isArray(s.guests)) s.guests = [];
      while (s.guests.length < cap) s.guests.push({ here: false, wait: 0 });
      if (s.guests.length > cap) s.guests.length = cap;
      for (const g of s.guests) g.wait = Math.max(0, g.wait || 0);
      return s.guests;
    }
    guestSeats() { return this.syncGuests(); }
    guestHereCount() { return this.syncGuests().reduce((n, g) => n + (g.here ? 1 : 0), 0); }
    guestHere() { return this.syncGuests().some(g => g.here); }
    guestWaiting() { return this.guestCap() - this.guestHereCount(); } // 门口等位客流（经营页）
    /** 消费一位在座顾客（可指定座位：拖菜给谁，谁吃完离席） */
    consumeGuest(idx) {
      const gs = this.syncGuests();
      const i = typeof idx === 'number' && gs[idx] && gs[idx].here ? idx : gs.findIndex(g => g.here);
      if (i < 0) return -1;
      gs[i].here = false; gs[i].wait = this.guestSpawnSec();
      this.emit('guest', { index: i, here: this.guestHereCount(), cap: gs.length });
      return i;
    }
    tickGuests(dt) {
      for (const g of this.syncGuests()) {
        if (g.here) continue;
        g.wait -= dt;
        if (g.wait <= 0) { g.here = true; g.wait = 0; }
      }
    }
    repMul() { return 0.9 + (this.state.reputation / 100) * 0.2; }
    priceMul(stage) {
      let m = this.tier.priceMul * this.repMul();
      if (this.state.hiddenMenu) m *= 1.10;
      if (this.special.stage === stage) m *= 1.5;
      if (stage === 'cook')  m *= 1 + 0.12 * this.state.upgrades.cookQuality;
      if (stage === 'serve') m *= 1 + 0.12 * this.state.upgrades.serveCharm;
      if (this.adBuffType === 'money') m *= 2;
      return m;
    }
    unitPrice(stage) { return STAGE_MAP[stage].price * this.priceMul(stage); }
    helperEff(count) { let s = 0; for (let i = 0; i < count; i++) s += Math.pow(0.88, i); return s; }
    helperRate(id) {
      const h = HELPER_MAP[id], s = this.state;
      return h.rate * this.helperEff(s.helpers[id]) * (1 + 0.15 * s.helperLevels[id]);
    }
    totalWagePerSec() {
      let w = 0;
      for (const h of HELPERS) w += this.state.helpers[h.id] * h.wagePerMin / 60;
      return w;
    }
    /** 每秒理论营收（用于离线与回本口径） */
    revenueRate() {
      let r = 0;
      for (const h of HELPERS) {
        const st = STAGE_MAP[h.stage];
        r += this.helperRate(h.id) * st.price * this.priceMul(h.stage);
      }
      return r * (this.adBuffType === 'speed' ? 2 : 1);
    }
    unlockCost(key) { return UNLOCK[key] ? Math.round(UNLOCK[key].cost * this.mode.pace) : Infinity; }
    shopCost() { return this.nextTier ? Math.round(this.nextTier.cost * this.mode.pace) : Infinity; }
    helperHireCost(id) { return Math.round(HELPER_MAP[id].hireCost * Math.pow(1.18, this.state.helpers[id]) * this.mode.pace); }
    helperUpgradeCost(id) {
      const lv = this.state.helperLevels[id];
      return Math.round(HELPER_MAP[id].hireCost * 0.9 * Math.pow(1.55, lv) * this.mode.pace);
    }
    upgradeCost(id) { const u = UPGRADE_MAP[id]; return Math.round(u.baseCost * Math.pow(u.growth, this.state.upgrades[id]) * this.mode.pace); }
    /** 招人是「买下饭店」之后才有的权利，不在解锁链上 */
    hireUnlocked() { return this.state.shopTier >= 1; }
    /** 回本秒数：价格 ÷ 边际净收益（扣工资），真实口径 */
    payback(cost, deltaPerSec) { return deltaPerSec > 0.0001 ? cost / deltaPerSec : Infinity; }
    hirePayback(id) {
      const h = HELPER_MAP[id], s = this.state;
      const before = h.rate * this.helperEff(s.helpers[id]) * (1 + 0.15 * s.helperLevels[id]);
      const after  = h.rate * this.helperEff(s.helpers[id] + 1) * (1 + 0.15 * s.helperLevels[id]);
      const delta = (after - before) * STAGE_MAP[h.stage].price * this.priceMul(h.stage) - h.wagePerMin / 60;
      return this.payback(this.helperHireCost(id), delta);
    }
    upgradeHelperPayback(id) {
      const h = HELPER_MAP[id], s = this.state;
      const before = h.rate * this.helperEff(s.helpers[id]) * (1 + 0.15 * s.helperLevels[id]);
      const after  = h.rate * this.helperEff(s.helpers[id]) * (1 + 0.15 * (s.helperLevels[id] + 1));
      const delta = (after - before) * STAGE_MAP[h.stage].price * this.priceMul(h.stage);
      return this.payback(this.helperUpgradeCost(id), delta);
    }
    nextUnlock() {
      for (const k of CHAIN) if (!this.state.unlocks[k]) return k;
      return null;
    }

    /** 推荐升级：固定的「下一步该买什么」顺序，返回当前刚好买得起的第一件（纯逻辑，可单测） */
    recommend() {
      const s = this.state, list = [];
      const nu = this.nextUnlock();
      if (nu) {
        const u = UNLOCK[nu];
        list.push({ act: 'unlock:' + nu, name: u.name, cost: this.unlockCost(nu),
          art: { knife1: 'knife-fruit', chop: 'knife-chef', cook: 'wok', serve: 'char-waiter' }[nu], desc: u.desc });
      }
      const UPG_ART = { peel: 'tool-peeler', chop: 'knife-chef', cook: 'wok-food', serve: 'char-waiter' };
      for (const u of UPGRADES) {
        if (!this.stageUsable(u.stage)) continue;
        const lv = s.upgrades[u.id];
        const eff = u.kind === 'speed' ? '手动速度 +' + Math.round(u.pct * 100) + '%'
          : u.kind === 'price' ? '售价 +' + Math.round(u.pct * 100) + '%'
          : u.kind === 'stock' ? '备料筐 +' + u.pct + ' 格' : '排队 +' + u.pct + ' 人';
        list.push({ act: 'up:' + u.id, name: u.name, cost: this.upgradeCost(u.id), art: UPG_ART[u.stage],
          desc: eff + ' · Lv' + lv + '→Lv' + (lv + 1) });
      }
      if (this.hireUnlocked()) {
        for (const h of HELPERS) {
          if (!this.stageUsable(h.stage) || s.helpers[h.id] >= HELPER_MAX_COUNT) continue;
          list.push({ act: 'hire:' + h.id, name: '招 ' + h.name, cost: this.helperHireCost(h.id), art: h.art,
            desc: '自动' + STAGE_MAP[h.stage].name + ' ' + h.rate + '/秒' });
        }
        for (const h of HELPERS) {
          if (s.helpers[h.id] <= 0 || s.helperLevels[h.id] >= HELPER_MAX_LEVEL) continue;
          list.push({ act: 'hlv:' + h.id, name: h.name + '升级', cost: this.helperUpgradeCost(h.id), art: 'ui-star',
            desc: 'Lv' + s.helperLevels[h.id] + '→Lv' + (s.helperLevels[h.id] + 1) + ' · 效率 +15%' });
        }
      }
      if (this.nextTier) list.push({ act: 'shop', name: '买下' + this.nextTier.name, cost: this.shopCost(), art: 'ui-shop', desc: this.nextTier.text });
      return list.find(x => x.cost <= s.coins) || null;
    }

    /* --- 主循环 --- */
    tick(dt) {
      const s = this.state;
      dt = clamp(dt, 0, 1);
      s.playSec += dt;
      const speedMul = this.adBuffType === 'speed' ? 2 : 1;
      this.tickGuests(dt);

      // 自动产出（严格流水线：下游消耗上游库存）
      for (const h of HELPERS) {
        const st = h.stage;
        if (s.helpers[h.id] <= 0) continue;
        if (!this.stageUsable(st)) continue;
        if (st === 'serve' && !this.guestHere()) continue; // 没客人时帮工原地待命，不丢累计进度
        if (s.coins <= 0 && this.totalWagePerSec() > 0) continue; // 欠薪停工
        this._acc[st] += this.helperRate(h.id) * speedMul * dt;
        while (this._acc[st] >= 1) {
          this._acc[st] -= 1;
          if (!this.produce(st, 'auto')) { this._acc[st] = 0; break; }
        }
      }

      // 工资
      const wage = this.totalWagePerSec();
      if (wage > 0) {
        this._wageAcc += wage * dt;
        if (this._wageAcc >= 1) {
          const pay = Math.floor(this._wageAcc); this._wageAcc -= pay;
          if (s.coins >= pay) s.coins -= pay;
          else { s.coins = 0; s.reputation = Math.max(0, s.reputation - 1.5); this.emit('toast', '发不出工资了，帮工停工'); }
        }
      }

      // 光点计时
      s.lightNext -= dt;
      if (s.lightNext <= 0) { s.lightNext = 18 + Math.random() * 18; this.emit('light', this.makeLight()); }

      // 成就 / 称号
      this.checkAchievements();
    }

    makeLight() {
      const r = Math.random();
      return { type: r < 0.6 ? 'coin' : r < 0.88 ? 'veg' : 'guest', rare: Math.random() < 0.08, ttl: 25 };
    }

    stageUsable(st) {
      if (st === 'peel') return true;
      if (st === 'chop') return this.state.unlocks.chop;
      if (st === 'cook') return this.state.unlocks.cook;
      if (st === 'serve') return this.state.unlocks.serve;
      return false;
    }
    upstream(st) { return { peel: null, chop: 'peel', cook: 'chop', serve: 'cook' }[st]; }

    /** 这一格备料筐能装多少：终端成品 30；下游已解锁则扩容成原料筐，
     *  容量随店面档位、以及花钱买的「备料筐」升级一起变大 */
    stockCap(st) {
      const down = DOWNSTREAM[st];
      const extra = STOCK_CAP.perUpgrade * this.state.upgrades.storage;
      if (!down || !this.stageUsable(down)) return STOCK_CAP.base + extra;
      return STOCK_CAP.pipeline + STOCK_CAP.perTier * this.state.shopTier + extra;
    }

    /** 完成一道工序：进库存，老板当场结一次工钱（打工人是计件的，不经手卖货） */
    produce(st, source, guestIdx) {
      const s = this.state;
      const up = this.upstream(st);
      // 上菜是「有人在座点单」才成立的工位：先查客人，再查菜，避免没客也白扣一份菜
      if (st === 'serve' && !this.guestHere()) {
        if (source === 'manual') this.emit('toast', '客人还在入座，稍等一下');
        return false;
      }
      if (up && s.stock[up] <= 0) { if (source === 'manual') this.emit('toast', '原料断档了，先补上游'); return false; }
      if (up) s.stock[up] -= 1;
      if (st === 'serve') this.consumeGuest(guestIdx);
      // 筐满了老板当场收走（工钱照结，不会挂机堆出天数字）
      s.stock[st] = Math.min(this.stockCap(st), s.stock[st] + 1);
      const key = { peel: 'peeled', chop: 'chopped', cook: 'cooked', serve: 'served' }[st];
      s.stats[key] += 1;
      const earned = this.unitPrice(st);
      this.addCoins(earned);
      this._lastRevenue += earned;
      this.emit('earn', { stage: st, source, amount: earned });
      if (st === 'serve') { s.reputation = clamp(s.reputation + 0.12, 0, 100); }
      if (st === 'cook') {
        s.stats.cookSinceClue += 1;
        if (!s.hiddenMenu && s.stats.hiddenClues < 3 && (s.stats.cookSinceClue >= 25 || Math.random() < 0.04)) {
          s.stats.cookSinceClue = 0; s.stats.hiddenClues += 1;
          this.emit('clue', s.stats.hiddenClues);
          if (s.stats.hiddenClues >= 3) { s.hiddenMenu = true; this.emit('toast', '隐藏菜单解锁！全店售价 +10%'); }
        }
      }
      this.emit('produce', { stage: st, source, price: this.unitPrice(st) });
      return true;
    }

    /** 一次拖菜手势 = 一份上菜：结一份工钱、走一位顾客，不再攒进度条。
     *  天然节流靠「后厨炒好的菜」和「在座顾客」，所以快而不崩数值 */
    serveOnce(guestIdx) {
      if (!this.stageUsable('serve')) return false;
      if (!this.guestHere()) {
        if (this._guestToastT === undefined || this.now() - this._guestToastT > 2500) {
          this._guestToastT = this.now(); this.emit('toast', '客人还在入座，稍等一下');
        }
        return false;
      }
      if (this.state.stock.cook <= 0) { this.emit('toast', '原料断档了，先补上游'); return false; }
      this.state.work.serve = 0; // 手动上菜不再走 work 累积，避免残留半截进度
      return this.produce('serve', 'manual', guestIdx);
    }

    /** 手动滑动：折算工作量，刀越大范围/速度越快（数值模拟的保守连续滑动口径） */
    manualWork(st, distance, guestIdx) {
      if (!this.stageUsable(st)) return 0;
      if (st === 'serve' && !this.guestHere()) {
        // 没客人时不累积假进度，明确告诉玩家在等什么（2.5 秒节流，不糊屏）
        if (this._guestToastT === undefined || this.now() - this._guestToastT > 2500) {
          this._guestToastT = this.now(); this.emit('toast', '客人还在入座，稍等一下');
        }
        return this.workPct(st);
      }
      const s = this.state, def = STAGE_MAP[st];
      let mul = 2 * this.knife.rangeMul * this.knife.speedMul;
      if (st === 'peel') mul *= (1 + 0.10 * s.upgrades.peelRange + 0.08 * s.upgrades.peelSpeed);
      if (st === 'chop') mul *= (1 + 0.08 * s.upgrades.chopSpeed);
      const gain = clamp(distance, 0, 260) * mul;
      s.work[st] += gain;
      const pct = clamp(s.work[st] / def.work, 0, 1);
      if (s.work[st] >= def.work) {
        s.work[st] -= def.work;
        this.produce(st, 'manual', guestIdx);
      }
      return pct;
    }
    workPct(st) { return clamp(this.state.work[st] / STAGE_MAP[st].work, 0, 1); }

    addCoins(n) { this.state.coins += n; this.state.lifetime += n; }

    /* --- 购买 --- */
    buyUnlock(key) {
      const u = UNLOCK[key], s = this.state;
      if (!u || s.unlocks[key]) return false;
      if (this.nextUnlock() !== key) return false;
      const c = this.unlockCost(key);
      if (s.coins < c) return false;
      s.coins -= c;
      s.unlocks[key] = true;
      if (key === 'knife1') s.knifeLevel = 1;
      if (key === 'chop') s.knifeLevel = 2;
      this.emit('unlock', { key, ...u });
      this.checkAchievements();
      return true;
    }
    buyUpgrade(id) {
      const u = UPGRADE_MAP[id], s = this.state;
      if (!u) return false;
      if (u.stage !== 'peel' && !this.stageUsable(u.stage)) return false;
      const c = this.upgradeCost(id);
      if (s.coins < c) return false;
      s.coins -= c; s.upgrades[id] += 1;
      this.emit('upgrade', { id, name: u.name, level: s.upgrades[id] });
      return true;
    }
    hire(id) {
      const h = HELPER_MAP[id], s = this.state;
      if (!this.hireUnlocked() || !this.stageUsable(h.stage)) return false;
      if (s.helpers[id] >= HELPER_MAX_COUNT) return false;
      const c = this.helperHireCost(id);
      if (s.coins < c) return false;
      s.coins -= c; s.helpers[id] += 1; s.stats.hires += 1;
      this.emit('hire', { id, name: h.name, count: s.helpers[id], story: h.story });
      this.checkAchievements();
      return true;
    }
    upgradeHelper(id) {
      const h = HELPER_MAP[id], s = this.state;
      if (s.helpers[id] <= 0 || s.helperLevels[id] >= HELPER_MAX_LEVEL) return false;
      const c = this.helperUpgradeCost(id);
      if (s.coins < c) return false;
      s.coins -= c; s.helperLevels[id] += 1;
      this.emit('helperLevel', { id, name: h.name, level: s.helperLevels[id] });
      return true;
    }
    buyShop() {
      const s = this.state, n = this.nextTier;
      const cost = this.shopCost();
      if (!n || s.coins < cost) return false;
      const from = this.tier;
      s.coins -= cost; s.shopTier += 1;
      this.emit('shop', { from, to: n, tier: s.shopTier });
      if (s.shopTier === 1) this.emit('hireOpen'); // 有了自己的店，才招得到人
      this.checkAchievements();
      return true;
    }

    /* --- 广告 --- */
    adAvailable() {
      const s = this.state;
      if (this.mode.noAd) return false; // 抖音流量版：零广告干扰
      if (s.ad.date !== todayStr(new Date(this.now()))) { s.ad.date = todayStr(new Date(this.now())); s.ad.used = 0; }
      if (s.playSec < AD.firstGateSec || s.playSec < AD.unlockAfterSec) return false;
      if (s.ad.used >= AD.dailyCap) return false;
      if (this.now() - s.ad.lastWatch < AD.cooldownSec * 1000) return false;
      return true;
    }
    adLeft() { return AD.dailyCap - this.state.ad.used; }
    watchAd(type) {
      if (!this.adAvailable()) return false;
      const s = this.state;
      s.ad.used += 1; s.ad.lastWatch = this.now();
      s.ad.buffUntil = this.now() + AD.durationSec * 1000;
      s.ad.buffType = type;
      s.stats.adsWatched += 1;
      this.emit('ad', { type, left: this.adLeft() });
      this.checkAchievements();
      return true;
    }

    /* --- 光点 --- */
    collectLight(light) {
      const s = this.state, mul = light.rare ? 5 : 1;
      let msg = '';
      if (light.type === 'coin') {
        const c = Math.max(4, this.unitPrice('peel') * 6) * mul;
        this.addCoins(c); msg = '+' + fmt(c) + ' 币' + (light.rare ? ' 暴击 x5!' : '');
      } else if (light.type === 'veg') {
        const n = 3 * mul; s.stock.peel = Math.min(this.stockCap('peel'), s.stock.peel + n); s.stats.peeled += n; msg = '+' + n + ' 削好土豆' + (light.rare ? ' 暴击 x5!' : '');
      } else {
        const n = 1 * mul;
        let served = 0;
        for (let i = 0; i < n; i++) {
          if (s.stock.cook <= 0 || !this.guestHere()) break;
          s.stock.cook -= 1; this.consumeGuest();
          this.addCoins(this.unitPrice('serve')); s.stats.served += 1; served++;
        }
        msg = served ? '神秘食客' + (light.rare ? ' 大单 x5!' : ' 光顾') : '客人还没入座，食客白跑一趟';
      }
      this.emit('collect', { light, msg });
      return msg;
    }

    /* --- 离线 --- */
    computeOffline() {
      const s = this.state, el = (this.now() - s.lastSeen) / 1000;
      if (el < OFFLINE.minSec) return null;
      const cap = Math.min(el, OFFLINE.capSec);
      const rate = this.revenueRate() - this.totalWagePerSec();
      if (rate <= 0) return null;
      const amount = Math.floor(cap * OFFLINE.efficiency * rate);
      if (amount <= 0) return null;
      const rows = HELPERS.filter(h => s.helpers[h.id] > 0).map(h => ({
        name: h.name, count: s.helpers[h.id],
        amount: Math.floor(cap * OFFLINE.efficiency * this.helperRate(h.id) * STAGE_MAP[h.stage].price * this.priceMul(h.stage)),
      }));
      return { seconds: el, capped: cap > el - 1 ? false : true, amount, rows, special: this.special.name,
               double: this.adAvailable() };
    }
    claimOffline(double) {
      const rep = this.offlineReport;
      if (!rep) return 0;
      let amount = rep.amount;
      if (double && this.adAvailable()) { this.watchAd('offline'); amount *= 2; }
      this.addCoins(amount);
      this.state.stats.offlineClaims += 1;
      this.state.stats.offlineEarned += amount;
      this.emit('offlineClaim', amount);
      this.offlineReport = null;
      this.checkAchievements();
      return amount;
    }

    /* --- 成就 --- */
    metric(name) {
      const s = this.state;
      if (name === 'knifeLevel') return s.knifeLevel;
      if (name === 'shopTier') return s.shopTier;
      if (name === 'reputation') return s.reputation;
      return s.stats[name] || 0;
    }
    checkAchievements() {
      const s = this.state;
      for (const a of ACHIEVEMENTS) {
        if (s.achievements[a.id]) continue;
        if (this.metric(a.metric) >= a.target) {
          s.achievements[a.id] = true;
          this.addCoins(a.reward);
          this.emit('achievement', a);
        }
      }
    }
    achievementCount() { return Object.keys(this.state.achievements).length; }

    /* --- 存档：校验和信封 + 主备双轮转 --- */
    serialize() { return JSON.stringify({ v: 3, t: this.now(), d: this.state, c: checksum(JSON.stringify(this.state)) }); }
    save() {
      if (!this.storage) return;
      const s = this.state; s.lastSeen = this.now();
      const env = this.serialize();
      try {
        const prev = this.storage.getItem('potato-main');
        if (prev) this.storage.setItem('potato-backup', prev);
        this.storage.setItem('potato-main', env);
      } catch (e) { /* 容量满时忽略 */ }
    }
    load() {
      if (!this.storage) return;
      for (const key of ['potato-main', 'potato-backup']) {
        try {
          const raw = this.storage.getItem(key); if (!raw) continue;
          const env = JSON.parse(raw);
          if (!env || !env.d || env.c !== checksum(JSON.stringify(env.d))) continue;
          const d = env.d;
          if (d.v !== 3 || typeof d.coins !== 'number') continue;
          const base = freshState(this.now());
          this.state = Object.assign(base, d);
          this.state.stats = Object.assign(base.stats, d.stats || {});
          this.state.stock = Object.assign(base.stock, d.stock || {});
          this.state.work = Object.assign(base.work, d.work || {});
          this.state.unlocks = Object.assign(base.unlocks, d.unlocks || {});
          this.state.helpers = Object.assign(base.helpers, d.helpers || {});
          this.state.helperLevels = Object.assign(base.helperLevels, d.helperLevels || {});
          this.state.upgrades = Object.assign(base.upgrades, d.upgrades || {});
          // 夹库存必须在 upgrades 合并之后：容量含花钱买的「备料筐」升级
          for (const st of Object.keys(this.state.stock)) this.state.stock[st] = clamp(this.state.stock[st] || 0, 0, this.stockCap(st));
          this.state.achievements = Object.assign({}, d.achievements || {});
          this.state.ad = Object.assign(base.ad, d.ad || {});
          const day = todayStr(new Date(this.now()));
          if (this.state.specialDay !== day) { this.state.specialDay = day; this.state.stats.specialDays = (this.state.stats.specialDays || 1) + 1; }
          if (this.state.ad.date !== day) { this.state.ad.date = day; this.state.ad.used = 0; }
          this.offlineReport = this.computeOffline();
          this.loadedFromSave = true;
          return;
        } catch (e) { /* 坏档回退备份 */ }
      }
    }
    exportCode() { return 'POTATO1.' + b64encode(this.serialize()); }
    importCode(code) {
      if (typeof code !== 'string' || !code.startsWith('POTATO1.')) return false;
      try {
        const env = JSON.parse(b64decode(code.slice(8)));
        if (env.c !== checksum(JSON.stringify(env.d))) return false;
        if (this.storage) this.storage.setItem('potato-main', JSON.stringify(env));
        this.load(); return true;
      } catch (e) { return false; }
    }
    reset() {
      this.state = freshState(this.now());
      this.loadedFromSave = false; this.offlineReport = null;
      this._acc = { peel: 0, chop: 0, cook: 0, serve: 0 }; this._wageAcc = 0;
      if (this.storage) { this.storage.removeItem('potato-main'); this.storage.removeItem('potato-backup'); }
    }
  }

  return {
    GameCore, freshState, STAGES, STAGE_MAP, UNLOCK, CHAIN, KNIVES, HELPERS, HELPER_MAP,
    HELPER_MAX_COUNT, HELPER_MAX_LEVEL, UPGRADES, UPGRADE_MAP, SHOP_TIERS, GOALS, AD,
    OFFLINE, STOCK_CAP, GUEST, SPECIALS, ACHIEVEMENTS, COMMENTS, THUNDER, fmt, clamp, todayStr, dayIndex, checksum,
  };
});
