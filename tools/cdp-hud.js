/* 左上角功能折叠验收：默认不挡后厨、点开临时菜单、点完自动收起、广告角标 */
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
  const state = () => ev(`(()=>({menu:document.getElementById('hudMenu').classList.contains('on'),
    moreBox:(()=>{const r=document.getElementById('hudMore').getBoundingClientRect();return {w:Math.round(r.width),h:Math.round(r.height)};})(),
    btnCount:[...document.querySelectorAll('#hudMenu .hudbtn')].filter(b=>getComputedStyle(b).display!=='none').length,
    badge:document.getElementById('hudBadge').textContent,hint:document.getElementById('hudMore').classList.contains('hint'),
    badgeDisplay:getComputedStyle(document.getElementById('hudBadge')).display,
    badgeBg:getComputedStyle(document.getElementById('hudBadge')).backgroundColor,
    err:(window.__errs||[]).join('|')||'none'}))()`);

  await send('Page.enable');
  await send('Page.navigate', { url: 'http://127.0.0.1:8901/index.html?fresh=1&go=1&noguide=1&nooffline=1' });
  await wait(2300);
  console.log('1 默认状态', await state());
  await shot('v8-hud-closed');

  await ev(`document.getElementById('hudMore').click()`); await wait(320);
  console.log('2 点开菜单', await state());
  await shot('v8-hud-open');

  await ev(`document.getElementById('btnAch').click()`); await wait(300);
  console.log('3 点成就后自动收起', await ev(`(()=>({menu:document.getElementById('hudMenu').classList.contains('on'),drawer:document.getElementById('drawer').classList.contains('on'),title:document.getElementById('dTitle').textContent}))()`));
  await ev(`document.getElementById('dClose').click()`); await wait(250);

  await ev(`document.getElementById('hudMore').click()`); await wait(200);
  await ev(`document.getElementById('btnSet').click()`); await wait(250);
  console.log('4 点设置后自动收起', await ev(`(()=>({menu:document.getElementById('hudMenu').classList.contains('on'),modal:!!document.querySelector('.modal')}))()`));
  await ev(`document.querySelector('[data-m="close"]').click()`); await wait(200);

  await ev(`document.getElementById('hudMore').click()`); await wait(200);
  await ev(`document.getElementById('stage').click()`); await wait(200);
  console.log('5 点画面别处收起', await state());

  console.log('6 广告可看时角标', await ev(`(()=>{__core.state.playSec=9999;__core.state.ad.lastWatch=-1e12;return null;})()`) || '', await (async () => { await wait(350); return state(); })());
  console.log('7 运行时错误', await ev(`(window.__errs||[]).join('|')||'none'`));

  // 流量版零广告：角标不该常驻显示一个误导性的「10」
  await send('Page.navigate', { url: 'http://127.0.0.1:8901/index.html?fresh=1&go=1&noguide=1&nooffline=1&noad=1' });
  await wait(2300);
  console.log('8 流量版无广告角标隐藏', await state());
  console.log('9 流量版无错误', await ev(`(window.__errs||[]).join('|')||'none'`));
  ws.close();
})();
