/* 前台食客联动专项单测：画面里的人 = 能不能上菜（纯逻辑，不依赖 DOM） */
const C = require('../core.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fail++; console.log('  FAIL ' + name, extra === undefined ? '' : extra); } };
const mk = (opts = {}) => new C.GameCore(Object.assign({ now: () => 1700000000000 }, opts));
const g = mk();

// 1 初始在座人数与座位
ok('1 初始 3 桌满座', g.guestSeats().length === 3 && g.guestHereCount() === 3, g.guestSeats());
ok('2 queueCount = 座位容量', g.queueCount === g.guestCap() && g.guestCap() === 3);

// 2 店面 / 招牌 / 口碑 对客流口径的影响
g.state.shopTier = 1; g.state.upgrades.marketing = 2;
ok('3 买店+招牌抬高排队客流', g.guestCap() === 3 + 4 + 2, g.guestCap());
ok('4 补客随店档/招牌变快', g.guestSpawnSec() < C.GUEST.spawnSec, g.guestSpawnSec());
g.state.reputation = 10;
ok('5 口碑低时前台冷清到 1 桌', g.guestSeats().length === 1 && g.guestCap() === 3, g.guestSeats().length + '/' + g.guestCap());
g.state.reputation = 60; g.state.shopTier = 0; g.state.upgrades.marketing = 0;

// 3 旧档兼容：没有 guests / 长度不对，都要自动补齐
g.state.guests = undefined;
ok('6 旧档无 guests 自动补座', g.syncGuests().length === 3 && g.syncGuests().every(x => x.here === false));
g.state.guests = [{ here: true, wait: 0 }];
ok('7 座位数不足自动补齐', g.syncGuests().length === 3);
g.state.guests = Array.from({ length: 9 }, () => ({ here: true, wait: 0 }));
ok('8 座位上限对齐前台', g.syncGuests().length === 3);

// 4 上菜必须有客；没客不扣菜、不结钱、不涨统计
g.reset();
g.state.unlocks.serve = true;
g.state.stock.cook = 5;
g.state.guests.forEach(x => { x.here = false; x.wait = 99; });
const coins0 = g.state.coins;
ok('9 没客时 produce(serve) 失败', g.produce('serve', 'manual') === false);
ok('10 没客不扣菜', g.state.stock.cook === 5, g.state.stock.cook);
ok('11 没客不结工钱', g.state.coins === coins0);
const w0 = g.state.work.serve;
g.manualWork('serve', 200);
ok('12 没客不累积假进度', g.state.work.serve === w0, g.state.work.serve);

// 5 有客时按指定座位消费；拖给谁谁离席
g.state.guests.forEach(x => { x.here = true; x.wait = 0; });
ok('13 指定座位消费', g.consumeGuest(2) === 2 && g.state.guests[2].here === false && g.state.guests[0].here === true);
ok('14 自动选第一个在座的', g.consumeGuest() === 0 && g.state.guests[0].here === false);
ok('15 无客可消费返回 -1', (g.state.guests[1].here = false, g.consumeGuest() === -1));
g.state.guests.forEach(x => { x.here = true; x.wait = 0; });
const before = g.state.stats.served;
ok('16 有客时上菜成功', g.produce('serve', 'manual', 1) === true);
ok('17 上菜消耗一份菜', g.state.stock.cook === 4, g.state.stock.cook);
ok('18 上菜消费指定顾客', g.state.guests[1].here === false && g.state.guests[0].here === true && g.state.guests[2].here === true);
ok('19 统计与工钱同步', g.state.stats.served === before + 1 && g.state.coins > coins0);

// 6 空桌按节奏补客
const spawn = g.guestSpawnSec();
g.tick(1); g.tick(spawn - 1 + 0.05);
ok('20 空桌到点补客', g.state.guests[1].here === true, g.state.guests);
ok('21 补客后又可上菜', g.guestHere() === true);

// 7 菜断档仍然优先于顾客判定之外独立生效
g.state.stock.cook = 0;
ok('22 菜断档上菜失败', g.produce('serve', 'manual') === false && g.guestHereCount() === 3);

// 8 神秘食客光点同样吃「有客 + 有菜」
g.state.stock.cook = 2;
const c0 = g.state.coins;
g.collectLight({ type: 'guest', rare: false });
ok('23 光点消耗 1 菜 1 客', g.state.stock.cook === 1 && g.state.coins > c0 && g.guestHereCount() === 2);
g.state.guests.forEach(x => { x.here = false; x.wait = 99; });
const c1 = g.state.coins;
g.collectLight({ type: 'guest', rare: true });
ok('24 无客时光点不白送钱', g.state.coins === c1 && g.state.stock.cook === 1);

// 9 自动帮工无客待命，不丢累计进度
g.state.guests.forEach(x => { x.here = true; x.wait = 0; });
g.state.helpers.waiter = 1; g.state.coins = 100; g._acc.serve = 0.9;
g.state.guests.forEach(x => { x.here = false; x.wait = 99; });
g.tick(0.25);
ok('25 无客时帮工待命不丢进度', g._acc.serve >= 0.9, g._acc.serve);

// 10 存档往返保留座位状态
const mem = {}; const storage = { getItem: k => mem[k] || null, setItem: (k, v) => mem[k] = v, removeItem: k => delete mem[k] };
const a = new C.GameCore({ storage, now: () => 1700000000000 });
a.state.guests[0].here = false; a.state.guests[0].wait = 0.7; a.save();
const b = new C.GameCore({ storage, now: () => 1700000000000 });
ok('26 存档往返保留顾客', b.state.guests[0].here === false && Math.abs(b.state.guests[0].wait - 0.7) < .001, b.state.guests);

// 11 一次滑动 = 一份上菜（不攒进度条）
const h = mk();
h.state.unlocks.serve = true; h.state.stock.cook = 4;
const sv = h.state.stats.served, cc = h.state.coins;
h.state.work.serve = 700;
ok('27 一次拖菜就结一份工钱', h.serveOnce(1) === true && h.state.stats.served === sv + 1 && h.state.stock.cook === 3 && h.state.coins > cc);
ok('28 不再留半截进度条', h.state.work.serve === 0);
ok('29 拖给谁谁离席', h.state.guests[1].here === false && h.guestHereCount() === 2);
h.state.stock.cook = 0;
ok('30 没菜时一次滑动也拦住', h.serveOnce() === false && h.state.stats.served === sv + 1);

// 12 门口等位人数越多，空桌补客越快
const k = mk();
const base = k.guestSpawnSec();
k.state.shopTier = 1;
const boosted = k.guestSpawnSec();
ok('31 有等位时补客明显更快', boosted < base * 0.6, base + ' -> ' + boosted);
k.consumeGuest(0);
ok('32 消费一位后仍保持快节奏', k.guestSpawnSec() < base);

console.log('食客联动单测: ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
