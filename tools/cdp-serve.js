/* 实机手势验收：一次拖菜 = 一份上菜 = 走一位顾客；同一次手势不重复结算 */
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
  const state = () => ev(`(()=>({here:__core.guestHereCount(),cook:__core.state.stock.cook,
    served:__core.state.stats.served,coins:Math.round(__core.state.coins),work:+__core.state.work.serve.toFixed(1),
    seats:__core.guestSeats().map(g=>g.here),err:(window.__errs||[]).join('|')||'none'}))()`);
  // 在页面里派发真实 pointer 手势（坐标按 canvas 缩放换算）
  const swipe = seat => ev(`(()=>{
    const cv=document.getElementById('scene'),r=cv.getBoundingClientRect(),kx=r.width/720,ky=r.height/1560;
    const P=(t,x,y)=>cv.dispatchEvent(new PointerEvent(t,{clientX:r.left+x*kx,clientY:r.top+y*ky,pointerId:1,bubbles:true,cancelable:true}));
    const S=[[160,950],[540,950],[160,1250]][${seat}];
    P('pointerdown',380,1030); P('pointermove',S[0],S[1]-100); return true;
  })()`);
  const swipeMore = () => ev(`(()=>{
    const cv=document.getElementById('scene'),r=cv.getBoundingClientRect(),kx=r.width/720,ky=r.height/1560;
    const P=(t,x,y)=>cv.dispatchEvent(new PointerEvent(t,{clientX:r.left+x*kx,clientY:r.top+y*ky,pointerId:1,bubbles:true,cancelable:true}));
    P('pointermove',160,850); P('pointermove',160,860); return true;
  })()`);
  const lift = () => ev(`(()=>{const cv=document.getElementById('scene'),r=cv.getBoundingClientRect();
    cv.dispatchEvent(new PointerEvent('pointerup',{clientX:r.left+160*(r.width/720),clientY:r.top+850*(r.height/1560),pointerId:1,bubbles:true}));return true;})()`);

  await send('Page.enable');
  await send('Page.navigate', { url: 'http://127.0.0.1:8901/index.html?fresh=1&go=1&noguide=1&nooffline=1&scene=front' });
  await wait(2300);
  await ev(`(()=>{__core.state.unlocks.serve=true;__core.state.stock.cook=5;return null;})()`); await wait(250);
  const a = await state();
  console.log('1 手势前', a);

  await swipe(0); await wait(200);
  const b = await state();
  console.log('2 一次滑动后', b);
  console.log('   → 一份上菜/走一位顾客:', b.served === a.served + 1 && b.cook === a.cook - 1 && b.here === a.here - 1 && b.coins > a.coins && b.work === 0);

  await swipeMore(); await wait(200);
  const c = await state();
  console.log('3 同一次手势再滑动（不该重复结算）', c.served === b.served && c.cook === b.cook && c.here === b.here);

  await lift(); await wait(120);
  await swipe(1); await wait(200);
  const d = await state();
  // 这期间空桌可能已补客，所以在座数不能硬性 -1，只看是否又结了一份工钱/消耗一份菜
  console.log('4 抬手后再拖一份', d.served === c.served + 1 && d.cook === c.cook - 1 && d.coins > c.coins, d);
  await shot('v11-serve-once');
  console.log('5 运行时错误', await ev(`(window.__errs||[]).join('|')||'none'`));
  ws.close();
})();
