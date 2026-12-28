/* 前台食客联动画面验收：人数 = 能不能上菜，空桌→入座中→补客闭环 */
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
  const state = () => ev(`(()=>({seats:__core.guestSeats().map(g=>({here:g.here,wait:+g.wait.toFixed(2)})),
    here:__core.guestHereCount(),cap:__core.guestCap(),queue:__core.queueCount,
    cook:__core.state.stock.cook,served:__core.state.stats.served,work:+__core.state.work.serve.toFixed(1),
    scene:__rend.scene,err:(window.__errs||[]).join('|')||'none'}))()`);

  await send('Page.enable');
  await send('Page.navigate', { url: 'http://127.0.0.1:8901/index.html?fresh=1&go=1&noguide=1&nooffline=1&scene=front' });
  await wait(2300);
  // 沙盒推进到「已解锁上菜 + 后厨有菜」
  await ev(`(()=>{__core.state.unlocks.serve=true;__core.state.stock.cook=8;return null;})()`);
  await wait(300);
  console.log('1 满座', await state());
  await shot('v10-guest-full');

  // 消费一位顾客：画面应变成 2 个「想吃」+ 1 个「入座中」
  await ev(`__core.consumeGuest(2)`); await wait(260);
  console.log('2 走了一位', await state());
  await shot('v10-guest-one-left');

  // 全部离席：此时上菜不该有任何进度/工钱
  await ev(`(()=>{__core.guestSeats().forEach(g=>{g.here=false;g.wait=99});return null;})()`); await wait(260);
  const before = await state();
  await ev(`__core.serveOnce(0)`);
  const after = await state();
  console.log('3 空桌时上菜被拦住', { workBefore: before.work, workAfter: after.work, servedBefore: before.served, servedAfter: after.served });
  await shot('v10-guest-empty');

  // 补客后恢复可上菜
  await ev(`(()=>{__core.guestSeats().forEach(g=>{g.wait=0.05});return null;})()`); await wait(700);
  console.log('4 补客后', await state());
  await shot('v10-guest-return');
  console.log('5 运行时错误', await ev(`(window.__errs||[]).join('|')||'none'`));
  ws.close();
})();
