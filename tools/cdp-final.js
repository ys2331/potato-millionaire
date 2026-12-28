/* CDP 总验收：干净开局全流程 + FPS + 错误检查 */
const http = require('http'), fs = require('fs');
const get = p => new Promise(r => http.get({ host: '127.0.0.1', port: 9222, path: p }, x => { let s = ''; x.on('data', d => s += d); x.on('end', () => r(JSON.parse(s))); }));
async function main() {
  const tab = (await get('/json')).find(x => x.type === 'page' && x.url.includes('index.html'));
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  let id = 0; const p = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && p.has(m.id)) { p.get(m.id)(m); p.delete(m.id); } };
  await new Promise(r => ws.onopen = r);
  const send = (method, params) => new Promise(r => { const i = ++id; p.set(i, r); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true });
    if (r.result && r.result.exceptionDetails) return 'ERR:' + JSON.stringify(r.result.exceptionDetails.exception || {});
    return r.result && r.result.result ? r.result.result.value : null; };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const shot = async n => { const s = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync('C:/Users/71918/WorkBuddy/2026-12-28-18-15-42/' + n + '.png', Buffer.from(s.result.data, 'base64')); };

  await send('Page.enable'); await send('Runtime.enable');
  await send('Page.navigate', { url: 'http://127.0.0.1:8901/index.html?go=1&nooffline=1&fresh=1' });
  await wait(2200);

  console.log('1 引导', await ev(`({on:document.getElementById('tutorial').classList.contains('on'),txt:document.getElementById('tutText').textContent})`));

  // 真实滑动削土豆（多次）
  console.log('2 削土豆×12', await ev(`(()=>{const c=document.getElementById('scene'),r=c.getBoundingClientRect(),s=r.width/720;
    const P=(x,y,t)=>c.dispatchEvent(new PointerEvent(t,{clientX:r.left+x*s,clientY:r.top+y*s,pointerId:1,preventDefault(){},bubbles:true}));
    for(let k=0;k<12;k++){P(186,1120,'pointerdown');for(let i=0;i<26;i++){const a=i/26*Math.PI*2;P(186+Math.cos(a)*72,1120+Math.sin(a)*88,'pointermove');}P(186,1120,'pointerup');}
    return {peeled:__core.state.stats.peeled,stock:__core.state.stock.peel,knife:__core.state.knifeLevel};})()`));
  await wait(500); await shot('final-peel');

  console.log('3 削一个当场结工钱', await ev(`({coins:Math.round(__core.state.coins),
    lifetime:Math.round(__core.state.lifetime),stock:__core.state.stock.peel,
    sellBtn:!!document.getElementById('sellAll')})`));

  console.log('4 引导推进', await ev(`(()=>{return {txt:document.getElementById('tutText').textContent,on:document.getElementById('tutorial').classList.contains('on')};})()`));

  // 沙盒解锁链 → 招人抽屉
  console.log('5 解锁链+买店+招人抽屉', await ev(`(()=>{__core.addCoins(30000);
    ['knife1','chop','cook','serve'].forEach(k=>__core.buyUnlock(k));
    __core.addCoins(__core.shopCost()); __core.buyShop();
    document.getElementById('btnHire').click();
    const b=document.getElementById('dBody');
    return {unlocks:__core.state.unlocks,tier:__core.state.shopTier,hireOpen:__core.hireUnlocked(),
      title:document.getElementById('dTitle').textContent,
      rows:b.querySelectorAll('.row').length,stories:b.innerHTML.includes('小樱'),
      noPayback:!b.innerHTML.includes('回本约')};})()`));
  await wait(400); await shot('final-hire');

  console.log('6 招人+升级', await ev(`(()=>{const r=__core.hire('peeler'),u=__core.upgradeHelper('peeler');
    return {hire:r,lv:u,count:__core.state.helpers.peeler,level:__core.state.helperLevels.peeler};})()`));

  console.log('7 成就抽屉', await ev(`(()=>{document.getElementById('btnAch').click();
    return {title:document.getElementById('dTitle').textContent,rows:document.querySelectorAll('#dBody .row').length};})()`));

  console.log('8 离线结算屏', await ev(`(()=>{document.getElementById('dClose').click();
    __core.offlineReport={seconds:5400,capped:false,amount:12800,rows:[{name:'后厨帮工',count:2,amount:6400},{name:'切菜工',count:1,amount:6400}],special:__core.special.name,double:true};
    __core.state.playSec=9999;__core.state.ad.lastWatch=-1e12;
    /* 直接触发欢迎回来屏 */
    document.getElementById('btnAd').click();document.querySelector('#modalRoot').innerHTML='';
    return typeof showOffline;})()`));
  console.log('  (showOffline 为闭包内函数，改用导演模式按钮)');
  console.log('  导演离线按钮', await ev(`(()=>{document.getElementById('sGear').click();
    [...document.querySelectorAll('#dgrid button')].find(x=>x.textContent==='离线结算').click();
    return {modal:!!document.querySelector('.modal'),txt:(document.querySelector('.mcard')||{}).textContent.slice(0,60)};})()`));
  await wait(400); await shot('final-offline');

  console.log('9 FPS', await ev(`new Promise(res=>{let n=0;const t0=performance.now();
    function f(){n++;if(performance.now()-t0<1500)requestAnimationFrame(f);else res(Math.round(n/((performance.now()-t0)/1000)));}requestAnimationFrame(f);})`));

  console.log('10 错误', await ev(`(window.__errs||[]).join(' | ')||'none'`));
  console.log('11 存档', await ev(`(()=>{__core.save();return {code:__core.exportCode().slice(0,12),coins:Math.round(__core.state.coins)};})()`));
  ws.close();
}
main().catch(e => console.error(e));
