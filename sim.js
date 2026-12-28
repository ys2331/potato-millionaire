/* 数值模拟：贪心活跃玩家（不看广告），验证解锁时间点与全程可通性 */
const C = require('./core.js');

function makeStorage() { const m = {}; return { getItem: k => m[k] || null, setItem: (k, v) => m[k] = v, removeItem: k => delete m[k] }; }

function simulate(minutes, opts = {}) {
  let t = 0;
  const st = makeStorage();
  const g = new C.GameCore({ storage: st, now: () => 1700000000000 + t * 1000,
    pace: opts.pace || 1, noAd: !!opts.noAd });
  const dt = 0.25;
  const log = {}, unlockAt = {}, shopAt = {};
  let firstHire = null, firstAd = null;

  // 活跃玩家：每秒约 260px 滑动距离，优先最高价值工位；工钱在产出时当场结算
  const SWIPE_PER_SEC = opts.swipe || 260;
  let buyAcc = 0;

  while (t < minutes * 60) {
    t += dt;
    g.tick(dt);

    // 手动：选当前可用的最高价工位（但需要上游有料）
    let best = null;
    for (const s of ['serve', 'cook', 'chop', 'peel']) {
      if (!g.stageUsable(s)) continue;
      const up = g.upstream(s);
      if (up && g.state.stock[up] <= 0) continue;
      if (!best || C.STAGE_MAP[s].price > C.STAGE_MAP[best].price) best = s;
    }
    if (!best) best = 'peel';
    if (g.state.stock[g.upstream(best)] !== undefined || best === 'peel') {
      g.manualWork(best, SWIPE_PER_SEC * dt);
    }

    buyAcc += dt;
    if (buyAcc >= 1) {
      buyAcc = 0;
      // 线性解锁优先
      const nu = g.nextUnlock();
      if (nu && g.state.coins >= g.unlockCost(nu)) { g.buyUnlock(nu); unlockAt[nu] = Math.round(t); continue; }
      // 买店（自己的店 → 才开放招人）
      const nt = g.nextTier;
      if (nt && g.state.coins >= g.shopCost() * 1.15) { g.buyShop(); shopAt[g.state.shopTier] = Math.round(t); continue; }
      // 招人/升级：按回本秒数贪心
      if (g.hireUnlocked()) {
        let bestBuy = null, bestPb = Infinity;
        for (const h of C.HELPERS) {
          if (!g.stageUsable(h.stage)) continue;
          const pb = g.hirePayback(h.id), c = g.helperHireCost(h.id);
          if (pb < bestPb && c <= g.state.coins) { bestPb = pb; bestBuy = { k: 'hire', id: h.id }; }
          const pb2 = g.upgradeHelperPayback(h.id), c2 = g.helperUpgradeCost(h.id);
          if (g.state.helpers[h.id] > 0 && pb2 < bestPb && c2 <= g.state.coins) { bestPb = pb2; bestBuy = { k: 'hlv', id: h.id }; }
        }
        for (const u of C.UPGRADES) {
          if (u.stage !== 'peel' && !g.stageUsable(u.stage)) continue;
          if (u.kind === 'stock') continue; // 备料筐是缓冲升级，不进「收益回本」口径
          const c = g.upgradeCost(u.id);
          // 升级按经验回本估算：把升级看作提升手动/售价
          const pb = c / Math.max(0.05, g.revenueRate() * u.pct * 0.5 + 0.5);
          if (pb < bestPb && c <= g.state.coins) { bestPb = pb; bestBuy = { k: 'up', id: u.id }; }
        }
        if (bestBuy && bestPb < 600) {
          if (bestBuy.k === 'hire') { g.hire(bestBuy.id); if (firstHire === null) firstHire = Math.round(t); }
          else if (bestBuy.k === 'hlv') g.upgradeHelper(bestBuy.id);
          else g.buyUpgrade(bestBuy.id);
        }
      }
    }

    for (const k of C.CHAIN) if (g.state.unlocks[k] && unlockAt[k] === undefined) unlockAt[k] = Math.round(t);
    for (let i = 1; i <= 4; i++) if (g.state.shopTier >= i && shopAt[i] === undefined) shopAt[i] = Math.round(t);
    const m = Math.round(t / 60);
    if (t % 60 < dt) log[m + 'min'] = { coins: Math.round(g.state.coins), lifetime: Math.round(g.state.lifetime), tier: g.state.shopTier };
  }
  return { unlockAt, shopAt, firstHire, log, final: {
    lifetime: Math.round(g.state.lifetime), shopTier: g.state.shopTier,
    helpers: g.state.helpers, helperLevels: g.state.helperLevels, upgrades: g.state.upgrades,
    stats: g.state.stats, revenueRate: +g.revenueRate().toFixed(1),
  } };
}

const fast = process.argv[3] === 'fast';
const r = simulate(Number(process.argv[2] || 240), { pace: fast ? 0.55 : 1, noAd: fast });
console.log('=== 解锁时间点（秒）===');
for (const k of C.CHAIN) console.log('  ' + C.UNLOCK[k].name.padEnd(12), (r.unlockAt[k] || '—') + 's', r.unlockAt[k] ? '≈' + (r.unlockAt[k] / 60).toFixed(1) + 'min' : '');
console.log('  首招', r.firstHire + 's');
console.log('=== 买店时间点（秒）===');
for (let i = 1; i <= 4; i++) console.log('  ' + C.SHOP_TIERS[i].name.padEnd(10), (r.shopAt[i] || '—') + 's', r.shopAt[i] ? '≈' + (r.shopAt[i] / 60).toFixed(1) + 'min' : '');
console.log('=== 里程碑 ===');
for (const k of ['1min', '5min', '10min', '30min', '60min', '120min', '240min']) if (r.log[k]) console.log(' ', k, r.log[k]);
console.log('=== 终局 ===', JSON.stringify(r.final, null, 1));
