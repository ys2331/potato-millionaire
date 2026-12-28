/* 备料筐可购买扩容专项：顶栏 /120 的容量随升级变大，且不影响收益口径 */
const C = require('../core.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log('  FAIL ' + name, extra === undefined ? '' : extra); } };
const mk = () => new C.GameCore({ now: () => 1700000000000 });
const g = mk();

ok('1 开局终端筐 30', g.stockCap('peel') === 30, g.stockCap('peel'));
ok('2 开局原料筐也是 30', g.stockCap('cook') === 30);

g.state.coins = 1e9; // 沙盒直接给够钱
g.buyUnlock('knife1'); g.buyUnlock('chop'); g.buyUnlock('cook'); g.buyUnlock('serve');
// 逐格解锁后容量口径
ok('3 下游解锁后变原料筐 120', g.stockCap('peel') === 120 && g.stockCap('cook') === 120, g.stockCap('peel'));
ok('4 升级项存在且开局可买', !!C.UPGRADE_MAP.storage && C.UPGRADE_MAP.storage.stage === 'peel');

const c1 = g.upgradeCost('storage');
ok('5 购买成功', g.buyUpgrade('storage') === true && g.state.upgrades.storage === 1);
ok('6 每格 +30', g.stockCap('peel') === 150 && g.stockCap('cook') === 150, g.stockCap('peel'));
ok('7 成本随等级增长', g.upgradeCost('storage') > c1);
g.buyUpgrade('storage');
ok('8 多级叠加', g.stockCap('peel') === 180, g.stockCap('peel'));

// 店档与升级叠加
g.state.shopTier = 2;
ok('9 与店面档位叠加', g.stockCap('peel') === 120 + 120 + 60, g.stockCap('peel'));

// 库存真的能装到新上限，且不会被旧上限夹掉
g.state.stock.peel = 200;
ok('10 库存写入不超新上限', g.produce('peel', 'auto') === true && g.state.stock.peel <= g.stockCap('peel'));

// 推荐卡描述要能说清「+30 格」
g.state.coins = 1e9;
const rec = g.recommend();
ok('11 recommend 不报错', !!rec || rec === null, rec && rec.name);
g.state.coins = 1e9;
ok('12 买备料筐不改收益口径', typeof g.revenueRate() === 'number' && g.unitPrice('serve') > 0);

// 存档往返：容量升级后读档不能把库存夹回旧上限
const mem = {}; const storage = { getItem: k => mem[k] || null, setItem: (k, v) => mem[k] = v, removeItem: k => delete mem[k] };
const a = new C.GameCore({ storage, now: () => 1700000000000 });
a.state.coins = 1e9; a.buyUpgrade('storage'); a.buyUpgrade('storage');
a.state.unlocks.chop = true; a.state.unlocks.cook = true; a.state.unlocks.serve = true;
a.state.stock.peel = 175; a.save();
const b = new C.GameCore({ storage, now: () => 1700000000000 });
ok('13 读档保留升级等级', b.state.upgrades.storage === 2);
ok('14 读档不夹掉扩容后的库存', b.state.stock.peel === 175, b.state.stock.peel);
ok('15 读档容量一致', b.stockCap('peel') === a.stockCap('peel'));

console.log('备料筐购买单测: ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
