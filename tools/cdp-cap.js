/* 备料筐容量回归验收：解锁下游后容量扩容、顶栏显示、无运行时错误 */
const http = require('http'), fs = require('fs');
const OUT = 'C:/Users/71918/WorkBuddy/2026-12-28-18-15-42/';
const get = p => new Promise(r => http.get({ host: '127.0.0.1', port: 9222, path: p }, x => { let s = ''; x.on('data', d => s += d); x.on('end', () => r(JSON.parse(s))); }));
(async () => {
  const t = (await get('/json')).find(x => x.type === 'page' && x.url.includes('index.html'));
  const ws = new WebSocket(t.webSocketDebuggerUrl); let id = 0; const p = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && p.has(m.id)) { p.get(m.id)(m); p.delete(m.id); } };
  await new Promise(r => ws.onopen = r);
  const send = (method, params) => new Promise(r => { const i = ++id; p.set(i, r); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true }); return r.result && r.result.result ? r.result.result.value : null; };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const shot = async n => { const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(OUT + n + '.png', Buffer.from(s.result.data, 'base64')); };

  await send('Page.enable');
  await send('Page.navigate', { url: 'http://127.0.0.1:8901/index.html?fresh=1&go=1&noguide=1&nooffline=1' });
  await wait(2200);
  console.log('1 开局容量', await ev(`({peelCap:__core.stockCap('peel'),shown:document.getElementById('cap-peel').textContent,err:(window.__errs||[]).join('|')||'none'})`));
  await shot('v4-cap-start');

  // 直接买齐到「菜刀+砧板」，观察削皮筐扩容
  console.log('2 解锁切菜后', await ev(`(()=>{__core.addCoins(2000);__core.buyUnlock('knife1');__core.buyUnlock('chop');
    __core.state.stock.peel=60;__core.state.stock.chop=12;
    return {peelCap:__core.stockCap('peel'),chopCap:__core.stockCap('chop'),
      shown:document.getElementById('cap-peel').textContent,peel:__core.state.stock.peel};})()`));
  await wait(300);
  await shot('v4-cap-chop');
  console.log('3 顶栏显示', await ev(`({peel:document.getElementById('n-peel').textContent,cap:document.getElementById('cap-peel').textContent,
    chop:document.getElementById('n-chop').textContent,capChop:document.getElementById('cap-chop').textContent,
    err:(window.__errs||[]).join('|')||'none'})`));

  // 满筐高亮
  console.log('4 满筐高亮', await ev(`(()=>{__core.state.stock.peel=__core.stockCap('peel');return {full:document.getElementById('chip-peel').className,cap:__core.stockCap('peel')};})()`));
  // 买店再扩容
  console.log('5 买店扩容', await ev(`(()=>{__core.addCoins(__core.shopCost());__core.buyShop();
    return {tier:__core.state.shopTier,peelCap:__core.stockCap('peel'),hireOpen:__core.hireUnlocked()};})()`));
  await wait(400);
  // 花钱买「备料筐」：顶栏 /120 应实时变大
  await ev(`(()=>{__core.addCoins(5000);__core.buyUpgrade('storage');return null;})()`); await wait(300);
  console.log('6 买备料筐升级', await ev(`({lv:__core.state.upgrades.storage,cap:__core.stockCap('peel'),
    shown:document.getElementById('cap-peel').textContent})`));
  await shot('v4-cap-storage');
  console.log('7 运行时错误', await ev(`(window.__errs||[]).join('|')||'none'`));
  ws.close();
})();
