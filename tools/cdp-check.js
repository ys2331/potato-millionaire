/* CDP 验收脚本：连接 Edge headless，测布局 / 模拟交互 / 截图 */
const http = require('http');
const fs = require('fs');

const PORT = 9222;
function get(path) { return new Promise((res, rej) => http.get({ host: '127.0.0.1', port: PORT, path }, r => {
  let s = ''; r.on('data', d => s += d); r.on('end', () => res(JSON.parse(s))); }).on('error', rej)); }

async function main() {
  let tabs = await get('/json');
  let tab = tabs.find(t => t.type === 'page' && t.url.includes('index.html'));
  if (!tab) { console.log('no tab', tabs.map(t => t.url)); return; }
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  let id = 0; const pending = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  await new Promise(r => ws.onopen = r);
  const send = (method, params) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result && r.result.exceptionDetails) return 'ERR: ' + JSON.stringify(r.result.exceptionDetails);
    return r.result && r.result.result ? r.result.result.value : null; };

  await send('Page.enable'); await send('Runtime.enable');
  await send('Page.reload', { ignoreCache: true });
  await new Promise(r => setTimeout(r, 1800));

  console.log('=== 布局 ===');
  console.log(await ev(`(()=>{
    const q=s=>{const e=document.querySelector(s);if(!e)return null;const r=e.getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)}};
    return {vw:innerWidth,vh:innerHeight,dpr:devicePixelRatio,stage:q('#stage'),topbar:q('#topbar'),
      coinpill:q('.coinpill'),pipeline:q('#pipeline'),sell:q('#sellAll'),titlebar:q('#titlebar'),
      rep:q('#repTag'),dock:q('#actionDock'),tabs:q('#tabs'),
      transform:getComputedStyle(document.querySelector('#stage')).transform,
      errors:window.__errs||[]};})()`));

  console.log('=== 运行时错误 ===');
  console.log(await ev(`(window.__errs||[]).join(' | ')||'none'`));

  // 模拟：在土豆表面滑动
  console.log('=== 交互：削土豆滑动 ===');
  console.log(await ev(`(()=>{
    const c=document.getElementById('scene'), r=c.getBoundingClientRect(), s=r.width/720;
    const px=(x,y)=>({clientX:r.left+x*s,clientY:r.top+y*s,pointerId:1,preventDefault(){},bubbles:true});
    let d=new PointerEvent('pointerdown',px(186,1120)); c.dispatchEvent(d);
    for(let i=0;i<40;i++){ const a=i/40*Math.PI*4; c.dispatchEvent(new PointerEvent('pointermove',px(186+Math.cos(a)*70,1120+Math.sin(a)*85))); }
    c.dispatchEvent(new PointerEvent('pointerup',px(186,1120)));
    return {peeled:__core.state.stats.peeled, stock:__core.state.stock.peel, work:+__core.workPct('peel').toFixed(2)};})()`));

  await new Promise(r => setTimeout(r, 600));
  let shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:/Users/71918/WorkBuddy/2026-12-28-18-15-42/shot-play.png', Buffer.from(shot.result.data, 'base64'));

  console.log('=== 交互：卖钱 + 切经营页 ===');
  console.log(await ev(`(()=>{ document.getElementById('sellAll').click();
    const before=__core.state.coins; document.querySelector('.tab[data-scene=manage]').click();
    return {coins:Math.round(before),scene:__rend.scene,lifetime:Math.round(__core.state.lifetime)};})()`));
  await new Promise(r => setTimeout(r, 700));
  shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:/Users/71918/WorkBuddy/2026-12-28-18-15-42/shot-manage.png', Buffer.from(shot.result.data, 'base64'));

  console.log('=== 交互：导演模式跳大酒店 ===');
  console.log(await ev(`(()=>{ document.getElementById('sGear').click();
    const b=[...document.querySelectorAll('#dgrid button')].find(x=>x.textContent==='大酒店'); b.click();
    return {tier:__core.state.shopTier,name:__core.tier.name,queue:__core.queueCount};})()`));
  await new Promise(r => setTimeout(r, 900));
  shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync('C:/Users/71918/WorkBuddy/2026-12-28-18-15-42/shot-shop.png', Buffer.from(shot.result.data, 'base64'));

  console.log('=== 控制台错误 ===');
  console.log(await ev(`(window.__errs||[]).join(' | ')||'none'`));
  ws.close();
}
main().catch(e => console.error(e));
