/* CDP 深度验收：干净开局 → 引导 → 抽屉 → 前台 → 广告 → 光点 → 结局 */
const http = require('http'), fs = require('fs');
const PORT = 9222;
const get = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: PORT, path: p }, r => {
  let s = ''; r.on('data', d => s += d); r.on('end', () => res(JSON.parse(s))); }).on('error', rej));
async function main() {
  const tabs = await get('/json');
  const tab = tabs.find(t => t.type === 'page' && t.url.includes('index.html'));
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  let id = 0; const pending = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  await new Promise(r => ws.onopen = r);
  const send = (method, params) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result && r.result.exceptionDetails) return 'ERR: ' + JSON.stringify(r.result.exceptionDetails.exception || r.result.exceptionDetails);
    return r.result && r.result.result ? r.result.result.value : null; };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const shot = async name => { const s = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync('C:/Users/71918/WorkBuddy/2026-12-28-18-15-42/' + name + '.png', Buffer.from(s.result.data, 'base64')); };

  await send('Page.enable'); await send('Runtime.enable');
  await ev('localStorage.clear()');
  await send('Page.reload', { ignoreCache: true }); await wait(1600);

  console.log('=== 首屏 / 引导 ===');
  console.log(await ev(`(()=>{const t=document.getElementById('tutorial'),h=document.getElementById('tutHighlight');
    return {tutorialOn:t.classList.contains('on'),hl:{x:h.style.left,y:h.style.top,w:h.style.width,h:h.style.height},
      text:document.getElementById('tutText').textContent,splash:document.getElementById('splash').style.display,
      coins:__core.state.coins,peeled:__core.state.stats.peeled};})()`));
  await shot('v2-guide');

  console.log('=== 抽屉：升级 ===');
  console.log(await ev(`(()=>{document.getElementById('btnUpgrade').click();
    const b=document.getElementById('dBody');return {open:document.getElementById('drawer').classList.contains('on'),
      rows:b.querySelectorAll('.row').length,hero:!!b.querySelector('.hero'),title:document.getElementById('dTitle').textContent,
      dockHidden:getComputedStyle(document.getElementById('actionDock')).opacity};})()`));
  await wait(500); await shot('v2-drawer');

  console.log('=== 抽屉滚动不重置 ===');
  console.log(await ev(`(()=>{const b=document.getElementById('dBody');b.scrollTop=300;return {scrollTop:b.scrollTop,scrollHeight:b.scrollHeight};})()`));
  await wait(400);
  console.log('  after 400ms:', await ev(`document.getElementById('dBody').scrollTop`));

  console.log('=== 买水果刀（沙盒给币）===');
  console.log(await ev(`(()=>{__core.addCoins(250);document.querySelector('[data-act="unlock:knife1"]').click();
    return {knife1:__core.state.unlocks.knife1,knife:__core.state.knifeLevel,next:__core.nextUnlock()};})()`));
  await wait(400); await shot('v2-chop');

  console.log('=== 前台 ===');
  console.log(await ev(`(()=>{document.querySelector('.tab[data-scene=front]').click();
    return {scene:__rend.scene,comment:!!document.querySelector('#ui > div.glass:nth-last-child(1)')};})()`));
  await wait(500); await shot('v2-front');

  console.log('=== 广告弹窗（沙盒）===');
  console.log(await ev(`(()=>{__core.state.playSec=9999;__core.state.ad.lastWatch=-1e12;document.getElementById('btnAd').click();
    return {modal:!!document.querySelector('.modal'),choices:document.querySelectorAll('[data-ad]').length,left:__core.adLeft()};})()`));
  await wait(300); await shot('v2-ad');

  console.log('=== 光点 ===');
  console.log(await ev(`(()=>{document.querySelector('#modalRoot').innerHTML='';
    const l=PotatoRenderer.addLight({type:'coin',rare:true,ttl:25});return {lights:PotatoRenderer.lights.length,x:Math.round(l.x),y:Math.round(l.y)};})()`));
  await wait(300); await shot('v2-light');

  console.log('=== 结局 ===');
  console.log(await ev(`(()=>{document.getElementById('sGear').click();[...document.querySelectorAll('#dgrid button')].find(x=>x.textContent==='结局').click();
    return {ended:__core.state.ended,modal:!!document.querySelector('.modal')};})()`));
  await wait(500); await shot('v2-ending');

  console.log('=== 错误 ===', await ev(`(window.__errs||[]).join(' | ')||'none'`));
  ws.close();
}
main().catch(e => console.error(e));
