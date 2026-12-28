/* 够钱推荐卡验收：刚攒够钱才弹、一键购买、关闭不再弹、设置可关 */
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
  const card = () => ev(`(()=>{const c=document.getElementById('recCard');return {on:c.classList.contains('on'),name:document.getElementById('recName').textContent,
    desc:document.getElementById('recDesc').textContent,cost:document.getElementById('recCost').textContent,coins:Math.round(__core.state.coins),err:(window.__errs||[]).join('|')||'none'};})()`);

  await send('Page.enable');
  await send('Page.navigate', { url: 'http://127.0.0.1:8901/index.html?fresh=1&go=1&noguide=1&nooffline=1' });
  await wait(2200);
  await ev(`localStorage.setItem('potato-rec','on')`);
  console.log('1 开局无卡', await card());

  await ev(`__core.addCoins(80)`); await wait(350);
  console.log('2 攒到 80', await card());
  await shot('v5-rec-upgrade');

  await ev(`document.getElementById('recClose').click()`); await wait(150);
  console.log('3 关闭后', await card());

  await ev(`__core.addCoins(40)`); await wait(350);
  console.log('4 攒到 120（推下一件大件）', await card());
  await shot('v5-rec-knife');

  console.log('5 一键购买', await ev(`(()=>{document.getElementById('recBuy').click();
    return {knife:__core.state.unlocks.knife1,knifeLv:__core.state.knifeLevel,coins:Math.round(__core.state.coins),
      on:document.getElementById('recCard').classList.contains('on')};})()`));
  await wait(300);
  console.log('6 购买后卡状态', await card());

  console.log('7 抽屉打开时不弹', await ev(`(()=>{document.getElementById('btnUpgrade').click();__core.addCoins(1000);return document.getElementById('recCard').classList.contains('on');})()`));
  await ev(`document.getElementById('dClose').click()`); await wait(250);

  console.log('8 设置面板开关', await ev(`(()=>{document.getElementById('btnSet').click();
    const b=[...document.querySelectorAll('[data-s]')].find(x=>x.dataset.s==='rec');
    const before=b.textContent; b.click(); const after=b.textContent;
    const v=localStorage.getItem('potato-rec'); document.querySelector('[data-m="close"]').click();
    return {before,after,stored:v,modalGone:!document.querySelector('.modal')};})()`));
  console.log('9 运行时错误', await ev(`(window.__errs||[]).join('|')||'none'`));
  ws.close();
})();
