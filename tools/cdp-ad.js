/* 外层常驻广告入口验收：与「今日时令」同栏相邻、角标常驻、可看/冷却/流量版三态 */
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
  const box = sel => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const s=document.getElementById('stage').getBoundingClientRect(),r=e.getBoundingClientRect(),k=s.width/720;return {x:Math.round((r.left-s.left)/k),y:Math.round((r.top-s.top)/k),w:Math.round(r.width/k),h:Math.round(r.height/k),display:getComputedStyle(e).display};})()`);
  const state = () => ev(`(()=>({
    adCard: (()=>{const e=document.getElementById('btnAd');return {display:getComputedStyle(e).display,ready:e.classList.contains('ready'),text:e.innerText.replace(/\\n/g,' | ')};})(),
    badge: document.getElementById('hudBadge').textContent,
    badgeDisplay: getComputedStyle(document.getElementById('hudBadge')).display,
    inMenu: !!document.querySelector('#hudMenu #btnAd'),
    menuBtns: [...document.querySelectorAll('#hudMenu .hudbtn')].filter(b=>getComputedStyle(b).display!=='none').length,
    err: (window.__errs||[]).join('|')||'none'
  }))()`);

  await send('Page.enable');
  await send('Page.navigate', { url: 'http://127.0.0.1:8901/index.html?fresh=1&go=1&noguide=1&nooffline=1' });
  await wait(2300);
  console.log('1 默认态', await state());
  console.log('  时令', await box('#dailyTag'), '广告', await box('#btnAd'), '推荐卡', await box('#recCard'), '动作坞', await box('#actionDock'));
  await shot('v9-ad-default');

  // 可看态：推进游玩时长并清冷却
  await ev(`(()=>{__core.state.playSec=9999;__core.state.ad.lastWatch=-1e12;return null;})()`); await wait(350);
  console.log('2 可看态', await state());
  await shot('v9-ad-ready');

  // 点击外层入口 -> 选增益弹窗
  await ev(`document.getElementById('btnAd').click()`); await wait(320);
  console.log('3 点击后弹窗', await ev(`(()=>({modal:!!document.querySelector('.modal'),title:(document.querySelector('.mcard h2')||{}).textContent,menu:document.getElementById('hudMenu').classList.contains('on')}))()`));
  await shot('v9-ad-modal');
  await ev(`document.querySelector('[data-m="close"]').click()`); await wait(220);

  // 流量版：整卡与角标都应隐藏
  await send('Page.navigate', { url: 'http://127.0.0.1:8901/index.html?fresh=1&go=1&noguide=1&nooffline=1&noad=1' });
  await wait(2300);
  console.log('4 流量版', await state());
  await shot('v9-ad-noad');

  console.log('5 运行时错误', await ev(`(window.__errs||[]).join('|')||'none'`));
  ws.close();
})();
